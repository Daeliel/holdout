// Talks to a model server through the OpenAI-compatible chat API. This is the only file that uses the network,
// and by default it only talks to this machine.

const DEFAULT_BASES = ['http://127.0.0.1:1234', 'http://127.0.0.1:11434']; // LM Studio, Ollama
export const SAMPLING = { temperature: 0, top_p: 1, seed: 42 };

export function normaliseBase(url) {
  let u = String(url).trim();
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`;
  u = u.replace(/\/+$/, '').replace(/\/v1$/i, '');
  new URL(u); // throws on nonsense, which the caller turns into a plain message
  return u;
}
export function isLocal(base) {
  const host = new URL(base).hostname.replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '::1' || /^127\./.test(host);
}

async function getJSON(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { signal: ctrl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(timer); }
}

// Asks one address whether a model server lives there, which engine it is, and which models it offers.
export async function probe(base, ms = 2000) {
  const list = await getJSON(`${base}/v1/models`, ms);
  if (!list || !Array.isArray(list.data)) return null;
  let models = list.data.filter(m => m && m.id).map(m => ({ id: String(m.id), quantisation: null, context_length: null }));
  let name = 'custom', version = null;
  const [ollama, lms] = await Promise.all([getJSON(`${base}/api/version`, ms), getJSON(`${base}/api/v0/models`, ms)]);
  if (ollama && typeof ollama.version === 'string') {
    name = 'Ollama'; version = ollama.version;
    const tags = await getJSON(`${base}/api/tags`, ms);
    for (const t of (tags && tags.models) || []) {
      const m = models.find(x => x.id === t.name || x.id === t.model);
      if (m && t.details && t.details.quantization_level) m.quantisation = String(t.details.quantization_level);
    }
  } else if (lms && Array.isArray(lms.data)) {
    name = 'LM Studio';
    for (const d of lms.data) {
      const m = models.find(x => x.id === d.id);
      if (!m) continue;
      if (d.quantization) m.quantisation = String(d.quantization);
      if (Number.isFinite(d.loaded_context_length)) m.context_length = d.loaded_context_length;
      if (d.type === 'embeddings') m.skip = true;
    }
  }
  // Embedding models cannot chat, so they are not offered.
  models = models.filter(m => !m.skip && !/embed/i.test(m.id));
  return { name, version, base, models };
}

export async function detect() {
  // GAUNTLET_ENGINE_URLS exists for the tests, which must never depend on a real server.
  const bases = process.env.GAUNTLET_ENGINE_URLS ? process.env.GAUNTLET_ENGINE_URLS.split(',').map(normaliseBase) : DEFAULT_BASES;
  return (await Promise.all(bases.map(b => probe(b)))).filter(Boolean);
}

const approxTokens = (text) => Math.ceil(String(text || '').length / 4);

async function readStream(res, out, mark, beat) {
  const decoder = new TextDecoder();
  let buffer = '', good = 0;
  const calls = [];
  for await (const chunk of res.body) {
    beat(); // anything arriving counts as a sign of life
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      good++;
      if (j.usage) out.rawUsage = j.usage;
      const choice = j.choices && j.choices[0];
      if (!choice) continue;
      if (choice.finish_reason) out.finish = choice.finish_reason;
      const d = choice.delta || {};
      const thought = d.reasoning_content ?? d.reasoning;
      if (typeof thought === 'string' && thought) { mark('first'); out.reasoning += thought; }
      if (typeof d.content === 'string' && d.content) { mark('first'); mark('firstAnswer'); out.content += d.content; }
      for (const tc of d.tool_calls || []) {
        mark('first');
        const slot = calls[tc.index ?? 0] || (calls[tc.index ?? 0] = { id: null, name: '', arguments: '' });
        if (tc.id) slot.id = tc.id;
        if (tc.function && tc.function.name) slot.name += tc.function.name;
        if (tc.function && typeof tc.function.arguments === 'string') slot.arguments += tc.function.arguments;
      }
    }
  }
  out.toolCalls = calls.filter(Boolean);
  if (!good) out.error = 'malformed';
}

// Ollama's own chat API sends one JSON object per line. It is used because it is the only way to ask Ollama
// for a context length with the request; its OpenAI-compatible endpoint ignores that setting.
async function readOllama(res, out, mark, beat) {
  const decoder = new TextDecoder();
  let buffer = '', good = 0;
  const take = (line) => {
    if (!line.trim()) return;
    let j;
    try { j = JSON.parse(line); } catch { return; }
    good++;
    const m = j.message || {};
    if (typeof m.thinking === 'string' && m.thinking) { mark('first'); out.reasoning += m.thinking; }
    if (typeof m.content === 'string' && m.content) { mark('first'); mark('firstAnswer'); out.content += m.content; }
    for (const tc of m.tool_calls || []) {
      mark('first');
      const f = tc.function || {};
      out.toolCalls.push({ id: null, name: f.name || '', arguments: typeof f.arguments === 'string' ? f.arguments : JSON.stringify(f.arguments ?? {}) });
    }
    if (j.done) {
      out.finish = j.done_reason || 'stop';
      if (Number.isFinite(j.eval_count)) out.rawUsage = { prompt_tokens: j.prompt_eval_count ?? null, completion_tokens: j.eval_count };
    }
  };
  for await (const chunk of res.body) {
    beat();
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) { take(buffer.slice(0, nl)); buffer = buffer.slice(nl + 1); }
  }
  take(buffer);
  if (!good) out.error = 'malformed';
}

function readWhole(j, out) {
  const choice = j && j.choices && j.choices[0];
  if (!choice || !choice.message) { out.error = 'malformed'; return; }
  const m = choice.message;
  out.content = typeof m.content === 'string' ? m.content : '';
  const thought = m.reasoning_content ?? m.reasoning;
  out.reasoning = typeof thought === 'string' ? thought : '';
  out.finish = choice.finish_reason || null;
  out.toolCalls = (m.tool_calls || []).map(tc => ({ id: tc.id || null, name: (tc.function && tc.function.name) || '', arguments: typeof (tc.function && tc.function.arguments) === 'string' ? tc.function.arguments : JSON.stringify((tc.function && tc.function.arguments) ?? {}) }));
  if (j.usage) out.rawUsage = j.usage;
}

// A conversation is kept in one plain form and turned into each API's own shape here:
//   { role: 'system' | 'user', content }
//   { role: 'assistant', content, toolCalls: [{ id, name, arguments }] }   arguments is JSON text
//   { role: 'tool', id, name, content }                                     the result handed back for one call
const args = (text) => { try { return JSON.parse(text); } catch { return {}; } };
export function toOpenAI(messages) {
  return messages.map(m => m.role === 'tool' ? { role: 'tool', tool_call_id: m.id, content: m.content }
    : m.toolCalls && m.toolCalls.length ? { role: 'assistant', content: m.content || '', tool_calls: m.toolCalls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })) }
    : { role: m.role, content: m.content });
}
export function toOllama(messages) {
  return messages.map(m => m.role === 'tool' ? { role: 'tool', tool_name: m.name, content: m.content }
    : m.toolCalls && m.toolCalls.length ? { role: 'assistant', content: m.content || '', tool_calls: m.toolCalls.map(c => ({ function: { name: c.name, arguments: args(c.arguments) } })) }
    : { role: m.role, content: m.content });
}

// Time limits exist only to catch a model or server that has hung. They must never decide a score:
// a slow answer that keeps coming is allowed to finish. What bounds an answer fairly, the same on every
// machine, is the token cap. So the clock watches for silence, not for total time.
//   stallMs    no new output for this long, once output has started
//   firstMs    wait for the first output. The same three minutes: a model that sends nothing at all is given up on
//              as quickly as one that goes quiet half way. A warm-up before the run takes care of loading.
//   ceilingMs  a last backstop for a server that drips output without end
export const LIMITS = { stallMs: 180000, firstMs: 180000, ceilingMs: 1800000 };

// One chat request with a token cap. Never throws: problems come back as out.error,
// one of: stalled, unreachable, malformed, broken, http.
// numCtx: when given, the request goes to Ollama's own API and asks for that context length.
// toolChoice 'required' asks the server to insist on a tool call, where it knows how.
export async function chat({ base, model, messages, maxTokens, limits = LIMITS, tools, toolChoice = null, numCtx = null }) {
  const { stallMs, firstMs, ceilingMs } = { ...LIMITS, ...limits };
  const started = Date.now();
  const out = { ok: false, error: null, limit: null, content: '', reasoning: '', toolCalls: [], finish: null, usage: null, timing: { first: null, firstAnswer: null, total: null }, streamed: false };
  const mark = (k) => { if (out.timing[k] === null) out.timing[k] = (Date.now() - started) / 1000; };
  const ctrl = new AbortController();
  let timer = null;
  const wait = (ms, why) => { clearTimeout(timer); timer = setTimeout(() => { out.limit = why; ctrl.abort(); }, ms); };
  const ceiling = setTimeout(() => { out.limit = 'ceiling'; ctrl.abort(); }, ceilingMs);
  const beat = () => wait(stallMs, 'no-output');
  const send = (path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
  const post = (body) => send('/v1/chat/completions', body);
  const basic = { model, messages: toOpenAI(messages), max_tokens: maxTokens, temperature: SAMPLING.temperature, ...(tools ? { tools } : {}) };
  let answered = false;
  wait(Math.max(firstMs, stallMs), 'no-output');
  // A connection left idle can be closed by the server at the very moment it is reused. The request then fails at
  // once, before anything was answered. Trying once more, on a fresh connection, is always safe at that point,
  // and it keeps a perfectly good item from being lost as a server fault. (Seen on Node 18 after a hung request.)
  const connect = async (go) => {
    try { return await go(); }
    catch (e) { if (ctrl.signal.aborted) throw e; await new Promise(ok => setTimeout(ok, 250)); return go(); }
  };
  try {
    let res = await connect(() => (numCtx !== null
      ? send('/api/chat', { model, messages: toOllama(messages), stream: true, ...(tools ? { tools } : {}), options: { num_ctx: numCtx, num_predict: maxTokens, temperature: SAMPLING.temperature, top_p: SAMPLING.top_p, seed: SAMPLING.seed } })
      : post({ ...basic, top_p: SAMPLING.top_p, seed: SAMPLING.seed, stream: true, stream_options: { include_usage: true }, ...(tools && toolChoice ? { tool_choice: toolChoice } : {}) })));
    answered = true;
    if (numCtx !== null) {
      if (!res.ok) { out.error = 'http'; out.status = res.status; await res.text().catch(() => {}); }
      else { out.streamed = true; beat(); await readOllama(res, out, mark, beat); }
    }
    else if (res.status >= 400 && res.status < 500) {
      // Some servers refuse streaming or the extra settings. Ask once more in the plainest form.
      // Without streaming nothing arrives until the whole answer is written, so only the ceiling applies.
      await res.text().catch(() => {});
      clearTimeout(timer);
      res = await post(basic);
    }
    if (numCtx !== null) { /* handled above */ }
    else if (!res.ok) { out.error = 'http'; out.status = res.status; await res.text().catch(() => {}); }
    else if ((res.headers.get('content-type') || '').includes('event-stream')) { out.streamed = true; beat(); await readStream(res, out, mark, beat); }
    else { let j = null; try { j = await res.json(); } catch { /* handled below */ } readWhole(j, out); }
  } catch {
    out.error = ctrl.signal.aborted ? 'stalled' : (answered ? 'broken' : 'unreachable');
  } finally { clearTimeout(timer); clearTimeout(ceiling); }
  out.timing.total = (Date.now() - started) / 1000;
  const u = out.rawUsage; delete out.rawUsage;
  if (u && Number.isFinite(u.completion_tokens)) {
    out.usage = { prompt: u.prompt_tokens ?? null, completion: u.completion_tokens, reasoning: (u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens) ?? null, approx: false };
  } else {
    // The server did not report token counts. About four characters per token is a rough stand-in, and it is marked as one.
    out.usage = { prompt: approxTokens(messages.map(m => m.content || '').join(' ')), completion: approxTokens(out.content) + approxTokens(out.reasoning), reasoning: approxTokens(out.reasoning), approx: true };
  }
  out.toolCalls = (out.toolCalls || []).filter(c => c && c.name).map((c, i) => ({ id: c.id || `call_${i + 1}`, name: c.name, arguments: c.arguments || '{}' }));
  out.ok = !out.error;
  return out;
}

// The context length the model is loaded with right now, where the engine reports it. Asked again after a run,
// because an engine that loads on demand only knows once the model is in memory.
export async function contextLength(engine, modelId) {
  if (engine.name === 'LM Studio') {
    const j = await getJSON(`${engine.base}/api/v0/models`, 3000);
    const m = ((j && j.data) || []).find(x => x.id === modelId);
    return m && Number.isFinite(m.loaded_context_length) ? m.loaded_context_length : null;
  }
  if (engine.name === 'Ollama') {
    const j = await getJSON(`${engine.base}/api/ps`, 3000);
    const m = ((j && j.models) || []).find(x => x.name === modelId || x.model === modelId);
    return m && Number.isFinite(m.context_length) ? m.context_length : null;
  }
  return null;
}
