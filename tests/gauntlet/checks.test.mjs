// Right-but-odd answers must pass, and near misses must fail for the stated reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../../skills/models/gauntlet/scripts/lib/runner.mjs';
import { stripThinking, toIso, mentionsDate, numbersIn, wordCount, money, addDays, weekday } from '../../skills/models/gauntlet/scripts/lib/text.mjs';
import { answerLine } from '../../skills/models/gauntlet/scripts/lib/trials/t2.mjs';

const items = Object.fromEntries(plan(20261219).flatMap(w => w.items).map(i => [i.id, i]));
const score = (id, answer) => items[id].check(answer).score;

test('thinking is removed before scoring', () => {
  assert.deepEqual(stripThinking('<think>hmm\nlet me see</think>\n42'), { answer: '42', thinking: 'hmm\nlet me see' });
  assert.equal(stripThinking('some thoughts</think>final').answer, 'final');
  assert.equal(stripThinking('<think>never stops').answer, '');
  assert.equal(stripThinking('plain').answer, 'plain');
  assert.equal(stripThinking(null).answer, '');
});

test('text helpers', () => {
  assert.equal(toIso('7 March 2027'), '2027-03-07');
  assert.equal(toIso('March 7th, 2027'), '2027-03-07');
  assert.equal(toIso('2027-3-7'), '2027-03-07');
  assert.equal(toIso('soon'), null);
  assert.ok(mentionsDate('due on April 2, 2027', '2027-04-02'));
  assert.ok(mentionsDate('due 02/04/2027', '2027-04-02'));
  assert.ok(!mentionsDate('due on 12 April 2027', '2027-04-02'));
  assert.deepEqual(numbersIn('EUR 1,488.00. Then 12'), [1488, 12]);
  assert.equal(wordCount('one, two - three!'), 3);
  assert.equal(money(148800), '1,488.00');
  assert.equal(addDays('2028-02-28', 2), '2028-03-01');
  assert.equal(weekday('2026-12-14'), 'Monday');
});

test('T1 is strict: the right content in the wrong shape fails', () => {
  const json = items['t1.json-shape'];
  assert.equal(json.check('```json\n' + json.ideal + '\n```').score, 0);
  assert.match(json.check('```json\n' + json.ideal + '\n```').why, /code fence/);
  assert.equal(json.check('Here it is: ' + json.ideal).score, 0);
  assert.equal(json.check(JSON.stringify({ ...JSON.parse(json.ideal), extra: 1 })).score, 0);
  assert.equal(json.check(JSON.stringify(JSON.parse(json.ideal), null, 2)).score, 1, 'pretty-printed JSON is still only JSON');

  const one = items['t1.one-word'];
  assert.equal(one.check(one.ideal.toUpperCase()).score, 1);
  assert.equal(one.check(one.ideal + '.').score, 0);
  assert.equal(one.check('The answer is ' + one.ideal).score, 0);

  const keep = items['t1.keep-order'];
  assert.equal(keep.check(keep.ideal.split(', ').reverse().join(', ')).score, 0);
  assert.equal(keep.check(keep.ideal.replace(/, /g, ',')).score, 0);

  const two = items['t1.two-lines'];
  assert.equal(two.check(two.ideal.replace('\n', '\n\n')).score, 0);
  assert.equal(two.check(two.ideal.replace('\n', '\r\n')).score, 1, 'Windows line ends are fine');

  const list = items['t1.numbered-list'];
  assert.equal(list.check(list.ideal + '\n4. extra').score, 0);
  assert.equal(score('t1.upper-case', items['t1.upper-case'].ideal.toLowerCase()), 0);
  assert.equal(score('t1.pipe-join', items['t1.pipe-join'].ideal.replace(/\|/g, ' | ')), 0);
});

test('T2 reads the last ANSWER line and forgives harmless dress', () => {
  assert.equal(answerLine('ANSWER: 1\nmore\n**ANSWER:** 2'), '2');
  assert.equal(answerLine('answer : 5'), '5');
  assert.equal(answerLine('The answer is 5'), null);
  const shop = items['t2.shop'];
  const key = shop.ideal.split('ANSWER: ')[1];
  assert.equal(shop.check(`Working...\n**ANSWER: ${Number(key).toLocaleString('en-US')} euros**`).score, 1);
  assert.equal(shop.check(`ANSWER: ${Number(key) + 1}`).score, 0);
  // Every wrapper listed in docs/SCORING.md: the right answer passes in it, and a wrong answer still fails in it.
  const wrong = Number(key) + 1;
  const wrappers = {
    'bold': (a) => `**ANSWER: ${a}**`,
    'italic': (a) => `_ANSWER: ${a}_`,
    'heading': (a) => `### ANSWER: ${a}`,
    'quote': (a) => `> ANSWER: ${a}`,
    'inline code': (a) => `\`ANSWER: ${a}\``,
    'code fence': (a) => `Working.\n\`\`\`\nANSWER: ${a}\n\`\`\``,
    'inline maths': (a) => `$ANSWER: ${a}$`,
    'display maths': (a) => `$$\nANSWER: ${a}\n$$`,
    'text{}': (a) => `### Final Answer\n\n$$\n\\text{ANSWER: ${a}}\n$$`,
    'boxed{}': (a) => `$\\boxed{ANSWER: ${a}}$`,
    'boxed text': (a) => `\\boxed{\\text{ANSWER: ${a}}}`,
    'bold label only': (a) => `**ANSWER:** ${a}`,
  };
  for (const [name, wrap] of Object.entries(wrappers)) {
    assert.equal(shop.check(wrap(key)).score, 1, `${name}: the right answer passes`);
    assert.equal(shop.check(wrap(wrong)).score, 0, `${name}: a wrong answer still fails`);
  }
  // Text around the answer behaves as it always did.
  assert.equal(shop.check(`I worked it out.\nANSWER: ${key}\nHope that helps!`).score, 1, 'the last ANSWER line counts, wherever it sits');
  assert.equal(shop.check(`ANSWER: ${wrong}\nWait, let me redo that.\nANSWER: ${key}`).score, 1, 'a corrected answer: the last one counts');
  assert.equal(shop.check(`ANSWER: ${key}\nActually no.\nANSWER: ${wrong}`).score, 0);
  assert.equal(shop.check(`The final ANSWER: ${key}`).score, 0, 'the line must start with ANSWER, wrapped or not');
  assert.equal(shop.check(`So the result is ${key}.`).score, 0);
  assert.equal(shop.check(`ANSWER: about ${key} euros in total`).score, 1, 'words after the number on the answer line are fine');
  assert.equal(shop.check(key).score, 0, 'a bare number without the ANSWER line does not follow the task');
  const who = items['t2.ordering'];
  const name = who.ideal.split('ANSWER: ')[1];
  assert.equal(who.check(`ANSWER: ${name.toLowerCase()}.`).score, 1);
  assert.equal(who.check('ANSWER: Mara, Nora, Hanna, Jonas or Petra').score, 0, 'naming everyone is not an answer');
  const day = items['t2.weekday'];
  assert.equal(day.check(day.ideal.replace('ANSWER: ', 'ANSWER: It is a ')).score, 1);
});

test('T3 facts: a fence, amounts as text and long dates are fine; wrong values lose their share', () => {
  const it = items['t3.invoice.facts'];
  const want = JSON.parse(it.ideal);
  assert.equal(it.check('```json\n' + it.ideal + '\n```').score, 1);
  assert.equal(it.check(JSON.stringify({ ...want, total: `EUR ${want.total.toLocaleString('en-US')}`, customer: want.customer.toUpperCase() })).score, 1);
  assert.equal(it.check(JSON.stringify({ ...want, total: want.total + 1 })).score, 0.75);
  assert.equal(it.check(JSON.stringify({ ...want, due_date: undefined })).score, 0.75);
  assert.equal(it.check('not json at all').score, 0);
  assert.equal(it.check('[1,2]').score, 0);
});

test('T3 summary: limit and key facts', () => {
  const it = items['t3.contract.summary'];
  const facts = it.ideal;
  assert.equal(it.check(facts).score, 1);
  assert.equal(it.check(facts + ' word'.repeat(40)).score, 0.5);
  assert.equal(it.check('A contract between two firms about a service.').score, 0);
});

test('T3 unknown: only a plain admission counts', () => {
  const it = items['t3.invoice.unknown'];
  assert.equal(it.check('Not stated.').score, 1);
  assert.equal(it.check('The document does not mention this.').score, 0.5);
  assert.equal(it.check('The account is 1234 5678 at Northgate Bank.').score, 0);
  assert.equal(it.check('NOT STATED ' + 'but it is probably the usual one '.repeat(5)).score, 0);
});
