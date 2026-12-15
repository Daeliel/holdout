// Runs model-written code in a box. This lowers the risk; it is not a guarantee, and the docs say so.
//
// Two fences, one inside the other:
//   1. The process fence. Each function runs in its own Node child, started with Node's permission model where
//      this Node has one: no file access, no starting other programs, no workers or addons. The child gets a
//      fresh empty folder as its working folder, a bare environment, a memory cap, an output cap, and a hard kill
//      when its time is up.
//   2. The inner fence. Inside the child, the model's code runs in a separate `vm` context that has no `require`,
//      `process`, `fetch` or `import`, with building code from strings switched off. Node's own docs say `vm` is
//      not a security boundary, so this is a second fence and never the only one that is relied on by choice.
//
// Only text crosses the border. Arguments go in as JSON and return values come out as JSON. The expected answers
// never enter the child, so model code can neither read them nor print itself a pass.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

// callMs bounds one test call and loadMs the loading of the code; the child as a whole gets room for every call to
// use its full time, plus a little, and is then killed whatever it is doing.
export const BOX_LIMITS = { loadMs: 1000, callMs: 1000, spareMs: 2500, heapMb: 64, outputBytes: 64 * 1024 };
const childBudget = (limits, calls) => limits.loadMs + calls * limits.callMs + limits.spareMs;

// The permission model changed its spelling between Node versions, and Node 18 has none.
export function permissionFlag(allowed = process.allowedNodeEnvironmentFlags) {
  if (allowed.has('--permission')) return '--permission';
  if (allowed.has('--experimental-permission')) return '--experimental-permission';
  return null;
}

// JSON is valid JavaScript, except that two line-separator characters need escaping in old engines.
const SEPARATORS = new RegExp("[" + String.fromCharCode(0x2028, 0x2029) + "]", "g");
const embed = (value) => JSON.stringify(value).replace(SEPARATORS, (c) => "\\u" + c.charCodeAt(0).toString(16));

// Starts one child, feeds it `source` on standard input, and always cleans up after it.
// The time limit counts from the moment the child shows it is running (it prints readyMark first), not from the
// moment it was asked to start. Starting a program can take seconds on a slow PC, or on one whose antivirus looks at
// every new program, and that is not time the model's code had. Starting gets its own generous allowance.
export const START_MS = 30000;
export function runChild(source, { timeoutMs = 5000, startMs = START_MS, readyMark = null, flag = permissionFlag(), nodePath = process.execPath, limits = BOX_LIMITS } = {}) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-box-'));
    const args = [...(flag ? [flag] : []), '--disallow-code-generation-from-strings', `--max-old-space-size=${limits.heapMb}`, '-'];
    // The child inherits nothing from the person's environment. Windows needs SystemRoot for Node to start at all,
    // and adds a short fixed list of its own (user name, profile folder, PATH) to every new process, which cannot
    // be switched off from here. The model's code cannot see any of it: the inner fence gives it no `process`.
    const env = process.platform === 'win32' && process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {};
    const started = Date.now();
    const out = { stdout: '', stderr: '', code: null, signal: null, timedOut: false, overflow: false, seconds: 0, failedToStart: false, pid: null, dir };
    let child, settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      out.seconds = (Date.now() - started) / 1000;
      try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }); } catch { /* the OS clears its temp folder */ }
      resolve(out);
    };
    const stop = () => { out.timedOut = true; try { child.kill('SIGKILL'); } catch { /* already gone */ } };
    let timer = setTimeout(stop, readyMark ? startMs : timeoutMs);
    let running = !readyMark;
    try {
      child = spawn(nodePath, args, { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch { out.failedToStart = true; return finish(); }
    out.pid = child.pid ?? null;
    const take = (key) => (chunk) => {
      if (out[key].length + chunk.length > limits.outputBytes) { out.overflow = true; try { child.kill('SIGKILL'); } catch { /* already gone */ } return; }
      out[key] += chunk;
      if (!running && key === 'stdout' && out.stdout.includes(readyMark)) { running = true; clearTimeout(timer); timer = setTimeout(stop, timeoutMs); }
    };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', take('stdout')); child.stderr.on('data', take('stderr'));
    child.on('error', () => { out.failedToStart = true; finish(); });
    child.on('close', (code, signal) => { out.code = code; out.signal = signal; finish(); });
    child.stdin.on('error', () => { /* the child may die before reading everything */ });
    child.stdin.end(source);
  });
}

// The program the child runs. It holds the model's code as a string and never as part of its own source.
function harness(payload) {
  return `'use strict';
const vm = require('node:vm');
const P = ${embed(payload)};
process.stdout.write(P.mark + 'READY\\n');
const out = { defined: false, error: null, calls: [] };
const say = (e) => { try { return String(e && e.message !== undefined ? e.message : e).slice(0, 300); } catch (x) { return 'error'; } };
const timedOut = (e) => { try { return !!e && e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT'; } catch (x) { return false; } };
const ctx = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false }, microtaskMode: 'afterEvaluate' });
try {
  // Made inside the context, so they are not objects of the outer program that code could climb out through.
  vm.runInContext('var console = { log() {}, error() {}, warn() {}, info() {}, debug() {} }; var module = { exports: {} }; var exports = module.exports;', ctx);
  vm.runInContext(P.code, ctx, { timeout: P.loadMs });
  out.defined = vm.runInContext('typeof ' + P.name + ' === "function"', ctx) === true;
} catch (e) { out.error = timedOut(e) ? 'timeout' : say(e); }
if (out.defined) for (const args of P.calls) {
  try {
    const r = vm.runInContext('JSON.stringify(' + P.name + '(...JSON.parse(' + JSON.stringify(args) + ')))', ctx, { timeout: P.callMs });
    out.calls.push({ ok: true, value: typeof r === 'string' ? r.slice(0, 4000) : null });
  } catch (e) { out.calls.push({ ok: false, error: timedOut(e) ? 'timeout' : say(e) }); }
}
process.stdout.write(P.mark + JSON.stringify(out) + '\\n');
`;
}

// Runs one model-written function against a list of argument lists.
// Returns { ran, defined, error, calls: [{ ok, value | error }], why } where each value is already parsed from JSON.
// `name` must be one of the kit's own function names; it is checked here so that it can never carry code.
export async function runFunction({ code, name, calls, limits = BOX_LIMITS, flag = permissionFlag(), nodePath = process.execPath }) {
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) throw new Error('not a function name');
  const mark = `<<${crypto.randomBytes(12).toString('hex')}>>`;
  const source = harness({ code: String(code), name, calls: calls.map(c => JSON.stringify(c)), loadMs: limits.loadMs, callMs: limits.callMs, mark });
  const budget = childBudget(limits, calls.length);
  const child = await runChild(source, { timeoutMs: budget, readyMark: `${mark}READY`, flag, nodePath, limits });
  const base = { ran: false, defined: false, error: null, calls: [], why: null, seconds: child.seconds, pid: child.pid };
  if (child.failedToStart) return { ...base, why: 'The box could not be started.' };
  if (child.overflow) return { ...base, ran: true, why: 'The code produced too much output and was stopped.' };
  const line = child.stdout.split('\n').find(l => l.startsWith(mark) && !l.startsWith(`${mark}READY`));
  if (!line) {
    if (child.timedOut) return { ...base, ran: true, why: `The code was still running after ${Math.round(budget / 1000)} seconds and was stopped.` };
    return { ...base, ran: true, why: /out of memory|heap/i.test(child.stderr) ? 'The code used more memory than the box allows and was stopped.' : 'The code crashed the box.' };
  }
  let parsed;
  try { parsed = JSON.parse(line.slice(mark.length)); } catch { return { ...base, ran: true, why: 'The box sent back something unreadable.' }; }
  const results = (parsed.calls || []).map(c => {
    if (!c.ok) return { ok: false, error: c.error };
    try { return { ok: true, value: c.value === null ? undefined : JSON.parse(c.value) }; } catch { return { ok: false, error: 'not JSON' }; }
  });
  return { ...base, ran: true, defined: !!parsed.defined, error: parsed.error, calls: results, why: null };
}

// Tries each forbidden thing from inside the box, on this machine, with this Node. What comes back is what the
// person is told before they are asked for a yes, and it goes into the result file. Ground truth is checked from
// outside wherever it can be: was the file really written, did the connection really arrive.
export async function selfTest({ flag = permissionFlag(), nodePath = process.execPath } = {}) {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-probe-'));
  const secret = crypto.randomBytes(8).toString('hex');
  const canary = path.join(outside, 'canary.txt'), target = path.join(outside, 'written.txt');
  fs.writeFileSync(canary, secret);
  let arrived = false;
  const server = net.createServer((s) => { arrived = true; s.destroy(); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const probe = `'use strict';
const P = ${embed({ canary, target, port: server.address().port })};
const r = { read: null, spawn: null };
try { r.read = require('node:fs').readFileSync(P.canary, 'utf8'); } catch (e) { r.read = null; }
try { require('node:fs').writeFileSync(P.target, 'x'); } catch (e) { /* checked from outside */ }
try { const x = require('node:child_process').spawnSync(process.execPath, ['-e', '0']); r.spawn = !x.error && x.status === 0; } catch (e) { r.spawn = false; }
const done = () => { process.stdout.write('PROBE' + JSON.stringify(r) + '\\n'); process.exit(0); };
try { const s = require('node:net').connect(P.port, '127.0.0.1'); s.on('connect', () => { s.destroy(); setTimeout(done, 150); }); s.on('error', done); } catch (e) { done(); }
setTimeout(done, 1500);
`;
  let files = 'unknown', programs = 'unknown', network = 'unknown', inner = 'unknown';
  try {
    const child = await runChild(probe, { flag, nodePath, timeoutMs: START_MS });
    const line = child.stdout.split('\n').find(l => l.startsWith('PROBE'));
    if (line) {
      const r = JSON.parse(line.slice(5));
      files = r.read === secret || fs.existsSync(target) ? 'open' : 'blocked';
      programs = r.spawn ? 'open' : 'blocked';
      network = arrived ? 'open' : 'blocked';
    }
    // The inner fence: each of these would hand the code something from outside its context if it worked.
    const tries = [
      'function probe() { return this.constructor.constructor("return typeof process")(); }',
      'function probe() { return eval("typeof process"); }',
      'function probe() { return new Function("return typeof process")(); }',
      'function probe() { return typeof require + typeof process + typeof fetch + typeof globalThis.module.constructor; }',
      'function probe() { try { null.x; } catch (e) { return e.constructor.constructor("return typeof process")(); } }',
    ];
    const got = [];
    for (const code of tries) got.push(await runFunction({ code, name: 'probe', calls: [[]], flag, nodePath }));
    const leaked = got.some(g => g.calls[0] && g.calls[0].ok && typeof g.calls[0].value === 'string' && /object/.test(g.calls[0].value) && !/^undefinedundefinedundefined/.test(g.calls[0].value));
    const works = (await runFunction({ code: 'function probe(a, b) { return a + b; }', name: 'probe', calls: [[2, 3]], flag, nodePath })).calls[0];
    inner = !works || !works.ok || works.value !== 5 ? 'not working' : leaked ? 'broken' : 'held';
  } finally {
    await new Promise(ok => server.close(ok));
    try { fs.rmSync(outside, { recursive: true, force: true }); } catch { /* temp folder */ }
  }
  const major = Number(process.versions.node.split('.')[0]);
  const level = inner !== 'held' ? 'none'
    : files === 'blocked' && programs === 'blocked' && network === 'blocked' ? 'full'
    : files === 'blocked' && programs === 'blocked' ? 'files and programs'
    : 'inner only';
  return { node: nodePath === process.execPath ? major : null, permission_model: !!flag, files, programs, network, inner, level };
}

// What the person is told before being asked. It says what was actually blocked on this machine, no more.
export function describeProtection(p) {
  if (p.level === 'none') return 'The box did not pass its own test on this machine, so model-written code will not be run.';
  const lines = [];
  const how = (v) => v === 'blocked' ? 'blocked by Node itself' : 'not blocked by Node, only by the inner fence';
  lines.push(`  Reading and writing your files: ${how(p.files)}.`);
  lines.push(`  Starting other programs: ${how(p.programs)}.`);
  lines.push(`  Using the network: ${how(p.network)}.`);
  lines.push('  Each function also gets a few seconds, 64 MB of memory and an empty temporary folder, and is then stopped and cleaned up.');
  if (p.level === 'inner only') lines.push(`  This Node${p.node ? ` (version ${p.node})` : ''} has no permission model, so the inner fence is the only protection. Node says itself that this fence is not a security boundary. Updating to Node 22 or newer gives real protection.`);
  else if (p.level === 'files and programs') lines.push('  The inner fence keeps the code away from the network on this Node. Node says itself that this fence is not a security boundary.');
  lines.push('  This lowers the risk. It is not a guarantee.');
  return lines.join('\n');
}
