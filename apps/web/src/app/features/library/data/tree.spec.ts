import {
  buildTree,
  canMove,
  descendants,
  pathOf,
  reorder,
  siblings,
  visibleNodes,
  type FolderRecord,
} from './tree';

const f = (id: string, parentId: string | null, position = 0, name = id): FolderRecord => ({
  id,
  parentId,
  name,
  position,
});
const FOLDERS = [
  f('bio', null, 1),
  f('chem', null, 0),
  f('cell', 'bio', 0),
  f('gen', 'bio', 1),
  f('dna', 'gen', 0),
  f('lost', 'missing', 0),
];

describe('folder tree', () => {
  it('builds ordered tree and visible nodes by expansion', () => {
    const tree = buildTree(FOLDERS);
    expect(tree.map((n) => n.folder.id)).toEqual(['chem', 'bio', 'lost']);
    expect(visibleNodes(tree, new Set()).map((n) => n.folder.id)).toEqual(['chem', 'bio', 'lost']);
    const open = visibleNodes(tree, new Set(['bio', 'gen']));
    expect(open.map((n) => `${n.folder.id}:${n.depth}`)).toEqual([
      'chem:0',
      'bio:0',
      'cell:1',
      'gen:1',
      'dna:2',
      'lost:0',
    ]);
    expect(open.find((n) => n.folder.id === 'bio')).toMatchObject({
      hasChildren: true,
      expanded: true,
    });
    expect(siblings(FOLDERS, 'bio').map((x) => x.id)).toEqual(['cell', 'gen']);
  });

  it('descendants, allowed moves and paths', () => {
    expect([...descendants(FOLDERS, 'bio')].sort()).toEqual(['cell', 'dna', 'gen']);
    expect(canMove(FOLDERS, 'bio', 'dna')).toBe(false);
    expect(canMove(FOLDERS, 'bio', 'bio')).toBe(false);
    expect(canMove(FOLDERS, 'dna', 'chem')).toBe(true);
    expect(canMove(FOLDERS, 'dna', null)).toBe(true);
    expect(pathOf(FOLDERS, 'dna')).toEqual(['bio', 'gen', 'dna']);
    expect(pathOf(FOLDERS, null)).toEqual([]);
  });

  it('reorder returns only changed positions; edges are no-ops', () => {
    expect(reorder(FOLDERS, 'gen', -1)).toEqual([
      { id: 'gen', position: 0 },
      { id: 'cell', position: 1 },
    ]);
    expect(reorder(FOLDERS, 'cell', -1)).toEqual([]);
    expect(reorder(FOLDERS, 'gen', 1)).toEqual([]);
    // równe pozycje: kolejność po nazwie, po przesunięciu pozycje 0..n-1
    const tied = [f('a', null, 0), f('b', null, 0), f('c', null, 0)];
    expect(reorder(tied, 'c', -1)).toEqual([
      { id: 'c', position: 1 },
      { id: 'b', position: 2 },
    ]);
  });
});
