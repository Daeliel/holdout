#!/usr/bin/env node
// The Gauntlet: run a model you own through the same set of trials, on your own machine.
// No dependencies beyond Node.js 18 or newer. MIT License.
//
//   node gauntlet.mjs                 find servers, list models, ask which one, run, open the report
//   node gauntlet.mjs run --model <name> [--url <base>] [--full] [--trials t1,t3] [--seed <n> | --fresh]
//   node gauntlet.mjs report          rebuild and open the report of the latest run
//   node gauntlet.mjs list            past runs
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import { detect, probe, normaliseBase, isLocal } from './lib/engine.mjs';
import { runGauntlet, BUILT } from './lib/runner.mjs';
import { DEFAULT_SEED, KIT_VERSION, TRIAL_SET, TRIALS, BASICS_LABEL, TOKEN_ALLOWANCE } from './lib/scoring.mjs';
import { readGpu } from './lib/gpu.mjs';
import { selfTest, describeProtection } from './lib/box.mjs';
import { compareText } from './lib/compare.mjs';
import { startJudge, judgeItems } from './lib/judge.mjs';
import { saveResult, saveReport, saveShare, listResults, saveState, readState, logFile, home, safeModelName, setBatch } from './lib/store.mjs';
import { shareText, shareHtml } from './lib/share.mjs';
import { buildReport, openFile, scoreLine, speedLine, limitsLine, settingsLine, tokensLine, gpuLine, boxLine, eyesLine, byCodeLine, gauntletLine, outcomeWord, modeOf, modeLabel, trialLabel } from './lib/report.mjs';

// With --json the only thing printed is one JSON object at the end, for an assistant to read. Its "say" field is
// the sentence to pass on to the person.
let jsonMode = false;
const say = (line = '') => { if (!jsonMode) process.stdout.write(`${line}\n`); };
const answer = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);
// Stops a command with a plain message. Thrown instead of calling process.exit(), which can cut output short on Windows.
class Stop extends Error {}
const stop = (message) => { throw new Stop(message); };

const FLAGS = new Set(['quick', 'full', 'fresh', 'no-open', 'allow-remote', 'gpu-stats', 'no-gpu-stats', 'run-code', 'no-code', 'json', 'background', 'resume', 'share', 'help']);
const VALUES = new Set(['model', 'url', 'trials', 'seed', 'timeout', 'ceiling', 'note', 'batch']);
function parseArgs(argv) {
  const opt = {}; const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const [key, inline] = a.slice(2).split(/=(.*)/s);
    if (FLAGS.has(key)) opt[key] = true;
    else if (VALUES.has(key)) {
      const v = inline !== undefined ? inline : argv[++i];
      if (v === undefined) stop(`--${key} needs a value. Run "node gauntlet.mjs help" to see the options.`);
      opt[key] = v;
    } else stop(`Unknown option --${key}. Run "node gauntlet.mjs help" to see the options.`);
  }
  return { opt, pos };
}

const HELP = `The Gauntlet ${KIT_VERSION} (trial set ${TRIAL_SET})

  node gauntlet.mjs                  find your model servers, ask which model, run, open the report
  node gauntlet.mjs run --model <name>
  node gauntlet.mjs report           rebuild and open the report of the latest run
  node gauntlet.mjs report --share   also write a small scorecard with the scores only, safe to post
  node gauntlet.mjs compare          your runs side by side, in tables that can honestly be compared
  node gauntlet.mjs judge            look at what the model made for T6 to T8 and tick the checklists
                                     (the latest run; add --model <name> for the latest run of one model)
  node gauntlet.mjs list             past runs

Options for run:
  --model <name>    the model to test; part of the name is enough
  --url <address>   a model server that is not LM Studio or Ollama on their usual ports
  --full            every item of every trial. Without it you get the quick run: one easy, one medium
                    and one hard item per trial, the same for every model. Quick and full results are
                    never compared with each other
  --trials t1,t3    only these trials
  --run-code        say yes in advance to running the model's code in the box (trial T4).
                    Without it you are asked once, after the box has been tested on this machine
  --no-code         say no in advance; T4 is then marked "not run"
  --seed <n>        repeat one exact set of items
  --fresh           a new random set of items
  --timeout <s>     seconds a model may send nothing, at the start of an answer or part way through,
                    before the item is given up as hung (default 180). A slow answer that keeps
                    coming is never stopped. Raise it if your server shows nothing while a model thinks
  --ceiling <min>   the longest any one item may take, in minutes (default 30). Raise it for a model
                    that is very slow on your machine but does keep writing
  --gpu-stats       also note the graphics card's temperature and clock speed: at the start, at the end,
                    and every few seconds in between (the highest temperature and the typical clock are
                    kept). A hot card slows down, so this helps explain a slow run. Off unless you ask;
                    nothing else about your hardware is read or saved
  --resume          carry on with your last run that was interrupted, keeping what it had measured
  --note "<text>"   a remark of your own to print on the scorecard, for example that the model
                    did not fit on your graphics card
  --batch <name>    keep this run with others in a folder of its own. Give the same --batch to
                    compare, judge, report and list to work on that set and nothing else
  --no-open         do not open the report in the browser
  --allow-remote    allow a server on another machine; your prompts will leave this one

For assistants that run the Gauntlet for someone (see the skill):
  --json            print one JSON object at the end and nothing else; its "say" field is for the person
  --background      start the run and return at once; follow it with: node gauntlet.mjs status --json
  node gauntlet.mjs status            what the current or latest run is doing
  node gauntlet.mjs models            which models could be tested right now
  node gauntlet.mjs box               what the box for model-written code blocks on this machine

Everything stays on this machine.`;

const NO_SERVER = `No model server answered on this machine.
  LM Studio: open it, go to the Developer tab and switch the server on (or run: lms server start).
  Ollama: start the Ollama app (or run: ollama serve).
  Anything else: pass its address, for example --url http://127.0.0.1:8080
Then run this again. Nothing was downloaded or changed.`;

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => rl.question(question, a => { rl.close(); resolve(a.trim()); }));
}

async function findEngines(opt) {
  if (!opt.url) {
    const found = await detect();
    if (!found.length) stop(NO_SERVER);
    return found;
  }
  let base;
  try { base = normaliseBase(opt.url); } catch { stop(`"${opt.url}" is not an address I can use. It should look like http://127.0.0.1:8080`); }
  if (!isLocal(base)) {
    if (!opt['allow-remote']) stop('That address is on another machine, so your prompts and the answers would leave this one.\nIf that is what you want, add --allow-remote.');
    say('Warning: this server is on another machine. Prompts and answers will travel over the network to it.');
  }
  const engine = await probe(base, 5000);
  if (!engine) stop('No model server answered at that address. Check that it is running and that the address and port are right.');
  return [engine];
}

function chooseByName(choices, name) {
  const exact = choices.filter(c => c.model.id.toLowerCase() === name.toLowerCase());
  const hits = exact.length ? exact : choices.filter(c => c.model.id.toLowerCase().includes(name.toLowerCase()));
  const listing = (cs) => cs.map(c => `  ${c.model.id}  (${c.engine.name})`).join('\n');
  if (!hits.length) stop(`No model matches "${name}". These are available:\n${listing(choices)}`);
  if (hits.length > 1) stop(`"${name}" matches more than one model. Use a longer part of the name:\n${listing(hits)}`);
  return hits[0];
}

async function chooseModel(engines, opt) {
  const choices = engines.flatMap(engine => engine.models.map(model => ({ engine, model })));
  if (!choices.length) {
    stop(`${engines.map(e => e.name).join(' and ')} answered, but no model is available.\n  LM Studio: load a model in the app (or run: lms load <model>).\n  Ollama: run: ollama list, to see what you have.\nThe Gauntlet does not download models.`);
  }
  if (opt.model) return chooseByName(choices, opt.model);
  if (!process.stdin.isTTY) stop(`Say which model to test with --model <name>. These are available:\n${choices.map(c => `  ${c.model.id}  (${c.engine.name})`).join('\n')}`);
  say('Models on this machine:');
  choices.forEach((c, i) => say(`  ${i + 1}. ${c.model.id}  (${c.engine.name})`));
  const a = await ask(`Which one should run the Gauntlet? [1-${choices.length}, Enter for 1] `);
  const n = a === '' ? 1 : Number(a);
  if (Number.isInteger(n) && n >= 1 && n <= choices.length) return choices[n - 1];
  return chooseByName(choices, a);
}

function chooseSeed(opt) {
  if (opt.fresh && opt.seed !== undefined) stop('Use --seed or --fresh, not both.');
  if (opt.fresh) return crypto.randomInt(1, 2 ** 31);
  if (opt.seed === undefined) return DEFAULT_SEED;
  const n = Number(opt.seed);
  if (!Number.isSafeInteger(n) || n < 0) stop('--seed needs a whole number, for example --seed 12345');
  return n;
}

// Reading the graphics card says something about the person's machine, so it only happens when they ask for it.
// It is a flag and not a question, because a plain run asks one question (which model) and then goes.
function mayReadGpu(opt) {
  if (opt['gpu-stats'] && opt['no-gpu-stats']) stop('Use --gpu-stats or --no-gpu-stats, not both.');
  return !!opt['gpu-stats'];
}

// Trial T4 runs code a model wrote. Nothing of the kind happens without a yes, and the yes is asked for only after
// the box has been tried on this machine, so the person is told what was really blocked here and not what should be.
async function codeConsent(opt, willRunCode) {
  if (!willRunCode) return null;
  if (opt['run-code'] && opt['no-code']) stop('Use --run-code or --no-code, not both.');
  if (opt['no-code']) return { allowed: false, protection: null, why: 'You said no to running model-written code (--no-code), so this trial was skipped.' };
  const protection = await selfTest();
  if (protection.level === 'none') return { allowed: false, protection, why: 'The box for running model-written code did not pass its own test on this machine, so no code was run.' };
  const weak = protection.level === 'inner only';
  const tty = process.stdin.isTTY;
  // With no permission model in this Node, a flag alone is not enough: the person has to read the warning and type the word.
  if (weak && !(opt['run-code'] && tty)) {
    return { allowed: false, protection, why: `This Node${protection.node ? ` (version ${protection.node})` : ''} cannot fence in model-written code properly, so T4 was not run. Update to Node 22 or newer for real protection. To run it anyway, start the Gauntlet yourself in a terminal with --run-code and type yes when asked.` };
  }
  if (opt['run-code'] && !weak) return { allowed: true, protection, why: null };
  if (!tty) return { allowed: false, protection, why: 'Nobody was there to say yes to running model-written code, so T4 was skipped. Add --run-code to allow it, or --no-code to skip it on purpose.' };
  say();
  say('One trial (T4 Write a script) asks the model to write small JavaScript functions, and the Gauntlet runs them to test them.');
  say('That code runs in a box. This is what the box blocked when it was tested on this machine just now:');
  say(describeProtection(protection));
  if (weak) {
    const a = await ask('Type the word yes to run the model\'s code with only this weaker protection, or press Enter to skip T4: ');
    return a.toLowerCase() === 'yes' ? { allowed: true, protection, why: null } : { allowed: false, protection, why: 'You chose not to run model-written code, so this trial was skipped.' };
  }
  const a = await ask('Run the model\'s code in the box? Saying no skips T4. [y/N] ');
  return /^y(es)?$/i.test(a) ? { allowed: true, protection, why: null } : { allowed: false, protection, why: 'You said no to running model-written code, so this trial was skipped.' };
}

function minutesLeft(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return 'estimate after the first item';
  if (seconds < 90) return 'about a minute left';
  return `about ${Math.round(seconds / 60)} min left`;
}

function scorecard(result) {
  say();
  say(`Scorecard: ${result.model.name} (${result.engine.name}), ${modeLabel(result)}, seed ${result.seed}`);
  for (const t of TRIALS) {
    if (t.id === 't1') say(`  ${BASICS_LABEL}`);
    if (t.id === 't4') say('  Beyond the basics, scored by code');
    if (t.id === 't6') say('  For your eyes: no score until you have judged them');
    say(`    ${t.id.toUpperCase()} ${t.name.padEnd(20)} ${trialLabel(result.trials[t.id])}`);
  }
  for (const t of TRIALS) if (result.trials[t.id].note) say(`  ${t.id.toUpperCase()}: ${result.trials[t.id].note}`);
  if (gauntletLine(result)) say(`  ${gauntletLine(result)}`);
  say(`  ${byCodeLine(result)}`);
  say(`  ${eyesLine(result)}`);
  say(`  This was a ${modeOf(result)} run. Compare it only with other ${modeOf(result)} runs.`);
  say(`  ${speedLine(result.speed)}`);
  if (limitsLine(result)) say(`  ${limitsLine(result)}`);
  if (tokensLine(result)) say(`  ${tokensLine(result)}`);
  if (gpuLine(result)) say(`  ${gpuLine(result)}`);
  if (boxLine(result)) say(`  ${boxLine(result)}`);
  if (result.note) say(`  Run note: ${result.note}`);
  say(`  ${settingsLine(result)}`);
}

// Starts the same run again as a separate process that outlives this command, so that an assistant whose
// commands time out after a minute or two can start a run that takes twenty and ask about it later.
function startInBackground() {
  const args = process.argv.slice(2).filter(a => a !== '--background');
  if (!args.includes('--json')) args.push('--json');
  if (!args.includes('--no-open')) args.push('--no-open');
  fs.mkdirSync(home(), { recursive: true });
  const log = fs.openSync(logFile(), 'w');
  saveState({ state: 'starting', started: new Date().toISOString(), pid: null, say: 'The run is starting.' });
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...args], { detached: true, stdio: ['ignore', log, log], windowsHide: true });
  child.unref();
  jsonMode = true;
  answer({ ok: true, state: 'starting', say: 'The Gauntlet is starting in the background. Ask for the status in a minute: it will say how far the run is and about how long is left.' });
}

function describeState(s) {
  if (!s) return { ok: true, state: 'none', say: 'No run has been started yet.' };
  let alive = true;
  if (s.pid && (s.state === 'starting' || s.state === 'running')) { try { process.kill(s.pid, 0); } catch { alive = false; } }
  if (!alive) return { ...s, ok: false, state: 'stopped', say: `The run stopped without finishing${s.done ? `, after ${s.done} of ${s.total} items` : ''}. What it measured up to then is saved. Start it again to get a full result.` };
  return { ok: s.state !== 'failed', ...s };
}

function status(opt) {
  const s = describeState(readState());
  if (opt.json) { jsonMode = true; const { pid, ...rest } = s; return answer(rest); }
  say(s.say);
  if (s.result_file) say(`Result file: ${s.result_file}`);
  if (s.report_file) say(`Report:      ${s.report_file}`);
}

async function run(opt) {
  if (opt.background) return startInBackground();
  let trialIds = opt.trials ? opt.trials.toLowerCase().split(',').map(s => s.trim()).filter(Boolean) : null;
  if (trialIds) {
    const unknown = trialIds.filter(t => !TRIALS.some(x => x.id === t));
    if (unknown.length) stop(`Unknown trial: ${unknown.join(', ')}. Trials are t1 to t8.`);
    const unbuilt = trialIds.filter(t => !BUILT[t]);
    if (unbuilt.length) stop(`Not built yet: ${unbuilt.join(', ')}. Available now: ${Object.keys(BUILT).join(', ')}.`);
  }
  const timeout = opt.timeout === undefined ? 180 : Number(opt.timeout);
  if (!Number.isFinite(timeout) || timeout < 5) stop('--timeout needs a number of seconds, 5 or more.');
  const ceiling = opt.ceiling === undefined ? null : Number(opt.ceiling);
  if (ceiling !== null && (!Number.isFinite(ceiling) || ceiling < 1)) stop('--ceiling needs a number of minutes, 1 or more.');
  if (opt.quick && opt.full) stop('Use --quick or --full, not both. Quick is what you get when you say neither.');
  // Resuming: the last run that did not finish, with the model, mode, seed and trials it had.
  let previous = null;
  if (opt.resume) {
    // With a model named, that model's interrupted run is the one meant, even if another run stopped more recently.
    const open = listResults().filter(x => x.result.status !== 'complete' && x.result.asked_trials);
    const last = (opt.model && open.find(x => x.result.model && x.result.model.name === safeModelName(opt.model))) || open[0];
    if (!last) stop('There is no interrupted run to carry on with. Start a new one with: node gauntlet.mjs');
    previous = last.result;
    if (opt.seed !== undefined || opt.fresh || opt.full || opt.trials) stop('--resume carries on with the run exactly as it was, so it cannot be combined with --seed, --fresh, --full or --trials.');
    opt.model = opt.model || previous.model.name;
  }
  const quick = previous ? previous.mode === 'quick' : !opt.full;
  const seed = previous ? previous.seed : chooseSeed(opt);
  const { engine, model } = await chooseModel(await findEngines(opt), opt);
  if (previous && safeModelName(model.id) !== previous.model.name) stop(`The interrupted run was on ${previous.model.name}, and that model is not the one chosen now. Load it again, or start a new run.`);
  if (previous) trialIds = previous.asked_trials;
  const gpu = mayReadGpu(opt);
  const code = await codeConsent(opt, Object.values(BUILT).some(t => t.runsCode && (!trialIds || trialIds.includes(t.id))));

  say(`Running the Gauntlet on ${model.id} (${engine.name}). ${quick ? 'Quick run: one easy, one medium and one hard item per trial. Add --full for every item.' : 'Full run: every item.'} Seed ${seed}.`);
  say(previous ? `Carrying on with the run of ${previous.started.slice(0, 16).replace('T', ' ')}. Answers it already has are kept.` : 'Press Ctrl+C to stop. What has been measured so far is saved after every item, and --resume carries on from there.');
  say('Warming up: one short question that is not scored, to load the model and time it...');
  let file = null, lastTrial = null;
  const state = { state: 'running', started: new Date().toISOString(), pid: process.pid, model: model.id, mode: quick ? 'quick' : 'full', done: 0, total: null, say: `The run on ${model.id} is warming up.` };
  saveState(state);
  const result = await runGauntlet({
    engine, model, seed, quick, trialIds, limits: { stallMs: timeout * 1000, firstMs: timeout * 1000, ...(ceiling ? { ceilingMs: ceiling * 60000 } : {}) }, readGpu: gpu ? readGpu : null, code, previous, note: opt.note || null,
    onSave: (r) => { file = saveResult(r); },
    onStart: (s) => {
      state.total = s.items;
      state.say = `The run on ${model.id} has started: ${s.items} items. An estimate of the time left comes after the first item.`;
      saveState(state);
      if (s.numCtx) say(`Ollama: every request asks for a context length of ${s.numCtx} tokens, so that an answer of up to ${TOKEN_ALLOWANCE} tokens fits. Ollama may reload the model for this, and it uses more memory than Ollama's default.`);
      say(`${s.items} items in ${s.trials} ${s.trials === 1 ? 'trial' : 'trials'}. An estimate of the time left appears after the first item.`);
    },
    onTrial: (t) => {
      if (t.slot.note) { say(); say(`${t.trial.toUpperCase()} ${t.slot.name}: ${trialLabel(t.slot)}. ${t.slot.note}`); lastTrial = t.trial; }
      else say(`  ${t.trial.toUpperCase()} done: ${trialLabel(t.slot)}`);
    },
    onProgress: (p) => {
      Object.assign(state, { done: p.done, total: p.total, trial: p.trial, result_file: file, say: `The run on ${model.id} is at ${p.trial.toUpperCase()} ${p.name}: ${p.done} of ${p.total} items done, ${p.done < p.total ? minutesLeft(p.secondsLeft) : 'finishing'}.` });
      saveState(state);
      if (p.trial !== lastTrial) { say(); say(`${p.trial.toUpperCase()} ${p.name} (trial ${p.trialIndex} of ${p.trialCount})`); lastTrial = p.trial; }
      const used = Number.isFinite(p.record.tokens.completion) ? `${String(p.record.tokens.completion).padStart(5)} tokens` : '';
      say(`  ${String(p.index).padStart(2)}/${p.of}  ${outcomeWord(p.record).padEnd(18)}  ${p.record.kind.padEnd(18)} ${String(p.record.seconds).padStart(6)} s  ${used}   ${p.done < p.total ? minutesLeft(p.secondsLeft) : 'done'}`);
    },
  }).catch((e) => {
    if (e.code !== 'CONTEXT_TOO_SMALL') throw e;
    stop(`This model is loaded with a context length of ${e.context} tokens, and a run needs at least ${e.need}.
The context length is how much text the model can hold at once: the question plus its whole answer, thinking included.
What to do: load the model again with a context length of 16384 or more, then run this again.
  LM Studio: pick the model, set "Context Length" in the load settings, and reload it (or run: lms load <model> -c 16384).`);
  });
  scorecard(result);
  if (result.stopped) say(`\nThe run stopped early: ${result.stopped} Check the server, then run again.`);
  const report = saveReport(result, buildReport(result, listResults().map(x => x.result)));
  say();
  say(`Result file: ${file}`);
  say(`Report:      ${report}`);
  if (!opt['no-open'] && !jsonMode && process.stdout.isTTY) openFile(report);
  if (result.stopped) process.exitCode = 1;
  const summary = {
    ok: !result.stopped, state: result.stopped ? 'stopped' : 'done',
    say: `${result.stopped ? `The run stopped early: ${result.stopped} ` : ''}${result.model.name}, ${modeLabel(result)}. ${TRIALS.map(t => `${t.id.toUpperCase()} ${t.name}: ${trialLabel(result.trials[t.id])}`).join('; ')}. ${scoreLine(result)} ${limitsLine(result)}`.trim(),
    model: result.model.name, engine: result.engine.name, mode: modeOf(result), seed: result.seed,
    trials: Object.fromEntries(TRIALS.map(t => [t.id, { name: t.name, shown: trialLabel(result.trials[t.id]), note: result.trials[t.id].note }])),
    scores: result.scores, needs_judging: result.scores.waiting > 0, not_scored: result.not_scored, speed: speedLine(result.speed),
    // An assistant that is itself the model under test was answering its person while the trials ran.
    speed_note: 'If the assistant reporting this is the same model that was tested, the speed above is lower than the model\'s real speed, because it was also busy with this conversation.',
    result_file: file, report_file: report,
  };
  saveState({ ...state, ...summary, pid: null, finished: new Date().toISOString() });
  if (jsonMode) answer(summary);
}

function report(opt) {
  const runs = listResults();
  if (!runs.length) stop('No runs yet. Start one with: node gauntlet.mjs');
  const { result } = runs[0];
  const file = saveReport(result, buildReport(result, runs.map(x => x.result)));
  say(`Report: ${file}`);
  if (opt.share) {
    const card = saveShare(result, shareHtml(result), shareText(result));
    say();
    say(shareText(result));
    say();
    say(`Scorecard to share: ${card.html}`);
    say(`As plain text:      ${card.text}`);
    say('It holds the scores and settings only: no questions, no answers, no speed and nothing about your machine.');
  }
  if (!opt['no-open'] && process.stdout.isTTY) openFile(file);
}

// Opens the judge page for the latest run that has something to look at, and waits until the person is done.
async function judge(opt) {
  const all = listResults();
  // The latest run with something to look at, or with --model the latest such run of that model.
  const runs = opt.model ? all.filter(x => x.result.model.name.toLowerCase().includes(String(opt.model).toLowerCase())) : all;
  if (opt.model && !runs.length) stop(`No run of a model matching "${opt.model}". Your runs: ${[...new Set(all.map(x => x.result.model.name))].join(', ') || 'none yet'}.`);
  const pick = runs.find(x => judgeItems(x.result).length);
  if (!pick) stop(runs.length ? 'None of your runs has anything to judge yet. T6, T7 and T8 are the trials that need your eyes.' : 'No runs yet. Start one with: node gauntlet.mjs');
  const result = pick.result;
  const others = () => listResults().map(x => x.result);
  let report = null;
  const j = await startJudge(result, { onSave: (r) => { saveResult(r); report = saveReport(r, buildReport(r, others())); } });
  const intro = `Judging ${result.model.name}, the run of ${result.started.slice(0, 16).replace('T', ' ')}: ${judgeItems(result).length} answers to look at.`;
  const how = 'The page works only on this machine and only while this command is running. Apps and games run in your browser, each in a sandboxed frame that cannot reach the network or your files.';
  if (jsonMode) answer({ ok: true, state: 'judging', url: j.url, say: `${intro} Open this address in a browser on this machine: ${j.url} ${how}` });
  say(intro);
  say(`Open this address in your browser:\n  ${j.url}`);
  say(how);
  say('Press Ctrl+C to stop without finishing. Ticks you saved are kept.');
  if (!opt['no-open'] && !jsonMode && process.stdout.isTTY) openFile(j.url);
  process.once('SIGINT', () => j.close());
  const why = await j.done;
  say();
  say(why === 'finished' ? 'Judging finished.' : why === 'idle' ? 'The judge page was left alone for hours and has closed.' : 'The judge page has closed.');
  if (gauntletLine(result)) say(gauntletLine(result));
  say(byCodeLine(result));
  say(eyesLine(result));
  if (report) say(`Report: ${report}`);
}

// For assistants: which models could be tested right now.
async function models(opt) {
  const engines = await findEngines(opt);
  const found = engines.flatMap(e => e.models.map(m => ({ model: m.id, engine: e.name })));
  const text = found.length
    ? `Models you can test now:\n${found.map(m => `  ${m.model}  (${m.engine})`).join('\n')}`
    : `${engines.map(e => e.name).join(' and ')} answered, but no model is available. Load one in LM Studio, or check "ollama list". The Gauntlet does not download models.`;
  if (jsonMode) return answer({ ok: found.length > 0, say: text, models: found });
  say(text);
}

// For assistants and the curious: what the box for model-written code blocks on this machine, measured now.
async function box() {
  const p = await selfTest();
  const text = `Trial T4 runs small JavaScript functions that the model writes. They run in a box. Tested on this machine just now:\n${describeProtection(p)}`;
  if (jsonMode) return answer({ ok: p.level !== 'none', say: text, protection: p, flag_is_enough: p.level !== 'none' && p.level !== 'inner only' });
  say(text);
}

function list() {
  const runs = listResults();
  if (!runs.length) { say('No runs yet. Start one with: node gauntlet.mjs'); return; }
  for (const { result: r } of runs) {
    say(`${r.started.slice(0, 16).replace('T', ' ')}  ${r.model.name}  (${r.engine.name})  ${modeOf(r)}  seed ${r.seed}  ${scoreLine(r)}`);
  }
}

async function main() {
  const { opt, pos } = parseArgs(process.argv.slice(2));
  const cmd = pos[0] || (opt.help ? 'help' : 'run');
  if (cmd === 'help' || opt.help) return say(HELP);
  if (cmd === 'version') return say(`${KIT_VERSION} (trial set ${TRIAL_SET})`);
  if (opt.json) jsonMode = true;
  if (opt.batch !== undefined) { try { setBatch(opt.batch); } catch { stop('--batch needs a short name made of letters, digits and hyphens, for example --batch batch-2026-12-15'); } }
  if (cmd === 'run') return run(opt);
  if (cmd === 'status') return status(opt);
  if (cmd === 'models') return models(opt);
  if (cmd === 'box') return box();
  if (cmd === 'report') return report(opt);
  if (cmd === 'list') return list();
  if (cmd === 'compare') return say(compareText(listResults().map(x => x.result)));
  if (cmd === 'judge') return judge(opt);
  stop(`Unknown command "${cmd}". Run "node gauntlet.mjs help" to see what there is.`);
}

main().catch(e => {
  const message = e instanceof Stop ? e.message : `Something went wrong inside the Gauntlet: ${e && e.message}\nPlease report this, with the command you ran.`;
  if (jsonMode) {
    answer({ ok: false, state: 'failed', say: message });
    // A background run has nobody watching its output, so the reason is left where "status" will find it.
    const s = readState();
    if (s && s.pid === process.pid || (s && s.state === 'starting')) saveState({ ...s, state: 'failed', pid: null, say: message });
  } else process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
