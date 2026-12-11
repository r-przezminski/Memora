import type pg from 'pg';

// Generator danych do pomiarów wydajności (etap 0d). Czysty SQL (generate_series), deterministyczny:
// "losowość" pochodzi z hashtext()/hashint4() od numeru wiersza, więc każdy przebieg daje te same dane.
// Skala na użytkownika: ~310 folderów (drzewo 10/50/250), 100 tagów, 3 000 zasobów (część z wyciągami),
// 30 000 notatek, ~100 000 kart, ~200 000 logów powtórek (+ unieważnienia).

export interface SeedScale {
  readonly notes: number;
  readonly resources: number;
}

export const DEFAULT_SCALE: SeedScale = { notes: 30_000, resources: 3_000 };

const WORDS = [
  'mitochondrium',
  'rybosom',
  'enzym',
  'białko',
  'kwas',
  'błona',
  'jądro',
  'chromosom',
  'gen',
  'allel',
  'fotosynteza',
  'oddychanie',
  'glukoza',
  'ATP',
  'neuron',
  'synapsa',
  'hormon',
  'insulina',
  'tarczyca',
  'nerka',
  'wątroba',
  'serce',
  'płuco',
  'tętnica',
  'żyła',
  'krew',
  'osocze',
  'limfa',
  'odporność',
  'przeciwciało',
  'antygen',
  'wirus',
  'bakteria',
  'grzyb',
  'pierwotniak',
  'ewolucja',
  'dobór',
  'mutacja',
  'replikacja',
  'transkrypcja',
  'translacja',
  'kodon',
  'aminokwas',
  'peptyd',
  'lipid',
  'cholesterol',
  'witamina',
  'minerał',
  'żelazo',
  'wapń',
];
const HOSTS = [
  'www.youtube.com',
  'en.wikipedia.org',
  'pl.wikipedia.org',
  'khanacademy.org',
  'arxiv.org',
  'example.com',
];

const words = `ARRAY[${WORDS.map((w) => `'${w}'`).join(',')}]::text[]`;
const hosts = `ARRAY[${HOSTS.map((h) => `'${h}'`).join(',')}]::text[]`;

/** Zdanie z n słów wybranych deterministycznie na podstawie klucza. */
const sentence = (key: string, n: number): string =>
  `(SELECT string_agg((${words})[1 + abs(hashtext(${key} || ':' || w)) % ${WORDS.length}], ' ') FROM generate_series(1, ${n}) w)`;

export async function seedUser(
  client: pg.PoolClient | pg.Client,
  userId: string,
  scale: SeedScale = DEFAULT_SCALE,
): Promise<void> {
  const q = (sql: string, params: unknown[] = [userId]) => client.query(sql, params);

  // UUIDv7 z zadanego czasu (PG 17 nie ma uuidv7()): kolejność id ≈ kolejność dodania, jak w aplikacji.
  await q(
    `CREATE OR REPLACE FUNCTION pg_temp.uuid7(ts timestamptz) RETURNS uuid LANGUAGE sql VOLATILE AS $$
       SELECT encode(set_bit(set_bit(overlay(uuid_send(gen_random_uuid())
         PLACING substring(int8send((extract(epoch FROM ts) * 1000)::bigint) FROM 3) FROM 1 FOR 6), 52, 1), 53, 1), 'hex')::uuid
     $$`,
    [],
  );

  // Foldery: 10 korzeni, po 5 dzieci, po 5 wnuków (310). Poziomami, bo domknięcie liczą triggery.
  await q(
    `INSERT INTO folders (user_id, id, name, position) SELECT $1, gen_random_uuid(), 'F' || g, g FROM generate_series(1, 10) g`,
  );
  await q(
    `INSERT INTO folders (user_id, id, parent_id, name, position)
     SELECT $1, gen_random_uuid(), f.id, f.name || '.' || g, g
     FROM folders f, generate_series(1, 5) g WHERE f.user_id = $1 AND f.parent_id IS NULL`,
  );
  await q(
    `INSERT INTO folders (user_id, id, parent_id, name, position)
     SELECT $1, gen_random_uuid(), f.id, f.name || '.' || g, g
     FROM folders f JOIN folders p ON p.user_id = f.user_id AND p.id = f.parent_id, generate_series(1, 5) g
     WHERE f.user_id = $1 AND p.parent_id IS NULL`,
  );
  await q(
    `INSERT INTO tags (user_id, id, name) SELECT $1, gen_random_uuid(), 'tag-' || g FROM generate_series(1, 100) g`,
  );

  await q(`DROP TABLE IF EXISTS pg_temp.tf, pg_temp.tt, pg_temp.tr`, []);
  await q(
    `CREATE TEMP TABLE tf AS SELECT id, row_number() OVER (ORDER BY name) AS rn FROM folders WHERE user_id = $1`,
  );
  await q(
    `CREATE TEMP TABLE tt AS SELECT id, row_number() OVER (ORDER BY id) AS rn FROM tags WHERE user_id = $1`,
  );
  await q(`CREATE UNIQUE INDEX ON tf (rn)`, []);
  await q(`CREATE UNIQUE INDEX ON tt (rn)`, []);

  // Zasoby: 30% dokumenty, 20% pliki (z wyciągiem tekstu), 25% linki, 10% filmy, 15% diagramy.
  await q(
    `INSERT INTO files (user_id, id, storage_key, original_name, mime, size_bytes, sha256, status)
     SELECT $1::uuid, gen_random_uuid(), $1::text || '/f' || g, 'plik' || g || '.pdf', 'application/pdf',
            1000 + abs(hashint4(g)) % 5000000, md5(g::text) || md5((g + 1)::text), 'ready'
     FROM generate_series(1, ${scale.resources}) g WHERE abs(hashint4(g * 3)) % 100 BETWEEN 30 AND 49`,
  );
  await q(
    `WITH f AS (SELECT id, row_number() OVER (ORDER BY storage_key) AS rn FROM files WHERE user_id = $1)
     INSERT INTO resources (user_id, id, type, title, folder_id, url, body_md, file_id, processing_status, created_at)
     SELECT $1, pg_temp.uuid7(now() - interval '400 days' + g * interval '10 minutes'), t.type,
            initcap(${sentence("g::text || 'title'", 4)}),
            CASE WHEN abs(hashint4(g * 5)) % 10 < 7 THEN (SELECT id FROM tf WHERE rn = 1 + abs(hashint4(g * 7)) % 310) END,
            CASE WHEN t.type IN ('link', 'video') THEN 'https://' || (${hosts})[1 + abs(hashint4(g)) % ${HOSTS.length}] || '/item/' || g END,
            CASE WHEN t.type IN ('document', 'diagram') THEN ${sentence("g::text || 'body'", 120)} ELSE '' END,
            CASE WHEN t.type = 'file' THEN (SELECT id FROM f WHERE f.rn = 1 + (g % greatest((SELECT count(*) FROM f), 1))) END,
            CASE WHEN t.type = 'file' THEN 'done' ELSE 'none' END,
            now() - interval '400 days' + g * interval '10 minutes'
     FROM generate_series(1, ${scale.resources}) g
     CROSS JOIN LATERAL (SELECT CASE
       WHEN abs(hashint4(g * 3)) % 100 < 30 THEN 'document'
       WHEN abs(hashint4(g * 3)) % 100 < 50 THEN 'file'
       WHEN abs(hashint4(g * 3)) % 100 < 75 THEN 'link'
       WHEN abs(hashint4(g * 3)) % 100 < 85 THEN 'video'
       ELSE 'diagram' END AS type) t`,
  );
  await q(
    `INSERT INTO resource_extracts (user_id, resource_id, content)
     SELECT r.user_id, r.id, ${sentence('r.id::text', 400)} FROM resources r WHERE r.user_id = $1 AND r.type = 'file'`,
  );
  await q(
    `CREATE TEMP TABLE tr AS SELECT id, row_number() OVER (ORDER BY id) AS rn FROM resources WHERE user_id = $1`,
  );
  await q(`CREATE UNIQUE INDEX ON tr (rn)`, []);
  await q(
    `INSERT INTO resource_tags (user_id, resource_id, tag_id)
     SELECT r.user_id, r.id, (SELECT id FROM tt WHERE rn = 1 + abs(hashtext(r.id::text || s)) % 100)
     FROM resources r, generate_series(1, 2) s
     WHERE r.user_id = $1 AND s <= abs(hashtext(r.id::text)) % 3
     ON CONFLICT DO NOTHING`,
  );

  // Notatki: 40% basic, 30% basic_reverse, 30% cloze; 10% w korzeniu; 30% ze źródłem.
  const n = scale.notes;
  await q(
    `INSERT INTO notes (user_id, id, folder_id, template, fields, source_resource_id, created_at)
     SELECT $1, pg_temp.uuid7(ts),
            CASE WHEN abs(hashint4(g * 11)) % 10 = 0 THEN NULL ELSE (SELECT id FROM tf WHERE rn = 1 + abs(hashint4(g * 13)) % 310) END,
            t.template,
            CASE WHEN t.template = 'cloze'
              THEN jsonb_build_object('text', ${sentence("g::text || 'a'", 8)} || ' {{c1::' || ${sentence("g::text || 'b'", 2)} || '}} ' || ${sentence("g::text || 'c'", 6)})
              ELSE jsonb_build_object('front', ${sentence("g::text || 'f'", 8)}, 'back', ${sentence("g::text || 'k'", 12)}) END,
            CASE WHEN abs(hashint4(g * 17)) % 10 < 3 THEN (SELECT id FROM tr WHERE rn = 1 + abs(hashint4(g * 19)) % ${scale.resources}) END,
            ts
     FROM generate_series(1, ${n}) g
     CROSS JOIN LATERAL (SELECT now() - interval '365 days' + g * (interval '365 days' / ${n}) AS ts) ts
     CROSS JOIN LATERAL (SELECT CASE
       WHEN abs(hashint4(g)) % 10 < 4 THEN 'basic'
       WHEN abs(hashint4(g)) % 10 < 7 THEN 'basic_reverse'
       ELSE 'cloze' END AS template) t`,
  );
  await q(
    `INSERT INTO note_tags (user_id, note_id, tag_id)
     SELECT nn.user_id, nn.id, (SELECT id FROM tt WHERE rn = 1 + abs(hashtext(nn.id::text || s)) % 100)
     FROM notes nn, generate_series(1, 3) s
     WHERE nn.user_id = $1 AND s <= abs(hashtext(nn.id::text)) % 4
     ON CONFLICT DO NOTHING`,
  );

  // Karty: basic 1, basic_reverse 2, cloze 1–15 (średnio 8) → ~3,4 karty na notatkę.
  // Stany: 30% new, 3% learning, 2% relearning, 65% review; 2% zawieszonych, 1% odłożonych.
  await q(
    `INSERT INTO cards (user_id, id, note_id, ord, state, due, stability, difficulty, scheduled_days, reps, lapses,
                        last_review_at, suspended_at, buried_until, created_at)
     SELECT nn.user_id, pg_temp.uuid7(nn.created_at), nn.id, o, s.state,
            CASE s.state
              WHEN 'new' THEN nn.created_at
              WHEN 'review' THEN now() + ((h % 210) - 30) * interval '1 day' + (h % 1440) * interval '1 minute'
              ELSE now() + ((h % 60) - 30) * interval '1 minute' END,
            CASE WHEN s.state = 'new' THEN 0 ELSE 0.5 + (h % 3000) / 10.0 END,
            CASE WHEN s.state = 'new' THEN 0 ELSE 1 + (h % 900) / 100.0 END,
            CASE WHEN s.state = 'review' THEN 1 + h % 200 ELSE 0 END,
            CASE WHEN s.state = 'new' THEN 0 ELSE 1 + h % 30 END,
            CASE WHEN s.state = 'new' THEN 0 ELSE h % 8 END,
            CASE WHEN s.state = 'new' THEN NULL ELSE now() - (1 + h % 200) * interval '1 day' END,
            CASE WHEN h % 100 < 2 THEN now() - interval '3 days' END,
            CASE WHEN h % 100 = 2 THEN now() + interval '12 hours' END,
            nn.created_at
     FROM notes nn
     CROSS JOIN LATERAL generate_series(0, CASE nn.template
       WHEN 'basic' THEN 0 WHEN 'basic_reverse' THEN 1 ELSE abs(hashtext(nn.id::text)) % 15 END) o
     CROSS JOIN LATERAL (SELECT abs(hashtext(nn.id::text || ':' || o)) AS h) hh
     CROSS JOIN LATERAL (SELECT CASE
       WHEN hh.h % 100 < 30 THEN 'new'
       WHEN hh.h % 100 < 33 THEN 'learning'
       WHEN hh.h % 100 < 35 THEN 'relearning'
       ELSE 'review' END AS state) s
     WHERE nn.user_id = $1`,
  );

  // Historia: ~3 logi na kartę w powtórkach (ostatni rok) + 60 odpowiedzi "dzisiaj" (6 nowych, 54 powtórki,
  // więc limity dzienne nie są wyczerpane i mierzymy wszystkie części kolejki); 1% unieważnionych.
  await q(
    `INSERT INTO review_logs (user_id, id, card_id, rating, reviewed_at, received_at, duration_ms, mode, affects_schedule,
                              state_before, due_before, stability_before, difficulty_before, scheduled_days_before,
                              learning_steps_before, reps_before, lapses_before, last_review_before)
     SELECT c.user_id, pg_temp.uuid7(t), c.id, 1 + abs(hashtext(c.id::text || k)) % 4, t, t, 5000, 'scheduled', true,
            CASE WHEN k = 1 THEN 'new' ELSE 'review' END, t, 1, 5, 1, 0, k - 1, 0, NULL
     FROM cards c
     CROSS JOIN generate_series(1, 3) k
     CROSS JOIN LATERAL (SELECT now() - (400 - k * 100 + abs(hashtext(c.id::text)) % 90) * interval '1 day' AS t) tt
     WHERE c.user_id = $1 AND c.state = 'review'`,
  );
  await q(
    `INSERT INTO review_logs (user_id, id, card_id, rating, reviewed_at, received_at, mode, affects_schedule,
                              state_before, due_before, stability_before, difficulty_before, scheduled_days_before,
                              learning_steps_before, reps_before, lapses_before)
     SELECT c.user_id, gen_random_uuid(), c.id, 3, now() - (r % 60) * interval '1 minute', now(), 'scheduled', true,
            CASE WHEN r % 10 = 0 THEN 'new' ELSE 'review' END, now(), 1, 5, 1, 0, 1, 0
     FROM (SELECT id, user_id, row_number() OVER (ORDER BY id) AS r FROM cards WHERE user_id = $1 AND state = 'review' LIMIT 60) c`,
  );
  await q(
    `INSERT INTO review_voids (user_id, log_id)
     SELECT user_id, id FROM review_logs WHERE user_id = $1 AND abs(hashtext(id::text)) % 100 = 0`,
  );
}
