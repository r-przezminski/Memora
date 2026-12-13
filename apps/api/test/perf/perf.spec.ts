import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseFilter, type FilterIR } from '@memora/filters';
import { Kysely, PostgresDialect } from 'kysely';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runAsUser } from '../../src/db/context.js';
import { createDatabase } from '../../src/db/database.js';
import type { DB } from '../../src/db/schema.js';
import type { FilterContext } from '../../src/filters/compile.js';
import { countByFilter, listCards, listResources } from '../../src/filters/query.js';
import { StudyService } from '../../src/scheduling/study.service.js';
import { createUser, openTestDb, type TestDb } from '../support/test-db.js';
import { DEFAULT_SCALE, seedUser } from './seed.js';

// Etap 0d: pomiary wydajności na realistycznym wolumenie (PostgreSQL 17, Testcontainers).
// Mierzymy zapytania generowane przez PRAWDZIWY kod aplikacji: logger Kysely przechwytuje SQL
// i parametry, a potem każde zapytanie przechodzi przez EXPLAIN (ANALYZE, BUFFERS).
// Wynik: docs/perf/phase0-results.md (tabela) i docs/perf/phase0-plans.md (pełne plany).
// Uruchomienie: pnpm test:perf (nie wchodzi w test/test:db).

const onPostgres = inject('pgTemplate') !== null;
const REPO_ROOT = resolve(import.meta.dirname, '../../../..');
const SLOW_MS = 100;
const RUNS = 5;
/** Mnożnik skali (D-97): 1 = faza 0 (ok. 100 tys. kart), 10 = ok. 1 mln kart użytkownika głównego. */
const MULT = Number(process.env['PERF_SCALE'] ?? 1);
const MAIN_SCALE = { notes: DEFAULT_SCALE.notes * MULT, resources: DEFAULT_SCALE.resources * MULT };
/** Przedrostek raportów: phase0-* dla skali 1, phase7-<n>x-* dla większych. */
const REPORT = MULT === 1 ? 'phase0' : `phase7-${MULT}x`;

interface CapturedQuery {
  sql: string;
  params: readonly unknown[];
  ms: number;
}

interface QueryResult {
  readonly index: number;
  readonly sql: string;
  readonly executionMs: number | null;
  readonly planningMs: number | null;
  readonly buffers: string;
  readonly plan: string;
}

interface ScenarioResult {
  readonly name: string;
  readonly wallMedianMs: number;
  /** Ta sama funkcja przez instancję z kontekstem RLS (rola memora_app, app.user_id; D-96). */
  readonly rlsMedianMs: number | null;
  readonly wallRunsMs: readonly number[];
  readonly queries: readonly QueryResult[];
  readonly note?: string;
}

let db: TestDb;
let kdb: Kysely<DB>;
let kdbRls: Kysely<DB>;
let serviceRls: StudyService;
let sink: CapturedQuery[] | null = null;
const results: ScenarioResult[] = [];
const experiments: {
  name: string;
  executionMs: number | null;
  buffers: string;
  plan: string;
  sql: string;
}[] = [];
const seedInfo: string[] = [];
let ctx: FilterContext;
let service: StudyService;
let ids: { rootFolder: string; tag1: string; tag2: string; tag3: string };

function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? Number.NaN;
}

/**
 * EXPLAIN na osobnym połączeniu z jawnie ustawioną rolą: połączenia puli są współdzielone
 * z instancją RLS, która ustawia rolę na poziomie sesji (D-96), więc bez resetu plan „bez RLS”
 * mógłby powstać pod polityką. `asUser` = rola memora_app i app.user_id (plan pod RLS).
 */
async function explain(
  q: CapturedQuery,
  asUser: string | null = null,
): Promise<Omit<QueryResult, 'index'>> {
  const client = await db.connect?.();
  if (!client) throw new Error('no client');
  let rows: { 'QUERY PLAN': string }[];
  try {
    await client.query(
      `SELECT set_config('role', $1, false), set_config('app.user_id', $2, false)`,
      [asUser ? 'memora_app' : 'none', asUser ?? ''],
    );
    rows = (
      await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN (ANALYZE, BUFFERS) ${q.sql}`, [
        ...q.params,
      ])
    ).rows;
    await client.query(
      `SELECT set_config('role', 'none', false), set_config('app.user_id', '', false)`,
    );
  } finally {
    client.release();
  }
  const plan = rows.map((r) => r['QUERY PLAN']).join('\n');
  const num = (re: RegExp) => {
    const m = re.exec(plan);
    return m?.[1] ? Number(m[1]) : null;
  };
  return {
    sql: q.sql,
    executionMs: num(/Execution Time: ([\d.]+) ms/),
    planningMs: num(/Planning Time: ([\d.]+) ms/),
    buffers: /Buffers: ([^\n]+)/.exec(plan)?.[1]?.trim() ?? '',
    plan,
  };
}

/** Rozgrzanie + RUNS pomiarów czasu wywołania; EXPLAIN ANALYZE zapytań z ostatniego przebiegu. */
async function measure(
  name: string,
  fn: () => Promise<unknown>,
  opts: { explain?: boolean; note?: string } = {},
) {
  await fn();
  const wall: number[] = [];
  let captured: CapturedQuery[] = [];
  for (let i = 0; i < RUNS; i++) {
    sink = [];
    const t0 = performance.now();
    await fn();
    wall.push(performance.now() - t0);
    captured = sink;
    sink = null;
  }
  const queries: QueryResult[] = [];
  if (opts.explain !== false) {
    for (const [index, q] of captured.entries())
      queries.push({ index: index + 1, ...(await explain(q)) });
  } else {
    captured.forEach((q, index) =>
      queries.push({
        index: index + 1,
        sql: q.sql,
        executionMs: q.ms,
        planningMs: null,
        buffers: '',
        plan: '(bez EXPLAIN: zapytanie modyfikuje dane)',
      }),
    );
  }
  // D-96: narzut RLS – te same wywołania (tylko odczyty) w kontekście użytkownika.
  let rlsMedianMs: number | null = null;
  if (opts.explain !== false) {
    const [plainDb, plainService] = [kdb, service];
    [kdb, service] = [kdbRls, serviceRls];
    try {
      await runAsUser(ctx.userId, fn);
      const rls: number[] = [];
      for (let i = 0; i < RUNS; i++) {
        const t0 = performance.now();
        await runAsUser(ctx.userId, fn);
        rls.push(performance.now() - t0);
      }
      rlsMedianMs = median(rls);
    } finally {
      [kdb, service] = [plainDb, plainService];
    }
  }
  results.push({
    name,
    wallMedianMs: median(wall),
    rlsMedianMs,
    wallRunsMs: wall,
    queries,
    ...(opts.note !== undefined ? { note: opts.note } : {}),
  });
}

const card = (raw: object): FilterIR => parseFilter({ v: 1, target: 'card', ...raw });
const resource = (raw: object): FilterIR => parseFilter({ v: 1, target: 'resource', ...raw });

beforeAll(async () => {
  if (!onPostgres) return;
  db = await openTestDb();
  if (!db.pool) throw new Error('postgres backend without pool');
  // Rola właściciela jawnie przy każdym pobraniu połączenia (pula współdzielona z instancją RLS).
  const pool = db.pool;
  const ownerPool = {
    async connect() {
      const client = await pool.connect();
      await client.query(
        `SELECT set_config('role', 'none', false), set_config('app.user_id', '', false)`,
      );
      return client;
    },
    options: pool.options,
    end: () => Promise.resolve(),
  };
  kdb = new Kysely<DB>({
    dialect: new PostgresDialect({ pool: ownerPool }),
    log: (event) => {
      if (event.level === 'query' && sink) {
        sink.push({
          sql: event.query.sql,
          params: event.query.parameters,
          ms: event.queryDurationMillis,
        });
      }
    },
  });
  service = new StudyService(kdb, { enableFuzz: false });
  kdbRls = createDatabase(db.pool, 'context');
  serviceRls = new StudyService(kdbRls, { enableFuzz: false });

  const main = await createUser(db);
  const noise = await createUser(db);
  const client = await db.connect?.();
  if (!client) throw new Error('no client');
  try {
    for (const [label, user] of [
      ['główny', main],
      ['drugi (tło)', noise],
    ] as const) {
      const t0 = performance.now();
      // Główny w skali MULT, drugi (tło) zawsze w skali fazy 0.
      await seedUser(client, user, user === main ? MAIN_SCALE : DEFAULT_SCALE);
      seedInfo.push(`seed użytkownika ${label}: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    }
    await client.query('ANALYZE');
  } finally {
    client.release();
  }

  const counts = await db.query<Record<string, number>>(
    `SELECT (SELECT count(*) FROM folders WHERE user_id = $1)::int AS folders,
            (SELECT count(*) FROM tags WHERE user_id = $1)::int AS tags,
            (SELECT count(*) FROM resources WHERE user_id = $1)::int AS resources,
            (SELECT count(*) FROM resource_extracts WHERE user_id = $1)::int AS extracts,
            (SELECT count(*) FROM notes WHERE user_id = $1)::int AS notes,
            (SELECT count(*) FROM cards WHERE user_id = $1)::int AS cards,
            (SELECT count(*) FROM review_logs WHERE user_id = $1)::int AS review_logs,
            (SELECT count(*) FROM cards)::int AS cards_all_users,
            (SELECT count(*) FROM review_logs)::int AS review_logs_all_users`,
    [main],
  );
  seedInfo.push(`wolumen (użytkownik główny): ${JSON.stringify(counts[0])}`);
  const [settings] = await db.query<Record<string, string>>(
    `SELECT version() AS version, current_setting('shared_buffers') AS shared_buffers,
            current_setting('work_mem') AS work_mem, current_setting('random_page_cost') AS random_page_cost`,
  );
  seedInfo.push(
    `serwer: ${settings?.['version']?.split(' on ')[0]}; shared_buffers=${settings?.['shared_buffers']}, work_mem=${settings?.['work_mem']}, random_page_cost=${settings?.['random_page_cost']}`,
  );

  const [folder] = await db.query<{ id: string }>(
    `SELECT id FROM folders WHERE user_id = $1 AND name = 'F1'`,
    [main],
  );
  const tags = await db.query<{ id: string }>(
    `SELECT id FROM tags WHERE user_id = $1 AND name IN ('tag-1', 'tag-2', 'tag-3') ORDER BY name`,
    [main],
  );
  const [t1, t2, t3] = tags;
  if (!folder || !t1 || !t2 || !t3) throw new Error('seed lookup failed');
  ids = { rootFolder: folder.id, tag1: t1.id, tag2: t2.id, tag3: t3.id };
  ctx = { userId: main, timezone: 'Europe/Warsaw', dayStartHour: 4, now: new Date() };
}, 1_800_000);

afterAll(async () => {
  if (!onPostgres) return;
  writeReport();
  await db?.close();
});

describe.skipIf(!onPostgres)('performance (100k cards)', () => {
  it('study queue: counts and batch', async () => {
    await measure('getStudyCounts (bez filtra)', () =>
      service.getStudyCounts(ctx.userId, new Date()),
    );
    await measure('getStudyBatch 30 kart (bez filtra)', () =>
      service.getStudyBatch(ctx.userId, new Date()),
    );
    const inFolder = card({ where: { field: 'folder', cond: 'in', value: [ids.rootFolder] } });
    await measure('getStudyBatch 30 kart, filtr: folder z podfolderami', () =>
      service.getStudyBatch(ctx.userId, new Date(), { filter: inFolder }),
    );
  });

  it('card lists with filters', async () => {
    const combo = card({
      where: {
        op: 'and',
        items: [
          { field: 'folder', cond: 'in', value: [ids.rootFolder] },
          { field: 'tags', cond: 'hasAny', value: [ids.tag1, ids.tag2] },
          { field: 'text', cond: 'contains', value: 'mitochondrium' },
        ],
      },
      sort: [{ field: 'due', dir: 'asc' }],
    });
    let cursor: string | null = null;
    await measure('listCards: folder + tagi (hasAny) + tekst, strona 1 (50)', async () => {
      cursor = (await listCards(kdb, ctx, combo, { limit: 50 })).nextCursor;
    });
    expect(cursor).not.toBeNull();
    await measure('listCards: folder + tagi + tekst, strona 2 (kursor)', () =>
      listCards(kdb, ctx, combo, { limit: 50, cursor }),
    );
    await measure('listCards: tagi hasAll (2 tagi)', () =>
      listCards(
        kdb,
        ctx,
        card({ where: { field: 'tags', cond: 'hasAll', value: [ids.tag1, ids.tag2] } }),
        { limit: 50 },
      ),
    );
    await measure('listCards: relacja source (typ diagram)', () =>
      listCards(
        kdb,
        ctx,
        card({
          where: {
            field: 'source',
            cond: 'matches',
            value: { field: 'type', cond: 'in', value: ['diagram'] },
          },
        }),
        { limit: 50 },
      ),
    );
    await measure('listCards: sam tekst, słowo rzadkie', () =>
      listCards(kdb, ctx, card({ where: { field: 'text', cond: 'contains', value: 'xylofon' } }), {
        limit: 50,
      }),
    );
    await measure('listCards: bez filtra, sort due asc', () =>
      listCards(kdb, ctx, card({ sort: [{ field: 'due', dir: 'asc' }] }), { limit: 50 }),
    );
    await measure('listCards: lapses >= 5, sort lapses desc + due', () =>
      listCards(
        kdb,
        ctx,
        card({
          where: { field: 'lapses', cond: 'gte', value: 5 },
          sort: [
            { field: 'lapses', dir: 'desc' },
            { field: 'due', dir: 'asc' },
          ],
        }),
        { limit: 50 },
      ),
    );
  });

  it('counts', async () => {
    const combo = card({
      where: {
        op: 'and',
        items: [
          { field: 'folder', cond: 'in', value: [ids.rootFolder] },
          { field: 'tags', cond: 'hasAny', value: [ids.tag1, ids.tag2] },
          { field: 'text', cond: 'contains', value: 'mitochondrium' },
        ],
      },
    });
    await measure('countByFilter: folder + tagi + tekst (cap 1000)', () =>
      countByFilter(kdb, ctx, combo),
    );
    await measure('countByFilter: wszystkie karty (cap 1000 → 1000+)', () =>
      countByFilter(kdb, ctx, card({})),
    );
    await measure('countByFilter: tagi hasAll', () =>
      countByFilter(
        kdb,
        ctx,
        card({ where: { field: 'tags', cond: 'hasAll', value: [ids.tag1, ids.tag3] } }),
      ),
    );
  });

  it('resource lists', async () => {
    await measure('listResources: tekst (tytuł/treść/wyciągi)', () =>
      listResources(
        kdb,
        ctx,
        resource({ where: { field: 'text', cond: 'contains', value: 'fotosynteza' } }),
        { limit: 50 },
      ),
    );
    await measure('listResources: hasDueCards', () =>
      listResources(
        kdb,
        ctx,
        resource({ where: { field: 'hasDueCards', cond: 'is', value: true } }),
        { limit: 50 },
      ),
    );
    await measure('listResources: diagramy bez fiszek (cards noneMatch)', () =>
      listResources(
        kdb,
        ctx,
        resource({
          where: {
            op: 'and',
            items: [
              { field: 'type', cond: 'in', value: ['diagram'] },
              {
                field: 'cards',
                cond: 'noneMatch',
                value: {
                  field: 'state',
                  cond: 'in',
                  value: ['new', 'learning', 'review', 'relearning'],
                },
              },
            ],
          },
        }),
        { limit: 50 },
      ),
    );
    await measure('listResources: sort cardCount desc', () =>
      listResources(kdb, ctx, resource({ sort: [{ field: 'cardCount', dir: 'desc' }] }), {
        limit: 50,
      }),
    );
  });

  it('answerCard (write path, wall time only)', async () => {
    const batch = await service.getStudyBatch(ctx.userId, new Date(), { limit: 200 });
    let i = 0;
    await measure(
      'answerCard (transakcja: blokada, log, rodzeństwo, update)',
      async () => {
        const c = batch[i++ % batch.length];
        if (!c) throw new Error('empty batch');
        await service.answerCard({
          userId: ctx.userId,
          cardId: c.id,
          logId: uuidv7(),
          rating: 3,
          reviewedAt: new Date(),
        });
      },
      { explain: false },
    );
  });
  it('experiments for slow queries (alternatives measured on a throwaway DB)', async () => {
    const run = async (
      name: string,
      sql: string,
      params: unknown[],
      asUser: string | null = null,
    ) => {
      await explain({ sql, params, ms: 0 }, asUser); // rozgrzanie
      const r = await explain({ sql, params, ms: 0 }, asUser);
      experiments.push({ name, executionMs: r.executionMs, buffers: r.buffers, plan: r.plan, sql });
    };
    const select = `SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL`;
    const tail = 'ORDER BY c.created_at DESC, c.id ASC LIMIT 51';
    const tags = [ids.tag1, ids.tag2];

    // D-97: wyszukiwanie tekstowe bez RLS i pod RLS (LIKE nie jest leakproof: pod polityką
    // indeks trigramowy może być niedostępny).
    const textSql = `${select} AND n.search_text LIKE '%' || f_norm($2::text) || '%' ${tail}`;
    await run('tekst „xylofon” – rola właściciela (bez RLS)', textSql, [ctx.userId, 'xylofon']);
    await run(
      'tekst „xylofon” – rola memora_app (RLS)',
      textSql,
      [ctx.userId, 'xylofon'],
      ctx.userId,
    );
    await run('tekst „rybosom” (częste) – rola właściciela (bez RLS)', textSql, [
      ctx.userId,
      'komórka',
    ]);
    await run(
      'tekst „rybosom” (częste) – rola memora_app (RLS)',
      textSql,
      [ctx.userId, 'rybosom'],
      ctx.userId,
    );

    // hasAll: wariant B jest od P1 w kompilatorze (wynik w tabeli głównej); A i C dla porównania.
    await run(
      'hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania',
      `${select} AND (SELECT count(*) FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = ANY($2::uuid[])) = 2 ${tail}`,
      [ctx.userId, tags],
    );
    await run(
      'hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1)',
      `${select} AND (n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t
         WHERE t.user_id = $1 AND t.tag_id = ANY($2::uuid[]) GROUP BY t.user_id, t.note_id HAVING count(*) = 2) ${tail}`,
      [ctx.userId, tags],
    );
    await run(
      'hasAll – C: osobny EXISTS na każdy tag',
      `${select} AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $2::uuid)
         AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $3::uuid) ${tail}`,
      [ctx.userId, ids.tag1, ids.tag2],
    );

    // P2 (indeks cards_due_idx) jest już w schemacie (migracja 008): wynik w tabeli głównej
    // („listCards: bez filtra, sort due asc”).
  });
});

function writeRlsReport(): void {
  const rows = results.filter((r) => r.rlsMedianMs !== null);
  const lines = [
    '# Faza 7f: narzut RLS (plik generowany)',
    '',
    `Wygenerowano: ${new Date().toISOString()} przez \`pnpm test:perf\`. Ten sam seed co \`phase0-results.md\`; analiza w D-96.`,
    '',
    `- mediana z ${RUNS} przebiegów po rozgrzaniu; „z RLS” = instancja Kysely w kontekście użytkownika (rola memora_app, app.user_id, jedno dodatkowe zapytanie przy pobraniu połączenia z puli)`,
    '',
    '| Scenariusz | Bez RLS | Z RLS | Różnica |',
    '|---|---:|---:|---:|',
    ...rows.map((r) => {
      const d = (r.rlsMedianMs ?? 0) - r.wallMedianMs;
      return `| ${r.name} | ${r.wallMedianMs.toFixed(1)} ms | ${(r.rlsMedianMs ?? 0).toFixed(1)} ms | ${d >= 0 ? '+' : ''}${d.toFixed(1)} ms |`;
    }),
    '',
  ];
  writeFileSync(
    resolve(REPO_ROOT, MULT === 1 ? 'docs/perf/phase7-rls.md' : `docs/perf/${REPORT}-rls.md`),
    lines.join('\n'),
  );
}

function writeReport(): void {
  writeRlsReport();
  const fmt = (x: number | null) => (x === null ? '–' : x.toFixed(1));
  const slow = (x: number | null) => (x !== null && x >= SLOW_MS ? ' ⚠️' : '');
  const lines: string[] = [
    `# ${MULT === 1 ? 'Faza 0d' : `Faza 7g (skala ×${MULT})`}: wyniki pomiarów (plik generowany)`,
    '',
    `Wygenerowano: ${new Date().toISOString()} przez \`pnpm test:perf${MULT === 1 ? '' : ':1m'}\`. Nie edytować ręcznie; analiza jest w \`${MULT === 1 ? 'phase0.md' : 'phase7.md'}\`.`,
    '',
    ...seedInfo.map((s) => `- ${s}`),
    `- czas wywołania: mediana z ${RUNS} przebiegów po rozgrzaniu (pełne wywołanie funkcji aplikacji, z narzutem sterownika); czas zapytania: „Execution Time” z EXPLAIN ANALYZE ostatniego przebiegu`,
    `- ⚠️ = zapytanie ≥ ${SLOW_MS} ms`,
    '',
    '| Scenariusz | Wywołanie (mediana) | Zapytanie | Execution | Planning | Bufory |',
    '|---|---:|---|---:|---:|---|',
  ];
  for (const r of results) {
    r.queries.forEach((q, i) => {
      const head = i === 0 ? `${r.name} | ${r.wallMedianMs.toFixed(1)} ms` : ' | ';
      const sqlShort = q.sql.replace(/\s+/g, ' ').slice(0, 70).replace(/\|/g, '\\|');
      lines.push(
        `| ${head} | #${q.index} \`${sqlShort}…\` | ${fmt(q.executionMs)} ms${slow(q.executionMs)} | ${fmt(q.planningMs)} ms | ${q.buffers} |`,
      );
    });
  }
  lines.push(
    '',
    '## Eksperymenty (warianty porównawcze na bazie tymczasowej)',
    '',
    '| Wariant | Execution | Bufory |',
    '|---|---:|---|',
  );
  for (const e of experiments)
    lines.push(`| ${e.name} | ${fmt(e.executionMs)} ms${slow(e.executionMs)} | ${e.buffers} |`);
  const plans: string[] = [
    `# ${MULT === 1 ? 'Faza 0d' : `Faza 7g (skala ×${MULT})`}: pełne plany zapytań (plik generowany)`,
    '',
  ];
  for (const r of results) {
    plans.push(
      `## ${r.name}`,
      '',
      `Przebiegi [ms]: ${r.wallRunsMs.map((x) => x.toFixed(1)).join(', ')}`,
      '',
    );
    for (const q of r.queries) {
      plans.push(
        `### Zapytanie #${q.index}`,
        '',
        '```sql',
        q.sql.trim(),
        '```',
        '',
        '```',
        q.plan,
        '```',
        '',
      );
    }
  }
  plans.push('## Eksperymenty', '');
  for (const e of experiments)
    plans.push(`### ${e.name}`, '', '```sql', e.sql.trim(), '```', '', '```', e.plan, '```', '');
  const dir = resolve(REPO_ROOT, 'docs/perf');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, `${REPORT}-results.md`), `${lines.join('\n')}\n`);
  writeFileSync(resolve(dir, `${REPORT}-plans.md`), `${plans.join('\n')}\n`);
}
