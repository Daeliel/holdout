// Runs the trials against one model and builds the result record.
import { makeRng } from './rng.mjs';
import { stripThinking } from './text.mjs';
import { chat as realChat, contextLength as realContext, SAMPLING, LIMITS } from './engine.mjs';
import { TRIALS, KIT_VERSION, TRIAL_SET, DEFAULT_SEED, TOKEN_ALLOWANCE, CONTEXT_LENGTH, autoPart, overall, rescore, round1 } from './scoring.mjs';
import { safeModelName } from './store.mjs';
import t1 from './trials/t1.mjs';
import t2 from './trials/t2.mjs';
import t3 from './trials/t3.mjs';
import t4 from './trials/t4.mjs';
import t5 from './trials/t5.mjs';
import t6 from './trials/t6.mjs';
import t7 from './trials/t7.mjs';
import t8 from './trials/t8.mjs';
import { runFunction as realRunFunction } from './box.mjs';

export const BUILT = { t1, t2, t3, t4, t5, t6, t7, t8 };

const ERRORS = {
  stalled: (l, limit) => limit === 'ceiling'
    ? `Stopped after ${Math.round(l.ceilingMs / 60000)} minutes, the longest any single item may take.`
    : 'The model sent no output for a long time, so this item was stopped as hung. A slow answer that keeps coming is never stopped.',
  unreachable: () => 'The model server did not answer.',
  broken: () => 'The connection to the model server dropped part way through the answer.',
  malformed: () => 'The server sent a reply that could not be read.',
  http: () => 'The server refused the request.',
};

export function plan(seed, { quick = false, trialIds = null } = {}) {
  return Object.values(BUILT)
    .filter(t => !trialIds || trialIds.includes(t.id))
    .map(t => ({ trial: t, items: t.generate(makeRng(seed, t.id), { quick }) }));
}

// What the model used on the answers it finished: this is the evidence for how big the allowance needs to be.
function tokensOf(records, allowance) {
  const used = records.filter(r => r.outcome !== 'ran out of room' && !r.error && Number.isFinite(r.tokens.completion)).map(r => r.tokens.completion);
  return { allowance, median_used: median(used), max_used: used.length ? Math.max(...used) : null, answers: used.length, approx: records.some(r => r.tokens.approx) };
}
function notScored(records) {
  const n = (o) => records.filter(r => r.outcome === o).length;
  return { ran_out_of_room: n('ran out of room'), hung: n('hung'), server_error: n('server error'), box_fault: n('box fault') };
}

// A rough upper guess at the tokens in a prompt, for the room check before a run. Deliberately on the high side.
const roughTokens = (text) => Math.ceil(text.length / 3) + 64;

function median(list) { const s = list.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; }
// Speed is reported beside the scores and never mixed into them.
function speedOf(records) {
  const empty = { tokens_per_second: null, first_token_seconds: null, seconds_per_answer: null, thinking_share: null, approx: false, requests: 0 };
  const ok = records.filter(r => !r.error && r.first_token_seconds !== null && r.seconds > r.first_token_seconds);
  if (!ok.length) return empty;
  const tokens = ok.reduce((s, r) => s + r.tokens.completion, 0);
  const thinking = ok.reduce((s, r) => s + (r.tokens.thinking || 0), 0);
  const time = ok.reduce((s, r) => s + (r.seconds - r.first_token_seconds), 0);
  return {
    tokens_per_second: round1(tokens / time),
    first_token_seconds: Math.round(median(ok.map(r => r.first_token_seconds)) * 100) / 100,
    // The wait a person actually sits through for a typical answer, thinking included.
    seconds_per_answer: round1(median(ok.map(r => r.seconds))),
    // How much of what the model wrote was thinking that never reaches the answer.
    thinking_share: tokens ? Math.round(Math.min(1, thinking / tokens) * 100) / 100 : null,
    approx: ok.some(r => r.tokens.approx),
    requests: ok.length,
  };
}

// A short, unscored request before the run. It makes an engine that loads on demand load the model, with the
// context length the run needs, so that the first real item is not the one that pays for loading.
// No estimate is drawn from it: a toy question says little about how long the real items take.
const WARM_UP = 'A train leaves at 09:40 and arrives at 11:05. How many minutes does the trip take? Reply with the number only.';
async function warmUp(ask) {
  const r = await ask({ messages: [{ role: 'user', content: WARM_UP }], maxTokens: 2048 });
  return !r.error;
}

// Time left, from this run's own timings and nothing else. Items of one level tend to take alike, so an item
// still to come is expected to take what finished items of its level took, or the mean of all finished items
// where none of its level has finished yet. Before the first item has finished there is nothing to go on,
// and nothing is claimed.
export function secondsLeft(finished, pending) {
  if (!pending.length) return 0;
  if (!finished.length) return null;
  const mean = (list) => list.reduce((s, r) => s + r.seconds, 0) / list.length;
  const overall = mean(finished);
  const byLevel = {};
  for (const level of new Set(finished.map(r => r.level))) byLevel[level] = mean(finished.filter(r => r.level === level));
  return pending.reduce((s, p) => s + (byLevel[p.level] ?? overall), 0);
}

export async function runGauntlet({ engine, model, seed, quick = false, trialIds = null, limits = {}, onProgress = () => {}, onSave = () => {}, onStart = () => {}, onTrial = () => {}, chat = realChat, contextOf = realContext, readGpu = null, gpuEveryMs = 5000, warm = true, code = null, runFunction = realRunFunction, previous = null, note = null }) {
  const lim = { ...LIMITS, ...limits };
  const work = plan(seed, { quick, trialIds });
  const allowance = TOKEN_ALLOWANCE;
  // The allowance and the prompt must both fit in what the model was loaded with, or the server cuts answers
  // short for a reason that has nothing to do with the model. Better to say so before the run than to find out after.
  // Scenarios that offer tools send the tool descriptions and a few turns of conversation along with the prompt.
  const need = allowance + Math.max(...work.flatMap(w => w.items.map(i => roughTokens(i.prompt) + (i.play ? 1500 : 0))));
  // Ollama takes the context length with each request, so the kit asks for what it needs instead of stopping.
  // LM Studio fixes it when the model is loaded, so there the only honest move is to stop and say how to reload.
  const numCtx = engine.name === 'Ollama' ? Math.max(CONTEXT_LENGTH, Math.ceil(need / 1024) * 1024) : null;
  const context = numCtx ?? model.context_length ?? await contextOf(engine, model.id).catch(() => null);
  if (context !== null && context < need) throw Object.assign(new Error('The context length is too small for a run.'), { code: 'CONTEXT_TOO_SMALL', context, need });
  const ask = (extra) => chat({ base: engine.base, model: model.id, limits: lim, numCtx, ...extra });
  const total = work.reduce((s, w) => s + w.items.length, 0);
  const result = {
    schema: 1,
    kit_version: KIT_VERSION,
    trial_set: TRIAL_SET,
    seed,
    default_seed: seed === DEFAULT_SEED,
    quick,
    mode: quick ? 'quick' : 'full',
    // A remark from the person who ran it, in their own words, shown on the scorecard. For example that the model
    // did not fit on the graphics card, so its speed should not be set beside the others.
    note: note ? String(note).replace(/\s+/g, ' ').trim().slice(0, 400) : (previous && previous.note) || null,
    // Which trials this run was asked for, so that an interrupted run can be picked up exactly where it stopped.
    asked_trials: work.map(w => w.trial.id),
    // A resumed run keeps the time it first started, and with it its file name.
    started: previous ? previous.started : new Date().toISOString(),
    resumed: previous ? (previous.resumed || 0) + 1 : 0,
    finished: null,
    status: 'partial',
    stopped: null,
    engine: { name: engine.name, version: engine.version },
    model: { name: safeModelName(model.id), quantisation: model.quantisation ?? null, context_length: context, context_requested: numCtx },
    sampling: { ...SAMPLING },
    limits: { no_output_seconds: lim.stallMs / 1000, first_output_seconds: Math.max(lim.firstMs, lim.stallMs) / 1000, ceiling_seconds: lim.ceilingMs / 1000, token_allowance: allowance },
    limits_hit: [],
    not_scored: notScored([]),
    tokens: tokensOf([], allowance),
    trials: {},
    scores: overall({}),
    speed: speedOf([]),
    // Temperature and clock of the graphics card at both ends of the run. Only present when the person agreed.
    gpu: null,
    // What the box could and could not block on this machine, as measured before the person was asked. Null if no code was to be run.
    code_box: code ? { allowed: !!code.allowed, ...(code.protection || {}) } : null,
  };
  // While the run goes, the card is read every few seconds: the start and end alone miss a card that
  // heats up and slows down in the middle. Only two figures are kept from all the readings.
  const seen = [];
  let sampler = null, reading = false;
  if (readGpu) {
    result.gpu = { start: await readGpu().catch(() => null), end: null, during: null };
    sampler = setInterval(async () => {
      if (reading) return;
      reading = true;
      const g = await readGpu().catch(() => null);
      if (g) seen.push(g);
      reading = false;
    }, gpuEveryMs);
    if (sampler.unref) sampler.unref();
  }
  const warmed = warm ? await warmUp(ask).catch(() => false) : false;
  onStart({ numCtx, items: work.reduce((s, w) => s + w.items.length, 0), trials: work.length, warmed });
  for (const t of TRIALS) result.trials[t.id] = { name: t.name, status: 'not run', note: null, auto: null, eyes: null, score: null, waiting: false, items: [] };

  const all = [];
  let done = 0, unreachable = 0, hung = 0;
  // Answers already measured in the run being resumed. An item that hung or lost its server is asked again;
  // everything the model did answer is kept as it was, so nothing is measured twice.
  const kept = new Map();
  if (previous) for (const t of TRIALS) for (const it of (previous.trials[t.id] || { items: [] }).items) if (!it.error && it.outcome !== 'box fault') kept.set(it.id, it);
  // What is still to be asked, for working out the time left after each item.
  let pending = work.flatMap(w => w.items.map(i => ({ trial: w.trial.id, level: i.level ?? null })));
  outer:
  for (const [at, { trial, items }] of work.entries()) {
    const slot = result.trials[trial.id];
    // Model-written code runs only after a yes, and only if the box passed its own test on this machine.
    if (trial.runsCode && !(code && code.allowed)) {
      slot.status = 'not run';
      slot.note = (code && code.why) || 'Model-written code was not allowed to run, so this trial was skipped.';
      done += items.length; pending = pending.filter(p => p.trial !== trial.id);
      onTrial({ trial: trial.id, slot });
      continue;
    }
    slot.status = 'running';
    if (trial.prepare) {
      const ready = await trial.prepare({ ask: (extra) => ask({ maxTokens: allowance, ...extra }) });
      if (ready.unsupported) {
        // A missing ability is a real result: the trial scores 0 and says why, instead of looking like it was never tried.
        slot.status = 'not supported';
        slot.note = ready.unsupported;
        slot.auto = { points: 0, max: TRIALS.find(t => t.id === trial.id).autoMax, percent: 0, scored: 0, items: 0 };
        done += items.length; pending = pending.filter(p => p.trial !== trial.id);
        onTrial({ trial: trial.id, slot });
        continue;
      }
    }
    for (const item of items) {
      if (kept.has(item.id) && kept.get(item.id).prompt === item.prompt) {
        const old = kept.get(item.id);
        slot.items.push(old); all.push(old); done++; pending.shift();
        if (old.hit_limit) result.limits_hit.push({ id: old.id, limit: old.hit_limit });
        continue;
      }
      // A plain item is one question and one answer. A scenario with tools is a short conversation the item plays itself.
      const game = item.play ? await item.play((extra) => ask({ maxTokens: allowance, ...extra })) : null;
      const r = game ? game.r : await ask({ messages: [{ role: 'user', content: item.prompt }], maxTokens: allowance });
      const { answer, thinking } = stripThinking(game ? game.answer : r.content);
      // An item is only right or wrong if the model got to finish it. A limit or a server fault ends the item
      // unscored: limits catch broken models, they do not grade.
      let verdict, outcome;
      if (r.error) { verdict = { score: null, why: `${ERRORS[r.error](lim, r.limit)} Not counted as right or wrong.` }; outcome = r.error === 'stalled' ? 'hung' : 'server error'; }
      else if (r.finish === 'length') {
        outcome = 'ran out of room';
        verdict = { score: null, why: `Ran out of room: the model used its whole allowance of ${allowance} tokens ${answer ? 'and its answer was cut off' : 'before it began its answer'}. Not counted as right or wrong.` };
      }
      else if (game) verdict = game.grade();
      else if (!answer) verdict = { score: 0, why: 'Empty answer.' };
      else verdict = await item.check(answer, { runFunction });
      if (!outcome) outcome = verdict.outcome || (verdict.score === 1 ? 'pass' : verdict.score === 0 ? 'fail' : 'part');
      const record = {
        id: item.id, trial: trial.id, kind: item.kind, level: item.level ?? null,
        prompt: item.prompt,
        // For an app or a game, the answer kept for showing is the document alone, without the code fence
        // around it. What the model sent, fence and all, stays in "raw".
        raw: r.content, cleaned: verdict.page && verdict.page.html ? verdict.page.html : answer,
        ...(game ? { steps: game.steps } : {}),
        // An app or a game: the document as the model wrote it, and any outside address found in it. It is only
        // ever shown to a person inside the judge page's sandboxed frame.
        ...(verdict.page ? { page: verdict.page } : {}),
        // What a person is asked to look at. The ticks are filled in by the judge page.
        ...(item.eyes ? { eyes: { checklist: item.eyes, ticks: null } } : {}),
        outcome, score: verdict.score === null ? null : round1(verdict.score * 100) / 100, why: verdict.why,
        error: r.error,
        // Which limit ended this item, if any: the token cap (same for everyone) or the hang watchdog.
        hit_limit: r.error === 'stalled' ? (r.limit === 'ceiling' ? 'time ceiling' : 'no output') : (r.finish === 'length' ? 'tokens' : null),
        max_tokens: allowance,
        seconds: Math.round(r.timing.total * 100) / 100,
        first_token_seconds: r.timing.first, first_answer_seconds: r.timing.firstAnswer,
        tokens: { prompt: r.usage.prompt, completion: r.usage.completion, thinking: r.usage.reasoning ?? Math.ceil((r.reasoning.length + thinking.length) / 4), approx: r.usage.approx },
      };
      slot.items.push(record); all.push(record); done++; pending.shift();
      if (record.hit_limit) result.limits_hit.push({ id: record.id, limit: record.hit_limit });
      result.speed = speedOf(all);
      result.not_scored = notScored(all);
      result.tokens = tokensOf(all, allowance);
      onSave(result);
      const left = secondsLeft(all, pending);
      onProgress({ trial: trial.id, name: slot.name, trialIndex: at + 1, trialCount: work.length, index: slot.items.length, of: items.length, record, done, total, secondsLeft: left });
      unreachable = r.error === 'unreachable' ? unreachable + 1 : 0;
      hung = r.error === 'stalled' ? hung + 1 : 0;
      // Two hangs in a row: the model or server is stuck. Waiting out every remaining item would take hours and measure nothing.
      if (hung >= 2) { result.stopped = 'The model stopped producing output on two items in a row.'; slot.status = 'interrupted'; break outer; }
      // Three in a row means the server is gone, not that the model is slow. Stop and keep what was measured.
      if (unreachable >= 3) { result.stopped = 'The model server stopped answering.'; slot.status = 'interrupted'; break outer; }
    }
    slot.auto = autoPart(trial.id, slot.items.map(i => i.score));
    // Every item hit a limit or a fault: the trial ran, but there is nothing to put a number on.
    slot.status = slot.auto ? 'done' : 'not measured';
    rescore(result);
    onTrial({ trial: trial.id, slot });
  }
  for (const t of TRIALS) if (result.trials[t.id].status === 'running') result.trials[t.id].status = 'interrupted';
  rescore(result);
  // Where the engine can say what the model is really loaded with, that is what goes on the scorecard,
  // so a request for more room that the engine did not honour would show.
  if (result.model.context_length === null || numCtx !== null) {
    const reported = await contextOf(engine, model.id).catch(() => null);
    if (reported !== null) result.model.context_length = reported;
  }
  if (readGpu) {
    clearInterval(sampler);
    result.gpu.end = await readGpu().catch(() => null);
    const clocks = seen.map(g => g.clock_mhz).filter(Number.isFinite);
    result.gpu.during = seen.length ? { readings: seen.length, every_seconds: gpuEveryMs / 1000, median_clock_mhz: median(clocks), highest_temperature_c: Math.max(...seen.map(g => g.temperature_c)) } : null;
  }
  result.finished = new Date().toISOString();
  if (!result.stopped) result.status = 'complete';
  onSave(result);
  return result;
}
