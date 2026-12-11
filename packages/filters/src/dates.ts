import { TZDate } from '@date-fns/tz';

// Jedyna definicja "dzisiaj" w systemie (niezmiennik 5). Dzień logiczny zaczyna się
// o godzinie `dayStartHour` w strefie użytkownika i nosi datę kalendarzową, w której się zaczął.
// Przy zmianie czasu doba ma 23 lub 25 godzin; granice liczymy zawsze z pól daty w strefie,
// nigdy przez dodawanie 24 h. Uwaga: `dayStartHour` 2–3 w strefach z DST trafia w nieistniejącą
// lub podwójną godzinę – TZDate przesuwa wtedy granicę (odradzamy takie ustawienie w UI).

export interface DayContext {
  /** Strefa IANA, np. "Europe/Warsaw". */
  readonly timezone: string;
  /** Godzina początku dnia logicznego, 0–23. */
  readonly dayStartHour: number;
}

export interface DayRange {
  /** Początek dnia logicznego (włącznie). */
  readonly start: Date;
  /** Początek następnego dnia logicznego (wyłącznie). */
  readonly end: Date;
}

/** Data kalendarzowa dnia logicznego (miesiąc 0–11, jak w Date). */
interface LogicalDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

export const RELATIVE_ANCHORS = [
  'now',
  'startOfToday',
  'endOfToday',
  'startOfWeek',
  'startOfMonth',
] as const;
export type RelativeAnchor = (typeof RELATIVE_ANCHORS)[number];

export interface RelativeDate {
  readonly kind: 'rel';
  readonly anchor: RelativeAnchor;
  /** Przesunięcie w dniach logicznych (dla "now": w dniach kalendarzowych z zachowaniem godziny). */
  readonly offsetDays?: number;
}

export interface AbsoluteDate {
  readonly kind: 'abs';
  /** ISO 8601 z jawnym przesunięciem strefy, np. "2026-12-11T10:00:00+01:00". */
  readonly at: string;
}

export type DateValue = AbsoluteDate | RelativeDate;

function logicalDate(ctx: DayContext, now: Date): LogicalDate {
  const local = new TZDate(now.getTime(), ctx.timezone);
  // Przed godziną startu jesteśmy jeszcze w poprzednim dniu logicznym.
  const shift = local.getHours() < ctx.dayStartHour ? -1 : 0;
  const d = new TZDate(
    local.getFullYear(),
    local.getMonth(),
    local.getDate() + shift,
    12,
    0,
    0,
    0,
    ctx.timezone,
  );
  return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
}

/** Początek dnia logicznego dla daty kalendarzowej przesuniętej o `offsetDays` (przepełnienie dni jest normalizowane). */
function dayBoundary(ctx: DayContext, date: LogicalDate, offsetDays = 0): Date {
  const t = new TZDate(
    date.year,
    date.month,
    date.day + offsetDays,
    ctx.dayStartHour,
    0,
    0,
    0,
    ctx.timezone,
  );
  return new Date(t.getTime());
}

/** Dzień logiczny zawierający chwilę `now`. */
export function resolveDay(ctx: DayContext, now: Date): DayRange {
  const date = logicalDate(ctx, now);
  return { start: dayBoundary(ctx, date), end: dayBoundary(ctx, date, 1) };
}

/** Rozwiązuje datę względną w momencie wykonania (zapisane filtry przechowują wartości względne). */
export function resolveRelative(value: RelativeDate, ctx: DayContext, now: Date): Date {
  const offset = value.offsetDays ?? 0;
  const date = logicalDate(ctx, now);
  switch (value.anchor) {
    case 'now': {
      if (offset === 0) return new Date(now.getTime());
      const local = new TZDate(now.getTime(), ctx.timezone);
      const moved = new TZDate(
        local.getFullYear(),
        local.getMonth(),
        local.getDate() + offset,
        local.getHours(),
        local.getMinutes(),
        local.getSeconds(),
        local.getMilliseconds(),
        ctx.timezone,
      );
      return new Date(moved.getTime());
    }
    case 'startOfToday':
      return dayBoundary(ctx, date, offset);
    case 'endOfToday':
      return dayBoundary(ctx, date, 1 + offset);
    case 'startOfWeek': {
      // Tydzień ISO: poniedziałek. getDay(): 0 = niedziela.
      const weekday = new Date(Date.UTC(date.year, date.month, date.day)).getUTCDay();
      const sinceMonday = (weekday + 6) % 7;
      return dayBoundary(ctx, date, offset - sinceMonday);
    }
    case 'startOfMonth':
      return dayBoundary(ctx, { year: date.year, month: date.month, day: 1 }, offset);
  }
}

/** Data bezwzględna albo względna → konkretna chwila. */
export function resolveDateValue(value: DateValue, ctx: DayContext, now: Date): Date {
  return value.kind === 'abs' ? new Date(value.at) : resolveRelative(value, ctx, now);
}
