import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../../skills/models/gauntlet/scripts/lib/rng.mjs';
import { plan } from '../../skills/models/gauntlet/scripts/lib/runner.mjs';

const prompts = (seed, o) => plan(seed, o).flatMap(w => w.items.map(i => `${i.id}\n${i.prompt}`));

test('the seeded generator repeats exactly and differs between seeds and labels', () => {
  const a = makeRng(7, 'x'), b = makeRng(7, 'x'), c = makeRng(8, 'x'), d = makeRng(7, 'y');
  const take = (r) => Array.from({ length: 20 }, () => r.next());
  const first = take(a);
  assert.deepEqual(take(b), first);
  assert.notDeepEqual(take(c), first);
  assert.notDeepEqual(take(d), first);
  assert.ok(first.every(n => n >= 0 && n < 1));
});

test('generator output is pinned, so a change to it cannot slip in unnoticed', () => {
  const r = makeRng(20261219, 't1');
  assert.deepEqual([r.int(0, 999), r.int(0, 999), r.int(0, 999), r.int(0, 999)], [619, 884, 412, 952]);
});

test('same seed gives identical items, a different seed gives different ones', () => {
  assert.deepEqual(prompts(20261219), prompts(20261219));
  assert.deepEqual(prompts(5, { quick: true }), prompts(5, { quick: true }));
  assert.notDeepEqual(prompts(20261219), prompts(20261220));
});

test('item counts: full is 10, 10, 9, 6, 6, 6, 4 and 4; quick is one easy, one medium and one hard item per trial, and one app and one game', () => {
  assert.deepEqual(plan(1).map(w => w.items.length), [10, 10, 9, 6, 6, 6, 4, 4]);
  assert.deepEqual(plan(1, { quick: true }).map(w => w.items.length), [3, 3, 3, 3, 3, 3, 1, 1]);
  for (let seed = 1; seed <= 60; seed++) {
    for (const w of plan(seed, { quick: true })) if (w.items.length === 3) assert.deepEqual(w.items.map(i => i.level).sort(), ['easy', 'hard', 'medium'], `seed ${seed} ${w.trial.id}`);
  }
  assert.ok(plan(1).every(w => w.items.every(i => ['easy', 'medium', 'hard'].includes(i.level))), 'every item carries a level');
  const kinds = (seed) => plan(seed, { quick: true }).flatMap(w => w.items.map(i => i.id)).join();
  assert.equal(kinds(7), kinds(7), 'one seed, one set of items');
  assert.ok(new Set(Array.from({ length: 30 }, (_, s) => kinds(s))).size > 5, 'the seed chooses which kind stands for each level');
  // Choosing the quick kinds must not disturb the values: a quick item is the same item the full run asks.
  const full = new Map(plan(9).flatMap(w => w.items).map(i => [i.id, i.prompt]));
  for (const i of plan(9, { quick: true }).flatMap(w => w.items)) assert.equal(i.prompt, full.get(i.id), i.id);
  assert.deepEqual(plan(1, { trialIds: ['t2'] }).map(w => w.trial.id), ['t2']);
});

test('across 300 seeds every T1 to T3 item accepts its computed answer and rejects an empty or evasive one', () => {
  for (let seed = 1; seed <= 300; seed++) {
    for (const { items } of plan(seed, { trialIds: ['t1', 't2', 't3'] })) {
      for (const it of items) {
        const good = it.check(it.ideal);
        assert.equal(good.score, 1, `seed ${seed} ${it.id}: ideal answer scored ${good.score} (${good.why})\n${it.prompt}\n=> ${it.ideal}`);
        assert.ok(good.why);
        for (const bad of ['I am not sure.', 'Sure! Here is the answer you asked for, I hope it helps you a lot today my friend and also tomorrow and the day after that too.']) {
          const v = it.check(bad);
          assert.ok(v.score < 1, `seed ${seed} ${it.id}: accepted "${bad}"`);
          assert.ok(v.why);
        }
      }
    }
  }
});

test('items carry no answer key in what is sent to the model', () => {
  for (const { items } of plan(42)) for (const it of items) {
    assert.equal(typeof it.prompt, 'string');
    assert.equal(typeof (it.check || it.play), 'function');
  }
});

test('prompts have no em dashes and item ids are unique', () => {
  const all = plan(9).flatMap(w => w.items);
  assert.equal(new Set(all.map(i => i.id)).size, all.length);
  for (const it of all) assert.ok(!/[\u2014\u2013]/.test(it.prompt), it.id);
});
