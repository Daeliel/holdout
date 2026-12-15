// The judge page: a small web server on this machine only, where a person looks at what the model made for
// T6 to T8 and ticks a short checklist. Apps and games run in the person's browser and nowhere else, each inside
// a sandboxed frame that cannot reach the network, this server's other pages, or the result file.
//
// What keeps a model's page in its place:
//   - the frame has sandbox="allow-scripts" and nothing more: no same-origin, no forms, no popups, no top navigation;
//   - the answer is served with a content policy that allows inline script and style and nothing from anywhere else,
//     and that repeats the sandbox, so the same limits hold even if its address is opened directly;
//   - the page around it only allows frames from this server, which also stops a frame sending itself elsewhere
//     in browsers that apply that rule to navigation;
//   - an answer in which the static check found an outside address is not loaded until the person says so.
// What keeps other web pages out: the server listens on 127.0.0.1 only, refuses any request whose Host header is
// not its own, and takes ticks only with a one-time token that is never put where a framed page could read it.
import http from 'node:http';
import crypto from 'node:crypto';
import { TRIALS, eyesPart, rescore } from './scoring.mjs';
import { frameHeight } from './static.mjs';

export const NOTE_MAX = 200;
// A person's note: one line of plain text. It is stored as text and escaped wherever it is shown.
export const cleanNote = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NOTE_MAX) : '');

const JUDGED = ['t6', 't7', 't8'];
const FRAME_POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; sandbox allow-scripts";

// Everything a person can judge in this result, in order.
export function judgeItems(result) {
  const out = [];
  for (const id of JUDGED) {
    const t = result.trials[id];
    if (!t) continue;
    for (const it of t.items) {
      if (!it.eyes) continue;
      const kind = id === 't6' ? 'prompt' : 'page';
      const nothing = it.score === null ? 'This answer was not scored (it ran out of room, hung, or the server failed), so there is nothing to judge.'
        : kind === 'page' && !(it.page && it.page.html) ? 'The answer holds no HTML document, so there is nothing to look at.' : null;
      out.push({ id: it.id, trial: id, trialName: t.name, kind, title: it.kind, brief: it.prompt, answer: kind === 'prompt' ? (it.cleaned || '') : '', checklist: it.eyes.checklist, ticks: it.eyes.ticks, note: it.eyes.note || '', tall: kind === 'page' ? frameHeight((it.page && it.page.html) || '') : 0, outside: (it.page && it.page.outside) || [], nothing, auto: it.why });
    }
  }
  return out;
}

// Writes a person's ticks into the result and works the scores out again. Returns how many answers were judged.
// Only answers this result really has, and only lists of yes and no of the right length, are accepted.
// A note may come with or without ticks; an empty one removes the note.
export function applyTicks(result, ticks, notes = null) {
  let n = 0;
  for (const id of JUDGED) {
    const t = result.trials[id];
    if (!t) continue;
    for (const it of t.items) {
      if (!it.eyes) continue;
      if (notes && typeof notes === 'object' && Object.prototype.hasOwnProperty.call(notes, it.id) && typeof notes[it.id] === 'string') it.eyes.note = cleanNote(notes[it.id]) || null;
      const given = ticks && Object.prototype.hasOwnProperty.call(ticks, it.id) ? ticks[it.id] : null;
      if (Array.isArray(given) && given.length === it.eyes.checklist.length && given.every(x => typeof x === 'boolean')) { it.eyes.ticks = given.slice(); n++; }
      // An answer with nothing to look at cannot be ticked, and must not leave the trial waiting for ever.
      else if (it.eyes.ticks === null && it.score !== null && id !== 't6' && !(it.page && it.page.html)) it.eyes.ticks = it.eyes.checklist.map(() => false);
    }
    t.eyes = eyesPart(id, t.items);
  }
  rescore(result);
  result.judged = new Date().toISOString();
  return n;
}

export const needsEyes = (result) => JUDGED.some(id => result.trials[id] && result.trials[id].auto && !result.trials[id].eyes);

const safeJson = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const PAGE_CSS = `
:root{--bg:#0a0d12;--panel:#121722;--line:#232b3a;--text:#e8edf5;--dim:#8a96aa;--good:#00F0FF;--warn:#FF28D2}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:980px;margin:0 auto;padding:24px 16px 96px}
h1{font-size:26px;margin:0 0 4px} h2{font-size:18px;margin:0 0 4px}
.dim{color:var(--dim)} .warn{color:var(--warn)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px;margin:16px 0}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:10px;margin:6px 0;font:13px/1.45 ui-monospace,Consolas,monospace}
iframe{width:100%;height:720px;min-height:320px;border:1px solid var(--line);border-radius:6px;background:#fff;display:block;resize:vertical;overflow:auto}
input[type=text]{width:100%;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:8px 10px;font:inherit;margin:4px 0}
label{display:flex;gap:10px;align-items:flex-start;padding:6px 0;cursor:pointer}
input[type=checkbox]{width:20px;height:20px;margin-top:2px;accent-color:#00F0FF;flex:none}
button{background:transparent;color:var(--text);border:1px solid var(--line);border-radius:6px;padding:8px 14px;font:inherit;cursor:pointer;margin:6px 8px 6px 0}
button:hover{border-color:var(--good)} button.go{border-color:var(--good);color:var(--good)}
.bar{position:fixed;left:0;right:0;bottom:0;background:var(--panel);border-top:1px solid var(--line);padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap}
`;

// The script of the judge page itself. It builds everything with textContent, so nothing a model wrote is ever
// treated as markup here. A model's page only appears inside a frame, loaded from its own address.
const PAGE_SCRIPT = `
const D = JSON.parse(document.getElementById('data').textContent);
const main = document.getElementById('items');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const ticks = {};
const notes = {};
function card(it) {
  const c = el('div', 'card');
  c.appendChild(el('div', 'dim', it.trial.toUpperCase() + ' ' + it.trialName));
  c.appendChild(el('h2', '', it.title));
  if (it.nothing) { c.appendChild(el('p', 'dim', it.nothing)); return c; }
  if (it.kind === 'prompt') {
    c.appendChild(el('div', 'dim', 'The brief the model was given'));
    c.appendChild(el('pre', '', it.brief));
    c.appendChild(el('div', 'dim', 'The prompt it wrote. Paste it into an image tool if you want to see the picture.'));
    c.appendChild(el('pre', '', it.answer));
    const copy = el('button', '', 'Copy the prompt');
    copy.onclick = () => { navigator.clipboard.writeText(it.answer).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Could not copy: select the text instead'; }); };
    c.appendChild(copy);
  } else {
    const hold = el('div');
    const load = () => {
      hold.textContent = '';
      const f = document.createElement('iframe');
      f.setAttribute('sandbox', 'allow-scripts');
      f.setAttribute('referrerpolicy', 'no-referrer');
      f.setAttribute('title', it.title);
      // Tall enough for the tallest canvas the page declares, and never under 720 pixels. It can also be
      // made taller by hand, since a page can grow in ways its text does not show.
      f.style.height = Math.max(720, it.tall || 0) + 'px';
      f.src = it.frame;
      hold.appendChild(f);
      const taller = el('button', '', 'Make the frame taller');
      taller.onclick = () => { f.style.height = (parseInt(f.style.height, 10) + 200) + 'px'; };
      const again = el('button', '', 'Start it again');
      again.onclick = load;
      hold.appendChild(again);
      hold.appendChild(taller);
      hold.appendChild(el('span', 'dim', 'Click inside the frame first so it hears the keyboard.'));
    };
    if (it.outside.length) {
      hold.appendChild(el('p', 'warn', 'This answer mentions an address outside your machine. The frame cannot fetch from it, but a page can still send its own frame there, which would tell that address that someone opened it. It is not loaded until you say so.'));
      hold.appendChild(el('pre', '', it.outside.join('\\n')));
      const b = el('button', '', 'Load it anyway');
      b.onclick = load;
      hold.appendChild(b);
    } else load();
    c.appendChild(hold);
    c.appendChild(el('div', 'dim', 'Automatic check: ' + it.auto));
  }
  ticks[it.id] = it.ticks ? it.ticks.slice() : it.checklist.map(() => false);
  it.checklist.forEach((q, i) => {
    const l = el('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = ticks[it.id][i];
    box.onchange = () => { ticks[it.id][i] = box.checked; };
    l.appendChild(box);
    l.appendChild(el('span', '', q));
    c.appendChild(l);
  });
  notes[it.id] = it.note || '';
  const n = document.createElement('input');
  n.type = 'text';
  n.maxLength = D.noteMax;
  n.value = notes[it.id];
  n.placeholder = 'A note for yourself, if you want one (one line, shown in the report)';
  n.setAttribute('aria-label', 'Note for ' + it.title);
  n.oninput = () => { notes[it.id] = n.value; };
  c.appendChild(n);
  return c;
}
D.items.forEach(it => main.appendChild(card(it)));
const status = document.getElementById('status');
async function send(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gauntlet-Token': D.token }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('refused');
  return r.json();
}
document.getElementById('save').onclick = async () => {
  try { const r = await send('/save', { ticks, notes }); status.textContent = r.say; } catch (e) { status.textContent = 'Could not save. Is the Gauntlet still running in the terminal?'; }
};
document.getElementById('done').onclick = async () => {
  try { const r = await send('/save', { ticks, notes, done: true }); status.textContent = r.say + ' You can close this tab.'; document.getElementById('save').disabled = true; document.getElementById('done').disabled = true; }
  catch (e) { status.textContent = 'Could not save. Is the Gauntlet still running in the terminal?'; }
};
`;

function pageHtml(result, items, token, frameKeys, nonce) {
  const data = { token, noteMax: NOTE_MAX, items: items.map(it => ({ ...it, frame: it.kind === 'page' && !it.nothing ? `/frame/${frameKeys.get(it.id)}` : null })) };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<title>The Gauntlet: your eyes</title><style>${PAGE_CSS}</style></head><body><main>
<h1>Your eyes</h1>
<div class="dim">${esc(result.model.name)}. Look at each answer, tick what is true, then save. Nothing here leaves your machine.</div>
<div id="items"></div>
</main>
<div class="bar"><span id="status" class="dim">${items.length} to look at.</span><button id="save">Save</button><button id="done" class="go">Save and finish</button></div>
<script type="application/json" id="data">${safeJson(data)}</script>
<script nonce="${nonce}">${PAGE_SCRIPT}</script>
</body></html>`;
}

// Starts the judge server for one result. onSave(result) is called with the updated result every time ticks arrive.
// Resolves to { url, port, done, close }: `done` settles when the person finishes or the server is closed.
export function startJudge(result, { onSave = () => {}, idleMs = 4 * 3600 * 1000 } = {}) {
  const token = crypto.randomBytes(24).toString('hex');
  const items = judgeItems(result);
  // Each frame has its own key, good for reading that one answer and nothing else. It is not the token.
  const frameKeys = new Map(items.map(it => [it.id, crypto.randomBytes(16).toString('hex')]));
  const byKey = new Map([...frameKeys].map(([id, key]) => [key, id]));
  const pages = new Map();
  for (const id of JUDGED) for (const it of (result.trials[id] || { items: [] }).items) if (it.page && it.page.html) pages.set(it.id, it.page.html);

  let finish, idle, port = 0;
  const done = new Promise(ok => { finish = ok; });
  const common = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' };
  const refuse = (res, code = 403) => { res.writeHead(code, { ...common, 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Refused.'); };

  const server = http.createServer((req, res) => {
    clearTimeout(idle);
    idle = setTimeout(() => close('idle'), idleMs);
    // A page on another site can make the browser send requests here, but it cannot make them carry this Host.
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return refuse(res);
    const url = new URL(req.url, `http://127.0.0.1:${port}`);

    if (req.method === 'GET' && url.pathname === '/') {
      if (url.searchParams.get('t') !== token) return refuse(res);
      const nonce = crypto.randomBytes(16).toString('base64');
      res.writeHead(200, { ...common, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'` });
      return res.end(pageHtml(result, items, token, frameKeys, nonce));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/frame/')) {
      const id = byKey.get(url.pathname.slice(7));
      if (!id || !pages.has(id)) return refuse(res, 404);
      // The model's document, exactly as written, under a policy that lets it run and reach nothing.
      res.writeHead(200, { ...common, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': FRAME_POLICY });
      return res.end(pages.get(id));
    }
    if (req.method === 'POST' && url.pathname === '/save') {
      if (req.headers['x-gauntlet-token'] !== token) return refuse(res);
      if (!/^application\/json/.test(String(req.headers['content-type'] || ''))) return refuse(res, 415);
      const origin = req.headers.origin;
      if (origin && origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return refuse(res);
      let raw = '';
      req.on('data', c => { raw += c; if (raw.length > 200000) req.destroy(); });
      req.on('end', () => {
        let body;
        try { body = JSON.parse(raw); } catch { return refuse(res, 400); }
        const n = applyTicks(result, body && typeof body.ticks === 'object' ? body.ticks : {}, body && typeof body.notes === 'object' ? body.notes : null);
        try { onSave(result); } catch { res.writeHead(500, { ...common, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: false, say: 'The ticks could not be written to the result file.' })); }
        res.writeHead(200, { ...common, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, say: `Saved ${n} ${n === 1 ? 'answer' : 'answers'}.` }));
        if (body && body.done === true) setTimeout(() => close('finished'), 100);
      });
      return undefined;
    }
    return refuse(res, 404);
  });

  const sockets = new Set();
  server.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  function close(why) {
    clearTimeout(idle);
    for (const s of sockets) s.destroy();
    server.close(() => finish(why));
  }

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    // 127.0.0.1 and not 0.0.0.0: other machines on the network cannot reach it.
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      idle = setTimeout(() => close('idle'), idleMs);
      resolve({ url: `http://127.0.0.1:${port}/?t=${token}`, port, token, frameUrl: (id) => `http://127.0.0.1:${port}/frame/${frameKeys.get(id)}`, done, close: () => close('closed') });
    });
  });
}

export { FRAME_POLICY, JUDGED };
export const judgedTrials = () => TRIALS.filter(t => JUDGED.includes(t.id));
