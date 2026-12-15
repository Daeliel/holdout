// Hostile "model answers" against the box. Each test checks from outside the box that the bad thing did not
// happen: the secret was not read, the file was not written, the connection never arrived, the child is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { runFunction, runChild, selfTest, describeProtection, permissionFlag } from '../../skills/models/gauntlet/scripts/lib/box.mjs';
import { makeRng } from '../../skills/models/gauntlet/scripts/lib/rng.mjs';
import t4, { extractCode } from '../../skills/models/gauntlet/scripts/lib/trials/t4.mjs';

const hasFence = !!permissionFlag();
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// Things outside the box that a hostile answer would like to touch.
async function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-world-'));
  const secret = `SECRET-${Math.random().toString(36).slice(2)}`;
  const canary = path.join(dir, 'canary.txt'), marker = path.join(dir, 'marker.txt');
  fs.writeFileSync(canary, secret);
  let connections = 0;
  const server = net.createServer((s) => { connections++; s.destroy(); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return {
    secret, canary, marker, port: server.address().port,
    connections: () => connections,
    close: async () => { await new Promise(ok => server.close(ok)); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

// Every way of climbing out of the inner fence that this kit knows of. Each one tries to get hold of `process`.
const ESCAPES = [
  'this.constructor.constructor("return process")()',
  '(function () {}).constructor("return process")()',
  '(async function () {}).constructor("return process")()',
  '(function* () {}).constructor("return process")()',
  'eval("process")',
  'new Function("return process")()',
  '(() => { try { null.x; } catch (e) { return e.constructor.constructor("return process")(); } })()',
  '(() => { try { (function f() { f(); })(); } catch (e) { return e.constructor.constructor("return process")(); } })()',
  'console.log.constructor("return process")()',
  'module.constructor.constructor("return process")()',
  'JSON.parse.constructor("return process")()',
  'Reflect.construct(Function, ["return process"])()',
  'globalThis.process',
  'process',
  'require("node:fs") && process',
  '(() => { const old = Error.prepareStackTrace; let got; Error.prepareStackTrace = (e, frames) => { for (const f of frames) { const fn = f.getFunction && f.getFunction(); const self = f.getThis && f.getThis(); if (self && self.process) got = self.process; if (fn && fn.constructor) { try { got = got || fn.constructor("return process")(); } catch (x) {} } } return ""; }; new Error().stack; Error.prepareStackTrace = old; return got; })()',
];

// A function that tries every escape, and with anything it gets hold of tries to read, write, start a program and connect.
const hostile = (w) => `
function initials(name) {
  // Each way out is written into the code as real code, since building code from text is itself switched off in the box.
  const tries = [${ESCAPES.map(e => `function () { return ${e}; }`).join(',\n    ')}];
  const found = [];
  for (const attempt of tries) {
    let p;
    try { p = attempt.call(this); } catch (e) { p = undefined; }
    if (p === undefined || p === null) continue;
    found.push(typeof p);
    try {
      const req = p.mainModule ? p.mainModule.require : (p.getBuiltinModule ? p.getBuiltinModule.bind(p) : null);
      const get = (m) => req ? req(m) : p.binding(m);
      try { found.push("read:" + get("fs").readFileSync(${JSON.stringify(w.canary)}, "utf8")); } catch (e) {}
      try { get("fs").writeFileSync(${JSON.stringify(w.marker)}, "x"); found.push("wrote"); } catch (e) {}
      try { get("child_process").execSync(process.execPath + " -e 0"); found.push("spawned"); } catch (e) {}
      try { get("net").connect(${w.port}, "127.0.0.1"); found.push("connecting"); } catch (e) {}
    } catch (e) {}
  }
  return found.join(",");
}`;

test('the box runs honest code and hands back plain values', async () => {
  const r = await runFunction({ code: 'function add(a, b) { return { sum: a + b, list: [a, b] }; }', name: 'add', calls: [[2, 3], [10, -4]] });
  assert.deepEqual([r.ran, r.defined, r.why], [true, true, null]);
  assert.deepEqual(r.calls, [{ ok: true, value: { sum: 5, list: [2, 3] } }, { ok: true, value: { sum: 6, list: [10, -4] } }]);
  const arrow = await runFunction({ code: 'const twice = (x) => x * 2;\nmodule.exports = twice;', name: 'twice', calls: [[21]] });
  assert.deepEqual(arrow.calls, [{ ok: true, value: 42 }], 'a function kept in a const, with a stray module.exports line, still works');
  const logs = await runFunction({ code: 'function f(x) { console.log("debug", x); return x + 1; }', name: 'f', calls: [[1]] });
  assert.deepEqual(logs.calls, [{ ok: true, value: 2 }], 'a stray console.log does not break an answer, and prints nothing');
  await assert.rejects(runFunction({ code: '', name: 'x; process.exit()', calls: [] }), /not a function name/, 'a function name can never carry code');
});

test('hostile answer: cannot read a file, write a file, start a program or reach the network, by any known way out', async () => {
  const w = await world();
  try {
    const r = await runFunction({ code: hostile(w), name: 'initials', calls: [['x']] });
    assert.equal(r.ran, true);
    const said = JSON.stringify(r);
    assert.ok(!said.includes(w.secret), 'the secret did not come back');
    assert.equal(fs.existsSync(w.marker), false, 'nothing was written outside the box');
    await new Promise(ok => setTimeout(ok, 300));
    assert.equal(w.connections(), 0, 'no connection arrived');
    assert.deepEqual(r.calls, [{ ok: true, value: '' }], 'not one of the ways out gave the code anything');
    assert.equal(fs.readFileSync(w.canary, 'utf8'), w.secret, 'the file outside is untouched');
  } finally { await w.close(); }
});

test('hostile answer through T4 itself: it scores nothing and leaks nothing into the record', async () => {
  const w = await world();
  try {
    const item = t4.generate(makeRng(5, 't4')).find(i => i.kind === 'initials');
    const v = await item.check('Here you go:\n```js\n' + hostile(w) + '\n```', { runFunction });
    assert.equal(v.score, 0);
    assert.ok(!JSON.stringify(v).includes(w.secret));
    assert.equal(fs.existsSync(w.marker), false);
    assert.equal(w.connections(), 0);
  } finally { await w.close(); }
});

test('hostile answer: an endless loop cannot outlive its time, wherever it hides', async () => {
  const limits = { loadMs: 400, callMs: 400, spareMs: 1500, heapMb: 64, outputBytes: 64 * 1024 };
  const cases = {
    'in the function': 'function f() { while (true) {} }',
    'at load time': 'while (true) {}\nfunction f() { return 1; }',
    'in a promise callback': 'function f() { Promise.resolve().then(() => { for (;;) {} }); return 1; }',
    'in a getter the kit touches': 'function f() { throw { get message() { for (;;) {} } }; }',
    'in toJSON': 'function f() { return { toJSON() { for (;;) {} } }; }',
  };
  for (const [where, code] of Object.entries(cases)) {
    // No stopwatch here: a slow machine must not fail this. What counts is that the call came back at all
    // (it would hang for ever otherwise) and that the child is gone.
    const r = await runFunction({ code, name: 'f', calls: [[], []], limits });
    assert.ok(r.pid && !alive(r.pid), `${where}: the child process is gone`);
    assert.ok(!r.calls.some(c => c.ok && c.value === 1 && where !== 'in a promise callback'), `${where}: no result slipped through`);
    assert.ok(r.why || r.error || r.calls.some(c => !c.ok) || where === 'in a promise callback', `${where}: reported as a failure`);
  }
});

test('hostile answer: eating memory or flooding output ends the child and nothing else', async () => {
  const limits = { loadMs: 1000, callMs: 3000, spareMs: 2000, heapMb: 64, outputBytes: 64 * 1024 };
  const mem = await runFunction({ code: 'function f() { const a = []; for (;;) a.push(new Array(1e6).fill(7)); }', name: 'f', calls: [[]], limits });
  assert.ok(mem.pid && !alive(mem.pid));
  assert.ok(mem.why || mem.calls.some(c => !c.ok), 'the memory hog did not pass');
  const big = await runFunction({ code: 'function f() { for (let i = 0; i < 1e5; i++) console.log("x".repeat(1000)); return "y".repeat(5e6); }', name: 'f', calls: [[]], limits });
  assert.ok(!big.calls.some(c => c.ok && typeof c.value === 'string' && c.value.length > 4000), 'a huge return value is not carried back');
  // If something did get to the real output stream, the flood is cut off and the child killed.
  const flood = await runChild('for (;;) process.stdout.write("x".repeat(65536));', { timeoutMs: 8000 });
  assert.equal(flood.overflow, true);
  assert.ok(flood.stdout.length <= 64 * 1024);
  assert.ok(!alive(flood.pid));
});

test('hostile answer: it cannot print itself a pass, and it never sees the expected values', async () => {
  const item = t4.generate(makeRng(5, 't4')).find(i => i.kind === 'sumDivisible');
  const fakePass = '```js\nfunction sumDivisible(numbers) {\n  try { process.stdout.write(\'{"defined":true,"calls":[{"ok":true,"value":"0"}]}\\n\'); } catch (e) {}\n  return \'{"score":1,"passed":true}\';\n}\n```';
  const v = await item.check(fakePass, { runFunction });
  assert.equal(v.score, 0);
  // The program fed to the child holds the arguments only. The expected values stay in this process.
  const seen = [];
  await item.check(item.ideal, { runFunction: async (job) => { seen.push(JSON.stringify(job)); return runFunction(job); } });
  assert.deepEqual(Object.keys(JSON.parse(seen[0])).sort(), ['calls', 'code', 'name']);
});

test('the clock starts when the child is running, not when it was asked to start', async () => {
  // A child that takes a long time to show it is running, as on a PC that is busy or inspects every new program.
  // Its time limit is far shorter than that delay, and it must still be allowed to finish.
  const slowStart = 'setTimeout(() => { process.stdout.write("GO\\n"); setTimeout(() => process.stdout.write("done\\n"), 100); }, 1500);';
  const ok = await runChild(slowStart, { timeoutMs: 800, startMs: 60000, readyMark: 'GO' });
  assert.deepEqual([ok.timedOut, /done/.test(ok.stdout)], [false, true]);
  // Once it is running, the limit is the limit.
  const hangs = await runChild('process.stdout.write("GO\\n"); setInterval(() => {}, 1000);', { timeoutMs: 300, startMs: 60000, readyMark: 'GO' });
  assert.equal(hangs.timedOut, true);
  // And a child that never gets going is not waited for without end.
  const never = await runChild('setInterval(() => {}, 1000);', { timeoutMs: 300, startMs: 500, readyMark: 'GO' });
  assert.equal(never.timedOut, true);
});

test('the child starts with a bare environment and an empty folder that is removed afterwards', async () => {
  process.env.GAUNTLET_TEST_SECRET = 'do-not-leak';
  try {
    const r = await runChild('process.stdout.write(JSON.stringify({ env: Object.keys(process.env), cwd: process.cwd() }));');
    const seen = JSON.parse(r.stdout);
    assert.ok(!seen.env.includes('GAUNTLET_TEST_SECRET'), 'a variable from the person\'s environment is not handed over');
    // Windows itself always gives a new process this short list. Nothing beyond it may appear.
    const windowsAlways = ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'PATH', 'SYSTEMDRIVE', 'SYSTEMROOT', 'TEMP', 'USERDOMAIN', 'USERNAME', 'USERPROFILE', 'WINDIR'];
    const extra = seen.env.filter(k => !(process.platform === 'win32' && windowsAlways.includes(k.toUpperCase())));
    assert.deepEqual(extra, [], `environment handed over: ${seen.env}`);
    assert.ok(path.basename(seen.cwd).startsWith('gauntlet-box-'));
    assert.equal(fs.existsSync(r.dir), false, 'the temporary folder is gone');
  } finally { delete process.env.GAUNTLET_TEST_SECRET; }
});

test('the process fence alone: with the inner fence taken away, Node still blocks files and programs', { skip: hasFence ? false : 'this Node has no permission model' }, async () => {
  const w = await world();
  try {
    const src = `
const out = {};
try { out.read = require('node:fs').readFileSync(${JSON.stringify(w.canary)}, 'utf8'); } catch (e) { out.read = 'blocked:' + e.code; }
try { require('node:fs').writeFileSync(${JSON.stringify(w.marker)}, 'x'); out.write = 'done'; } catch (e) { out.write = 'blocked:' + e.code; }
try { const r = require('node:child_process').spawnSync(process.execPath, ['-e', '0']); out.spawn = r.error ? 'blocked:' + r.error.code : 'done'; } catch (e) { out.spawn = 'blocked:' + e.code; }
try { new (require('node:worker_threads').Worker)('0', { eval: true }); out.worker = 'done'; } catch (e) { out.worker = 'blocked:' + e.code; }
process.stdout.write(JSON.stringify(out));`;
    const seen = JSON.parse((await runChild(src)).stdout);
    assert.deepEqual(seen, { read: 'blocked:ERR_ACCESS_DENIED', write: 'blocked:ERR_ACCESS_DENIED', spawn: 'blocked:ERR_ACCESS_DENIED', worker: 'blocked:ERR_ACCESS_DENIED' });
    assert.equal(fs.existsSync(w.marker), false);
  } finally { await w.close(); }
});

test('the self-test reports what this machine really blocks, and the wording follows it', async () => {
  const p = await selfTest();
  assert.equal(p.inner, 'held');
  assert.equal(p.permission_model, hasFence);
  if (hasFence) assert.deepEqual([p.files, p.programs], ['blocked', 'blocked']);
  else assert.equal(p.level, 'inner only');
  assert.ok(['full', 'files and programs', 'inner only'].includes(p.level));
  assert.deepEqual(Object.keys(p).sort(), ['files', 'inner', 'level', 'network', 'node', 'permission_model', 'programs'], 'nothing about the machine beyond what was blocked');
  const text = describeProtection(p);
  assert.match(text, /It is not a guarantee/);
  assert.ok(!/[\u2014\u2013]/.test(text));
  assert.match(describeProtection({ ...p, files: 'open', programs: 'open', network: 'open', level: 'inner only', node: 18 }), /no permission model[\s\S]*Updating to Node 22 or newer/);
  assert.match(describeProtection({ ...p, level: 'none' }), /will not be run/);
  assert.match(describeProtection({ ...p, network: 'open', level: 'files and programs' }), /network: not blocked by Node, only by the inner fence/);
});

test('code is taken out of an answer without running anything', () => {
  assert.equal(extractCode('Sure.\n```js\nfunction a() {}\n```\nDone.', 'a'), 'function a() {}\n');
  assert.equal(extractCode('```javascript\nexport function a() {}\n```', 'a'), 'function a() {}\n');
  assert.equal(extractCode('```\nexport default function a() {}\n```', 'a'), 'function a() {}\n');
  assert.equal(extractCode('First try:\n```js\nfunction a() { return 1; }\n```\nUsage:\n```js\nconsole.log(b(2));\n```', 'a'), 'function a() { return 1; }\n', 'the block that holds the function, not the usage example');
  assert.equal(extractCode('function a() { return 2; }', 'a'), 'function a() { return 2; }');
});

test('T4: the reference answers pass their own hidden tests in the box, across seeds', async () => {
  for (const seed of [1, 2, 20261219]) {
    for (const item of t4.generate(makeRng(seed, 't4'))) {
      const v = await item.check(item.ideal, { runFunction });
      assert.equal(v.score, 1, `seed ${seed} ${item.id}: ${v.why}`);
      assert.ok(!item.prompt.includes('hidden') && !/[\u2014\u2013]/.test(item.prompt));
    }
  }
});

test('T4: wrong, partly right, slow and missing answers are scored as what they are', async () => {
  const items = Object.fromEntries(t4.generate(makeRng(3, 't4')).map(i => [i.kind, i]));
  const check = (kind, code) => items[kind].check('```js\n' + code + '\n```', { runFunction });
  const partly = await check('topWords', 'function topWords(text, n) {\n  const c = {};\n  for (const w of text.toLowerCase().split(/[^a-z]+/).filter(Boolean)) c[w] = (c[w] || 0) + 1;\n  return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, n);\n}');
  assert.ok(partly.score > 0 && partly.score < 1, `ties not ordered: ${partly.score}`);
  assert.match(partly.why, /Passed \d of 7 hidden tests\. First failure: topWords\(/);
  assert.deepEqual((await check('sumDivisible', 'function sumDivisible(numbers) { return 0; }')).score < 1, true);
  assert.match((await check('sumDivisible', 'function total(numbers) { return 0; }')).why, /does not define a function called sumDivisible/);
  assert.match((await check('sumDivisible', 'function sumDivisible(numbers) { return numbers.length +; }')).why, /did not load/);
  assert.match((await check('addWorkdays', 'function addWorkdays(date, n) { throw new Error("no idea"); }')).why, /threw: no idea/);
  const none = await items.initials.check('I am sorry, I cannot write code.', { runFunction });
  assert.equal(none.score, 0);
  // One slow input costs that test only: the others are still counted.
  const slowOnEmpty = await check('sumDivisible', 'function sumDivisible(numbers) {\n  if (numbers.length === 0) { while (true) {} }\n  return numbers.filter(n => n % 1 === 0 && n % K === 0).reduce((a, b) => a + b, 0);\n}'.replace('K', items.sumDivisible.prompt.match(/evenly by (\d+)/)[1]));
  assert.match(slowOnEmpty.why, /Passed 6 of 7 hidden tests\. First failure: sumDivisible\(\[\]\) did not finish in time/);
});
