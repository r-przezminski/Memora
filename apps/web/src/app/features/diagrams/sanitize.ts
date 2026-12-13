import DOMPurify from 'dompurify';

// Oczyszczanie SVG z Mermaida (D-87): trzecia warstwa po securityLevel 'strict' i etykietach bez
// HTML. Profil SVG DOMPurify (bez skryptów, uchwytów zdarzeń i adresów javascript:), bez
// foreignObject (HTML w SVG) i bez odnośników: diagram jest obrazem, nie nawigacją.
// <style> zostaje, bo Mermaid koloruje nim diagram (motyw i klasy węzłów).

const FORBID_TAGS = ['foreignObject', 'a', 'script', 'iframe', 'object', 'embed', 'image', 'use'];
const FORBID_ATTR = ['href', 'xlink:href', 'src', 'action', 'formaction'];

export function sanitizeSvg(svg: string): string {
  return DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['style'],
    FORBID_TAGS,
    FORBID_ATTR,
  });
}
