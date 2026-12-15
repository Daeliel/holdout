// Builds the report: one HTML file with everything inside it, so it opens with the network off.
// Everything a model or a server wrote goes through esc(): model text is shown, never run.
import { spawn } from 'node:child_process';
import { TRIALS, BASICS_LABEL, KIT_VERSION } from './scoring.mjs';
import { compareTables, tableTitle, COLUMNS, rowFigures, COMPARE_NOTE, LEGEND } from './compare.mjs';

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const modeOf = (result) => result.mode || (result.quick ? 'quick' : 'full');
export const modeLabel = (result) => modeOf(result) === 'quick' ? 'quick run (one easy, one medium and one hard item per trial; one app and one game)' : 'full run (every item)';
// The headline, in up to three lines. What code scored and what a person judged are kept apart, and the single
// Gauntlet score appears only when all eight trials have a score: an unjudged trial never counts towards anything.
export const JUDGE_HINT = 'To judge what the model made, run: node gauntlet.mjs judge';
export function byCodeLine(result) {
  const s = result.scores;
  if (s.by_code !== null && s.by_code !== undefined) return `Scored by code (T1-T5): ${s.by_code}`;
  if (s.by_code_partial) return `Scored by code (T1-T5): partial, ${s.by_code_partial.trials} of ${s.by_code_partial.of} trials, mean ${s.by_code_partial.mean}`;
  return 'Scored by code (T1-T5): nothing was measured';
}
export function eyesLine(result, { hint = true } = {}) {
  const s = result.scores;
  if (s.your_eyes !== null && s.your_eyes !== undefined) return `Your eyes (T6-T8): ${s.your_eyes}`;
  if (s.waiting) return `Your eyes (T6-T8): ${s.your_eyes_partial ? `${s.your_eyes_partial.trials} of ${s.your_eyes_partial.trials + s.waiting} judged so far` : 'not judged yet'}${hint ? `. ${JUDGE_HINT}` : ''}`;
  if (s.your_eyes_partial) return `Your eyes (T6-T8): partial, ${s.your_eyes_partial.trials} of ${s.your_eyes_partial.of} trials, mean ${s.your_eyes_partial.mean}`;
  return 'Your eyes (T6-T8): not run';
}
export function gauntletLine(result) {
  const g = result.scores.gauntlet;
  return g !== null && g !== undefined ? `Gauntlet score (${modeOf(result)} run): ${g}` : '';
}
// All of it on one line, for lists and for what an assistant passes on.
export function scoreLine(result) {
  return [byCodeLine(result), eyesLine(result, { hint: false }), gauntletLine(result)].filter(Boolean).join('. ') + '.';
}
const reading = (g) => g ? `${g.temperature_c} \u00B0C${g.clock_mhz !== null ? ` at ${g.clock_mhz} MHz` : ''}` : 'not available';
export function gpuLine(result) {
  const g = result.gpu;
  if (!g) return '';
  if (!g.start && !g.end) return 'Graphics card: temperature and clock speed could not be read on this machine.';
  const max = (g.end || g.start).clock_max_mhz;
  const d = g.during;
  const mid = d ? ` During the run it reached ${d.highest_temperature_c} \u00B0C at most${d.median_clock_mhz !== null ? `, and its clock was typically ${d.median_clock_mhz} MHz` : ''}.` : '';
  return `Graphics card: ${reading(g.start)} at the start, ${reading(g.end)} at the end${max ? ` (its clock can reach ${max} MHz)` : ''}.${mid} A hot card slows its own clock, and the model with it.`;
}
export function speedLine(speed) {
  if (speed.tokens_per_second === null) return 'Speed: not measured.';
  const parts = [`${speed.tokens_per_second} tokens a second`, `first token after ${speed.first_token_seconds} s`, `a typical answer took ${speed.seconds_per_answer} s`];
  let line = `Speed: ${parts.join(', ')}${speed.approx ? ' (token counts are estimates: the server did not report them)' : ''}.`;
  if (speed.thinking_share) line += ` About ${Math.round(speed.thinking_share * 100)}% of what the model wrote was thinking, which you wait for but never see in the answer.`;
  return `${line} Speed depends on your hardware and settings, and is never part of a score.`;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Items that ended without a finished answer. They are shown, counted, and kept out of right and wrong.
export function limitsLine(result) {
  const n = result.not_scored || {};
  const parts = [];
  if (n.ran_out_of_room) parts.push(`${plural(n.ran_out_of_room, 'item', 'items')} ran out of room (used the whole token allowance)`);
  if (n.hung) parts.push(`${plural(n.hung, 'item', 'items')} stopped as hung`);
  if (n.server_error) parts.push(`${plural(n.server_error, 'item', 'items')} lost to a server fault`);
  if (n.box_fault) parts.push(`${plural(n.box_fault, 'item', 'items')} lost because the box for running code failed`);
  if (!parts.length) return '';
  return `Not scored: ${parts.join('; ')}. These are left out of the right and wrong count, so the scores above cover only the items the model finished.`;
}
// The settings every model is run with. They belong on the scorecard so two cards can be checked against each other.
export function settingsLine(result) {
  const s = result.sampling, ctx = result.model.context_length;
  return `Settings: temperature ${s.temperature}, top_p ${s.top_p}, seed ${s.seed}, up to ${result.limits.token_allowance} tokens per answer, context length ${ctx ?? 'not reported by the engine'}.`;
}
export function tokensLine(result) {
  const t = result.tokens;
  if (!t || t.median_used === null) return '';
  return `Tokens per finished answer: typically ${t.median_used}, at most ${t.max_used}, of ${t.allowance} allowed${t.approx ? ' (estimates: the server did not report them)' : ''}.`;
}
// What to show where a trial has no number. Never an estimate.
export function trialLabel(t) {
  if (t.status === 'not supported') return '0 (not supported)';
  // Run, checked by code, and not yet looked at by a person: no number.
  if (t.waiting) return 'waiting for your eyes';
  if (t.auto) {
    const score = t.score ?? t.auto.percent;
    return t.auto.scored < t.auto.items ? `${score} (${t.auto.scored} of ${t.auto.items} items)` : String(score);
  }
  if (t.status === 'not measured') return 'not measured';
  return t.status === 'interrupted' ? 'interrupted' : 'not run';
}
// What to call the outcome of one item. For a picture prompt, an app or a game, what code checked is only whether
// the form is right, so it is worded as checks and never as pass or fail.
export function outcomeWord(it) {
  const word = it.outcome || (it.score === 1 ? 'pass' : it.score === 0 ? 'fail' : 'part');
  if (!it.eyes || it.score === null) return word;
  return it.score === 1 ? 'checks passed' : it.score === 0 ? 'checks failed' : 'some checks failed';
}

const CSS = `
:root{--bg:#0a0d12;--panel:#121722;--line:#232b3a;--text:#e8edf5;--dim:#8a96aa;--good:#00F0FF;--warn:#FF28D2}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:28px;margin:0 0 4px;letter-spacing:.02em}
h2{font-size:18px;margin:32px 0 12px}
.dim{color:var(--dim)} .warn{color:var(--warn)}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:16px;margin:16px 0}
.facts{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}
.facts dt{color:var(--dim)} .facts dd{margin:0;overflow-wrap:anywhere}
.row{display:grid;grid-template-columns:minmax(120px,200px) 1fr 170px;gap:12px;align-items:center;margin:10px 0}
.bar{height:14px;background:var(--line);border-radius:7px;overflow:hidden}
.bar i{display:block;height:100%;background:var(--good)}
h3{font-size:15px;margin:20px 0 8px}
.wide{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:8px}
table{border-collapse:collapse;font-size:13px;min-width:100%}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);white-space:nowrap;vertical-align:top;font-variant-numeric:tabular-nums}
tr:last-child td{border-bottom:0}
th{color:var(--dim);font-weight:normal}
td.who{white-space:normal;min-width:150px;max-width:220px;overflow-wrap:anywhere}
.legend{font-size:13px;margin:6px 0 0}
footer{margin-top:40px;padding-top:12px;border-top:1px solid var(--line);font-size:13px;color:var(--dim);overflow-wrap:anywhere}
.facts.sum{gap:8px 16px}
@media(max-width:700px){
.wide{overflow:visible;border:0}
table,tbody,tr,td{display:block;width:100%}
tr.head{display:none}
tr{border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:10px 0;background:var(--panel)}
td{border:0;padding:2px 0;white-space:normal;display:grid;grid-template-columns:84px 1fr;gap:8px}
td::before{content:attr(data-label);color:var(--dim)}
td.who{display:block;max-width:none;font-weight:600;margin-bottom:6px} td.who::before{content:none}
td.empty{display:none}
.facts{grid-template-columns:1fr} .facts dd{margin-bottom:6px}
}
.group{margin:14px 0 2px;font-size:14px} .group:first-child{margin-top:0}
.num{text-align:right;font-variant-numeric:tabular-nums}
.big{font-size:20px;margin:0 0 6px}
details{border-top:1px solid var(--line);padding:8px 0}
summary{cursor:pointer}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:10px;margin:6px 0;font:13px/1.45 ui-monospace,Consolas,monospace}
.tag{display:inline-block;min-width:44px;white-space:nowrap;margin-right:6px;font-variant-numeric:tabular-nums}
.pass{color:var(--good)} .fail{color:var(--warn)}
@media(max-width:560px){.row{grid-template-columns:1fr 70px}.row .bar{grid-column:1/-1;order:3}}
`;

// What the box could and could not block when this run's code was run. Said plainly, with its limit.
export function boxLine(result) {
  const b = result.code_box;
  if (!b || !b.allowed) return '';
  const how = (v) => v === 'blocked' ? 'blocked by Node' : 'held back only by the inner fence';
  return `Model-written code (T4) ran in a box. Files: ${how(b.files)}. Starting programs: ${how(b.programs)}. Network: ${how(b.network)}. This lowers the risk; it is not a guarantee.`;
}

function stepsBlock(steps) {
  const lines = [];
  steps.forEach((s, i) => {
    for (const c of s.calls) lines.push(`step ${i + 1}: the model called ${c.name}(${c.arguments})`);
    for (const x of s.results) lines.push(`        ${x.name} sent back ${x.content}`);
    if (!s.calls.length && s.text) lines.push(`step ${i + 1}: the model answered in words`);
  });
  return lines.length ? `<div class="dim">Tool calls</div><pre>${esc(lines.join('\n'))}</pre>` : '<div class="dim">Tool calls: none</div>';
}

// The side-by-side tables. On a wide screen each is a table that scrolls sideways if it has to; on a narrow one
// every model becomes a card with its scores listed under it, so nothing is ever cut off.
function compareBlock(others) {
  const tables = compareTables(others);
  if (!tables.some(g => g.rows.length > 1) && tables.length < 2) return '';
  const cols = [...TRIALS.map(t => t.id.toUpperCase()), ...COLUMNS];
  const td = (label, value) => `<td data-label="${esc(label)}"${value === '' ? ' class="empty"' : ''}>${esc(value)}</td>`;
  const body = tables.map(g => `<h3>${esc(tableTitle(g))}</h3>
<div class="wide"><table><tr class="head"><th>Model</th>${cols.map(h => `<th>${esc(h)}</th>`).join('')}</tr>
${g.rows.map(r => `<tr><td class="who">${esc(r.model)}${r.quantisation ? ` <span class="dim">${esc(r.quantisation)}</span>` : ''}<br><span class="dim">${esc(r.engine)}, ${esc(r.date)}${r.stopped ? ', stopped early' : ''}${r.not_scored ? `, ${esc(r.not_scored)} not scored` : ''}</span></td>${TRIALS.map(t => td(t.id.toUpperCase(), r.cells[t.id])).join('')}${rowFigures(r).map((v, i) => td(COLUMNS[i], v)).join('')}</tr>`).join('\n')}
</table></div>
<p class="dim legend">${esc(LEGEND)}</p>${g.rows.filter(r => r.note).map(r => `\n<p class="warn legend">Run note, ${esc(r.model)}: ${esc(r.note)}</p>`).join('')}`).join('\n');
  return `<h2>Your runs side by side</h2>\n<p class="dim">${esc(COMPARE_NOTE)}</p>\n${body}`;
}

function itemBlock(it) {
  const word = outcomeWord(it);
  const cls = word === 'pass' ? 'pass' : word === 'fail' ? 'fail' : word === 'part' ? '' : 'dim';
  return `<details><summary><span class="tag ${cls}">${esc(word)}</span> ${esc(it.kind)}${it.level ? ` <span class="dim">(${esc(it.level)})</span>` : ''} <span class="dim">- ${esc(it.why)}</span></summary>
<div class="dim">What was asked</div><pre>${esc(it.prompt)}</pre>
${it.steps ? stepsBlock(it.steps) : ''}
<div class="dim">What the model answered</div><pre>${esc((it.page && it.page.html) || it.cleaned || '(nothing)')}</pre>
${it.eyes ? `<div class="dim">Your eyes${it.eyes.ticks ? '' : ': not judged yet'}</div><pre>${esc(it.eyes.checklist.map((q, i) => `${it.eyes.ticks ? (it.eyes.ticks[i] ? '[yes]' : '[no] ') : '[   ]'} ${q}`).join('\n'))}</pre>${it.eyes.note ? `<div class="dim">Your note</div><pre>${esc(it.eyes.note)}</pre>` : ''}` : ''}
<div class="dim">${it.hit_limit ? `<span class="warn">limit reached: ${esc(it.hit_limit)}</span>, ` : ''}${esc(it.seconds)} s, ${esc(it.tokens.completion)} tokens${it.tokens.approx ? ' (estimate)' : ''}${it.tokens.thinking ? `, of which about ${esc(it.tokens.thinking)} thinking` : ''}</div></details>`;
}

// The lines under the score, each with its label, in the same shape as the block at the top of the report.
const afterLabel = (line) => line.replace(/^[^:]+: /, '');
export function summaryFacts(r) {
  const facts = [['Mode', `This was a ${modeLabel(r)}. Compare it only with other ${modeOf(r)} runs.`]];
  if (limitsLine(r)) facts.push(['Not scored', afterLabel(limitsLine(r)), true]);
  facts.push(['Speed', r.speed.tokens_per_second === null ? 'Not measured.' : afterLabel(speedLine(r.speed))]);
  if (tokensLine(r)) facts.push(['Tokens', afterLabel(tokensLine(r)).replace(/^./, c => c.toUpperCase())]);
  if (gpuLine(r)) facts.push(['Graphics card', afterLabel(gpuLine(r)).replace(/^./, c => c.toUpperCase())]);
  if (boxLine(r)) facts.push(['Safety', boxLine(r)]);
  if (r.note) facts.unshift(['Run note', r.note, true]);
  facts.push(['Note', 'These scores describe this model file, at this quantisation (how far the file was compressed), on this machine, with these settings. They are not comparable with any public leaderboard.']);
  return facts;
}

// others: every saved run, newest first, for the side-by-side tables. Left out, the report shows this run alone.
export function buildReport(result, others = []) {
  const r = result;
  const rows = TRIALS.map(t => {
    const tr = r.trials[t.id];
    const head = t.id === 't1' ? `<div class="dim group">${esc(BASICS_LABEL)}</div>\n` : t.id === 't4' ? '<div class="dim group">Beyond the basics, scored by code</div>\n' : t.id === 't6' ? '<div class="dim group">For your eyes: no score until you have judged them</div>\n' : '';
    const label = trialLabel(tr);
    // A bar is drawn only for a trial that has a score. One waiting for a person stays empty.
    const has = tr.auto && !tr.waiting;
    const width = has ? Math.max(0, Math.min(100, tr.score ?? tr.auto.percent)) : 0;
    return `${head}<div class="row"><div>${esc(t.id.toUpperCase())} ${esc(t.name)}</div><div class="bar"><i style="width:${width}%"></i></div><div class="num${has ? '' : ' dim'}">${esc(label)}</div></div>`;
  }).join('\n');
  const trialNotes = TRIALS.filter(t => r.trials[t.id].note).map(t => `<p class="dim">${esc(t.id.toUpperCase())}: ${esc(r.trials[t.id].note)}</p>`).join('\n');
  const detail = TRIALS.filter(t => r.trials[t.id].items.length).map(t =>
    `<h2>${esc(t.id.toUpperCase())} ${esc(t.name)}</h2>\n${r.trials[t.id].items.map(itemBlock).join('\n')}`).join('\n');
  const notes = [];
  if (r.stopped) notes.push(`<p class="warn">This run stopped early. ${esc(r.stopped)}</p>`);
  if (!r.default_seed) notes.push('<p class="dim">This run used its own seed, so its items differ from the standard set. Compare it only with runs that used the same seed.</p>');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Gauntlet: ${esc(r.model.name)}</title><style>${CSS}</style></head><body><main>
<h1>The Gauntlet</h1>
<div class="dim">Scorecard for one model, measured on this machine.</div>
<div class="panel"><dl class="facts">
<dt>Model</dt><dd>${esc(r.model.name)}${r.model.quantisation ? ` (${esc(r.model.quantisation)})` : ''}</dd>
<dt>Engine</dt><dd>${esc(r.engine.name)}${r.engine.version ? ` ${esc(r.engine.version)}` : ''}</dd>
<dt>Run</dt><dd>${esc(r.started.slice(0, 10))}, ${esc(modeLabel(r))}</dd>
<dt>Trials</dt><dd>trial set ${esc(r.trial_set)}, seed ${esc(r.seed)}, kit ${esc(r.kit_version)}</dd>
<dt>Settings</dt><dd>${esc(settingsLine(r).replace(/^Settings: /, '').replace(/\.$/, ''))}</dd>
</dl></div>
<div class="panel">
${rows}
${trialNotes}
</div>
<div class="panel">${gauntletLine(r) ? `<p class="big">${esc(gauntletLine(r))}</p>` : ''}
<p class="big">${esc(byCodeLine(r))}</p>
<p class="big">${esc(eyesLine(r))}</p>
${notes.join('\n')}
<dl class="facts sum">
${summaryFacts(r).map(([label, text, warn]) => `<dt>${esc(label)}</dt><dd${warn ? ' class="warn"' : ''}>${esc(text)}</dd>`).join('\n')}
</dl></div>
${detail}
${compareBlock(others)}
<footer>The Holdout &middot; github.com/Daeliel/holdout &middot; kit ${esc(KIT_VERSION)}</footer>
</main></body></html>
`;
}

export function openFile(file) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', file]]
    : process.platform === 'darwin' ? ['open', [file]] : ['xdg-open', [file]];
  try { const c = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }); c.on('error', () => {}); c.unref(); return true; } catch { return false; }
}
