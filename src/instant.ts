import type { ISOInstant } from './lexora-learning-engine.ts';
export function asDate(value: ISOInstant): Date {
  if (typeof value !== 'string') throw new RangeError('Expected canonical UTC ISO timestamp');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value)
    throw new RangeError('Timestamp must be UTC ISO, e.g. 2026-12-28T12:00:00.000Z');
  return date;
}
export function iso(date: Date): ISOInstant { return date.toISOString(); }
