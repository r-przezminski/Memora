// Etykiety interwałów na przyciskach ocen (z GET /cards/{id}/preview). Serwer losuje rozrzut
// (fuzz FSRS) przy zapisie, więc dla dni pokazujemy przybliżenie „~”.

export function intervalLabel(dueIso: string, now: Date, locale: string): string {
  const ms = new Date(dueIso).getTime() - now.getTime();
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const unit = (value: number, u: 'minute' | 'hour' | 'day' | 'month' | 'year') =>
    new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: u,
      unitDisplay: 'narrow',
      maximumFractionDigits: 1,
    }).format(value);
  if (minutes < 60) return unit(minutes, 'minute');
  const hours = minutes / 60;
  if (hours < 24) return unit(Math.round(hours), 'hour');
  const days = hours / 24;
  if (days < 30) return `~${unit(Math.round(days), 'day')}`;
  if (days < 365) return `~${unit(Math.round((days / 30.4) * 10) / 10, 'month')}`;
  return `~${unit(Math.round((days / 365) * 10) / 10, 'year')}`;
}
