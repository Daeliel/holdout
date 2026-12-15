// Whole runs against the fake server: scores, the result file, the report, the command line, and privacy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startFake, idealReplies } from './helpers/fake-server.mjs';
import { runGauntlet, plan, secondsLeft } from '../../skills/models/gauntlet/scripts/lib/runner.mjs';
import { overall, autoPart, eyesPart, trialScore, TRIALS } from '../../skills/models/gauntlet/scripts/lib/scoring.mjs';
import { buildReport, trialLabel, limitsLine, settingsLine, scoreLine, gpuLine } from '../../skills/models/gauntlet/scripts/lib/report.mjs';
import { safeModelName } from '../../skills/models/gauntlet/scripts/lib/store.mjs';
import { parseGpu, readGpu } from '../../skills/models/gauntlet/scripts/lib/gpu.mjs';

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills', 'models', 'gauntlet', 'scripts', 'gauntlet.mjs');
const engineOf = (fake, name = 'custom') => ({ name, version: null, base: fake.url });
function cli(args, env = {}) {
  return new Promise(resolve => execFile(process.execPath, [CLI, ...args], { env: { ...process.env, ...env }, timeout: 60000 }, (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, stdout, stderr })));
}
const tempHome = () => fs.mkdtempSync(path.join(os.tmpdir(), 'gauntlet-test-'));

// Nothing that identifies the machine or its owner may appear in anything the Gauntlet writes.
const BASICS = ['t1', 't2', 't3'];
// The headline figures of a run in which nothing was measured.
const NONE = { by_code: null, by_code_partial: null, your_eyes: null, your_eyes_partial: null, waiting: 0, gauntlet: null };

function assertPrivate(text, label) {
  const user = os.userInfo().username;
  const banned = [os.homedir(), os.hostname(), '127.0.0.1', 'localhost', os.tmpdir()];
  if (user.length >= 3) banned.push(user);
  for (const b of banned) assert.ok(!text.toLowerCase().includes(b.toLowerCase()), `${label} contains "${b}"`);
  assert.ok(!/[A-Za-z]:\\\\?[A-Za-z]/.test(text.replace(/"prompt": ".*"/g, '')), `${label} contains something that looks like a drive path`);
}

test('scores: what code scored and what a person judged are kept apart, and an unjudged trial counts for nothing', () => {
  assert.deepEqual(overall({}), NONE);
  const three = { t1: { auto: autoPart('t1', [1, 1]) }, t2: { auto: autoPart('t2', [1, 0]) }, t3: { auto: null } };
  assert.deepEqual(overall(three), { ...NONE, by_code_partial: { mean: 75, trials: 2, of: 5 } });
  assert.deepEqual(autoPart('t7', [1]), { points: 40, max: 40, percent: 100, scored: 1, items: 1 });
  assert.deepEqual(autoPart('t1', [1, null, 0, null]), { points: 50, max: 100, percent: 50, scored: 2, items: 4 }, 'items that were not scored stay out of the mean');
  assert.equal(autoPart('t1', [null, null]), null, 'nothing scored means no number, not zero');
  // Every static check passed on T6 to T8, and nobody has looked yet: no score for them, and no Gauntlet score.
  const all = Object.fromEntries(TRIALS.map(t => [t.id, { auto: autoPart(t.id, [1]), eyes: null }]));
  assert.deepEqual(overall(all), { ...NONE, by_code: 100, waiting: 3 });
  for (const id of ['t6', 't7', 't8']) assert.equal(trialScore(TRIALS.find(t => t.id === id), all[id]), null);
  // Judged: half the ticks everywhere. T6 is 50 + 25, T7 and T8 are 40 + 30.
  const half = (id) => eyesPart(id, [{ score: 1, eyes: { checklist: ['a', 'b'], ticks: [true, false] } }]);
  all.t6.eyes = half('t6');
  assert.deepEqual(overall(all), { ...NONE, by_code: 100, your_eyes_partial: { mean: 75, trials: 1, of: 3 }, waiting: 2 }, 'one of three judged: still no eyes score and no Gauntlet score');
  all.t7.eyes = half('t7'); all.t8.eyes = half('t8');
  const eyes = Math.round((75 + 70 + 70) / 3 * 10) / 10;
  assert.deepEqual(overall(all), { ...NONE, by_code: 100, your_eyes: eyes, gauntlet: Math.round((500 + 75 + 70 + 70) / 8 * 10) / 10 }, 'all eight have a score: now there is a Gauntlet score');
  // A missing code trial also keeps the Gauntlet score away.
  all.t4 = { auto: null };
  assert.deepEqual(overall(all), { ...NONE, by_code_partial: { mean: 100, trials: 4, of: 5 }, your_eyes: eyes });
});

test('a perfect model scores 100 on T1 to T3, and the result carries what the schema promises', async () => {
  const fake = await startFake({ reply: idealReplies(plan(77, { trialIds: BASICS })) });
  try {
    const saves = [];
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b', quantisation: null }, seed: 77, trialIds: BASICS, limits: { stallMs: 5000 }, onSave: (x) => saves.push(x.trials.t1.items.length) });
    assert.deepEqual(['t1', 't2', 't3'].map(t => r.trials[t].auto.percent), [100, 100, 100]);
    assert.deepEqual(['t4', 't8'].map(t => [r.trials[t].status, r.trials[t].auto]), [['not run', null], ['not run', null]]);
    assert.deepEqual(r.scores, { ...NONE, by_code_partial: { mean: 100, trials: 3, of: 5 } });
    assert.deepEqual([r.schema, r.status, r.seed, r.default_seed, r.quick, r.trial_set], [1, 'complete', 77, false, false, 1]);
    assert.ok(saves.length >= 29, 'saved after every item');
    const item = r.trials.t2.items[0];
    for (const k of ['id', 'trial', 'kind', 'prompt', 'raw', 'cleaned', 'score', 'why', 'seconds', 'tokens']) assert.ok(k in item, k);
    assert.ok(r.speed.tokens_per_second === null || r.speed.tokens_per_second > 0);
    assert.equal(r.sampling.temperature, 0);
    assertPrivate(JSON.stringify(r), 'result');
  } finally { await fake.close(); }
});

test('thinking in the answer is stripped before scoring and counted', async () => {
  const work = plan(3, { trialIds: ['t1'] });
  const ideal = idealReplies(work);
  const fake = await startFake({ reply: (b) => ({ content: `<think>let me think about this</think>\n${ideal(b).content}` }) });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 3, trialIds: ['t1'], limits: { stallMs: 5000 } });
    assert.equal(r.trials.t1.auto.percent, 100);
    assert.ok(r.trials.t1.items[0].raw.includes('<think>'));
    assert.ok(!r.trials.t1.items[0].cleaned.includes('think'));
    assert.ok(r.trials.t1.items[0].tokens.thinking > 0);
  } finally { await fake.close(); }
});

test('a hung item and a cut-off answer are not scored: the run moves on and counts only what the model finished', async () => {
  let n = 0;
  const work = plan(5, { quick: true, trialIds: ['t1'] });
  const ideal = idealReplies(work);
  const fake = await startFake({ reply: (b) => { n++; if (n === 2) return { mode: 'hang' }; if (n === 3) return { content: '', finish: 'length' }; return ideal(b); } });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 5, quick: true, trialIds: ['t1'], limits: { stallMs: 3000, firstMs: 3000 }, warm: false });
    const items = r.trials.t1.items;
    assert.deepEqual(items.map(i => i.score), [1, null, null]);
    assert.deepEqual(items.map(i => i.outcome), ['pass', 'hung', 'ran out of room']);
    assert.deepEqual(r.not_scored, { ran_out_of_room: 1, hung: 1, server_error: 0, box_fault: 0 });
    assert.equal(items[1].error, 'stalled');
    assert.match(items[1].why, /no output for a long time[\s\S]*never stopped/);
    assert.deepEqual(items.map(i => i.hit_limit), [null, 'no output', 'tokens']);
    assert.deepEqual(r.limits_hit, [{ id: items[1].id, limit: 'no output' }, { id: items[2].id, limit: 'tokens' }]);
    assert.deepEqual(r.limits, { no_output_seconds: 3, first_output_seconds: 3, ceiling_seconds: 1800, token_allowance: 12288 });
    assert.match(items[2].why, /Ran out of room[\s\S]*Not counted as right or wrong/);
    assert.deepEqual(r.trials.t1.auto, { points: 100, max: 100, percent: 100, scored: 1, items: 3 });
    assert.equal(trialLabel(r.trials.t1), '100 (1 of 3 items)');
    assert.match(limitsLine(r), /Not scored: 1 item ran out of room[\s\S]*1 item stopped as hung[\s\S]*left out of the right and wrong count/);
    assert.match(buildReport(r), /ran out of room/);
    assert.equal(r.status, 'complete');
  } finally { await fake.close(); }
});

test('an answer cut off part way is not scored either, even when it had started', async () => {
  const fake = await startFake({ reply: () => ({ content: 'ANSWER: 12', finish: 'length' }) });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 5, quick: true, trialIds: ['t2'], limits: { stallMs: 5000 } });
    assert.ok(r.trials.t2.items.every(i => i.score === null && i.outcome === 'ran out of room' && i.max_tokens === 12288));
    assert.deepEqual([r.trials.t2.auto, r.trials.t2.status, trialLabel(r.trials.t2)], [null, 'not measured', 'not measured']);
    assert.deepEqual(r.scores, NONE, 'a trial with nothing scored adds no number to any figure');
    assert.equal(r.tokens.median_used, null, 'no finished answer, so no typical token use');
  } finally { await fake.close(); }
});

test('the result records the allowance and the tokens finished answers used', async () => {
  const fake = await startFake({ reply: idealReplies(plan(9, { quick: true, trialIds: BASICS })) });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 9, quick: true, trialIds: BASICS, limits: { stallMs: 5000 } });
    assert.equal(r.tokens.allowance, 12288);
    assert.ok(r.tokens.median_used > 0 && r.tokens.max_used >= r.tokens.median_used && r.tokens.answers === 9);
    assert.match(settingsLine(r), /temperature 0, top_p 1, seed 42, up to 12288 tokens per answer, context length/);
    assert.match(buildReport(r), /up to 12288 tokens per answer/);
  } finally { await fake.close(); }
});

test('a model loaded with too little room for the allowance is refused before the run, not cut off during it', async () => {
  let asked = 0;
  const chat = async () => { asked++; throw new Error('should not be called'); };
  await assert.rejects(
    runGauntlet({ engine: { name: 'LM Studio', version: null, base: 'http://127.0.0.1:9' }, model: { id: 'fake-9b' }, seed: 1, quick: true, chat, contextOf: async () => 4096 }),
    (e) => e.code === 'CONTEXT_TOO_SMALL' && e.context === 4096 && e.need > 12288);
  assert.equal(asked, 0);
});

test('a server that vanishes stops the run early and keeps what was measured, with no score for the broken trial', async () => {
  const r = await runGauntlet({ engine: { name: 'custom', version: null, base: 'http://127.0.0.1:9' }, model: { id: 'gone' }, seed: 1, quick: true, limits: { stallMs: 2000 } });
  assert.deepEqual([r.status, r.trials.t1.status, r.trials.t1.auto, r.trials.t1.items.length], ['partial', 'interrupted', null, 3]);
  assert.ok(r.stopped);
  assert.deepEqual(r.scores, NONE);
});

test('model names that are file paths keep only their last part', () => {
  assert.equal(safeModelName('C:\\Users\\someone\\models\\small-9b-Q4_K_M.gguf'), 'small-9b-Q4_K_M.gguf');
  assert.equal(safeModelName('/home/someone/models/small-9b.gguf'), 'small-9b.gguf');
  assert.equal(safeModelName('vendor/small-9b'), 'vendor/small-9b');
  assert.equal(safeModelName('small:9b'), 'small:9b');
});

test('the report is one offline file and shows hostile model text as text', async () => {
  const nasty = '<script>alert(1)</script><img src=x onerror=alert(2)> http://evil.example/x';
  const fake = await startFake({ reply: () => ({ content: nasty }) });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: '<b>model</b>' }, seed: 2, quick: true, trialIds: ['t1'], limits: { stallMs: 5000 } });
    const html = buildReport(r);
    assert.ok(!html.includes('<script'), 'no script tag at all');
    assert.ok(!/<img|<b>model/.test(html));
    assert.ok(html.includes('&lt;script&gt;alert(1)'));
    // No address may be fetched: the only place a URL appears is inside escaped model text.
    assert.ok(!/(src|href)\s*=/.test(html.replace(/&[a-z#0-9]+;/g, '').replace(/<pre>[\s\S]*?<\/pre>/g, '')));
    assert.ok(!/@import|url\(/.test(html.replace(/<pre>[\s\S]*?<\/pre>/g, '')));
    assert.ok(!/[\u2014\u2013]/.test(html.replace(/<pre>[\s\S]*?<\/pre>/g, '')), 'no em dashes in our own text');
    assert.ok(html.includes('not run'));
    // The lines under the score carry labels, and the footer is plain text: nothing in a report is a link.
    for (const label of ['Mode', 'Speed', 'Note']) assert.ok(html.includes(`<dt>${label}</dt>`), label);
    assert.match(html, /<footer>The Holdout &middot; github\.com\/Daeliel\/holdout &middot; kit \d+\.\d+\.\d+<\/footer>/);
    assert.ok(!/<a[\s>]/.test(html));
    assert.ok(html.includes('Scored by code (T1-T5): partial, 1 of 5 trials, mean 0'));
    assert.ok(html.includes('Your eyes (T6-T8): not run'));
    assert.ok(!html.includes('Gauntlet score'));
    assert.match(html, /Basics: every model worth keeping should pass these/);
    assert.match(html, /quick run \(one easy, one medium and one hard item per trial; one app and one game\)[\s\S]*Compare it only with other quick runs/);
    assertPrivate(html, 'report');
  } finally { await fake.close(); }
});

test('command line: a quick run writes a private result and a report, and list shows it', async () => {
  const home = tempHome();
  const fake = await startFake({ kind: 'ollama', models: ['small:9b'], reply: idealReplies(plan(20261219, { quick: true })) });
  try {
    const env = { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: fake.url };
    const r = await cli(['run', '--model', 'small', '--no-open', '--trials', 't1,t2,t3'], env);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /T1 Follow the brief \(trial 1 of 3\)/);
    assert.match(r.stdout, /Quick run: one easy, one medium and one hard item per trial/, 'quick is what you get without asking');
    assert.match(r.stdout, /9 items in 3 trials\./);
    assert.match(r.stdout, /T2 done: 100/);
    assert.match(r.stdout, /Basics: every model worth keeping should pass these/);
    assert.match(r.stdout, /Scored by code \(T1-T5\): partial, 3 of 5 trials, mean 100\n +Your eyes \(T6-T8\): not run\n[\s\S]*Compare it only with other quick runs/);
    assert.match(r.stdout, /9 items in 3 trials\. An estimate of the time left appears after the first item\./);
    assert.ok(!/Estimated run time|Gauntlet score/.test(r.stdout));
    assert.match(r.stdout, /Ollama: every request asks for a context length of 16384 tokens/);
    const sent = fake.requests.filter(q => q.url === '/api/chat');
    assert.equal(sent.length, 10, 'the warm-up and nine items, all through the API that takes a context length');
    assert.ok(sent.every(q => q.options.num_ctx === 16384 && q.options.temperature === 0 && q.options.seed === 42));
    assert.equal(sent[1].options.num_predict, 12288);
    assert.ok(!/Graphics card/.test(r.stdout), 'the card is not read unless the person says yes');
    assert.ok(!/[\u2014\u2013]/.test(r.stdout));
    const files = fs.readdirSync(path.join(home, 'results'));
    assert.equal(files.length, 1);
    assert.match(files[0], /^\d{8}-\d{9}-small-9b-seed20261219\.json$/);
    const text = fs.readFileSync(path.join(home, 'results', files[0]), 'utf8');
    assertPrivate(text, 'result file');
    const saved = JSON.parse(text);
    assert.deepEqual([saved.engine.name, saved.model.name, saved.model.quantisation, saved.default_seed], ['Ollama', 'small:9b', 'Q4_K_M', true]);
    assert.deepEqual([saved.model.context_length, saved.model.context_requested, saved.mode, saved.gpu], [16384, 16384, 'quick', null]);
    assert.match(r.stdout, /Settings: temperature 0, top_p 1, seed 42, up to 12288 tokens per answer, context length 16384/);
    assertPrivate(fs.readFileSync(path.join(home, 'reports', files[0].replace('.json', '.html')), 'utf8'), 'report file');
    const l = await cli(['list'], env);
    assert.match(l.stdout, /small:9b {2}\(Ollama\) {2}quick {2}seed 20261219/);
    const again = await cli(['run', '--model', 'small', '--quick', '--no-gpu-stats', '--no-open', '--trials', 't2'], env);
    assert.equal(again.code, 0, again.stderr);
    const two = fs.readdirSync(path.join(home, 'results')).map(f => JSON.parse(fs.readFileSync(path.join(home, 'results', f), 'utf8')));
    assert.equal(two.length, 2);
    const t2s = two.map(x => JSON.stringify(x.trials.t2.items.map(i => i.prompt)));
    assert.equal(t2s[0], t2s[1], 'the same seed gives the same items in a second run');
  } finally { await fake.close(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('command line: problems are explained in plain words with a next step', async () => {
  const home = tempHome();
  const fake = await startFake({ models: ['alpha-9b', 'alpha-4b'] });
  const empty = await startFake({ models: [] });
  try {
    const env = { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: 'http://127.0.0.1:9' };
    let r = await cli(['run', '--model', 'x'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /No model server answered[\s\S]*LM Studio[\s\S]*Ollama/);
    r = await cli(['run', '--url', 'http://203.0.113.50:1234', '--model', 'x'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /another machine[\s\S]*--allow-remote/);
    r = await cli(['run', '--url', fake.url, '--model', 'alpha'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /more than one model[\s\S]*alpha-9b[\s\S]*alpha-4b/);
    r = await cli(['run', '--url', fake.url, '--model', 'zeta'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /No model matches "zeta"/);
    r = await cli(['run', '--url', fake.url], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /--model <name>/);
    r = await cli(['run', '--url', empty.url, '--model', 'x'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /no model is available[\s\S]*does not download/);
    r = await cli(['run', '--url', fake.url, '--model', 'alpha-9b', '--trials', 't9'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /Unknown trial: t9/);
    r = await cli(['run', '--url', fake.url, '--model', 'alpha-9b', '--run-code', '--no-code'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /--run-code or --no-code, not both/);
    r = await cli(['run', '--quick', '--full', '--model', 'x'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /--quick or --full, not both/);
    r = await cli(['run', '--seed', '5', '--fresh'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /not both/);
    r = await cli(['run', '--frobnicate'], env);
    assert.equal(r.code, 1); assert.match(r.stderr, /Unknown option/);
    r = await cli(['list'], env);
    assert.equal(r.code, 0); assert.match(r.stdout, /No runs yet/);
    r = await cli(['help'], env);
    assert.equal(r.code, 0); assert.ok(!/[\u2014\u2013]/.test(r.stdout));
    assert.equal(fs.existsSync(path.join(home, 'results')), false, 'failed starts write nothing');
  } finally { await fake.close(); await empty.close(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('command line: --full runs every item and says so', async () => {
  const home = tempHome();
  const fake = await startFake({ kind: 'lmstudio', reply: idealReplies(plan(20261219)) });
  try {
    const r = await cli(['run', '--model', 'fake', '--full', '--no-open', '--trials', 't1,t2,t3'], { GAUNTLET_HOME: home, GAUNTLET_ENGINE_URLS: fake.url });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Full run: every item/);
    assert.match(r.stdout, /29 items in 3 trials/);
    assert.match(r.stdout, /Scored by code \(T1-T5\): partial, 3 of 5 trials[\s\S]*Compare it only with other full runs/);
    assert.ok(!/Ollama:/.test(r.stdout));
    assert.ok(fake.requests.every(q => q.url === '/v1/chat/completions'), 'LM Studio is asked through the usual API');
    const saved = JSON.parse(fs.readFileSync(path.join(home, 'results', fs.readdirSync(path.join(home, 'results'))[0]), 'utf8'));
    assert.deepEqual([saved.mode, saved.quick, saved.model.context_length, saved.model.context_requested], ['full', false, 16384, null]);
  } finally { await fake.close(); fs.rmSync(home, { recursive: true, force: true }); }
});

test('Ollama is given the context length it needs instead of being stopped; LM Studio is still stopped', async () => {
  const fake = await startFake({ kind: 'ollama', reply: idealReplies(plan(3, { quick: true, trialIds: ['t1'] })) });
  try {
    let started = null;
    const engine = { name: 'Ollama', version: '0.0.0-test', base: fake.url };
    // Before the run Ollama may report its small default; that must not stop anything.
    const r = await runGauntlet({ engine, model: { id: 'fake-9b', context_length: 4096 }, seed: 3, quick: true, trialIds: ['t1'], limits: { stallMs: 5000 }, onStart: (s) => { started = s; }, contextOf: async () => 16384 });
    assert.equal(started.numCtx, 16384);
    assert.equal(r.trials.t1.auto.percent, 100);
    assert.deepEqual([r.model.context_length, r.model.context_requested], [16384, 16384]);
    const low = await runGauntlet({ engine, model: { id: 'fake-9b' }, seed: 3, quick: true, trialIds: ['t1'], limits: { stallMs: 5000 }, contextOf: async () => 4096 });
    assert.equal(low.model.context_length, 4096, 'if Ollama did not honour the request, the scorecard shows what it really used');
  } finally { await fake.close(); }
});

test('time left is worked out from the run itself: by level where it can, and with no figures fitted to any model', () => {
  const pending = (levels) => levels.map(level => ({ trial: 'tx', level }));
  assert.equal(secondsLeft([], pending(['easy', 'hard'])), null, 'before the first item has finished: nothing measured, nothing claimed');
  assert.equal(secondsLeft([{ level: 'easy', seconds: 4 }], []), 0);
  const done = [{ level: 'easy', seconds: 4 }, { level: 'medium', seconds: 16 }, { level: 'hard', seconds: 100 }];
  assert.equal(secondsLeft(done, pending(['easy', 'medium', 'hard', 'hard'])), 4 + 16 + 100 + 100, 'each item to come is expected to take what its level took');
  assert.equal(secondsLeft(done.slice(0, 2), pending(['hard'])), 10, 'a level not seen yet: the mean of what was');
  const src = fs.readFileSync(new URL('../../skills/models/gauntlet/scripts/lib/runner.mjs', import.meta.url), 'utf8');
  assert.ok(!/COST|thinking: \d|estimateSeconds|estimate_seconds/.test(src), 'no table of figures fitted to particular models, and no estimate before the run');
});

test('the warm-up is sent first, is not scored, and no estimate is drawn from it', async () => {
  const work = plan(6, { quick: true, trialIds: ['t1'] });
  const ideal = idealReplies(work);
  const fake = await startFake({ reply: (b) => ({ ...ideal(b), reasoning: 'thinking '.repeat(30), pieceDelayMs: 150 }) });
  try {
    let started = null;
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 6, quick: true, trialIds: ['t1'], limits: { stallMs: 5000 }, onStart: (s) => { started = s; } });
    assert.match(fake.requests[0].messages[0].content, /A train leaves at 09:40/);
    assert.equal(fake.requests.length, 4);
    assert.equal(r.trials.t1.items.length, 3, 'the warm-up is not an item');
    assert.ok(!('estimate_seconds' in r) && !('estimateSeconds' in started));
    assert.equal(started.warmed, true);
  } finally { await fake.close(); }
});

test('graphics card readings: only temperature and clock, only when asked for, and absent otherwise', async () => {
  assert.deepEqual(parseGpu('54, 2100, 2100\r\n'), { temperature_c: 54, clock_mhz: 2100, clock_max_mhz: 2100 });
  assert.deepEqual(parseGpu('40, 900, 2000\n81, 520, 2100\n'), { temperature_c: 81, clock_mhz: 520, clock_max_mhz: 2100 }, 'the hottest card');
  assert.equal(parseGpu('[N/A], [N/A]'), null);
  assert.equal(parseGpu(''), null);
  assert.equal(await readGpu({ command: 'no-such-program-gauntlet-test' }), null, 'no tool, no reading, no error');
  const fake = await startFake({ reply: idealReplies(plan(8, { quick: true, trialIds: ['t1'] })) });
  try {
    const readings = [{ temperature_c: 54, clock_mhz: 2100, clock_max_mhz: 2100 }, { temperature_c: 80, clock_mhz: 520, clock_max_mhz: 2100 }];
    const base = { engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 8, quick: true, trialIds: ['t1'], limits: { stallMs: 5000 } };
    const yes = await runGauntlet({ ...base, readGpu: async () => readings.shift() });
    assert.deepEqual(yes.gpu, { start: { temperature_c: 54, clock_mhz: 2100, clock_max_mhz: 2100 }, end: { temperature_c: 80, clock_mhz: 520, clock_max_mhz: 2100 }, during: null }, 'a run too short for a reading in between says so with null');
    // A slow run with a card that heats up and slows down in the middle, which the two end readings would miss.
    const curve = [[50, 2000], [70, 1500], [84, 500], [83, 600], [82, 700], [60, 1900]];
    let at = 0;
    const slowFake = await startFake({ reply: (b) => ({ ...idealReplies(plan(8, { quick: true, trialIds: ['t1'] }))(b), pieceDelayMs: 120 }) });
    const slow = await runGauntlet({ ...base, engine: engineOf(slowFake), gpuEveryMs: 20, readGpu: async () => { const [t, c] = curve[Math.min(at++, curve.length - 1)]; return { temperature_c: t, clock_mhz: c, clock_max_mhz: 2100 }; } });
    await slowFake.close();
    assert.ok(slow.gpu.during.readings >= 3);
    assert.equal(slow.gpu.during.highest_temperature_c, 84);
    assert.ok(slow.gpu.during.median_clock_mhz <= 1900);
    assert.deepEqual(Object.keys(slow.gpu.during).sort(), ['every_seconds', 'highest_temperature_c', 'median_clock_mhz', 'readings']);
    assert.match(gpuLine(slow), /During the run it reached 84 \u00B0C at most, and its clock was typically \d+ MHz/);
    assert.match(gpuLine(yes), /54 \u00B0C at 2100 MHz at the start, 80 \u00B0C at 520 MHz at the end \(its clock can reach 2100 MHz\)/);
    assert.match(buildReport(yes), /Graphics card<\/dt><dd>54 \u00B0C/);
    assert.deepEqual(Object.keys(yes.gpu.start).sort(), ['clock_max_mhz', 'clock_mhz', 'temperature_c'], 'nothing that names or describes the card');
    const no = await runGauntlet(base);
    assert.equal(no.gpu, null);
    assert.equal(gpuLine(no), '');
    assert.ok(!/Graphics card/.test(buildReport(no)));
    const none = await runGauntlet({ ...base, readGpu: async () => null });
    assert.match(gpuLine(none), /could not be read/);
    assert.equal(scoreLine(no), 'Scored by code (T1-T5): partial, 1 of 5 trials, mean 100. Your eyes (T6-T8): not run.');
  } finally { await fake.close(); }
});

test('slowness never costs points: a slow, steady, correct model scores the same as a fast one, and its time shows as speed', async () => {
  const work = plan(11, { quick: true, trialIds: ['t1'] });
  const ideal = idealReplies(work);
  const fake = await startFake({ kind: 'lmstudio', reply: (b) => ({ ...ideal(b), pieceDelayMs: 100 }) });
  try {
    const engine = { name: 'LM Studio', version: null, base: fake.url };
    const r = await runGauntlet({ engine, model: { id: 'fake-9b' }, seed: 11, quick: true, trialIds: ['t1'], limits: { stallMs: 5000, firstMs: 30000 } });
    assert.equal(r.trials.t1.auto.percent, 100);
    assert.deepEqual(r.limits_hit, []);
    assert.ok(r.speed.seconds_per_answer > 0);
    assert.match(buildReport(r), /a typical answer took/);
    assert.equal(r.model.context_length, 16384, 'context length is read from the engine after the run');
  } finally { await fake.close(); }
});

test('two hangs in a row stop the run instead of waiting out every remaining item', async () => {
  const fake = await startFake({ reply: () => ({ mode: 'hang' }) });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 1, quick: true, limits: { stallMs: 150, firstMs: 150 } });
    assert.deepEqual([r.status, r.trials.t1.items.length, r.trials.t1.auto, r.limits_hit.length], ['partial', 2, null, 2]);
    assert.match(r.stopped, /two items in a row/);
  } finally { await fake.close(); }
});

test('thinking share and time per answer are reported beside the scores', async () => {
  const work = plan(4, { quick: true, trialIds: ['t1'] });
  const ideal = idealReplies(work);
  const fake = await startFake({ reply: (b) => ({ ...ideal(b), reasoning: 'thinking '.repeat(40), usage: false, pieceDelayMs: 15 }) });
  try {
    const r = await runGauntlet({ engine: engineOf(fake), model: { id: 'fake-9b' }, seed: 4, quick: true, trialIds: ['t1'], limits: { stallMs: 5000 } });
    assert.ok(r.speed.thinking_share > 0.5 && r.speed.thinking_share <= 1);
    assert.equal(r.speed.approx, true);
    assert.match(buildReport(r), /% of what the model wrote was thinking/);
  } finally { await fake.close(); }
});
