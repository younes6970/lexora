import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSM2 } from './sm2.ts';
import { createCardSeeds, createLearningEngine, type GradeName, type ReviewEvent } from './lexora-learning-engine.ts';

const day = (n: number) => new Date(Date.UTC(2026, 2, 7 + n, 23, 45, 1, 123)).toISOString();
const adapter = createSM2({ maximumIntervalDays: 36500 });
const fresh = adapter.initial('a', day(0));
const seeds = createCardSeeds({ id: 'a', english: 'rain', persian: 'باران' }, day(0));
const event = (id: string, n: number, rating: GradeName, cardId = seeds[0]!.id): ReviewEvent =>
  ({ type: 'review', id, at: day(n), rating, assessment: 'self', cardId });

test('SM-2 v1: initial state, quality mapping and exact 24-hour steps', () => {
  assert.deepEqual(fresh.sm2, { ease: 2.5, streak: 0, intervalDays: 0 });
  assert.deepEqual(fresh.schedule, { dueAt: day(0), lastReviewAt: null, isNew: true, phase: 'new' });
  for (const [grade, q, ease] of [['again', 2, 2.5], ['hard', 3, 2.36], ['good', 4, 2.5], ['easy', 5, 2.6]] as const) {
    const { state, revlog } = adapter.review(fresh, grade, day(0));
    assert.equal(revlog.quality, q);
    assert.deepEqual(state.sm2, { ease, streak: q === 2 ? 0 : 1, intervalDays: 1 });
    assert.equal(state.schedule.dueAt, day(1));
    assert.equal(adapter.estimatedRecall(state, day(1)), null);
  }
});

test('SM-2 third grade uses updated ease and matches each immutable preview', () => {
  const first = adapter.review(fresh, 'good', day(0)).state;
  const second = adapter.review(first, 'good', day(1)).state;
  assert.equal(second.schedule.dueAt, day(7));
  const before = structuredClone(second);
  const preview = adapter.preview(second, day(7));
  assert.deepEqual(preview, { again: day(8), hard: day(22), good: day(22), easy: day(23) });
  for (const grade of ['again', 'hard', 'good', 'easy'] as const) {
    assert.equal(adapter.review(second, grade, day(7)).state.schedule.dueAt, preview[grade]);
  }
  assert.deepEqual(second, before);
});

test('SM-2 ease floor, high ease, lapse and capped growth', () => {
  const limited = createSM2({ maximumIntervalDays: 4 });
  for (const grade of ['hard', 'easy'] as const) {
    let card = fresh;
    for (let i = 0; i < 20; i++) {
      card = limited.review(card, grade, card.schedule.dueAt).state;
      assert.equal(card.sm2.intervalDays, i === 0 ? 1 : 4);
    }
    const ease = grade === 'hard' ? 1.3 : 4.5;
    assert.equal(card.sm2.ease, ease);
    const lapse = limited.review(card, 'again', card.schedule.dueAt).state;
    assert.deepEqual(lapse.sm2, { ease, streak: 0, intervalDays: 1 });
    const restart = limited.review(lapse, 'good', lapse.schedule.dueAt).state;
    assert.deepEqual(restart.sm2, { ease, streak: 1, intervalDays: 1 });
  }
});

test('SM-2 rejects invalid limits, timestamps, backward reviews and date overflow', () => {
  for (const limit of [0, 1.5, 36501, Infinity, NaN]) {
    assert.throws(() => createSM2({ maximumIntervalDays: limit }), RangeError);
  }
  assert.throws(() => adapter.initial('a', '2026-03-07'), /UTC ISO/);
  assert.throws(() => adapter.review(fresh, 'good', day(-1)), /predates/);
  assert.throws(() => adapter.preview(fresh, '+275760-09-13T00:00:00.000Z'), /due date/);
});

test('SM-2 shared journal: retries, lapse, exact undo, independent siblings and replay', async () => {
  const engine = await createLearningEngine({ timezone: 'America/New_York' }, 'sm2:1');
  const start = engine.replay(seeds);
  assert.equal(start.schedulerVersion, 'sm2:1');
  const first = event('r1', 0, 'easy');
  const one = engine.append(start, first);
  assert.equal(engine.append(one, first), one);
  assert.throws(() => engine.append(one, { ...first, rating: 'hard' }), /Conflicting/);
  assert.deepEqual(engine.replay(seeds, [first, first]), one);
  assert.deepEqual(engine.buildQueue(one, day(0)).reviewTimes, [Date.parse(day(1))]);
  assert.throws(() => engine.append(one, event('early', 0, 'good')), /not currently eligible/);
  // At day 1 the due recognition card takes precedence over its fresh sibling.
  const unlocked = new Date(Date.parse(day(0)) + 3_600_000).toISOString();
  const two = engine.append(one, { ...event('r2', 0, 'good', seeds[1]!.id), at: unlocked });
  assert.deepEqual(two.cards[0], one.cards[0]);
  assert.equal(two.cards[1]!.sm2.ease, 2.5);
  const lapse = engine.append(two, event('r3', 2, 'again'));
  assert.equal(lapse.activeReviews.length, 3);
  assert.deepEqual(lapse.cards[0]!.sm2, { ease: 2.6, streak: 0, intervalDays: 1 });
  assert.deepEqual(lapse.cards[1], two.cards[1]);
  const undone = engine.append(lapse, { type: 'undo', id: 'u', at: day(2), targetReviewId: 'r3' });
  assert.deepEqual(undone.cards, two.cards);
  assert.deepEqual(undone.activeReviews, two.activeReviews);
  const other = await createLearningEngine(engine.policy, 'sm2:1');
  assert.deepEqual(other.replay(seeds, structuredClone(undone.events)), undone);
  assert.deepEqual(other.buildQueue(undone, day(2)), engine.buildQueue(two, day(2)));
});

test('SM-2 replays historical early answers without allowing early live submissions', async () => {
  const engine = await createLearningEngine({}, 'sm2:1');
  const first = event('first', 0, 'good');
  const early = { ...event('second', 0, 'good'), at: '2026-03-07T23:55:01.123Z' };
  const once = engine.replay(seeds, [first]);
  assert.throws(() => engine.append(once, early), /not currently eligible/);
  const replayed = engine.replay(seeds, [first, early]);
  assert.equal(replayed.cards[0]!.schedule.dueAt, '2026-03-13T23:55:01.123Z');
  assert.equal(replayed.cards[0]!.sm2.streak, 2);
});
