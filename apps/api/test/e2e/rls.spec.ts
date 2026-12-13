import { Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { sql } from 'kysely';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Database } from '../../src/db/database.js';
import { Endpoint, ValidBody } from '../../src/http/endpoint.js';
import { DATABASE } from '../../src/infra/infra.module.js';
import { registeredUser } from '../support/auth.js';
import { createTestApp, e2eAvailable, type TestApp } from '../support/e2e.js';

// Etap 7f (D-96): RLS jako druga linia obrony. Sonda celowo POMIJA warunek user_id (symulacja
// błędu w kodzie): w żądaniu zalogowanego B zapytania i tak widzą i zmieniają tylko dane B,
// a zapis z cudzym user_id jest odrzucany przez politykę.

@Controller('probe/rls')
class RlsProbeController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get('notes')
  @Endpoint({ summary: 'probe', response: z.unknown() })
  async notes() {
    // BŁĄD CELOWY: brak .where('user_id', '=', …)
    return this.db.selectFrom('notes').select(['id', 'user_id']).execute();
  }

  @Get('users')
  @Endpoint({ summary: 'probe', response: z.unknown() })
  async users() {
    return this.db.selectFrom('users').select(['id']).execute();
  }

  @Post('tag-for')
  @HttpCode(200)
  @Endpoint({ summary: 'probe', body: z.object({ userId: z.string() }), response: z.unknown() })
  async tagFor(@ValidBody() body: { userId: string }) {
    try {
      await this.db
        .insertInto('tags')
        .values({ user_id: body.userId, id: uuidv7(), name: `obcy-${Date.now()}` })
        .execute();
      return { inserted: true };
    } catch (err) {
      return { inserted: false, code: (err as { code?: string }).code };
    }
  }

  @Post('rename-all')
  @HttpCode(200)
  @Endpoint({ summary: 'probe', response: z.unknown() })
  async renameAll() {
    // BŁĄD CELOWY: UPDATE i DELETE bez WHERE.
    const upd = await this.db.updateTable('folders').set({ name: 'przejęty' }).executeTakeFirst();
    const del = await this.db.deleteFrom('saved_filters').executeTakeFirst();
    return { updated: Number(upd.numUpdatedRows), deleted: Number(del.numDeletedRows) };
  }

  @Get('raw')
  @Endpoint({ summary: 'probe', auth: false, response: z.unknown() })
  async raw() {
    // Bez zalogowanego użytkownika (trasa publiczna): żadnych wierszy, rola aplikacji.
    const r = await sql<{ role: string; notes: string }>`
      SELECT current_user AS role, (SELECT count(*) FROM notes)::text AS notes`.execute(this.db);
    return r.rows[0];
  }

  @Post('verifications')
  @HttpCode(200)
  @Endpoint({ summary: 'probe', response: z.unknown() })
  async verifications() {
    try {
      await sql`SELECT count(*) FROM auth_verifications`.execute(this.db);
      return { readable: true };
    } catch (err) {
      return { readable: false, code: (err as { code?: string }).code };
    }
  }
}

let t: TestApp;

beforeAll(async () => {
  if (!e2eAvailable) return;
  t = await createTestApp({ extraControllers: [RlsProbeController] });
});

afterAll(async () => {
  await t?.close();
});

describe.skipIf(!e2eAvailable)('row level security (D-96)', () => {
  it('every table with user_id (and users) has RLS and the isolation policy; the app role cannot bypass it', async () => {
    const tables = await t.db.query<{ table_name: string; rls: boolean; policies: string }>(
      `SELECT c.table_name, k.relrowsecurity AS rls,
              (SELECT count(*) FROM pg_policies p
                WHERE p.schemaname = 'public' AND p.tablename = c.table_name
                  AND p.policyname = 'user_isolation')::text AS policies
         FROM information_schema.columns c
         JOIN pg_class k ON k.relname = c.table_name AND k.relkind = 'r'
         JOIN pg_namespace n ON n.oid = k.relnamespace AND n.nspname = 'public'
        WHERE c.table_schema = 'public' AND (c.column_name = 'user_id' OR c.table_name = 'users')
        GROUP BY c.table_name, k.relrowsecurity`,
    );
    expect(tables.length).toBeGreaterThan(15);
    expect(tables.filter((x) => !x.rls || x.policies !== '1').map((x) => x.table_name)).toEqual([]);
    const [role] = await t.db.query<{ rolbypassrls: boolean; rolsuper: boolean }>(
      `SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'memora_app'`,
    );
    expect(role).toEqual({ rolbypassrls: false, rolsuper: false });
  });

  it('a query that forgets user_id still sees and changes only the signed-in user data', async () => {
    const A = await registeredUser(t);
    const B = await registeredUser(t);
    for (const u of [A, B]) {
      const created = [
        await u.agent
          .post('/api/v1/notes')
          .send({ template: 'basic', fields: { front: 'x', back: 'y' } }),
        await u.agent.post('/api/v1/folders').send({ name: 'Mój' }),
        await u.agent.post('/api/v1/saved-filters').send({
          name: 'F',
          definition: {
            v: 1,
            target: 'card',
            where: { field: 'state', cond: 'in', value: ['new'] },
          },
        }),
      ];
      expect(created.map((r) => r.status)).toEqual([201, 201, 201]);
    }
    const snapshotA = async () =>
      t.db.query(
        `SELECT (SELECT json_agg(name ORDER BY id) FROM folders WHERE user_id = $1) AS folders,
                (SELECT count(*) FROM saved_filters WHERE user_id = $1 AND deleted_at IS NULL) AS filters,
                (SELECT count(*) FROM tags WHERE user_id = $1) AS tags`,
        [A.userId],
      );
    const before = await snapshotA();

    const notes = (await B.agent.get('/api/v1/probe/rls/notes')).body as { user_id: string }[];
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.every((n) => n.user_id === B.userId)).toBe(true);
    expect((await B.agent.get('/api/v1/probe/rls/users')).body).toEqual([{ id: B.userId }]);

    expect(
      (await B.agent.post('/api/v1/probe/rls/tag-for').send({ userId: A.userId })).body,
    ).toEqual({
      inserted: false,
      code: '42501',
    });
    expect(
      (await B.agent.post('/api/v1/probe/rls/tag-for').send({ userId: B.userId })).body,
    ).toEqual({
      inserted: true,
    });
    expect((await B.agent.post('/api/v1/probe/rls/rename-all')).body).toEqual({
      updated: 1,
      deleted: 1,
    });
    expect(await snapshotA()).toEqual(before);

    // Bez zalogowanego użytkownika: rola aplikacji i zero wierszy; tokeny weryfikacji niedostępne.
    expect((await t.http.get('/api/v1/probe/rls/raw')).body).toEqual({
      role: 'memora_app',
      notes: '0',
    });
    expect((await B.agent.post('/api/v1/probe/rls/verifications')).body).toEqual({
      readable: false,
      code: '42501',
    });
  });
});
