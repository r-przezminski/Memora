import { describe, expect, it } from 'vitest';
import { resolveDay, resolveRelative, type DayContext } from './dates.js';

const warsaw: DayContext = { timezone: 'Europe/Warsaw', dayStartHour: 4 };
const at = (iso: string): Date => new Date(iso);
const hours = (a: Date, b: Date): number => (b.getTime() - a.getTime()) / 3_600_000;

describe('resolveDay', () => {
  it('day starts at dayStartHour in the user time zone', () => {
    // 11.12.2026 10:00 w Warszawie (CET, UTC+1)
    const day = resolveDay(warsaw, at('2026-12-11T09:00:00Z'));
    expect(day.start.toISOString()).toBe('2026-12-11T03:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-12-12T03:00:00.000Z');
  });

  it('before dayStartHour still belongs to the previous logical day', () => {
    // 11.12 03:59 lokalnie → dzień logiczny 10.12
    const day = resolveDay(warsaw, at('2026-12-11T02:59:00Z'));
    expect(day.start.toISOString()).toBe('2026-12-10T03:00:00.000Z');
    // dokładnie 04:00 → już 11.12
    expect(resolveDay(warsaw, at('2026-12-11T03:00:00Z')).start.toISOString()).toBe(
      '2026-12-11T03:00:00.000Z',
    );
  });

  it('spring-forward day has 23 hours, fall-back day has 25 hours', () => {
    // 2026: zmiana na czas letni 29.03, na zimowy 25.10 (o 02:00/03:00 lokalnie, przed 04:00)
    const spring = resolveDay(warsaw, at('2026-03-28T12:00:00Z'));
    expect(spring.start.toISOString()).toBe('2026-03-28T03:00:00.000Z');
    expect(hours(spring.start, spring.end)).toBe(23);
    const autumn = resolveDay(warsaw, at('2026-10-24T12:00:00Z'));
    expect(hours(autumn.start, autumn.end)).toBe(25);
    const normal = resolveDay(warsaw, at('2026-03-30T12:00:00Z'));
    expect(hours(normal.start, normal.end)).toBe(24);
  });

  it('works for midnight start and for time zones east of UTC', () => {
    const tokyo: DayContext = { timezone: 'Asia/Tokyo', dayStartHour: 0 };
    const day = resolveDay(tokyo, at('2026-12-11T16:00:00Z')); // 12.12 01:00 w Tokio
    expect(day.start.toISOString()).toBe('2026-12-11T15:00:00.000Z');
  });

  it('handles the year boundary', () => {
    const day = resolveDay(warsaw, at('2027-01-01T01:00:00Z')); // 01.01 02:00 lokalnie → 31.12
    expect(day.start.toISOString()).toBe('2026-12-31T03:00:00.000Z');
    expect(day.end.toISOString()).toBe('2027-01-01T03:00:00.000Z');
  });
});

describe('resolveRelative', () => {
  const now = at('2026-12-11T09:00:00Z'); // piątek 11.12, 10:00 lokalnie

  it('now with and without offset (keeps wall-clock time across DST)', () => {
    expect(resolveRelative({ kind: 'rel', anchor: 'now' }, warsaw, now).toISOString()).toBe(
      now.toISOString(),
    );
    // 28.03 10:00 CET + 1 dzień = 29.03 10:00 CEST (23 h później)
    const before = at('2026-03-28T09:00:00Z');
    const r = resolveRelative({ kind: 'rel', anchor: 'now', offsetDays: 1 }, warsaw, before);
    expect(r.toISOString()).toBe('2026-03-29T08:00:00.000Z');
  });

  it('startOfToday / endOfToday with offsets', () => {
    expect(
      resolveRelative({ kind: 'rel', anchor: 'startOfToday' }, warsaw, now).toISOString(),
    ).toBe('2026-12-11T03:00:00.000Z');
    expect(resolveRelative({ kind: 'rel', anchor: 'endOfToday' }, warsaw, now).toISOString()).toBe(
      '2026-12-12T03:00:00.000Z',
    );
    expect(
      resolveRelative(
        { kind: 'rel', anchor: 'startOfToday', offsetDays: -7 },
        warsaw,
        now,
      ).toISOString(),
    ).toBe('2026-12-04T03:00:00.000Z');
  });

  it('startOfWeek is the ISO Monday of the logical day', () => {
    expect(resolveRelative({ kind: 'rel', anchor: 'startOfWeek' }, warsaw, now).toISOString()).toBe(
      '2026-12-07T03:00:00.000Z',
    );
    // Poniedziałek 03:00 lokalnie to jeszcze niedziela logiczna → poprzedni tydzień.
    const mondayEarly = at('2026-12-07T02:00:00Z');
    expect(
      resolveRelative({ kind: 'rel', anchor: 'startOfWeek' }, warsaw, mondayEarly).toISOString(),
    ).toBe('2026-11-30T03:00:00.000Z');
  });

  it('startOfMonth across DST (start of March vs April offsets differ)', () => {
    expect(
      resolveRelative({ kind: 'rel', anchor: 'startOfMonth' }, warsaw, now).toISOString(),
    ).toBe('2026-12-01T03:00:00.000Z');
    const april = at('2026-04-15T10:00:00Z');
    expect(
      resolveRelative({ kind: 'rel', anchor: 'startOfMonth' }, warsaw, april).toISOString(),
    ).toBe('2026-04-01T02:00:00.000Z');
  });
});
