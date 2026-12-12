import { parseCloze } from '@memora/notes';

// Pomocniki edytora notatki (czyste funkcje).

/**
 * Wstawia lukę cloze wokół zaznaczenia: {{cN::zaznaczenie}}. N = największy istniejący numer + 1
 * (albo ten sam co ostatni, gdy `same`). Zwraca nowy tekst i zaznaczenie wewnątrz luki.
 */
export function wrapCloze(
  text: string,
  start: number,
  end: number,
  same = false,
): { text: string; selectionStart: number; selectionEnd: number } {
  const numbers = parseCloze(text).map((c) => c.n);
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  const n = same ? Math.max(max, 1) : max + 1;
  const selected = text.slice(start, end);
  const open = `{{c${n}::`;
  const next = `${text.slice(0, start)}${open}${selected}}}${text.slice(end)}`;
  return {
    text: next,
    selectionStart: start + open.length,
    selectionEnd: start + open.length + selected.length,
  };
}

/** "1:02:03", "2:05", "75" → sekundy; inne → null. */
export function parseTime(raw: string): number | null {
  const value = raw.trim();
  if (!/^\d+(:\d{1,2}){0,2}$/.test(value)) return null;
  const parts = value.split(':').map(Number);
  if (parts.slice(1).some((p) => p >= 60)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

export function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (x: number) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Komunikat checkAnchor (@memora/notes, po angielsku) → klucz tłumaczenia i parametry.
 * Nieznany komunikat → ogólny klucz.
 */
export function anchorErrorKey(message: string): { key: string; params: Record<string, unknown> } {
  const pages = /the document has (\d+) pages/.exec(message);
  if (pages) return { key: 'library.anchor.error.pages', params: { n: Number(pages[1]) } };
  if (/^page must be/.test(message)) return { key: 'library.anchor.error.page', params: {} };
  if (/^seconds must be/.test(message)) return { key: 'library.anchor.error.time', params: {} };
  if (/^id must be/.test(message)) return { key: 'library.anchor.error.node', params: {} };
  if (/^slug must be/.test(message)) return { key: 'library.anchor.error.heading', params: {} };
  if (/takes no anchor/.test(message)) return { key: 'library.anchor.none', params: {} };
  return { key: 'library.anchor.error.invalid', params: {} };
}
