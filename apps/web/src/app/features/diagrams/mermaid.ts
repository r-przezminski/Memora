import type MermaidApi from 'mermaid';
import type { AnchorOption } from '../../core/modules/registry';

// Mermaid w przeglądarce (D-87): biblioteka ładowana leniwie (osobny chunk przy pierwszym
// diagramie), konfiguracja bezpieczna: securityLevel 'strict' (bez skryptów i akcji `click`),
// etykiety jako czysty SVG (htmlLabels: false, bez HTML w foreignObject). Klucze konfiguracji,
// które mogłyby to osłabić albo wstrzyknąć CSS, są „secure”: dyrektywa %%{init}%% w źródle
// diagramu ich nie zmieni.

type Mermaid = typeof MermaidApi;

/** Klucze, których nie zmienia dyrektywa w źródle (domyślne Mermaida + nasze). */
export const SECURE_KEYS = [
  'secure',
  'securityLevel',
  'startOnLoad',
  'maxTextSize',
  'suppressErrorRendering',
  'maxEdges',
  'htmlLabels',
  'flowchart',
  'dompurifyConfig',
  'themeCSS',
  'themeVariables',
  'fontFamily',
] as const;

export const MAX_SOURCE = 50_000;

let loading: Promise<Mermaid> | null = null;
let theme: 'default' | 'dark' | null = null;
let counter = 0;

function load(): Promise<Mermaid> {
  loading ??= import('mermaid').then((m) => m.default);
  return loading;
}

async function configured(dark: boolean): Promise<Mermaid> {
  const mermaid = await load();
  const wanted = dark ? 'dark' : 'default';
  if (theme !== wanted) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      theme: wanted,
      maxTextSize: MAX_SOURCE,
      secure: [...SECURE_KEYS],
      suppressErrorRendering: true,
    });
    theme = wanted;
  }
  return mermaid;
}

export type RenderResult =
  | { readonly ok: true; readonly svg: string; readonly type: string }
  | { readonly ok: false; readonly error: string };

/** Źródło → SVG (jeszcze nie oczyszczony: to robi wywołujący przez sanitizeSvg). */
export async function renderMermaid(source: string, dark: boolean): Promise<RenderResult> {
  if (!source.trim()) return { ok: false, error: '' };
  const mermaid = await configured(dark);
  const id = `mmd-${++counter}`;
  try {
    const parsed = await mermaid.parse(source);
    const { svg } = await mermaid.render(id, source);
    return { ok: true, svg, type: parsed ? parsed.diagramType : '' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    // Mermaid zostawia tymczasowy kontener w <body> po błędzie.
    for (const leftover of document.querySelectorAll(`#${id}, #d${id}`)) leftover.remove();
  }
}

/** Węzły schematu blokowego (identyfikator i etykieta) – podpowiedzi kotwic w notatce. */
export async function flowchartNodes(source: string): Promise<AnchorOption[]> {
  if (!source.trim()) return [];
  const mermaid = await configured(false);
  const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
  const db = diagram.db as { getVertices?: () => Map<string, { id: string; text?: string }> };
  if (!db.getVertices) return [];
  return [...db.getVertices().values()].map((v) => ({
    value: v.id,
    label: v.text && v.text !== v.id ? `${v.id}: ${v.text}` : v.id,
  }));
}
