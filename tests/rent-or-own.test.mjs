// Tests for the sums of apps/rent-or-own/index.html. Run: node tests/rent-or-own.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = [path.join(here, '..', 'apps', 'rent-or-own', 'index.html'), path.join(here, '..', 'rent-or-own', 'index.html')].find(f => fs.existsSync(f));
const html = fs.readFileSync(file, 'utf8');
const core = html.match(/\/\*<core>\*\/([\s\S]*?)\/\*<\/core>\*\//)[1];
const { rentCost, ownCost, breakEvenMonths, money, months, precision, dollars, planLine, CACHE_RULE, PROMPT_SPEEDUP } =
  new Function(`${core}; return { rentCost, ownCost, breakEvenMonths, money, months, precision, dollars, planLine, CACHE_RULE, PROMPT_SPEEDUP };`)();
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

test('renting: read and written tokens at their own prices', () => {
  close(rentCost({ inM: 30, outM: 5, cache: 0 }, { in: 2, out: 10, cacheIn: null }), 30 * 2 + 5 * 10);
  close(rentCost({ inM: 0, outM: 0, cache: 0 }, { in: 2, out: 10, cacheIn: null }), 0);
});
test('renting: re-read text uses the listed price, or a tenth when the list has none', () => {
  close(rentCost({ inM: 100, outM: 0, cache: 0.8 }, { in: 2, out: 10, cacheIn: 0.2 }), 20 * 2 + 80 * 0.2);
  close(rentCost({ inM: 100, outM: 0, cache: 0.8 }, { in: 2, out: 10, cacheIn: null }), 20 * 2 + 80 * 2 * CACHE_RULE);
});
test('renting: the doubling switch doubles the whole bill', () => {
  const use = { inM: 30, outM: 5, cache: 0.3 }, m = { in: 0.3, out: 1.2, cacheIn: 0.04 };
  close(rentCost(use, m, 2), 2 * rentCost(use, m));
});
test('owning: machine share plus electricity', () => {
  const o = ownCost({ inM: 0, outM: 3.6, cache: 0 }, { owned: false, price: 2400, years: 4, watts: 500, kwh: 0.2, tps: 100 });
  close(o.hours, 10);          // 3.6 million tokens at 100 a second is 36,000 seconds
  close(o.energy, 5);          // 10 hours at 500 W
  close(o.electricity, 1);     // 5 kWh at 20 cents
  close(o.machine, 50);        // 2,400 over 48 months
  close(o.total, 51);
});
test('owning: reading is faster than writing, and re-read text costs nothing', () => {
  const own = { owned: true, price: 0, years: 4, watts: 360, kwh: 0.25, tps: 40 };
  const fresh = ownCost({ inM: 6, outM: 0, cache: 0 }, own), half = ownCost({ inM: 6, outM: 0, cache: 0.5 }, own);
  close(fresh.hours, 6e6 / (40 * PROMPT_SPEEDUP) / 3600);
  close(half.hours, fresh.hours / 2);
  close(fresh.machine, 0);
});
test('break-even: price over the monthly saving, never when renting is cheaper than the electricity', () => {
  close(breakEvenMonths(2000, 110, 10), 20);
  assert.equal(breakEvenMonths(2000, 5, 10), Infinity);
  assert.equal(breakEvenMonths(2000, 10, 10), Infinity);
});
test('money and months read like a person wrote them', () => {
  assert.equal(money(0), '$0.00'); assert.equal(money(4.5), '$4.50'); assert.equal(money(99.994), '$99.99'); assert.equal(money(1234.4), '$1,234');
  assert.equal(months(Infinity), 'never'); assert.equal(months(0.4), 'less than a month'); assert.equal(months(1), '1 month'); assert.equal(months(13.2), '14 months'); assert.equal(months(36), '3 years'); assert.equal(months(30), '2.5 years');
});
test('precision: what a company did to the model, in plain words', () => {
  assert.equal(precision('fp4'), '4-bit, compressed');
  assert.equal(precision('int4'), '4-bit, compressed');
  assert.equal(precision('fp8'), '8-bit, compressed');
  assert.equal(precision('bf16'), '16-bit, full');
  assert.equal(precision('FP32'), '32-bit, full');
  for (const q of ['unknown', '', null, undefined, 'fp4<script>', '4']) assert.equal(precision(q), 'not stated');
});
test('the saved price list gives the three examples the same answers as the live list did on its date', () => {
  const saved = new Function(`${html.match(/var SAVED = \{[\s\S]*?\n\]\};/)[0]}; return SAVED;`)();
  assert.match(saved.date, /^\d{1,2} [A-Z][a-z]+ \d{4}$/);
  const row = id => saved.rows.find(r => r[0] === id);
  const model = id => { const r = row(id); return { in: r[3], out: r[4], cacheIn: r[5] > 0 ? r[5] : null }; };
  for (const r of saved.rows) { assert.equal(r.length, 6, r[0]); assert.ok(r[3] > 0 && r[4] > 0 && r[5] > 0 && r[5] < r[3], r[0]); }
  const closed = model('anthropic/claude-sonnet-5.6'), open = model('meta/muse-glimmer-1.5');
  const own = { owned: false, price: 2000, years: 4, watts: 350, kwh: 0.25, tps: 35 };
  const cents = x => Math.round(x * 100) / 100;
  const cases = [[{ inM: 3, outM: 0.6, cache: 0 }, 12, 1.62, 42.22], [{ inM: 30, outM: 5, cache: 0.3 }, 92.9, 12.66, 46.11], [{ inM: 600, outM: 20, cache: 0.8 }, 488, 79.2, 61.11]];
  for (const [use, c, o, mine] of cases) {
    assert.equal(cents(rentCost(use, closed)), c);
    assert.equal(cents(rentCost(use, open)), o);
    assert.equal(cents(ownCost(use, own).total), mine);
  }
});
test('the page keeps its promises: no outside files, one outside address, no long dashes', () => {
  assert.ok(!/<(script|link|img|iframe)[^>]+(src|href)=["']https?:/i.test(html), 'no outside scripts, styles or pictures');
  const hosts = [...new Set([...html.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(m => m[1].toLowerCase()))].sort();
  assert.deepEqual(hosts, ['github.com', 'openrouter.ai', 'read.juricadujmovic.com']);
  assert.ok(/connect-src https:\/\/openrouter\.ai;/.test(html), 'the page may only fetch from the price list');
  assert.ok(!/[\u2013\u2014]/.test(html), 'no long dashes');
  assert.ok(!/innerHTML|document\.write|eval\(/.test(html), 'text from the price list is never run or pasted in as code');
});
test('a plan: whole dollars read without cents', () => {
  assert.equal(dollars(20), '$20'); assert.equal(dollars(200), '$200'); assert.equal(dollars(16.5), '$16.50'); assert.equal(dollars(1500), '$1,500');
});
test('a plan: the sentence says which side is cheaper, and never promises that the limits hold', () => {
  const closed = { in: 2, out: 10, cacheIn: 0.1 }, open = { in: 0.3, out: 1.2, cacheIn: 0.04 };
  const own = { owned: false, price: 2000, years: 4, watts: 350, kwh: 0.25, tps: 35 };
  const line = (use, paid, o = own) => planLine(paid, rentCost(use, closed), rentCost(use, open), ownCost(use, o), o, 'Closed', 'Open');
  const chat = { inM: 3, outM: 0.6, cache: 0 }, work = { inM: 30, outM: 5, cache: 0.3 }, agent = { inM: 600, outM: 20, cache: 0.8 };
  // a free tier
  assert.match(line(chat, 0), /^A free tier costs you nothing for as long as its limits cover this much use\. By the token, the same use would cost \$12\.00 on Closed and \$1\.62 on Open\.$/);
  // light use on a paid plan: the meter is cheaper, and the page does not suggest a machine to beat the plan
  assert.equal(line(chat, 20), 'By the token, the same use would cost less than your $20 plan on both models.');
  // heavy use on a small plan: the plan is the cheapest of the four, and a machine never pays for itself against it
  assert.match(line(agent, 20), /^Your \$20 plan is the cheapest of the four, for as long as its limits cover this much use\./);
  assert.match(line(agent, 20), /by the token the same use costs \$488 on Closed\./);
  assert.match(line(agent, 20), /would not pay for itself within 4 years\.$/);
  // heavy use on a bigger plan: cheaper than the closed model by the token, dearer than the open one, and a machine pays for itself
  assert.match(line(agent, 100), /^Your \$100 plan costs less than the same use by the token on Closed, which is \$488, for as long as its limits cover this much use\. By the token, Open would cost less than your plan\. Against your plan, a \$2,000 machine pays for itself after 2\.1 years\.$/);
  assert.match(line(agent, 200), /pays for itself after 12 months\.$/);
  // all-day use on a $20 plan: the open model by the token is still cheaper
  assert.match(line(work, 20), /^Your \$20 plan costs less than the same use by the token on Closed, which is \$92\.90, .* By the token, Open would cost less than your plan\. Against your plan, a \$2,000 machine would not pay for itself within 4 years\.$/);
  // a machine that is already yours
  assert.match(line(agent, 100, { ...own, owned: true }), /The machine you already own does the same work for \$19\.44 of electricity\.$/);
  // every sentence about a plan that is cheaper carries the condition
  for (const [use, paid] of [[agent, 20], [agent, 100], [agent, 200], [work, 20], [chat, 0]]) assert.match(line(use, paid), /for as long as its limits cover this much use/);
});
