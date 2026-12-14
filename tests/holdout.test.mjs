// Tests for skills/models/holdout/scripts/holdout.mjs against a fake Hugging Face.
// Run: node tests/holdout.test.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEEP = path.join(ROOT, 'skills', 'models', 'holdout', 'scripts', 'holdout.mjs');
const GB = 1e9, MB = 1e6;

// ---------- fake content ----------
function bytes(seed, size) {
  const out = Buffer.alloc(size); let off = 0, i = 0;
  while (off < size) { const h = crypto.createHash('sha256').update(`${seed}:${i++}`).digest(); h.copy(out, off); off += h.length; }
  return out;
}
const real = {};
function realFile(name, size) { real[name] = bytes(name, size); return { path: name, size, sha: crypto.createHash('sha256').update(real[name]).digest('hex') }; }
function fakeFile(name, size) { return { path: name, size, sha: crypto.createHash('sha256').update(name).digest('hex') }; }

const SHA = { q06: 'a'.repeat(40), q4b: 'b'.repeat(40), dealign: 'c'.repeat(40), copy: 'd'.repeat(40), split: 'e'.repeat(40), gated: 'f'.repeat(40), sf: '1'.repeat(40) };
const repos = {
  'Qwen/Qwen3-0.6B-GGUF': { sha: SHA.q06, downloads: 500, license: 'apache-2.0', files: [realFile('Qwen3-0.6B-Q4_K_M.gguf', 24 * MB), realFile('Qwen3-0.6B-Q8_0.gguf', 40 * MB), realFile('LICENSE', 2000), realFile('README.md', 3000)] },
  'Qwen/Qwen3-4B-GGUF': { sha: SHA.q4b, downloads: 1000, license: 'apache-2.0', files: [fakeFile('Qwen3-4B-Q4_K_M.gguf', 2.5 * GB), fakeFile('Qwen3-4B-Q8_0.gguf', 4.3 * GB), fakeFile('Qwen3-4B-BF16.gguf', 8.1 * GB)] },
  'test/Plain-4B-GGUF': { sha: SHA.copy, downloads: 1, license: 'apache-2.0', files: [fakeFile('Plain-4B-Q4_K_M.gguf', 2.5 * GB), fakeFile('Plain-4B-Q8_0.gguf', 4.3 * GB), fakeFile('Plain-4B-BF16.gguf', 8.1 * GB)] },
  'bartowski/Qwen_Qwen3-4B-GGUF': { sha: SHA.q4b, downloads: 5000, license: 'apache-2.0', files: [fakeFile('Qwen_Qwen3-4B-Q4_K_M.gguf', 2.5 * GB)] },
  'someone/Qwen3-4B-abliterated-GGUF': { sha: SHA.q4b, downloads: 9000, license: 'apache-2.0', files: [fakeFile('x-Q4_K_M.gguf', 2.5 * GB)] },
  'Qwen/Qwen3-14B-GGUF': { sha: SHA.q4b, downloads: 8000, license: 'apache-2.0', files: [fakeFile('Qwen3-14B-Q4_K_M.gguf', 9 * GB)] },
  'dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF': { sha: SHA.dealign, downloads: 300, license: 'other', files: [fakeFile('Qwen4-35B-A3B-IQ2_XXS.gguf', 22.4 * GB), fakeFile('Qwen4-35B-A3B-Q4_K_M.gguf', 37.4 * GB), fakeFile('Qwen4-35B-A3B-Q6_K.gguf', 51.3 * GB), fakeFile('Qwen4-35B-A3B-Q8_0.gguf', 59.4 * GB), fakeFile('mmproj-Qwen4-35B-A3B-BF16.gguf', 0.9 * GB), fakeFile('mtp-Qwen4-35B-A3B-Q8_0.gguf', 2 * GB), fakeFile('dflash-Qwen4-35B-A3B-Q4_K_M.gguf', 1.6 * GB), fakeFile('Qwen4-35B-A3B-mmproj-F16.gguf', 0.9 * GB)] },
  'test/Qwen4-copy-GGUF': { sha: SHA.copy, downloads: 10, license: 'apache-2.0', files: [fakeFile('Qwen4-35B-A3B-IQ2_XXS.gguf', 22.4 * GB), fakeFile('Qwen4-35B-A3B-Q4_K_M.gguf', 37.4 * GB), fakeFile('Qwen4-35B-A3B-Q8_0.gguf', 59.4 * GB)] },
  'unsloth/Big-GGUF': { sha: SHA.split, downloads: 10, license: 'mit', files: [fakeFile('Q4_K_M/Big-Q4_K_M-00001-of-00002.gguf', 30 * GB), fakeFile('Q4_K_M/Big-Q4_K_M-00002-of-00002.gguf', 20 * GB)] },
  'meta-llama/Gated-GGUF': { sha: SHA.gated, downloads: 10, license: 'llama3', gated: 'auto', files: [realFile('Gated-Q4_K_M.gguf', 1 * MB)] },
  'mlx-community/Qwen3-4B-4bit': { sha: SHA.sf, downloads: 50, license: 'apache-2.0', tags: ['mlx'], files: [fakeFile('model.safetensors', 2.3 * GB), fakeFile('config.json', 1000)] },
  'mlx-community/Qwen3-4B-8bit': { sha: SHA.sf, downloads: 90, license: 'apache-2.0', tags: ['mlx'], files: [fakeFile('model.safetensors', 4.3 * GB), fakeFile('config.json', 1000)] },
  'mlx-community/Qwen3-4B-bf16': { sha: SHA.sf, downloads: 200, license: 'apache-2.0', tags: ['mlx'], files: [fakeFile('model.safetensors', 8.1 * GB), fakeFile('config.json', 1000)] },
  'Qwen/Qwen3-0.6B': { sha: SHA.sf, downloads: 10, license: 'apache-2.0', tags: [], files: [realFile('model.safetensors', 5 * MB), realFile('config.json', 500)] },
};
const picksMd = `# Model picks

## starters

### large

- repo: test/Large-GGUF
- file: Large-Q4_K_M.gguf
- params_b: 56.8
- active_b: 3
- size_gb: 37.4
- status: active

### mid

- repo: test/Mid-GGUF
- file: Mid-Q4_K_M.gguf
- params_b: 35
- active_b: 3
- size_gb: 21.2
- status: active

### small

- repo: test/Small-GGUF
- file: Small-Q4_K_M.gguf
- params_b: 9
- active_b: 9
- size_gb: 5.6
- status: active

### floor

- repo: test/Floor-GGUF
- file: Floor-Q4_K_M.gguf
- params_b: 4
- active_b: 4
- size_gb: 2.7
- status: active

## 2026-12-09

### pick

- repo: dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF
- file: Qwen4-35B-A3B-Q4_K_M.gguf
- commit: ${SHA.dealign}
- sha256: ${repos['dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF'].files[1].sha}
- size_gb: 37.4
- aliases: qwen4, qwen 4, qwen4 uncensored
- license: custom
- status: active

### small

- repo: Qwen/Qwen3-0.6B-GGUF
- file: Qwen3-0.6B-Q8_0.gguf
- commit: ${SHA.q06}
- sha256: ${repos['Qwen/Qwen3-0.6B-GGUF'].files[1].sha}
- size_gb: 0.04
- aliases: qwen3 0.6b, tiny qwen
- status: active

## 2026-11-01

### pick

- repo: Qwen/Qwen3-14B-GGUF
- file: Qwen3-14B-Q4_K_M.gguf
- size_gb: 9
- status: withdrawn: superseded
- aliases: qwen3 14b

### small

- repo: http://evil.example/x
- file: x.gguf
- status: active

## 2026-10-01

### pick

- repo: Qwen/Qwen3-4B-GGUF
- file: Qwen3-4B-Q4_K_M.gguf
- size_gb: 2.5
- status: active
`;
let flakyServed = false;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  if (u.pathname === '/picks.md') return send(200, picksMd, 'text/plain');
  if (u.pathname === '/package.json') return send(200, { version: '9.9.9' });
  if (u.pathname === '/api/models') {
    const q = (u.searchParams.get('search') || '').toLowerCase(); const gg = u.searchParams.get('filter') === 'gguf'; const mx = u.searchParams.get('filter') === 'mlx';
    const list = Object.entries(repos).filter(([id, r]) => id.toLowerCase().includes(q) && (!gg || r.files.some(f => f.path.endsWith('.gguf'))) && (!mx || (r.tags || []).includes('mlx')))
      .sort((a, b) => b[1].downloads - a[1].downloads).map(([id, r]) => ({ id, downloads: r.downloads, lastModified: '2026-12-01T00:00:00.000Z' }));
    return send(200, list);
  }
  let m = u.pathname.match(/^\/api\/models\/([^/]+\/[^/]+)\/tree\/([^/]+)$/);
  if (m) { const r = repos[m[1]]; if (!r || m[2] !== r.sha) return send(404, { error: 'not found' }); return send(200, r.files.map(f => ({ type: 'file', path: f.path, size: f.size, lfs: f.path.match(/\.(gguf|safetensors)$/) ? { oid: f.sha, size: f.size } : undefined }))); }
  m = u.pathname.match(/^\/api\/models\/([^/]+\/[^/]+)$/);
  if (m) { const r = repos[m[1]]; if (!r) return send(404, {}); return send(200, { id: m[1], sha: r.sha, gated: r.gated || false, tags: [...(r.tags || ['gguf']), `license:${r.license}`] }); }
  m = u.pathname.match(/^\/([^/]+\/[^/]+)\/resolve\/([^/]+)\/(.+)$/);
  if (m) {
    const r = repos[m[1]]; const name = decodeURIComponent(m[3]);
    if (!r) return send(404, {});
    if (r.gated) return send(401, { error: 'gated' });
    const buf = real[name]; if (!buf) return send(404, {});
    const range = req.headers.range && req.headers.range.match(/bytes=(\d+)-/);
    const start = range ? Number(range[1]) : 0;
    res.writeHead(range ? 206 : 200, { 'content-length': buf.length - start });
    const flaky = name === 'Qwen3-0.6B-Q8_0.gguf' && !flakyServed;
    let off = start; const chunk = 1 * MB;
    const pump = () => {
      if (off >= buf.length) return res.end();
      if (flaky && off - start >= 15 * MB) { flakyServed = true; return res.destroy(); }
      res.write(buf.subarray(off, Math.min(off + chunk, buf.length))); off += chunk;
      setTimeout(pump, 60); // about 16 MB/s, so progress is visible
    };
    return pump();
  }
  send(404, {});
});

// ---------- runner ----------
let passed = 0, failed = 0;
function check(name, cond, extra) { if (cond) { passed++; console.log(`  ok    ${name}`); } else { failed++; console.log(`  FAIL  ${name}`, extra !== undefined ? JSON.stringify(extra).slice(0, 400) : ''); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-test-'));
// Stand-ins for the engines. The script is pointed at these files explicitly, so the
// tests never reach a real Ollama, LM Studio or graphics card on the machine running them.
const fakes = path.join(home, 'fakes'); fs.mkdirSync(fakes);
const FAKE_OLLAMA = path.join(fakes, 'ollama.mjs'), FAKE_LMS = path.join(fakes, 'lms.mjs'), FAKE_NONE = path.join(fakes, 'none.mjs');
fs.writeFileSync(FAKE_OLLAMA, `import fs from 'node:fs'; import path from 'node:path';
const [cmd, ...a] = process.argv.slice(2); const db = path.join(process.env.FAKE_DIR, 'ollama-models');
if (cmd === '--version') { console.log('ollama version is 0.40.21'); process.exit(0); }
if (cmd === 'create') { const m = fs.readFileSync(a[2], 'utf8').match(/^FROM (.+)$/m); if (!m || !fs.existsSync(m[1].trim())) { console.error('no such file'); process.exit(1); } fs.appendFileSync(db, a[0] + '\\n'); process.exit(0); }
if (cmd === 'show') { process.exit(fs.existsSync(db) && fs.readFileSync(db, 'utf8').split('\\n').includes(a[0]) ? 0 : 1); }
process.exit(1);
`);
fs.writeFileSync(FAKE_LMS, `import fs from 'node:fs'; import path from 'node:path';
const [cmd, ...a] = process.argv.slice(2);
if (cmd === 'version') { console.log('lms 0.0.47'); process.exit(0); }
if (cmd === 'import') { const [file, flag] = a; if (!fs.existsSync(file)) process.exit(1); if (flag === '--hard-link' && process.env.FAKE_LMS_NO_HARDLINK) process.exit(1); fs.appendFileSync(path.join(process.env.FAKE_DIR, 'lms-imports'), flag + ' ' + a[3] + ' ' + file + '\\n'); process.exit(0); }
process.exit(1);
`);
fs.writeFileSync(FAKE_NONE, 'process.exit(1);\n');
const env = { ...process.env, FAKE_DIR: home, KEEP_OLLAMA: FAKE_OLLAMA, KEEP_LMS: FAKE_LMS, KEEP_LLAMA_SERVER: FAKE_NONE, KEEP_NVIDIA_SMI: FAKE_NONE, KEEP_HOME: home, KEEP_HF_BASE: base, KEEP_PICKS_URL: `${base}/picks.md`, KEEP_VERSION_URL: `${base}/package.json`, /* Never read this computer's own LM Studio settings or ask Windows about its real disks. */ APPDATA: path.join(home, 'AppData', 'Roaming'), KEEP_LMS_SETTINGS: path.join(home, 'no-lms-settings.json'), KEEP_DRIVE_TYPES: '{}', };
function keepWith(extra, ...a) {
  return new Promise(resolve => {
    execFile(process.execPath, [KEEP, ...a], { env: { ...env, ...extra }, encoding: 'utf8' }, (err, stdout) => {
      try { resolve(JSON.parse(stdout)); } catch { resolve({ ok: false, raw: String(stdout || (err && err.message)) }); }
    });
  });
}
function keep(...a) { return keepWith({}, ...a); }
const archive = path.join(home, 'archive'), second = path.join(home, 'second');

console.log('settings');
let r = (await keep('picks'));
check('commands refuse to run before setup', r.ok === false && r.need === 'setup', r);
r = (await keep('setup', '--archive', archive, '--second', 'none', '--engine', 'ollama', '--ram', '64', '--vram', '24', '--gpu', 'RTX 3090'));
check('setup saves settings and prints the full path', r.ok && r.settings_path.endsWith(path.join('.holdout', 'keep.json')) && r.say.includes(r.settings_path), r);
check('memory is shown the way it is sold (64 GB, 24 GB)', /64 GB RAM, 24 GB on RTX 3090/.test(r.say) && r.settings.vram_gb === 25.8, r.say);
check('setup warns when there is no second copy', /not a backup/.test(r.say), r.say);
check('setup dates from the system clock', r.settings.updated === new Date().toLocaleDateString('sv-SE'), r.settings.updated);
check('ollama means gguf', r.settings.format === 'gguf');
r = (await keep('settings', '--set', `second_copy=${second}`));
check('settings --set second_copy', r.ok && r.settings.second_copy === second, r);

const hk = path.join(home, '.holdout', 'keep.json');
const saved = JSON.parse(fs.readFileSync(hk, 'utf8'));
fs.writeFileSync(hk, JSON.stringify({ ...saved, ram_gb: 64, vram_gb: 24, mem_units: undefined }));
r = (await keep('settings'));
check('settings typed as sold (64, 24) are read as 64 GB and 24 GB', r.settings.ram_gb === 68.7 && r.settings.vram_gb === 25.8 && /64 GB RAM, 24 GB/.test(r.say), r.say);
check('...and reading settings never writes the file', JSON.parse(fs.readFileSync(hk, 'utf8')).ram_gb === 64);
(await keep('settings', '--set', 'engine=lmstudio'));
check('...the next real change saves the converted values once', JSON.parse(fs.readFileSync(hk, 'utf8')).vram_gb === 25.8 && (await keep('settings')).settings.vram_gb === 25.8);
check('an unknown command answers in JSON and exits with an error', (await keep('nonsense')).ok === false);
(await keep('settings', '--set', 'engine=ollama'));

console.log('picks log');
r = (await keep('picks'));
check('reads the newest section', r.ok && r.latest_date === '2026-12-09' && r.latest.length === 2, r);
check('main pick listed first', r.latest[0].role === 'pick' && r.latest[0].repo.startsWith('dealignai/'));
check('fit for 37.4 GB on 24 GB card + 64 GB RAM is "works"', r.latest[0].fit === 'works', r.latest[0].fit);
check('rejects an entry that is not a Hugging Face repo id', r.rejected_entries.some(x => x.problems.includes('repo')), r.rejected_entries);
check('withdrawn picks are not offered', !r.older_not_kept.some(p => p.repo === 'Qwen/Qwen3-14B-GGUF'), r.older_not_kept);
check('older active picks are offered', r.older_not_kept.some(p => p.repo === 'Qwen/Qwen3-4B-GGUF'));
check('reports a newer published version', r.update && r.update.newer === true && /pi update --extensions/.test(r.update.say), r.update);

console.log('starter model by machine size');
for (const [ram, vram, want] of [[64, 24, 'large'], [32, 16, 'mid'], [16, 12, 'small'], [16, 0, 'small'], [8, 0, 'floor']]) {
  (await keep('settings', '--set', `ram_gb=${ram}`, '--set', `vram_gb=${vram}`));
  const rr = (await keep('starter'));
  check(`${ram} GB RAM, ${vram} GB card: ${want} tier`, rr.ok && rr.tier === want, rr.tier || rr.say);
}
(await keep('settings', '--set', 'ram_gb=4', '--set', 'vram_gb=0'));
check('4 GB RAM: no starter fits, and it says so', (await keep('starter')).ok === false);
(await keep('settings', '--set', 'ram_gb=64', '--set', 'vram_gb=24'));
(await keep('settings', '--set', 'gpu=NVIDIA GeForce RTX 3090'));
r = (await keep('starter'));
const tps = n => (r.tiers.find(x => x.tier === n) || {}).est_tps;
check('speed estimate, RTX 3090: Qwen4-size MoE spilling into RAM, 25 to 45 tokens/s', tps('large') >= 25 && tps('large') <= 45, r.tiers);
check('speed estimate, RTX 3090: mid MoE fully on the card, 90 to 150 tokens/s', tps('mid') >= 90 && tps('mid') <= 150, r.tiers);
check('speed estimate, RTX 3090: 9B dense on the card, 70 to 130 tokens/s', tps('small') >= 70 && tps('small') <= 130, r.tiers);
check('RTX 3090: offers the mid model as the faster choice, with both speeds in the message', r.tier === 'large' && r.faster && r.faster.tier === 'mid' && /Faster option/.test(r.say), r.say);
(await keep('settings', '--set', 'ram_gb=16', '--set', 'vram_gb=0', '--set', 'gpu=none'));
r = (await keep('starter'));
check('16 GB laptop without a card: 9B from RAM is slow but listed, about 3 to 9 tokens/s', r.tier === 'small' && r.est_tps >= 3 && r.est_tps <= 9, r);
(await keep('settings', '--set', 'ram_gb=64', '--set', 'vram_gb=24'));
r = (await keep('starter', '--tier', 'small'));
check('--tier small overrides the rule', r.ok && r.tier === 'small' && r.repo === 'test/Small-GGUF', r);
check('starters are not offered as newsletter picks', !(await keep('picks')).latest.some(p => p.repo.startsWith('test/')));

console.log('matching names');
check('"Qwen 4" matches the main pick by alias', (await keep('match', 'Qwen 4')).matches[0]?.repo === 'dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF');
check('"qwen4-uncensored" matches too', (await keep('match', 'qwen4-uncensored')).matches.length === 1);
check('a withdrawn pick does not match', (await keep('match', 'qwen3 14b')).matches.length === 0);
check('an unrelated name does not match', (await keep('match', 'llama 3')).matches.length === 0);

console.log('search and ranking');
r = (await keep('search', 'qwen3', '4b'));
check('"qwen3 4b" finds the maker\'s own GGUF first', r.ok && r.results[0].id === 'Qwen/Qwen3-4B-GGUF', r.results);
check('a bigger sibling (14B) is not a match', !r.results.some(x => x.id === 'Qwen/Qwen3-14B-GGUF'));
check('a variant the user did not ask for ranks last', r.results[r.results.length - 1].id === 'someone/Qwen3-4B-abliterated-GGUF', r.results);
r = (await keep('search', 'qwen4', 'uncensored'));
check('"qwen4 uncensored" finds the uncensored build only', r.ok && r.results.length === 1 && r.results[0].id.startsWith('dealignai/'), r.results);
check('nonsense finds nothing and asks for a link', (await keep('search', 'zzzz', 'nothing')).ok === false);

console.log('choosing the file');
r = (await keep('choose', 'dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF'));
check('uses the newsletter file and pinned commit', r.ok && r.choice.file === 'Qwen4-35B-A3B-Q4_K_M.gguf' && r.revision === SHA.dealign && r.pinned_by_newsletter, r);
check('passes the newsletter checksum along', r.choice.sha256_from_log === repos['dealignai/Qwen4-35B-A3B-UNCENSORED-GGUF'].files[1].sha);
check('custom license gets a gentle note', !r.permissive && /Respecting it is up to you/.test(r.say), r.say);
check('vision projector and draft files are never candidates', !r.files.some(f => /mmproj|mtp-|dflash/.test(f.file)), r.files);
r = (await keep('choose', 'test/Qwen4-copy-GGUF'));
check('a 2-bit file that fits the card is passed over for Q4_K_M', r.files.find(f => f.quant === 'IQ2_XXS').fit === 'fast', r.files);
check('nothing else fits the card alone: Q4_K_M is chosen', r.ok && r.choice.file === 'Qwen4-35B-A3B-Q4_K_M.gguf', r.choice);
r = (await keep('choose', 'test/Plain-4B-GGUF'));
check('everything fits the card: largest non-full-precision file (Q8_0)', r.ok && r.choice.quant === 'Q8_0', r.choice);
r = (await keep('choose', 'Qwen/Qwen3-4B-GGUF'));
check('an older pick still gets the newsletter file over the largest one', r.ok && r.choice.quant === 'Q4_K_M' && /newsletter/.test(r.choice.why), r.choice);
r = (await keep('choose', 'unsloth/Big-GGUF'));
check('split files are treated as one model', r.ok && r.choice.parts.length === 2 && r.choice.size_gb === 50, r.choice);
r = (await keep('choose', 'meta-llama/Gated-GGUF'));
check('gated repos are flagged', r.ok && r.gated === true && /gated/.test(r.say), r);
r = (await keep('choose', 'nobody/does-not-exist'));
check('missing repo says so', r.ok === false && /does not exist/.test(r.say), r);
(await keep('settings', '--set', 'ram_gb=16', '--set', 'vram_gb=0'));
r = (await keep('choose', 'test/Qwen4-copy-GGUF'));
check('16 GB laptop: Qwen4 is too big, and says so', r.ok === false && /fit this machine/.test(r.say), r);
(await keep('settings', '--set', 'ram_gb=32'));
r = (await keep('choose', 'test/Qwen4-copy-GGUF'));
check('32 GB laptop: only the 2-bit file runs, and it says it is weaker', r.ok && r.choice.quant === 'IQ2_XXS' && /weaker/.test(r.say), r.choice);
r = (await keep('choose', 'Qwen/Qwen3-4B-GGUF'));
check('16 GB laptop: Qwen3-4B Q4_K_M, runs from system memory', r.ok && r.choice.quant === 'Q4_K_M' && r.choice.fit === 'works', r.choice);
(await keep('settings', '--set', 'ram_gb=64', '--set', 'vram_gb=24'));
(await keep('settings', '--set', 'engine=vllm'));
r = (await keep('choose', 'Qwen/Qwen3-0.6B'));
check('vLLM means full-precision safetensors', r.ok && r.choice.file === 'full model (safetensors)', r.choice);
(await keep('settings', '--set', 'engine=ollama'));
(await keep('settings', '--set', 'engine=mlx'));
r = (await keep('search', 'qwen3', '4b'));
check('MLX: mlx-community 4-bit build first', r.ok && r.results[0].id === 'mlx-community/Qwen3-4B-4bit', r.results);
r = (await keep('choose', 'mlx-community/Qwen3-4B-4bit'));
check('MLX: the whole MLX repo is one model', r.ok && r.choice.file === 'MLX model' && r.choice.parts.length === 2, r.choice);
(await keep('settings', '--set', 'engine=ollama'));

console.log('download, resume, progress, checks');
r = (await keep('choose', 'Qwen/Qwen3-0.6B-GGUF'));
check('picks the newsletter file for the small pick', r.choice.file === 'Qwen3-0.6B-Q8_0.gguf', r.choice);
r = (await keep('download', 'Qwen/Qwen3-0.6B-GGUF', '--file', r.choice.file, '--revision', r.revision, '--sha256', r.choice.sha256_from_log));
check('download starts in the background', r.ok && r.pid > 0, r);
const lines = []; let st;
for (let i = 0; i < 120; i++) { await sleep(500); st = (await keep('status')); lines.push(st.say); if (!['starting', 'downloading', 'checking'].includes(st.state)) break; }
check('status shows a progress line with speed and time left', lines.some(l => /^Downloading Qwen3-0\.6B-Q8_0\.gguf: \d+\.\d of 0\.0 GB \(\d+%\), \d+ MB\/s, (about .+|less than a minute) left$/.test(l) || /^Downloading Qwen3-0\.6B-Q8_0\.gguf: .* MB\/s, (about|less than)/.test(l)), lines.slice(0, 6));
check('survives a dropped connection and finishes (resume)', st.state === 'done' && flakyServed, st);
check('checksum matches Hugging Face and the newsletter', /matches Hugging Face and the newsletter/.test(st.say), st.say);
const dest = path.join(archive, 'Qwen3-0.6B-GGUF');
const sums = fs.readFileSync(path.join(dest, 'checksums.txt'), 'utf8');
check('checksums.txt written', sums.includes(repos['Qwen/Qwen3-0.6B-GGUF'].files[1].sha));
check('LICENSE and README saved', fs.existsSync(path.join(dest, 'LICENSE')) && fs.existsSync(path.join(dest, 'README.md')));
check('no partial files left behind', !fs.readdirSync(dest).some(f => f.endsWith('.part')));

r = (await keep('copy', 'Qwen/Qwen3-0.6B-GGUF'));
check('copy starts', r.ok, r);
for (let i = 0; i < 120; i++) { await sleep(300); st = (await keep('status')); if (!['starting', 'copying', 'checking'].includes(st.state)) break; }
check('second copy done and checked', st.state === 'done' && /Second copy done/.test(st.say), st);
r = (await keep('record', 'Qwen/Qwen3-0.6B-GGUF'));
check('record writes the manifest row with the second copy', r.ok && fs.readFileSync(r.manifest, 'utf8').includes(`| Qwen/Qwen3-0.6B-GGUF | Qwen3-0.6B-Q8_0.gguf | ${SHA.q06} |`) && fs.readFileSync(r.manifest, 'utf8').includes(path.join(second, 'Qwen3-0.6B-GGUF')), r);
check('record sets the next refresh three months out', /^\d{4}-\d{2}-\d{2}$/.test(r.next_refresh));
check('DOWNLOADED.txt has repo, commit and date', /Commit: a{40}/.test(fs.readFileSync(path.join(dest, 'DOWNLOADED.txt'), 'utf8')));
check('record twice adds no duplicate row', ((await keep('record', 'Qwen/Qwen3-0.6B-GGUF')), fs.readFileSync(path.join(archive, 'MANIFEST.md'), 'utf8').split('Qwen3-0.6B-Q8_0.gguf').length === 2));
check('check now says it is kept', (await keep('check', 'Qwen/Qwen3-0.6B-GGUF', '--file', 'Qwen3-0.6B-Q8_0.gguf')).kept === true);
check('picks now marks the small pick as kept', (await keep('picks')).latest.find(p => p.role === 'small').kept === true);

console.log('adding to the engine');
check('detect finds Ollama and LM Studio', /ollama 0\.40\.21/.test((await keep('detect')).say));
check('register refuses to guess which model', (await keep('register')).ok === false);
check('register refuses a model that is not kept', /not in your archive/.test((await keep('register', 'Qwen/Qwen3-4B-GGUF')).say));
r = (await keep('register', 'Qwen/Qwen3-0.6B-GGUF'));
check('Ollama: starts in the background and warns about the second copy', r.ok && r.background && r.name === 'holdout/qwen3-0.6b:q8_0' && /another 0\.0 GB/.test(r.say), r);
for (let i = 0; i < 40; i++) { await sleep(300); st = (await keep('status')); if (st.state === 'done' || st.state === 'failed') break; }
check('Ollama: added, with the command to run it', st.state === 'done' && /ollama run holdout\/qwen3-0\.6b:q8_0/.test(st.say), st);
check('Ollama: Modelfile points at the archived file, with a 32K context', fs.readFileSync(path.join(dest, 'Modelfile'), 'utf8') === `FROM ${path.join(dest, 'Qwen3-0.6B-Q8_0.gguf')}\nPARAMETER num_ctx 32768\n`);
check('record still works after register', (await keep('record', 'Qwen/Qwen3-0.6B-GGUF')).ok === true);
check('Ollama: a second register says it is already there', /already in Ollama/.test((await keep('register', 'Qwen3-0.6B-GGUF')).say));
(await keep('settings', '--set', 'engine=lm studio'));
r = (await keep('register', 'Qwen/Qwen3-0.6B-GGUF'));
check('LM Studio: linked with a hard link, no second copy', r.ok && r.linked === 'hard-link' && /Qwen\/Qwen3-0\.6B-GGUF/.test(r.say), r);
for (const spelling of [['lmstudio'], ['lm-studio'], ['lm', 'studio']]) {
  const rr = (await keep('register', 'Qwen/Qwen3-0.6B-GGUF', '--engine', ...spelling));
  check(`LM Studio: --engine ${spelling.join(' ')} is understood`, rr.ok && rr.engine === 'lm studio', rr);
}
r = (await keepWith({ FAKE_LMS_NO_HARDLINK: '1' }, 'register', 'Qwen/Qwen3-0.6B-GGUF'));
check('LM Studio: falls back to a symbolic link', r.ok && r.linked === 'symbolic-link', r);
// The archive sits on another disk than LM Studio's folder, the second copy on the same one: link the second copy.
const lmsSet = path.join(home, 'lms-settings.json'); const lmsDir = path.join(second, 'lms-models');
fs.writeFileSync(lmsSet, JSON.stringify({ downloadsFolder: lmsDir }));
const disks = { KEEP_LMS_SETTINGS: lmsSet, KEEP_DEVICES: JSON.stringify({ [archive]: 'disk-D', [second]: 'disk-F' }) };
r = (await keepWith(disks, 'register', 'Qwen/Qwen3-0.6B-GGUF'));
check('LM Studio: hard-links the second copy when only it shares a drive with LM Studio', r.ok && r.linked === 'hard-link' && r.linked_from === path.join(second, 'Qwen3-0.6B-GGUF') && /second copy/.test(r.say), r);
r = (await keepWith({ ...disks, KEEP_DRIVE_TYPES: JSON.stringify({ [archive]: 'HDD', [second]: 'HDD' }), FAKE_LMS_NO_HARDLINK: '1' }, 'register', 'Qwen/Qwen3-0.6B-GGUF'));
check('LM Studio: warns when the linked copy is on a hard drive', r.ok && r.drive === 'HDD' && /hard drive/.test(r.say), r);
r = (await keepWith({ ...disks, KEEP_DRIVE_TYPES: JSON.stringify({ [archive]: 'SSD', [second]: 'HDD' }), KEEP_DEVICES: JSON.stringify({ [archive]: 'disk-C', [second]: 'disk-D', [lmsDir]: 'disk-F' }), FAKE_LMS_NO_HARDLINK: '1' }, 'register', 'Qwen/Qwen3-0.6B-GGUF'));
check('LM Studio: a symbolic link prefers the copy on an SSD', r.ok && r.linked === 'symbolic-link' && r.linked_from === path.join(archive, 'Qwen3-0.6B-GGUF') && !/hard drive/.test(r.say), r);
fs.mkdirSync(path.join(lmsDir, 'Qwen', 'Qwen3-4B-GGUF'), { recursive: true });
r = (await keepWith({ KEEP_LMS_SETTINGS: lmsSet }, 'check', 'Qwen/Qwen3-4B-GGUF'));
check('check looks in LM Studio\'s custom models folder', r.elsewhere.includes(path.join(lmsDir, 'Qwen', 'Qwen3-4B-GGUF')), r);

r = (await keep('register', 'Qwen/Qwen3-0.6B-GGUF', '--engine', 'ollama'));
check('--engine overrides the saved engine for one run', r.ok && r.engine === 'ollama', r);
(await keep('settings', '--set', 'engine=llama.cpp'));
r = (await keep('register', 'Qwen/Qwen3-0.6B-GGUF'));
check('llama.cpp: nothing to add, shows the command', r.ok && /llama-server -m/.test(r.say), r);
(await keep('settings', '--set', 'engine=ollama'));

r = (await keep('download', 'Qwen/Qwen3-0.6B-GGUF', '--file', 'Qwen3-0.6B-Q4_K_M.gguf', '--revision', SHA.q06, '--sha256', '0'.repeat(64)));
for (let i = 0; i < 120; i++) { await sleep(500); st = (await keep('status')); if (!['starting', 'downloading', 'checking'].includes(st.state)) break; }
check('a checksum that does not match the newsletter stops with a warning', st.state === 'mismatch' && /STOP/.test(st.say) && /issues/.test(st.say), st);

r = (await keep('download', 'meta-llama/Gated-GGUF', '--file', 'Gated-Q4_K_M.gguf', '--revision', SHA.gated));
for (let i = 0; i < 60; i++) { await sleep(500); st = (await keep('status')); if (!['starting', 'downloading', 'checking'].includes(st.state)) break; }
check('a gated download fails with a plain explanation', st.state === 'failed' && /gated/.test(st.say), st);

r = (await keep('download', 'Qwen/Qwen3-0.6B-GGUF', '--file', 'nope.gguf', '--revision', SHA.q06));
check('a file that is not in the repo is refused', r.ok === false && /is not in/.test(r.say), r);

(await keep('settings', '--set', `archive=${path.join(home, 'unplugged-drive')}`));
r = (await keep('choose', 'Qwen/Qwen3-4B-GGUF'));
check('an unplugged archive drive stops everything', r.ok === false && /not reachable/.test(r.say), r);

r = (await keep('help'));
check('help lists every command, including register with --engine', r.ok && r.commands.some(l => /^register <repo> \[--engine/.test(l)) && r.commands.length >= 15, r.commands);
check('--help on a command shows help instead of running it', (await keep('register', '--help')).commands !== undefined);

console.log(`\n${passed} passed, ${failed} failed`);
server.close();
fs.rmSync(home, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
