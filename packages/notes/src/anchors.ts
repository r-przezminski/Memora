// Kotwice źródła notatki (notes.source_anchor; pkt 6 specyfikacji, D-74). Rodzaj kotwicy zależy
// od typu zasobu źródłowego:
//   diagram          {type:'node', id}        identyfikator węzła Mermaid
//   plik PDF         {type:'page', page}      numer strony od 1 (≤ liczby stron, gdy znana)
//   film             {type:'time', seconds}   sekunda od początku (liczba całkowita)
//   dokument         {type:'heading', slug}   slug nagłówka Markdown
//   link, inne pliki brak kotwicy (tylko samo źródło)
// Czyste funkcje współdzielone przez API (walidacja zapisu) i web (budowanie kotwic).

export type SourceAnchor =
  | { readonly type: 'node'; readonly id: string }
  | { readonly type: 'page'; readonly page: number }
  | { readonly type: 'time'; readonly seconds: number }
  | { readonly type: 'heading'; readonly slug: string };

export type AnchorKind = SourceAnchor['type'];

export interface AnchorTarget {
  readonly resourceType: string;
  /** Typ pliku (zasób `file`), wykryty po zawartości. */
  readonly mime?: string | null;
  /** Liczba stron, jeśli już znana (po ekstrakcji PDF). */
  readonly pages?: number | null;
}

export const MAX_ANCHOR_SECONDS = 7 * 24 * 3600;
const NODE_ID = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,199}$/;
const SLUG = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,199}$/u;

/** Jaki rodzaj kotwicy przyjmuje zasób (null = żaden). */
export function anchorKindFor(target: AnchorTarget): AnchorKind | null {
  switch (target.resourceType) {
    case 'diagram':
      return 'node';
    case 'video':
      return 'time';
    case 'document':
      return 'heading';
    case 'file':
      return target.mime === 'application/pdf' ? 'page' : null;
    default:
      return null;
  }
}

export type AnchorCheck = { ok: true; anchor: SourceAnchor } | { ok: false; message: string };

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Sprawdza kotwicę względem zasobu; zwraca znormalizowaną kotwicę (bez nadmiarowych pól). */
export function checkAnchor(anchor: unknown, target: AnchorTarget): AnchorCheck {
  const kind = anchorKindFor(target);
  if (kind === null)
    return { ok: false, message: `a ${target.resourceType} source takes no anchor` };
  if (!isPlainObject(anchor)) return { ok: false, message: 'anchor must be an object' };
  if (anchor['type'] !== kind)
    return { ok: false, message: `expected an anchor of type "${kind}"` };
  const extra = Object.keys(anchor).filter((k) => k !== 'type' && k !== KEY[kind]);
  if (extra.length > 0) return { ok: false, message: `unknown anchor fields: ${extra.join(', ')}` };
  const value = anchor[KEY[kind]];
  switch (kind) {
    case 'node':
      return typeof value === 'string' && NODE_ID.test(value)
        ? { ok: true, anchor: { type: 'node', id: value } }
        : {
            ok: false,
            message: 'id must be a Mermaid node id (letters, digits, _ . : -; up to 200)',
          };
    case 'heading':
      return typeof value === 'string' && SLUG.test(value)
        ? { ok: true, anchor: { type: 'heading', slug: value } }
        : { ok: false, message: 'slug must be a heading slug (letters, digits, _ -; up to 200)' };
    case 'page': {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 1)
        return { ok: false, message: 'page must be an integer ≥ 1' };
      if (target.pages != null && value > target.pages)
        return { ok: false, message: `the document has ${target.pages} pages` };
      return { ok: true, anchor: { type: 'page', page: value } };
    }
    case 'time':
      return typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 0 &&
        value <= MAX_ANCHOR_SECONDS
        ? { ok: true, anchor: { type: 'time', seconds: value } }
        : { ok: false, message: `seconds must be an integer between 0 and ${MAX_ANCHOR_SECONDS}` };
  }
}

const KEY: Record<AnchorKind, string> = {
  node: 'id',
  page: 'page',
  time: 'seconds',
  heading: 'slug',
};
