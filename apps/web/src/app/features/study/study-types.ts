import type { BodyOf, ResponseOf } from '../../core/api/api-client';

// Typy nauki z API (schema.gen.ts) i opis źródła kolejki.
export type StudyCard = ResponseOf<'/api/v1/study/batch', 'get'>[number];
export type StudyCounts = ResponseOf<'/api/v1/study/counts', 'get'>;
export type RatingPreview = ResponseOf<'/api/v1/cards/{id}/preview', 'get'>;
export type AnswerBody = BodyOf<'/api/v1/study/answer', 'post'>;
export type Rating = 1 | 2 | 3 | 4;
export const RATINGS: readonly Rating[] = [1, 2, 3, 4];

/** Źródło kolejki (D-80): wszystko, folder z podfolderami albo zapisany filtr kart. */
export type StudySource =
  { kind: 'all' } | { kind: 'folder'; id: string } | { kind: 'saved'; id: string };
export type CramOrder = 'random' | 'due' | 'lapses';

/** "all" | "folder:<id>" | "saved:<id>" (parametr ?source= w adresie). */
export function parseSource(raw: string | null | undefined): StudySource {
  const m = /^(folder|saved):([0-9a-f-]{36})$/i.exec(raw ?? '');
  if (!m?.[2]) return { kind: 'all' };
  return m[1] === 'folder' ? { kind: 'folder', id: m[2] } : { kind: 'saved', id: m[2] };
}

export function sourceParam(source: StudySource): string {
  return source.kind === 'all' ? 'all' : `${source.kind}:${source.id}`;
}

/** Parametry zapytania kolejki (GET /study/counts, /study/batch). */
export function sourceQuery(source: StudySource): { folderId?: string; savedFilterId?: string } {
  if (source.kind === 'folder') return { folderId: source.id };
  if (source.kind === 'saved') return { savedFilterId: source.id };
  return {};
}

/** Ciało cramu: folder jako filtr AST, zapisany filtr przez id. */
export function cramSource(source: StudySource): {
  filter?: Record<string, unknown>;
  savedFilterId?: string;
} {
  if (source.kind === 'folder') {
    return {
      filter: {
        v: 1,
        target: 'card',
        where: { field: 'folder', cond: 'in', value: [source.id], includeDescendants: true },
      },
    };
  }
  if (source.kind === 'saved') return { savedFilterId: source.id };
  return {};
}
