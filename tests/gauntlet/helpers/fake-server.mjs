// A pretend model server for the tests, so no test ever needs a real model.
// opts.reply(body) decides each answer: { content, reasoning, mode, usage, finish, delayMs }.
// Modes: stream (default), json, malformed, hang, http500, refuse-stream, refuse-tools, drop, reset, die.
// pieceDelayMs makes a slow but steady model: a pause between every piece of a streamed answer.
import http from 'node:http';

export async function startFake({ reply = () => ({ content: 'ok' }), models = ['fake-9b'], kind = 'plain', version = '0.0.0-test' } = {}) {
  const requests = [];
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method === 'GET') {
      if (req.url === '/v1/models') return json(200, { object: 'list', data: models.map(id => ({ id, object: 'model' })) });
      if (req.url === '/api/version' && kind === 'ollama') return json(200, { version });
      if (req.url === '/api/tags' && kind === 'ollama') return json(200, { models: models.map(id => ({ name: id, model: id, details: { quantization_level: 'Q4_K_M' } })) });
      if (req.url === '/api/v0/models' && kind === 'lmstudio') return json(200, { data: models.map(id => ({ id, type: /embed/.test(id) ? 'embeddings' : 'llm', quantization: 'Q4_K_M', state: 'loaded', loaded_context_length: 16384 })) });
      return json(404, { error: 'not found' });
    }
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', async () => {
      const body = JSON.parse(raw || '{}');
      requests.push({ ...body, url: req.url });
      const r = reply(body) || {};
      const mode = r.mode || 'stream';
      if (mode === 'hang') return; // never answers
      // This one connection is cut before any answer, as when a server closes an idle connection just as it is reused.
      if (mode === 'reset') { req.socket.destroy(); return; }
      // The whole server goes away, as when the model program is closed: this request and every later one fail to connect.
      if (mode === 'die') { for (const s of sockets) s.destroy(); server.close(); return; }
      if (mode === 'http500') return json(500, { error: 'boom' });
      if (mode === 'refuse-stream' && body.stream) return json(400, { error: 'streaming is not supported' });
      if (mode === 'refuse-tools' && body.tools) return json(400, { error: 'this model does not support tools' });
      if (r.delayMs) await new Promise(ok => setTimeout(ok, r.delayMs));
      if (req.url === '/api/chat') {
        // Ollama's own API: one JSON object per line, thinking in its own field, token counts on the last line.
        if (kind !== 'ollama') return json(404, { error: 'not found' });
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
        const line = (o) => res.write(`${JSON.stringify(o)}\n`);
        if (r.reasoning) line({ message: { role: 'assistant', content: '', thinking: r.reasoning }, done: false });
        if (r.toolCalls) line({ message: { role: 'assistant', content: '', tool_calls: r.toolCalls.map(c => ({ function: { name: c.function.name, arguments: JSON.parse(c.function.arguments) } })) }, done: false });
        const whole = r.content ?? '';
        for (let i = 0; i < whole.length; i += 7) line({ message: { role: 'assistant', content: whole.slice(i, i + 7) }, done: false });
        line({ message: { role: 'assistant', content: '' }, done: true, done_reason: r.finish || 'stop', prompt_eval_count: 11, eval_count: Math.max(1, Math.ceil((whole.length + (r.reasoning || '').length) / 4)) });
        return res.end();
      }
      const usage = r.usage === false ? undefined : { prompt_tokens: 11, completion_tokens: Math.max(1, Math.ceil((r.content || '').length / 4)), total_tokens: 0 };
      const message = { role: 'assistant', content: r.content ?? '' };
      if (r.reasoning) message.reasoning_content = r.reasoning;
      if (r.toolCalls) message.tool_calls = r.toolCalls;
      if (mode === 'json' || (mode === 'refuse-stream' && !body.stream)) return json(200, { choices: [{ index: 0, message, finish_reason: r.finish || 'stop' }], usage });
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      if (mode === 'malformed') return res.end('data: {this is not json\n\ndata: <html>oops</html>\n\n');
      const send = (delta, finish = null) => res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      if (r.reasoning) send({ reasoning_content: r.reasoning });
      // A tool call arrives in pieces too: the name first, then the arguments in two halves.
      for (const [index, c] of (r.toolCalls || []).entries()) {
        const a = c.function.arguments, half = Math.ceil(a.length / 2);
        send({ tool_calls: [{ index, id: c.id, type: 'function', function: { name: c.function.name, arguments: '' } }] });
        send({ tool_calls: [{ index, function: { arguments: a.slice(0, half) } }] });
        send({ tool_calls: [{ index, function: { arguments: a.slice(half) } }] });
      }
      const text = r.content ?? '';
      // Sent in pieces that split lines, to exercise the stream reader.
      for (let i = 0; i < text.length; i += 7) {
        if (r.pieceDelayMs) await new Promise(ok => setTimeout(ok, r.pieceDelayMs));
        send({ content: text.slice(i, i + 7) });
      }
      // A short wait lets the first pieces reach the client, so this is a drop part way through and not a refused call.
      if (mode === 'drop') return setTimeout(() => res.destroy(), 50);
      send({}, r.finish || 'stop');
      if (usage) res.write(`data: ${JSON.stringify({ choices: [], usage })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise(ok => { for (const s of sockets) s.destroy(); server.close(() => ok()); }),
  };
}

// Shapes a tool call the way the OpenAI API carries it; the fake turns it into Ollama's shape where needed.
export const toolCall = (name, args, id = `call_${name}`) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });

// A model that answers every generated item perfectly, built from the same plan the runner uses.
// An item's ideal is either its answer text, or a function that plays its side of a tool conversation.
export function idealReplies(work) {
  const byPrompt = new Map(work.flatMap(w => w.items).map(it => [it.prompt, it.ideal]));
  return (body) => {
    const user = body.messages.find(m => m.role === 'user');
    const ideal = byPrompt.get(user && user.content);
    if (typeof ideal === 'function') {
      const next = ideal(body.messages);
      return next.call ? { content: '', toolCalls: [toolCall(next.call.name, next.call.args)] } : { content: next.text };
    }
    if (body.tools && body.tools.some(t => t.function.name === 'ping')) return { content: '', toolCalls: [toolCall('ping', { value: 'ok' })] };
    return { content: ideal ?? 'I do not know.' };
  };
}
