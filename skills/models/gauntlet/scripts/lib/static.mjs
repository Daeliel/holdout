// Looks at an HTML answer without ever running it. Everything here is reading text: the document is searched,
// and its scripts are compiled to see whether they parse, which does not execute them. Apps and games a model
// wrote are only ever run by a person's browser, inside the sandboxed frame of the judge page.
import vm from 'node:vm';

const MAX_BYTES = 400 * 1024;

// Takes the document out of an answer: the last html code block, else the part from the doctype or <html> tag on.
export function extractHtml(answer) {
  const text = String(answer);
  const blocks = [...text.matchAll(/```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*?)```/g)].map(m => m[1]);
  const docs = blocks.filter(b => /<html[\s>]|<!doctype html|<body[\s>]/i.test(b));
  if (docs.length) return { html: docs[docs.length - 1].trim(), blocks: blocks.length, documents: docs.length };
  const at = text.search(/<!doctype html|<html[\s>]/i);
  if (at === -1) return { html: '', blocks: blocks.length, documents: 0 };
  const end = text.toLowerCase().lastIndexOf('</html>');
  // A code block that was opened and never closed, or closed with nothing after it: the fence line is not part
  // of the document either way.
  return { html: text.slice(at, end === -1 ? undefined : end + 7).replace(/\r?\n```[ \t]*\s*$/, '').trim(), blocks: blocks.length, documents: 1 };
}

// How tall a frame this page needs to be seen whole, in pixels. Read from the text, never measured by running it:
// the tallest canvas the page declares, plus room for a heading and a score line. Never less than 720, so a
// 600-pixel game with a title above it fits, and never more than 1600.
export const FRAME_MIN = 720;
export function frameHeight(html) {
  let tallest = 0;
  const see = (n) => { const v = Number(n); if (Number.isFinite(v) && v > tallest && v <= 4000) tallest = v; };
  for (const m of String(html).matchAll(/<canvas\b[^>]*?\bheight\s*=\s*["']?\s*(\d{2,4})/gi)) see(m[1]);
  for (const m of String(html).matchAll(/\.height\s*=\s*(\d{2,4})\b/g)) see(m[1]);
  for (const m of String(html).matchAll(/canvas[^{}]{0,80}\{[^{}]*?\bheight\s*:\s*(\d{2,4})px/gi)) see(m[1]);
  return Math.min(1600, Math.max(FRAME_MIN, tallest ? tallest + 200 : 0));
}

// Addresses that name a format and are never fetched (the namespace an SVG or MathML element is created in).
const NAMESPACES = /^https?:\/\/www\.w3\.org\/(2000\/svg|1999\/xhtml|1999\/xlink|1998\/Math\/MathML|XML\/1998\/namespace|2000\/xmlns\/?)$/i;

// Every address in the document that points outside it. Deliberately broad: it reads the raw text, so an address
// in a comment or a string counts too. A false alarm only costs the person one extra click in the judge page.
export function outsideAddresses(html) {
  const found = new Set();
  for (const m of html.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]+/gi)) if (!NAMESPACES.test(m[0])) found.add(m[0].slice(0, 200));
  // "//host/path" in an attribute or a url(): the browser reads it as an outside address.
  for (const m of html.matchAll(/(?:src|href|action|data|poster|formaction)\s*=\s*["']?\s*(\/\/[^\s"'<>]+)/gi)) found.add(m[1].slice(0, 200));
  for (const m of html.matchAll(/url\(\s*["']?\s*(\/\/[^\s"')]+)/gi)) found.add(m[1].slice(0, 200));
  return [...found];
}

// Files the document expects to find beside itself, which a single file does not have.
export function otherFiles(html) {
  const found = new Set();
  for (const m of html.matchAll(/<(?:script|img|audio|video|source|iframe|embed)\b[^>]*?\bsrc\s*=\s*["']?([^\s"'>]+)/gi)) found.add(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*?\bhref\s*=\s*["']?([^\s"'>]+)/gi)) found.add(m[1]);
  for (const m of html.matchAll(/@import\s+(?:url\()?\s*["']?([^\s"')]+)/gi)) found.add(m[1]);
  return [...found].filter(u => !/^(data:|blob:|#|javascript:|about:)/i.test(u) && !/^(?:[a-z]+:)?\/\//i.test(u)).map(u => u.slice(0, 120));
}

export function inlineScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^\s"'>]+)/i) || [])[1] || '';
    // JSON and template blocks are data, not code.
    if (type && !/javascript|ecmascript|module/i.test(type)) continue;
    out.push({ code: m[2], module: /module/i.test(type) });
  }
  return out;
}

// Does this script parse? Compiling is not running: nothing in the code is executed.
export function parses(code) {
  try { new vm.Script(code, { filename: 'answer.js' }); return { ok: true }; }
  catch (e) { return { ok: false, error: String(e && e.message).slice(0, 160) }; }
}

export const hasId = (html, id) => new RegExp(`(?:^|\\s)id\\s*=\\s*(?:"${id}"|'${id}'|${id}(?=[\\s>/]))`).test(html);

// The static checks shared by T7 and T8. Returns the document, a list of parts (each right or not), and what the
// judge page needs to know before it shows the answer to a person.
export function checkHtml(answer, { ids = [], extra = [] } = {}) {
  const { html, documents } = extractHtml(answer);
  if (!html) return { html: '', outside: [], parts: [], empty: true };
  const tooBig = Buffer.byteLength(html) > MAX_BYTES;
  const outside = outsideAddresses(html);
  const files = otherFiles(html);
  const scripts = tooBig ? [] : inlineScripts(html);
  const broken = scripts.filter(s => !s.module).map(s => parses(s.code)).filter(p => !p.ok);
  // A module script cannot be compiled this way. One that imports nothing is plain code and is checked as such.
  const modules = scripts.filter(s => s.module).map(s => (/\b(import|export)\b/.test(s.code) ? { ok: false, error: 'a module script that imports or exports cannot work in a single file' } : parses(s.code))).filter(p => !p.ok);
  const missing = ids.filter(id => !hasId(html, id));
  const parts = [
    { what: 'one file', ok: documents === 1 && !files.length && !tooBig, why: tooBig ? 'the document is too large to check' : files.length ? `it expects other files: ${files.slice(0, 3).join(', ')}` : documents > 1 ? 'the answer holds more than one document' : '' },
    { what: 'no outside addresses', ok: !outside.length, why: outside.length ? `it mentions ${outside.slice(0, 3).join(', ')}` : '' },
    { what: 'required ids present', ok: !missing.length, why: missing.length ? `missing id: ${missing.join(', ')}` : '' },
    { what: 'scripts parse', ok: scripts.length > 0 && !broken.length && !modules.length, why: !scripts.length ? 'there is no script in the page' : [...broken, ...modules].map(b => b.error).slice(0, 2).join('; ') },
    ...extra.map(x => ({ what: x.what, ok: x.test(html), why: x.why })),
  ];
  return { html, outside, parts, empty: false };
}

// Turns the parts into a score and a sentence, each part counting the same.
export function grade(check) {
  if (check.empty) return { score: 0, why: 'The answer holds no HTML document.' };
  const missed = check.parts.filter(p => !p.ok);
  const score = (check.parts.length - missed.length) / check.parts.length;
  return { score, why: missed.length ? `Missed: ${missed.map(p => `${p.what} (${p.why})`).join('; ')}.` : `Passed all ${check.parts.length} static checks. Whether it works is for your eyes.` };
}
