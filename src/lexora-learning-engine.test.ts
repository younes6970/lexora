import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createLearningEngine, createCardSeeds, getPrompt, checkAnswer, SCHEDULER_VERSION,
  type Word, type ReviewEvent, type ISOInstant,
} from './lexora-learning-engine.ts';
import { State } from 'ts-fsrs';
const T0 = '2026-12-28T10:00:00.000Z';
const t = (minutes: number): ISOInstant => new Date(Date.parse(T0) + minutes * 60_000).toISOString();
const word: Word = {
  id: 'improve:v1', english: 'Improve', persian: 'بهبود دادن',
  persianAlternatives: ['بهتر کردن'], audioRef: 'local://improve.ogg',
  example: 'I want to improve my English.',
  cloze: { sentence: 'I want to ___ my English.', answers: ['improve'] },
};
const seeds = createCardSeeds(word, T0);
const recognition = seeds[0]!, production = seeds[1]!, listening = seeds[2]!, context = seeds[3]!;
const review = (cardId: string, at: ISOInstant, rating: ReviewEvent['rating'], id = 'r1',
  assessment: ReviewEvent['assessment'] = 'self'): ReviewEvent => ({ type: 'review', cardId, at, rating, id, assessment });

test('stable separate cards, optional content gates', () => {
  assert.deepEqual(seeds.map(s => s.kind), ['recognition', 'production', 'listening', 'context']);
  assert.equal(new Set(seeds.map(s => s.id)).size, 4);
  assert.equal(createCardSeeds({ id: 'b', english: 'learn', persian: 'یاد گرفتن' }, T0).length, 2);
  assert.throws(() => createCardSeeds({ ...word, cloze: { sentence: 'bad', answers: ['bad'] } }, T0), /blank/);
  assert.throws(() => createCardSeeds(word, '2026-12-28' as ISOInstant), /UTC ISO/);
});
test('retrieval prompts and accepted alternatives', () => {
  assert.equal(getPrompt(word, recognition).question, 'Improve');
  assert.equal(checkAnswer(getPrompt(word, recognition), 'بهتر كردن'), true);
  assert.equal(checkAnswer(getPrompt(word, production), '  IMPROVE  '), true);
  assert.equal(checkAnswer(getPrompt(word, production), 'improves'), false);
  assert.equal(getPrompt(word, listening).question, null);
  assert.equal(getPrompt(word, listening).questionAudioRef, word.audioRef);
  assert.equal(getPrompt(word, context).question, word.cloze!.sentence);
  assert.equal(checkAnswer(getPrompt(word, context), 'improve'), true);
});
test('initial queue only recognition; siblings are gated', async () => {
  const engine = await createLearningEngine();
  const snap = engine.replay(seeds);
  assert.equal(snap.schedulerVersion, SCHEDULER_VERSION);
  assert.deepEqual(engine.buildQueue(snap, T0).items.map(i => i.card.seed.id), [recognition.id]);
  assert.equal(engine.estimatedRecall(snap.cards[0]!, T0), null);
  assert.throws(() => engine.append(snap, review(production.id, T0, 'good')), /not currently eligible/);
});
test('preview exact timestamps; scheduler returns separate immutable state', async () => {
  const engine = await createLearningEngine();
  const before = engine.replay(seeds);
  const preview = engine.preview(before, recognition.id, T0);
  assert.equal(preview.again, t(1));
  assert.equal(preview.good, t(10));
  assert.ok(preview.easy > preview.good);
  const after = engine.append(before, review(recognition.id, T0, 'good'));
  assert.equal(after.cards[0]!.fsrs.dueAt, preview.good);
  assert.equal(before.cards[0]!.fsrs.state, State.New);
  assert.equal(after.cards[0]!.fsrs.state, State.Learning);
  assert.ok(after.cards[0]!.fsrs.stabilityFast > 0);
  assert.equal(after.cards[1]!.fsrs.state, State.New);
  assert.equal(after.activeReviews[0]!.revlog.reviewTime, T0);
  assert.equal(after.activeReviews[0]!.revlog.lastReviewAt, null);
  assert.ok(Object.isFrozen(after.cards[0]!.fsrs));
});
test('again books an initial short step and does not unlock siblings', async () => {
  const engine = await createLearningEngine({ secondaryUnlockMinutes: 0 });
  const a = engine.append(engine.replay(seeds), review(recognition.id, T0, 'again'));
  assert.deepEqual(engine.buildQueue(a, t(0.5)).reviewTimes,[Date.parse(t(1))]);
  assert.deepEqual(engine.buildQueue(a, t(1)).reviewTimes,[]);
  assert.equal(engine.buildQueue(a, t(0.5)).items.length, 0);
  assert.equal(engine.buildQueue(a, t(1)).items[0]!.source, 'due');
  assert.equal(engine.buildQueue(a, t(180)).items[0]!.card.seed.id, recognition.id);
  assert.equal(engine.buildQueue(a, t(180)).newCount, 0);
});
test('success unlocks separate practice; gap blocks siblings', async () => {
  const engine = await createLearningEngine();
  const a = engine.append(engine.replay(seeds), review(recognition.id, T0, 'easy'));
  assert.equal(engine.buildQueue(a, t(30)).items.length, 0);
  assert.equal(engine.buildQueue(a, t(60)).items[0]!.card.seed.id, production.id);
  const b = engine.append(a, review(production.id, t(60), 'good', 'r2'));
  assert.equal(b.cards[1]!.fsrs.state, State.Learning);
  assert.equal(b.cards[2]!.fsrs.state, State.New);
  assert.equal(engine.buildQueue(b, t(65)).blockedBySiblingCount, 2);
  assert.equal(engine.buildQueue(b, t(70)).items[0]!.card.seed.id, production.id);
  assert.equal(engine.buildQueue(b, t(80)).items.length, 1); // sibling dedup
});
test('due learning card gets priority over new words', async () => {
  const engine = await createLearningEngine();
  const other = createCardSeeds({ id: 'other', english: 'learn', persian: 'یاد گرفتن' }, T0);
  const all = [...seeds, ...other];
  const a = engine.append(engine.replay(all), review(recognition.id, T0, 'again'));
  const q = engine.buildQueue(a, t(1));
  assert.equal(q.items[0]!.source, 'due');
  assert.equal(q.items[1]!.source, 'new');
});
test('new limit is card introduction count in configured time zone', async () => {
  const engine = await createLearningEngine({ newCardsPerDay: 1, timezone: 'Asia/Tehran' });
  const start = '2026-12-28T20:29:00.000Z';
  const nextDay = '2026-12-28T20:31:00.000Z';
  const all = [...createCardSeeds(word, start), ...createCardSeeds({ id: 'other', english: 'learn', persian: 'یاد گرفتن' }, start)];
  const snap = engine.replay(all);
  const first = engine.buildQueue(snap, start).items[0]!.card.seed.id;
  const a = engine.append(snap, review(first, start, 'good'));
  assert.equal(engine.buildQueue(a, start).remainingNewBudget, 0);
  assert.equal(engine.buildQueue(a, nextDay).remainingNewBudget, 1);
  assert.equal(engine.buildQueue(a, nextDay).items.filter(i => i.source === 'new').length, 1);
});
test('same id retry is harmless; conflicting event rejected', async () => {
  const engine = await createLearningEngine();
  const r = review(recognition.id, T0, 'good');
  const a = engine.append(engine.replay(seeds), r);
  assert.equal(engine.append(a, r), a);
  assert.throws(() => engine.append(a, { ...r, rating: 'hard' }), /Conflicting/);
  assert.deepEqual(engine.replay(seeds, [r, r]), a);
});
test('undo appends a journal event and precisely restores memory state', async () => {
  const engine = await createLearningEngine();
  const start = engine.replay(seeds);
  const a = engine.append(start, review(recognition.id, T0, 'good'));
  const b = engine.append(a, { type: 'undo', id: 'u1', targetReviewId: 'r1', at: t(1) });
  assert.equal(b.events.length, 2);
  assert.equal(b.activeReviews.length, 0);
  assert.deepEqual(b.cards, start.cards);
  assert.throws(() => engine.append(b, { type: 'undo', id: 'u2', targetReviewId: 'r1', at: t(2) }), /latest active/);
});
test('multi-event replay after JSON serialization matches exact card state', async () => {
  const e1 = await createLearningEngine();
  const a = e1.append(e1.replay(seeds), review(recognition.id, T0, 'good'));
  const b = e1.append(a, review(recognition.id, t(10), 'good', 'r2'));
  const persisted = JSON.parse(JSON.stringify({ seeds, events: b.events, policy: b.policy }));
  const e2 = await createLearningEngine(persisted.policy);
  assert.deepEqual(e2.replay(persisted.seeds, persisted.events), b);
  assert.ok(e2.estimatedRecall(b.cards[0]!, t(24 * 60))! > 0);
  assert.throws(() => e2.estimatedRecall(b.cards[0]!, T0), /predates/);
});
test('invalid event policy is rejected, including wrong answer marked hard', async () => {
  const engine = await createLearningEngine();
  const s = engine.replay(seeds);
  assert.throws(() => engine.append(s, review(recognition.id, T0, 'hard', 'x', 'checked-incorrect')), /Again/);
  assert.throws(() => engine.append(s, review(recognition.id, t(-1), 'good')), /not currently eligible/);
  const a = engine.append(s, review(recognition.id, T0, 'good'));
  assert.throws(() => engine.append(a, review(recognition.id, t(-1), 'good', 'x')), /predates/);
  assert.throws(() => engine.replay(seeds, [review('missing', T0, 'good')]), /unknown/);
  const other = await createLearningEngine({ desiredRetention: 0.95 });
  assert.throws(() => other.buildQueue(a, T0), /mismatch/);
});
test('reviewing early via normal queue cannot accidentally reschedule', async () => {
  const engine = await createLearningEngine();
  const a = engine.append(engine.replay(seeds), review(recognition.id, T0, 'good'));
  assert.throws(() => engine.append(a, review(recognition.id, t(5), 'easy', 'r2')), /not currently eligible/);
  const b = engine.append(a, review(recognition.id, t(10), 'good', 'r2'));
  assert.equal(b.cards[0]!.fsrs.state, State.Review);
  assert.ok(b.cards[0]!.fsrs.dueAt > t(10));
});
test('new seed may be added later without changing existing review history', async () => {
  const engine = await createLearningEngine();
  const a = engine.append(engine.replay(seeds), review(recognition.id, T0, 'good'));
  const more = createCardSeeds({ id: 'new', english: 'field', persian: 'زمینه' }, t(120));
  const b = engine.replay([...seeds, ...more], a.events);
  assert.deepEqual(b.cards[0], a.cards[0]);
  assert.equal(engine.buildQueue(b, t(119)).items.some(i => i.card.seed.wordId === 'new'), false);
  assert.equal(engine.buildQueue(b, t(120)).items.some(i => i.card.seed.wordId === 'new'), true);
});

test('explicit FSRS identity preserves v1 replay and rejects unsupported versions', async () => {
  const engine = await createLearningEngine({}, 'fsrs:7');
  assert.equal(engine.schedulerId, 'fsrs:7');
  const events = [review(recognition.id, T0, 'good')];
  const state = engine.replay(seeds, events);
  assert.deepEqual(state, (await createLearningEngine()).replay(seeds, events));
  assert.deepEqual(state.cards[0]!.schedule, {
    dueAt: t(10), lastReviewAt: T0, isNew: false, phase: 'learning',
  });
  assert.ok(Object.isFrozen(state.cards[0]!.schedule));
  for (const id of ['fsrs:8', 'unknown:1', '']) {
    await assert.rejects(createLearningEngine({}, id), /Unsupported scheduler ID\/version/);
  }
});

test('fresh word priority applies before quota and never overrides due or sibling rules', async () => {
  const engine = await createLearningEngine({ newCardsPerDay: 2 });
  const a = createCardSeeds({ ...word, id: 'a' }, T0);
  const z = createCardSeeds({ ...word, id: 'z' }, T0);
  const initial = engine.replay([...seeds, ...a, ...z]);
  const after = engine.append(initial, review(recognition.id, T0, 'again'));
  const order = new Map([['z', -1]]);
  const normal = engine.buildQueue(after, t(1));
  assert.deepEqual(engine.buildQueue(after, t(1), 50, new Map()), normal);
  assert.deepEqual(normal.items.map(i => i.card.seed.id), [recognition.id, a[0]!.id]);
  const ranked = engine.buildQueue(after, t(1), 50, order);
  assert.deepEqual(ranked.items.map(i => i.card.seed.id), [recognition.id, z[0]!.id]);
  assert.deepEqual(engine.buildQueue(after, t(0.5), 50, order).reviewTimes, [Date.parse(t(1))]);
  const event = review(z[0]!.id, t(1), 'good', 'r2');
  assert.throws(() => engine.append(after, event), /not currently eligible/);
  assert.throws(() => engine.append(after, { ...event, cardId: z[1]!.id }, order), /not currently eligible/);
  const next = engine.append(after, event, order);
  assert.equal(engine.buildQueue(next, t(1), 50, order).remainingNewBudget, 0);
  assert.deepEqual(next, engine.replay([...seeds, ...a, ...z], next.events));
});
