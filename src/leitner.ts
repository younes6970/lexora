import { asDate, iso } from './instant.ts';
import type { GradeName, ISOInstant, LearningPolicy } from './lexora-learning-engine.ts';
import type { Scheduler, ScheduleView } from './scheduler.ts';

const days = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30 } as const;
type Box = keyof typeof days;
const promote: Readonly<Record<Box, Box>> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 5 };

export interface LeitnerState {
  readonly schedulerId: 'leitner:1';
  readonly schedule: ScheduleView;
  readonly box: Box;
}
export interface LeitnerLog {
  readonly reviewTime: ISOInstant;
  readonly box: Box;
  readonly dueAt: ISOInstant;
}

export function createLeitner({ maximumIntervalDays: cap }: Pick<LearningPolicy, 'maximumIntervalDays'>):
  Scheduler<LeitnerState, LeitnerLog, 'leitner:1'> {
  if (!Number.isInteger(cap) || cap < 1 || cap > 36500) throw new RangeError('Invalid maximumIntervalDays');

  // Replay can include grades and dates from other methods. Only live submissions are binary.
  function review(current: LeitnerState, rating: GradeName, at: ISOInstant) {
    const { schedule, box } = current;
    if (!Number.isInteger(box) || !Object.hasOwn(days, box)) throw new RangeError('Invalid Leitner box');
    if (!['again', 'hard', 'good', 'easy'].includes(rating)) throw new RangeError('Unknown rating');
    const now = asDate(at).getTime();
    if (now < asDate(schedule.lastReviewAt ?? schedule.dueAt).getTime())
      throw new RangeError('Review predates card history');
    const next = rating === 'again' ? 1 : promote[box];
    const due = new Date(now + Math.min(days[next], cap) * 86_400_000);
    if (!Number.isFinite(due.getTime())) throw new RangeError('Invalid Leitner due date');
    const dueAt = iso(due);
    const state: LeitnerState = Object.freeze({
      schedulerId: 'leitner:1', box: next,
      schedule: Object.freeze({ dueAt, lastReviewAt: at, isNew: false, phase: 'review' }),
    });
    return { state, revlog: Object.freeze({ reviewTime: at, box: next, dueAt }) };
  }

  return {
    id: 'leitner:1', version: 'leitner:1',
    liveGrades: Object.freeze(['again', 'good'] as const),
    initial(_id, at) {
      asDate(at);
      return Object.freeze({
        schedulerId: 'leitner:1', box: 1,
        schedule: Object.freeze({ dueAt: at, lastReviewAt: null, isNew: true, phase: 'new' }),
      });
    },
    review,
    preview(state, at) {
      const again = review(state, 'again', at).state.schedule.dueAt;
      const good = review(state, 'good', at).state.schedule.dueAt;
      return Object.freeze({ again, hard: good, good, easy: good });
    },
    estimatedRecall: () => null,
  };
}
