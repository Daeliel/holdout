// T4 Write a script: small JavaScript functions, checked by hidden tests with seeded inputs.
// The model's code only ever runs in the box (box.mjs), and only after the person said yes.
// The expected values are worked out here, in the kit's own process, and never enter the box.
import { quickKinds, levelOf } from '../rng.mjs';
import { iso, addDays } from '../text.mjs';
import { FIRST, LAST } from '../pools.mjs';

const NAMES = [...FIRST, ...LAST];
const dayOfWeek = (isoDate) => new Date(`${isoDate}T00:00:00Z`).getUTCDay(); // 0 is Sunday

const RULES = 'Rules: plain JavaScript only. No imports, no require, no reading input and no printing. Reply with the complete function in one code block.';
const show = (v) => JSON.stringify(v);

// Takes the code out of an answer: the last code block that mentions the function, or the whole answer if there is none.
export function extractCode(answer, name) {
  const blocks = [...String(answer).matchAll(/```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*?)```/g)].map(m => m[1]);
  const code = blocks.length ? (blocks.filter(b => b.includes(name)).pop() || blocks[blocks.length - 1]) : String(answer);
  // "export" is not allowed in a plain script, and a model that adds it has still written the function.
  return code.replace(/^(\s*)export\s+(default\s+)?(?=(async\s+)?function|const|let|var|class)/gm, '$1');
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function build({ name, signature, spec, examples, tests, ideal }) {
  const lines = [
    `Write a JavaScript function \`${signature}\`.`,
    spec,
    'Examples:',
    ...examples.map(([args, want]) => `  ${name}(${args.map(show).join(', ')}) returns ${show(want)}`),
    RULES,
  ];
  return {
    prompt: lines.join('\n'),
    ideal: '```js\n' + ideal + '\n```',
    async check(answer, env) {
      const code = extractCode(answer, name);
      const run = await env.runFunction({ code, name, calls: tests.map(t => t[0]) });
      if (!run.ran) return { score: null, why: `${run.why} Not counted as right or wrong.`, outcome: 'box fault' };
      if (run.why) return { score: 0, why: run.why };
      if (!run.defined) return { score: 0, why: run.error ? `The code did not load: ${run.error}` : `The answer does not define a function called ${name}.` };
      let passed = 0, first = null;
      tests.forEach(([args, want], i) => {
        const got = run.calls[i];
        if (got && got.ok && same(got.value, want)) { passed++; return; }
        if (!first) {
          const what = !got ? 'did not run' : !got.ok ? (got.error === 'timeout' ? 'did not finish in time' : `threw: ${got.error}`) : `returned ${show(got.value) ?? 'undefined'}`;
          first = `${name}(${args.map(show).join(', ')}) ${what}; expected ${show(want)}.`;
        }
      });
      const score = passed / tests.length;
      return { score, why: score === 1 ? `Passed all ${tests.length} hidden tests.` : `Passed ${passed} of ${tests.length} hidden tests. First failure: ${String(first).slice(0, 300)}` };
    },
  };
}

const word = (r) => r.pick(['amber', 'birch', 'cedar', 'delta', 'ember', 'flint', 'grove', 'heron', 'islet', 'juniper']);

const KINDS = {
  // String task. The separator is drawn from the seed, so the function cannot be recalled from memory as is.
  initials(r) {
    const sep = r.pick(['.', '-', '/']);
    const ref = (s) => s.trim().split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join(sep);
    const person = () => r.sample(NAMES, r.int(2, 4)).join(' ');
    const cases = [person(), person().toLowerCase(), `  ${person()}  `, person().replace(' ', '   '), r.pick(NAMES), person().toUpperCase()];
    const ex = [person(), `${r.pick(NAMES).toLowerCase()}  ${r.pick(NAMES)}`];
    return build({
      name: 'initials', signature: 'initials(fullName)',
      spec: `It returns the first letter of each word in the name, in upper case, joined by "${sep}". Words are separated by one or more spaces, and the name may have spaces at either end. There is no "${sep}" after the last letter.`,
      examples: ex.map(e => [[e], ref(e)]), tests: cases.map(c => [[c], ref(c)]),
      ideal: `function initials(fullName) {\n  return fullName.trim().split(/\\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join(${show(sep)});\n}`,
    });
  },

  // Array task.
  sumDivisible(r) {
    const k = r.pick([3, 4, 6, 7, 9]);
    const ref = (xs) => xs.filter(x => x % k === 0).reduce((a, b) => a + b, 0);
    const list = (n) => Array.from({ length: n }, () => r.int(-40, 120));
    const cases = [list(8), list(12), [], [k, k * 2, k * 3], list(5).map(x => x * k + 1), [0, -k, k * 5, 1, 2], list(20)];
    return build({
      name: 'sumDivisible', signature: 'sumDivisible(numbers)',
      spec: `It takes an array of whole numbers, which may be negative, and returns the sum of those that divide evenly by ${k}. An empty array gives 0.`,
      examples: [list(6), [k * 4, 1, -k]].map(e => [[e], ref(e)]), tests: cases.map(c => [[c], ref(c)]),
      ideal: `function sumDivisible(numbers) {\n  return numbers.filter(n => n % ${k} === 0).reduce((a, b) => a + b, 0);\n}`,
    });
  },

  // Parsing task.
  parseDuration(r) {
    const ref = (s) => { let t = 0; for (const m of s.matchAll(/(\d+)\s*([hms])/g)) t += Number(m[1]) * { h: 3600, m: 60, s: 1 }[m[2]]; return t; };
    const make = (h, m, s) => [h && `${h}h`, m && `${m}m`, s && `${s}s`].filter(Boolean).join(' ');
    const cases = [make(r.int(1, 9), r.int(1, 59), r.int(1, 59)), make(0, r.int(1, 59), 0), make(r.int(1, 12), 0, r.int(1, 59)), make(0, 0, r.int(1, 59)), '', make(r.int(10, 48), r.int(1, 59), 0), make(r.int(1, 5), 0, 0)];
    return build({
      name: 'parseDuration', signature: 'parseDuration(text)',
      spec: 'It turns a duration written with the units h, m and s into a number of seconds. Each unit appears at most once, always in the order hours, minutes, seconds, with single spaces between the parts. Any of the units may be missing. An empty string gives 0.',
      examples: [make(1, 20, 5), make(0, 45, 0)].map(e => [[e], ref(e)]), tests: cases.map(c => [[c], ref(c)]),
      ideal: 'function parseDuration(text) {\n  let total = 0;\n  const size = { h: 3600, m: 60, s: 1 };\n  for (const part of text.split(" ")) {\n    if (!part) continue;\n    total += Number(part.slice(0, -1)) * size[part.slice(-1)];\n  }\n  return total;\n}',
    });
  },

  // String and array task, with a tie-break that is easy to get wrong.
  topWords(r) {
    const ref = (text, n) => {
      const count = new Map();
      for (const w of text.toLowerCase().split(/[^a-z]+/).filter(Boolean)) count.set(w, (count.get(w) || 0) + 1);
      return [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(e => e[0]);
    };
    const sentence = (n) => { const pool = r.sample(['amber', 'birch', 'cedar', 'delta', 'ember', 'flint', 'grove'], 4); return Array.from({ length: n }, () => r.pick(pool)).map((w, i) => (i % 5 === 0 ? w[0].toUpperCase() + w.slice(1) : w)).join(r.pick([' ', ', ', '. '])) + '.'; };
    const cases = [[sentence(12), 2], [sentence(18), 3], [sentence(9), 1], [`${word(r)} ${word(r)}`, 5], ['', 2], [sentence(25), 4], ['Delta delta DELTA amber Amber birch', 2]];
    return build({
      name: 'topWords', signature: 'topWords(text, n)',
      spec: 'It returns an array of the n most frequent words in the text, most frequent first. A word is a run of letters a to z; upper and lower case count as the same word, and the result is in lower case. Words with the same count are ordered alphabetically. If the text has fewer than n different words, return all of them.',
      examples: [['Cedar birch cedar, amber birch cedar.', 2], ['flint Flint ember', 3]].map(e => [e, ref(...e)]), tests: cases.map(c => [c, ref(...c)]),
      ideal: 'function topWords(text, n) {\n  const count = new Map();\n  for (const w of text.toLowerCase().split(/[^a-z]+/)) {\n    if (w) count.set(w, (count.get(w) || 0) + 1);\n  }\n  return [...count.entries()]\n    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))\n    .slice(0, n)\n    .map(e => e[0]);\n}',
    });
  },

  // Date task. Weekends are skipped, and the start day itself is not counted.
  addWorkdays(r) {
    const ref = (date, n) => { let d = date; while (n > 0) { d = addDays(d, 1); const wd = dayOfWeek(d); if (wd !== 0 && wd !== 6) n--; } return d; };
    const day = () => iso(r.int(2026, 2029), r.int(1, 12), r.int(1, 28));
    // One start on each kind of day that trips people up: a Friday, a Saturday and a Sunday.
    const on = (weekday) => { let d = day(); while (dayOfWeek(d) !== weekday) d = addDays(d, 1); return d; };
    const cases = [[day(), r.int(1, 4)], [on(5), 1], [on(6), 1], [on(0), r.int(2, 5)], [day(), r.int(10, 30)], [on(4), 2], [`${r.int(2026, 2029)}-12-${r.int(27, 31)}`, r.int(3, 8)]];
    return build({
      name: 'addWorkdays', signature: 'addWorkdays(date, n)',
      spec: 'It takes a date as text in the form YYYY-MM-DD and a whole number n of 1 or more, and returns the date n working days later, in the same form. Working days are Monday to Friday. The start date itself is not counted, and it may fall on a weekend. Use UTC so the result does not depend on the time zone.',
      examples: [['2027-03-05', 1], ['2027-03-06', 2]].map(e => [e, ref(...e)]), tests: cases.map(c => [c, ref(...c)]),
      ideal: 'function addWorkdays(date, n) {\n  const d = new Date(date + "T00:00:00Z");\n  while (n > 0) {\n    d.setUTCDate(d.getUTCDate() + 1);\n    const day = d.getUTCDay();\n    if (day !== 0 && day !== 6) n--;\n  }\n  return d.toISOString().slice(0, 10);\n}',
    });
  },

  // Parsing task with quoting rules.
  parseCsvLine(r) {
    const ref = (line) => {
      const out = []; let cur = '', quoted = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quoted) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += c; }
        else if (c === '"') quoted = true;
        else if (c === ',') { out.push(cur); cur = ''; }
        else cur += c;
      }
      out.push(cur);
      return out;
    };
    const q = (s) => `"${s.replace(/"/g, '""')}"`;
    const a = word(r), b = word(r), c = word(r), n = String(r.int(10, 999));
    const cases = [`${a},${b},${c}`, `${a},${q(`${b}, ${c}`)},${n}`, `${q(`${a} said ${'"'}${b}${'"'}`)},${n}`, `${a},,${c}`, `${q('')},${a}`, a, `${q(`${n},${n}`)},${q(a)},${b},`, `${a},${q(`${b} ${'"'}${c}${'"'}, ${n}`)}`];
    return build({
      name: 'parseCsvLine', signature: 'parseCsvLine(line)',
      spec: 'It splits one line of comma-separated text into an array of strings. A field may be wrapped in double quotes; inside a quoted field a comma is part of the text, and two double quotes in a row stand for one double quote. The wrapping quotes are not part of the result. Empty fields give empty strings, and a line with no comma gives an array with one string.',
      examples: ['red,"green, blue",7', 'a,,"say ""hi"""'].map(e => [[e], ref(e)]), tests: cases.map(x => [[x], ref(x)]),
      ideal: 'function parseCsvLine(line) {\n  const out = [];\n  let cur = "";\n  let quoted = false;\n  for (let i = 0; i < line.length; i++) {\n    const c = line[i];\n    if (quoted) {\n      if (c === \'"\') {\n        if (line[i + 1] === \'"\') { cur += \'"\'; i++; } else quoted = false;\n      } else cur += c;\n    } else if (c === \'"\') quoted = true;\n    else if (c === ",") { out.push(cur); cur = ""; }\n    else cur += c;\n  }\n  out.push(cur);\n  return out;\n}',
    });
  },
};

export const LEVELS = { easy: ['initials', 'sumDivisible'], medium: ['parseDuration', 'topWords'], hard: ['addWorkdays', 'parseCsvLine'] };

export default {
  id: 't4',
  runsCode: true,
  generate(rng, { quick = false } = {}) {
    const kinds = quick ? quickKinds(rng, LEVELS) : Object.keys(KINDS);
    return kinds.map(kind => ({ id: `t4.${kind}`, kind, level: levelOf(LEVELS, kind), ...KINDS[kind](rng.sub(kind)) }));
  },
};
