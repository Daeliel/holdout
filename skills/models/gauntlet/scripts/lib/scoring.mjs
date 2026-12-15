// The eight trials, their weights and the overall figures. Weights live here and nowhere else,
// so they can change with the trial-set number.
export const KIT_VERSION = '0.10.0';
// Bump TRIAL_SET whenever a generator or a check changes: runs from different trial sets are not directly comparable.
export const TRIAL_SET = 1;
export const DEFAULT_SEED = 20261219;
// The most tokens one answer may use, thinking included. It is the same for every model and machine, and it
// only exists to stop a model that never finishes: an answer it cuts off is left out of the count, not marked wrong.
export const TOKEN_ALLOWANCE = 12288;
// The context length a run is designed for: room for the allowance and the longest prompt. Every model should be
// loaded with this, so that settings match from one scorecard to the next.
export const CONTEXT_LENGTH = 16384;
export const QUICK_ITEMS = 3;

export const TRIALS = [
  { id: 't1', name: 'Follow the brief', autoMax: 100, eyesMax: 0, basics: true },
  { id: 't2', name: 'Think it through', autoMax: 100, eyesMax: 0, basics: true },
  { id: 't3', name: 'Read and report', autoMax: 100, eyesMax: 0, basics: true },
  { id: 't4', name: 'Write a script', autoMax: 100, eyesMax: 0 },
  { id: 't5', name: 'Use a tool', autoMax: 100, eyesMax: 0 },
  { id: 't6', name: 'Describe a picture', autoMax: 50, eyesMax: 50 },
  { id: 't7', name: 'Build an app', autoMax: 40, eyesMax: 60 },
  { id: 't8', name: 'Build a game', autoMax: 40, eyesMax: 60 },
];
// T1 to T3 are the floor, not the contest: they are labelled so on every scorecard.
export const BASICS_LABEL = 'Basics: every model worth keeping should pass these';
export const WEIGHTS = { t1: 1, t2: 1, t3: 1, t4: 1, t5: 1, t6: 1, t7: 1, t8: 1 };

export const round1 = (n) => Math.round(n * 10) / 10;

// The automatic part of a trial, from its item scores (each 0 to 1, or null for an item that was not scored).
// Only scored items count, and how many that was travels with the number so it is never read without it.
export function autoPart(trialId, itemScores) {
  const t = TRIALS.find(x => x.id === trialId);
  const scored = itemScores.filter(s => s !== null && s !== undefined);
  if (!scored.length) return null;
  const mean = scored.reduce((a, b) => a + b, 0) / scored.length;
  return { points: round1(mean * t.autoMax), max: t.autoMax, percent: round1(mean * 100), scored: scored.length, items: itemScores.length };
}

// The "your eyes" part of a trial, from the ticks a person gave each answer in the judge page.
// It is a number only when every scored answer of the trial has been judged; until then it is null,
// and the trial shows "waiting for your eyes".
export function eyesPart(trialId, items) {
  const t = TRIALS.find(x => x.id === trialId);
  if (!t.eyesMax) return null;
  const judged = items.filter(i => i.eyes && Array.isArray(i.eyes.ticks));
  const needed = items.filter(i => i.eyes && i.score !== null);
  if (!needed.length || judged.length < needed.length) return null;
  const mean = needed.reduce((s, i) => s + i.eyes.ticks.filter(Boolean).length / i.eyes.checklist.length, 0) / needed.length;
  return { points: round1(mean * t.eyesMax), max: t.eyesMax, percent: round1(mean * 100), judged: needed.length };
}

// Two kinds of trial. T1 to T5 are scored by code alone. T6 to T8 have no score until a person has looked:
// what code can check about a picture prompt, an app or a game (is the file whole, are the ids there) says
// nothing about whether it is any good, so on its own it is shown as "checks passed" and never as a score.
export const CODE_TRIALS = TRIALS.filter(t => !t.eyesMax);
export const EYES_TRIALS = TRIALS.filter(t => t.eyesMax);

// One trial's score out of 100, or null if it has none yet.
export function trialScore(t, slot) {
  if (!slot || !slot.auto) return null;
  if (!t.eyesMax) return slot.auto.percent;
  return slot.eyes ? round1(slot.auto.points + slot.eyes.points) : null;
}
// A trial that was run and now waits for a person.
export const waiting = (t, slot) => !!(t.eyesMax && slot && slot.auto && !slot.eyes);

function part(group, trials) {
  const scores = group.map(t => [t, trialScore(t, trials[t.id])]).filter(x => x[1] !== null);
  if (!scores.length) return { score: null, partial: null };
  const weight = scores.reduce((sum, [t]) => sum + WEIGHTS[t.id], 0);
  const mean = round1(scores.reduce((sum, [t, v]) => sum + WEIGHTS[t.id] * v, 0) / weight);
  return scores.length === group.length ? { score: mean, partial: null } : { score: null, partial: { mean, trials: scores.length, of: group.length } };
}

// The headline figures.
//   by_code     T1 to T5, when all five were measured; otherwise by_code_partial says how many and their mean
//   your_eyes   T6 to T8, when all three were run and judged; otherwise your_eyes_partial, or nothing at all
//   waiting     how many of T6 to T8 were run and are waiting for a person
//   gauntlet    all eight, and only when all eight have a score. An unjudged trial never counts.
export function overall(trials) {
  const code = part(CODE_TRIALS, trials), eyes = part(EYES_TRIALS, trials);
  const all = part(TRIALS, trials);
  return {
    by_code: code.score, by_code_partial: code.partial,
    your_eyes: eyes.score, your_eyes_partial: eyes.partial,
    waiting: EYES_TRIALS.filter(t => waiting(t, trials[t.id])).length,
    gauntlet: all.score,
  };
}

// Works every score in a result out again from its items and ticks. Used after a run, after judging,
// and when an older result file is read, so that one rule applies to everything on screen.
export function rescore(result) {
  for (const t of TRIALS) {
    const slot = result.trials[t.id];
    if (!slot) continue;
    slot.score = trialScore(t, slot);
    slot.waiting = waiting(t, slot);
  }
  result.scores = overall(result.trials);
  return result;
}
