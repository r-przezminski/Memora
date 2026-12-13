# Faza 0d: pełne plany zapytań (plik generowany)

## getStudyCounts (bez filtra)

Przebiegi [ms]: 21.3, 18.9, 18.8, 18.0, 18.2

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.005..0.005 rows=1 loops=1)
        Filter: (id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.062 ms
Execution Time: 0.016 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1318.79..1318.81 rows=1 width=8) (actual time=0.365..0.368 rows=1 loops=1)
  Buffers: shared hit=41
  ->  Hash Right Anti Join  (cost=1226.23..1315.26 rows=353 width=6) (actual time=0.353..0.361 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=41
        ->  Seq Scan on review_voids v  (cost=0.00..83.75 rows=1969 width=32) (actual time=0.004..0.207 rows=1969 loops=1)
              Filter: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Rows Removed by Filter: 2011
              Buffers: shared hit=34
        ->  Hash  (cost=1221.79..1221.79 rows=355 width=38) (actual time=0.033..0.033 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=7
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1221.79 rows=355 width=38) (actual time=0.013..0.025 rows=60 loops=1)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=7
Planning Time: 0.114 ms
Execution Time: 0.383 ms
```

### Zapytanie #3

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'new' limit $3) as "q"
```

```
Aggregate  (cost=14.11..14.12 rows=1 width=4) (actual time=0.066..0.066 rows=1 loops=1)
  Buffers: shared hit=35
  ->  Limit  (cost=0.42..13.93 rows=14 width=4) (actual time=0.038..0.064 rows=14 loops=1)
        Buffers: shared hit=35
        ->  Nested Loop  (cost=0.42..28252.91 rows=29280 width=4) (actual time=0.037..0.062 rows=14 loops=1)
              Buffers: shared hit=35
              ->  Seq Scan on cards c  (cost=0.00..7527.53 rows=29280 width=32) (actual time=0.006..0.014 rows=14 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:52.821+00'::timestamp with time zone)) AND (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (state = 'new'::text))
                    Rows Removed by Filter: 44
                    Buffers: shared hit=3
              ->  Memoize  (cost=0.42..0.99 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=14)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 6  Misses: 8  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                    Buffers: shared hit=32
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.98 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=8)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=32
Planning:
  Buffers: shared hit=3
Planning Time: 0.211 ms
Execution Time: 0.082 ms
```

### Zapytanie #4

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz limit $4) as "q"
```

```
Aggregate  (cost=150.01..150.02 rows=1 width=4) (actual time=0.495..0.496 rows=1 loops=1)
  Buffers: shared hit=475
  ->  Limit  (cost=0.42..148.19 rows=146 width=4) (actual time=0.036..0.485 rows=146 loops=1)
        Buffers: shared hit=475
        ->  Nested Loop  (cost=0.42..28679.42 rows=28337 width=4) (actual time=0.035..0.474 rows=146 loops=1)
              Buffers: shared hit=475
              ->  Seq Scan on cards c  (cost=0.00..8033.46 rows=28337 width=32) (actual time=0.006..0.216 rows=146 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:52.821+00'::timestamp with time zone)) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone) AND (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (state = 'review'::text))
                    Rows Removed by Filter: 1330
                    Buffers: shared hit=31
              ->  Memoize  (cost=0.42..1.01 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=146)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 35  Misses: 111  Evictions: 0  Overflows: 0  Memory Usage: 16kB
                    Buffers: shared hit=444
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=111)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=444
Planning:
  Buffers: shared hit=3
Planning Time: 0.202 ms
Execution Time: 0.511 ms
```

### Zapytanie #5

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz) as "q"
```

```
Aggregate  (cost=8295.66..8295.67 rows=1 width=4) (actual time=16.330..16.332 rows=1 loops=1)
  Buffers: shared hit=5239
  ->  Hash Join  (cost=4756.78..8290.26 rows=2161 width=0) (actual time=13.892..16.190 rows=3663 loops=1)
        Hash Cond: (c.note_id = n.id)
        Buffers: shared hit=5239
        ->  Bitmap Heap Scan on cards c  (cost=122.66..3650.46 rows=2161 width=32) (actual time=0.405..1.996 rows=3663 loops=1)
              Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (due <= '2026-12-13 23:06:52.821+00'::timestamp with time zone) AND (deleted_at IS NULL) AND (suspended_at IS NULL) AND (state = ANY ('{learning,relearning}'::text[])))
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:52.821+00'::timestamp with time zone))
              Heap Blocks: exact=1687
              Buffers: shared hit=1730
              ->  Bitmap Index Scan on cards_learning_due_idx  (cost=0.00..122.11 rows=2183 width=0) (actual time=0.253..0.253 rows=3663 loops=1)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (due <= '2026-12-13 23:06:52.821+00'::timestamp with time zone))
                    Buffers: shared hit=43
        ->  Hash  (cost=4259.00..4259.00 rows=30010 width=32) (actual time=13.478..13.478 rows=30000 loops=1)
              Buckets: 32768  Batches: 1  Memory Usage: 2131kB
              Buffers: shared hit=3509
              ->  Seq Scan on notes n  (cost=0.00..4259.00 rows=30010 width=32) (actual time=0.003..10.329 rows=30000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid))
                    Rows Removed by Filter: 30000
                    Buffers: shared hit=3509
Planning:
  Buffers: shared hit=3
Planning Time: 0.189 ms
Execution Time: 16.353 ms
```

## getStudyBatch 30 kart (bez filtra)

Przebiegi [ms]: 6.1, 5.3, 5.7, 4.5, 5.2

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.006..0.007 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=1)
        Filter: (id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.001 rows=1 loops=1)
        Filter: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.036 ms
Execution Time: 0.013 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1318.79..1318.81 rows=1 width=8) (actual time=0.358..0.359 rows=1 loops=1)
  Buffers: shared hit=41
  ->  Hash Right Anti Join  (cost=1226.23..1315.26 rows=353 width=6) (actual time=0.348..0.353 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=41
        ->  Seq Scan on review_voids v  (cost=0.00..83.75 rows=1969 width=32) (actual time=0.004..0.194 rows=1969 loops=1)
              Filter: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Rows Removed by Filter: 2011
              Buffers: shared hit=34
        ->  Hash  (cost=1221.79..1221.79 rows=355 width=38) (actual time=0.049..0.049 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=7
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1221.79 rows=355 width=38) (actual time=0.017..0.041 rows=60 loops=1)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=7
Planning Time: 0.094 ms
Execution Time: 0.371 ms
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=0.71..215.15 rows=30 width=301) (actual time=0.017..0.103 rows=30 loops=1)
  Buffers: shared hit=147
  ->  Nested Loop  (cost=0.71..15447.77 rows=2161 width=301) (actual time=0.016..0.100 rows=30 loops=1)
        Buffers: shared hit=147
        ->  Index Scan using cards_learning_due_idx on cards c  (cost=0.29..6047.92 rows=2161 width=64) (actual time=0.007..0.021 rows=30 loops=1)
              Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (due <= '2026-12-13 23:06:53.002+00'::timestamp with time zone))
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:53.002+00'::timestamp with time zone))
              Buffers: shared hit=31
        ->  Memoize  (cost=0.42..4.46 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=30)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 1  Misses: 29  Evictions: 0  Overflows: 0  Memory Usage: 10kB
              Buffers: shared hit=116
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..4.45 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=29)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=116
Planning:
  Buffers: shared hit=3
Planning Time: 0.201 ms
Execution Time: 0.131 ms
```

### Zapytanie #4

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=0.84..39.08 rows=30 width=301) (actual time=0.031..0.139 rows=30 loops=1)
  Buffers: shared hit=154
  ->  Nested Loop  (cost=0.84..36120.10 rows=28337 width=301) (actual time=0.031..0.136 rows=30 loops=1)
        Buffers: shared hit=154
        ->  Index Scan using cards_review_due_idx on cards c  (cost=0.42..15474.14 rows=28337 width=64) (actual time=0.006..0.028 rows=30 loops=1)
              Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:53.002+00'::timestamp with time zone))
              Buffers: shared hit=34
        ->  Memoize  (cost=0.42..1.01 rows=1 width=285) (actual time=0.003..0.003 rows=1 loops=30)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 30  Evictions: 0  Overflows: 0  Memory Usage: 11kB
              Buffers: shared hit=120
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=30)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=120
Planning:
  Buffers: shared hit=3
Planning Time: 0.169 ms
Execution Time: 0.151 ms
```

### Zapytanie #5

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and "c"."state" = $3 order by "c"."note_id" asc, "c"."ord" asc limit $4
```

```
Limit  (cost=2.22..16.48 rows=14 width=301) (actual time=0.012..0.022 rows=14 loops=1)
  Buffers: shared hit=10
  ->  Merge Join  (cost=2.22..29823.53 rows=29280 width=301) (actual time=0.011..0.021 rows=14 loops=1)
        Merge Cond: (c.note_id = n.id)
        Buffers: shared hit=10
        ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15724.29 rows=29280 width=64) (actual time=0.006..0.008 rows=14 loops=1)
              Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:53.002+00'::timestamp with time zone))
              Buffers: shared hit=5
        ->  Index Scan using notes_pkey on notes n  (cost=0.41..13874.29 rows=30010 width=285) (actual time=0.004..0.008 rows=22 loops=1)
              Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Filter: (deleted_at IS NULL)
              Buffers: shared hit=5
Planning:
  Buffers: shared hit=3
Planning Time: 0.161 ms
Execution Time: 0.031 ms
```

## getStudyBatch 30 kart, filtr: folder z podfolderami

Przebiegi [ms]: 22.1, 16.5, 16.5, 16.6, 16.2

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.005 rows=1 loops=1)
        Filter: (id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.042 ms
Execution Time: 0.015 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1318.79..1318.81 rows=1 width=8) (actual time=0.340..0.341 rows=1 loops=1)
  Buffers: shared hit=41
  ->  Hash Right Anti Join  (cost=1226.23..1315.26 rows=353 width=6) (actual time=0.329..0.334 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=41
        ->  Seq Scan on review_voids v  (cost=0.00..83.75 rows=1969 width=32) (actual time=0.004..0.198 rows=1969 loops=1)
              Filter: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Rows Removed by Filter: 2011
              Buffers: shared hit=34
        ->  Hash  (cost=1221.79..1221.79 rows=355 width=38) (actual time=0.029..0.029 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=7
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1221.79 rows=355 width=38) (actual time=0.010..0.022 rows=60 loops=1)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=7
Planning Time: 0.105 ms
Execution Time: 0.354 ms
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($3::uuid[])
      ) and c.state IN ('learning', 'relearning') AND c.due <= $4::timestamptz order by "c"."due" asc, "c"."id" asc limit $5
```

```
Limit  (cost=3299.78..3299.85 rows=30 width=301) (actual time=9.089..9.093 rows=30 loops=1)
  Buffers: shared hit=13723
  ->  Sort  (cost=3299.78..3299.90 rows=50 width=301) (actual time=9.088..9.091 rows=30 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 49kB
        Buffers: shared hit=13723
        ->  Nested Loop  (cost=24.06..3298.37 rows=50 width=301) (actual time=0.046..8.981 rows=340 loops=1)
              Buffers: shared hit=13723
              ->  Nested Loop  (cost=23.64..2337.65 rows=696 width=301) (actual time=0.023..1.683 rows=2718 loops=1)
                    Buffers: shared hit=2722
                    ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.018..0.024 rows=31 loops=1)
                          Group Key: fc1.user_id, fc1.descendant_id
                          Batches: 1  Memory Usage: 24kB
                          Buffers: shared hit=4
                          ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.008..0.011 rows=31 loops=1)
                                Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                Heap Blocks: exact=2
                                Buffers: shared hit=4
                                ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.006..0.006 rows=31 loops=1)
                                      Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                      Buffers: shared hit=2
                    ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.19 rows=44 width=301) (actual time=0.002..0.041 rows=88 loops=31)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (folder_id = fc1.descendant_id))
                          Buffers: shared hit=2718
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=1 width=64) (actual time=0.002..0.003 rows=0 loops=2718)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:53.143+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])) AND (due <= '2026-12-13 23:06:53.143+00'::timestamp with time zone))
                    Rows Removed by Filter: 3
                    Buffers: shared hit=11001
Planning:
  Buffers: shared hit=3
Planning Time: 0.339 ms
Execution Time: 9.117 ms
```

### Zapytanie #4

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($3::uuid[])
      ) and c.state = 'review' AND c.due < $4::timestamptz order by "c"."due" asc, "c"."id" asc limit $5
```

```
Limit  (cost=5.29..1965.97 rows=30 width=301) (actual time=0.082..1.713 rows=30 loops=1)
  Buffers: shared hit=1534
  ->  Nested Loop Semi Join  (cost=5.29..42944.29 rows=657 width=301) (actual time=0.082..1.711 rows=30 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 9065
        Buffers: shared hit=1534
        ->  Nested Loop  (cost=0.84..36120.10 rows=28337 width=333) (actual time=0.042..1.038 rows=307 loops=1)
              Buffers: shared hit=1530
              ->  Index Scan using cards_review_due_idx on cards c  (cost=0.42..15474.14 rows=28337 width=64) (actual time=0.012..0.195 rows=307 loops=1)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:53.143+00'::timestamp with time zone))
                    Buffers: shared hit=314
              ->  Memoize  (cost=0.42..1.01 rows=1 width=301) (actual time=0.003..0.003 rows=1 loops=307)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 3  Misses: 304  Evictions: 0  Overflows: 0  Memory Usage: 106kB
                    Buffers: shared hit=1216
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=301) (actual time=0.002..0.002 rows=1 loops=304)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1216
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=307)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.010..0.014 rows=31 loops=1)
                    Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.005 rows=31 loops=1)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.359 ms
Execution Time: 1.735 ms
```

### Zapytanie #5

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($3::uuid[])
      ) and "c"."state" = $4 order by "c"."note_id" asc, "c"."ord" asc limit $5
```

```
Limit  (cost=6.67..766.82 rows=14 width=301) (actual time=0.128..0.608 rows=14 loops=1)
  Buffers: shared hit=41
  ->  Nested Loop Semi Join  (cost=6.67..36874.03 rows=679 width=301) (actual time=0.128..0.607 rows=14 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 6121
        Buffers: shared hit=41
        ->  Merge Join  (cost=2.22..29823.53 rows=29280 width=333) (actual time=0.013..0.152 rows=204 loops=1)
              Merge Cond: (c.note_id = n.id)
              Buffers: shared hit=37
              ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15724.29 rows=29280 width=64) (actual time=0.007..0.069 rows=204 loops=1)
                    Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:46:53.143+00'::timestamp with time zone))
                    Rows Removed by Filter: 3
                    Buffers: shared hit=20
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..13874.29 rows=30010 width=301) (actual time=0.004..0.049 rows=195 loops=1)
                    Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=17
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=204)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.007..0.010 rows=31 loops=1)
                    Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.004..0.004 rows=31 loops=1)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.320 ms
Execution Time: 0.624 ms
```

## listCards: folder + tagi (hasAny) + tekst, strona 1 (50)

Przebiegi [ms]: 6.0, 6.4, 6.8, 12.2, 13.8

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($2::uuid[])
      ) AND EXISTS (SELECT 1 FROM "note_tags" AS "t2"
        WHERE "t2"."user_id" = "n"."user_id" AND "t2"."note_id" = "n"."id" AND "t2"."tag_id" = ANY($3::uuid[])) AND "n"."search_text" LIKE '%' || f_norm($4::text) || '%') order by "c"."due" asc, "c"."id" asc limit $5
```

```
Limit  (cost=2679.05..2679.06 rows=5 width=368) (actual time=6.956..6.965 rows=51 loops=1)
  Buffers: shared hit=5466
  ->  Sort  (cost=2679.05..2679.06 rows=5 width=368) (actual time=6.954..6.960 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: quicksort  Memory: 75kB
        Buffers: shared hit=5466
        ->  Nested Loop  (cost=24.48..2678.99 rows=5 width=368) (actual time=0.092..6.853 rows=99 loops=1)
              Buffers: shared hit=5466
              ->  Nested Loop Semi Join  (cost=24.06..2675.27 rows=1 width=288) (actual time=0.075..6.546 rows=24 loops=1)
                    Buffers: shared hit=5368
                    ->  Nested Loop  (cost=23.64..2334.29 rows=190 width=272) (actual time=0.063..3.685 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.053..0.067 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.023..0.031 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.015..0.015 rows=31 loops=1)
                                            Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.30 rows=12 width=256) (actual time=0.007..0.113 rows=28 loops=31)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.79 rows=1 width=32) (actual time=0.003..0.003 rows=0 loops=874)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                          Heap Fetches: 24
                          Buffers: shared hit=2646
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..3.66 rows=3 width=128) (actual time=0.005..0.007 rows=4 loops=24)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=98
Planning:
  Buffers: shared hit=3
Planning Time: 1.157 ms
Execution Time: 7.025 ms
```

## listCards: folder + tagi + tekst, strona 2 (kursor)

Przebiegi [ms]: 6.0, 6.4, 6.1, 7.6, 5.7

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($2::uuid[])
      ) AND EXISTS (SELECT 1 FROM "note_tags" AS "t2"
        WHERE "t2"."user_id" = "n"."user_id" AND "t2"."note_id" = "n"."id" AND "t2"."tag_id" = ANY($3::uuid[])) AND "n"."search_text" LIKE '%' || f_norm($4::text) || '%') and (("c"."due" > $5::timestamptz) OR ("c"."due" = $6::timestamptz AND "c"."id" > $7::uuid)) order by "c"."due" asc, "c"."id" asc limit $8
```

```
Limit  (cost=2679.00..2679.00 rows=2 width=368) (actual time=3.358..3.366 rows=49 loops=1)
  Buffers: shared hit=5466
  ->  Sort  (cost=2679.00..2679.00 rows=2 width=368) (actual time=3.357..3.363 rows=49 loops=1)
        Sort Key: c.due, c.id
        Sort Method: quicksort  Memory: 49kB
        Buffers: shared hit=5466
        ->  Nested Loop  (cost=24.48..2678.99 rows=2 width=368) (actual time=0.336..3.336 rows=49 loops=1)
              Buffers: shared hit=5466
              ->  Nested Loop Semi Join  (cost=24.06..2675.27 rows=1 width=288) (actual time=0.032..3.214 rows=24 loops=1)
                    Buffers: shared hit=5368
                    ->  Nested Loop  (cost=23.64..2334.29 rows=190 width=272) (actual time=0.026..1.739 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.021..0.027 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.011..0.014 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.007 rows=31 loops=1)
                                            Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.30 rows=12 width=256) (actual time=0.003..0.053 rows=28 loops=31)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.79 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=874)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                          Heap Fetches: 24
                          Buffers: shared hit=2646
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..3.68 rows=2 width=128) (actual time=0.003..0.003 rows=2 loops=24)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND ((due > '2027-01-05 13:08:29.720091+00'::timestamp with time zone) OR ((due = '2027-01-05 13:08:29.720091+00'::timestamp with time zone) AND (id > '019d833f-3e3a-7596-a524-6d9057827dcd'::uuid))))
                    Rows Removed by Filter: 2
                    Buffers: shared hit=98
Planning:
  Buffers: shared hit=3
Planning Time: 0.691 ms
Execution Time: 3.402 ms
```

## listCards: tagi hasAll (2 tagi)

Przebiegi [ms]: 2.3, 2.1, 2.1, 2.1, 2.0

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (("n"."user_id", "n"."id") IN (
            SELECT "t1"."user_id", "t1"."note_id"
            FROM "note_tags" AS "t1"
            WHERE "t1"."user_id" = $2::uuid
              AND "t1"."tag_id" = ANY($3::uuid[])
            GROUP BY "t1"."user_id", "t1"."note_id"
            HAVING count(*) = $4::int8
          )) order by "c"."created_at" desc, "c"."id" asc limit $5
```

```
Limit  (cost=824.29..824.30 rows=3 width=368) (actual time=0.610..0.611 rows=5 loops=1)
  Buffers: shared hit=457
  ->  Sort  (cost=824.29..824.30 rows=3 width=368) (actual time=0.610..0.610 rows=5 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=457
        ->  Nested Loop  (cost=801.33..824.27 rows=3 width=368) (actual time=0.539..0.605 rows=5 loops=1)
              Buffers: shared hit=457
              ->  Nested Loop  (cost=800.91..822.88 rows=1 width=272) (actual time=0.533..0.588 rows=5 loops=1)
                    Buffers: shared hit=437
                    ->  HashAggregate  (cost=800.49..806.00 rows=2 width=32) (actual time=0.527..0.574 rows=5 loops=1)
                          Group Key: t1.note_id
                          Filter: (count(*) = '2'::bigint)
                          Batches: 1  Memory Usage: 193kB
                          Rows Removed by Filter: 918
                          Buffers: shared hit=417
                          ->  Bitmap Heap Scan on note_tags t1  (cost=29.37..798.28 rows=442 width=32) (actual time=0.097..0.341 rows=928 loops=1)
                                Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                                Heap Blocks: exact=401
                                Buffers: shared hit=417
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.26 rows=442 width=0) (actual time=0.065..0.065 rows=928 loops=1)
                                      Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                                      Buffers: shared hit=16
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=5)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = t1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=20
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=128) (actual time=0.002..0.002 rows=1 loops=5)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=20
Planning:
  Buffers: shared hit=6
Planning Time: 0.296 ms
Execution Time: 0.640 ms
```

## listCards: relacja source (typ diagram)

Przebiegi [ms]: 2.3, 2.5, 2.5, 2.6, 2.4

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and EXISTS (
    SELECT 1 FROM resources AS "r1"
    WHERE "r1"."user_id" = "n"."user_id"
      AND "r1"."id" = "n"."source_resource_id"
      AND "r1"."deleted_at" IS NULL
      AND ("r1"."type" = ANY($2::text[]))
  ) order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=5.32..220.29 rows=51 width=368) (actual time=0.515..0.791 rows=51 loops=1)
  Buffers: shared hit=827
  ->  Incremental Sort  (cost=5.32..59712.53 rows=14165 width=368) (actual time=0.514..0.788 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 41kB  Peak Memory: 41kB
        Buffers: shared hit=827
        ->  Nested Loop  (cost=1.14..59075.10 rows=14165 width=368) (actual time=0.180..0.757 rows=56 loops=1)
              Buffers: shared hit=827
              ->  Nested Loop  (cost=0.84..54341.62 rows=101423 width=352) (actual time=0.033..0.526 rows=612 loops=1)
                    Buffers: shared hit=674
                    ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..20778.65 rows=101423 width=128) (actual time=0.006..0.080 rows=612 loops=1)
                          Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                          Buffers: shared hit=66
                    ->  Memoize  (cost=0.42..0.60 rows=1 width=256) (actual time=0.000..0.000 rows=1 loops=612)
                          Cache Key: c.note_id
                          Cache Mode: logical
                          Hits: 460  Misses: 152  Evictions: 0  Overflows: 0  Memory Usage: 54kB
                          Buffers: shared hit=608
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=152)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=608
              ->  Memoize  (cost=0.29..0.42 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=612)
                    Cache Key: n.source_resource_id
                    Cache Mode: logical
                    Hits: 560  Misses: 52  Evictions: 0  Overflows: 0  Memory Usage: 5kB
                    Buffers: shared hit=153
                    ->  Index Scan using resources_pkey on resources r1  (cost=0.28..0.41 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=52)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = n.source_resource_id))
                          Filter: ((deleted_at IS NULL) AND (type = ANY ('{diagram}'::text[])))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=153
Planning:
  Buffers: shared hit=8
Planning Time: 0.366 ms
Execution Time: 0.812 ms
```

## listCards: sam tekst, słowo rzadkie

Przebiegi [ms]: 2.4, 2.4, 2.1, 2.0, 2.0

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "n"."search_text" LIKE '%' || f_norm($2::text) || '%' order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=1997.36..1997.39 rows=10 width=368) (actual time=1.204..1.205 rows=0 loops=1)
  Buffers: shared hit=452
  ->  Sort  (cost=1997.36..1997.39 rows=10 width=368) (actual time=1.203..1.204 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=452
        ->  Nested Loop  (cost=1939.63..1997.20 rows=10 width=368) (actual time=1.201..1.202 rows=0 loops=1)
              Buffers: shared hit=452
              ->  Bitmap Heap Scan on notes n  (cost=1939.21..1950.99 rows=3 width=256) (actual time=1.201..1.201 rows=0 loops=1)
                    Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (search_text ~~ '%xylofon%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=452
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1939.21 rows=3 width=0) (actual time=1.199..1.199 rows=0 loops=1)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (search_text ~~ '%xylofon%'::text))
                          Buffers: shared hit=452
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=128) (never executed)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.229 ms
Execution Time: 1.220 ms
```

## listCards: bez filtra, sort due asc

Przebiegi [ms]: 1.9, 1.8, 1.7, 1.8, 1.7

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE order by "c"."due" asc, "c"."id" asc limit $2
```

```
Limit  (cost=0.84..28.03 rows=51 width=368) (actual time=0.049..0.144 rows=51 loops=1)
  Buffers: shared hit=119
  ->  Nested Loop  (cost=0.84..54060.74 rows=101423 width=368) (actual time=0.048..0.140 rows=51 loops=1)
        Buffers: shared hit=119
        ->  Index Scan using cards_due_idx on cards c  (cost=0.42..19990.65 rows=101423 width=128) (actual time=0.011..0.020 rows=51 loops=1)
              Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Buffers: shared hit=11
        ->  Memoize  (cost=0.42..0.60 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 24  Misses: 27  Evictions: 0  Overflows: 0  Memory Usage: 10kB
              Buffers: shared hit=108
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=27)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=108
Planning:
  Buffers: shared hit=3
Planning Time: 0.184 ms
Execution Time: 0.163 ms
```

## listCards: lapses >= 5, sort lapses desc + due

Przebiegi [ms]: 1.5, 1.3, 1.4, 1.3, 1.3

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", ("c"."lapses")::text as "__k0", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k1" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."lapses" >= $2::int4 order by "c"."lapses" desc, "c"."due" asc, "c"."id" asc limit $3
```

```
Limit  (cost=0.84..69.49 rows=51 width=400) (actual time=0.031..0.176 rows=51 loops=1)
  Buffers: shared hit=259
  ->  Nested Loop  (cost=0.84..36438.19 rows=27070 width=400) (actual time=0.031..0.172 rows=51 loops=1)
        Buffers: shared hit=259
        ->  Index Scan using cards_lapses_idx on cards c  (cost=0.42..15635.28 rows=27070 width=128) (actual time=0.005..0.020 rows=51 loops=1)
              Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (lapses >= 5))
              Buffers: shared hit=55
        ->  Memoize  (cost=0.42..1.04 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 51  Evictions: 0  Overflows: 0  Memory Usage: 18kB
              Buffers: shared hit=204
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.03 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=51)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=204
Planning:
  Buffers: shared hit=3
Planning Time: 0.128 ms
Execution Time: 0.192 ms
```

## countByFilter: folder + tagi + tekst (cap 1000)

Przebiegi [ms]: 5.2, 5.2, 5.0, 4.7, 4.7

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($2::uuid[])
      ) AND EXISTS (SELECT 1 FROM "note_tags" AS "t2"
        WHERE "t2"."user_id" = "n"."user_id" AND "t2"."note_id" = "n"."id" AND "t2"."tag_id" = ANY($3::uuid[])) AND "n"."search_text" LIKE '%' || f_norm($4::text) || '%') limit $5) as "matched"
```

```
Aggregate  (cost=2679.03..2679.04 rows=1 width=4) (actual time=3.393..3.395 rows=1 loops=1)
  Buffers: shared hit=5466
  ->  Limit  (cost=24.48..2678.97 rows=5 width=4) (actual time=0.035..3.387 rows=99 loops=1)
        Buffers: shared hit=5466
        ->  Nested Loop  (cost=24.48..2678.97 rows=5 width=4) (actual time=0.035..3.381 rows=99 loops=1)
              Buffers: shared hit=5466
              ->  Nested Loop Semi Join  (cost=24.06..2675.27 rows=1 width=64) (actual time=0.030..3.290 rows=24 loops=1)
                    Buffers: shared hit=5368
                    ->  Nested Loop  (cost=23.64..2334.29 rows=190 width=48) (actual time=0.025..1.797 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.020..0.026 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.010..0.014 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.006..0.007 rows=31 loops=1)
                                            Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (ancestor_id = ANY ('{b420f93c-848a-459d-a999-3893db135d6b}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.30 rows=12 width=48) (actual time=0.003..0.055 rows=28 loops=31)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.79 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=874)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                          Heap Fetches: 24
                          Buffers: shared hit=2646
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..3.66 rows=3 width=32) (actual time=0.003..0.003 rows=4 loops=24)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=98
Planning:
  Buffers: shared hit=3
Planning Time: 0.650 ms
Execution Time: 3.422 ms
```

## countByFilter: wszystkie karty (cap 1000 → 1000+)

Przebiegi [ms]: 1.5, 1.5, 1.3, 1.3, 1.6

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE limit $2) as "matched"
```

```
Aggregate  (cost=292.08..292.09 rows=1 width=4) (actual time=0.834..0.835 rows=1 loops=1)
  Buffers: shared hit=1129
  ->  Limit  (cost=0.42..279.56 rows=1001 width=4) (actual time=0.048..0.792 rows=1001 loops=1)
        Buffers: shared hit=1129
        ->  Nested Loop  (cost=0.42..28283.18 rows=101423 width=4) (actual time=0.048..0.745 rows=1001 loops=1)
              Buffers: shared hit=1129
              ->  Seq Scan on cards c  (cost=0.00..6515.66 rows=101423 width=32) (actual time=0.004..0.122 rows=1001 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid))
                    Buffers: shared hit=21
              ->  Memoize  (cost=0.42..0.60 rows=1 width=32) (actual time=0.000..0.000 rows=1 loops=1001)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 724  Misses: 277  Evictions: 0  Overflows: 0  Memory Usage: 39kB
                    Buffers: shared hit=1108
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=277)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1108
Planning:
  Buffers: shared hit=3
Planning Time: 0.134 ms
Execution Time: 0.849 ms
```

## countByFilter: tagi hasAll

Przebiegi [ms]: 1.7, 1.7, 1.8, 1.8, 2.0

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (("n"."user_id", "n"."id") IN (
            SELECT "t1"."user_id", "t1"."note_id"
            FROM "note_tags" AS "t1"
            WHERE "t1"."user_id" = $2::uuid
              AND "t1"."tag_id" = ANY($3::uuid[])
            GROUP BY "t1"."user_id", "t1"."note_id"
            HAVING count(*) = $4::int8
          )) limit $5) as "matched"
```

```
Aggregate  (cost=824.29..824.30 rows=1 width=4) (actual time=0.503..0.504 rows=1 loops=1)
  Buffers: shared hit=465
  ->  Limit  (cost=801.33..824.25 rows=3 width=4) (actual time=0.432..0.501 rows=42 loops=1)
        Buffers: shared hit=465
        ->  Nested Loop  (cost=801.33..824.25 rows=3 width=4) (actual time=0.431..0.498 rows=42 loops=1)
              Buffers: shared hit=465
              ->  Nested Loop  (cost=800.91..822.88 rows=1 width=48) (actual time=0.428..0.475 rows=7 loops=1)
                    Buffers: shared hit=435
                    ->  HashAggregate  (cost=800.49..806.00 rows=2 width=32) (actual time=0.424..0.460 rows=7 loops=1)
                          Group Key: t1.note_id
                          Filter: (count(*) = '2'::bigint)
                          Batches: 1  Memory Usage: 169kB
                          Rows Removed by Filter: 844
                          Buffers: shared hit=407
                          ->  Bitmap Heap Scan on note_tags t1  (cost=29.37..798.28 rows=442 width=32) (actual time=0.083..0.266 rows=858 loops=1)
                                Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,1699c8ef-baf6-49a7-ac76-6cf3c829c7d0}'::uuid[])))
                                Heap Blocks: exact=392
                                Buffers: shared hit=407
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.26 rows=442 width=0) (actual time=0.049..0.049 rows=858 loops=1)
                                      Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,1699c8ef-baf6-49a7-ac76-6cf3c829c7d0}'::uuid[])))
                                      Buffers: shared hit=15
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=7)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = t1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=28
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=32) (actual time=0.002..0.003 rows=6 loops=7)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=30
Planning:
  Buffers: shared hit=6
Planning Time: 0.251 ms
Execution Time: 0.524 ms
```

## listResources: tekst (tytuł/treść/wyciągi)

Przebiegi [ms]: 7.3, 7.9, 7.7, 7.5, 7.6

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", (SELECT f.mime FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "mime", (SELECT f.size_bytes::text FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "size_bytes", r.metadata #>> '{embed,provider}' as "embed_provider", coalesce((SELECT array_agg(rt.tag_id ORDER BY rt.tag_id) FROM resource_tags rt WHERE rt.user_id = r.user_id AND rt.resource_id = r.id), '{}') as "tag_ids", to_char("r"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and ("r"."search_text" LIKE '%' || f_norm($2::text) || '%' OR EXISTS (
        SELECT 1 FROM resource_extracts AS "e1"
        WHERE "e1"."user_id" = "r"."user_id"
          AND "e1"."resource_id" = "r"."id"
          AND "e1"."search_text" LIKE '%' || f_norm($3::text) || '%'
      )) order by "r"."created_at" desc, "r"."id" asc limit $4
```

```
Limit  (cost=13.58..1964.87 rows=51 width=345) (actual time=5.583..5.771 rows=51 loops=1)
  Buffers: shared hit=480
  ->  Result  (cost=13.58..79480.92 rows=2077 width=345) (actual time=5.582..5.767 rows=51 loops=1)
        Buffers: shared hit=480
        ->  Incremental Sort  (cost=13.58..27690.92 rows=2077 width=265) (actual time=5.573..5.616 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=222
              ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..27597.46 rows=2077 width=265) (actual time=0.010..5.596 rows=52 loops=1)
                    Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                    Filter: ((search_text ~~ '%fotosynteza%'::text) OR (ANY ((user_id = (hashed SubPlan 5).col1) AND (id = (hashed SubPlan 5).col2))))
                    Rows Removed by Filter: 19
                    Buffers: shared hit=222
                    SubPlan 5
                      ->  Seq Scan on resource_extracts e1  (cost=0.00..220.32 rows=1 width=32) (actual time=0.006..5.294 rows=1225 loops=1)
                            Filter: (search_text ~~ '%fotosynteza%'::text)
                            Rows Removed by Filter: 1
                            Buffers: shared hit=205
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=54
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=54
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=51)
                Buffers: shared hit=150
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 48
                      Buffers: shared hit=150
Planning:
  Buffers: shared hit=5
Planning Time: 0.393 ms
Execution Time: 5.798 ms
```

## listResources: hasDueCards

Przebiegi [ms]: 2.5, 2.2, 2.1, 2.9, 2.7

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", (SELECT f.mime FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "mime", (SELECT f.size_bytes::text FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "size_bytes", r.metadata #>> '{embed,provider}' as "embed_provider", coalesce((SELECT array_agg(rt.tag_id ORDER BY rt.tag_id) FROM resource_tags rt WHERE rt.user_id = r.user_id AND rt.resource_id = r.id), '{}') as "tag_ids", to_char("r"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and EXISTS (
    SELECT 1 FROM cards AS "c1"
    JOIN notes AS "n2" ON "n2"."user_id" = "c1"."user_id" AND "n2"."id" = "c1"."note_id"
    WHERE "c1"."user_id" = "r"."user_id"
      AND "n2"."source_resource_id" = "r"."id"
      AND "c1"."deleted_at" IS NULL AND "n2"."deleted_at" IS NULL
      AND ("c1"."suspended_at" IS NULL
          AND "c1"."state" <> 'new'
          AND "c1"."due" < $2::timestamptz)
  ) order by "r"."created_at" desc, "r"."id" asc limit $3
```

```
Limit  (cost=8.48..1663.99 rows=51 width=345) (actual time=0.462..0.836 rows=51 loops=1)
  Buffers: shared hit=1131
  ->  Result  (cost=8.48..85250.78 rows=2626 width=345) (actual time=0.461..0.832 rows=51 loops=1)
        Buffers: shared hit=1131
        ->  Incremental Sort  (cost=8.48..19771.47 rows=2626 width=265) (actual time=0.452..0.693 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=931
              ->  Nested Loop Semi Join  (cost=0.99..19653.30 rows=2626 width=265) (actual time=0.028..0.670 rows=52 loops=1)
                    Buffers: shared hit=931
                    ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..2674.38 rows=3000 width=206) (actual time=0.007..0.023 rows=78 loops=1)
                          Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                          Buffers: shared hit=17
                    ->  Nested Loop  (cost=0.71..7.27 rows=2 width=32) (actual time=0.008..0.008 rows=1 loops=78)
                          Buffers: shared hit=914
                          ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..4.52 rows=2 width=48) (actual time=0.001..0.002 rows=2 loops=78)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (source_resource_id = r.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=307
                          ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.36 rows=1 width=32) (actual time=0.003..0.003 rows=0 loops=151)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n2.id))
                                Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                                Rows Removed by Filter: 2
                                Buffers: shared hit=607
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=27
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=27
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=51)
                Buffers: shared hit=146
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 44
                      Buffers: shared hit=146
Planning:
  Buffers: shared hit=5
Planning Time: 0.375 ms
Execution Time: 0.868 ms
```

## listResources: diagramy bez fiszek (cards noneMatch)

Przebiegi [ms]: 3.7, 3.1, 2.7, 2.6, 2.8

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", (SELECT f.mime FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "mime", (SELECT f.size_bytes::text FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "size_bytes", r.metadata #>> '{embed,provider}' as "embed_provider", coalesce((SELECT array_agg(rt.tag_id ORDER BY rt.tag_id) FROM resource_tags rt WHERE rt.user_id = r.user_id AND rt.resource_id = r.id), '{}') as "tag_ids", to_char("r"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and ("r"."type" = ANY($2::text[]) AND (NOT EXISTS (
    SELECT 1 FROM cards AS "c1"
    JOIN notes AS "n2" ON "n2"."user_id" = "c1"."user_id" AND "n2"."id" = "c1"."note_id"
    WHERE "c1"."user_id" = "r"."user_id"
      AND "n2"."source_resource_id" = "r"."id"
      AND "c1"."deleted_at" IS NULL AND "n2"."deleted_at" IS NULL
      AND ("c1"."state" = ANY($3::text[]))
  ))) order by "r"."created_at" desc, "r"."id" asc limit $4
```

```
Limit  (cost=2506.05..3777.87 rows=51 width=345) (actual time=1.722..1.758 rows=12 loops=1)
  Buffers: shared hit=3177
  ->  Result  (cost=2506.05..3802.80 rows=52 width=345) (actual time=1.721..1.756 rows=12 loops=1)
        Buffers: shared hit=3177
        ->  Sort  (cost=2506.05..2506.18 rows=52 width=265) (actual time=1.708..1.709 rows=12 loops=1)
              Sort Key: r.created_at DESC, r.id
              Sort Method: quicksort  Memory: 28kB
              Buffers: shared hit=3140
              ->  Nested Loop Anti Join  (cost=9.28..2504.57 rows=52 width=265) (actual time=0.337..1.700 rows=12 loops=1)
                    Buffers: shared hit=3140
                    ->  Bitmap Heap Scan on resources r  (cost=8.58..652.80 rows=419 width=206) (actual time=0.042..0.192 rows=419 loops=1)
                          Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (type = ANY ('{diagram}'::text[])) AND (deleted_at IS NULL))
                          Heap Blocks: exact=265
                          Buffers: shared hit=267
                          ->  Bitmap Index Scan on resources_type_idx  (cost=0.00..8.47 rows=419 width=0) (actual time=0.021..0.021 rows=419 loops=1)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (type = ANY ('{diagram}'::text[])))
                                Buffers: shared hit=2
                    ->  Nested Loop  (cost=0.71..10.44 rows=7 width=32) (actual time=0.003..0.003 rows=1 loops=419)
                          Buffers: shared hit=2873
                          ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..7.66 rows=2 width=48) (actual time=0.001..0.001 rows=1 loops=419)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (source_resource_id = r.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=1245
                          ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.36 rows=3 width=32) (actual time=0.002..0.002 rows=1 loops=407)
                                Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n2.id))
                                Filter: ((deleted_at IS NULL) AND (state = ANY ('{new,learning,review,relearning}'::text[])))
                                Buffers: shared hit=1628
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=12)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=12)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.002..0.003 rows=1 loops=12)
                Buffers: shared hit=37
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=1 loops=12)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 13
                      Buffers: shared hit=37
Planning:
  Buffers: shared hit=5
Planning Time: 0.308 ms
Execution Time: 1.787 ms
```

## listResources: sort cardCount desc

Przebiegi [ms]: 62.8, 66.1, 62.7, 79.0, 74.5

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", (SELECT f.mime FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "mime", (SELECT f.size_bytes::text FROM files f WHERE f.user_id = r.user_id AND f.id = r.file_id) as "size_bytes", r.metadata #>> '{embed,provider}' as "embed_provider", coalesce((SELECT array_agg(rt.tag_id ORDER BY rt.tag_id) FROM resource_tags rt WHERE rt.user_id = r.user_id AND rt.resource_id = r.id), '{}') as "tag_ids", ((SELECT count(*) FROM cards AS "c1"
        JOIN notes AS "n2" ON "n2"."user_id" = "c1"."user_id" AND "n2"."id" = "c1"."note_id"
        WHERE "c1"."user_id" = "r"."user_id"
          AND "n2"."source_resource_id" = "r"."id"
          AND "c1"."deleted_at" IS NULL AND "n2"."deleted_at" IS NULL))::text as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and TRUE order by (SELECT count(*) FROM cards AS "c1"
        JOIN notes AS "n2" ON "n2"."user_id" = "c1"."user_id" AND "n2"."id" = "c1"."note_id"
        WHERE "c1"."user_id" = "r"."user_id"
          AND "n2"."source_resource_id" = "r"."id"
          AND "c1"."deleted_at" IS NULL AND "n2"."deleted_at" IS NULL) desc, "r"."id" asc limit $2
```

```
Limit  (cost=128585.29..134198.73 rows=51 width=353) (actual time=65.326..66.953 rows=51 loops=1)
  Buffers: shared hit=54878
  ->  Result  (cost=128585.29..458787.21 rows=3000 width=353) (actual time=40.046..41.668 rows=51 loops=1)
        Buffers: shared hit=54878
        ->  Sort  (cost=128585.29..128592.79 rows=3000 width=241) (actual time=39.914..39.919 rows=51 loops=1)
              Sort Key: ((SubPlan 5)) DESC, r.id
              Sort Method: top-N heapsort  Memory: 44kB
              Buffers: shared hit=52938
              ->  Seq Scan on resources r  (cost=0.00..128485.21 rows=3000 width=241) (actual time=0.069..38.877 rows=3000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid))
                    Rows Removed by Filter: 3000
                    Buffers: shared hit=52938
                    SubPlan 5
                      ->  Aggregate  (cost=42.55..42.56 rows=1 width=8) (actual time=0.012..0.012 rows=1 loops=3000)
                            Buffers: shared hit=52230
                            ->  Nested Loop  (cost=0.71..42.54 rows=7 width=0) (actual time=0.003..0.011 rows=10 loops=3000)
                                  Buffers: shared hit=52230
                                  ->  Index Scan using notes_source_resource_idx on notes n2_1  (cost=0.29..11.77 rows=2 width=32) (actual time=0.001..0.003 rows=3 loops=3000)
                                        Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=15153
                                  ->  Index Scan using cards_note_ord_uq on cards c1_1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.002 rows=3 loops=9158)
                                        Index Cond: ((user_id = r.user_id) AND (note_id = n2_1.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=37077
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=33
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=33
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=51)
                Buffers: shared hit=153
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 51
                      Buffers: shared hit=153
        SubPlan 4
          ->  Aggregate  (cost=42.55..42.56 rows=1 width=8) (actual time=0.029..0.029 rows=1 loops=51)
                Buffers: shared hit=1721
                ->  Nested Loop  (cost=0.71..42.54 rows=7 width=0) (actual time=0.004..0.027 rows=40 loops=51)
                      Buffers: shared hit=1721
                      ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..11.77 rows=2 width=32) (actual time=0.002..0.005 rows=6 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=419
                      ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.003 rows=6 loops=317)
                            Index Cond: ((user_id = r.user_id) AND (note_id = n2.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=1302
Planning:
  Buffers: shared hit=8
Planning Time: 0.418 ms
JIT:
  Functions: 74
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 2.557 ms (Deform 1.441 ms), Inlining 0.000 ms, Optimization 1.501 ms, Emission 23.845 ms, Total 27.903 ms
Execution Time: 69.643 ms
```

## answerCard (transakcja: blokada, log, rodzeństwo, update)

Przebiegi [ms]: 4.6, 3.8, 4.6, 3.7, 4.6

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #2

```sql
begin
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."scheduled_days", "c"."learning_steps", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."id" = $2 and "c"."deleted_at" is null and "n"."deleted_at" is null for update of "c"
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #4

```sql
select "card_id", "affects_schedule" from "review_logs" where "user_id" = $1 and "id" = $2
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #5

```sql
update "cards" set "buried_until" = $1 where "user_id" = $2 and "note_id" = $3 and "id" != $4 and "deleted_at" is null and "suspended_at" is null and "state" in ($5, $6) and ("buried_until" is null or "buried_until" < $7) returning "id"
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #6

```sql
insert into "review_logs" ("user_id", "id", "card_id", "rating", "reviewed_at", "received_at", "duration_ms", "mode", "affects_schedule", "state_before", "due_before", "stability_before", "difficulty_before", "scheduled_days_before", "learning_steps_before", "reps_before", "lapses_before", "last_review_before", "buried_siblings", "buried_until_set") values ($1, $2, $3, $4, $5, clock_timestamp(), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #7

```sql
update "cards" set "state" = $1, "due" = $2, "stability" = $3, "difficulty" = $4, "scheduled_days" = $5, "learning_steps" = $6, "reps" = $7, "lapses" = $8, "last_review_at" = $9 where "user_id" = $10 and "id" = $11 returning "id", "note_id", "ord", "state", "due", "stability", "difficulty", "scheduled_days", "learning_steps", "reps", "lapses", "last_review_at", "suspended_at", "buried_until"
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

### Zapytanie #8

```sql
commit
```

```
(bez EXPLAIN: zapytanie modyfikuje dane)
```

## Eksperymenty

### tekst „xylofon” – rola właściciela (bez RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1997.31..1997.34 rows=10 width=32) (actual time=1.226..1.227 rows=0 loops=1)
  Buffers: shared hit=452
  ->  Sort  (cost=1997.31..1997.34 rows=10 width=32) (actual time=1.226..1.226 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=452
        ->  Nested Loop  (cost=1939.63..1997.15 rows=10 width=32) (actual time=1.225..1.225 rows=0 loops=1)
              Buffers: shared hit=452
              ->  Bitmap Heap Scan on notes n  (cost=1939.21..1950.99 rows=3 width=32) (actual time=1.224..1.224 rows=0 loops=1)
                    Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (search_text ~~ '%xylofon%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=452
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1939.21 rows=3 width=0) (actual time=1.222..1.223 rows=0 loops=1)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (search_text ~~ '%xylofon%'::text))
                          Buffers: shared hit=452
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=64) (never executed)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.222 ms
Execution Time: 1.238 ms
```

### tekst „xylofon” – rola memora_app (RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=4382.85..4382.87 rows=10 width=32) (actual time=8.839..8.841 rows=0 loops=1)
  Buffers: shared hit=1796
  ->  Sort  (cost=4382.85..4382.87 rows=10 width=32) (actual time=8.839..8.840 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1796
        ->  Result  (cost=377.80..4382.68 rows=10 width=32) (actual time=8.836..8.837 rows=0 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Buffers: shared hit=1796
              ->  Nested Loop  (cost=377.80..4382.68 rows=10 width=32) (actual time=8.834..8.835 rows=0 loops=1)
                    Buffers: shared hit=1796
                    ->  Bitmap Heap Scan on notes n  (cost=377.37..4336.52 rows=3 width=32) (actual time=8.834..8.834 rows=0 loops=1)
                          Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (deleted_at IS NULL))
                          Filter: (search_text ~~ '%xylofon%'::text)
                          Rows Removed by Filter: 30000
                          Heap Blocks: exact=1755
                          Buffers: shared hit=1796
                          ->  Bitmap Index Scan on notes_folder_idx  (cost=0.00..377.37 rows=30010 width=0) (actual time=1.128..1.129 rows=30000 loops=1)
                                Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                                Buffers: shared hit=41
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=64) (never executed)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.208 ms
Execution Time: 8.859 ms
```

### tekst „rybosom” (częste) – rola właściciela (bez RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1997.31..1997.34 rows=10 width=32) (actual time=1.312..1.313 rows=0 loops=1)
  Buffers: shared hit=456
  ->  Sort  (cost=1997.31..1997.34 rows=10 width=32) (actual time=1.311..1.312 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=456
        ->  Nested Loop  (cost=1939.63..1997.15 rows=10 width=32) (actual time=1.310..1.310 rows=0 loops=1)
              Buffers: shared hit=456
              ->  Bitmap Heap Scan on notes n  (cost=1939.21..1950.99 rows=3 width=32) (actual time=1.309..1.310 rows=0 loops=1)
                    Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (search_text ~~ '%komorka%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=456
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1939.21 rows=3 width=0) (actual time=1.307..1.307 rows=0 loops=1)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (search_text ~~ '%komorka%'::text))
                          Buffers: shared hit=456
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=64) (never executed)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.240 ms
Execution Time: 1.325 ms
```

### tekst „rybosom” (częste) – rola memora_app (RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=4382.85..4382.87 rows=10 width=32) (actual time=41.187..41.192 rows=51 loops=1)
  Buffers: shared hit=40319
  ->  Sort  (cost=4382.85..4382.87 rows=10 width=32) (actual time=41.186..41.189 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: top-N heapsort  Memory: 32kB
        Buffers: shared hit=40319
        ->  Result  (cost=377.80..4382.68 rows=10 width=32) (actual time=1.232..35.542 rows=29362 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
              Buffers: shared hit=40319
              ->  Nested Loop  (cost=377.80..4382.68 rows=10 width=32) (actual time=1.230..33.908 rows=29362 loops=1)
                    Buffers: shared hit=40319
                    ->  Bitmap Heap Scan on notes n  (cost=377.37..4336.52 rows=3 width=32) (actual time=1.223..12.764 rows=9533 loops=1)
                          Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (deleted_at IS NULL))
                          Filter: (search_text ~~ '%rybosom%'::text)
                          Rows Removed by Filter: 20467
                          Heap Blocks: exact=1755
                          Buffers: shared hit=1796
                          ->  Bitmap Index Scan on notes_folder_idx  (cost=0.00..377.37 rows=30010 width=0) (actual time=1.073..1.073 rows=30000 loops=1)
                                Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                                Buffers: shared hit=41
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=64) (actual time=0.001..0.002 rows=3 loops=9533)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=38523
Planning:
  Buffers: shared hit=3
Planning Time: 0.253 ms
Execution Time: 41.215 ms
```

### hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (SELECT count(*) FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = ANY($2::uuid[])) = 2 ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=908.28..47098.20 rows=51 width=32) (actual time=148.057..148.060 rows=5 loops=1)
  Buffers: shared hit=310843
  ->  Incremental Sort  (cost=908.28..460090.41 rows=507 width=32) (actual time=148.056..148.058 rows=5 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 25kB  Peak Memory: 25kB
        Buffers: shared hit=310843
        ->  Nested Loop  (cost=0.84..460067.60 rows=507 width=32) (actual time=43.651..148.043 rows=5 loops=1)
              Buffers: shared hit=310843
              ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..20782.67 rows=101448 width=64) (actual time=0.009..13.742 rows=101184 loops=1)
                    Index Cond: (user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid)
                    Buffers: shared hit=9915
              ->  Memoize  (cost=0.42..13.49 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=101184)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 71184  Misses: 30000  Evictions: 0  Overflows: 0  Memory Usage: 2345kB
                    Buffers: shared hit=300928
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..13.48 rows=1 width=32) (actual time=0.004..0.004 rows=0 loops=30000)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = c.note_id))
                          Filter: ((deleted_at IS NULL) AND ((SubPlan 1) = 2))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=300928
                          SubPlan 1
                            ->  Aggregate  (cost=12.87..12.88 rows=1 width=8) (actual time=0.002..0.002 rows=1 loops=30000)
                                  Buffers: shared hit=180928
                                  ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                        Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])) AND (note_id = n.id))
                                        Heap Fetches: 928
                                        Buffers: shared hit=180928
Planning:
  Buffers: shared hit=3
Planning Time: 0.224 ms
Execution Time: 148.089 ms
```

### hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t
         WHERE t.user_id = $1 AND t.tag_id = ANY($2::uuid[]) GROUP BY t.user_id, t.note_id HAVING count(*) = 2) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=824.28..824.28 rows=3 width=32) (actual time=0.901..0.902 rows=5 loops=1)
  Buffers: shared hit=457
  ->  Sort  (cost=824.28..824.28 rows=3 width=32) (actual time=0.900..0.901 rows=5 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=457
        ->  Nested Loop  (cost=801.33..824.25 rows=3 width=32) (actual time=0.829..0.898 rows=5 loops=1)
              Buffers: shared hit=457
              ->  Nested Loop  (cost=800.91..822.88 rows=1 width=48) (actual time=0.823..0.882 rows=5 loops=1)
                    Buffers: shared hit=437
                    ->  HashAggregate  (cost=800.49..806.00 rows=2 width=32) (actual time=0.815..0.863 rows=5 loops=1)
                          Group Key: t.note_id
                          Filter: (count(*) = 2)
                          Batches: 1  Memory Usage: 193kB
                          Rows Removed by Filter: 918
                          Buffers: shared hit=417
                          ->  Bitmap Heap Scan on note_tags t  (cost=29.37..798.28 rows=442 width=32) (actual time=0.093..0.586 rows=928 loops=1)
                                Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                                Heap Blocks: exact=401
                                Buffers: shared hit=417
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.26 rows=442 width=0) (actual time=0.061..0.062 rows=928 loops=1)
                                      Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = ANY ('{ac7df510-cba4-42cb-b1f9-ee695cae1202,fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9}'::uuid[])))
                                      Buffers: shared hit=16
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=5)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=20
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=64) (actual time=0.003..0.003 rows=1 loops=5)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=20
Planning:
  Buffers: shared hit=6
Planning Time: 0.302 ms
Execution Time: 0.923 ms
```

### hasAll – C: osobny EXISTS na każdy tag

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $2::uuid)
         AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $3::uuid) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1083.86..1083.87 rows=6 width=32) (actual time=0.706..0.708 rows=5 loops=1)
  Buffers: shared hit=650
  ->  Sort  (cost=1083.86..1083.87 rows=6 width=32) (actual time=0.705..0.707 rows=5 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=650
        ->  Nested Loop  (cost=553.31..1083.78 rows=6 width=32) (actual time=0.543..0.703 rows=5 loops=1)
              Buffers: shared hit=650
              ->  Nested Loop  (cost=552.89..1081.02 rows=2 width=64) (actual time=0.537..0.684 rows=5 loops=1)
                    Buffers: shared hit=630
                    ->  Hash Join  (cost=552.47..1073.40 rows=1 width=64) (actual time=0.528..0.662 rows=5 loops=1)
                          Hash Cond: (t.note_id = t_1.note_id)
                          Buffers: shared hit=610
                          ->  Bitmap Heap Scan on note_tags t  (cost=14.68..535.03 rows=221 width=32) (actual time=0.071..0.236 rows=428 loops=1)
                                Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = 'ac7df510-cba4-42cb-b1f9-ee695cae1202'::uuid))
                                Heap Blocks: exact=289
                                Buffers: shared hit=296
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.63 rows=221 width=0) (actual time=0.044..0.045 rows=428 loops=1)
                                      Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = 'ac7df510-cba4-42cb-b1f9-ee695cae1202'::uuid))
                                      Buffers: shared hit=7
                          ->  Hash  (cost=535.03..535.03 rows=221 width=32) (actual time=0.381..0.382 rows=500 loops=1)
                                Buckets: 1024  Batches: 1  Memory Usage: 40kB
                                Buffers: shared hit=314
                                ->  Bitmap Heap Scan on note_tags t_1  (cost=14.68..535.03 rows=221 width=32) (actual time=0.064..0.306 rows=500 loops=1)
                                      Recheck Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = 'fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9'::uuid))
                                      Heap Blocks: exact=305
                                      Buffers: shared hit=314
                                      ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.63 rows=221 width=0) (actual time=0.037..0.037 rows=500 loops=1)
                                            Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (tag_id = 'fb39e0ea-cbe2-480f-93b6-14ea7a0bd9b9'::uuid))
                                            Buffers: shared hit=9
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..7.62 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=5)
                          Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=20
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=64) (actual time=0.003..0.003 rows=1 loops=5)
                    Index Cond: ((user_id = 'c0697f15-fe16-4b97-9bf9-c6fb25afd8c7'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=20
Planning:
  Buffers: shared hit=5
Planning Time: 0.920 ms
Execution Time: 0.736 ms
```

