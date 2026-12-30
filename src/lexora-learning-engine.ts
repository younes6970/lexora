/**
 * Lexeno learning engine — pure scheduling and retrieval policy, no UI/database/network.
 * FSRS-7 is supplied by ts-fsrs 6.0.1. Do not copy or replace its memory equations.
 * All dates in the application contract are canonical UTC ISO strings.
 */
import { asDate, iso } from './instant.ts';
import { createScheduler, type SchedulerState, type ReviewLog, type Scheduler } from './scheduler.ts';
export { SCHEDULER_VERSION } from './scheduler.ts';
export type { StoredFSRSCard, StoredReviewLog } from './fsrs.ts';

export const ENGINE_VERSION = '1.0.0' as const;
export const MAX_QUEUE_ITEMS = 5000;
export const KINDS = ['recognition', 'production', 'listening', 'context'] as const;
export type CardKind = typeof KINDS[number];
export type ISOInstant = string;
export type GradeName = 'again' | 'hard' | 'good' | 'easy';
const ALL_GRADES: readonly GradeName[] = Object.freeze(['again','hard','good','easy']);
export type Language = 'en' | 'fa';

export interface LearningPolicy {
  readonly timezone: string;
  readonly desiredRetention: number; // model target, not a measured result
  readonly newCardsPerDay: number; // first attempts, not distinct words
  readonly siblingGapMinutes: number;
  readonly secondaryUnlockMinutes: number;
  readonly maximumIntervalDays: number;
}
export const DEFAULT_POLICY: Readonly<LearningPolicy> = Object.freeze({
  timezone: 'Asia/Tehran', desiredRetention: 0.9, newCardsPerDay: 10,
  siblingGapMinutes: 20, secondaryUnlockMinutes: 60, maximumIntervalDays: 36500,
});
const MINUTE = 60_000;

export interface Word {
  /** Stable distinct meaning/sense ID. Use a new ID if the tested meaning changes. */
  readonly id: string;
  readonly english: string;
  readonly persian: string;
  readonly englishAlternatives?: readonly string[];
  readonly persianAlternatives?: readonly string[];
  readonly example?: string;
  readonly exampleTranslation?: string;
  readonly ipa?: string;
  readonly audioRef?: string;
  /** A curated prompt; exactly one blank, and validated accepted answers. */
  readonly cloze?: Readonly<{ sentence: string; answers: readonly string[] }>;
}
export interface CardSeed {
  readonly id: string;
  readonly wordId: string;
  readonly kind: CardKind;
  readonly createdAt: ISOInstant;
}
export type LearningCard<S extends SchedulerState = SchedulerState> = S & { readonly seed: CardSeed };
/** Smaller ranks come first; ties retain the default card ordering. */
export type FreshOrder = ReadonlyMap<string, number>;
export interface ReviewEvent {
  readonly type: 'review';
  readonly id: string;
  readonly cardId: string;
  readonly at: ISOInstant;
  readonly rating: GradeName;
  /** Self-report and independently checked results must remain distinguishable. */
  readonly assessment: 'self' | 'checked-correct' | 'checked-incorrect';
  readonly responseMs?: number;
}
export interface UndoEvent {
  readonly type: 'undo';
  readonly id: string;
  readonly at: ISOInstant;
  readonly targetReviewId: string;
}
export type LearningEvent = ReviewEvent | UndoEvent;
export interface AppliedReview<L = ReviewLog> {
  readonly event: ReviewEvent;
  readonly revlog: L;
}
export interface LearningSnapshot<S extends SchedulerState = SchedulerState, L = ReviewLog> {
  readonly engineVersion: typeof ENGINE_VERSION;
  readonly schedulerVersion: Registered['version'];
  readonly policy: Readonly<LearningPolicy>;
  readonly cards: readonly LearningCard<S>[];
  readonly activeReviews: readonly AppliedReview<L>[];
  readonly events: readonly LearningEvent[];
}
export interface QueueItem<S extends SchedulerState = SchedulerState> {
  readonly card: LearningCard<S>;
  readonly source: 'due' | 'new';
}
export interface StudyQueue<S extends SchedulerState = SchedulerState> {
  readonly items: readonly QueueItem<S>[];
  readonly dueCount: number;
  readonly newCount: number;
  readonly blockedBySiblingCount: number;
  readonly introducedToday: number;
  readonly remainingNewBudget: number;
  readonly reviewTimes: readonly number[];
  readonly nextDueAt: ISOInstant | null;
}
export interface Prompt {
  readonly cardId: string;
  readonly kind: CardKind;
  readonly question: string | null;
  readonly questionLanguage: Language;
  readonly questionAudioRef?: string;
  readonly answer: string;
  readonly answerLanguage: Language;
  readonly acceptedAnswers: readonly string[];
  readonly example?: string;
  readonly exampleTranslation?: string;
  readonly ipa?: string;
  readonly answerAudioRef?: string;
}

function fail(message: string): never { throw new RangeError(message); }
function requiredText(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) fail(name + ' must be nonempty text');
}
function id(value: unknown, name: string): asserts value is string {
  requiredText(value, name);
  if (value.length > 255 || value !== value.trim()) fail(name + ' must be 1..255 trimmed characters');
}
function ms(value: ISOInstant): number { return asDate(value).getTime(); }
function nonnegativeInt(n: number, label: string, max: number): void {
  if (!Number.isInteger(n) || n < 0 || n > max) fail(label + ' must be an integer in [0,' + max + ']');
}
function canonicalPolicy(input: Partial<LearningPolicy>): Readonly<LearningPolicy> {
  const p = { ...DEFAULT_POLICY, ...input };
  if (!Number.isFinite(p.desiredRetention) || p.desiredRetention < 0.7 || p.desiredRetention > 0.99)
    fail('desiredRetention must be between 0.70 and 0.99');
  nonnegativeInt(p.newCardsPerDay, 'newCardsPerDay', 500);
  nonnegativeInt(p.siblingGapMinutes, 'siblingGapMinutes', 1440);
  nonnegativeInt(p.secondaryUnlockMinutes, 'secondaryUnlockMinutes', 10080);
  nonnegativeInt(p.maximumIntervalDays, 'maximumIntervalDays', 36500);
  if (p.maximumIntervalDays < 1) fail('maximumIntervalDays must be >= 1');
  new Intl.DateTimeFormat('en-CA', { timeZone: p.timezone }).format(new Date(0));
  return Object.freeze(p);
}
export function validateWord(word: Word): void {
  id(word.id, 'word.id');
  requiredText(word.english, 'English'); requiredText(word.persian, 'Persian');
  for (const [label, opts] of [['English aliases', word.englishAlternatives], ['Persian aliases', word.persianAlternatives]] as const) {
    if (opts !== undefined) {
      if (!Array.isArray(opts)) fail(label + ' must be an array');
      for (const value of opts) requiredText(value, label);
    }
  }
  if (word.audioRef !== undefined) requiredText(word.audioRef, 'audioRef');
  if (word.cloze !== undefined) {
    requiredText(word.cloze.sentence, 'cloze sentence');
    if ((word.cloze.sentence.match(/_+/g) ?? []).join('') !== '___')
      fail('Use exactly one ___ blank in the cloze sentence');
    if (word.cloze.sentence.split('___').length !== 2 || !Array.isArray(word.cloze.answers) || !word.cloze.answers.length)
      fail('Cloze needs one blank and at least one curated answer');
    for (const answer of word.cloze.answers) requiredText(answer, 'cloze answer');
  }
}
function cardId(wordId: string, kind: CardKind): string {
  return JSON.stringify([wordId, kind]);
}
export function createCardSeeds(word: Word, createdAt: ISOInstant): readonly CardSeed[] {
  validateWord(word); asDate(createdAt);
  const kinds: CardKind[] = ['recognition', 'production'];
  if (word.audioRef) kinds.push('listening');
  if (word.cloze) kinds.push('context');
  return Object.freeze(kinds.map(kind => Object.freeze({ id: cardId(word.id, kind), wordId: word.id, kind, createdAt })));
}
function canonicalSeeds(seeds: readonly CardSeed[]): readonly CardSeed[] {
  if (!Array.isArray(seeds)) fail('seeds must be an array');
  const seen = new Set<string>();
  const words = new Map<string, Set<CardKind>>();
  const copy = seeds.map(s => {
    id(s.wordId, 'seed.wordId'); asDate(s.createdAt);
    if (!KINDS.includes(s.kind) || s.id !== cardId(s.wordId, s.kind)) fail('Invalid stable seed ID or kind');
    if (seen.has(s.id)) fail('Duplicate card seed: ' + s.id);
    seen.add(s.id);
    const set = words.get(s.wordId) ?? new Set<CardKind>(); set.add(s.kind); words.set(s.wordId, set);
    return Object.freeze({ ...s });
  });
  for (const kinds of words.values()) if (!kinds.has('recognition')) fail('Word requires a recognition card');
  return Object.freeze(copy);
}
export function getPrompt(word: Word, seed: CardSeed): Prompt {
  validateWord(word);
  if (seed.wordId !== word.id || seed.id !== cardId(word.id, seed.kind)) fail('Card does not belong to this word');
  const base = { cardId: seed.id, kind: seed.kind, example: word.example,
    exampleTranslation: word.exampleTranslation, ipa: word.ipa, answerAudioRef: word.audioRef };
  const en = [word.english, ...(word.englishAlternatives ?? [])];
  const fa = [word.persian, ...(word.persianAlternatives ?? [])];
  switch (seed.kind) {
    case 'recognition': return { ...base, question: word.english, questionLanguage: 'en', answer: word.persian, answerLanguage: 'fa', acceptedAnswers: fa };
    case 'production': return { ...base, question: word.persian, questionLanguage: 'fa', answer: word.english, answerLanguage: 'en', acceptedAnswers: en };
    case 'listening':
      if (!word.audioRef) fail('Listening card requires audio');
      return { ...base, question: null, questionAudioRef: word.audioRef, questionLanguage: 'en',
        answer: word.english, answerLanguage: 'en', acceptedAnswers: en };
    case 'context':
      if (!word.cloze) fail('Context card requires curated cloze');
      return { ...base, question: word.cloze.sentence, questionLanguage: 'en',
        answer: word.cloze.answers[0]!, answerLanguage: 'en', acceptedAnswers: [...word.cloze.answers] };
    default: return fail('Invalid card kind');
  }
}
/** Exact authored answer alternatives. Never claim semantic/pronunciation scoring. */
export function normalizeAnswer(text: string, language: Language): string {
  let s = text.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (language === 'fa') {
    s = s.replace(/[يى]/gu, 'ی').replace(/ك/gu, 'ک').replace(/[\u064B-\u065F\u0670]/gu, '')
      .replace(/\u200C/gu, ' ').replace(/\s+/gu, ' ').trim();
  } else s = s.toLocaleLowerCase('en');
  return s;
}
export function checkAnswer(prompt: Prompt, response: string): boolean {
  const normalized = normalizeAnswer(response, prompt.answerLanguage);
  return normalized.length > 0 && prompt.acceptedAnswers.some(a => normalizeAnswer(a, prompt.answerLanguage) === normalized);
}
function validateEvent(e: LearningEvent): void {
  id(e.id, 'event.id'); asDate(e.at);
  if (e.type === 'review') {
    requiredText(e.cardId, 'event.cardId');
    if (!['again','hard','good','easy'].includes(e.rating)) fail('Unknown rating');
    if (!['self', 'checked-correct', 'checked-incorrect'].includes(e.assessment)) fail('Unknown assessment');
    if (e.assessment === 'checked-incorrect' && e.rating !== 'again') fail('Failed recall must be Again, never Hard');
    if (e.assessment === 'checked-correct' && e.rating === 'again') fail('A checked-correct event cannot be Again; self-assess instead if the answer was assisted');
    if (e.responseMs !== undefined) nonnegativeInt(e.responseMs, 'responseMs', 86_400_000);
  } else if (e.type === 'undo') id(e.targetReviewId, 'targetReviewId');
  else fail('Unknown event type');
}
function eventEqual(a: LearningEvent, b: LearningEvent): boolean {
  if (a.type !== b.type || a.id !== b.id || a.at !== b.at) return false;
  if (a.type === 'undo' && b.type === 'undo') return a.targetReviewId === b.targetReviewId;
  return a.type === 'review' && b.type === 'review' && a.cardId === b.cardId && a.rating === b.rating &&
    a.assessment === b.assessment && a.responseMs === b.responseMs;
}
/** Append-only journal with idempotent retry and latest-active-review undo. */
function journal(events: readonly LearningEvent[]): { events: readonly LearningEvent[]; active: readonly ReviewEvent[] } {
  if (!Array.isArray(events)) fail('events must be an array');
  const unique = new Map<string, LearningEvent>();
  const active: ReviewEvent[] = [];
  let previous = -Infinity;
  for (const e of events) {
    validateEvent(e);
    const existing = unique.get(e.id);
    if (existing) { if (!eventEqual(existing, e)) fail('Conflicting event ID: ' + e.id); continue; }
    const timestamp = ms(e.at);
    if (timestamp < previous) fail('Events must be appended in chronological order');
    previous = timestamp;
    const copy = Object.freeze({ ...e }) as LearningEvent;
    if (copy.type === 'review') active.push(copy);
    else {
      if (active.at(-1)?.id !== copy.targetReviewId) fail('Only the latest active review may be undone');
      active.pop();
    }
    unique.set(copy.id, copy);
  }
  return { events: Object.freeze([...unique.values()]), active: Object.freeze(active) };
}
function cmpId(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }

type Registered = Awaited<ReturnType<typeof createScheduler>>;
type EngineFor<A> = A extends Scheduler<infer S extends SchedulerState, infer L, infer V extends Registered['version']>
  ? ReturnType<typeof bindScheduler<S, L, V>> : never;
export type SchedulerId = Registered['id'];
// The app chooses a method at runtime. Each operation verifies snapshot version and policy.
export interface LearningEngine {
  readonly schedulerId: SchedulerId;
  /** The active scheduler's accepted live ratings, not a user preference. */
  readonly liveGrades: readonly GradeName[];
  readonly policy: Readonly<LearningPolicy>;
  replay(seeds: readonly CardSeed[], events?: readonly LearningEvent[]): LearningSnapshot;
  buildQueue(snapshot: LearningSnapshot, now: ISOInstant, limit?: number, order?: FreshOrder): StudyQueue;
  append(snapshot: LearningSnapshot, event: LearningEvent, order?: FreshOrder): LearningSnapshot;
  preview(snapshot: LearningSnapshot, id: string, now: ISOInstant): Readonly<Record<GradeName, ISOInstant>>;
}

/** Create once per learner/deck; use the same policy for replay. */
export function createLearningEngine(input?: Partial<LearningPolicy>): Promise<EngineFor<Extract<Registered, {id: 'fsrs:7'}>>>;
export function createLearningEngine<Id extends Registered['id']>(
  input: Partial<LearningPolicy> | undefined, schedulerId: Id,
): Promise<EngineFor<Extract<Registered, {id: Id}>>>;
export function createLearningEngine(input: Partial<LearningPolicy>, schedulerId: string): Promise<EngineFor<Registered>>;
export async function createLearningEngine(input: Partial<LearningPolicy> = {}, schedulerId = 'fsrs:7') {
  const policy = canonicalPolicy(input);
  const scheduler = await createScheduler(schedulerId, policy);
  switch (scheduler.id) {
    case 'fsrs:7': return bindScheduler(policy, scheduler);
    case 'leitner:1': return bindScheduler(policy, scheduler);
    case 'sm2:1': return bindScheduler(policy, scheduler);
  }
}

function bindScheduler<S extends SchedulerState, L, V extends Registered['version']>(
  policy: Readonly<LearningPolicy>, scheduler: Scheduler<S, L, V>,
) {
  // The policy is immutable. Reuse its calendar across all cards and queue refreshes.
  const localDay = new Intl.DateTimeFormat('en-CA', {
    calendar: 'gregory', numberingSystem: 'latn', timeZone: policy.timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
  });
  function replay(seeds: readonly CardSeed[], events: readonly LearningEvent[] = []): LearningSnapshot<S, L> {
    const stableSeeds = canonicalSeeds(seeds);
    const log = journal(events);
    const seedsById = new Map(stableSeeds.map(s => [s.id, s]));
    for (const event of log.events) if (event.type === 'review') {
      const seed = seedsById.get(event.cardId);
      if (!seed || ms(event.at) < ms(seed.createdAt)) fail('Review has unknown/not-yet-created card');
    }
    const state = new Map<string, LearningCard<S>>(stableSeeds.map(seed => [seed.id, Object.freeze({
      seed, ...scheduler.initial(seed.id, seed.createdAt),
    })]));
    const active: AppliedReview<L>[] = [];
    for (const event of log.active) {
      const current = state.get(event.cardId)!;
      const result = scheduler.review(current, event.rating, event.at);
      const updated: LearningCard<S> = { seed: current.seed, ...result.state };
      Object.freeze(updated);
      state.set(event.cardId, updated);
      active.push(Object.freeze({ event, revlog: result.revlog }));
    }
    return Object.freeze({
      engineVersion: ENGINE_VERSION, schedulerVersion: scheduler.version, policy,
      cards: Object.freeze([...state.values()]), events: log.events, activeReviews: Object.freeze(active),
    });
  }
  function assertSnapshot(snapshot: LearningSnapshot<S, L>): void {
    if (snapshot.engineVersion !== ENGINE_VERSION || snapshot.schedulerVersion !== scheduler.version ||
        JSON.stringify(snapshot.policy) !== JSON.stringify(policy)) fail('Snapshot/model/policy mismatch; rebuild or migrate explicitly');
  }
  function buildQueue(snapshot: LearningSnapshot<S, L>, now: ISOInstant, limit = 50, order?: FreshOrder): StudyQueue<S> {
    assertSnapshot(snapshot);
    const timestamp = ms(now);
    nonnegativeInt(limit, 'queue limit', MAX_QUEUE_ITEMS);
    if (snapshot.events.length && ms(snapshot.events.at(-1)!.at) > timestamp) fail('Queue time predates journal');
    const recognition = new Map(snapshot.cards.filter(c => c.seed.kind === 'recognition').map(c => [c.seed.wordId, c.seed.id]));
    const cardToWord = new Map(snapshot.cards.map(c => [c.seed.id, c.seed.wordId]));
    const recentReview = new Map<string, { card: string; at: number }>();
    const firstSuccess = new Map<string, number>();
    const firstReview = new Map<string, ISOInstant>();
    for (const { event } of snapshot.activeReviews) {
      const wordId = cardToWord.get(event.cardId)!;
      recentReview.set(wordId, { card: event.cardId, at: ms(event.at) });
      if (!firstReview.has(event.cardId)) firstReview.set(event.cardId, event.at);
      if (recognition.get(wordId) === event.cardId && event.rating !== 'again' && !firstSuccess.has(wordId))
        firstSuccess.set(wordId, ms(event.at));
    }
    const today = localDay.format(timestamp);
    const introducedToday = [...firstReview.values()].filter(at => localDay.format(asDate(at)) === today).length;
    const budget = Math.max(0, policy.newCardsPerDay - introducedToday);
    const due: QueueItem<S>[] = [], fresh: QueueItem<S>[] = [];
    let blockedBySiblingCount = 0;
    const reviewTimes = new Set<number>();
    let nextDue = Infinity;
    for (const card of snapshot.cards) {
      const f = card.schedule, seed = card.seed;
      const isNew = f.isNew;
      if (!['new', 'learning', 'review'].includes(f.phase)) continue;
      let eligibleAt = Math.max(ms(seed.createdAt), ms(f.dueAt));
      if (isNew && seed.kind !== 'recognition') {
        const first = firstSuccess.get(seed.wordId);
        if (first === undefined) continue;
        eligibleAt = Math.max(eligibleAt, first + policy.secondaryUnlockMinutes * MINUTE);
      }
      const newest = recentReview.get(seed.wordId);
      if (newest && newest.card !== seed.id) {
        const siblingAt = newest.at + policy.siblingGapMinutes * MINUTE;
        if (eligibleAt <= timestamp && siblingAt > timestamp) blockedBySiblingCount++;
        eligibleAt = Math.max(eligibleAt, siblingAt);
      }
      if (eligibleAt > timestamp) {
        if (!isNew) reviewTimes.add(eligibleAt);
        if (!isNew || budget > 0) nextDue = Math.min(nextDue, eligibleAt);
        continue;
      }
      if (isNew) fresh.push({ card, source: 'new' });
      else due.push({ card, source: 'due' });
    }
    const byDue = (a: QueueItem<S>, b: QueueItem<S>) => ms(a.card.schedule.dueAt) - ms(b.card.schedule.dueAt)
      || KINDS.indexOf(a.card.seed.kind) - KINDS.indexOf(b.card.seed.kind) || cmpId(a.card.seed.id, b.card.seed.id);
    due.sort((a, b) => Number(a.card.schedule.phase !== 'learning') - Number(b.card.schedule.phase !== 'learning') || byDue(a, b));
    const rank = (item: QueueItem<S>) => order?.get(item.card.seed.wordId) ?? 0;
    fresh.sort((a, b) => rank(a) - rank(b) || KINDS.indexOf(a.card.seed.kind) - KINDS.indexOf(b.card.seed.kind) || byDue(a, b));
    const selected: QueueItem<S>[] = [];
    const presentedWords = new Set<string>();
    let n = 0;
    for (const item of [...due, ...fresh]) {
      if (selected.length >= limit) break;
      if (presentedWords.has(item.card.seed.wordId)) continue; // don't show sibling answers in same queue
      if (item.source === 'new') { if (n >= budget) continue; n++; }
      presentedWords.add(item.card.seed.wordId); selected.push(Object.freeze(item));
    }
    return Object.freeze({ items: Object.freeze(selected), dueCount: due.length, newCount: fresh.length,
      blockedBySiblingCount, introducedToday, remainingNewBudget: budget,
      reviewTimes: Object.freeze([...reviewTimes].sort((a,b)=>a-b).slice(0,48)),
      nextDueAt: Number.isFinite(nextDue) ? iso(new Date(nextDue)) : null });
  }
  function preview(snapshot: LearningSnapshot<S, L>, cardId: string, now: ISOInstant): Readonly<Record<GradeName, ISOInstant>> {
    assertSnapshot(snapshot);
    const card = snapshot.cards.find(c => c.seed.id === cardId);
    if (!card || ms(now) < ms(card.seed.createdAt) ||
        (card.schedule.lastReviewAt && ms(now) < ms(card.schedule.lastReviewAt))) fail('Invalid card or preview time');
    return scheduler.preview(card, now);
  }
  const liveGrades = scheduler.liveGrades ?? ALL_GRADES;
  function append(snapshot: LearningSnapshot<S, L>, event: LearningEvent, order?: FreshOrder): LearningSnapshot<S, L> {
    assertSnapshot(snapshot); validateEvent(event);
    const existing = snapshot.events.find(e => e.id === event.id);
    if (existing) {
      if (!eventEqual(existing, event)) fail('Conflicting event ID: ' + event.id);
      return snapshot; // identical retry
    }
    if (snapshot.events.length && ms(event.at) < ms(snapshot.events.at(-1)!.at)) fail('Event time predates journal');
    if (event.type === 'review') {
      if (!liveGrades.includes(event.rating))
        fail('Unsupported live grade for ' + scheduler.id);
      // The due/new queue is authoritative. Recompute after each review; don't reuse an old queue.
      const queue = buildQueue(snapshot, event.at, MAX_QUEUE_ITEMS, order);
      if (!queue.items.some(i => i.card.seed.id === event.cardId)) fail('Card is not currently eligible for normal review');
    }
    return replay(snapshot.cards.map(c => c.seed), [...snapshot.events, event]);
  }
  return Object.freeze({ policy, schedulerId: scheduler.id, liveGrades, replay, buildQueue, preview, append,
    estimatedRecall: scheduler.estimatedRecall });
}
