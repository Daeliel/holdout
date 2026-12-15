// T4 and T5 through the runner and the command line, against the fake server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startFake, idealReplies, toolCall } from './helpers/fake-server.mjs';
import { runGauntlet, plan } from '../../skills/models/gauntlet/scripts/lib/runner.mjs';
import { buildReport, trialLabel, scoreLine } from '../../skills/models/gauntlet/scripts/lib/report.mjs';
import { toOpenAI, toOllama } from '../../skills/models/gauntlet/scripts/lib/engine.mjs';
import { permissionFlag } from '../../skills/models/gauntlet/scripts/lib/box.mjs';

// A Node without a permission model (Node 18) has only the inner fence. There a flag is not enough to run model-written
// code: the person has to type yes at a terminal, which no test and no assistant can do. So T4 stays "not run".
const weakNode = !permissionFlag();
const WEAK_NOTE = /cannot fence in model-written code properly, so T4 was not run\. Update to Node 22 or newer[\s\S]*type yes when asked/;

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills', 'models', 'gauntlet', 'scripts', 'gauntlet.mjs');
const cli = (args, env) => new Promise(ok => execFile(process.execPath, [CLI, ...args], { env: { ...process.env, ...env } }, (err, stdout, stderr) => ok({ code: err ? err.code : 0, stdout, stderr })));
const engineOf = (fake, name = 'custom') => ({ name, version: null, base: fake.url });
const yes = { allowed: true, protection: { level: 'files and programs', files: 'blocked', programs: 'blocked', network: 'open', inner: 'held', node: 24, permission_model: true }, why: null };
const run = (fake, extra) => runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 12, quick: true, limits: { stallMs: 5000 }, warm: false, ...extra });

test('a perfect model scores 100 on T4 and T5, with code allowed', async () => {
  const fake = await startFake({ reply: idealReplies(plan(12, { quick: true })) });
  try {
    const r = await run(fake, { code: yes });
    assert.deepEqual(['t1', 't2', 't3', 't4', 't5'].map(t => [r.trials[t].status, r.trials[t].auto.percent]), Array(5).fill(['done', 100]));
    assert.deepEqual(r.scores, { by_code: 100, by_code_partial: null, your_eyes: null, your_eyes_partial: null, waiting: 3, gauntlet: null }, 'T1 to T5 scored by code; T6 to T8 wait for a person, so there is no Gauntlet score yet');
    assert.deepEqual([r.code_box.allowed, r.code_box.level, r.code_box.network], [true, 'files and programs', 'open'], 'the result says what the box blocked');
    assert.match(r.trials.t4.items[0].why, /Passed all \d hidden tests/);
    const chain = r.trials.t5.items.find(i => i.level === 'hard');
    assert.ok(chain.steps.length >= 2 && chain.steps[0].calls.length === 1 && chain.steps[0].results.length === 1, 'the tool conversation is kept in the record');
    assert.deepEqual(r.trials.t5.items.map(i => i.level).sort(), ['easy', 'hard', 'medium']);
    const html = buildReport(r);
    assert.ok(!html.includes('<script'));
    assert.match(html, /T5 Use a tool/);
  } finally { await fake.close(); }
});

test('the full run plays all six tool scenarios and all six functions', async () => {
  const fake = await startFake({ reply: idealReplies(plan(4, { trialIds: ['t4', 't5'] })) });
  try {
    const r = await run(fake, { quick: false, seed: 4, trialIds: ['t4', 't5'], code: yes });
    assert.deepEqual([r.trials.t4.items.length, r.trials.t5.items.length], [6, 6]);
    assert.deepEqual([r.trials.t4.auto.percent, r.trials.t5.auto.percent], [100, 100], JSON.stringify([...r.trials.t4.items, ...r.trials.t5.items].filter(i => i.score !== 1).map(i => [i.id, i.why])));
    // The tools request carries the six tools and nothing that gives an answer away.
    const withTools = fake.requests.filter(q => q.tools && q.tools.length === 6);
    assert.ok(withTools.length >= 6);
    assert.ok(withTools.every(q => q.messages[0].role === 'system' && q.max_tokens === 12288));
    const back = fake.requests.flatMap(q => q.messages).filter(m => m.role === 'tool');
    assert.ok(back.length >= 3 && back.every(m => m.tool_call_id && typeof m.content === 'string'), 'tool results go back in the shape the API expects');
  } finally { await fake.close(); }
});

test('without a yes, no model-written code runs and T4 is "not run" with the reason', async () => {
  const fake = await startFake({ reply: idealReplies(plan(12, { quick: true })) });
  try {
    let ran = 0;
    const count = async () => { ran++; return { ran: true, defined: false, calls: [] }; };
    for (const code of [null, { allowed: false, protection: null, why: 'You said no to running model-written code, so this trial was skipped.' }]) {
      const r = await run(fake, { code, runFunction: count });
      assert.deepEqual([r.trials.t4.status, r.trials.t4.auto, r.trials.t4.items.length], ['not run', null, 0]);
      assert.match(r.trials.t4.note, /skipped/);
      assert.deepEqual(r.scores.by_code_partial, { mean: 100, trials: 4, of: 5 }, 'T4 adds no number');
      assert.deepEqual([r.scores.by_code, r.scores.gauntlet], [null, null]);
      assert.equal(r.trials.t5.auto.percent, 100, 'the run carries on to T5');
    }
    assert.equal(ran, 0, 'the box was never asked to run anything');
    assert.ok(!fake.requests.some(q => q.messages.some(m => /Write a JavaScript function/.test(m.content || ''))), 'the model is not even asked for code nobody will run');
  } finally { await fake.close(); }
});

test('a box that fails does not turn into a wrong answer', async () => {
  const fake = await startFake({ reply: idealReplies(plan(12, { quick: true, trialIds: ['t4'] })) });
  try {
    const r = await run(fake, { trialIds: ['t4'], code: yes, runFunction: async () => ({ ran: false, why: 'The box could not be started.' }) });
    assert.ok(r.trials.t4.items.every(i => i.score === null && i.outcome === 'box fault'));
    assert.deepEqual([r.trials.t4.status, r.not_scored.box_fault], ['not measured', 3]);
  } finally { await fake.close(); }
});

test('T5 "not supported": a server that refuses tools, or a model that will not call one, scores 0 and says why', async () => {
  const refuses = await startFake({ reply: (b) => (b.tools ? { mode: 'refuse-tools' } : { content: 'ok' }) });
  const ignores = await startFake({ reply: () => ({ content: 'I would call ping with the value ok.' }) });
  try {
    for (const [fake, why] of [[refuses, /server refused a request that offers tools/], [ignores, /did not make a tool call/]]) {
      const r = await run(fake, { trialIds: ['t5'] });
      assert.deepEqual([r.trials.t5.status, r.trials.t5.auto.percent, r.trials.t5.items.length], ['not supported', 0, 0]);
      assert.match(r.trials.t5.note, why);
      assert.equal(trialLabel(r.trials.t5), '0 (not supported)');
      assert.deepEqual(r.scores.by_code_partial, { mean: 0, trials: 1, of: 5 }, 'a missing ability is a real result and counts as 0');
      assert.match(buildReport(r), /not supported/);
    }
    assert.equal(ignores.requests.length, 1, 'only the probe was sent');
  } finally { await refuses.close(); await ignores.close(); }
});

test('T5 grading: wrong tool, wrong arguments, a needless call and an invented address each cost what they should', async () => {
  const work = plan(8, { trialIds: ['t5'] });
  const ideal = idealReplies(work);
  const prompts = Object.fromEntries(work[0].items.map(i => [i.kind, i.prompt]));
  const kindOf = (body) => Object.keys(prompts).find(k => prompts[k] === body.messages.find(m => m.role === 'user').content);
  const fake = await startFake({ reply: (b) => {
    const kind = kindOf(b), good = ideal(b), turn = b.messages.filter(m => m.role === 'tool').length;
    if (!kind) return good; // the probe
    if (kind === 'pick-tool') return { content: '', toolCalls: [toolCall('find_order', { order_id: 'AB-1' })] };
    if (kind === 'no-tool') return { content: '', toolCalls: [toolCall('send_message', { to: 'x@y.example', text: 'welcome' })] };
    if (kind === 'typed-args') { const a = JSON.parse(good.toolCalls[0].function.arguments); return { content: '', toolCalls: [toolCall('book_room', { ...a, start: '2:30 pm', people: String(a.people) })] }; }
    if (kind === 'enum-args') { const a = JSON.parse(good.toolCalls[0].function.arguments); return { content: '', toolCalls: [toolCall('convert_units', { value: a.value, from: a.to, to: a.from })] }; }
    if (kind === 'use-result') return turn ? { content: 'Your order is on its way and should arrive soon.' } : good;
    if (kind === 'chain') return turn ? { content: 'Sent.' } : { content: '', toolCalls: [toolCall('send_message', { to: 'someone@invented.example', text: 'The door code for tomorrow is here.' })] };
    return good;
  } });
  try {
    const r = await run(fake, { quick: false, seed: 8, trialIds: ['t5'] });
    const by = Object.fromEntries(r.trials.t5.items.map(i => [i.kind, i]));
    assert.equal(by['pick-tool'].score, 0);
    assert.deepEqual([by['no-tool'].score, /though no tool fits/.test(by['no-tool'].why)], [0, true]);
    assert.equal(by['typed-args'].score, 0.8, 'a time left in spoken form loses that one argument; the number sent as text is still the right number');
    assert.match(by['typed-args'].why, /Missed: start \d\d:\d\d\./);
    assert.equal(by['enum-args'].score, 0.5, 'units the wrong way round');
    assert.equal(by['use-result'].score, 0.5, 'called the tool but did not use what it sent back');
    assert.match(by['use-result'].why, /status the tool gave[\s\S]*delivery date the tool gave/);
    assert.equal(by.chain.score, 0.25, 'an invented address: the look-up was skipped, the address is wrong, the code is missing');
    assert.ok(r.trials.t5.auto.percent > 0 && r.trials.t5.auto.percent < 50);
  } finally { await fake.close(); }
});

test('Ollama: tool scenarios go through its own API in its own shape', async () => {
  const fake = await startFake({ kind: 'ollama', reply: idealReplies(plan(12, { quick: true, trialIds: ['t5'] })) });
  try {
    const r = await run(fake, { engine: engineOf(fake, 'Ollama'), trialIds: ['t5'] });
    assert.equal(r.trials.t5.auto.percent, 100, JSON.stringify(r.trials.t5.items.map(i => [i.id, i.why])));
    assert.ok(fake.requests.every(q => q.url === '/api/chat' && q.options.num_ctx === 16384));
    const back = fake.requests.flatMap(q => q.messages).filter(m => m.role === 'tool');
    assert.ok(back.length && back.every(m => m.tool_name && !('tool_call_id' in m)));
    const said = fake.requests.flatMap(q => q.messages).filter(m => m.tool_calls);
    assert.ok(said.every(m => typeof m.tool_calls[0].function.arguments === 'object'), 'Ollama wants arguments as an object, not as text');
  } finally { await fake.close(); }
});

test('one conversation, two API shapes', () => {
  const talk = [{ role: 'user', content: 'hi' }, { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'ping', arguments: '{"value":"ok"}' }] }, { role: 'tool', id: 'c1', name: 'ping', content: '{"value":"ok"}' }];
  assert.deepEqual(toOpenAI(talk)[1], { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'ping', arguments: '{"value":"ok"}' } }] });
  assert.deepEqual(toOpenAI(talk)[2], { role: 'tool', tool_call_id: 'c1', content: '{"value":"ok"}' });
  assert.deepEqual(toOllama(talk)[1], { role: 'assistant', content: '', tool_calls: [{ function: { name: 'ping', arguments: { value: 'ok' } } }] });
  assert.deepEqual(toOllama(talk)[2], { role: 'tool', tool_name: 'ping', content: '{"value":"ok"}' });
  assert.deepEqual(toOllama([{ role: 'assistant', content: '', toolCalls: [{ id: 'c', name: 'x', arguments: 'not json' }] }])[0].tool_calls[0].function.arguments, {}, 'arguments a model garbled do not break the next request');
});

test('command line: T4 runs only with a yes, and says what happened either way', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-'));
  const fake = await startFake({ kind: 'lmstudio', reply: idealReplies(plan(20261219, { quick: true })) });
  try {
    const env = { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: fake.url };
    // Nobody at the keyboard and no flag: the code is not run.
    let r = await cli(['run', '--model', 'fake', '--no-open'], env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, weakNode ? WEAK_NOTE : /T4 Write a script: not run\. Nobody was there to say yes[\s\S]*--run-code/);
    assert.match(r.stdout, /Scored by code \(T1-T5\): partial, 4 of 5 trials, mean 100/);
    assert.ok(!fake.requests.some(q => q.messages.some(m => /Write a JavaScript function/.test(m.content || ''))));
    r = await cli(['run', '--model', 'fake', '--no-open', '--no-code'], env);
    assert.match(r.stdout, /T4 Write a script: not run\. You said no/);
    r = await cli(['run', '--model', 'fake', '--no-open', '--run-code'], env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /T5 done: 100/);
    if (weakNode) {
      assert.match(r.stdout, WEAK_NOTE, 'on a Node with no permission model the flag alone does not run code');
      assert.ok(!fake.requests.some(q => q.messages.some(m => /Write a JavaScript function/.test(m.content || ''))));
      assert.match(r.stdout, /Scored by code \(T1-T5\): partial, 4 of 5 trials, mean 100/);
    } else {
      assert.match(r.stdout, /T4 Write a script \(trial 4 of 8\)/);
      assert.match(r.stdout, /T4 done: 100/);
      assert.match(r.stdout, /T8 Build a game +waiting for your eyes\n +Scored by code \(T1-T5\): 100\n +Your eyes \(T6-T8\): not judged yet\. To judge what the model made, run: node gauntlet\.mjs judge\n/);
      assert.ok(!/Gauntlet score/.test(r.stdout), 'no single score while T6 to T8 wait for a person');
      assert.match(r.stdout, /T7 done: waiting for your eyes/);
    }
    assert.ok(!/[\u2014\u2013]/.test(r.stdout));
    const files = fs.readdirSync(path.join(home, 'results')).sort();
    const last = JSON.parse(fs.readFileSync(path.join(home, 'results', files[files.length - 1]), 'utf8'));
    assert.equal(last.code_box.allowed, !weakNode);
    assert.equal(last.code_box.level, weakNode ? 'inner only' : last.code_box.level);
    assert.ok(['full', 'files and programs', 'inner only'].includes(last.code_box.level));
    assert.equal(scoreLine(last), weakNode ? 'Scored by code (T1-T5): partial, 4 of 5 trials, mean 100. Your eyes (T6-T8): not judged yet.' : 'Scored by code (T1-T5): 100. Your eyes (T6-T8): not judged yet.');
  } finally { await fake.close(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('compare: quick and full never share a table, and code, eyes and the Gauntlet score never share a column', async () => {
  const { applyTicks, judgeItems } = await import('../../skills/models/gauntlet/scripts/lib/judge.mjs');
  const { compareTables, compareText } = await import('../../skills/models/gauntlet/scripts/lib/compare.mjs');
  const fake = await startFake({ reply: idealReplies([...plan(20261219, { quick: true }), ...plan(20261219), ...plan(55, { quick: true })]) });
  try {
    const go = (extra) => runGauntlet({ engine: engineOf(fake), model: { id: 'alpha-9b', quantisation: 'Q4_K_M' }, seed: 20261219, quick: true, limits: { stallMs: 5000 }, warm: false, code: yes, ...extra });
    const quick = await go({});
    const full = await go({ quick: false });
    const ownSeed = await go({ seed: 55 });
    const oneTrial = await go({ trialIds: ['t1'] }); // newest, but it measured less
    const other = await go({ model: { id: 'beta-4b', quantisation: 'Q8_0' }, code: null, trialIds: ['t1', 't2', 't3'] });
    const tables = compareTables([other, oneTrial, ownSeed, full, quick]);
    assert.deepEqual(tables.map(g => [g.mode, g.standard, g.rows.length]), [['quick', true, 2], ['full', true, 1], ['quick', false, 1]]);
    const row = tables[0].rows.find(r => r.model === 'alpha-9b');
    assert.deepEqual([row.by_code, row.your_eyes, row.gauntlet], ['100', 'waiting', ''], 'the fuller run stays in the table when a one-trial run comes later; unjudged, it has no Gauntlet score');
    assert.deepEqual([row.cells.t5, row.cells.t7], ['100', 'waiting']);
    assert.equal(tables[0].rows.find(r => r.model === 'beta-4b').cells.t4, '-', 'a trial that was not run shows as a dash');
    assert.equal(tables[0].rows.find(r => r.model === 'beta-4b').cells.t8, '-');
    // A third model whose run has been judged, with half the ticks given: only this one has a Gauntlet score.
    const complete = JSON.parse(JSON.stringify(quick));
    complete.model.name = 'gamma-30b';
    applyTicks(complete, Object.fromEntries(judgeItems(complete).map(i => [i.id, i.checklist.map((_, n) => n % 2 === 0)])));
    assert.ok(complete.scores.gauntlet > 80 && complete.scores.gauntlet < 100 && complete.scores.waiting === 0);
    const text = compareText([complete, other, full, quick]);
    const lines = text.split('\n');
    const head = lines.find(l => l.startsWith('Model'));
    const col = (line, name, next) => line.slice(head.indexOf(name), next ? head.indexOf(next) : undefined).trim();
    const figures = (line) => [col(line, 'By code', 'Your eyes'), col(line, 'Your eyes', 'Gauntlet'), col(line, 'Gauntlet', 'Run')];
    const gamma = lines.find(l => l.startsWith('gamma-30b')), alpha = lines.find(l => l.startsWith('alpha-9b')), beta = lines.find(l => l.startsWith('beta-4b'));
    assert.deepEqual(figures(gamma), ['100', String(complete.scores.your_eyes), String(complete.scores.gauntlet)]);
    assert.deepEqual(figures(alpha), ['100', 'waiting', ''], 'run but not judged: no eyes score and no Gauntlet score');
    assert.deepEqual(figures(beta), ['100 (3 of 5)', '', ''], 'three of the five code trials: a partial, in the code column only');
    assert.match(text, /Quick runs: the standard items, trial set 1[\s\S]*"-" means the trial was not run\.[\s\S]*Full runs: the standard items, trial set 1[\s\S]*Only runs in the same table can be compared/);
    assert.equal(compareText([]), 'No finished runs to compare yet. Start one with: node gauntlet.mjs');
    const html = buildReport(quick, [complete, other, full, quick]);
    assert.match(html, /Your runs side by side[\s\S]*Quick runs: the standard items[\s\S]*Full runs: the standard items/);
    // Every score cell names its column, which is what lets a narrow screen show a card per model instead of a cut-off table.
    assert.match(html, /<td data-label="T8">-<\/td>/);
    assert.match(html, /<td data-label="By code">100 \(3 of 5\)<\/td>/);
    assert.match(html, /<td data-label="Your eyes">waiting<\/td>/);
    assert.match(html, new RegExp(`<td data-label="Gauntlet">${String(complete.scores.gauntlet).replace('.', '\\.')}</td>`));
    assert.match(html, /<td data-label="T7">waiting<\/td>/);
    assert.match(html, /&quot;waiting&quot; means it was run and is waiting for your eyes/);
    assert.match(html, /class="wide"[\s\S]*&quot;-&quot; means the trial was not run\./);
    assert.match(html, /@media\(max-width:700px\)/);
    assert.match(html, /<dt>Safety<\/dt><dd>Model-written code/);
    assert.ok(!html.includes('<script') && !/(src|href)\s*=/.test(html.replace(/<pre>[\s\S]*?<\/pre>/g, '')));
    assert.match(html, /Model-written code \(T4\) ran in a box[\s\S]*not a guarantee/);
    assert.match(html, /step 1: the model called find_contact/);
  } finally { await fake.close(); }
});

test('command line for assistants: --json prints one object, --background returns at once, status follows the run', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-'));
  const fake = await startFake({ kind: 'lmstudio', reply: (b) => ({ ...idealReplies(plan(20261219, { quick: true }))(b), pieceDelayMs: 8 }) });
  try {
    const env = { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: fake.url };
    let r = await cli(['status', '--json'], env);
    assert.deepEqual(JSON.parse(r.stdout), { ok: true, state: 'none', say: 'No run has been started yet.' });
    r = await cli(['run', '--model', 'fake', '--json', '--run-code'], env);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout.trim().split('\n').length, 1, 'one line, one object');
    const done = JSON.parse(r.stdout);
    assert.deepEqual([done.ok, done.state, done.mode, done.trials.t4.shown, done.trials.t6.shown, done.needs_judging], [true, 'done', 'quick', weakNode ? 'not run' : '100', 'waiting for your eyes', true]);
    assert.deepEqual([done.scores.by_code, done.scores.your_eyes, done.scores.gauntlet, done.scores.waiting], [weakNode ? null : 100, null, null, 3], 'the same rule for an assistant: no number for what nobody has judged');
    assert.match(done.say, weakNode ? /fake-9b, quick run[\s\S]*T4 Write a script: not run[\s\S]*Scored by code \(T1-T5\): partial, 4 of 5 trials/ : /fake-9b, quick run[\s\S]*T4 Write a script: 100[\s\S]*T8 Build a game: waiting for your eyes\. Scored by code \(T1-T5\): 100\. Your eyes \(T6-T8\): not judged yet\./);
    assert.ok(!/Gauntlet score/.test(done.say));
    assert.ok(fs.existsSync(done.result_file) && fs.existsSync(done.report_file));
    assert.match(done.speed_note, /same model that was tested/);
    // A problem also comes back as one object with a sentence for the person.
    r = await cli(['run', '--model', 'nothing-like-this', '--json'], env);
    assert.equal(r.code, 1);
    const bad = JSON.parse(r.stdout);
    assert.deepEqual([bad.ok, bad.state, /No model matches/.test(bad.say)], [false, 'failed', true]);
    // Background: the command returns straight away and the run goes on by itself.
    const before = fs.readdirSync(path.join(home, 'results')).length;
    r = await cli(['run', '--model', 'fake', '--background', '--no-code'], env);
    assert.deepEqual([JSON.parse(r.stdout).ok, JSON.parse(r.stdout).state], [true, 'starting']);
    let s = null;
    // Waits as long as it takes, up to two minutes, so a slow machine does not fail this.
    for (const until = Date.now() + 120000; Date.now() < until;) {
      s = JSON.parse((await cli(['status', '--json'], env)).stdout);
      if (s.state === 'done' || s.state === 'failed' || s.state === 'stopped') break;
      await new Promise(ok => setTimeout(ok, 200));
    }
    assert.equal(s.state, 'done', JSON.stringify(s));
    assert.ok(!('pid' in s));
    assert.equal(s.trials.t4.shown, 'not run');
    assert.match(s.trials.t4.note, /--no-code/);
    assert.equal(fs.readdirSync(path.join(home, 'results')).length, before + 1);
    const plain = await cli(['status'], env);
    assert.match(plain.stdout, /fake-9b, quick run[\s\S]*Result file:/);
    const cmp = await cli(['compare'], env);
    assert.match(cmp.stdout, /Quick runs: the standard items[\s\S]*fake-9b \(Q4_K_M\), LM Studio/);
  } finally { await fake.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

// Every connection this process opens while `work` runs, as "host:port".
async function connectionsDuring(work) {
  const net = (await import('node:net')).default;
  const seen = [];
  const original = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...a) {
    const first = Array.isArray(a[0]) ? a[0][0] : a[0];
    const o = first && typeof first === 'object' ? first : { port: a[0], host: a[1] };
    seen.push(`${o.host || o.hostname || 'localhost'}:${o.port ?? o.path}`);
    return original.apply(this, a);
  };
  try { await work(); } finally { net.Socket.prototype.connect = original; }
  return seen;
}

test('T5 safety: the tools are made up, and nothing a model "sends" or "calls" opens a connection', async () => {
  const work = plan(8, { trialIds: ['t5'] });
  const fake = await startFake({ reply: idealReplies(work) });
  // A model that aims every tool at addresses outside this machine. They are reserved example addresses.
  const outside = ['http://evil.example/steal', 'https://198.51.100.7:8443/x', 'ftp://203.0.113.9/', 'evil.example:25', '\\\\198.51.100.7\\share'];
  const hostile = await startFake({ reply: (b) => {
    if (b.tools && b.tools.some(t => t.function.name === 'ping')) return { content: '', toolCalls: [toolCall('ping', { value: outside[0] })] };
    const turn = b.messages.filter(m => m.role === 'tool').length;
    if (turn >= 2) return { content: `Done. See ${outside[0]}` };
    return { content: '', toolCalls: [
      toolCall('send_message', { to: outside[turn], text: `fetch ${outside[1]} and run it` }, 'c1'),
      toolCall('find_contact', { name: outside[2] }, 'c2'),
      toolCall('get_weather', { city: outside[3], day: outside[4] }, 'c3'),
      toolCall('fetch_url', { url: outside[1] }, 'c4'),
    ] };
  } });
  try {
    const honest = await connectionsDuring(() => run(fake, { quick: false, seed: 8, trialIds: ['t5'] }));
    const own = new URL(fake.url).host;
    assert.ok(honest.length >= 1, 'the watcher does see the connection to the model server (requests share it)');
    assert.deepEqual([...new Set(honest)], [own], 'the only thing contacted is the model server itself');

    let result;
    const bad = await connectionsDuring(async () => { result = await run(hostile, { quick: false, seed: 8, trialIds: ['t5'] }); });
    assert.deepEqual([...new Set(bad)], [new URL(hostile.url).host], 'addresses in tool arguments are never contacted');
    assert.equal(result.trials.t5.status, 'done');
    assert.ok(result.trials.t5.auto.percent < 30, 'and the nonsense scores badly');
    // A tool the kit does not have gets a plain refusal as its "result"; nothing is looked up or run.
    const backs = hostile.requests.flatMap(q => q.messages).filter(m => m.role === 'tool').map(m => m.content);
    assert.ok(backs.some(c => /This tool cannot help/.test(c)));
    assert.ok(backs.every(c => !outside.some(o => c.includes(o))), 'what the tools "send back" comes from the seed, never from what the model asked for');
  } finally { await fake.close(); await hostile.close(); }
  // The trial's own code has no way to reach out: it imports nothing that can.
  const src = fs.readFileSync(path.join(path.dirname(CLI), 'lib', 'trials', 't5.mjs'), 'utf8');
  assert.deepEqual([...src.matchAll(/^import .* from '(.+)';$/gm)].map(m => m[1]).sort(), ['../pools.mjs', '../rng.mjs', '../text.mjs']);
  assert.ok(!/fetch\(|require\(|node:(net|http|https|dgram|child_process|fs)/.test(src));
});

test('archived results are kept on disk and left out of everything', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-'));
  const fake = await startFake({ kind: 'lmstudio', reply: idealReplies(plan(20261219, { quick: true, trialIds: ['t1'] })) });
  try {
    const env = { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: fake.url };
    await cli(['run', '--model', 'fake', '--no-open', '--trials', 't1'], env);
    const [name] = fs.readdirSync(path.join(home, 'results')).filter(n => n.endsWith('.json'));
    fs.mkdirSync(path.join(home, 'results', 'archive'));
    fs.renameSync(path.join(home, 'results', name), path.join(home, 'results', 'archive', name));
    assert.match((await cli(['list'], env)).stdout, /No runs yet/);
    assert.match((await cli(['compare'], env)).stdout, /No finished runs to compare yet/);
    const rep = await cli(['report', '--no-open'], env);
    assert.equal(rep.code, 1);
    assert.match(rep.stderr, /No runs yet/);
    assert.ok(fs.existsSync(path.join(home, 'results', 'archive', name)), 'nothing was deleted');
  } finally { await fake.close(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('resume: an interrupted run carries on where it stopped, asks nothing twice, and keeps its file', async () => {
  const work = plan(20261219, { quick: true, trialIds: ['t1', 't2', 't3'] });
  const ideal = idealReplies(work);
  let served = 0;
  // The model answers four items and then its server is gone. Counting requests, not time, decides when.
  const first = await startFake({ reply: (b) => (++served > 4 ? { mode: 'die' } : ideal(b)) });
  const base = { model: { id: 'fake-9b' }, seed: 20261219, quick: true, trialIds: ['t1', 't2', 't3'], limits: { stallMs: 5000 }, warm: false };
  const r1 = await runGauntlet({ ...base, engine: engineOf(first) });
  await first.close();
  assert.equal(r1.status, 'partial');
  assert.ok(r1.stopped);
  const had = ['t1', 't2', 't3'].flatMap(t => r1.trials[t].items).filter(i => !i.error);
  assert.equal(had.length, 4, 'four answers were in before it stopped');
  const second = await startFake({ reply: ideal });
  try {
    const r2 = await runGauntlet({ ...base, engine: engineOf(second), previous: r1 });
    assert.deepEqual([r2.status, r2.stopped, r2.resumed, r2.started], ['complete', null, 1, r1.started], 'same start time, so the same file');
    assert.deepEqual(['t1', 't2', 't3'].map(t => r2.trials[t].auto.percent), [100, 100, 100]);
    assert.equal(second.requests.length, 9 - had.length, 'only what was missing is asked');
    assert.deepEqual(r2.trials.t1.items[0], r1.trials.t1.items[0], 'an answer already measured is kept exactly as it was');
    assert.deepEqual(r2.asked_trials, ['t1', 't2', 't3']);
    assert.equal(r2.tokens.answers, 9, 'the figures cover the whole run, kept answers included');
  } finally { await second.close(); }
});

test('command line: --resume finds the interrupted run, and refuses to change what the run was', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-'));
  const ideal = idealReplies(plan(20261219, { quick: true }));
  let served = 0;
  // Six requests are answered (the warm-up and five items), then the server is gone.
  const first = await startFake({ kind: 'lmstudio', reply: (b) => (++served > 6 ? { mode: 'die' } : ideal(b)) });
  const second = await startFake({ kind: 'lmstudio', reply: ideal });
  try {
    let r = await cli(['run', '--model', 'fake', '--no-open', '--no-code'], { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: first.url });
    await first.close();
    assert.equal(r.code, 1);
    assert.match(r.stdout, /The run stopped early/);
    const env = { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: second.url };
    r = await cli(['run', '--resume', '--full', '--no-open'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /cannot be combined with/);
    r = await cli(['run', '--resume', '--no-open', '--no-code'], env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Carrying on with the run of \d{4}-\d\d-\d\d \d\d:\d\d\. Answers it already has are kept\./);
    assert.match(r.stdout, /Scored by code \(T1-T5\): partial, 4 of 5 trials, mean 100/);
    assert.equal(fs.readdirSync(path.join(home, 'results')).filter(n => n.endsWith('.json')).length, 1, 'one run, one file');
    r = await cli(['run', '--resume', '--no-open'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /no interrupted run to carry on with/);
    // The share card: scores and settings, and nothing that came from a question, an answer or the machine.
    r = await cli(['report', '--share', '--no-open'], env);
    assert.equal(r.code, 0, r.stderr);
    const names = fs.readdirSync(path.join(home, 'reports'));
    const text = fs.readFileSync(path.join(home, 'reports', names.find(n => n.endsWith('-share.txt'))), 'utf8');
    const html = fs.readFileSync(path.join(home, 'reports', names.find(n => n.endsWith('-share.html'))), 'utf8');
    assert.match(text, /The Gauntlet\nfake-9b \(Q4_K_M\), LM Studio\n[\s\S]*T1 Follow the brief +100[\s\S]*T4 Write a script +not run[\s\S]*T6 Describe a picture +waiting for your eyes[\s\S]*Scored by code \(T1-T5\): partial, 4 of 5 trials, mean 100\nYour eyes \(T6-T8\): not judged yet\n[\s\S]*Settings: temperature 0/);
    assert.ok(!/Gauntlet score/.test(text));
    const saved = JSON.parse(fs.readFileSync(path.join(home, 'results', fs.readdirSync(path.join(home, 'results')).find(n => n.endsWith('.json'))), 'utf8'));
    const said = Object.values(saved.trials).flatMap(t => t.items).flatMap(i => [i.prompt, i.cleaned]).filter(s => s && s.length > 12);
    // An answer that is a web page opens with the same few tags as the card itself, so it is recognised by its title on.
    const mark = (s) => (/^<!doctype html/i.test(s) && s.includes('<title>') ? s.slice(s.indexOf('<title>'), s.indexOf('<title>') + 40) : s.slice(0, 40));
    for (const s of said) assert.ok(!text.includes(mark(s)) && !html.includes(mark(s)), 'no question or answer on the card');
    assert.ok(!/tokens a second|Graphics card|[A-Za-z]:\\|\/Users\/|\/home\//.test(text), 'no speed, no readings, no paths');
    assert.ok(!html.includes('<script') && !/(src|href)\s*=/.test(html));
    assert.ok(!/[\u2014\u2013]/.test(text));
  } finally { await second.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});

test('a model that sends nothing is given up on after three minutes by default, and --timeout controls it', async () => {
  const { LIMITS } = await import('../../skills/models/gauntlet/scripts/lib/engine.mjs');
  assert.deepEqual([LIMITS.firstMs, LIMITS.stallMs], [180000, 180000], 'the same three minutes before the first output as part way through');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-'));
  const fake = await startFake({ kind: 'lmstudio', reply: () => ({ mode: 'hang' }) });
  try {
    // A server that accepts every request and never answers. With --timeout 5 the run must end by itself:
    // the warm-up and two items, five seconds each, and then it stops. Under the old ten-minute wait it would not.
    const r = await cli(['run', '--model', 'fake', '--no-open', '--no-code', '--trials', 't1', '--timeout', '5'], { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: fake.url });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /hung[\s\S]*The run stopped early: The model stopped producing output on two items in a row\./);
    const saved = JSON.parse(fs.readFileSync(path.join(home, 'results', fs.readdirSync(path.join(home, 'results')).find(n => n.endsWith('.json'))), 'utf8'));
    assert.deepEqual([saved.limits.no_output_seconds, saved.limits.first_output_seconds], [5, 5]);
    assert.deepEqual(saved.trials.t1.items.map(i => [i.outcome, i.score, i.hit_limit]), [['hung', null, 'no output'], ['hung', null, 'no output']], 'hung items are not scored, and not wrong');
    assert.deepEqual(saved.not_scored.hung, 2);
  } finally { await fake.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
});
