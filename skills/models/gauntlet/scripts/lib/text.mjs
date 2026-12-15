// Small text, number and date helpers shared by the trials and their checks.

// Reasoning ("thinking") text is not part of the answer. Returns the answer and the thinking apart.
export function stripThinking(text) {
  let t = String(text ?? '');
  let thinking = '';
  t = t.replace(/<(think|thinking|reasoning)>([\s\S]*?)<\/\1>/gi, (_m, _tag, body) => { thinking += body; return ''; });
  // A closing tag with no opening one: the server swallowed the opening tag. Everything before it was thinking.
  const close = [...t.matchAll(/<\/(think|thinking|reasoning)>/gi)].pop();
  if (close) { thinking += t.slice(0, close.index); t = t.slice(close.index + close[0].length); }
  // An opening tag with no closing one: the model never got past thinking.
  const open = t.search(/<(think|thinking|reasoning)>/i);
  if (open !== -1) { thinking += t.slice(open); t = t.slice(0, open); }
  return { answer: t.trim(), thinking: thinking.trim() };
}

export function words(text) { return String(text).split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)); }
export function wordCount(text) { return words(text).length; }
export function hasWord(text, word) {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(word)}($|[^\\p{L}\\p{N}])`, 'iu').test(String(text));
}
export function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
// Loose comparison for names: case, spacing and punctuation do not matter.
export function loose(s) { return String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }

// Every number in a text, with thousands commas removed: "EUR 1,488.00." gives [1488].
export function numbersIn(text) {
  return (String(text).match(/-?\d[\d,]*(?:\.\d+)?/g) || []).map(n => Number(n.replace(/,/g, ''))).filter(Number.isFinite);
}
export function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const n = numbersIn(v);
  return n.length === 1 ? n[0] : null;
}
export function sameNumber(a, b) { return a !== null && b !== null && Math.abs(a - b) < 0.005; }

// Money is kept in whole cents so sums are exact.
export function money(cents) {
  const whole = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${whole}.${String(cents % 100).padStart(2, '0')}`;
}

// Dates are plain calendar dates worked out in UTC, so the reader's time zone never changes an item.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n) => String(n).padStart(2, '0');
export function iso(y, m, d) { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }
function parts(isoDate) { const [y, m, d] = isoDate.split('-').map(Number); return { y, m, d }; }
export function addDays(isoDate, n) { const { y, m, d } = parts(isoDate); return iso(y, m, d + n); }
export function weekday(isoDate) { const { y, m, d } = parts(isoDate); return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }
export function longDate(isoDate) { const { y, m, d } = parts(isoDate); return `${d} ${MONTHS[m - 1]} ${y}`; }

// Reads a date a model wrote: 2027-03-07, 7 March 2027, March 7, 2027. Returns YYYY-MM-DD or null.
export function toIso(v) {
  const s = String(v ?? '');
  const a = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (a) return iso(+a[1], +a[2], +a[3]);
  const month = (name) => MONTHS.findIndex(m => m.toLowerCase().startsWith(name.toLowerCase().slice(0, 3))) + 1;
  const b = s.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})/);
  if (b && month(b[2])) return iso(+b[3], month(b[2]), +b[1]);
  const c = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (c && month(c[1])) return iso(+c[3], month(c[1]), +c[2]);
  return null;
}
// Does a free-text summary mention this date, in any common way of writing it?
export function mentionsDate(text, isoDate) {
  const { y, m, d } = parts(isoDate);
  const t = String(text);
  if (t.includes(isoDate)) return true;
  const name = MONTHS[m - 1];
  const monthThere = new RegExp(`\\b(${name}|${name.slice(0, 3)})\\b`, 'i').test(t);
  const dayThere = new RegExp(`(^|[^\\d])0?${d}(st|nd|rd|th)?($|[^\\d])`).test(t);
  if (monthThere && dayThere) return true;
  const numeric = [`${d}/${m}/${y}`, `${m}/${d}/${y}`, `${d}.${m}.${y}`, `${pad(d)}/${pad(m)}/${y}`, `${pad(m)}/${pad(d)}/${y}`, `${pad(d)}.${pad(m)}.${y}`];
  return numeric.some(f => t.includes(f));
}
