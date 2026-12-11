import { describe, expect, it } from 'vitest';
import { FILTER_LIMITS, FilterValidationError, parseFilter } from './parse.js';
import { fieldKeys, getField, operatorsFor } from './registry.js';

const U1 = '0190f5f6-0000-7000-8000-000000000001';
const U2 = '0190f5f6-0000-7000-8000-000000000002';

function issuesOf(raw: unknown): { path: string; message: string }[] {
  try {
    parseFilter(raw);
  } catch (err) {
    if (err instanceof FilterValidationError) return [...err.issues];
    throw err;
  }
  throw new Error('expected FilterValidationError');
}

const card = (where: unknown, extra: Record<string, unknown> = {}) => ({
  v: 1,
  target: 'card',
  where,
  ...extra,
});

describe('parseFilter: valid input', () => {
  it('parses the example from the spec', () => {
    const ir = parseFilter({
      v: 1,
      target: 'card',
      where: {
        op: 'and',
        items: [
          { field: 'folder', cond: 'in', value: [U1], includeDescendants: true },
          { field: 'tags', cond: 'hasAny', value: [U2] },
          { field: 'due', cond: 'before', value: { kind: 'rel', anchor: 'endOfToday' } },
          { op: 'not', item: { field: 'state', cond: 'in', value: ['new'] } },
          { field: 'lapses', cond: 'gte', value: 3 },
        ],
      },
      sort: [{ field: 'due', dir: 'asc' }],
    });
    expect(ir.target).toBe('card');
    expect(ir.sort).toEqual([{ field: 'due', dir: 'asc' }]);
    expect(ir.where).toMatchObject({ kind: 'group', op: 'and' });
  });

  it('no where = everything; default sort is createdAt desc', () => {
    const ir = parseFilter({ v: 1, target: 'resource' });
    expect(ir.where).toBeNull();
    expect(ir.sort).toEqual([{ field: 'createdAt', dir: 'desc' }]);
  });

  it('folder.in defaults to includeDescendants=true; uuids and lists are deduplicated and lowercased', () => {
    const ir = parseFilter(card({ field: 'folder', cond: 'in', value: [U1, U1.toUpperCase()] }));
    expect(ir.where).toEqual({
      kind: 'cond',
      field: 'folder',
      nullable: true,
      type: 'folder',
      cond: 'in',
      value: [U1],
      includeDescendants: true,
    });
  });

  it('string operators lowercase their values', () => {
    const ir = parseFilter({
      v: 1,
      target: 'resource',
      where: { field: 'domain', cond: 'in', value: ['YouTube.com', 'youtube.com'] },
    });
    expect(ir.where).toMatchObject({ value: ['youtube.com'] });
  });

  it('relations in both directions, nested up to 2 levels', () => {
    parseFilter(
      card({
        field: 'source',
        cond: 'matches',
        value: { field: 'type', cond: 'in', value: ['diagram'] },
      }),
    );
    parseFilter({
      v: 1,
      target: 'resource',
      where: {
        field: 'cards',
        cond: 'anyMatch',
        value: {
          field: 'source',
          cond: 'matches',
          value: { field: 'type', cond: 'in', value: ['diagram'] },
        },
      },
    });
  });

  it('nullable fields accept isNull / isNotNull without a value', () => {
    parseFilter(card({ field: 'lastReviewedAt', cond: 'isNull' }));
    parseFilter({ v: 1, target: 'resource', where: { field: 'sizeBytes', cond: 'isNotNull' } });
  });
});

describe('parseFilter: rejected input', () => {
  it('unknown fields, including prototype keys', () => {
    for (const field of ['nope', '__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(issuesOf(card({ field, cond: 'in', value: ['x'] }))).toEqual([
        { path: 'where.field', message: 'unknown field for card' },
      ]);
    }
  });

  it('unknown properties on any object (also "__proto__" created by JSON.parse)', () => {
    expect(issuesOf(card({ field: 'reps', cond: 'eq', value: 1, extra: true }))).toEqual([
      { path: 'where.extra', message: 'unknown property "extra"' },
    ]);
    const raw: unknown = JSON.parse('{"v":1,"target":"card","__proto__":{"polluted":true}}');
    expect(issuesOf(raw)).toEqual([{ path: '__proto__', message: 'unknown property "__proto__"' }]);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('field only valid for the other target', () => {
    expect(issuesOf(card({ field: 'domain', cond: 'equals', value: 'x' }))[0]?.path).toBe(
      'where.field',
    );
  });

  it('operator not allowed for the field type, and null operators on non-nullable fields', () => {
    expect(issuesOf(card({ field: 'reps', cond: 'contains', value: 'x' }))[0]?.path).toBe(
      'where.cond',
    );
    expect(issuesOf(card({ field: 'due', cond: 'isNull' }))[0]?.path).toBe('where.cond');
    expect(
      issuesOf(
        card({
          field: 'source',
          cond: 'anyMatch',
          value: { field: 'type', cond: 'in', value: ['link'] },
        }),
      )[0]?.path,
    ).toBe('where.cond');
  });

  it('bad values', () => {
    expect(issuesOf(card({ field: 'state', cond: 'in', value: ['zombie'] }))[0]?.path).toBe(
      'where.value[0]',
    );
    expect(issuesOf(card({ field: 'reps', cond: 'gt', value: '3' }))[0]?.path).toBe('where.value');
    expect(
      issuesOf(card({ field: 'reps', cond: 'gt', value: Number.POSITIVE_INFINITY }))[0]?.path,
    ).toBe('where.value');
    expect(issuesOf(card({ field: 'tags', cond: 'hasAny', value: ['not-a-uuid'] }))[0]?.path).toBe(
      'where.value[0]',
    );
    expect(issuesOf(card({ field: 'tags', cond: 'isEmpty', value: [U1] }))[0]?.message).toContain(
      'takes no value',
    );
    expect(issuesOf(card({ field: 'suspended', cond: 'is', value: 'yes' }))[0]?.path).toBe(
      'where.value',
    );
    expect(issuesOf(card({ field: 'text', cond: 'contains', value: '   ' }))[0]?.path).toBe(
      'where.value',
    );
    expect(
      issuesOf(card({ field: 'text', cond: 'contains', value: 'x'.repeat(201) }))[0]?.message,
    ).toContain('200');
  });

  it('dates: absolute needs an explicit offset; relative needs a known anchor and integer offset', () => {
    expect(
      issuesOf(
        card({ field: 'due', cond: 'before', value: { kind: 'abs', at: '2026-12-11T10:00:00' } }),
      )[0]?.path,
    ).toBe('where.value.at');
    expect(
      issuesOf(
        card({ field: 'due', cond: 'before', value: { kind: 'rel', anchor: 'tomorrow' } }),
      )[0]?.path,
    ).toBe('where.value.anchor');
    expect(
      issuesOf(
        card({
          field: 'due',
          cond: 'before',
          value: { kind: 'rel', anchor: 'now', offsetDays: 1.5 },
        }),
      )[0]?.path,
    ).toBe('where.value.offsetDays');
  });

  it('between with from > to', () => {
    expect(issuesOf(card({ field: 'reps', cond: 'between', value: [5, 1] }))[0]?.message).toContain(
      'from',
    );
    expect(
      issuesOf(
        card({
          field: 'due',
          cond: 'between',
          value: [
            { kind: 'abs', at: '2026-12-11T00:00:00Z' },
            { kind: 'abs', at: '2026-12-10T00:00:00Z' },
          ],
        }),
      )[0]?.message,
    ).toContain('from');
  });

  it('empty groups and unknown ops', () => {
    expect(issuesOf(card({ op: 'and', items: [] }))[0]?.path).toBe('where.items');
    expect(issuesOf(card({ op: 'xor', items: [] }))[0]?.path).toBe('where.op');
  });

  it('wrong version or target', () => {
    expect(issuesOf({ v: 2, target: 'card' })[0]?.path).toBe('v');
    expect(issuesOf({ v: 1, target: 'note' })[0]?.path).toBe('target');
  });

  it('sort: only non-null date/number fields, max 3 keys, no duplicates', () => {
    expect(
      issuesOf(card(undefined, { sort: [{ field: 'lastReviewedAt', dir: 'asc' }] }))[0]?.message,
    ).toContain('not sortable');
    expect(
      issuesOf(card(undefined, { sort: [{ field: 'state', dir: 'asc' }] }))[0]?.message,
    ).toContain('not sortable');
    expect(issuesOf(card(undefined, { sort: [{ field: 'due', dir: 'up' }] }))[0]?.path).toBe(
      'sort[0].dir',
    );
    expect(
      issuesOf(
        card(undefined, {
          sort: [
            { field: 'due', dir: 'asc' },
            { field: 'due', dir: 'desc' },
          ],
        }),
      )[0]?.message,
    ).toContain('duplicate');
    const four = ['due', 'reps', 'lapses', 'createdAt'].map((field) => ({ field, dir: 'asc' }));
    expect(issuesOf(card(undefined, { sort: four }))[0]?.message).toContain('at most 3');
  });
});

describe('parseFilter: limits', () => {
  const leaf = { field: 'reps', cond: 'gte', value: 1 };

  it(`depth > ${FILTER_LIMITS.maxDepth}`, () => {
    let node: unknown = leaf;
    for (let i = 0; i < FILTER_LIMITS.maxDepth; i++) node = { op: 'not', item: node };
    expect(issuesOf(card(node))[0]?.message).toContain('nested deeper');
    let ok: unknown = leaf;
    for (let i = 0; i < FILTER_LIMITS.maxDepth - 1; i++) ok = { op: 'not', item: ok };
    parseFilter(card(ok));
  });

  it(`more than ${FILTER_LIMITS.maxNodes} nodes`, () => {
    const items = Array.from({ length: FILTER_LIMITS.maxNodes }, () => leaf);
    expect(issuesOf(card({ op: 'and', items }))[0]?.message).toContain('nodes');
    parseFilter(card({ op: 'and', items: items.slice(0, FILTER_LIMITS.maxNodes - 1) }));
  });

  it(`more than ${FILTER_LIMITS.maxListValues} list values`, () => {
    const value = Array.from({ length: FILTER_LIMITS.maxListValues + 1 }, () => 'new');
    expect(issuesOf(card({ field: 'state', cond: 'in', value }))[0]?.message).toContain('at most');
  });

  it('relation nesting deeper than 2', () => {
    const deep = {
      field: 'cards',
      cond: 'anyMatch',
      value: {
        field: 'source',
        cond: 'matches',
        value: { field: 'cards', cond: 'anyMatch', value: leaf },
      },
    };
    expect(issuesOf({ v: 1, target: 'resource', where: deep })[0]?.message).toContain('relations');
  });

  it(`reports at most ${FILTER_LIMITS.maxIssues} issues`, () => {
    const items = Array.from({ length: 50 }, () => ({ field: 'nope', cond: 'in', value: ['x'] }));
    expect(issuesOf(card({ op: 'or', items }))).toHaveLength(FILTER_LIMITS.maxIssues);
  });
});

describe('registry', () => {
  it('every field has at least one operator and enum fields have values', () => {
    for (const target of ['card', 'resource'] as const) {
      for (const key of fieldKeys(target)) {
        const def = getField(target, key);
        expect(def, key).toBeDefined();
        if (!def) continue;
        expect(operatorsFor(def).length, key).toBeGreaterThan(0);
        if (def.type === 'enum') expect(def.values?.length, key).toBeGreaterThan(0);
      }
    }
  });
});
