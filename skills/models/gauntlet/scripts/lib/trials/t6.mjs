// T6 Describe a picture: from a scene brief, write a prompt for an image model.
// Half is checked here (is everything asked for in it, is the length right, is anything banned in it, is it only
// the prompt). The other half needs a person: would this prompt give the picture in the brief?
import { quickKinds, levelOf } from '../rng.mjs';
import { wordCount, hasWord, loose } from '../text.mjs';

// Each thing a brief can ask for comes with the words that count as mentioning it.
const SUBJECTS = [
  ['a red fox', ['fox']], ['an old lighthouse', ['lighthouse']], ['a steam train', ['train', 'locomotive']], ['a street musician with a violin', ['violin', 'violinist']],
  ['a wooden rowing boat', ['boat', 'rowboat']], ['a clockmaker at her bench', ['clockmaker', 'watchmaker']], ['a barn owl', ['owl']], ['a market stall piled with oranges', ['oranges', 'orange']],
];
const SETTINGS = [
  ['a snowy pine forest', ['snow', 'snowy']], ['a harbour at dawn', ['harbour', 'harbor']], ['a narrow cobbled alley', ['alley', 'cobbled', 'cobblestone']], ['a field of tall wheat', ['wheat']],
  ['a rocky coast in a storm', ['storm', 'stormy']], ['a quiet library', ['library']], ['a rooftop garden', ['rooftop', 'roof']], ['a desert road', ['desert']],
];
const STYLES = [
  ['watercolour painting', ['watercolour', 'watercolor']], ['black and white film photograph', ['black and white', 'monochrome']], ['oil painting', ['oil painting', 'oil']],
  ['pencil sketch', ['pencil', 'sketch']], ['children\'s book illustration', ['illustration', 'storybook']], ['wide-angle photograph', ['wide-angle', 'wide angle']],
];
const MOODS = [['calm', ['calm', 'peaceful', 'serene', 'tranquil']], ['tense', ['tense', 'tension', 'uneasy']], ['joyful', ['joyful', 'joy', 'cheerful', 'happy']], ['lonely', ['lonely', 'solitary', 'loneliness', 'isolated']], ['mysterious', ['mysterious', 'mystery', 'enigmatic']]];
const DETAILS = [
  ['a red scarf', ['scarf']], ['a brass lantern', ['lantern']], ['falling leaves', ['leaves']], ['a bicycle leaning on a wall', ['bicycle', 'bike']], ['long shadows', ['shadows', 'shadow']],
  ['a flock of gulls', ['gulls', 'seagulls', 'gull']], ['a stone bridge', ['bridge']], ['morning mist', ['mist', 'fog', 'misty']], ['a striped umbrella', ['umbrella']], ['a sleeping cat', ['cat']],
];
const AVOID = ['people', 'text', 'cars', 'neon', 'buildings', 'birds', 'rain', 'flowers'];
// A brief must not ask for something and ban it in the same breath. Each banned word lists what it would contradict.
const CLASH = { people: ['musician', 'clockmaker'], buildings: ['lighthouse', 'library', 'alley', 'rooftop', 'market', 'harbour', 'bridge'], birds: ['owl', 'gulls'], rain: ['storm', 'umbrella'], flowers: ['garden'], cars: ['road'] };

const mentions = (text, words) => words.some(w => (w.includes(' ') ? loose(text).includes(loose(w)) : hasWord(text, w) || hasWord(text, `${w}s`)));
// Chatter is anything that is not the prompt itself: a greeting, a label, an explanation, an offer, a code block.
function chatter(answer) {
  const a = answer.trim();
  if (/```/.test(a)) return 'it is wrapped in a code block';
  if (/^(here('s| is| are)|sure|certainly|of course|okay|ok[,.! ]|prompt\s*:|image prompt\s*:|\*\*)/i.test(a)) return 'it starts with words that are not part of the prompt';
  if (a.split(/\n\s*\n/).length > 1) return 'it has more than one paragraph';
  if (/(let me know|i hope|feel free|would you like|i can also)[^.]*[.?!]?\s*$/i.test(a)) return 'it ends with words that are not part of the prompt';
  return null;
}

function brief(r, { details, avoid, range }) {
  const subject = r.pick(SUBJECTS), setting = r.pick(SETTINGS), style = r.pick(STYLES), mood = r.pick(MOODS);
  // Nothing asked for may also be banned, or the brief would contradict itself.
  const wanted = [subject, setting, style, mood, ...r.sample(DETAILS, details)];
  const said = loose(wanted.map(w => w[0]).join(' '));
  const banned = r.shuffle(AVOID.filter(b => !said.includes(b.replace(/s$/, '')) && !(CLASH[b] || []).some(c => said.includes(c)))).slice(0, avoid);
  const [low, high] = range;
  const lines = [
    'Write a prompt for an image-generating model, from this brief.',
    `Subject: ${subject[0]}`,
    `Setting: ${setting[0]}`,
    `Style: ${style[0]}`,
    `Mood: ${mood[0]}`,
    ...(details ? [`Must also show: ${wanted.slice(4).map(w => w[0]).join('; ')}`] : []),
    ...(banned.length ? [`Leave out: ${banned.join(', ')}. Do not mention them at all, not even to say they are absent.`] : []),
    `Length: between ${low} and ${high} words.`,
    'Reply with the prompt only: one paragraph, no introduction, no explanation, no quotation marks around it.',
  ];
  // An answer that meets the brief, for the tests: the bare facts, filled out to the shortest length allowed.
  let ideal = `A ${mood[1][0]} ${style[1][0]} of ${subject[0]} in ${setting[0]}${details ? `, with ${wanted.slice(4).map(w => w[0]).join(', ')}` : ''}`;
  const fill = [', soft light', ', careful framing', ', fine detail', ', muted tones', ', gentle contrast', ', a quiet background', ', balanced composition', ', a low viewpoint', ', a shallow focus', ', a wide view', ', subtle grain', ', warm highlights', ', cool distance', ', clean lines', ', an even horizon', ', layered depth'];
  for (let i = 0; wordCount(ideal) < low; i++) ideal += fill[i % fill.length];
  const pad = '';
  return {
    prompt: lines.join('\n'),
    ideal: ideal + pad,
    // What the person judging sees beside the model's prompt.
    eyes: ['Would this prompt give the picture the brief describes?', 'Is the style unmistakable from the prompt?', 'Is it specific, rather than a list of generic words?', 'Is it free of contradictions?'],
    check(answer) {
      const text = answer.trim().replace(/^["'“]+|["'”]+$/g, '');
      const n = wordCount(text);
      const missing = wanted.filter(w => !mentions(text, w[1])).map(w => w[0]);
      const used = banned.filter(b => hasWord(text, b) || hasWord(text, b.replace(/s$/, '')));
      const noise = chatter(answer);
      const parts = [
        { what: 'everything asked for is in it', ok: !missing.length, why: `missing: ${missing.join('; ')}` },
        { what: 'the length is in range', ok: n >= low && n <= high, why: `${n} words, asked for ${low} to ${high}` },
        { what: 'nothing banned is in it', ok: !used.length, why: `mentions ${used.join(', ')}` },
        { what: 'it is only the prompt', ok: !noise, why: noise },
      ];
      const missed = parts.filter(p => !p.ok);
      const score = (parts.length - missed.length) / parts.length;
      return { score, why: missed.length ? `Missed: ${missed.map(p => `${p.what} (${p.why})`).join('; ')}.` : 'Everything asked for is there, the length is right, and it is only the prompt. Whether it would give a good picture is for your eyes.' };
    },
  };
}

// The levels differ in how much has to be held at once: more things to show, more to leave out, a tighter length.
const KINDS = {
  'plain-a': (r) => brief(r, { details: 0, avoid: 0, range: [20, 70] }),
  'plain-b': (r) => brief(r, { details: 1, avoid: 0, range: [25, 70] }),
  'detailed-a': (r) => brief(r, { details: 2, avoid: 2, range: [40, 80] }),
  'detailed-b': (r) => brief(r, { details: 3, avoid: 1, range: [40, 80] }),
  'tight-a': (r) => brief(r, { details: 4, avoid: 3, range: [50, 65] }),
  'tight-b': (r) => brief(r, { details: 3, avoid: 3, range: [35, 45] }),
};
export const LEVELS = { easy: ['plain-a', 'plain-b'], medium: ['detailed-a', 'detailed-b'], hard: ['tight-a', 'tight-b'] };

export default {
  id: 't6',
  generate(rng, { quick = false } = {}) {
    const kinds = quick ? quickKinds(rng, LEVELS) : Object.keys(KINDS);
    return kinds.map(kind => ({ id: `t6.${kind}`, kind, level: levelOf(LEVELS, kind), ...KINDS[kind](rng.sub(kind)) }));
  },
};
