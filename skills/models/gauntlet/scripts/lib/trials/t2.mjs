// T2 Think it through: problems whose answers are worked out by code from the generated numbers.
import { quickKinds, levelOf } from '../rng.mjs';
import { FIRST } from '../pools.mjs';
import { iso, addDays, weekday, longDate, WEEKDAYS, numbersIn, hasWord } from '../text.mjs';

const FORMATS = {
  int: 'a whole number, digits only',
  date: 'a date in the form YYYY-MM-DD',
  name: 'one name',
  weekday: 'a day of the week',
};
const tail = (type) => `\nYou may show your working. Finish with a final line in the form "ANSWER: <answer>", where the answer is ${FORMATS[type]}.`;

// The last line that starts with ANSWER: is the model's answer. Bold marks and backticks around it are ignored.
export function answerLine(text) {
  // This trial measures the reasoning, so dressing on the answer line is forgiven: markdown marks, and the
  // maths wrappers small models like to add, as in "$$ \text{ANSWER: 158} $$" or "\boxed{ANSWER: 158}".
  const lines = String(text).split(/\r?\n/).map(l => l.replace(/\\[a-zA-Z]+\s*\{/g, '').replace(/[*_`#>{}$\\]/g, '').trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^answer\s*[:：]\s*(.*)$/i);
    if (m) return m[1].trim();
  }
  return null;
}

function checker(type, key, others = []) {
  return (a) => {
    const got = answerLine(a);
    if (got === null) return { score: 0, why: 'No final line starting with "ANSWER:".' };
    let right;
    if (type === 'int') right = numbersIn(got)[0] === key;
    else if (type === 'date') right = (got.match(/\d{4}-\d{2}-\d{2}/) || [])[0] === key;
    // A reply that names several candidates has not chosen one.
    else right = hasWord(got, key) && !others.some(o => hasWord(got, o));
    return right ? { score: 1, why: 'Correct.' } : { score: 0, why: `Answered "${got.slice(0, 60)}"; the computed answer is ${key}.` };
  };
}
const item = (type, key, prompt, others) => ({ prompt: prompt + tail(type), ideal: `Working it out.\nANSWER: ${key}`, check: checker(type, key, others) });

const KINDS = {
  shop(rng) {
    const [a, p, b, q, v] = [rng.int(3, 12), rng.int(4, 19), rng.int(2, 9), rng.int(11, 35), rng.int(5, 20)];
    return item('int', a * p + b * q - v,
      `A shop sells ${a} notebooks at ${p} euros each and ${b} bags at ${q} euros each to one customer, who also uses a voucher worth ${v} euros. How many euros does the customer pay?`);
  },
  leftover(rng) {
    const [k, g] = [rng.int(6, 14), rng.int(11, 39)];
    const n = rng.int(150, 420);
    return item('int', (n - g) % k,
      `A farm picks ${n} melons. It gives ${g} away, then packs the rest into crates that hold ${k} melons each, filling as many crates as it can. How many melons are left over?`);
  },
  'date-add'(rng) {
    const start = iso(rng.int(2027, 2028), rng.int(1, 12), rng.int(1, 28));
    const n = rng.int(20, 200);
    return item('date', addDays(start, n), `A parcel is posted on ${longDate(start)} and arrives exactly ${n} days later. On what date does it arrive?`);
  },
  weekday(rng) {
    const start = iso(rng.int(2027, 2028), rng.int(1, 12), rng.int(1, 28));
    const n = rng.int(10, 90);
    const key = weekday(addDays(start, n));
    return item('weekday', key, `${longDate(start)} is a ${weekday(start)}. What day of the week is it ${n} days later?`, WEEKDAYS.filter(d => d !== key));
  },
  duration(rng) {
    const [h1, m1, h2, m2] = [rng.int(17, 23), rng.int(0, 59), rng.int(1, 9), rng.int(0, 59)];
    const t = (h, m) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    return item('int', (24 * 60 - (h1 * 60 + m1)) + h2 * 60 + m2,
      `A night train leaves at ${t(h1, m1)} and arrives at ${t(h2, m2)} the next morning. How many minutes does the journey take?`);
  },
  speed(rng) {
    const [s, t] = [rng.int(20, 40) * 10, rng.int(20, 90)];
    const km = (s * t / 1000).toFixed(3).replace(/\.?0+$/, '');
    return item('int', s, `A cyclist rides ${km} km in ${t} minutes at a steady speed. What is the speed in metres per minute?`);
  },
  tank(rng) {
    const [missing, rate] = [rng.int(20, 80), rng.pick([125, 200, 250, 500])];
    const have = rng.int(10, 60);
    return item('int', missing * 1000 / rate,
      `A tank holds ${have + missing} litres and already contains ${have} litres. A pump adds ${rate} millilitres every second. How many seconds does it take to fill the tank?`);
  },
  ordering(rng) {
    const order = rng.sample(FIRST, 5); // tallest first
    const facts = rng.shuffle([0, 1, 2, 3].map(i => rng.bool() ? `${order[i]} is taller than ${order[i + 1]}.` : `${order[i + 1]} is shorter than ${order[i]}.`));
    const [label, index] = rng.pick([['the tallest', 0], ['the shortest', 4], ['the second tallest', 1], ['the second shortest', 3]]);
    return item('name', order[index], `${facts.join(' ')} Who is ${label}?`, order.filter(n => n !== order[index]));
  },
  'think-number'(rng) {
    const [x, m, d] = [rng.int(6, 40), rng.int(2, 7), rng.int(2, 6)];
    let a = rng.int(3, 30);
    while ((x * m + a) % d !== 0) a++;
    return item('int', x, `I think of a whole number. I multiply it by ${m}, add ${a}, then divide by ${d}, and the result is ${(x * m + a) / d}. What number did I think of?`);
  },
  ages(rng) {
    const [n1, n2] = rng.sample(FIRST, 2);
    const [b, d, k] = [rng.int(8, 40), rng.int(2, 15), rng.int(3, 12)];
    return item('int', b, `${n1} is ${d} years older than ${n2}. In ${k} years their ages will add up to ${2 * b + d + 2 * k}. How old is ${n2} now?`);
  },
};

// Levels follow the number of steps and how easy it is to slip: calendar and clock problems are the hard ones.
export const LEVELS = {
  easy: ['ordering', 'ages', 'tank'],
  medium: ['shop', 'leftover', 'speed'],
  hard: ['date-add', 'weekday', 'duration', 'think-number'],
};

export default {
  id: 't2',
  generate(rng, { quick = false } = {}) {
    const kinds = quick ? quickKinds(rng, LEVELS) : Object.keys(KINDS);
    return kinds.map(kind => ({ id: `t2.${kind}`, kind, level: levelOf(LEVELS, kind), ...KINDS[kind](rng.sub(kind)) }));
  },
};
