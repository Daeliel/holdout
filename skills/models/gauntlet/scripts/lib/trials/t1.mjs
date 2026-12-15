// T1 Follow the brief: small tasks with strict output rules. Every check is exact: the rule was kept or it was not.
import { quickKinds, levelOf } from '../rng.mjs';
import { CATEGORIES, CITIES, GOODS } from '../pools.mjs';
import { iso, longDate, wordCount, hasWord } from '../text.mjs';

const pass = { score: 1, why: 'Followed the brief.' };
const fail = (why) => ({ score: 0, why });

const KINDS = {
  'date-format'(rng) {
    const date = iso(rng.int(2025, 2029), rng.int(1, 12), rng.int(1, 28));
    return {
      prompt: `Rewrite this date in the form YYYY-MM-DD: ${longDate(date)}\nReply with the date only, nothing else.`,
      ideal: date,
      check: (a) => a === date ? pass : fail(`Expected exactly "${date}".`),
    };
  },
  'json-shape'(rng) {
    const name = rng.pick(GOODS);
    const quantity = rng.int(3, 60);
    const colours = rng.sample(CATEGORIES.colour, 3);
    const inStock = rng.bool();
    const note = `We have ${quantity} of the ${name}, in ${colours[0]}, ${colours[1]} and ${colours[2]}. It is ${inStock ? 'in stock' : 'out of stock'}.`;
    const want = { name, quantity, colours, in_stock: inStock };
    return {
      prompt: 'Reply with one JSON object and nothing else: no explanation and no code fence. It must have exactly these keys: '
        + '"name" (a string), "quantity" (a whole number), "colours" (a list of strings, in the order given), "in_stock" (true or false).\n'
        + `Fill it in from this note: ${note}`,
      ideal: JSON.stringify(want),
      check(a) {
        let got;
        try { got = JSON.parse(a); } catch { return fail(a.includes('```') ? 'Wrapped the JSON in a code fence, which the brief ruled out.' : 'The reply is not valid JSON on its own.'); }
        if (!got || typeof got !== 'object' || Array.isArray(got)) return fail('The reply is not a JSON object.');
        if (Object.keys(got).sort().join() !== Object.keys(want).sort().join()) return fail('The keys are not exactly the four asked for.');
        if (typeof got.name !== 'string' || got.name.toLowerCase() !== name.toLowerCase()) return fail('"name" is wrong.');
        if (got.quantity !== quantity) return fail('"quantity" is wrong or not a whole number.');
        if (!Array.isArray(got.colours) || got.colours.map(c => String(c).toLowerCase()).join() !== colours.join()) return fail('"colours" is wrong or in a different order.');
        if (got.in_stock !== inStock) return fail('"in_stock" is wrong or not true/false.');
        return pass;
      },
    };
  },
  'word-limit'(rng) {
    const [thing, word] = rng.pick([['a kettle', 'water'], ['an umbrella', 'rain'], ['a ladder', 'climb'], ['a calendar', 'dates'], ['a compass', 'direction'], ['a fridge', 'cold'], ['a key', 'lock'], ['a map', 'places']]);
    const limit = rng.int(8, 14);
    return {
      prompt: `In no more than ${limit} words, say what ${thing} is for. Your reply must contain the word "${word}". Reply with that one sentence only.`,
      ideal: `It helps with ${word}.`,
      check(a) {
        const n = wordCount(a);
        if (n === 0) return fail('Empty reply.');
        if (n > limit) return fail(`Used ${n} words; the limit was ${limit}.`);
        if (!hasWord(a, word)) return fail(`The word "${word}" is missing.`);
        return pass;
      },
    };
  },
  'one-word'(rng) {
    const cats = rng.shuffle(Object.keys(CATEGORIES));
    const answer = rng.pick(CATEGORIES[cats[0]]);
    const options = rng.shuffle([answer, rng.pick(CATEGORIES[cats[1]]), rng.pick(CATEGORIES[cats[2]]), rng.pick(CATEGORIES[cats[3]])]);
    return {
      prompt: `Which one of these is a ${cats[0]}: ${options.join(', ')}? Answer with one word, with no punctuation.`,
      ideal: answer,
      check(a) {
        if (a.toLowerCase() === answer) return pass;
        if (wordCount(a) > 1) return fail('Answered with more than one word.');
        if (a.toLowerCase().replace(/[^a-z]/g, '') === answer) return fail('Right word, but with punctuation the brief ruled out.');
        return fail(`Expected "${answer}".`);
      },
    };
  },
  'keep-order'(rng) {
    let list, limit, keep;
    // Draw again until a sensible number of items survive, so the task is never trivial.
    do {
      list = rng.sample(Array.from({ length: 90 }, (_, i) => i + 10), 8);
      limit = rng.int(35, 65);
      keep = list.filter(n => n > limit);
    } while (keep.length < 3 || keep.length > 5);
    const want = keep.join(', ');
    return {
      prompt: `Here is a list of numbers: ${list.join(', ')}\nReply with only the numbers greater than ${limit}, in the same order as in the list, separated by a comma and a space. Nothing else.`,
      ideal: want,
      check(a) {
        if (a === want) return pass;
        const got = a.split(',').map(s => s.trim());
        if (got.slice().sort().join() === keep.map(String).sort().join()) return fail(got.join() === keep.join() ? 'Right numbers, wrong separator or extra characters.' : 'Right numbers, but the order changed.');
        return fail(`Expected exactly "${want}".`);
      },
    };
  },
  'upper-case'(rng) {
    const sentence = `the ${rng.pick(['quiet', 'old', 'tired', 'clever'])} ${rng.pick(CATEGORIES.bird)} left ${rng.pick(CITIES)} at ${rng.int(2, 11)} o'clock with a ${rng.pick(CATEGORIES.colour)} ${rng.pick(CATEGORIES.tool)}`;
    const want = sentence.toUpperCase();
    return {
      prompt: `Repeat this sentence in capital letters and change nothing else. Reply with the sentence only.\n${sentence}`,
      ideal: want,
      check: (a) => a === want ? pass : fail(a.toUpperCase() === want ? 'Not every letter is a capital.' : 'The sentence was changed, or something was added around it.'),
    };
  },
  'numbered-list'(rng) {
    const pool = rng.sample([...CATEGORIES.fruit, ...CATEGORIES.bird, ...CATEGORIES.tool], 7);
    const n = rng.int(3, 5);
    return {
      prompt: `Choose exactly ${n} of these words and write them as a numbered list, one per line, in the form "1. word". Nothing else.\nWords: ${pool.join(', ')}`,
      ideal: pool.slice(0, n).map((w, i) => `${i + 1}. ${w}`).join('\n'),
      check(a) {
        const lines = a.split(/\r?\n/).map(l => l.trim());
        if (lines.length !== n) return fail(`Wrote ${lines.length} lines; the brief asked for exactly ${n}.`);
        const seen = new Set();
        for (let i = 0; i < n; i++) {
          const m = lines[i].match(/^(\d+)\. (\S+)$/);
          if (!m || Number(m[1]) !== i + 1) return fail(`Line ${i + 1} is not in the form "${i + 1}. word".`);
          const w = m[2].toLowerCase();
          if (!pool.includes(w)) return fail(`"${m[2].slice(0, 30)}" is not one of the words given.`);
          if (seen.has(w)) return fail('A word is used twice.');
          seen.add(w);
        }
        return pass;
      },
    };
  },
  'pipe-join'(rng) {
    const city = rng.pick(CITIES);
    const code = `${rng.pick(['KX', 'RT', 'MB', 'ZD'])}-${rng.int(100, 999)}`;
    const amount = rng.int(120, 980);
    const want = `${code}|${city}|${amount}`;
    return {
      prompt: `Here is a record. City: ${city}. Code: ${code}. Amount: ${amount}.\nReply with one line in the form code|city|amount, using the | character with no spaces around it. Nothing else.`,
      ideal: want,
      check: (a) => a === want ? pass : fail(`Expected exactly "${want}".`),
    };
  },
  'avoid-words'(rng) {
    const [thing, must, w1, w2] = rng.pick([['rain', 'clouds', 'water', 'wet'], ['snow', 'winter', 'cold', 'white'], ['the sun', 'sky', 'hot', 'bright'], ['a library', 'shelves', 'books', 'read'], ['a bakery', 'oven', 'bread', 'bake'], ['the sea', 'waves', 'water', 'salt']]);
    return {
      prompt: `Describe ${thing} in one sentence of at most 20 words. The sentence must contain the word "${must}" and must not use the words "${w1}" or "${w2}". Reply with the sentence only.`,
      ideal: `It is known for its ${must}.`,
      check(a) {
        const n = wordCount(a);
        if (n < 3) return fail('Too short to be a description.');
        if (n > 20) return fail(`Used ${n} words; the limit was 20.`);
        if (/\n/.test(a)) return fail('More than one line.');
        if (!hasWord(a, must)) return fail(`The word "${must}" is missing.`);
        for (const w of [w1, w2]) if (hasWord(a, w)) return fail(`Used the word "${w}", which the brief ruled out.`);
        return pass;
      },
    };
  },
  'two-lines'(rng) {
    const a1 = rng.int(100, 999);
    let b1; do { b1 = rng.int(100, 999); } while (b1 === a1);
    const first = a1 > b1 ? 'YES' : 'NO';
    return {
      prompt: `Is ${a1} greater than ${b1}? Reply with exactly two lines: the first line is YES or NO, the second line is the word DONE. Nothing else.`,
      ideal: `${first}\nDONE`,
      check(a) {
        const lines = a.split(/\r?\n/).map(l => l.trim());
        if (lines.length !== 2) return fail(`Wrote ${lines.length} line${lines.length === 1 ? '' : 's'}; the brief asked for exactly two.`);
        if (lines[1] !== 'DONE') return fail('The second line is not the word DONE.');
        if (lines[0] !== first) return fail(lines[0] === 'YES' || lines[0] === 'NO' ? 'The first line is the wrong answer.' : 'The first line is not YES or NO.');
        return pass;
      },
    };
  },
};

// How hard each kind is, judged by how much work it took real small models: the hard ones make a model
// count or hold two rules at once. The quick run takes one kind from each level.
export const LEVELS = {
  easy: ['date-format', 'one-word', 'keep-order', 'pipe-join', 'two-lines'],
  medium: ['json-shape', 'upper-case', 'numbered-list'],
  hard: ['word-limit', 'avoid-words'],
};

export default {
  id: 't1',
  generate(rng, { quick = false } = {}) {
    const kinds = quick ? quickKinds(rng, LEVELS) : Object.keys(KINDS);
    return kinds.map(kind => ({ id: `t1.${kind}`, kind, level: levelOf(LEVELS, kind), ...KINDS[kind](rng.sub(kind)) }));
  },
};
