import { asDate, iso } from './instant.ts';
import type { GradeName, ISOInstant, LearningPolicy } from './lexora-learning-engine.ts';
import type { Scheduler, ScheduleView } from './scheduler.ts';

const quality = { again: 2, hard: 3, good: 4, easy: 5 } as const;
const DAY = 86_400_000;

export interface SM2State {
  readonly schedulerId: 'sm2:1';
  readonly schedule: ScheduleView;
  readonly sm2: Readonly<{ ease: number; streak: number; intervalDays: number }>;
}
export interface SM2Log {
  readonly reviewTime: ISOInstant;
  readonly quality: number;
  readonly dueAt: ISOInstant;
}

export function createSM2({ maximumIntervalDays: cap }: Pick<LearningPolicy, 'maximumIntervalDays'>):
  Scheduler<SM2State, SM2Log, 'sm2:1'> {
  if (!Number.isInteger(cap) || cap < 1 || cap > 36500) throw new RangeError('Invalid maximumIntervalDays');

  function review(current: SM2State, rating: GradeName, at: ISOInstant) {
    if (!Object.hasOwn(quality, rating)) throw new RangeError('Unknown rating');
    const now = asDate(at).getTime();
    const { schedule, sm2 } = current;
    // Historical observations can precede this method's computed due time.
    if (now < asDate(schedule.lastReviewAt ?? schedule.dueAt).getTime())
      throw new RangeError('Review predates card history');
    if (!Number.isSafeInteger(sm2.streak) || sm2.streak < 0 ||
        !Number.isInteger(sm2.intervalDays) || sm2.intervalDays < (schedule.isNew ? 0 : 1) ||
        sm2.intervalDays > cap || !Number.isFinite(sm2.ease) || sm2.ease < 1.3)
      throw new RangeError('Invalid SM-2 state');
    const q = quality[rating];
    const streak = q < 3 ? 0 : sm2.streak + 1;
    // Hundredths keep an exact whole-day product from rounding up by a day.
    const delta = 5 - q;
    const previous = Math.round(sm2.ease * 100);
    const ease100 = q < 3 ? previous : Math.max(130, previous + 10 - delta * (8 + delta * 2));
    const product = sm2.intervalDays * ease100;
    if (!Number.isSafeInteger(product) || !Number.isSafeInteger(streak) ||
        !Number.isSafeInteger(ease100))
      throw new RangeError('Invalid SM-2 state');
    const days = streak <= 1 ? 1 : streak === 2 ? 6 : Math.ceil(product / 100);
    const intervalDays = Math.min(days, cap);
    const due = new Date(now + intervalDays * DAY);
    if (intervalDays < 1 || !Number.isFinite(due.getTime())) throw new RangeError('Invalid SM-2 due date');
    const dueAt = iso(due);
    const state: SM2State = Object.freeze({
      schedulerId: 'sm2:1',
      schedule: Object.freeze({ dueAt, lastReviewAt: at, isNew: false, phase: 'review' }),
      sm2: Object.freeze({ ease: ease100 / 100, streak, intervalDays }),
    });
    return { state, revlog: Object.freeze({ reviewTime: at, quality: q, dueAt }) };
  }

  return {
    id: 'sm2:1', version: 'sm2:1',
    initial(_id, at) {
      asDate(at);
      return Object.freeze({
        schedulerId: 'sm2:1',
        schedule: Object.freeze({ dueAt: at, lastReviewAt: null, isNew: true, phase: 'new' }),
        sm2: Object.freeze({ ease: 2.5, streak: 0, intervalDays: 0 }),
      });
    },
    review,
    preview(state, at) {
      const due = (grade: GradeName) => review(state, grade, at).state.schedule.dueAt;
      return Object.freeze({ again: due('again'), hard: due('hard'), good: due('good'), easy: due('easy') });
    },
    estimatedRecall: () => null,
  };
}
