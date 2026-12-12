import { FIELD_REGISTRY, parseFilter } from '@memora/filters';
import {
  emptyDraft,
  facetValue,
  fromAst,
  issuesAt,
  newCondition,
  ownIssues,
  pathString,
  replaceAt,
  setFacet,
  toAst,
  withFolder,
  withOperator,
  type FilterNode,
} from './model';
import { decodeFilter, encodeFilter } from './url-codec';

const def = (target: 'card' | 'resource', field: string) => {
  const fields = FIELD_REGISTRY[target] as Record<string, Parameters<typeof newCondition>[0]>;
  const d = fields[field];
  if (!d) throw new Error(field);
  return d;
};

describe('filter model', () => {
  it('new conditions from the registry are valid AST for every simple field type', () => {
    for (const field of ['state', 'reps', 'due', 'text', 'tags', 'suspended', 'folder']) {
      const cond = newCondition(def('card', field), field);
      const draft = { ...emptyDraft('card'), root: { op: 'and' as const, items: [cond] } };
      const needsInput = ['state', 'tags', 'folder', 'text'].includes(field);
      let ok = true;
      try {
        parseFilter(toAst(draft));
      } catch {
        ok = false;
      }
      expect(ok, field).toBe(!needsInput); // puste listy i tekst czekają na wartość użytkownika
    }
  });

  it('changing the operator keeps compatible values and resets others', () => {
    const reps = def('card', 'reps');
    const c = { field: 'reps', cond: 'gte', value: 3 };
    expect(withOperator(c, reps, 'lt').value).toBe(3);
    expect(withOperator(c, reps, 'between').value).toEqual([0, 10]);
    const folder = def('card', 'folder');
    expect(withOperator({ field: 'folder', cond: 'isRoot' }, folder, 'in')).toEqual({
      field: 'folder',
      cond: 'in',
      value: [],
      includeDescendants: true,
    });
    expect(
      withOperator(
        { field: 'folder', cond: 'in', value: ['x'], includeDescendants: false },
        folder,
        'isRoot',
      ),
    ).toEqual({ field: 'folder', cond: 'isRoot' });
  });

  it('paths match parseFilter issue paths; replace and remove nodes immutably', () => {
    const root: FilterNode = {
      op: 'and',
      items: [
        { field: 'reps', cond: 'gte', value: 1 },
        { op: 'not', item: { op: 'or', items: [{ field: 'lapses', cond: 'gte', value: 'x' }] } },
      ],
    };
    const steps = [
      { kind: 'items', index: 1 },
      { kind: 'item' },
      { kind: 'items', index: 0 },
    ] as const;
    expect(pathString(steps)).toBe('where.items[1].item.items[0]');
    let issues: { path: string; message: string }[] = [];
    try {
      parseFilter({ v: 1, target: 'card', where: root });
    } catch (e) {
      issues = [...(e as { issues: { path: string; message: string }[] }).issues];
    }
    expect(issuesAt(issues, pathString(steps))).toHaveLength(1);
    expect(ownIssues(issues, 'where.items[1]')).toEqual([]); // problem należy do dziecka
    const replaced = replaceAt(root, steps, { field: 'lapses', cond: 'gte', value: 2 });
    expect(() => parseFilter({ v: 1, target: 'card', where: replaced })).not.toThrow();
    const removed = replaceAt(root, [{ kind: 'items', index: 1 }, { kind: 'item' }], null);
    expect(removed && 'items' in removed ? removed.items : null).toHaveLength(1); // usunięcie wnętrza usuwa też negację
  });

  it('AST round trip, folder combination and facets', () => {
    let d = emptyDraft('resource');
    expect(toAst(d)).toEqual({
      v: 1,
      target: 'resource',
      sort: [{ field: 'updatedAt', dir: 'desc' }],
    });
    d = setFacet(d, 'type', 'in', ['link', 'video']);
    d = setFacet(d, 'text', 'contains', 'krebs');
    expect(facetValue(d, 'type', 'in')).toEqual(['link', 'video']);
    d = setFacet(d, 'type', 'in', []);
    expect(d.root.items).toEqual([{ field: 'text', cond: 'contains', value: 'krebs' }]);
    const ast = toAst(d);
    expect(fromAst(ast, 'card')).toEqual(d);
    expect(
      fromAst({ v: 1, target: 'card', where: { field: 'reps', cond: 'gt', value: 1 } }, 'resource')
        .root.items,
    ).toHaveLength(1);
    const combined = withFolder(ast, '00000000-0000-7000-8000-000000000001');
    expect(() => parseFilter(combined)).not.toThrow();
    expect(withFolder(toAst(emptyDraft('card')), null)).toEqual(toAst(emptyDraft('card')));
  });
});

describe('url codec', () => {
  it('round-trips compressed JSON and rejects garbage', async () => {
    const value = {
      v: 1,
      target: 'card',
      where: {
        op: 'and',
        items: Array.from({ length: 20 }, (_, i) => ({ field: 'reps', cond: 'gte', value: i })),
      },
    };
    const encoded = await encodeFilter(value);
    expect(encoded).toMatch(/^[zj][A-Za-z0-9_-]+$/);
    expect(encoded.length).toBeLessThan(JSON.stringify(value).length);
    expect(await decodeFilter(encoded)).toEqual(value);
    for (const bad of ['', 'x123', 'zzzz', 'j!!!', null, 'z'.repeat(9000)])
      expect(await decodeFilter(bad)).toBeNull();
  });
});
