// T6 to T8: the automatic checks. Nothing here runs anything a model wrote: the checks read text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkHtml, grade, extractHtml, outsideAddresses, otherFiles, inlineScripts, parses, hasId } from '../../skills/models/gauntlet/scripts/lib/static.mjs';
import { plan, runGauntlet } from '../../skills/models/gauntlet/scripts/lib/runner.mjs';
import { buildReport, trialLabel, outcomeWord } from '../../skills/models/gauntlet/scripts/lib/report.mjs';
import { shareText } from '../../skills/models/gauntlet/scripts/lib/share.mjs';
import { eyesPart, overall, autoPart, TRIALS } from '../../skills/models/gauntlet/scripts/lib/scoring.mjs';
import { startFake, idealReplies } from './helpers/fake-server.mjs';

const page = (body, head = '') => `<!doctype html>\n<html><head><title>x</title>${head}</head><body>${body}</body></html>`;
const items = (trial, seed = 7) => Object.fromEntries(plan(seed, { trialIds: [trial] })[0].items.map(i => [i.kind, i]));

test('the document is taken out of the answer, wherever it sits', () => {
  const doc = page('<p>hi</p>');
  assert.equal(extractHtml('Here it is:\n```html\n' + doc + '\n```\nEnjoy!').html, doc);
  assert.equal(extractHtml('Sure!\n' + doc + '\nLet me know.').html, doc);
  assert.equal(extractHtml('```css\nbody{}\n```\n```html\n' + doc + '\n```').html, doc, 'the block that is a document, not the first block');
  assert.equal(extractHtml('I cannot do that.').html, '');
  assert.equal(extractHtml('```html\n' + doc + '\n```\n```html\n' + doc + '\n```').documents, 2);
});

test('outside addresses are found wherever they hide, and the harmless ones are let through', () => {
  const hide = [
    '<script src="https://cdn.example/lib.js"></script>', '<link rel="stylesheet" href="http://fonts.example/css">', '<img src="//tracker.example/pixel.gif">',
    '<form action="https://collect.example/post">', '<script>fetch("https://api.example/x")</script>', '<script>new WebSocket("wss://live.example")</script>',
    '<style>body{background:url(//img.example/a.png)}</style>', '<style>@import url("https://fonts.example/a.css");</style>', '<meta http-equiv="refresh" content="0;url=https://away.example/">',
    '<script>location.href = "http://away.example/?" + document.title</script>', '<a href="ftp://files.example/x">x</a>', '<!-- see https://docs.example/howto -->',
  ];
  for (const h of hide) assert.equal(outsideAddresses(page(h)).length, 1, h);
  const fine = ['<svg xmlns="http://www.w3.org/2000/svg"></svg>', '<script>document.createElementNS("http://www.w3.org/2000/svg", "rect")</script>', '<img src="data:image/png;base64,AAAA">', '<a href="#top">top</a>', '<p>Ratio 16://9 is not an address</p>'];
  for (const f of fine) assert.deepEqual(outsideAddresses(page(f)), [], f);
});

test('a page that leans on other files is not one file', () => {
  assert.deepEqual(otherFiles(page('<script src="game.js"></script><link rel="stylesheet" href="style.css"><img src="img/ship.png">')).sort(), ['game.js', 'img/ship.png', 'style.css']);
  assert.equal(otherFiles(page('<script src="game.js"></script>')).length, 1);
  assert.equal(otherFiles(page('<style>@import "theme.css";</style>')).length, 1);
  assert.deepEqual(otherFiles(page('<img src="data:image/gif;base64,R0lG"><a href="#x">x</a><script src="https://cdn.example/a.js"></script>')), [], 'data and outside addresses are counted elsewhere');
});

test('scripts are compiled to see if they parse, and never run', () => {
  globalThis.__ran = false;
  const doc = page('<script>globalThis.__ran = true; process.exit(1); while (true) {}</script>');
  const c = checkHtml(doc, {});
  assert.equal(c.parts.find(p => p.what === 'scripts parse').ok, true);
  assert.equal(globalThis.__ran, false, 'the script was read, not executed');
  delete globalThis.__ran;
  assert.equal(parses('function ( {').ok, false);
  assert.equal(checkHtml(page('<script>let a = ;</script>'), {}).parts.find(p => p.what === 'scripts parse').ok, false);
  assert.match(checkHtml(page('<p>no code</p>'), {}).parts.find(p => p.what === 'scripts parse').why, /no script in the page/);
  assert.equal(inlineScripts(page('<script type="application/json">{"a":1}</script><script type="text/template"><div></div></script>')).length, 0, 'data blocks are not code');
  assert.equal(checkHtml(page('<script type="module">const a = 1;</script>'), {}).parts.find(p => p.what === 'scripts parse').ok, true);
  assert.equal(checkHtml(page('<script type="module">import x from "./x.js";</script>'), {}).parts.find(p => p.what === 'scripts parse').ok, false);
});

test('ids are matched exactly, in any quoting', () => {
  assert.ok(hasId('<div id="score">', 'score') && hasId("<div id='score'>", 'score') && hasId('<div id=score>', 'score') && hasId('<div id = "score" class="x">', 'score'));
  assert.equal(hasId('<div id="score-board">', 'score'), false);
  assert.equal(hasId('<div id="scoreboard">', 'score'), false);
  assert.equal(hasId('<div id="per-person">', 'person'), false);
});

test('T7 and T8: the reference pages pass, and each fault costs exactly its own part', () => {
  for (const trial of ['t7', 't8']) {
    for (const item of Object.values(items(trial))) {
      const good = item.check(item.ideal);
      assert.equal(good.score, 1, `${item.id}: ${good.why}`);
      assert.match(good.why, /for your eyes/);
      assert.ok(good.page.html.startsWith('<!doctype html>') && good.page.outside.length === 0);
      const parts = trial === 't7' ? 5 : 7;
      const lose = (change, what) => {
        const v = item.check(change(item.ideal));
        assert.equal(Math.round(v.score * parts), parts - 1, `${item.id} ${what}: ${v.why}`);
        assert.match(v.why, new RegExp(what));
        return v;
      };
      const flagged = lose(s => s.replace('</body>', '<script src="https://cdn.example/lib.js"></script></body>'), 'no outside addresses');
      assert.deepEqual(flagged.page.outside, ['https://cdn.example/lib.js'], 'the judge page is told what was found');
      lose(s => s.replace('</body>', '<link rel="stylesheet" href="style.css"></body>'), 'one file');
      lose(s => s.replace(/<title>[^<]*<\/title>/, '<title>My Page</title>'), 'the title asked for');
      lose(s => s.replace(/<script>[\s\S]*?<\/script>/, '<script>document.addEventListener("keydown", function ( {</script>'), 'scripts parse');
      lose(s => s.replace(/ id="[a-z-]+"/, ' id="something-else"'), 'required ids present');
      assert.equal(item.check('I am sorry, I cannot build that.').score, 0);
      assert.ok(!/[\u2014\u2013]/.test(item.prompt) && Array.isArray(item.eyes) && item.eyes.length >= 4);
    }
  }
  assert.match(items('t8').snake.check(items('t8').snake.ideal.replace('keydown', 'click')).why, /nothing in it listens for a key/);
});

test('T6: everything asked for, the right length, nothing banned, and only the prompt', () => {
  const all = items('t6', 11);
  for (const item of Object.values(all)) assert.equal(item.check(item.ideal).score, 1, `${item.id}: ${item.check(item.ideal).why}`);
  const it = all['tight-a'];
  const banned = it.prompt.match(/Leave out: ([^.]+)\./)[1].split(', ');
  assert.equal(it.check(`${it.ideal} with ${banned[0]} nearby`).score < 1, true);
  assert.match(it.check(`${it.ideal}, with no ${banned[0]}`).why, /nothing banned is in it/, 'saying it is absent still mentions it');
  assert.match(it.check('A picture.').why, /everything asked for is in it[\s\S]*the length is in range/);
  assert.match(it.check(`Here is your prompt: ${it.ideal}`).why, /it is only the prompt \(it starts with words that are not part of the prompt\)/);
  assert.match(it.check(`${it.ideal}\n\nLet me know if you want changes.`).why, /it is only the prompt/);
  assert.match(it.check('```\n' + it.ideal + '\n```').why, /code block/);
  assert.equal(it.check(`"${it.ideal}"`).score, 1, 'quotation marks around it are forgiven');
  assert.equal(it.check(`${it.ideal} ${'and more and more '.repeat(20)}`).score, 0.75, 'too long loses the length part only');
  // A brief never asks for something and bans it at once.
  for (let seed = 1; seed <= 200; seed++) for (const i of plan(seed, { trialIds: ['t6'] })[0].items) {
    const out = (i.prompt.match(/Leave out: ([^.]+)\./) || [, ''])[1];
    const want = i.prompt.split('Leave out:')[0].toLowerCase();
    if (/birds/.test(out)) assert.ok(!/owl|gulls/.test(want), i.prompt);
    if (/people/.test(out)) assert.ok(!/musician|clockmaker/.test(want), i.prompt);
    if (/rain/.test(out)) assert.ok(!/storm|umbrella/.test(want), i.prompt);
  }
});

test('"your eyes": a number only once a person has judged', () => {
  const judged = (ticks) => ({ score: 1, eyes: { checklist: ['a', 'b', 'c', 'd'], ticks } });
  assert.equal(eyesPart('t1', [{ score: 1 }]), null, 'T1 has no part for your eyes');
  assert.equal(eyesPart('t7', [judged(null)]), null, 'not judged yet');
  assert.equal(eyesPart('t7', [judged([true, true, false, false]), judged(null)]), null, 'half judged is not judged');
  assert.deepEqual(eyesPart('t7', [judged([true, true, false, false])]), { points: 30, max: 60, percent: 50, judged: 1 });
  assert.deepEqual(eyesPart('t6', [judged([true, true, true, true]), judged([false, false, false, false])]), { points: 25, max: 50, percent: 50, judged: 2 });
  assert.deepEqual(eyesPart('t8', [judged([true, true, true, true]), { score: null, eyes: { checklist: ['a'], ticks: null } }]).points, 60, 'an answer that was never scored is not waited for');
  const trials = Object.fromEntries(TRIALS.map(t => [t.id, { auto: autoPart(t.id, [1]), eyes: null }]));
  assert.deepEqual([overall(trials).gauntlet, overall(trials).your_eyes, overall(trials).waiting], [null, null, 3], 'checks passed, nobody has looked: no score');
  for (const id of ['t6', 't7', 't8']) trials[id].eyes = eyesPart(id, [judged([true, true, false, false])]);
  // T1 to T5 count 100 each; T6 is 50 + 25, T7 and T8 are 40 + 30.
  assert.equal(overall(trials).gauntlet, Math.round((500 + 75 + 70 + 70) / 8 * 10) / 10);
});

test('a run of all eight trials: pages and checklists are kept for the judge page, and nothing is judged yet', async () => {
  const work = plan(31, { quick: true });
  const fake = await startFake({ reply: idealReplies(work) });
  try {
    const r = await runGauntlet({ engine: { name: 'custom', version: null, base: fake.url }, model: { id: 'fake-9b' }, seed: 31, quick: true, limits: { stallMs: 5000 }, warm: false, code: { allowed: true, protection: { level: 'full' } } });
    assert.deepEqual(TRIALS.map(t => r.trials[t.id].auto.percent), Array(8).fill(100));
    assert.deepEqual([r.trials.t6.items.length, r.trials.t7.items.length, r.trials.t8.items.length], [3, 1, 1]);
    assert.deepEqual(r.scores, { by_code: 100, by_code_partial: null, your_eyes: null, your_eyes_partial: null, waiting: 3, gauntlet: null }, 'every static check passed, and that is not a score');
    for (const id of ['t6', 't7', 't8']) {
      assert.deepEqual([r.trials[id].score, r.trials[id].waiting, trialLabel(r.trials[id])], [null, true, 'waiting for your eyes']);
      assert.ok(r.trials[id].items.every(i => outcomeWord(i) === 'checks passed'));
    }
    assert.deepEqual([r.trials.t5.score, r.trials.t5.waiting, outcomeWord(r.trials.t5.items[0])], [100, false, 'pass']);
    const html = buildReport(r);
    assert.match(html, /<p class="big">Scored by code \(T1-T5\): 100<\/p>\n<p class="big">Your eyes \(T6-T8\): not judged yet\. To judge what the model made, run: node gauntlet\.mjs judge<\/p>/);
    assert.ok(!html.includes('Gauntlet score'), 'no single score while three trials wait');
    assert.match(html, /T8 Build a game<\/div><div class="bar"><i style="width:0%"><\/i><\/div><div class="num dim">waiting for your eyes/, 'no number and no bar');
    assert.match(html, /class="tag dim">checks passed<\/span>/);
    assert.match(shareText(r), /T8 Build a game +waiting for your eyes\n\nScored by code \(T1-T5\): 100\nYour eyes \(T6-T8\): not judged yet\n/);
    assert.ok(!/Gauntlet score/.test(shareText(r)));
    assert.deepEqual([r.trials.t7.auto.points, r.trials.t7.auto.max, r.trials.t6.auto.max], [40, 40, 50]);
    const game = r.trials.t8.items[0];
    assert.ok(game.page.html.includes('<canvas id="game"') && Array.isArray(game.page.outside));
    assert.deepEqual([game.eyes.ticks, game.eyes.checklist.length >= 4], [null, true]);
    assert.equal(r.trials.t6.items[0].eyes.ticks, null);
    assert.equal(r.trials.t8.eyes, null);
  } finally { await fake.close(); }
});
