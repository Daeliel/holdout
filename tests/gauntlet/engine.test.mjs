import test from 'node:test';
import assert from 'node:assert/strict';
import { startFake } from './helpers/fake-server.mjs';
import { chat, probe, detect, isLocal, normaliseBase } from '../../skills/models/gauntlet/scripts/lib/engine.mjs';

test('Ollama: its own API carries the context length, and thinking, cut-offs and token counts are read from it', async () => {
  const fake = await startFake({ kind: 'ollama', reply: () => ({ content: 'First line.\nSecond line.', reasoning: 'let me think', finish: 'length' }) });
  try {
    const r = await chat({ base: fake.url, model: 'fake-9b', messages: [{ role: 'user', content: 'hello' }], maxTokens: 64, numCtx: 16384, limits: { stallMs: 2000, firstMs: 2000 } });
    assert.deepEqual([r.error, r.content, r.reasoning, r.finish, r.streamed], [null, 'First line.\nSecond line.', 'let me think', 'length', true]);
    assert.deepEqual([r.usage.approx, r.usage.prompt, r.usage.completion > 0], [false, 11, true]);
    assert.deepEqual([fake.requests[0].url, fake.requests[0].options.num_ctx, fake.requests[0].options.num_predict], ['/api/chat', 16384, 64]);
    const plain = await chat({ base: fake.url, model: 'fake-9b', messages: [{ role: 'user', content: 'hello' }], maxTokens: 64, limits: { stallMs: 2000, firstMs: 2000 } });
    assert.equal(fake.requests[1].url, '/v1/chat/completions', 'without a context length to set, the usual API is used');
    assert.equal(plain.error, null);
  } finally { await fake.close(); }
});

const ask = (base, extra = {}) => chat({ base, model: 'fake-9b', messages: [{ role: 'user', content: 'hello there' }], maxTokens: 64, limits: { stallMs: 2000, firstMs: 2000 }, ...extra });

test('addresses: local ones are recognised, /v1 and slashes are trimmed', () => {
  assert.equal(normaliseBase('localhost:8080/v1/'), 'http://localhost:8080');
  assert.ok(isLocal('http://127.0.0.1:1234'));
  assert.ok(isLocal('http://localhost:1'));
  assert.ok(isLocal('http://[::1]:1'));
  assert.ok(!isLocal('http://203.0.113.20:1234'));
  assert.ok(!isLocal('https://models.example.com'));
  assert.throws(() => normaliseBase('http://'));
});

test('probe names the engine, lists models and hides embedding models', async () => {
  const oll = await startFake({ kind: 'ollama', models: ['small:9b'], version: '9.9.9' });
  const lms = await startFake({ kind: 'lmstudio', models: ['vendor/small-9b', 'text-embedding-thing'] });
  const other = await startFake({ kind: 'plain' });
  try {
    const a = await probe(oll.url);
    assert.deepEqual([a.name, a.version, a.models], ['Ollama', '9.9.9', [{ id: 'small:9b', quantisation: 'Q4_K_M', context_length: null }]]);
    const b = await probe(lms.url);
    assert.equal(b.name, 'LM Studio');
    assert.deepEqual(b.models.map(m => m.id), ['vendor/small-9b']);
    assert.equal((await probe(other.url)).name, 'custom');
    process.env.GAUNTLET_ENGINE_URLS = `${oll.url},${lms.url},http://127.0.0.1:9`;
    assert.deepEqual((await detect()).map(e => e.name), ['Ollama', 'LM Studio']);
  } finally { delete process.env.GAUNTLET_ENGINE_URLS; await oll.close(); await lms.close(); await other.close(); }
});

test('nothing listening is "no server", not a crash', async () => {
  assert.equal(await probe('http://127.0.0.1:9', 500), null);
  const r = await ask('http://127.0.0.1:9');
  assert.deepEqual([r.ok, r.error], [false, 'unreachable']);
});

test('a streamed answer is put back together, with timing, usage and fixed settings', async () => {
  const fake = await startFake({ reply: () => ({ content: 'The quick brown fox.\nSecond line.', reasoning: 'thinking first' }) });
  try {
    const r = await ask(fake.url);
    assert.equal(r.ok, true);
    assert.equal(r.content, 'The quick brown fox.\nSecond line.');
    assert.equal(r.reasoning, 'thinking first');
    assert.deepEqual([r.streamed, r.finish, r.usage.approx], [true, 'stop', false]);
    assert.ok(r.timing.first !== null && r.timing.firstAnswer >= r.timing.first && r.timing.total >= r.timing.firstAnswer);
    const sent = fake.requests[0];
    assert.deepEqual([sent.temperature, sent.top_p, sent.seed, sent.max_tokens, sent.stream], [0, 1, 42, 64, true]);
  } finally { await fake.close(); }
});

test('no usage numbers: tokens are estimated and marked as estimates', async () => {
  const fake = await startFake({ reply: () => ({ content: 'x'.repeat(40), usage: false }) });
  try { const r = await ask(fake.url); assert.deepEqual([r.usage.completion, r.usage.approx], [10, true]); } finally { await fake.close(); }
});

test('a server without streaming gets a second, plain request', async () => {
  const fake = await startFake({ reply: () => ({ content: 'plain answer', mode: 'refuse-stream', reasoning: 'r' }) });
  try {
    const r = await ask(fake.url);
    assert.deepEqual([r.ok, r.content, r.reasoning, r.streamed], [true, 'plain answer', 'r', false]);
    assert.equal(fake.requests.length, 2);
    assert.equal(fake.requests[1].stream, undefined);
  } finally { await fake.close(); }
});

test('bad servers: garbage, errors, dropped and hung connections all come back as named problems', async () => {
  const modes = { malformed: 'malformed', http500: 'http', drop: 'broken', hang: 'stalled' };
  for (const [mode, error] of Object.entries(modes)) {
    const fake = await startFake({ reply: () => ({ content: 'partial text here', mode }) });
    try {
      const r = await ask(fake.url, { limits: { stallMs: 400, firstMs: 400 } });
      assert.deepEqual([r.ok, r.error], [false, error], mode);
    } finally { await fake.close(); }
  }
});

test('tool calls sent in pieces are joined', async () => {
  const fake = await startFake({ reply: () => ({ mode: 'json', content: '', toolCalls: [{ id: 'c1', type: 'function', function: { name: 'get_time', arguments: '{"city":"Dunholm"}' } }] }) });
  try { const r = await ask(fake.url); assert.deepEqual(r.toolCalls, [{ id: 'c1', name: 'get_time', arguments: '{"city":"Dunholm"}' }]); } finally { await fake.close(); }
});

test('a slow answer that keeps coming is never stopped: total time far beyond the silence limit still succeeds', async () => {
  // 40 pieces, 60 ms apart: at least 2.4 s in all, against a silence limit of 1.2 s. The limit is twenty times the
  // gap between pieces, so a machine that stalls now and then does not turn this into a false hang.
  const text = 'word '.repeat(56).trim();
  const fake = await startFake({ reply: () => ({ content: text, pieceDelayMs: 60 }) });
  try {
    const r = await ask(fake.url, { limits: { stallMs: 1200, firstMs: 30000 } });
    assert.deepEqual([r.ok, r.error, r.content], [true, null, text]);
    assert.ok(r.timing.total > 1.2, 'it took longer in all than the silence limit');
  } finally { await fake.close(); }
});

test('silence part way through an answer is a hang, and so is output that drips past the ceiling', async () => {
  const quiet = await startFake({ reply: () => ({ content: 'x'.repeat(70), pieceDelayMs: 500 }) });
  const drip = await startFake({ reply: () => ({ content: 'x'.repeat(700), pieceDelayMs: 40 }) });
  try {
    let r = await ask(quiet.url, { limits: { stallMs: 200, firstMs: 60000 } });
    assert.deepEqual([r.error, r.limit], ['stalled', 'no-output']);
    r = await ask(drip.url, { limits: { stallMs: 60000, firstMs: 60000, ceilingMs: 400 } });
    assert.deepEqual([r.error, r.limit], ['stalled', 'ceiling']);
  } finally { await quiet.close(); await drip.close(); }
});

test('a server without streaming is held only to the ceiling, since it shows no output until it is done', async () => {
  const fake = await startFake({ reply: () => ({ content: 'late but right', mode: 'refuse-stream', delayMs: 500 }) });
  try {
    const r = await ask(fake.url, { limits: { stallMs: 100, firstMs: 300, ceilingMs: 120000 } });
    assert.deepEqual([r.ok, r.content], [true, 'late but right']);
  } finally { await fake.close(); }
});

test('a connection cut before any answer is tried once more, and a server that is really gone still counts as gone', async () => {
  let n = 0;
  const fake = await startFake({ reply: () => (++n === 1 ? { mode: 'reset' } : { content: 'here now' }) });
  try {
    const r = await ask(fake.url);
    assert.deepEqual([r.ok, r.error, r.content, fake.requests.length], [true, null, 'here now', 2], 'the item is not lost to a stale connection');
  } finally { await fake.close(); }
  const always = await startFake({ reply: () => ({ mode: 'reset' }) });
  try {
    const r = await ask(always.url);
    assert.deepEqual([r.ok, r.error, always.requests.length], [false, 'unreachable', 2], 'one more try, not an endless loop');
  } finally { await always.close(); }
  assert.equal((await ask('http://127.0.0.1:9')).error, 'unreachable');
});
