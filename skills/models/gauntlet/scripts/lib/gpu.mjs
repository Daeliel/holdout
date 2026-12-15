// Reads the graphics card's temperature and clock speed, and nothing else, and only when the person has agreed.
// A hot card that slows its own clock makes a model look slower than it is, so the two readings explain a slow run.
// The card's name, memory and everything else that would describe the machine are deliberately not read.
import { execFile } from 'node:child_process';

// Only Nvidia cards are read for now, through the nvidia-smi tool that comes with their driver.
// Anything else, or any failure, gives null, which the scorecard shows as "not available".
export function readGpu({ command = 'nvidia-smi', timeoutMs = 4000 } = {}) {
  return new Promise((resolve) => {
    const args = ['--query-gpu=temperature.gpu,clocks.gr,clocks.max.gr', '--format=csv,noheader,nounits'];
    execFile(command, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(parseGpu(stdout));
    });
  });
}

// One line per card. With several cards the hottest is reported, since that is the one most likely to be slowing down.
export function parseGpu(text) {
  const rows = String(text || '').split(/\r?\n/).map(l => l.split(',').map(x => Number(x.trim()))).filter(r => r.length >= 2 && Number.isFinite(r[0]));
  if (!rows.length) return null;
  const [temp, clock, max] = rows.sort((a, b) => b[0] - a[0])[0];
  return { temperature_c: temp, clock_mhz: Number.isFinite(clock) ? clock : null, clock_max_mhz: Number.isFinite(max) ? max : null };
}
