import type { SourceAnchor } from '@memora/notes';
import type { ResponseOf } from '../../core/api/api-client';
import type { StudyCard } from './study-types';

// Źródło karty w sesji nauki (pkt 6, D-84): kiedy pokazać link, jak odczytać kotwicę i czym
// wyświetlić zasób w panelu. Czyste funkcje (testy bez DOM).

export type SourceResource = ResponseOf<'/api/v1/resources/{id}', 'get'>;

/** Rodzaj widoku w panelu. */
export type SourceView = 'document' | 'video' | 'pdf' | 'image' | 'link' | 'diagram' | 'file';

/**
 * Link do źródła dopiero po odsłonięciu odpowiedzi (źródło może ją zdradzić), chyba że notatka
 * pozwala pokazywać je zawsze.
 */
export function sourceVisible(card: StudyCard | null | undefined, revealed: boolean): boolean {
  return !!card?.sourceResourceId && (revealed || card.sourceReveal === 'always');
}

/** Kotwica z karty (z bazy, już sprawdzona przy zapisie); nieznany kształt = brak kotwicy. */
export function readAnchor(raw: unknown): SourceAnchor | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const a = raw as Record<string, unknown>;
  switch (a['type']) {
    case 'heading':
      return typeof a['slug'] === 'string' ? { type: 'heading', slug: a['slug'] } : null;
    case 'page':
      return Number.isInteger(a['page']) ? { type: 'page', page: a['page'] as number } : null;
    case 'time':
      return Number.isInteger(a['seconds'])
        ? { type: 'time', seconds: a['seconds'] as number }
        : null;
    case 'node':
      return typeof a['id'] === 'string' ? { type: 'node', id: a['id'] } : null;
    default:
      return null;
  }
}

export function sourceView(r: SourceResource): SourceView {
  switch (r.type) {
    case 'document':
      return 'document';
    case 'diagram':
      return 'diagram';
    case 'video':
      return 'video';
    case 'link':
      return r.embed ? 'video' : 'link';
    case 'file': {
      const mime = r.file?.mime ?? '';
      if (mime === 'application/pdf') return 'pdf';
      if (mime.startsWith('image/')) return 'image';
      return 'file';
    }
    default:
      return 'file';
  }
}

/** Pliki do podglądu w przeglądarce (API wydaje dla nich adres z disposition=inline). */
export function inlinePreview(view: SourceView): boolean {
  return view === 'pdf' || view === 'image';
}

/**
 * Adres podglądu PDF w iframe ze stroną z kotwicy (#page=N, przeglądarkowy czytnik PDF).
 * Tylko adresy http(s) z API; inny schemat (np. javascript:) → null.
 */
export function pdfViewerUrl(url: string, page: number | null): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  parsed.hash = page && page > 0 ? `page=${page}` : '';
  return parsed.toString();
}

/** Czas z kotwicy filmu jako m:ss (h:mm:ss). */
export function formatSeconds(total: number): string {
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
