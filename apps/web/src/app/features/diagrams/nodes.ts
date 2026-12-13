// Węzły diagramu w wyrenderowanym SVG (kotwica {type:'node', id}, D-87). Mermaid nadaje grupie
// węzła schematu blokowego id "<id-svg>-flowchart-<id-węzła>-<numer>"; po nim szukamy węzła.
// Inne typy diagramów nie mają kotwic węzłów (na razie).

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Grupa węzła o podanym identyfikatorze (z pliku źródłowego) albo null. */
export function findNode(svg: Element, id: string): Element | null {
  const pattern = new RegExp(`^${escape(svg.id)}-flowchart-${escape(id)}-\\d+$`);
  for (const g of svg.querySelectorAll('g.node')) if (pattern.test(g.id)) return g;
  return null;
}

/** Podświetla węzeł kotwicy (i zdejmuje poprzednie podświetlenie); false, gdy węzła nie ma. */
export function highlightNode(svg: Element, id: string | null): boolean {
  for (const old of svg.querySelectorAll('.anchor-node')) old.classList.remove('anchor-node');
  if (!id) return true;
  const node = findNode(svg, id);
  if (!node) return false;
  node.classList.add('anchor-node');
  node.scrollIntoView?.({ block: 'center', inline: 'center' });
  return true;
}
