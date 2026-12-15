// Where results and reports live, and how they are named. Nothing is ever written inside the kit's own folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rescore } from './scoring.mjs';

// Same home as the holdout skill's settings, in a folder of its own. GAUNTLET_HOME is for the tests.
export function home() { return process.env.GAUNTLET_HOME || path.join(os.homedir(), '.holdout', 'gauntlet'); }
// A batch is a named set of runs kept together in a folder of its own, so that a planned series of models
// can be compared with each other and with nothing else. With a batch set, every command reads and writes there.
let batch = null;
export function setBatch(name) {
  const n = String(name).trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(n) || n === 'archive') throw new Error('bad batch name');
  batch = n;
  return n;
}
export const currentBatch = () => batch;
export const resultsDir = () => (batch ? path.join(home(), 'results', batch) : path.join(home(), 'results'));
export const reportsDir = () => (batch ? path.join(home(), 'reports', batch) : path.join(home(), 'reports'));

// Some servers report a model's full file path as its name. Only the last part is kept,
// so a home folder or user name never lands in a result.
export function safeModelName(id) {
  const s = String(id);
  const looksLikePath = /^([A-Za-z]:[\\/]|[\\/~.])/.test(s) || s.includes('\\') || /\.(gguf|bin|safetensors)$/i.test(s);
  return (looksLikePath ? s.split(/[\\/]/).filter(Boolean).pop() || 'model' : s).slice(0, 120);
}
export function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'model'; }

export function runId(result) {
  // Down to the millisecond, so two runs started in the same second never share a file.
  const stamp = result.started.replace(/[-:.]/g, '').replace('T', '-').slice(0, 18);
  return `${stamp}-${slug(result.model.name)}-seed${result.seed}`;
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text);
  try { fs.renameSync(tmp, file); } catch { fs.copyFileSync(tmp, file); fs.rmSync(tmp, { force: true }); }
}
export function saveResult(result) {
  const file = path.join(resultsDir(), `${runId(result)}.json`);
  writeAtomic(file, JSON.stringify(result, null, 2));
  return file;
}
export function saveShare(result, html, text) {
  const base = path.join(reportsDir(), `${runId(result)}-share`);
  writeAtomic(`${base}.html`, html);
  writeAtomic(`${base}.txt`, text);
  return { html: `${base}.html`, text: `${base}.txt` };
}
export function saveReport(result, html) {
  const file = path.join(reportsDir(), `${runId(result)}.html`);
  writeAtomic(file, html);
  return file;
}
// What the current or latest run is doing, for the "status" command and for assistants that started a run in the
// background. It lives beside the results, on this machine only, and is not a result: it may hold file paths.
export const stateFile = () => path.join(home(), 'current-run.json');
export function saveState(state) { writeAtomic(stateFile(), JSON.stringify(state, null, 2)); }
export function readState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return null; } }
export const logFile = () => path.join(home(), 'current-run.log');

// Newest first. A file that cannot be read is skipped, never guessed at.
export function listResults() {
  let names = [];
  try { names = fs.readdirSync(resultsDir()).filter(n => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    try { const r = JSON.parse(fs.readFileSync(path.join(resultsDir(), n), 'utf8')); // Scores are worked out again on reading, so a file written under an older rule is shown under the current one.
      if (r && r.schema === 1 && r.trials) out.push({ file: path.join(resultsDir(), n), result: rescore(r) }); } catch { /* skipped */ }
  }
  return out.sort((a, b) => String(b.result.started).localeCompare(String(a.result.started)));
}
