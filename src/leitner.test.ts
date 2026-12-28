import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLeitner } from './leitner.ts';
import { createCardSeeds, createLearningEngine, type GradeName, type ReviewEvent } from './lexora-learning-engine.ts';

const day = (n: number) => new Date(Date.UTC(2026, 2, 7 + n, 23, 45, 1, 123)).toISOString();
const seeds = createCardSeeds({ id: 'a', english: 'rain', persian: 'باران' }, day(0));
const id = seeds[0]!.id;
const answer = (n: number, rating: GradeName): ReviewEvent => ({
  type: 'review', cardId: id, at: day(n), id: 'r' + n, rating, assessment: 'self',
});

test('Leitner: immediate eligibility, destination intervals, box 5 cap and reset from every box', async () => {
  const engine = await createLearningEngine({ timezone: 'America/New_York' }, 'leitner:1');
  let state = engine.replay(seeds);
  assert.equal(state.cards[0]!.box, 1);
  assert.equal(engine.buildQueue(state, day(0)).items[0]!.source, 'new');
  for (const [now, next, box] of [[0, 3, 2], [3, 10, 3], [10, 24, 4], [24, 54, 5], [54, 84, 5]] as const) {
    const before = structuredClone(state);
    const preview = engine.preview(state, id, day(now));
    assert.deepEqual(state, before);
    assert.equal(preview.again, day(now + 1));
    assert.equal(preview.good, day(next));
    const failed = engine.append(state, answer(now, 'again'));
    assert.equal(failed.cards[0]!.box, 1);
    assert.equal(failed.cards[0]!.schedule.dueAt, preview.again);
    const queue = engine.buildQueue(failed, day(now));
    assert.equal(queue.items.length, 0);
    assert.equal(queue.introducedToday, now === 0 ? 1 : 0);
    assert.deepEqual(queue.reviewTimes, [Date.parse(day(now + 1))]);
    state = engine.append(state, answer(now, 'good'));
    assert.equal(state.cards[0]!.box, box);
    assert.equal(state.cards[0]!.schedule.dueAt, preview.good);
    assert.equal(engine.estimatedRecall(state.cards[0]!, day(next)), null);
    assert.deepEqual(state.cards[1], before.cards[1]);
  }
});

test('Leitner: binary live grades, historical successes, duplicate IDs and exact undo', async () => {
  const engine = await createLearningEngine({}, 'leitner:1');
  const start = engine.replay(seeds);
  for (const grade of ['hard', 'easy'] as const) {
    assert.throws(() => engine.append(start, answer(0, grade)), /Unsupported live grade/);
  }
  const hard = answer(0, 'hard'), easy = answer(1, 'easy');
  const history = engine.replay(seeds, [hard, easy]);
  assert.equal(history.cards[0]!.box, 3);
  assert.equal(history.cards[0]!.schedule.dueAt, day(8));
  assert.deepEqual(history.events, [hard, easy]);
  assert.equal(engine.append(history, easy), history);
  assert.deepEqual(engine.replay(seeds, [hard, easy, easy]), history);
  assert.throws(() => engine.append(history, answer(1, 'good')), /Conflicting/);
  assert.throws(() => engine.append(history, answer(2, 'good')), /not currently eligible/);
  const failed = engine.append(history, answer(8, 'again'));
  const undone = engine.append(failed, { type: 'undo', id: 'u', targetReviewId: 'r8', at: day(8) });
  assert.deepEqual(undone.cards, history.cards);
  assert.deepEqual(undone.activeReviews, history.activeReviews);
  assert.deepEqual(engine.replay(seeds, structuredClone(undone.events)), undone);
});

test('Leitner: interval cap preserves promotion, invalid dates and limits fail', () => {
  const adapter = createLeitner({ maximumIntervalDays: 2 });
  const fresh = adapter.initial(id, day(0));
  const result = adapter.review(fresh, 'good', day(0));
  assert.equal(result.state.box, 2);
  assert.equal(result.state.schedule.dueAt, day(2));
  assert.throws(() => adapter.review(fresh, 'again', day(-1)), /predates/);
  assert.throws(() => adapter.preview(fresh, '+275760-09-13T00:00:00.000Z'), /due date/);
  for (const cap of [0, 1.5, 36501, Infinity]) {
    assert.throws(() => createLeitner({ maximumIntervalDays: cap }), /maximumIntervalDays/);
  }
});
