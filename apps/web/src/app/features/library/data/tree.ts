// Drzewo folderów (czyste funkcje): budowa z płaskiej listy API, widoczne węzły po rozwinięciu,
// potomkowie (zakaz przeniesienia do własnego potomka – API i tak zwraca 409 FOLDER_CYCLE),
// ścieżka i kolejność rodzeństwa (position, potem nazwa).

export interface FolderRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly position: number;
}

export interface TreeNode<F extends FolderRecord = FolderRecord> {
  readonly folder: F;
  readonly children: TreeNode<F>[];
  readonly depth: number;
}

export interface VisibleNode<F extends FolderRecord = FolderRecord> {
  readonly folder: F;
  readonly depth: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
}

const bySiblingOrder = (a: FolderRecord, b: FolderRecord) =>
  a.position - b.position || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

/** Rodzeństwo (dzieci danego rodzica, null = korzeń) w kolejności wyświetlania. */
export function siblings<F extends FolderRecord>(
  folders: readonly F[],
  parentId: string | null,
): F[] {
  return folders.filter((f) => f.parentId === parentId).sort(bySiblingOrder);
}

export function buildTree<F extends FolderRecord>(folders: readonly F[]): TreeNode<F>[] {
  const known = new Set(folders.map((f) => f.id));
  const build = (parentId: string | null, depth: number): TreeNode<F>[] =>
    siblings(folders, parentId).map((folder) => ({
      folder,
      depth,
      children: build(folder.id, depth + 1),
    }));
  // Folder z nieznanym rodzicem (np. jeszcze nie wczytanym) trafia do korzenia.
  const orphans = folders.filter((f) => f.parentId !== null && !known.has(f.parentId));
  return [
    ...build(null, 0),
    ...orphans
      .sort(bySiblingOrder)
      .map((folder) => ({ folder, depth: 0, children: build(folder.id, 1) })),
  ];
}

export function visibleNodes<F extends FolderRecord>(
  tree: readonly TreeNode<F>[],
  expanded: ReadonlySet<string>,
): VisibleNode<F>[] {
  const out: VisibleNode<F>[] = [];
  const walk = (nodes: readonly TreeNode<F>[]) => {
    for (const n of nodes) {
      const isOpen = expanded.has(n.folder.id);
      out.push({
        folder: n.folder,
        depth: n.depth,
        hasChildren: n.children.length > 0,
        expanded: isOpen,
      });
      if (isOpen) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

/** Wszyscy potomkowie folderu (bez niego samego). */
export function descendants(folders: readonly FolderRecord[], id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const f of folders) {
      if (f.parentId === current && !out.has(f.id)) {
        out.add(f.id);
        stack.push(f.id);
      }
    }
  }
  return out;
}

/** Czy folder można przenieść pod `target` (null = korzeń). */
export function canMove(
  folders: readonly FolderRecord[],
  id: string,
  target: string | null,
): boolean {
  if (target === id) return false;
  if (target === null) return true;
  return !descendants(folders, id).has(target);
}

/** Nazwy od korzenia do folderu. */
export function pathOf(folders: readonly FolderRecord[], id: string | null): string[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: string[] = [];
  let current = id ? byId.get(id) : undefined;
  for (let guard = 0; current && guard < 100; guard++) {
    out.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return out;
}

/**
 * Przesunięcie folderu o jedno miejsce wśród rodzeństwa: nowe pozycje 0..n-1 w nowej kolejności;
 * zwraca tylko te, które się zmieniły (do PATCH). Pusta lista = ruch niemożliwy.
 */
export function reorder(
  folders: readonly FolderRecord[],
  id: string,
  delta: -1 | 1,
): { id: string; position: number }[] {
  const folder = folders.find((f) => f.id === id);
  if (!folder) return [];
  const list = siblings(folders, folder.parentId);
  const from = list.findIndex((f) => f.id === id);
  const to = from + delta;
  if (to < 0 || to >= list.length) return [];
  const moved = [...list];
  const [item] = moved.splice(from, 1);
  if (item) moved.splice(to, 0, item);
  return moved.flatMap((f, position) => (f.position === position ? [] : [{ id: f.id, position }]));
}
