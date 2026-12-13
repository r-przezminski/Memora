// Model modułu diagramów (D-88): filtry listy (te same, co w edytorze filtrów biblioteki) i link
// „Nowa fiszka z węzła”. Czyste funkcje.

/** Filtr zasobów: diagramy, opcjonalnie tylko bez żadnej fiszki („diagramy bez fiszek”). */
export function diagramsFilter(withoutCards: boolean): Record<string, unknown> {
  return {
    v: 1,
    target: 'resource',
    where: {
      op: 'and',
      items: [
        { field: 'type', cond: 'in', value: ['diagram'] },
        ...(withoutCards ? [{ field: 'cardCount', cond: 'eq', value: 0 }] : []),
      ],
    },
    sort: [{ field: 'updatedAt', dir: 'desc' }],
  };
}

/** Nowa notatka z diagramem jako źródłem i kotwicą węzła (edytor notatki czyta ?anchor=). */
export function newNoteLink(
  diagramId: string,
  folderId: string | null,
  nodeId: string | null,
): { readonly path: string; readonly query: Readonly<Record<string, string | null>> } {
  return {
    path: '/library/notes/new',
    query: { source: diagramId, folder: folderId, anchor: nodeId },
  };
}
