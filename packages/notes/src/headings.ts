// Slugi nagłówków dokumentu Markdown (kotwica {type:'heading', slug}, D-74, D-84). Renderer
// dokumentu (web) nadaje nimi atrybut nagłówkom i z tych samych slugów podpowiada kotwice w edytorze
// notatki, więc kotwica wpisana w notatce trafia w nagłówek. Litery spoza ASCII (np. polskie) zostają; zgodne z SLUG
// w anchors.ts.

/** Slug z tekstu nagłówka: małe litery, spacje → "-", tylko litery, cyfry, "_" i "-". */
export function headingSlug(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^[-_]+|-+$/g, '')
    .slice(0, 200);
}

/**
 * Slugi kolejnych nagłówków z rozróżnieniem powtórzeń: drugi „Wstęp” to "wstęp-2" (jak w GitHubie).
 * Pusty slug (nagłówek z samych znaków specjalnych) dostaje "sekcja", "sekcja-2"…
 */
export function uniqueSlugs(texts: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return texts.map((text) => {
    const base = headingSlug(text) || 'sekcja';
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  });
}
