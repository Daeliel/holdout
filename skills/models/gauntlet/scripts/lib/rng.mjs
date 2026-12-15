// Seeded random numbers. Every trial item comes from here and never from Math.random,
// so the same Gauntlet version and seed always give exactly the same trials.

// xmur3: turns any text into a 32-bit starting value.
function hash(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

// Each label gets its own stream, so adding an item to one trial never shifts the items of another.
export function makeRng(seed, label = '') {
  let a = hash(`${seed}:${label}`);
  // mulberry32
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  const shuffle = (list) => {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  return {
    next, int, shuffle,
    pick: (list) => list[int(0, list.length - 1)],
    sample: (list, n) => shuffle(list).slice(0, n),
    bool: (p = 0.5) => next() < p,
    sub: (name) => makeRng(seed, `${label}/${name}`),
  };
}

// The quick run asks one easy, one medium and one hard item per trial. Which kind stands for each level is drawn
// from the seed, on its own stream so that it never disturbs the values the kinds themselves draw.
export function quickKinds(rng, levels) {
  const r = rng.sub('quick');
  return ['easy', 'medium', 'hard'].map(level => r.pick(levels[level]));
}
export const levelOf = (levels, kind) => Object.keys(levels).find(l => levels[l].includes(kind)) || null;
