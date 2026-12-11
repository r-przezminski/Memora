import { fieldKeys, type FieldDef } from '@memora/filters';
import { describe, expect, it } from 'vitest';
import {
  CARD_SQL,
  RESOURCE_SQL,
  SQL_FIELDS,
  type SqlFieldMap,
} from '../../src/filters/sql-fields.js';

// Niezmiennik 7: rejestr pól jest jedynym źródłem prawdy, a mapa SQL musi go pokrywać.

describe('SQL field maps', () => {
  it('cover exactly the registry fields (runtime check)', () => {
    expect(Object.keys(SQL_FIELDS.card).sort()).toEqual([...fieldKeys('card')].sort());
    expect(Object.keys(SQL_FIELDS.resource).sort()).toEqual([...fieldKeys('resource')].sort());
  });

  it('are enforced by the type system (compile-time check)', () => {
    type Fields = { a: FieldDef & { type: 'number' }; b: FieldDef & { type: 'bool' } };
    const number = {
      kind: 'value',
      pgType: 'int4',
      expr: () => CARD_SQL.reps.expr({ kind: 'card', c: 'c', n: 'n' }, {} as never),
    } as const;

    // @ts-expect-error brak pola "b" z rejestru
    const missing: SqlFieldMap<Fields, unknown> = { a: number };
    // @ts-expect-error pole typu bool zmapowane jako "value"
    const wrongKind: SqlFieldMap<Fields, unknown> = { a: number, b: number };

    expect([missing, wrongKind, RESOURCE_SQL]).toHaveLength(3);
  });
});
