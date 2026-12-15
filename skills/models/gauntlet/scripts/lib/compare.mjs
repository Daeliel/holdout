// Puts runs side by side, and only runs that can honestly stand side by side.
// A table holds runs of one mode, one trial set and one seed: the same items, asked the same way.
// Within a table, a complete Gauntlet score and a partial mean sit in different columns.
import { TRIALS, DEFAULT_SEED, rescore } from './scoring.mjs';

const modeOf = (r) => r.mode || (r.quick ? 'quick' : 'full');

// A trial that was not run shows as a dash, so the numbers stand out. The legend under each table says so.
export const NOT_RUN = '-';
export const WAITING = 'waiting';
export const LEGEND = '"-" means the trial was not run. "waiting" means it was run and is waiting for your eyes: it has no score until you judge it.';
function cell(t) {
  if (!t) return NOT_RUN;
  if (t.status === 'not supported') return '0 (not supported)';
  if (t.waiting) return WAITING;
  if (t.auto) { const score = t.score ?? t.auto.percent; return t.auto.scored < t.auto.items ? `${score} (${t.auto.scored}/${t.auto.items})` : String(score); }
  return t.status === 'interrupted' ? 'interrupted' : t.status === 'not measured' ? 'not measured' : NOT_RUN;
}

const measured = (r) => TRIALS.filter(t => r.trials[t.id] && r.trials[t.id].auto).length;
// One figure, or a partial mean with its count, or nothing.
const figure = (score, partial) => (score !== null && score !== undefined ? String(score) : partial ? `${partial.mean} (${partial.trials} of ${partial.of})` : '');

// results: newest first, as listResults() gives them. Each model, file and engine gets one row per table:
// the run that measured the most trials, and among equals the newest. So a later run of one trial alone
// does not push a fuller run out of the table.
export function compareTables(results) {
  const groups = new Map();
  const fullest = results.map((r, i) => [r, i]).sort((a, b) => measured(b[0]) - measured(a[0]) || a[1] - b[1]).map(x => x[0]);
  for (const one of fullest) {
    const r = rescore(one);
    if (!TRIALS.some(t => r.trials[t.id] && r.trials[t.id].auto)) continue; // nothing was measured
    const key = `${modeOf(r)}|${r.trial_set}|${r.seed}`;
    if (!groups.has(key)) groups.set(key, { mode: modeOf(r), trial_set: r.trial_set, seed: r.seed, standard: r.seed === DEFAULT_SEED, rows: new Map() });
    const g = groups.get(key);
    const who = `${r.model.name}|${r.model.quantisation ?? ''}|${r.engine.name}`;
    if (g.rows.has(who)) continue;
    g.rows.set(who, {
      model: r.model.name, quantisation: r.model.quantisation ?? null, engine: r.engine.name, date: String(r.started).slice(0, 10),
      cells: Object.fromEntries(TRIALS.map(t => [t.id, cell(r.trials[t.id])])),
      by_code: figure(r.scores.by_code, r.scores.by_code_partial),
      your_eyes: r.scores.waiting ? WAITING : figure(r.scores.your_eyes, r.scores.your_eyes_partial),
      gauntlet: r.scores.gauntlet === null || r.scores.gauntlet === undefined ? '' : String(r.scores.gauntlet),
      not_scored: Object.values(r.not_scored || {}).reduce((a, b) => a + b, 0),
      stopped: !!r.stopped, note: r.note || null,
    });
  }
  return [...groups.values()]
    .map(g => ({ ...g, rows: [...g.rows.values()].sort((a, b) => a.model.localeCompare(b.model)) }))
    // Standard items first, quick before full, newest trial set first.
    .sort((a, b) => Number(b.standard) - Number(a.standard) || b.trial_set - a.trial_set || (a.mode === b.mode ? 0 : a.mode === 'quick' ? -1 : 1) || a.seed - b.seed);
}

export function tableTitle(g) {
  const items = g.standard ? 'the standard items' : `seed ${g.seed}, not the standard items`;
  return `${g.mode === 'quick' ? 'Quick runs' : 'Full runs'}: ${items}, trial set ${g.trial_set}`;
}
export const COLUMNS = ['By code', 'Your eyes', 'Gauntlet'];
export const rowFigures = (r) => [r.by_code, r.your_eyes, r.gauntlet];
export const COMPARE_NOTE = 'Only runs in the same table can be compared. Quick and full runs, different seeds and different trial sets ask different items, so they get tables of their own. "By code" covers T1 to T5 and "Your eyes" covers T6 to T8. "Gauntlet" is filled only when all eight trials have a score.';

// Plain text, for the terminal.
export function compareText(results) {
  const tables = compareTables(results);
  if (!tables.length) return 'No finished runs to compare yet. Start one with: node gauntlet.mjs';
  const out = [];
  for (const g of tables) {
    const head = ['Model', ...TRIALS.map(t => t.id.toUpperCase()), ...COLUMNS, 'Run'];
    const rows = g.rows.map(r => [
      `${r.model}${r.quantisation ? ` (${r.quantisation})` : ''}, ${r.engine}`,
      ...TRIALS.map(t => r.cells[t.id]),
      ...rowFigures(r),
      `${r.date}${r.stopped ? ', stopped early' : ''}${r.not_scored ? `, ${r.not_scored} not scored` : ''}`,
    ]);
    const width = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
    const line = (cells) => cells.map((c, i) => c.padEnd(width[i])).join('  ').trimEnd();
    out.push(tableTitle(g), line(head), line(width.map(w => '-'.repeat(w))), ...rows.map(line), LEGEND, ...g.rows.filter(r => r.note).map(r => `Run note, ${r.model}: ${r.note}`), '');
  }
  out.push(COMPARE_NOTE);
  return out.join('\n');
}
