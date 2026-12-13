import { parseFilter } from '@memora/filters';
import { fileName, svgSize } from './export';
import { flowchartNodes, SECURE_KEYS } from './mermaid';
import { diagramsFilter, newNoteLink } from './model';
import { findNode, highlightNode } from './nodes';
import { sanitizeSvg } from './sanitize';

// Moduł diagramów (D-87): oczyszczanie SVG, węzły kotwic, eksport, konfiguracja Mermaida.
// Sam render wymaga układu SVG przeglądarki (getBBox), więc pełne testy XSS renderu są w e2e.

/** Elementy i atrybuty, które mogłyby wykonać kod albo załadować coś z zewnątrz. */
function dangerous(svg: string): string[] {
  const root = document.createElement('div');
  root.innerHTML = svg;
  const found: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (['script', 'foreignobject', 'iframe', 'object', 'embed', 'a', 'image', 'use'].includes(tag))
      found.push(tag);
    for (const attr of el.attributes) {
      if (attr.name.startsWith('on')) found.push(`${tag}@${attr.name}`);
      if (/href$|^src$/i.test(attr.name)) found.push(`${tag}@${attr.name}`);
      if (/javascript:/i.test(attr.value)) found.push(`${tag}@${attr.name}=javascript`);
    }
  }
  return found;
}

describe('sanitizeSvg', () => {
  it('keeps the drawing and its styles but no scripts, handlers, HTML or links', () => {
    const evil = [
      '<svg xmlns="http://www.w3.org/2000/svg" id="mmd-1" viewBox="0 0 100 50" onload="alert(1)">',
      '<style>#mmd-1 .node rect{fill:#eee}</style>',
      '<script>alert(1)</script>',
      '<g class="node" id="mmd-1-flowchart-A-0" onclick="alert(1)"><rect width="10" height="10"/>',
      '<text>A</text></g>',
      '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></div></foreignObject>',
      '<a href="javascript:alert(1)"><text>link</text></a>',
      '<image href="https://evil.example/t.png"/>',
      '<use href="#mmd-1"/>',
      '<animate attributeName="href" to="javascript:alert(1)"/>',
      '</svg>',
    ].join('');
    const clean = sanitizeSvg(evil);
    expect(dangerous(clean)).toEqual([]);
    expect(clean).toContain('<style>');
    expect(clean).toContain('id="mmd-1-flowchart-A-0"');
    expect(clean).toContain('<rect');
  });
});

describe('diagram nodes', () => {
  const svg = () => {
    const root = document.createElement('div');
    root.innerHTML = sanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" id="mmd-7">' +
        '<g class="node" id="mmd-7-flowchart-A-0"></g>' +
        '<g class="node" id="mmd-7-flowchart-A.b-1"></g>' +
        '<g class="node" id="mmd-7-flowchart-AB-2"></g>' +
        '<g class="edgeLabel" id="mmd-7-flowchart-A-9"></g></svg>',
    );
    return root.querySelector('svg') as SVGSVGElement;
  };

  it('finds a flowchart node by its source id, exactly', () => {
    const s = svg();
    expect(findNode(s, 'A')?.id).toBe('mmd-7-flowchart-A-0');
    expect(findNode(s, 'A.b')?.id).toBe('mmd-7-flowchart-A.b-1');
    expect(findNode(s, 'AB')?.id).toBe('mmd-7-flowchart-AB-2');
    expect(findNode(s, 'B')).toBeNull();
    expect(findNode(s, 'A.')).toBeNull(); // kropka nie jest wzorcem dowolnego znaku
  });

  it('moves the highlight to the anchored node', () => {
    const s = svg();
    expect(highlightNode(s, 'A')).toBe(true);
    expect(highlightNode(s, 'AB')).toBe(true);
    expect([...s.querySelectorAll('.anchor-node')].map((n) => n.id)).toEqual([
      'mmd-7-flowchart-AB-2',
    ]);
    expect(highlightNode(s, 'missing')).toBe(false);
    expect(s.querySelectorAll('.anchor-node')).toHaveLength(0);
  });
});

describe('diagram export', () => {
  it('derives safe file names from titles', () => {
    expect(fileName('Oddychanie komórkowe', 'svg')).toBe('Oddychanie-komórkowe.svg');
    expect(fileName('a/b:c*d?', 'png')).toBe('abcd.png');
    expect(fileName('  ', 'png')).toBe('diagram.png');
  });

  it('reads the drawing size from the viewBox', () => {
    expect(svgSize('<svg viewBox="-8 -8 412.5 120.2">')).toEqual({ width: 413, height: 121 });
    expect(svgSize('<svg>')).toEqual({ width: 800, height: 600 });
  });
});

describe('mermaid configuration', () => {
  it('locks the settings a diagram directive could use to weaken rendering', () => {
    for (const key of ['securityLevel', 'htmlLabels', 'flowchart', 'dompurifyConfig', 'themeCSS'])
      expect(SECURE_KEYS).toContain(key);
  });

  it('lists flowchart nodes as anchor suggestions', async () => {
    const nodes = await flowchartNodes(
      'flowchart LR\n  G[Glikoliza] --> K((Cykl Krebsa))\n  K --> ATP',
    );
    expect(nodes).toEqual([
      { value: 'G', label: 'G: Glikoliza' },
      { value: 'K', label: 'K: Cykl Krebsa' },
      { value: 'ATP', label: 'ATP' },
    ]);
    expect(await flowchartNodes('sequenceDiagram\n  A->>B: hi')).toEqual([]);
  });
});

describe('diagrams module model', () => {
  it('lists diagrams, optionally only those without cards, with a valid filter', () => {
    for (const only of [false, true]) expect(() => parseFilter(diagramsFilter(only))).not.toThrow();
    expect(JSON.stringify(diagramsFilter(true))).toContain('"cardCount"');
    expect(JSON.stringify(diagramsFilter(false))).not.toContain('cardCount');
  });

  it('opens a new note with the diagram as source and the node as anchor', () => {
    expect(newNoteLink('d1', 'f1', 'C')).toEqual({
      path: '/library/notes/new',
      query: { source: 'd1', folder: 'f1', anchor: 'C' },
    });
  });
});
