// The share card: the scores of one run and nothing else, safe to post. No prompts, no answers, no speed,
// no readings from the machine, no file names. What is on it is what a stranger needs to read the numbers honestly.
import { TRIALS, BASICS_LABEL } from './scoring.mjs';
import { esc, byCodeLine, gauntletLine, trialLabel, modeLabel, eyesLine, limitsLine, settingsLine } from './report.mjs';

export function shareText(r) {
  const lines = [
    'The Gauntlet',
    `${r.model.name}${r.model.quantisation ? ` (${r.model.quantisation})` : ''}, ${r.engine.name}`,
    `${String(r.started).slice(0, 10)}, ${modeLabel(r)}`,
    `trial set ${r.trial_set}, seed ${r.seed}${r.default_seed ? ' (the standard items)' : ' (not the standard items)'}, kit ${r.kit_version}`,
    '',
  ];
  for (const t of TRIALS) {
    if (t.id === 't1') lines.push(BASICS_LABEL);
    if (t.id === 't4') lines.push('Beyond the basics, scored by code');
    if (t.id === 't6') lines.push('For your eyes: no score until judged');
    lines.push(`  ${t.id.toUpperCase()} ${t.name.padEnd(20)} ${trialLabel(r.trials[t.id])}`);
  }
  lines.push('', byCodeLine(r), eyesLine(r, { hint: false }));
  if (gauntletLine(r)) lines.push(gauntletLine(r));
  if (limitsLine(r)) lines.push(limitsLine(r));
  if (r.stopped) lines.push('This run stopped early.');
  if (r.note) lines.push(`Run note: ${r.note}`);
  lines.push(settingsLine(r), '', 'Measured on one machine, with these settings. Not comparable with any public leaderboard.', `The Holdout · github.com/Daeliel/holdout · kit ${r.kit_version}`);
  return lines.join('\n');
}

export function shareHtml(r) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>The Gauntlet: ${esc(r.model.name)}</title>
<style>body{margin:0;background:#0a0d12;color:#e8edf5;font:15px/1.5 ui-monospace,Consolas,monospace}pre{max-width:760px;margin:0 auto;padding:24px 16px;white-space:pre-wrap;overflow-wrap:anywhere}</style>
</head><body><pre>${esc(shareText(r))}</pre></body></html>
`;
}
