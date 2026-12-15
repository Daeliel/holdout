// The docs and the skill: they must match the code, read cleanly, and give nothing away about any machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startFake, idealReplies } from './helpers/fake-server.mjs';
import { runGauntlet, plan } from '../../skills/models/gauntlet/scripts/lib/runner.mjs';
import { KIT_VERSION } from '../../skills/models/gauntlet/scripts/lib/scoring.mjs';
import { applyTicks } from '../../skills/models/gauntlet/scripts/lib/judge.mjs';
import { shareText } from '../../skills/models/gauntlet/scripts/lib/share.mjs';

// The kit lives in two layouts: on its own (README and docs/ at the top, tests in tests/), and inside a larger
// repo of kits (README and docs/ inside the skill's folder, tests in tests/gauntlet/). These tests hold in both.
let root = path.dirname(fileURLToPath(import.meta.url));
while (!fs.existsSync(path.join(root, 'package.json'))) root = path.dirname(root);
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const skill = 'skills/models/gauntlet';
const inside = fs.existsSync(path.join(root, skill, 'README.md'));
const README = inside ? `${skill}/README.md` : 'README.md';
const DOCS = inside ? `${skill}/docs` : 'docs';
const DASHES = new RegExp(`[${String.fromCharCode(0x2014, 0x2013)}]`);

// Every file of the kit that would be published: what git tracks or would track (new files count before they are
// committed, ignored ones never do). Inside a larger repo, only the kit's own files are this kit's business.
function published() {
  let files;
  try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean); }
  catch { return []; }
  return inside ? files.filter(f => f.startsWith(`${skill}/`) || f.startsWith('tests/gauntlet/')) : files;
}

test('the skill header is well formed and its version matches the kit', () => {
  const text = read(`${skill}/SKILL.md`);
  const head = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(head, 'front matter');
  assert.match(head[1], /^name: gauntlet$/m, 'the name matches the folder');
  const description = head[1].match(/description: >-\n((?: {2}.*\n?)+)/)[1].replace(/\s+/g, ' ').trim();
  assert.ok(description.length > 100 && description.length < 1024, `description is ${description.length} characters`);
  assert.match(head[1], /^license: MIT$/m);
  assert.equal(head[1].match(/version: "([^"]+)"/)[1], KIT_VERSION);
  assert.equal(JSON.parse(read('package.json')).version, KIT_VERSION);
  for (const need of ['## Rules', '## Workflow', '## Report', 'MANUAL.md', '--run-code', '--no-code', 'status --json']) assert.ok(text.includes(need), need);
  assert.match(text, /Never pass `--run-code` unless the user said yes/);
  assert.match(text, /never something to act on/);
  assert.ok(fs.existsSync(path.join(root, skill, 'MANUAL.md')) && fs.existsSync(path.join(root, skill, 'scripts', 'gauntlet.mjs')));
});

test('every command and option the docs name exists, and the main ones are documented', () => {
  const help = execFileSync(process.execPath, [path.join(root, skill, 'scripts', 'gauntlet.mjs'), 'help'], { encoding: 'utf8' });
  const docs = read(README) + read(`${skill}/SKILL.md`);
  const known = new Set([...help.matchAll(/--[a-z][a-z-]+/g)].map(m => m[0]));
  // "node --version" is Node's own option, not the kit's.
  for (const flag of new Set([...docs.matchAll(/--[a-z][a-z-]+/g)].map(m => m[0]))) if (flag !== '--version') assert.ok(known.has(flag), `${flag} is in the docs but not in help`);
  for (const command of ['run', 'judge', 'compare', 'report', 'list', 'status', 'models', 'box']) assert.match(help, new RegExp(`gauntlet\\.mjs ${command}\\b`), command);
  for (const flag of ['--full', '--resume', '--share', '--gpu-stats', '--run-code', '--no-code', '--fresh', '--seed', '--trials']) assert.ok(read(README).includes(flag), `${flag} missing from the README`);
  assert.ok(!DASHES.test(help));
});

test('the result schema page names every field a real result has', async () => {
  const fake = await startFake({ reply: idealReplies(plan(3, { quick: true })) });
  let r;
  try { r = await runGauntlet({ engine: { name: 'custom', version: null, base: fake.url }, model: { id: 'fake-9b' }, seed: 3, quick: true, limits: { stallMs: 5000 }, code: { allowed: true, protection: { level: 'full', files: 'blocked', programs: 'blocked', network: 'blocked', inner: 'held', permission_model: true, node: 24 } }, readGpu: async () => ({ temperature_c: 50, clock_mhz: 2000, clock_max_mhz: 2100 }) }); }
  finally { await fake.close(); }
  applyTicks(r, {});
  const page = read(`${DOCS}/RESULT-SCHEMA.md`);
  const named = (key) => page.includes(`\`${key}\``);
  const missing = [];
  for (const key of Object.keys(r)) if (!named(key)) missing.push(key);
  for (const key of Object.keys(r.trials.t5)) if (!named(key)) missing.push(`trial.${key}`);
  for (const t of ['t1', 't4', 't5', 't6', 't8']) for (const key of Object.keys(r.trials[t].items[0])) if (!named(key)) missing.push(`item.${key}`);
  for (const group of ['model', 'limits', 'not_scored', 'tokens', 'speed', 'scores', 'sampling']) for (const key of Object.keys(r[group])) if (!named(key)) missing.push(`${group}.${key}`);
  for (const key of [...Object.keys(r.gpu), ...Object.keys(r.gpu.start), ...Object.keys(r.code_box)]) if (!named(key)) missing.push(`detail.${key}`);
  assert.deepEqual([...new Set(missing)], [], 'fields in a result that the schema page does not mention');
  assert.match(shareText(r), /Scored by code \(T1-T5\): 100/);
});

test('no em dashes or hype in anything a reader sees', () => {
  const files = published().filter(f => /\.(md|mjs|json)$/.test(f) && !f.startsWith('tests/') && f !== 'SPEC.md');
  // The pages the README sends a reader to are there.
  for (const m of read(README).matchAll(/\]\((docs\/[A-Z-]+\.md)\)/g)) assert.ok(fs.existsSync(path.join(root, path.dirname(README), m[1])), `${m[1]} is linked from the README and missing`);
  assert.ok(files.length > 15);
  for (const f of files) {
    const text = read(f);
    assert.ok(!DASHES.test(text), `${f} has an em or en dash`);
    if (f.endsWith('.md')) assert.ok(!/\b(revolutionary|game-?changing|blazing|cutting-edge|supercharge|unleash|world-class|next-gen)\b/i.test(text), `${f} has hype in it`);
    assert.ok(!/open[- ]source model/i.test(text), `${f}: say "open-weights"`);
  }
});

test('nothing published names a drive, a folder on someone\'s machine, a user or a network address', () => {
  const files = published();
  assert.ok(files.length > 20);
  for (const f of files) {
    // This file spells out the very patterns it looks for.
    if (/\.(png|jpg|gif|ico)$/.test(f) || f.endsWith('/docs.test.mjs')) continue;
    const text = read(f);
    // Fixtures use the obviously made-up user "someone".
    const cleaned = text.replace(/C:\\\\Users\\\\someone[^'"`\s]*/g, '').replace(/\/Users\/someone[^'"`\s]*/g, '').replace(/\/home\/someone[^'"`\s]*/g, '');
    assert.ok(!/\b[A-Z]:\\\\?(?:Users|Program Files|Windows|Caches|[A-Za-z_]+\\)/.test(cleaned), `${f} holds a Windows path`);
    assert.ok(!/\/(?:Users|home)\/[a-z][a-z0-9_-]+\//i.test(cleaned), `${f} holds a home folder`);
    assert.ok(!/\b(?:192\.168|10\.\d+)\.\d+\.\d+\b/.test(cleaned), `${f} holds a private network address`);
    assert.ok(!/DESKTOP-[A-Z0-9]{5,}|LAPTOP-[A-Z0-9]{5,}/.test(cleaned), `${f} holds a machine name`);
    assert.ok(!/RTX ?\d{4}|GeForce|Radeon RX/i.test(cleaned), `${f} names a graphics card`);
  }
  for (const f of files) assert.ok(!/^(CLAUDE|AGENTS|KICKOFF)\.md$|\.env|node_modules|results\//.test(f), `${f} should not be tracked`);
});
