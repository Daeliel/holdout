#!/usr/bin/env node
// holdout.mjs: the deterministic half of The Holdout's "holdout" skill.
// The agent talks to the user; this script does the measuring, matching,
// downloading, checking and record keeping, so results never depend on how
// well a model does arithmetic. No dependencies beyond Node.js 18 or newer.
// MIT License, (c) 2026 Jurica Dujmovic. https://github.com/Daeliel/holdout
//
// Every command prints one JSON object. Show the user its "say" field.
// Commands:
//   detect                          hardware and installed engines
//   settings [--set key=value ...]  show or change saved settings
//   setup --archive DIR --second DIR|none --engine NAME   first-run settings
//   picks                           the newsletter's picks, checked against this machine
//   match "<name>"                  is this name one of the picks?
//   search "<name>"                 find a model on Hugging Face, ranked
//   choose <repo> [--file F] [--revision SHA]   pick the file that fits
//   check <repo> [--file F]         already kept? already on disk elsewhere?
//   download <repo> --file F --revision SHA [--sha256 H]   start a background download
//   status [--dest DIR]             progress of the running job
//   copy <repo>                     copy a kept model to the second-copy folder, in the background
//   record <repo>                   save the record: DOWNLOADED.txt and a MANIFEST.md row
//   register <repo> [--engine E] [--ctx N]   make a kept model show up in an engine: ollama, lmstudio, llama.cpp or mlx
//   starter [--tier large|mid|small|floor]   the first model for this machine, from the starters list
//   help                            this list
//   version                         is a newer version of The Holdout out?

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const VERSION = '0.10.0';
const HF = (process.env.KEEP_HF_BASE || 'https://huggingface.co').replace(/\/$/, '');
const PICKS_URL = process.env.KEEP_PICKS_URL || 'https://raw.githubusercontent.com/Daeliel/holdout/main/picks/PICKS.md';
const VERSION_URL = process.env.KEEP_VERSION_URL || 'https://raw.githubusercontent.com/Daeliel/holdout/main/package.json';
const HOME = process.env.KEEP_HOME || os.homedir();
// Settings live in ~/.holdout.
const SETTINGS_DIR = path.join(HOME, '.holdout');
const SETTINGS = path.join(SETTINGS_DIR, 'keep.json');
const OLD_SETTINGS = path.join(SETTINGS_DIR, 'archive-baseline.json');
const SELF = fileURLToPath(import.meta.url);
const GB = 1e9;
const ISSUES = 'https://github.com/Daeliel/holdout/issues/new?template=skill-problem.md';

const CONVERTERS = ['ggml-org', 'unsloth', 'bartowski', 'lmstudio-community'];
const MAKERS = [
  [/^qwen|^qwq/, 'Qwen'], [/^llama|^metallama/, 'meta-llama'], [/^gemma/, 'google'],
  [/^mistral|^mixtral|^ministral|^magistral|^devstral|^codestral/, 'mistralai'], [/^phi/, 'microsoft'],
  [/^deepseek/, 'deepseek-ai'], [/^glm/, 'zai-org'], [/^olmo/, 'allenai'], [/^granite/, 'ibm-granite'],
  [/^smollm/, 'HuggingFaceTB'], [/^kimi/, 'moonshotai'], [/^nemotron/, 'nvidia'], [/^gptoss/, 'openai'],
];
const VARIANTS = ['uncensored', 'abliterated', 'coder', 'instruct', 'thinking', 'base', 'vision', 'math', 'heretic'];
const REPO_RE = /^[A-Za-z0-9][\w.-]*\/[\w.-]+$/;
const PERMISSIVE = /^(apache-2\.0|mit|bsd|bsd-2-clause|bsd-3-clause|cc-by-4\.0|unlicense|cc0-1\.0)$/i;

// ---------- small helpers ----------
function out(obj) { process.stdout.write(JSON.stringify(obj, null, 2) + '\n'); }
// fail() prints the answer and stops the command. It throws instead of calling process.exit(),
// which can crash Node on Windows while handles are closing.
class Stop extends Error {}
function fail(say, extra = {}) { out({ ok: false, say, ...extra }); throw new Stop(); }
function pad(n) { return String(n).padStart(2, '0'); }
function today() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function addMonths(iso, n) { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1 + n, d); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }
function gb(bytes) { return Math.round(bytes / GB * 10) / 10; }
function fmtGB(bytes) { return (bytes / GB).toFixed(1); }
// Memory is sold in binary gigabytes: a "24 GB" card holds 25.8 decimal GB. Show it the way it is sold.
function memLabel(decimalGB) { return `${Math.round(decimalGB * GB / 2 ** 30)} GB`; }
function fromMarketed(gbSold) { return gb(Number(gbSold) * 2 ** 30); }
function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
// Rounded on purpose: Hugging Face speeds swing a lot, and a jumpy exact number reads as broken.
function fmtLeft(sec) {
  if (!isFinite(sec) || sec < 0) return 'unknown time';
  if (sec < 60) return 'less than a minute';
  const min = sec / 60;
  if (min < 3) return 'about 2 min';
  if (min < 7.5) return 'about 5 min';
  if (min < 15) return 'about 10 min';
  if (min < 25) return 'about 20 min';
  if (min < 45) return 'about 30 min';
  if (min < 90) return 'about an hour';
  return `about ${Math.round(min / 30) / 2} h`;
}
function parseArgs(argv) {
  const pos = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2); const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opt[k] = true;
      else { opt[k] = opt[k] === undefined ? next : [].concat(opt[k], next); i++; }
    } else pos.push(a);
  }
  return { pos, opt };
}
// Engines can be swapped for stand-ins (tests set KEEP_OLLAMA, KEEP_LMS, KEEP_LLAMA_SERVER, KEEP_NVIDIA_SMI to a .mjs file).
function tool(cmd) {
  const key = { ollama: 'KEEP_OLLAMA', lms: 'KEEP_LMS', 'llama-server': 'KEEP_LLAMA_SERVER', 'nvidia-smi': 'KEEP_NVIDIA_SMI' }[cmd];
  const over = key && process.env[key];
  if (!over) return [cmd, []];
  return /\.m?js$/.test(over) ? [process.execPath, [over]] : [over, []];
}
function sh(cmd, a, opts = {}) { const [c, pre] = tool(cmd); return spawnSync(c, [...pre, ...a], { encoding: 'utf8', windowsHide: true, ...opts }); }
function run(cmd, a, timeout = 8000) {
  try {
    const r = sh(cmd, a, { timeout });
    if (r.status === 0) return (r.stdout || '').trim();
  } catch { /* not installed */ }
  return null;
}
function headers() {
  const h = { 'User-Agent': `holdout/${VERSION}` };
  if (process.env.HF_TOKEN) h.Authorization = `Bearer ${process.env.HF_TOKEN}`;
  return h;
}
async function getJSON(url) {
  const r = await fetch(url, { headers: headers() });
  if (!r.ok) { const e = new Error(`HTTP ${r.status} from ${url.replace(/\?.*/, '')}`); e.status = r.status; throw e; }
  return r.json();
}
async function getText(url) {
  // Ask for a fresh copy: GitHub's file server otherwise serves a cached one for a few minutes after a push.
  const fresh = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  const r = await fetch(fresh, { headers: { 'User-Agent': `holdout/${VERSION}`, 'Cache-Control': 'no-cache' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
function readJSON(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }
function writeJSON(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const t = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(t, JSON.stringify(v, null, 2));
  try { fs.renameSync(t, p); } catch { fs.copyFileSync(t, p); fs.rmSync(t, { force: true }); }
}
function freeBytes(dir) {
  try { let d = dir; while (!fs.existsSync(d)) d = path.dirname(d); const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { return null; }
}
// LM Studio's models folder: its own setting when it has one (a custom folder), otherwise the default.
function lmsModelsDir() {
  const files = [process.env.KEEP_LMS_SETTINGS, path.join(HOME, '.lmstudio', 'settings.json'),
    process.env.APPDATA && path.join(process.env.APPDATA, 'LM Studio', 'settings.json'),
    path.join(HOME, 'Library', 'Application Support', 'LM Studio', 'settings.json')].filter(Boolean);
  for (const f of files) { const j = readJSON(f); if (j && typeof j.downloadsFolder === 'string' && j.downloadsFolder.trim()) return path.resolve(j.downloadsFolder); }
  return path.join(HOME, '.lmstudio', 'models');
}
// Tests describe disks with KEEP_DEVICES and KEEP_DRIVE_TYPES: JSON objects that map a folder prefix to a value.
function byPrefix(envName, p) {
  try { const m = JSON.parse(process.env[envName] || 'null'); if (!m) return undefined; const r = path.resolve(p);
    const hit = Object.keys(m).filter(k => r === path.resolve(k) || r.startsWith(path.resolve(k) + path.sep)).sort((a, b) => b.length - a.length)[0];
    return hit === undefined ? null : m[hit]; } catch { return undefined; }
}
// Which disk a folder is on, so a hard link is only tried where it can work.
function deviceOf(p) {
  const t = byPrefix('KEEP_DEVICES', p); if (t !== undefined) return t;
  try { let d = path.resolve(p); while (!fs.existsSync(d)) { const up = path.dirname(d); if (up === d) return null; d = up; } return fs.statSync(d).dev; } catch { return null; }
}
// SSD or HDD where Windows can tell; null when unknown.
const DRIVE_TYPES = {};
function driveType(p) {
  const t = byPrefix('KEEP_DRIVE_TYPES', p); if (t !== undefined) return t ? String(t).toUpperCase() : null;
  const letter = path.parse(path.resolve(p)).root.replace(/[\\/:]+$/, '').toUpperCase();
  if (process.platform !== 'win32' || !/^[A-Z]$/.test(letter)) return null;
  if (letter in DRIVE_TYPES) return DRIVE_TYPES[letter];
  let type = null;
  try {
    const r = spawnSync('powershell', ['-NoProfile', '-Command', `$n = (Get-Partition -DriveLetter ${letter} | Get-Disk).Number; (Get-PhysicalDisk | Where-Object DeviceId -eq $n).MediaType`], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    const v = String(r.stdout || '').trim().toUpperCase(); if (v === 'SSD' || v === 'HDD') type = v;
  } catch { /* unknown */ }
  return (DRIVE_TYPES[letter] = type);
}
function cmpVer(a, b) { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; }

// ---------- settings ----------
function loadSettings() {
  let s = readJSON(SETTINGS);
  if (!s) { const old = readJSON(OLD_SETTINGS); if (old) { s = old; if (!s.format) s.format = formatFor(s.engine); } }
  // Older versions and hand-edited files store memory the way it is sold (64, 24). This version stores
  // exact decimal GB (68.7, 25.8) and marks it. Convert once, so fit and labels are right.
  // Converted in memory only: reading settings never writes. The next setup or settings --set saves it.
  if (s && s.mem_units !== 'decimal') {
    for (const k of ['ram_gb', 'vram_gb']) if (Number.isInteger(Number(s[k])) && Number(s[k]) > 0) s[k] = gb(Number(s[k]) * 2 ** 30);
    s.mem_units = 'decimal';
  }
  return s;
}
function needSettings() {
  const s = loadSettings();
  if (!s || !s.archive) fail('No settings yet. Run setup first: ask the user for the archive folder, a second-copy folder (or none) and the engine they run models with.', { need: 'setup', settings_path: SETTINGS });
  if (!fs.existsSync(s.archive)) fail(`The archive folder ${s.archive} is not reachable. Is the drive plugged in? Nothing was saved anywhere else.`);
  return s;
}
function formatFor(engine) { return /mlx/i.test(engine || '') ? 'mlx' : (/transformers|vllm|sglang/i.test(engine || '') ? 'safetensors' : 'gguf'); }

// ---------- detect ----------
function detect() {
  const ram = gb(os.totalmem());
  const platform = process.platform;
  let gpu = null, vram = 0, unified = false;
  const nv = run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']);
  if (nv) {
    const rows = nv.split(/\r?\n/).map(l => l.split(',').map(x => x.trim())).filter(r => r.length >= 2 && !isNaN(Number(r[1])));
    if (rows.length) { gpu = rows.map(r => r[0]).join(' + '); vram = gb(rows.reduce((t, r) => t + Number(r[1]) * 1048576, 0)); }
  } else if (platform === 'darwin' && os.arch() === 'arm64') {
    gpu = 'Apple Silicon'; unified = true;
  } else if (platform === 'win32') {
    const n = run('powershell', ['-NoProfile', '-Command', "(Get-CimInstance Win32_VideoController).Name -join ' + '"]);
    if (n) gpu = n;
  }
  const engines = {};
  const tries = [['ollama', 'ollama', ['--version']], ['llama.cpp', 'llama-server', ['--version']], ['lm studio', 'lms', ['version']]];
  for (const [name, c, a] of tries) {
    const v = run(c, a);
    if (v === null) continue;
    const clean = v.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
    const m = clean.match(/v?\d+\.\d+(?:\.\d+)?(?:[-+.][\w.]+)?/);
    engines[name] = m ? m[0] : 'installed';
  }
  return { platform, ram_gb: ram, gpu, vram_gb: vram, unified_memory: unified, engines };
}

// ---------- fit ----------
// fast:    the file fits in graphics memory with 2 GB to spare (shared memory on Apple Silicon: 75% of RAM, 4 GB spare).
// works:   it fits across graphics memory and RAM, keeping 8 GB of RAM free for everything else. Slower.
// too big: neither.
// RAM left free for everything else: 8 GB, or 40% on machines with less than 20 GB.
function reserveGB(s) { return Math.min(8, s.ram_gb * 0.4); }
function fit(sizeBytes, s) {
  const size = sizeBytes / GB;
  if (s.unified_memory) {
    if (size + 4 <= s.ram_gb * 0.75) return 'fast';
    if (size + 6 <= s.ram_gb) return 'works';
    return 'too big';
  }
  if (s.vram_gb > 0 && size + 2 <= s.vram_gb) return 'fast';
  if (size + 2 <= (s.vram_gb || 0) + Math.max(0, s.ram_gb - reserveGB(s))) return 'works';
  return 'too big';
}
// ---------- speed estimate ----------
// Generating a token means reading the model's active weights once, so speed is roughly memory speed
// divided by the bytes read per token, split between graphics memory and system RAM. The efficiency
// factors are calibrated on published measurements (RTX 3090: about 110 tokens/s for Qwen3.6-35B-A3B
// Q4_K_M, about 100 for a 9B dense Q4). It is an estimate: real speed varies with drivers and settings.
const GPU_BW = [ // GB/s, most specific names first
  [/5090/, 1792], [/5080/, 960], [/5070 ?ti/, 896], [/5070/, 672], [/5060/, 448],
  [/4090/, 1008], [/4080/, 717], [/4070 ?ti ?super/, 672], [/4070/, 504], [/4060 ?ti/, 288], [/4060/, 272],
  [/3090/, 936], [/3080 ?ti/, 912], [/3080/, 760], [/3070/, 448], [/3060 ?ti/, 448], [/3060/, 360], [/3050/, 224],
  [/2080 ?ti/, 616], [/2080/, 448], [/2070/, 448], [/2060/, 336], [/titan rtx/, 672],
  [/a6000/, 768], [/a5000/, 768], [/a4000/, 448], [/p40/, 346], [/v100/, 900], [/a100/, 1555], [/h100/, 2000],
  [/9070/, 640], [/7900 ?xtx/, 960], [/7900/, 800], [/7800/, 624], [/7700/, 432], [/7600/, 288], [/6900|6800/, 512], [/6700/, 384],
];
const APPLE_BW = [[/m4 max/, 546], [/m4 pro/, 273], [/m4/, 120], [/m3 max/, 400], [/m3 pro/, 150], [/m3/, 100],
  [/ultra/, 800], [/m2 max/, 400], [/m2 pro/, 200], [/m2/, 100], [/m1 max/, 400], [/m1 pro/, 200], [/m1/, 68]];
const RAM_BW = 50; // GB/s, typical dual-channel desktop or laptop memory
function memBandwidth(s) {
  const n = String(s.gpu || '').toLowerCase();
  if (s.unified_memory) { for (const [re, bw] of APPLE_BW) if (re.test(n)) return bw; return 150; }
  for (const [re, bw] of GPU_BW) if (re.test(n)) return bw;
  const v = s.vram_gb || 0;
  return v >= 20 ? 800 : v >= 14 ? 450 : v >= 10 ? 360 : v > 0 ? 250 : 0;
}
function estimateTps(p, s) {
  const size = Number(p.size_gb), total = Number(p.params_b), active = Number(p.active_b) || total;
  if (!size || !total) return null;
  const perToken = size * Math.min(1, active / total); // GB read per token
  const moe = active < total * 0.7;
  const bw = memBandwidth(s);
  let t;
  if (s.unified_memory) t = perToken / (bw * (moe ? 0.3 : 0.6));
  else {
    const onGpu = bw ? Math.min(1, Math.max(0, (s.vram_gb || 0) - 2) / size) : 0;
    t = (onGpu ? perToken * onGpu / (bw * (moe ? 0.25 : 0.6)) : 0) + perToken * (1 - onGpu) / (RAM_BW * 0.6);
  }
  const tps = 1 / t;
  return tps >= 20 ? Math.round(tps / 5) * 5 : Math.max(1, Math.round(tps));
}
function speedWords(tps) {
  if (tps == null) return 'speed unknown';
  const feel = tps >= 40 ? 'fast' : tps >= 15 ? 'comfortable to read along' : tps >= 6 ? 'usable, a little slow' : 'slow';
  return `about ${tps} tokens/s, ${feel}`;
}

// Starter rule: the largest tier that runs fully on the graphics card; otherwise the largest that runs
// with room to spare. Small and floor only need to run at all.
function roomy(sizeGB, s) {
  if (s.unified_memory) return sizeGB + 6 <= s.ram_gb * 0.9;
  return sizeGB + 2 <= 0.8 * ((s.vram_gb || 0) + Math.max(0, s.ram_gb - reserveGB(s)));
}
function starterFor(starters, s) {
  for (const tier of ['large', 'mid', 'small', 'floor']) {
    const p = starters.find(x => x.role === tier && !x.withdrawn);
    if (!p || !p.size_gb) continue;
    const f = fit(p.size_gb * GB, s);
    if (f === 'fast') return { p, f, why: 'it runs fully on your graphics card' };
    if (f === 'works' && (tier === 'small' || tier === 'floor' || roomy(p.size_gb, s))) return { p, f, why: tier === 'floor' ? 'it is the one that fits this machine' : 'it runs on this machine with room to spare' };
  }
  return null;
}
const FIT_WORDS = { fast: 'runs fully on your graphics card', works: 'runs, partly from system memory, so slower', 'too big': 'too big for this machine', unknown: 'fit unknown' };

// ---------- picks log ----------
function parsePicks(md) {
  const sections = []; let cur = null, block = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    let m;
    if ((m = line.match(/^##\s+(\d{4}-\d{2}-\d{2})\s*$/))) { cur = { date: m[1], picks: [] }; sections.push(cur); block = null; continue; }
    if (/^##\s+starters\s*$/i.test(line)) { cur = { date: 'starters', picks: [] }; sections.push(cur); block = null; continue; }
    if (/^##\s/.test(line)) { cur = null; block = null; continue; }
    if (cur && (m = line.match(/^###\s+(pick|small|mid|large|floor)\s*$/i))) { block = { role: m[1].toLowerCase() }; cur.picks.push(block); continue; }
    if (/^#/.test(line)) { block = null; continue; }
    if (cur && block && (m = line.match(/^-\s*([a-z_0-9]+)\s*:\s*(.*)$/))) block[m[1]] = m[2].trim();
  }
  const valid = [], rejected = [];
  for (const s of sections) for (const p of s.picks) {
    p.date = s.date;
    const problems = [];
    if (!REPO_RE.test(p.repo || '')) problems.push('repo');
    if (p.commit && !/^[0-9a-f]{40}$/.test(p.commit)) problems.push('commit');
    if (p.sha256 && !/^[0-9a-f]{64}$/.test(p.sha256)) problems.push('sha256');
    p.aliases = (p.aliases || '').split(',').map(x => x.trim()).filter(Boolean);
    p.withdrawn = /^withdrawn/i.test(p.status || '');
    p.size_gb = Number(p.size_gb) || null;
    if (problems.length) rejected.push({ date: s.date, role: p.role, problems }); else valid.push(p);
  }
  const starters = valid.filter(p => p.date === 'starters');
  const picks = valid.filter(p => p.date !== 'starters' && (p.role === 'pick' || p.role === 'small'));
  picks.sort((a, b) => b.date.localeCompare(a.date) || (a.role === 'pick' ? -1 : 1));
  return { picks, starters, rejected };
}
async function fetchPicks() {
  try { return parsePicks(await getText(PICKS_URL)); } catch (e) { return { picks: [], starters: [], rejected: [], error: String(e.message || e) }; }
}
function manifestText(s) { try { return fs.readFileSync(path.join(s.archive, 'MANIFEST.md'), 'utf8'); } catch { return ''; } }
function isKept(s, repo, file) {
  return manifestText(s).split(/\r?\n/).some(l => l.includes(`| ${repo} |`) && (!file || file === '-' || l.includes(`| ${file} |`)));
}
function matchName(name, picks) {
  const n = norm(name);
  if (!n) return [];
  return picks.filter(p => !p.withdrawn && (norm(p.repo) === n || norm(p.repo.split('/')[1]) === n || p.aliases.some(a => norm(a) === n)));
}

// ---------- Hugging Face ----------
function makerFor(core) { for (const [re, org] of MAKERS) if (re.test(core)) return org; return null; }
async function search(name, s) {
  const tokens = String(name).toLowerCase().split(/[\s_/]+/).filter(Boolean);
  const variants = tokens.filter(t => VARIANTS.includes(t));
  const core = tokens.filter(t => !VARIANTS.includes(t));
  const coreN = norm(core.join(''));
  if (!coreN) return [];
  const queries = [...new Set([String(name), core.join('-'), core.join(''), core.join(' '), core[0], ...variants].filter(q => q && q.length > 1))];
  const gguf = s && s.format === 'gguf';
  const mlx = s && s.format === 'mlx';
  const seen = new Map();
  for (const q of queries) {
    const url = `${HF}/api/models?search=${encodeURIComponent(q)}&sort=downloads&direction=-1&limit=100${gguf ? '&filter=gguf' : ''}${mlx ? '&filter=mlx' : ''}`;
    try { for (const r of await getJSON(url)) if (!seen.has(r.id)) seen.set(r.id, r); } catch { /* try the next query */ }
  }
  const maker = makerFor(coreN);
  return [...seen.values()].filter(r => {
    const nm = norm(r.id.split('/')[1]);
    return nm.includes(coreN) && variants.every(v => r.id.toLowerCase().includes(v));
  }).map(r => {
    const owner = r.id.split('/')[0];
    const name = r.id.split('/')[1].toLowerCase();
    const extra = VARIANTS.filter(v => !variants.includes(v) && v !== 'instruct' && name.includes(v)).length;
    let tier = 3;
    if (maker && owner.toLowerCase() === maker.toLowerCase()) tier = 1;
    else if (CONVERTERS.includes(owner)) tier = 2 + CONVERTERS.indexOf(owner) / 10;
    if (mlx && owner === 'mlx-community') tier = 1.5;
    // On MLX each bit width is its own repo: 4-bit is the usual best balance.
    const bits = mlx ? (/4bit/.test(name) ? 0 : /[568]bit/.test(name) ? 1 : 2) : 0;
    const exact = norm(name).replace(/(gguf|mlx|\d+bit)+$/, '').replace(/instruct$/, '') === coreN ? 0 : 1;
    return { id: r.id, owner, downloads: r.downloads || 0, last_modified: r.lastModified || null, tier, extra, exact, bits };
  }).sort((a, b) => a.extra - b.extra || a.bits - b.bits || a.exact - b.exact || a.tier - b.tier || b.downloads - a.downloads);
}
function isModelFile(p, format) {
  const b = path.basename(p).toLowerCase();
  // Leave out helper files that ship next to a model and can't run on their own: vision projectors (mmproj),
  // speculative-decoding drafters (draft, dflash, mtp, speculator) and importance matrices (imatrix).
  if (format === 'gguf') return b.endsWith('.gguf') && !/mmproj|^mtp-|-mtp[-.]|draft|dflash|speculator|imatrix/.test(b);
  return b.endsWith('.safetensors');
}
function groupFiles(files, format) {
  if (format !== 'gguf') {
    const shards = files.filter(f => isModelFile(f.path, 'safetensors') && !f.path.includes('/'));
    if (!shards.length) return [];
    const extras = files.filter(f => /\.(json|txt|model|jinja|tiktoken)$/i.test(f.path) && !f.path.includes('/'));
    const all = [...shards, ...extras];
    return [{ name: format === 'mlx' ? 'MLX model' : 'full model (safetensors)', files: all, size: all.reduce((t, f) => t + f.size, 0), quant: format === 'mlx' ? 'MLX' : 'FULL' }];
  }
  const groups = new Map();
  for (const f of files.filter(f => isModelFile(f.path, 'gguf'))) {
    const key = f.path.replace(/-\d{5}-of-\d{5}\.gguf$/i, '.gguf');
    if (!groups.has(key)) groups.set(key, { name: key, files: [], size: 0 });
    const g = groups.get(key); g.files.push(f); g.size += f.size;
  }
  for (const g of groups.values()) {
    const m = path.basename(g.name).match(/(IQ\d_[A-Z0-9]+(?:_[A-Z0-9]+)?|Q\d_K(?:_[SMLX]+)?|Q\d_\d|BF16|F16|F32)/i);
    g.quant = m ? m[1].toUpperCase() : 'UNKNOWN';
  }
  return [...groups.values()].sort((a, b) => a.size - b.size);
}
function pickFile(groups, s, wanted) {
  if (wanted) {
    const g = groups.find(x => x.name === wanted || path.basename(x.name) === wanted || x.files.some(f => f.path === wanted));
    if (g) return { g, why: 'the file you named' };
  }
  const sane = groups.filter(g => !/^(F32|F16|BF16)$/.test(g.quant));
  const pool = sane.length ? sane : groups;
  // 1- and 2-bit files are noticeably weaker: use them only when nothing better runs at all.
  const weak = g => /^(IQ1|IQ2|Q2)/.test(g.quant);
  const strong = pool.filter(g => !weak(g));
  const fast = strong.filter(g => fit(g.size, s) === 'fast');
  if (fast.length) return { g: fast[fast.length - 1], why: 'the largest file that runs fully on your graphics card' };
  const works = strong.filter(g => fit(g.size, s) === 'works');
  const q4 = works.find(g => g.quant === 'Q4_K_M');
  if (q4) return { g: q4, why: 'nothing fits your graphics card alone, and Q4_K_M is the usual best balance' };
  const upToQ4 = works.filter(g => !/^Q[5-8]/.test(g.quant));
  if (upToQ4.length) return { g: upToQ4[upToQ4.length - 1], why: 'the largest file that runs on this machine' };
  if (works.length) return { g: works[0], why: 'the smallest file that runs on this machine' };
  const weakFit = pool.filter(g => weak(g) && fit(g.size, s) !== 'too big');
  if (weakFit.length) return { g: weakFit[weakFit.length - 1], why: 'the only kind of file that runs on this machine, a 1- or 2-bit one, which is noticeably weaker than the full model' };
  return { g: null, why: 'no file of this model fits this machine' };
}
function licenseOf(info) {
  const t = (info.tags || []).find(x => x.startsWith('license:'));
  return (info.cardData && info.cardData.license) || (t ? t.slice(8) : 'unknown');
}
function treeFiles(tree) {
  return tree.filter(t => t.type === 'file').map(t => ({ path: t.path, size: (t.lfs && t.lfs.size) || t.size || 0, sha256: t.lfs ? t.lfs.oid : null }));
}

// ---------- background jobs ----------
function jobPath(dest) { return path.join(dest, '.keep-job.json'); }
// The download job of a kept model, found by its repo id or folder name. Never guesses.
function keptJob(s, target) {
  const t = String(target || '');
  const folder = t.includes('/') ? t.split('/')[1] : t;
  if (!folder) return null;
  let dir = path.join(s.archive, folder);
  if (!fs.existsSync(jobPath(dir))) {
    const hit = fs.existsSync(s.archive) ? fs.readdirSync(s.archive).find(d => norm(d) === norm(folder)) : null;
    if (!hit) return null;
    dir = path.join(s.archive, hit);
  }
  const job = readJSON(jobPath(dir));
  return job && job.kind === 'download' ? job : null;
}
function needKept(s, pos, opt, what) {
  const target = pos[0] || (opt.dest && opt.dest !== true ? path.basename(String(opt.dest)) : null);
  if (!target) fail(`${what} needs the model: the repo id (owner/name) or its folder name in your archive.`);
  const job = keptJob(s, target);
  if (!job) fail(`${target} is not in your archive, or it was kept before this version of The Holdout. Get it with download first.`);
  if (job.state !== 'done') fail(`${target} has not finished downloading and checking yet. Follow it with status.`);
  return job;
}
function findJob(destOpt) {
  if (destOpt && destOpt !== true) return jobPath(String(destOpt));
  const last = readJSON(path.join(SETTINGS_DIR, 'last-job.json'));
  return last ? last.job : null;
}
function startWorker(job) {
  writeJSON(jobPath(job.dest), job);
  writeJSON(path.join(SETTINGS_DIR, 'last-job.json'), { job: jobPath(job.dest) });
  const log = fs.openSync(path.join(os.tmpdir(), 'keep-job.log'), 'a');
  const child = spawn(process.execPath, [SELF, '_worker', jobPath(job.dest)], { detached: true, stdio: ['ignore', log, log], windowsHide: true, env: process.env });
  child.unref();
  return child.pid;
}
function downloadJobOf(job) {
  if (!job) return null;
  if (job.kind === 'download') return job;
  return readJSON(jobPath(job.kind === 'copy' ? job.src : job.dest));
}
function alive(pid) { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
async function sha256File(file, onBytes) {
  const h = crypto.createHash('sha256');
  for await (const c of fs.createReadStream(file, { highWaterMark: 4 << 20 })) { h.update(c); onBytes(c.length); }
  return h.digest('hex');
}
async function downloadOne(job, f, tick) {
  const final = path.join(job.dest, f.path);
  const part = `${final}.part`;
  fs.mkdirSync(path.dirname(final), { recursive: true });
  if (fs.existsSync(final) && fs.statSync(final).size === f.size) return;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    if (have === f.size) break;
    try {
      const url = `${HF}/${job.repo}/resolve/${job.revision}/${f.path.split('/').map(encodeURIComponent).join('/')}`;
      const r = await fetch(url, { headers: { ...headers(), ...(have ? { Range: `bytes=${have}-` } : {}) } });
      if (r.status === 401 || r.status === 403) throw Object.assign(new Error('this model is gated or private. Accept its terms on Hugging Face first'), { fatal: true });
      if (!(r.status === 200 || r.status === 206)) throw new Error(`HTTP ${r.status}`);
      const append = r.status === 206 && have > 0;
      if (!append && have) job.progress.done -= have;
      const ws = fs.createWriteStream(part, { flags: append ? 'a' : 'w' });
      await pipeline(Readable.fromWeb(r.body), async function* (src) { for await (const c of src) { job.progress.done += c.length; tick(); yield c; } }, ws);
      if (fs.statSync(part).size === f.size) break;
      throw new Error('the download ended early');
    } catch (e) {
      if (e.fatal || attempt === 6) throw e;
      job.note = `retrying after: ${e.message}`; tick(true);
      await new Promise(res => setTimeout(res, Math.min(60000, 2000 * 2 ** attempt)));
    }
  }
  fs.renameSync(part, final);
}
async function worker(jobFile) {
  const job = readJSON(jobFile);
  let last = 0; const samples = [];
  const tick = (force) => {
    const now = Date.now();
    if (!force && now - last < 1000) return;
    last = now;
    samples.push([now, job.progress.done]);
    while (samples.length > 2 && now - samples[0][0] > 120000) samples.shift();
    const [t0, d0] = samples[0];
    job.progress.speed = now > t0 ? Math.max(0, (job.progress.done - d0) / ((now - t0) / 1000)) : 0;
    if (job.progress.done > (job.progress.high || 0)) { job.progress.high = job.progress.done; job.progress.moved_at = now; }
    job.updated_at = now;
    writeJSON(jobFile, job);
  };
  if (job.kind === 'register') {
    job.pid = process.pid; job.state = 'registering'; job.updated_at = Date.now(); writeJSON(jobFile, job);
    const r = sh('ollama', ['create', job.name, '-f', job.modelfile], { maxBuffer: 64 << 20 });
    const check = sh('ollama', ['show', job.name, '--modelfile']);
    if (r.status === 0 && check.status === 0) job.state = 'done';
    else { job.state = 'failed'; job.error = String((r.stderr || r.stdout || (r.error && r.error.message) || 'ollama create failed')).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').trim().split(/\r?\n/).slice(-3).join(' '); }
    job.finished_at = Date.now(); writeJSON(jobFile, job);
    return;
  }
  try {
    job.pid = process.pid; job.state = job.kind === 'copy' ? 'copying' : 'downloading';
    job.progress = { done: 0, total: job.progress.total, moved_at: Date.now() };
    if (job.kind === 'download') {
      for (const f of job.files) {
        const final = path.join(job.dest, f.path);
        job.progress.done += fs.existsSync(final) ? fs.statSync(final).size : (fs.existsSync(`${final}.part`) ? fs.statSync(`${final}.part`).size : 0);
      }
      tick(true);
      for (const f of job.files) { job.current = f.path; await downloadOne(job, f, tick); }
      for (const x of job.extras || []) {
        try { const r = await fetch(`${HF}/${job.repo}/resolve/${job.revision}/${x}`, { headers: headers() }); if (r.ok) fs.writeFileSync(path.join(job.dest, x), Buffer.from(await r.arrayBuffer())); } catch { /* optional file */ }
      }
    } else {
      tick(true);
      for (const f of job.files) {
        job.current = f.path;
        const dst = path.join(job.dest, f.path);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        await pipeline(fs.createReadStream(path.join(job.src, f.path), { highWaterMark: 4 << 20 }), async function* (src) { for await (const c of src) { job.progress.done += c.length; tick(); yield c; } }, fs.createWriteStream(dst));
      }
      for (const x of job.extras || []) { try { fs.copyFileSync(path.join(job.src, x), path.join(job.dest, x)); } catch { /* optional file */ } }
    }
    job.state = 'checking'; job.progress = { done: 0, total: job.progress.total, moved_at: Date.now() }; samples.length = 0; tick(true);
    const sums = [], problems = [];
    for (const f of job.files) {
      job.current = f.path;
      const got = await sha256File(path.join(job.dest, f.path), n => { job.progress.done += n; tick(); });
      sums.push(`${got}  ${f.path}`);
      const expect = [f.sha256, f.sha256_log].filter(Boolean);
      if (expect.some(e => e !== got)) problems.push({ file: f.path, expected: expect, got });
    }
    if (job.kind === 'download') {
      // Merge with checksums of other files kept in the same folder, one line per file.
      const cf = path.join(job.dest, 'checksums.txt');
      const keep = fs.existsSync(cf) ? fs.readFileSync(cf, 'utf8').split(/\r?\n/).filter(l => l.trim() && !job.files.some(f => l.endsWith(`  ${f.path}`))) : [];
      fs.writeFileSync(cf, [...keep, ...sums].join('\n') + '\n');
    }
    job.problems = problems; job.state = problems.length ? 'mismatch' : 'done'; job.finished_at = Date.now(); tick(true);
  } catch (e) {
    job.state = 'failed'; job.error = String(e.message || e); tick(true);
  }
}
async function versionCheck() {
  try {
    const pkg = JSON.parse(await getText(VERSION_URL));
    const newer = cmpVer(pkg.version, VERSION) > 0;
    return { installed: VERSION, published: pkg.version, newer, say: newer ? 'A newer version of The Holdout is out. Run `pi update --extensions` to get it.' : '' };
  } catch { return { installed: VERSION, published: null, newer: false, say: '' }; }
}

// ---------- commands ----------
const commands = {
  async detect() {
    const d = detect();
    const say = `${memLabel(d.ram_gb)} RAM, ${d.gpu || 'no graphics card found'}${d.vram_gb ? ` with ${memLabel(d.vram_gb)}` : ''}${d.unified_memory ? ' (shared memory)' : ''}. Engines found: ${Object.entries(d.engines).map(([k, v]) => v === 'installed' ? k : `${k} ${v}`).join(', ') || 'none'}.`;
    out({ ok: true, ...d, say });
  },
  async settings({ opt }) {
    const s = loadSettings();
    if (!s) fail('No settings yet. Run setup first.', { need: 'setup', settings_path: SETTINGS });
    const sets = opt.set === undefined ? [] : [].concat(opt.set);
    for (const kv of sets) {
      const i = String(kv).indexOf('=');
      if (i < 1) fail(`Cannot read --set ${kv}. Use key=value.`);
      const k = kv.slice(0, i); let v = kv.slice(i + 1);
      if (k === 'second_copy' && v === 'none') v = null;
      else if (k === 'archive' || k === 'second_copy') v = path.resolve(v);
      s[k] = /^(ram_gb|vram_gb)$/.test(k) ? fromMarketed(v) : (k === 'unified_memory' ? v === 'true' : v);
      if (k === 'engine') s.format = formatFor(v);
    }
    if (sets.length) { s.updated = today(); writeJSON(SETTINGS, s); }
    out({ ok: true, settings_path: SETTINGS, settings: s, say: `Settings in ${SETTINGS}: archive ${s.archive}, second copy ${s.second_copy || 'none'}, engine ${s.engine} (${s.format} files), ${memLabel(s.ram_gb)} RAM${s.vram_gb ? `, ${memLabel(s.vram_gb)} graphics memory` : ''}.` });
  },
  async setup({ opt }) {
    if (!opt.archive || !opt.second || !opt.engine) fail('setup needs --archive DIR --second DIR|none --engine NAME. Ask the user for whichever is missing.');
    const d = detect();
    const s = {
      archive: path.resolve(String(opt.archive)), second_copy: opt.second === 'none' ? null : path.resolve(String(opt.second)),
      engine: String(opt.engine), format: formatFor(String(opt.engine)),
      ram_gb: opt.ram ? fromMarketed(opt.ram) : d.ram_gb, gpu: opt.gpu ? String(opt.gpu) : d.gpu, vram_gb: opt.vram ? fromMarketed(opt.vram) : d.vram_gb,
      unified_memory: d.unified_memory, mem_units: 'decimal', updated: today(),
    };
    fs.mkdirSync(s.archive, { recursive: true });
    writeJSON(SETTINGS, s);
    const warn = s.second_copy ? '' : ' With no second copy, your archive is a single copy, not a backup.';
    out({ ok: true, settings_path: SETTINGS, settings: s, say: `Saved settings to ${SETTINGS}. Archive: ${s.archive}. Second copy: ${s.second_copy || 'none'}. Engine: ${s.engine}. Memory: ${memLabel(s.ram_gb)} RAM${s.vram_gb ? `, ${memLabel(s.vram_gb)} on ${s.gpu}` : ''}.${warn}` });
  },
  async picks() {
    const s = needSettings();
    const { picks, rejected, error } = await fetchPicks();
    const v = await versionCheck();
    if (error) return out({ ok: false, error, update: v, say: `Could not reach the picks log (${error}).` });
    const active = picks.filter(p => !p.withdrawn);
    const newest = active.length ? active[0].date : null;
    const enrich = p => ({ ...p, fit: p.size_gb ? fit(p.size_gb * GB, s) : 'unknown', kept: isKept(s, p.repo, p.file) });
    const latest = active.filter(p => p.date === newest).map(enrich);
    const older = active.filter(p => p.date !== newest).map(enrich).filter(p => !p.kept);
    const withdrawnKept = picks.filter(p => p.withdrawn && isKept(s, p.repo, p.file)).map(p => ({ repo: p.repo, file: p.file, status: p.status }));
    const say = newest
      ? `Latest picks, ${newest}: ` + latest.map(p => `${p.role === 'pick' ? 'main pick' : 'small-machine pick'} ${p.repo} (${p.file}, ${p.size_gb} GB, ${FIT_WORDS[p.fit]}${p.kept ? ', already kept' : ''})`).join('; ') + '.'
      : 'The picks log has no active picks right now.';
    out({ ok: true, latest_date: newest, latest, older_not_kept: older, withdrawn_you_kept: withdrawnKept, rejected_entries: rejected, update: v, say });
  },
  async match({ pos }) {
    const { picks, error } = await fetchPicks();
    const m = matchName(pos.join(' '), picks);
    out({ ok: true, matches: m, log_error: error || null, say: m.length ? `That is the ${m[0].date} ${m[0].role === 'pick' ? 'main pick' : 'small-machine pick'}: ${m[0].repo}, file ${m[0].file}.` : 'That is not one of the newsletter picks.' });
  },
  async search({ pos }) {
    const s = loadSettings() || { format: 'gguf' };
    const name = pos.join(' ');
    const c = await search(name, s);
    if (!c.length) return out({ ok: false, results: [], say: `Nothing on Hugging Face clearly matches "${name}". Ask the user for a link or the exact repo name.` });
    const top = c.slice(0, 3);
    out({ ok: true, results: top, say: `Best match: ${top[0].id} (${top[0].downloads.toLocaleString('en-US')} downloads).` + (top.length > 1 ? ` Alternatives: ${top.slice(1).map(x => x.id).join(', ')}.` : '') });
  },
  async choose({ pos, opt }) {
    const s = needSettings();
    const repo = pos[0];
    if (!REPO_RE.test(repo || '')) fail('choose needs a Hugging Face repo id like owner/name.');
    let info;
    try { info = await getJSON(`${HF}/api/models/${repo}`); } catch (e) { fail(e.status === 404 || e.status === 401 ? `${repo} does not exist on Hugging Face, or it is private.` : `Could not reach Hugging Face: ${e.message}`); }
    const { picks, starters } = await fetchPicks();
    const logPick = picks.find(p => p.repo === repo && !p.withdrawn) || (starters || []).find(p => p.repo === repo && !p.withdrawn);
    const revision = opt.revision || (logPick && logPick.commit) || info.sha;
    let tree;
    try { tree = await getJSON(`${HF}/api/models/${repo}/tree/${revision}?recursive=true`); } catch (e) { fail(`Could not list the files of ${repo} at ${revision.slice(0, 8)}: ${e.message}. The published version may have been removed.`); }
    const files = treeFiles(tree);
    let groups = groupFiles(files, s.format);
    let format = s.format;
    if (!groups.length && s.format !== 'safetensors') { groups = groupFiles(files, 'safetensors'); format = 'safetensors'; }
    if (!groups.length) fail(`${repo} has no model files this tool knows how to keep.`);
    let wanted = opt.file && opt.file !== true ? String(opt.file) : null; let why = null;
    if (!wanted && logPick && logPick.file && logPick.file !== '-') {
      const g = groups.find(x => x.name === logPick.file);
      if (g && fit(g.size, s) !== 'too big') { wanted = logPick.file; why = `the newsletter's recommended file (${logPick.date} pick)`; }
    }
    const choice = pickFile(groups, s, wanted);
    const license = licenseOf(info);
    const gated = !!info.gated && info.gated !== 'false';
    const all = groups.map(g => ({ file: g.name, quant: g.quant, size_gb: gb(g.size), fit: fit(g.size, s) }));
    if (!choice.g) return out({ ok: false, repo, files: all, say: `None of ${repo}'s files fit this machine (${memLabel(s.ram_gb)} RAM${s.vram_gb ? `, ${memLabel(s.vram_gb)} graphics memory` : ''}).` });
    const g = choice.g;
    const dest = path.join(s.archive, repo.split('/')[1]);
    const free = freeBytes(s.archive);
    const enough = free === null || free > g.size + GB;
    const permissive = PERMISSIVE.test(license);
    const licenseNote = permissive ? '' : ` Note: this model comes with its own license (${license}). Respecting it is up to you: ${HF}/${repo}`;
    const fromLog = !!(logPick && logPick.file === g.name);
    const warnFormat = format !== s.format ? ` This repo has no ${s.format} files, only full-precision ones, which ${s.engine} may not load directly.` : '';
    out({
      ok: true, repo, revision, pinned_by_newsletter: !!(logPick && logPick.commit === revision), latest_revision: info.sha, gated, license, permissive,
      choice: { file: g.name, parts: g.files.map(f => f.path), quant: g.quant, size_gb: gb(g.size), fit: fit(g.size, s), why: why || choice.why, sha256_from_log: fromLog ? logPick.sha256 || null : null },
      dest, free_gb: free === null ? null : gb(free), enough_space: enough, files: all,
      say: `${repo}: ${g.name} (${fmtGB(g.size)} GB, ${FIT_WORDS[fit(g.size, s)]}), chosen as ${why || choice.why}. Destination: ${dest}.`
        + (enough ? '' : ` Not enough free space: ${gb(free)} GB free, ${fmtGB(g.size + GB)} GB needed.`)
        + (gated ? ' This model is gated: accept its terms on Hugging Face in your browser first.' : '') + warnFormat + licenseNote,
    });
  },
  async check({ pos, opt }) {
    const s = needSettings();
    const repo = pos[0]; const file = opt.file && opt.file !== true ? String(opt.file) : null;
    const kept = isKept(s, repo, file);
    const [owner, name] = String(repo || '/').split('/');
    const spots = [
      path.join(HOME, '.cache', 'huggingface', 'hub', `models--${owner}--${name}`),
      path.join(lmsModelsDir(), owner, name), path.join(HOME, '.lmstudio', 'models', owner, name), path.join(HOME, '.cache', 'lm-studio', 'models', owner, name),
      path.join(HOME, '.ollama', 'models', 'manifests', 'hf.co', owner, name),
    ].filter((p, i, all) => all.indexOf(p) === i && fs.existsSync(p));
    out({ ok: true, kept, elsewhere: spots, say: kept ? `${repo} is already in your archive.` : spots.length ? `Not in your archive yet, but a copy exists at ${spots.join(', ')}.` : `${repo} is not in your archive yet.` });
  },
  async download({ pos, opt }) {
    const s = needSettings();
    const repo = pos[0];
    if (!REPO_RE.test(repo || '')) fail('download needs a Hugging Face repo id.');
    if (!opt.file || opt.file === true || !opt.revision || opt.revision === true) fail('download needs --file and --revision. Run choose first and use its values.');
    let tree;
    try { tree = await getJSON(`${HF}/api/models/${repo}/tree/${opt.revision}?recursive=true`); } catch (e) { fail(`Could not list ${repo} at that revision: ${e.message}`); }
    const all = treeFiles(tree);
    const want = String(opt.file);
    const parts = want === 'full model (safetensors)' || want === 'MLX model'
      ? groupFiles(all, want === 'MLX model' ? 'mlx' : 'safetensors')[0]?.files || []
      : all.filter(t => t.path === want || t.path.replace(/-\d{5}-of-\d{5}\.gguf$/i, '.gguf') === want);
    if (!parts.length) fail(`${want} is not in ${repo} at that revision.`);
    const files = parts.map(f => ({ ...f, sha256_log: null }));
    if (opt.sha256 && opt.sha256 !== true && files.length === 1) files[0].sha256_log = String(opt.sha256).toLowerCase();
    const dest = path.join(s.archive, repo.split('/')[1]);
    const total = files.reduce((t, f) => t + f.size, 0);
    const prior = readJSON(jobPath(dest));
    if (prior && alive(prior.pid) && /downloading|checking|copying|starting/.test(prior.state)) return out({ ok: true, already_running: true, dest, say: `A job for ${repo} is already running. Follow it with status.` });
    const free = freeBytes(s.archive);
    const have = files.reduce((t, f) => { const p = path.join(dest, f.path); return t + (fs.existsSync(p) ? f.size : (fs.existsSync(`${p}.part`) ? fs.statSync(`${p}.part`).size : 0)); }, 0);
    if (free !== null && free < total - have + GB) fail(`Not enough free space in ${s.archive}: ${gb(free)} GB free, ${fmtGB(total - have + GB)} GB needed.`);
    const extras = all.map(t => t.path).filter(p => /^(LICENSE(\.[a-z]+)?|README\.md|NOTICE)$/i.test(p));
    const job = { kind: 'download', repo, revision: String(opt.revision), dest, files, extras, progress: { done: 0, total }, state: 'starting', started_at: Date.now(), date: today() };
    fs.mkdirSync(dest, { recursive: true });
    const pid = startWorker(job);
    out({ ok: true, dest, pid, total_gb: gb(total), resumed_gb: gb(have), say: `${have ? 'Resumed' : 'Started'} downloading ${want} (${fmtGB(total)} GB) to ${dest}. It runs in the background; follow it with status.` });
  },
  async status({ opt }) {
    const jf = findJob(opt.dest); const job = jf ? readJSON(jf) : null;
    if (!job) return out({ ok: false, say: 'No download or copy has been started.' });
    if (job.kind === 'register') {
      const running = alive(job.pid);
      let say;
      if (job.state === 'done') say = `Added to Ollama as ${job.name}. Run it with: ollama run ${job.name}`;
      else if (job.state === 'failed') say = `Ollama could not add it: ${job.error}`;
      else if (!running && job.state !== 'starting') say = 'Adding to Ollama stopped before it finished. Run register again.';
      else say = `Adding ${job.name} to Ollama. Ollama copies the file into its own store, which takes a few minutes for big models.`;
      return out({ ok: job.state !== 'failed', state: job.state, kind: 'register', running, say });
    }
    const p = job.progress || { done: 0, total: 0 };
    const pct = p.total ? Math.floor(p.done * 100 / p.total) : 0;
    const label = path.basename(job.current || (job.files[0] && job.files[0].path) || job.repo);
    const verb = { starting: 'Starting', downloading: 'Downloading', copying: 'Copying', checking: 'Checking' }[job.state];
    const running = alive(job.pid);
    let say;
    if (verb) {
      say = `${verb} ${label}: ${fmtGB(p.done)} of ${fmtGB(p.total)} GB (${pct}%)`;
      // Big files: no time estimate until 10% is done, because early speeds are not yet a fair guide.
      if (p.speed > 0) say += `, ${Math.round(p.speed / 1e6)} MB/s, ` + (pct < 10 && p.total > 1e9 ? 'working out the time left' : `${fmtLeft((p.total - p.done) / p.speed)} left`);
      const idle = Date.now() - (p.moved_at || job.updated_at || job.started_at);
      if (!running && job.state !== 'starting') say += `. The job has stopped. Run the same ${job.kind} command again to resume.`;
      else if (idle > 300000) say += `. No progress for ${Math.round(idle / 60000)} min, so it looks stalled.${job.note ? ` Last note: ${job.note}.` : ''}`;
    } else if (job.state === 'done') {
      say = job.kind === 'copy'
        ? `Second copy done and checked: every file matches. ${job.dest}`
        : `Download done and checked: the SHA-256 matches Hugging Face${job.files.some(f => f.sha256_log) ? ' and the newsletter\'s published checksum' : ''}. Saved in ${job.dest}.`;
    } else if (job.state === 'mismatch') {
      say = `STOP: ${job.problems.map(x => x.file).join(', ')} does not match the expected checksum. Do not use it. Please report it at ${ISSUES}`;
    } else if (job.state === 'failed') say = `The ${job.kind} failed: ${job.error}. Run the same command again to resume.`;
    else say = `Job state: ${job.state}.`;
    out({ ok: !['mismatch', 'failed'].includes(job.state), state: job.state, kind: job.kind, running, percent: pct, done_gb: gb(p.done), total_gb: gb(p.total), dest: job.dest, say });
  },
  async copy({ pos, opt }) {
    const s = needSettings();
    if (!s.second_copy) return out({ ok: false, say: 'No second-copy folder is set, so your archive is a single copy, not a backup. Set one with: settings --set second_copy=<folder>' });
    const dl = needKept(s, pos, opt, 'copy');
    const dest = path.join(s.second_copy, path.basename(dl.dest));
    const files = dl.files.map(f => ({ ...f }));
    const total = files.reduce((t, f) => t + f.size, 0);
    const free = freeBytes(s.second_copy);
    if (free !== null && free < total + GB) fail(`Not enough space for the second copy: ${gb(free)} GB free, ${fmtGB(total + GB)} GB needed.`);
    fs.mkdirSync(dest, { recursive: true });
    const job = { kind: 'copy', repo: dl.repo, revision: dl.revision, src: dl.dest, dest, files, extras: [...(dl.extras || []), 'checksums.txt', 'DOWNLOADED.txt'], progress: { done: 0, total }, state: 'starting', started_at: Date.now(), date: dl.date };
    startWorker(job);
    out({ ok: true, dest, say: `Copying ${fmtGB(total)} GB to ${dest} in the background, then checking every file. Follow it with status.` });
  },
  async record({ pos, opt }) {
    const s = needSettings();
    const job = needKept(s, pos, opt, 'record');
    let info = {};
    try { info = await getJSON(`${HF}/api/models/${job.repo}`); } catch { /* offline is fine */ }
    const license = licenseOf(info);
    const d = detect();
    const engine = Object.entries(d.engines).map(([k, v]) => `${k} ${v}`).join('; ') || s.engine;
    const size = job.files.reduce((t, f) => t + f.size, 0);
    const file = job.files.length === 1 ? job.files[0].path : job.files.map(f => f.path).join(', ');
    const secondDir = s.second_copy ? path.join(s.second_copy, path.basename(job.dest)) : null;
    const copyJob = secondDir ? readJSON(jobPath(secondDir)) : null;
    const second = copyJob && copyJob.state === 'done' ? secondDir : 'none';
    const note = `Repository: ${job.repo}\nFile: ${file}\nCommit: ${job.revision}\nLicense: ${license}\nDownloaded: ${job.date}\nKept with: The Holdout ${VERSION}, https://github.com/Daeliel/holdout\n`;
    fs.writeFileSync(path.join(job.dest, 'DOWNLOADED.txt'), note);
    if (second !== 'none') { try { fs.writeFileSync(path.join(second, 'DOWNLOADED.txt'), note); } catch { /* best effort */ } }
    const mf = path.join(s.archive, 'MANIFEST.md');
    if (!fs.existsSync(mf)) fs.writeFileSync(mf, '# My AI archive\n\nKept with The Holdout: https://github.com/Daeliel/holdout\n\n| Model | Repository | File | Commit | License | Kept on | Size GB | Engine | Second copy |\n|---|---|---|---|---|---|---|---|---|\n');
    const already = isKept(s, job.repo, file);
    if (!already) fs.appendFileSync(mf, `| ${path.basename(job.dest)} | ${job.repo} | ${file} | ${job.revision} | ${license} | ${job.date} | ${fmtGB(size)} | ${engine} | ${second} |\n`);
    const refresh = addMonths(today(), 3);
    out({ ok: true, manifest: mf, next_refresh: refresh, say: `Recorded in ${mf}. Kept: ${job.repo}, ${file} (${fmtGB(size)} GB), commit ${job.revision.slice(0, 8)}, license ${license}. Second copy: ${second}.${second === 'none' ? ' This archive is a single copy, not yet a backup.' : ''} Next refresh: ${refresh}.` });
  },
  async register({ pos, opt }) {
    const s = needSettings();
    const job = needKept(s, pos, opt, 'register');
    let engine = String(opt.engine && opt.engine !== true ? opt.engine : s.engine || '').toLowerCase();
    if (engine === 'lm' && /^studio$/i.test(pos[1] || '')) engine = 'lm studio';
    const ggufs = job.files.filter(f => f.path.endsWith('.gguf')).map(f => path.join(job.dest, f.path));
    const [owner, repoName] = job.repo.split('/');
    if (/ollama/.test(engine)) {
      if (!ggufs.length) return out({ ok: false, say: 'Ollama needs a GGUF file, and this model was kept in another format.' });
      if (run('ollama', ['--version']) === null) return out({ ok: false, say: 'Ollama is not installed or not on the PATH, so the model stays in your archive only.' });
      const quant = (groupFiles(job.files, 'gguf')[0] || {}).quant || 'latest';
      const name = `holdout/${repoName.toLowerCase().replace(/-gguf$/, '').replace(/[^a-z0-9._-]+/g, '-')}:${quant.toLowerCase()}`;
      if (run('ollama', ['show', name, '--modelfile']) !== null) return out({ ok: true, engine: 'ollama', name, already: true, say: `It is already in Ollama as ${name}. Run it with: ollama run ${name}` });
      const split = ggufs.length > 1;
      const from = split ? path.join(path.dirname(ggufs[0]), path.basename(ggufs[0]).replace(/-\d{5}-of-\d{5}\.gguf$/i, '-*.gguf')) : ggufs[0];
      const modelfile = path.join(job.dest, 'Modelfile');
      const ctx = Number(opt.ctx) > 0 ? Number(opt.ctx) : 32768;
      fs.writeFileSync(modelfile, `FROM ${from}\nPARAMETER num_ctx ${ctx}\n`);
      const size = job.files.reduce((t, f) => t + f.size, 0);
      const store = process.env.OLLAMA_MODELS || path.join(HOME, '.ollama', 'models');
      const free = freeBytes(store);
      if (free !== null && free < size + GB) return out({ ok: false, say: `Ollama keeps its own copy of every model, and its drive has ${gb(free)} GB free; ${fmtGB(size + GB)} GB is needed. Free up space or move Ollama's model folder, then run register again.` });
      const rj = { kind: 'register', engine: 'ollama', repo: job.repo, name, modelfile, dest: job.dest, state: 'starting', started_at: Date.now() };
      const rjPath = path.join(job.dest, '.keep-register.json');
      writeJSON(rjPath, rj);
      writeJSON(path.join(SETTINGS_DIR, 'last-job.json'), { job: rjPath });
      const log = fs.openSync(path.join(os.tmpdir(), 'keep-job.log'), 'a');
      const child = spawn(process.execPath, [SELF, '_worker', rjPath], { detached: true, stdio: ['ignore', log, log], windowsHide: true, env: process.env });
      child.unref();
      return out({ ok: true, engine: 'ollama', name, background: true, say: `Adding it to Ollama as ${name}. Ollama keeps its own copy, so this uses another ${fmtGB(size)} GB on its drive and takes a few minutes for big models. Follow it with status.` });
    }
    if (/^lm$|^lms$|lm[ -]?studio/.test(engine)) {
      if (!ggufs.length) return out({ ok: false, say: 'LM Studio needs a GGUF file here, and this model was kept in another format.' });
      if (run('lms', ['version']) === null) return out({ ok: false, say: 'LM Studio\'s lms command was not found. Open LM Studio once, then run register again.' });
      // Link instead of copying. A hard link only works on the same disk as LM Studio's models folder, so try every
      // kept copy (the archive and the second copy) on that disk first. A symbolic link works across disks but needs
      // Windows Developer Mode; prefer a copy on an SSD for it, because some models read from disk while they run.
      const lmsDir = lmsModelsDir(); const lmsDev = deviceOf(lmsDir);
      const secondDir = s.second_copy ? path.join(s.second_copy, path.basename(job.dest)) : null;
      const copies = [{ where: 'archive copy', dir: job.dest }].concat(secondDir ? [{ where: 'second copy', dir: secondDir }] : [])
        .map(c => ({ ...c, files: ggufs.map(g => path.join(c.dir, path.relative(job.dest, g))), dev: deviceOf(c.dir), type: driveType(c.dir) }))
        .filter(c => c.files.every(f => fs.existsSync(f)));
      const speed = c => (c.type === 'SSD' ? 0 : c.type === 'HDD' ? 2 : 1);
      const sameDisk = c => c.dev === null || lmsDev === null || c.dev === lmsDev;
      const tries = [...copies].filter(sameDisk).sort((a, b) => speed(a) - speed(b)).map(c => [c, '--hard-link'])
        .concat([...copies].sort((a, b) => speed(a) - speed(b)).map(c => [c, '--symbolic-link']));
      let linked = null;
      for (const [c, flag] of tries) {
        let okAll = true, already = false;
        for (const f of c.files) {
          const r = sh('lms', ['import', f, flag, '--user-repo', `${owner}/${repoName}`, '--yes'], { timeout: 120000 });
          if (r.status !== 0) {
            if (/already exists|exists already|file exists/i.test(`${r.stderr || ''} ${r.stdout || ''}`)) { already = true; continue; }
            okAll = false; break;
          }
        }
        if (already && okAll) return out({ ok: true, engine: 'lm studio', linked: 'already', say: `${owner}/${repoName} is already in LM Studio.` });
        if (okAll) { linked = { c, how: flag.slice(2) }; break; }
      }
      if (linked) {
        const { c, how } = linked;
        const slow = c.type === 'HDD' ? ' That copy is on a hard drive. Models that read from disk while they run, such as Qwen4 with its large lookup table, can be several times slower from a hard drive than from an SSD. Keeping a copy on an SSD and linking that one fixes it.' : '';
        return out({ ok: true, engine: 'lm studio', linked: how, linked_from: c.dir, drive: c.type, say: `Added to LM Studio as ${owner}/${repoName}, linked to your ${c.where} in ${c.dir} (no extra copy on disk). Find it in LM Studio's model list.${slow}` });
      }
      const size = fmtGB(job.files.reduce((t, f) => t + f.size, 0));
      return out({ ok: false, engine: 'lm studio', lms_models_dir: lmsDir, say: `LM Studio could not link to the file. Your copies are on a different drive from LM Studio's model folder (${lmsDir}), and Windows needs Developer Mode for links between drives. Two ways out: keep your second copy on the same drive as that folder, or turn on Developer Mode. Or, with the user's OK, copy it: lms import "${(copies[0] || { files: ggufs }).files[0]}" --copy --user-repo ${owner}/${repoName} --yes, which uses another ${size} GB.` });
    }
    if (/llama/.test(engine)) {
      return out({ ok: true, engine: 'llama.cpp', say: `Nothing to add: llama.cpp runs the file straight from your archive. For example: llama-server -m "${ggufs[0] || job.dest}"` });
    }
    if (/mlx/.test(engine)) {
      return out({ ok: true, engine: 'mlx', say: `Nothing to add: MLX loads the model straight from your archive. For example: mlx_lm.chat --model "${job.dest}"` });
    }
    out({ ok: true, engine: engine || 'unknown', say: `The model is in ${job.dest}. Point ${engine || 'your engine'} at that folder or file to run it.` });
  },
  async starter({ opt }) {
    const s = loadSettings() || detect();
    const { starters, error } = await fetchPicks();
    if (error) return out({ ok: false, say: `Could not reach the starters list (${error}).` });
    if (!starters.length) return out({ ok: false, say: 'The picks log has no starters list yet. The published copy of The Holdout may be older than this installer: try again later, or keep a model by name.' });
    let pick;
    if (opt.tier && opt.tier !== true) {
      const p = starters.find(x => x.role === String(opt.tier) && !x.withdrawn);
      if (!p) fail(`There is no ${opt.tier} starter. Tiers: large, mid, small, floor.`);
      pick = { p, f: p.size_gb ? fit(p.size_gb * GB, s) : 'unknown', why: 'you chose it' };
    } else pick = starterFor(starters, s);
    if (!pick) return out({ ok: false, say: `None of the starter models fits this machine (${memLabel(s.ram_gb)} RAM${s.vram_gb ? `, ${memLabel(s.vram_gb)} graphics memory` : ''}).` });
    const { p, f, why } = pick;
    const tiers = starters.filter(x => !x.withdrawn).map(x => {
      const xf = x.size_gb ? fit(x.size_gb * GB, s) : 'unknown';
      const tps = xf === 'too big' ? null : estimateTps(x, s);
      return { tier: x.role, repo: x.repo, size_gb: x.size_gb, fit: xf, est_tps: tps, speed: xf === 'too big' ? 'too big for this machine' : speedWords(tps) };
    });
    const tps = estimateTps(p, s);
    // When the chosen model spills into system RAM but a smaller tier runs fully on the graphics card,
    // offer that one as the faster choice. The user decides.
    let faster = null;
    if (!opt.tier && f !== 'fast') {
      const order = ['large', 'mid', 'small', 'floor'];
      const alt = tiers.find(x => order.indexOf(x.tier) > order.indexOf(p.role) && x.fit === 'fast');
      if (alt && (alt.est_tps || 0) > (tps || 0) * 1.5) faster = alt;
    }
    out({ ok: true, tier: p.role, repo: p.repo, file: p.file, commit: p.commit || null, sha256: p.sha256 || null, size_gb: p.size_gb, fit: f, license: p.license || null,
      est_tps: tps, speed: speedWords(tps), faster, tiers,
      say: `Starter model for this machine: ${p.repo} (${p.size_gb} GB, the ${p.role} tier), because ${why}. Estimated speed: ${speedWords(tps)}.`
        + (faster ? ` Faster option: ${faster.repo} (${faster.tier} tier, ${faster.size_gb} GB), ${faster.speed}, fully on your graphics card.` : '') });
  },
  async help() {
    const lines = fs.readFileSync(SELF, 'utf8').split(/\r?\n/).filter(l => /^\/\/   \w/.test(l)).map(l => l.slice(5));
    out({ ok: true, commands: lines, say: 'Commands:\n' + lines.join('\n') });
  },
  async version() { out({ ok: true, ...(await versionCheck()) }); },
  async _worker({ pos }) { await worker(pos[0]); },
};

const [cmd0, ...rest] = process.argv.slice(2);
const cmd = ['--help', '-h', undefined].includes(cmd0) || rest.includes('--help') ? 'help' : cmd0;
const handler = commands[cmd] || (async () => fail('Unknown command. Run help to see every command and its options.'));
Promise.resolve().then(() => handler(parseArgs(rest))).catch(e => {
  process.exitCode = 1;
  if (!(e instanceof Stop)) out({ ok: false, say: `Unexpected error: ${e.message || e}` });
});
