import { DefaultScheduler, Rating, State, type DefaultSchedulerCard,
  type DefaultSchedulerRevlog, type Grade } from 'ts-fsrs';
import type { GradeName, ISOInstant, LearningPolicy } from './lexora-learning-engine.ts';
import { asDate, iso } from './instant.ts';
import type { ScheduleView, Scheduler } from './scheduler.ts';

export const SCHEDULER_VERSION = 'ts-fsrs@6.0.1/FSRS-7' as const;
const GRADE: Readonly<Record<GradeName, Grade>> = {
  again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy,
};
// Deliberate, configurable product choices; not proven universal timings.
const LEARNING_STEPS = ['1m', '10m'] as const;
const RELEARNING_STEPS = ['10m'] as const;
type ModelCard = DefaultSchedulerCard<'FSRS-7'>;
type ModelLog = DefaultSchedulerRevlog<'FSRS-7'>;
export type StoredFSRSCard = Readonly<Omit<ModelCard, 'dueAt' | 'lastReviewAt'> & {
  dueAt: ISOInstant; lastReviewAt: ISOInstant | null;
}>;
export type StoredReviewLog = Readonly<Omit<ModelLog, 'dueAt' | 'lastReviewAt' | 'reviewTime'> & {
  dueAt: ISOInstant; lastReviewAt: ISOInstant | null; reviewTime: ISOInstant;
}>;
function storeCard(card: ModelCard): StoredFSRSCard {
  return Object.freeze({ ...card, dueAt: iso(card.dueAt), lastReviewAt: card.lastReviewAt ? iso(card.lastReviewAt) : null });
}
function loadCard(card: StoredFSRSCard): ModelCard {
  return { ...card, dueAt: asDate(card.dueAt), lastReviewAt: card.lastReviewAt ? asDate(card.lastReviewAt) : null };
}
function storeLog(log: ModelLog): StoredReviewLog {
  return Object.freeze({ ...log, dueAt: iso(log.dueAt), lastReviewAt: log.lastReviewAt ? iso(log.lastReviewAt) : null,
    reviewTime: iso(log.reviewTime) });
}

export type FSRSState = Readonly<{
  schedulerId: 'fsrs:7';
  schedule: ScheduleView;
  fsrs: StoredFSRSCard;
}>;

function normalize(card: ModelCard): FSRSState {
  const fsrs = storeCard(card);
  const { dueAt, lastReviewAt, scheduleStatus } = fsrs;
  const phase = scheduleStatus === 'new' || scheduleStatus === 'learning' || scheduleStatus === 'review'
    ? scheduleStatus : 'inactive';
  const schedule = Object.freeze({ dueAt, lastReviewAt, isNew: fsrs.state === State.New, phase });
  return Object.freeze({ schedulerId: 'fsrs:7', schedule, fsrs });
}

export async function createFSRS(policy: Readonly<LearningPolicy>): Promise<Scheduler<FSRSState, StoredReviewLog, typeof SCHEDULER_VERSION>> {
  const scheduler = await DefaultScheduler({
    version: 'FSRS-7', desiredRetention: policy.desiredRetention,
    enableShortTerm: true, learningSteps: [...LEARNING_STEPS], relearningSteps: [...RELEARNING_STEPS],
    allowModelOverride: false, maximumInterval: policy.maximumIntervalDays, enableFuzz: false,
  });

  return {
    id: 'fsrs:7',
    version: SCHEDULER_VERSION,
    initial: (id, at) => normalize(scheduler.newCard({ cardId: id, now: asDate(at) })),
    review(current, rating, at) {
      const result = scheduler.review({ card: loadCard(current.fsrs), grade: GRADE[rating], now: asDate(at) });
      return { state: normalize(result.card), revlog: storeLog(result.revlog) };
    },
    preview(card, now) {
      const byGrade = new Map([...scheduler.preview({ card: loadCard(card.fsrs), now: asDate(now) })]
        .map(row => [row.grade, iso(row.card.dueAt)]));
      return Object.freeze({ again: byGrade.get(Rating.Again)!, hard: byGrade.get(Rating.Hard)!,
        good: byGrade.get(Rating.Good)!, easy: byGrade.get(Rating.Easy)! });
    },
    estimatedRecall(card, at) {
      if (!card.fsrs.lastReviewAt || card.fsrs.state === State.New) return null;
      const previous = asDate(card.fsrs.lastReviewAt), now = asDate(at);
      if (now.getTime() < previous.getTime()) throw new RangeError('Recall estimate predates review');
      return scheduler.model.forgettingCurve(loadCard(card.fsrs), scheduler.chrono.difference(previous, now));
    },
  };
}
