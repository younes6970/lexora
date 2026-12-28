import type { GradeName, ISOInstant, LearningPolicy } from './lexora-learning-engine.ts';
import { createLeitner, type LeitnerState, type LeitnerLog } from './leitner.ts';
import { createSM2, type SM2State, type SM2Log } from './sm2.ts';
import { createFSRS, SCHEDULER_VERSION, type FSRSState, type StoredReviewLog } from './fsrs.ts';

export { SCHEDULER_VERSION };
export interface ScheduleView {
  readonly dueAt: ISOInstant;
  readonly lastReviewAt: ISOInstant | null;
  readonly isNew: boolean;
  readonly phase: 'new' | 'learning' | 'review' | 'inactive';
}

// Each registered state carries its own schedulerId discriminant and model fields.
export type SchedulerState = FSRSState | SM2State | LeitnerState;
export type ReviewLog = StoredReviewLog | SM2Log | LeitnerLog;

export interface Scheduler<S extends {schedulerId: string; schedule: ScheduleView}, Log, Version extends string> {
  readonly id: S['schedulerId'];
  readonly version: Version;
  readonly liveGrades?: readonly GradeName[];
  initial(id: string, at: ISOInstant): S;
  review(state: S, rating: GradeName, at: ISOInstant): { state: S; revlog: Log };
  preview(state: S, at: ISOInstant): Readonly<Record<GradeName, ISOInstant>>;
  estimatedRecall(state: S, at: ISOInstant): number | null;
}

export function createScheduler(id: string, policy: Readonly<LearningPolicy>) {
  switch (id) {
    case 'leitner:1': return createLeitner(policy);
    case 'sm2:1': return createSM2(policy);
    case 'fsrs:7': return createFSRS(policy);
    default: throw new RangeError('Unsupported scheduler ID/version: ' + id);
  }
}
