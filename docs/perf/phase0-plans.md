# Faza 0d: pełne plany zapytań (plik generowany)

## getStudyCounts (bez filtra)

Przebiegi [ms]: 20.0, 20.1, 19.2, 19.5, 20.4

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.005..0.005 rows=1 loops=1)
        Filter: (id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.066 ms
Execution Time: 0.019 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1303.44..1303.46 rows=1 width=8) (actual time=0.326..0.327 rows=1 loops=1)
  Buffers: shared hit=41
  ->  Hash Right Anti Join  (cost=1212.35..1299.95 rows=349 width=6) (actual time=0.316..0.321 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=41
        ->  Seq Scan on review_voids v  (cost=0.00..82.41 rows=1940 width=32) (actual time=0.004..0.187 rows=1940 loops=1)
              Filter: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Rows Removed by Filter: 2013
              Buffers: shared hit=33
        ->  Hash  (cost=1207.96..1207.96 rows=351 width=38) (actual time=0.031..0.031 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=8
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1207.96 rows=351 width=38) (actual time=0.013..0.024 rows=60 loops=1)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=8
Planning Time: 0.108 ms
Execution Time: 0.343 ms
```

### Zapytanie #3

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'new' limit $3) as "q"
```

```
Aggregate  (cost=14.20..14.21 rows=1 width=4) (actual time=0.063..0.064 rows=1 loops=1)
  Buffers: shared hit=39
  ->  Limit  (cost=0.42..14.03 rows=14 width=4) (actual time=0.035..0.061 rows=14 loops=1)
        Buffers: shared hit=39
        ->  Nested Loop  (cost=0.42..28300.11 rows=29128 width=4) (actual time=0.035..0.060 rows=14 loops=1)
              Buffers: shared hit=39
              ->  Seq Scan on cards c  (cost=0.00..7565.71 rows=29128 width=32) (actual time=0.006..0.014 rows=14 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.173+00'::timestamp with time zone)) AND (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (state = 'new'::text))
                    Rows Removed by Filter: 48
                    Buffers: shared hit=3
              ->  Memoize  (cost=0.42..1.00 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=14)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 5  Misses: 9  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                    Buffers: shared hit=36
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.99 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=9)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=36
Planning:
  Buffers: shared hit=3
Planning Time: 0.170 ms
Execution Time: 0.078 ms
```

### Zapytanie #4

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz limit $4) as "q"
```

```
Aggregate  (cost=149.50..149.51 rows=1 width=4) (actual time=0.484..0.485 rows=1 loops=1)
  Buffers: shared hit=484
  ->  Limit  (cost=0.42..147.67 rows=146 width=4) (actual time=0.032..0.472 rows=146 loops=1)
        Buffers: shared hit=484
        ->  Nested Loop  (cost=0.42..28755.46 rows=28511 width=4) (actual time=0.032..0.463 rows=146 loops=1)
              Buffers: shared hit=484
              ->  Seq Scan on cards c  (cost=0.00..8074.10 rows=28511 width=32) (actual time=0.007..0.193 rows=146 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.173+00'::timestamp with time zone)) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone) AND (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (state = 'review'::text))
                    Rows Removed by Filter: 1421
                    Buffers: shared hit=32
              ->  Memoize  (cost=0.42..1.01 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=146)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 33  Misses: 113  Evictions: 0  Overflows: 0  Memory Usage: 16kB
                    Buffers: shared hit=452
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=113)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=452
Planning:
  Buffers: shared hit=3
Planning Time: 0.168 ms
Execution Time: 0.502 ms
```

### Zapytanie #5

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz) as "q"
```

```
Aggregate  (cost=9790.90..9790.92 rows=1 width=4) (actual time=17.359..17.361 rows=1 loops=1)
  Buffers: shared hit=5548
  ->  Hash Join  (cost=5172.36..9785.55 rows=2143 width=0) (actual time=12.823..17.229 rows=3752 loops=1)
        Hash Cond: (c.note_id = n.id)
        Buffers: shared hit=5548
        ->  Bitmap Heap Scan on cards c  (cost=541.24..5148.80 rows=2143 width=32) (actual time=0.594..4.318 rows=3752 loops=1)
              Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (due <= '2026-12-13 21:37:00.173+00'::timestamp with time zone) AND (deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text))
              Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.173+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])))
              Rows Removed by Filter: 9572
              Heap Blocks: exact=2011
              Buffers: shared hit=2039
              ->  Bitmap Index Scan on cards_review_queue_idx  (cost=0.00..540.70 rows=30028 width=0) (actual time=0.425..0.425 rows=13324 loops=1)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (due <= '2026-12-13 21:37:00.173+00'::timestamp with time zone))
                    Buffers: shared hit=28
        ->  Hash  (cost=4259.00..4259.00 rows=29770 width=32) (actual time=12.220..12.221 rows=30000 loops=1)
              Buckets: 32768  Batches: 1  Memory Usage: 2131kB
              Buffers: shared hit=3509
              ->  Seq Scan on notes n  (cost=0.00..4259.00 rows=29770 width=32) (actual time=0.003..9.581 rows=30000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid))
                    Rows Removed by Filter: 30000
                    Buffers: shared hit=3509
Planning:
  Buffers: shared hit=3
Planning Time: 0.160 ms
Execution Time: 17.391 ms
```

## getStudyBatch 30 kart (bez filtra)

Przebiegi [ms]: 29.5, 21.9, 18.2, 17.9, 22.6

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Result  (cost=0.01..2.07 rows=1 width=85) (actual time=0.010..0.011 rows=1 loops=1)
  One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
  Buffers: shared hit=2
  ->  Nested Loop  (cost=0.01..2.07 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
        Buffers: shared hit=2
        ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.005..0.005 rows=1 loops=1)
              Filter: (id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Rows Removed by Filter: 1
              Buffers: shared hit=1
        ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.001 rows=1 loops=1)
              Filter: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=1
Planning Time: 0.071 ms
Execution Time: 0.022 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1303.47..1303.48 rows=1 width=8) (actual time=0.465..0.466 rows=1 loops=1)
  Buffers: shared hit=41
  ->  Result  (cost=1212.37..1299.98 rows=349 width=6) (actual time=0.451..0.459 rows=60 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=41
        ->  Hash Right Anti Join  (cost=1212.37..1299.98 rows=349 width=6) (actual time=0.449..0.454 rows=60 loops=1)
              Hash Cond: (v.log_id = l.id)
              Buffers: shared hit=41
              ->  Result  (cost=0.01..82.43 rows=1940 width=32) (actual time=0.005..0.312 rows=1940 loops=1)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=33
                    ->  Seq Scan on review_voids v  (cost=0.01..82.43 rows=1940 width=32) (actual time=0.004..0.198 rows=1940 loops=1)
                          Filter: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Rows Removed by Filter: 2013
                          Buffers: shared hit=33
              ->  Hash  (cost=1207.96..1207.96 rows=351 width=38) (actual time=0.040..0.040 rows=60 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 13kB
                    Buffers: shared hit=8
                    ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1207.96 rows=351 width=38) (actual time=0.010..0.028 rows=60 loops=1)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                          Heap Fetches: 60
                          Buffers: shared hit=8
Planning Time: 0.134 ms
Execution Time: 0.486 ms
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=12.56..355.66 rows=30 width=301) (actual time=5.176..5.179 rows=30 loops=1)
  Buffers: shared hit=11374
  ->  Incremental Sort  (cost=12.56..24521.00 rows=2143 width=301) (actual time=5.175..5.177 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: top-N heapsort  Average Memory: 38kB  Peak Memory: 38kB
        Pre-sorted Groups: 1  Sort Method: top-N heapsort  Average Memory: 38kB  Peak Memory: 38kB
        Buffers: shared hit=11374
        ->  Result  (cost=0.85..24426.52 rows=2143 width=301) (actual time=4.105..5.060 rows=368 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=11374
              ->  Nested Loop  (cost=0.85..24426.52 rows=2143 width=301) (actual time=4.103..5.031 rows=368 loops=1)
                    Buffers: shared hit=11374
                    ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..14848.88 rows=2143 width=64) (actual time=4.091..4.249 rows=368 loops=1)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (due <= '2026-12-13 21:37:00.464+00'::timestamp with time zone))
                          Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.464+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])))
                          Rows Removed by Filter: 9557
                          Buffers: shared hit=9902
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..4.46 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=368)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1472
Planning:
  Buffers: shared hit=3
Planning Time: 0.204 ms
Execution Time: 5.212 ms
```

### Zapytanie #4

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=0.85..48.92 rows=30 width=301) (actual time=5.530..5.620 rows=30 loops=1)
  Buffers: shared hit=3641
  ->  Result  (cost=0.85..45689.61 rows=28511 width=301) (actual time=5.529..5.617 rows=30 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=3641
        ->  Nested Loop  (cost=0.85..45689.61 rows=28511 width=301) (actual time=5.526..5.611 rows=30 loops=1)
              Buffers: shared hit=3641
              ->  Index Scan using cards_due_idx on cards c  (cost=0.42..16910.21 rows=28511 width=64) (actual time=5.514..5.530 rows=30 loops=1)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Filter: ((suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.464+00'::timestamp with time zone)) AND (state = 'review'::text))
                    Rows Removed by Filter: 27958
                    Buffers: shared hit=3521
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=30)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=120
Planning:
  Buffers: shared hit=3
Planning Time: 0.226 ms
Execution Time: 5.637 ms
```

### Zapytanie #5

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and "c"."state" = $3 order by "c"."note_id" asc, "c"."ord" asc limit $4
```

```
Limit  (cost=0.84..22.39 rows=14 width=301) (actual time=0.016..0.039 rows=14 loops=1)
  Buffers: shared hit=61
  ->  Result  (cost=0.84..44838.64 rows=29128 width=301) (actual time=0.015..0.038 rows=14 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=61
        ->  Nested Loop  (cost=0.84..44838.64 rows=29128 width=301) (actual time=0.012..0.033 rows=14 loops=1)
              Buffers: shared hit=61
              ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15784.66 rows=29128 width=64) (actual time=0.007..0.010 rows=14 loops=1)
                    Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.464+00'::timestamp with time zone))
                    Buffers: shared hit=5
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.99 rows=1 width=285) (actual time=0.001..0.001 rows=1 loops=14)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=56
Planning:
  Buffers: shared hit=3
Planning Time: 0.217 ms
Execution Time: 0.054 ms
```

## getStudyBatch 30 kart, filtr: folder z podfolderami

Przebiegi [ms]: 15.8, 16.4, 16.9, 17.1, 16.1

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Result  (cost=0.01..2.07 rows=1 width=85) (actual time=0.009..0.010 rows=1 loops=1)
  One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
  Buffers: shared hit=2
  ->  Nested Loop  (cost=0.01..2.07 rows=1 width=85) (actual time=0.006..0.007 rows=1 loops=1)
        Buffers: shared hit=2
        ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.005 rows=1 loops=1)
              Filter: (id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Rows Removed by Filter: 1
              Buffers: shared hit=1
        ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.001 rows=1 loops=1)
              Filter: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=1
Planning Time: 0.084 ms
Execution Time: 0.021 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1303.47..1303.48 rows=1 width=8) (actual time=0.470..0.471 rows=1 loops=1)
  Buffers: shared hit=41
  ->  Result  (cost=1212.37..1299.98 rows=349 width=6) (actual time=0.456..0.464 rows=60 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=41
        ->  Hash Right Anti Join  (cost=1212.37..1299.98 rows=349 width=6) (actual time=0.454..0.459 rows=60 loops=1)
              Hash Cond: (v.log_id = l.id)
              Buffers: shared hit=41
              ->  Result  (cost=0.01..82.43 rows=1940 width=32) (actual time=0.005..0.324 rows=1940 loops=1)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=33
                    ->  Seq Scan on review_voids v  (cost=0.01..82.43 rows=1940 width=32) (actual time=0.004..0.210 rows=1940 loops=1)
                          Filter: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Rows Removed by Filter: 2013
                          Buffers: shared hit=33
              ->  Hash  (cost=1207.96..1207.96 rows=351 width=38) (actual time=0.029..0.029 rows=60 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 13kB
                    Buffers: shared hit=8
                    ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1207.96 rows=351 width=38) (actual time=0.010..0.021 rows=60 loops=1)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                          Heap Fetches: 60
                          Buffers: shared hit=8
Planning Time: 0.132 ms
Execution Time: 0.491 ms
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
Limit  (cost=3258.25..3258.33 rows=30 width=301) (actual time=9.566..9.571 rows=30 loops=1)
  Buffers: shared hit=13719
  ->  Sort  (cost=3258.25..3258.38 rows=50 width=301) (actual time=9.565..9.568 rows=30 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 46kB
        Buffers: shared hit=13719
        ->  Result  (cost=24.07..3256.84 rows=50 width=301) (actual time=0.039..9.449 rows=339 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=13719
              ->  Nested Loop  (cost=24.07..3256.84 rows=50 width=301) (actual time=0.037..9.417 rows=339 loops=1)
                    Buffers: shared hit=13719
                    ->  Nested Loop  (cost=23.64..2292.33 rows=690 width=301) (actual time=0.025..1.861 rows=2718 loops=1)
                          Buffers: shared hit=2723
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.020..0.028 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=5
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.010..0.014 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=5
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.008 rows=31 loops=1)
                                            Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                            Buffers: shared hit=3
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.37 rows=43 width=301) (actual time=0.002..0.047 rows=88 loops=31)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (folder_id = fc1.descendant_id))
                                Buffers: shared hit=2718
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.39 rows=1 width=64) (actual time=0.003..0.003 rows=0 loops=2718)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                          Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.695+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])) AND (due <= '2026-12-13 21:37:00.695+00'::timestamp with time zone))
                          Rows Removed by Filter: 3
                          Buffers: shared hit=10996
Planning:
  Buffers: shared hit=3
Planning Time: 0.369 ms
Execution Time: 9.599 ms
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
Limit  (cost=69.49..1993.49 rows=30 width=301) (actual time=1.530..1.533 rows=30 loops=1)
  Buffers: shared hit=1482
  ->  Incremental Sort  (cost=69.49..42461.60 rows=661 width=301) (actual time=1.529..1.531 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 39kB  Peak Memory: 39kB
        Buffers: shared hit=1482
        ->  Result  (cost=5.30..42431.86 rows=661 width=301) (actual time=0.088..1.517 rows=31 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=1482
              ->  Nested Loop Semi Join  (cost=5.30..42431.86 rows=661 width=301) (actual time=0.085..1.511 rows=31 loops=1)
                    Join Filter: (n.folder_id = fc1.descendant_id)
                    Rows Removed by Join Filter: 8721
                    Buffers: shared hit=1482
                    ->  Nested Loop  (cost=0.84..35565.90 rows=28511 width=333) (actual time=0.037..0.919 rows=299 loops=1)
                          Buffers: shared hit=1477
                          ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..14884.54 rows=28511 width=64) (actual time=0.008..0.163 rows=299 loops=1)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                                Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.695+00'::timestamp with time zone)) AND (state = 'review'::text))
                                Buffers: shared hit=301
                          ->  Memoize  (cost=0.42..1.01 rows=1 width=301) (actual time=0.002..0.002 rows=1 loops=299)
                                Cache Key: c.note_id
                                Cache Mode: logical
                                Hits: 5  Misses: 294  Evictions: 0  Overflows: 0  Memory Usage: 103kB
                                Buffers: shared hit=1176
                                ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=301) (actual time=0.002..0.002 rows=1 loops=294)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                                      Filter: (deleted_at IS NULL)
                                      Buffers: shared hit=1176
                    ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=29 loops=299)
                          Buffers: shared hit=5
                          ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.011..0.016 rows=31 loops=1)
                                Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                Heap Blocks: exact=2
                                Buffers: shared hit=5
                                ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.007 rows=31 loops=1)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                      Buffers: shared hit=3
Planning:
  Buffers: shared hit=3
Planning Time: 0.392 ms
Execution Time: 1.560 ms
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
Limit  (cost=75.02..837.26 rows=14 width=301) (actual time=0.087..0.580 rows=14 loops=1)
  Buffers: shared hit=42
  ->  Result  (cost=75.02..36880.24 rows=676 width=301) (actual time=0.087..0.578 rows=14 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=42
        ->  Nested Loop Semi Join  (cost=75.02..36880.24 rows=676 width=301) (actual time=0.084..0.574 rows=14 loops=1)
              Join Filter: (n.folder_id = fc1.descendant_id)
              Rows Removed by Join Filter: 5889
              Buffers: shared hit=42
              ->  Merge Join  (cost=70.57..29866.20 rows=29128 width=333) (actual time=0.015..0.151 rows=197 loops=1)
                    Merge Cond: (c.note_id = n.id)
                    Buffers: shared hit=37
                    ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15784.66 rows=29128 width=64) (actual time=0.007..0.069 rows=197 loops=1)
                          Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 21:17:00.695+00'::timestamp with time zone))
                          Rows Removed by Filter: 4
                          Buffers: shared hit=20
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..13859.51 rows=29770 width=301) (actual time=0.004..0.047 rows=198 loops=1)
                          Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=17
              ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=197)
                    Buffers: shared hit=5
                    ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.008..0.011 rows=31 loops=1)
                          Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                          Heap Blocks: exact=2
                          Buffers: shared hit=5
                          ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.005 rows=31 loops=1)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                Buffers: shared hit=3
Planning:
  Buffers: shared hit=3
Planning Time: 0.345 ms
Execution Time: 0.599 ms
```

## listCards: folder + tagi (hasAny) + tekst, strona 1 (50)

Przebiegi [ms]: 11.0, 10.8, 11.4, 11.1, 12.0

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
Limit  (cost=2303.70..2303.71 rows=1 width=368) (actual time=9.235..9.242 rows=51 loops=1)
  Buffers: shared hit=15088
  ->  Sort  (cost=2303.70..2303.71 rows=1 width=368) (actual time=9.234..9.238 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 68kB
        Buffers: shared hit=15088
        ->  Result  (cost=24.49..2303.69 rows=1 width=368) (actual time=0.158..9.188 rows=104 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=15088
              ->  Nested Loop Semi Join  (cost=24.49..2303.69 rows=1 width=336) (actual time=0.152..9.118 rows=104 loops=1)
                    Join Filter: (n.id = t2.note_id)
                    Buffers: shared hit=15088
                    ->  Nested Loop  (cost=24.06..2302.72 rows=1 width=368) (actual time=0.037..4.995 rows=2907 loops=1)
                          Buffers: shared hit=6263
                          ->  Nested Loop  (cost=23.64..2287.33 rows=1 width=272) (actual time=0.032..2.133 rows=874 loops=1)
                                Buffers: shared hit=2723
                                ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.024..0.032 rows=31 loops=1)
                                      Group Key: fc1.user_id, fc1.descendant_id
                                      Batches: 1  Memory Usage: 24kB
                                      Buffers: shared hit=5
                                      ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.013..0.017 rows=31 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                            Heap Blocks: exact=2
                                            Buffers: shared hit=5
                                            ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.009..0.009 rows=31 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                                  Buffers: shared hit=3
                                ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.48 rows=1 width=256) (actual time=0.003..0.066 rows=28 loops=31)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (folder_id = fc1.descendant_id))
                                      Filter: (search_text ~~ '%mitochondrium%'::text)
                                      Rows Removed by Filter: 59
                                      Buffers: shared hit=2718
                          ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=128) (actual time=0.002..0.003 rows=3 loops=874)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=3540
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..0.94 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=2907)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = c.note_id) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                          Heap Fetches: 104
                          Buffers: shared hit=8825
Planning:
  Buffers: shared hit=3
Planning Time: 0.615 ms
Execution Time: 9.286 ms
```

## listCards: folder + tagi + tekst, strona 2 (kursor)

Przebiegi [ms]: 8.9, 8.8, 8.3, 10.3, 8.6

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
Limit  (cost=2303.78..2303.78 rows=1 width=368) (actual time=6.743..6.752 rows=51 loops=1)
  Buffers: shared hit=11051
  ->  Sort  (cost=2303.78..2303.78 rows=1 width=368) (actual time=6.742..6.748 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: quicksort  Memory: 52kB
        Buffers: shared hit=11051
        ->  Result  (cost=24.49..2303.77 rows=1 width=368) (actual time=0.124..6.718 rows=54 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=11051
              ->  Nested Loop Semi Join  (cost=24.49..2303.76 rows=1 width=336) (actual time=0.118..6.677 rows=54 loops=1)
                    Join Filter: (n.id = t2.note_id)
                    Buffers: shared hit=11051
                    ->  Nested Loop  (cost=24.06..2302.73 rows=1 width=368) (actual time=0.040..4.425 rows=1578 loops=1)
                          Buffers: shared hit=6263
                          ->  Nested Loop  (cost=23.64..2287.33 rows=1 width=272) (actual time=0.029..1.892 rows=874 loops=1)
                                Buffers: shared hit=2723
                                ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.022..0.030 rows=31 loops=1)
                                      Group Key: fc1.user_id, fc1.descendant_id
                                      Batches: 1  Memory Usage: 24kB
                                      Buffers: shared hit=5
                                      ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.012..0.015 rows=31 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                            Heap Blocks: exact=2
                                            Buffers: shared hit=5
                                            ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.008..0.008 rows=31 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                                  Buffers: shared hit=3
                                ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.48 rows=1 width=256) (actual time=0.003..0.058 rows=28 loops=31)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (folder_id = fc1.descendant_id))
                                      Filter: (search_text ~~ '%mitochondrium%'::text)
                                      Rows Removed by Filter: 59
                                      Buffers: shared hit=2718
                          ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.38 rows=2 width=128) (actual time=0.002..0.003 rows=2 loops=874)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                                Filter: ((deleted_at IS NULL) AND ((due > '2026-12-21 01:53:40.048949+00'::timestamp with time zone) OR ((due = '2026-12-21 01:53:40.048949+00'::timestamp with time zone) AND (id > '019ec017-c1b1-7b87-9360-1297330b8315'::uuid))))
                                Rows Removed by Filter: 2
                                Buffers: shared hit=3540
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.01 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=1578)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = c.note_id) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                          Heap Fetches: 54
                          Buffers: shared hit=4788
Planning:
  Buffers: shared hit=3
Planning Time: 0.664 ms
Execution Time: 6.807 ms
```

## listCards: tagi hasAll (2 tagi)

Przebiegi [ms]: 2.8, 2.3, 1.9, 1.8, 1.9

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
Limit  (cost=824.14..824.14 rows=3 width=368) (actual time=0.500..0.501 rows=4 loops=1)
  Buffers: shared hit=439
  ->  Sort  (cost=824.14..824.14 rows=3 width=368) (actual time=0.500..0.500 rows=4 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 27kB
        Buffers: shared hit=439
        ->  Result  (cost=801.14..824.11 rows=3 width=368) (actual time=0.449..0.496 rows=4 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=439
              ->  Nested Loop  (cost=801.14..824.10 rows=3 width=336) (actual time=0.445..0.490 rows=4 loops=1)
                    Buffers: shared hit=439
                    ->  Nested Loop  (cost=800.71..822.69 rows=1 width=272) (actual time=0.442..0.482 rows=3 loops=1)
                          Buffers: shared hit=427
                          ->  HashAggregate  (cost=800.29..805.82 rows=2 width=32) (actual time=0.437..0.474 rows=3 loops=1)
                                Group Key: t1.note_id
                                Filter: (count(*) = '2'::bigint)
                                Batches: 1  Memory Usage: 169kB
                                Rows Removed by Filter: 907
                                Buffers: shared hit=415
                                ->  Result  (cost=29.40..798.08 rows=443 width=32) (actual time=0.075..0.296 rows=913 loops=1)
                                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                      Buffers: shared hit=415
                                      ->  Bitmap Heap Scan on note_tags t1  (cost=29.40..798.08 rows=443 width=32) (actual time=0.074..0.245 rows=913 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                                            Heap Blocks: exact=400
                                            Buffers: shared hit=415
                                            ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.28 rows=443 width=0) (actual time=0.046..0.046 rows=913 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                                                  Buffers: shared hit=15
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=3)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = t1.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=12
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=3 width=128) (actual time=0.002..0.002 rows=1 loops=3)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=12
Planning:
  Buffers: shared hit=6
Planning Time: 0.331 ms
Execution Time: 0.529 ms
```

## listCards: relacja source (typ diagram)

Przebiegi [ms]: 2.9, 2.9, 2.9, 2.9, 2.9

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
Limit  (cost=7.99..359.02 rows=51 width=368) (actual time=1.380..1.620 rows=51 loops=1)
  Buffers: shared hit=2436
  ->  Incremental Sort  (cost=7.99..97623.46 rows=14182 width=368) (actual time=1.379..1.617 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 47kB  Peak Memory: 47kB
        Buffers: shared hit=2436
        ->  Result  (cost=1.14..96985.27 rows=14182 width=368) (actual time=0.203..1.586 rows=55 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=2436
              ->  Nested Loop  (cost=1.14..96914.36 rows=14182 width=336) (actual time=0.197..1.550 rows=55 loops=1)
                    Buffers: shared hit=2436
                    ->  Nested Loop  (cost=0.84..54673.48 rows=101542 width=352) (actual time=0.038..0.973 rows=1131 loops=1)
                          Buffers: shared hit=1332
                          ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..20961.30 rows=101542 width=128) (actual time=0.007..0.131 rows=1131 loops=1)
                                Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                Buffers: shared hit=92
                          ->  Memoize  (cost=0.42..0.60 rows=1 width=256) (actual time=0.000..0.000 rows=1 loops=1131)
                                Cache Key: c.note_id
                                Cache Mode: logical
                                Hits: 821  Misses: 310  Evictions: 0  Overflows: 0  Memory Usage: 109kB
                                Buffers: shared hit=1240
                                ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=310)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                                      Filter: (deleted_at IS NULL)
                                      Buffers: shared hit=1240
                    ->  Index Scan using resources_pkey on resources r1  (cost=0.28..0.41 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=1131)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = n.source_resource_id))
                          Filter: ((deleted_at IS NULL) AND (type = ANY ('{diagram}'::text[])))
                          Rows Removed by Filter: 0
                          Buffers: shared hit=1104
Planning:
  Buffers: shared hit=8
Planning Time: 0.388 ms
Execution Time: 1.645 ms
```

## listCards: sam tekst, słowo rzadkie

Przebiegi [ms]: 10.6, 10.4, 10.3, 10.4, 9.8

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "n"."search_text" LIKE '%' || f_norm($2::text) || '%' order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=4373.50..4373.52 rows=10 width=368) (actual time=8.551..8.552 rows=0 loops=1)
  Buffers: shared hit=1796
  ->  Sort  (cost=4373.50..4373.52 rows=10 width=368) (actual time=8.550..8.551 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=1796
        ->  Result  (cost=372.00..4373.33 rows=10 width=368) (actual time=8.547..8.549 rows=0 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=1796
              ->  Nested Loop  (cost=372.00..4373.28 rows=10 width=336) (actual time=8.545..8.546 rows=0 loops=1)
                    Buffers: shared hit=1796
                    ->  Bitmap Heap Scan on notes n  (cost=371.57..4327.12 rows=3 width=256) (actual time=8.544..8.545 rows=0 loops=1)
                          Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (deleted_at IS NULL))
                          Filter: (search_text ~~ '%xylofon%'::text)
                          Rows Removed by Filter: 30000
                          Heap Blocks: exact=1755
                          Buffers: shared hit=1796
                          ->  Bitmap Index Scan on notes_folder_idx  (cost=0.00..371.56 rows=29770 width=0) (actual time=0.993..0.993 rows=30000 loops=1)
                                Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                Buffers: shared hit=41
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=128) (never executed)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.241 ms
Execution Time: 8.573 ms
```

## listCards: bez filtra, sort due asc

Przebiegi [ms]: 1.1, 1.1, 1.1, 1.2, 1.2

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE order by "c"."due" asc, "c"."id" asc limit $2
```

```
Limit  (cost=0.85..41.98 rows=51 width=368) (actual time=0.014..0.117 rows=51 loops=1)
  Buffers: shared hit=211
  ->  Result  (cost=0.85..81886.84 rows=101542 width=368) (actual time=0.014..0.113 rows=51 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=211
        ->  Nested Loop  (cost=0.85..81379.13 rows=101542 width=336) (actual time=0.009..0.082 rows=51 loops=1)
              Buffers: shared hit=211
              ->  Index Scan using cards_due_idx on cards c  (cost=0.42..20101.30 rows=101542 width=128) (actual time=0.005..0.011 rows=51 loops=1)
                    Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=7
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=51)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=204
Planning:
  Buffers: shared hit=3
Planning Time: 0.153 ms
Execution Time: 0.134 ms
```

## listCards: lapses >= 5, sort lapses desc + due

Przebiegi [ms]: 44.7, 43.0, 44.6, 45.4, 45.3

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", ("c"."lapses")::text as "__k0", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k1" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."lapses" >= $2::int4 order by "c"."lapses" desc, "c"."due" asc, "c"."id" asc limit $3
```

```
Limit  (cost=7031.32..7091.00 rows=51 width=400) (actual time=39.896..44.459 rows=51 loops=1)
  Buffers: shared hit=4319
  ->  Result  (cost=7031.32..38477.06 rows=26868 width=400) (actual time=39.895..44.453 rows=51 loops=1)
        One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
        Buffers: shared hit=4319
        ->  Nested Loop  (cost=7031.32..38208.38 rows=26868 width=336) (actual time=39.879..44.404 rows=51 loops=1)
              Buffers: shared hit=4319
              ->  Gather Merge  (cost=7030.89..10160.11 rows=26868 width=128) (actual time=39.853..44.216 rows=51 loops=1)
                    Workers Planned: 2
                    Workers Launched: 2
                    Buffers: shared hit=4115
                    ->  Sort  (cost=6030.86..6058.85 rows=11195 width=128) (actual time=18.776..18.789 rows=302 loops=3)
                          Sort Key: c.lapses DESC, c.due, c.id
                          Sort Method: quicksort  Memory: 3786kB
                          Buffers: shared hit=4115
                          Worker 0:  Sort Method: quicksort  Memory: 422kB
                          Worker 1:  Sort Method: quicksort  Memory: 416kB
                          ->  Parallel Seq Scan on cards c  (cost=0.00..5277.97 rows=11195 width=128) (actual time=0.009..9.606 rows=9117 loops=3)
                                Filter: ((deleted_at IS NULL) AND (lapses >= 5) AND (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid))
                                Rows Removed by Filter: 58668
                                Buffers: shared hit=4007
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.03 rows=1 width=256) (actual time=0.003..0.003 rows=1 loops=51)
                    Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=204
Planning:
  Buffers: shared hit=3
Planning Time: 0.237 ms
Execution Time: 44.500 ms
```

## countByFilter: folder + tagi + tekst (cap 1000)

Przebiegi [ms]: 11.4, 11.3, 11.2, 11.0, 10.7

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
Aggregate  (cost=2303.70..2303.71 rows=1 width=4) (actual time=9.845..9.847 rows=1 loops=1)
  Buffers: shared hit=15088
  ->  Limit  (cost=24.49..2303.69 rows=1 width=4) (actual time=0.153..9.834 rows=104 loops=1)
        Buffers: shared hit=15088
        ->  Result  (cost=24.49..2303.69 rows=1 width=4) (actual time=0.150..9.823 rows=104 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=15088
              ->  Nested Loop Semi Join  (cost=24.49..2303.69 rows=1 width=0) (actual time=0.147..9.809 rows=104 loops=1)
                    Join Filter: (n.id = t2.note_id)
                    Buffers: shared hit=15088
                    ->  Nested Loop  (cost=24.06..2302.72 rows=1 width=48) (actual time=0.035..5.081 rows=2907 loops=1)
                          Buffers: shared hit=6263
                          ->  Nested Loop  (cost=23.64..2287.33 rows=1 width=48) (actual time=0.031..2.116 rows=874 loops=1)
                                Buffers: shared hit=2723
                                ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.025..0.036 rows=31 loops=1)
                                      Group Key: fc1.user_id, fc1.descendant_id
                                      Batches: 1  Memory Usage: 24kB
                                      Buffers: shared hit=5
                                      ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.013..0.017 rows=31 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                            Heap Blocks: exact=2
                                            Buffers: shared hit=5
                                            ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.009..0.009 rows=31 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (ancestor_id = ANY ('{b3c5e09a-8db3-45a1-ac39-084e3861befe}'::uuid[])))
                                                  Buffers: shared hit=3
                                ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.48 rows=1 width=48) (actual time=0.004..0.065 rows=28 loops=31)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (folder_id = fc1.descendant_id))
                                      Filter: (search_text ~~ '%mitochondrium%'::text)
                                      Rows Removed by Filter: 59
                                      Buffers: shared hit=2718
                          ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.003 rows=3 loops=874)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=3540
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..0.94 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=2907)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = c.note_id) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                          Heap Fetches: 104
                          Buffers: shared hit=8825
Planning:
  Buffers: shared hit=3
Planning Time: 0.685 ms
Execution Time: 9.889 ms
```

## countByFilter: wszystkie karty (cap 1000 → 1000+)

Przebiegi [ms]: 0.9, 1.0, 1.1, 0.9, 0.8

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE limit $2) as "matched"
```

```
Aggregate  (cost=433.50..433.51 rows=1 width=4) (actual time=0.502..0.502 rows=1 loops=1)
  Buffers: shared hit=63
  ->  Limit  (cost=70.59..420.98 rows=1001 width=4) (actual time=0.012..0.450 rows=1001 loops=1)
        Buffers: shared hit=63
        ->  Result  (cost=70.59..35615.19 rows=101542 width=4) (actual time=0.012..0.402 rows=1001 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=63
              ->  Merge Join  (cost=70.59..35615.19 rows=101542 width=0) (actual time=0.010..0.345 rows=1001 loops=1)
                    Merge Cond: (n.id = c.note_id)
                    Buffers: shared hit=63
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..13859.51 rows=29770 width=32) (actual time=0.006..0.055 rows=269 loops=1)
                          Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=23
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..20993.30 rows=101542 width=32) (actual time=0.003..0.185 rows=1001 loops=1)
                          Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=40
Planning:
  Buffers: shared hit=3
Planning Time: 0.148 ms
Execution Time: 0.517 ms
```

## countByFilter: tagi hasAll

Przebiegi [ms]: 1.5, 1.5, 1.4, 1.4, 1.4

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
Aggregate  (cost=824.14..824.15 rows=1 width=4) (actual time=0.605..0.607 rows=1 loops=1)
  Buffers: shared hit=467
  ->  Limit  (cost=801.14..824.10 rows=3 width=4) (actual time=0.547..0.604 rows=21 loops=1)
        Buffers: shared hit=467
        ->  Result  (cost=801.14..824.10 rows=3 width=4) (actual time=0.546..0.602 rows=21 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=467
              ->  Nested Loop  (cost=801.14..824.10 rows=3 width=0) (actual time=0.544..0.598 rows=21 loops=1)
                    Buffers: shared hit=467
                    ->  Nested Loop  (cost=800.71..822.69 rows=1 width=48) (actual time=0.541..0.579 rows=7 loops=1)
                          Buffers: shared hit=439
                          ->  HashAggregate  (cost=800.29..805.82 rows=2 width=32) (actual time=0.535..0.562 rows=7 loops=1)
                                Group Key: t1.note_id
                                Filter: (count(*) = '2'::bigint)
                                Batches: 1  Memory Usage: 169kB
                                Rows Removed by Filter: 874
                                Buffers: shared hit=411
                                ->  Result  (cost=29.40..798.08 rows=443 width=32) (actual time=0.090..0.351 rows=888 loops=1)
                                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                      Buffers: shared hit=411
                                      ->  Bitmap Heap Scan on note_tags t1  (cost=29.40..798.08 rows=443 width=32) (actual time=0.089..0.290 rows=888 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,d9a0c795-f421-40c3-bc13-c1c87e2408e1}'::uuid[])))
                                            Heap Blocks: exact=395
                                            Buffers: shared hit=411
                                            ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.28 rows=443 width=0) (actual time=0.054..0.054 rows=888 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,d9a0c795-f421-40c3-bc13-c1c87e2408e1}'::uuid[])))
                                                  Buffers: shared hit=16
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=7)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = t1.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=28
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=3 width=32) (actual time=0.002..0.002 rows=3 loops=7)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=28
Planning:
  Buffers: shared hit=6
Planning Time: 0.322 ms
Execution Time: 0.634 ms
```

## listResources: tekst (tytuł/treść/wyciągi)

Przebiegi [ms]: 5.9, 5.9, 5.9, 5.7, 5.5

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
Limit  (cost=18.69..2230.20 rows=51 width=345) (actual time=3.679..3.992 rows=51 loops=1)
  Buffers: shared hit=485
  ->  Result  (cost=18.69..65063.13 rows=1500 width=345) (actual time=3.678..3.987 rows=51 loops=1)
        Buffers: shared hit=485
        ->  Incremental Sort  (cost=18.69..27660.63 rows=1500 width=265) (actual time=3.661..3.719 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=222
              ->  Result  (cost=0.28..27593.13 rows=1500 width=265) (actual time=0.013..3.692 rows=52 loops=1)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=222
                    ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..27581.88 rows=1500 width=206) (actual time=0.009..3.650 rows=52 loops=1)
                          Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Filter: ((search_text ~~ '%fotosynteza%'::text) OR (ANY ((user_id = (hashed SubPlan 5).col1) AND (id = (hashed SubPlan 5).col2))))
                          Rows Removed by Filter: 19
                          Buffers: shared hit=222
                          SubPlan 5
                            ->  Seq Scan on resource_extracts e1  (cost=0.00..235.65 rows=1 width=32) (actual time=0.008..3.456 rows=613 loops=1)
                                  Filter: ((user_id = (NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid) AND (search_text ~~ '%fotosynteza%'::text))
                                  Rows Removed by Filter: 613
                                  Buffers: shared hit=205
        SubPlan 1
          ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                Buffers: shared hit=54
                ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                      Buffers: shared hit=54
        SubPlan 2
          ->  Result  (cost=0.28..8.30 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=51)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                Buffers: shared hit=54
                ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=8) (actual time=0.000..0.000 rows=0 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                      Buffers: shared hit=54
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=51)
                Buffers: shared hit=155
                ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=1 loops=51)
                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                      Buffers: shared hit=155
                      ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                            Heap Fetches: 53
                            Buffers: shared hit=155
Planning:
  Buffers: shared hit=4
Planning Time: 0.484 ms
Execution Time: 4.032 ms
```

## listResources: hasDueCards

Przebiegi [ms]: 2.4, 2.2, 2.2, 2.3, 2.4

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
Limit  (cost=8.50..1664.09 rows=51 width=345) (actual time=0.439..0.939 rows=51 loops=1)
  Buffers: shared hit=1177
  ->  Result  (cost=8.50..85320.33 rows=2628 width=345) (actual time=0.438..0.934 rows=51 loops=1)
        Buffers: shared hit=1177
        ->  Incremental Sort  (cost=8.50..19791.15 rows=2628 width=265) (actual time=0.424..0.650 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=952
              ->  Result  (cost=1.00..19672.89 rows=2628 width=265) (actual time=0.019..0.618 rows=52 loops=1)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=952
                    ->  Nested Loop Semi Join  (cost=1.00..19653.18 rows=2628 width=206) (actual time=0.014..0.575 rows=52 loops=1)
                          Buffers: shared hit=952
                          ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..2674.38 rows=3000 width=206) (actual time=0.005..0.021 rows=87 loops=1)
                                Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                Buffers: shared hit=18
                          ->  Nested Loop  (cost=0.71..7.30 rows=2 width=32) (actual time=0.006..0.006 rows=1 loops=87)
                                Buffers: shared hit=934
                                ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..4.52 rows=2 width=48) (actual time=0.001..0.002 rows=2 loops=87)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (source_resource_id = r.id))
                                      Filter: (deleted_at IS NULL)
                                      Buffers: shared hit=326
                                ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.38 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=152)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n2.id))
                                      Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                                      Rows Removed by Filter: 2
                                      Buffers: shared hit=608
        SubPlan 1
          ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                Buffers: shared hit=33
                ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                      Buffers: shared hit=33
        SubPlan 2
          ->  Result  (cost=0.28..8.30 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=51)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                Buffers: shared hit=33
                ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=8) (actual time=0.000..0.000 rows=0 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                      Buffers: shared hit=33
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=51)
                Buffers: shared hit=159
                ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=1 loops=51)
                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                      Buffers: shared hit=159
                      ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                            Heap Fetches: 57
                            Buffers: shared hit=159
Planning:
  Buffers: shared hit=5
Planning Time: 0.434 ms
Execution Time: 0.982 ms
```

## listResources: diagramy bez fiszek (cards noneMatch)

Przebiegi [ms]: 3.6, 3.2, 3.5, 3.7, 3.2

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
Limit  (cost=2764.82..4036.63 rows=51 width=345) (actual time=1.797..1.846 rows=12 loops=1)
  Buffers: shared hit=3175
  ->  Result  (cost=2764.82..4061.57 rows=52 width=345) (actual time=1.797..1.844 rows=12 loops=1)
        Buffers: shared hit=3175
        ->  Sort  (cost=2764.82..2764.95 rows=52 width=265) (actual time=1.784..1.785 rows=12 loops=1)
              Sort Key: r.created_at DESC, r.id
              Sort Method: quicksort  Memory: 28kB
              Buffers: shared hit=3140
              ->  Result  (cost=9.31..2763.34 rows=52 width=265) (actual time=0.402..1.778 rows=12 loops=1)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=3140
                    ->  Nested Loop Anti Join  (cost=9.31..2762.95 rows=52 width=206) (actual time=0.397..1.764 rows=12 loops=1)
                          Buffers: shared hit=3140
                          ->  Bitmap Heap Scan on resources r  (cost=8.58..652.80 rows=419 width=206) (actual time=0.045..0.183 rows=419 loops=1)
                                Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (type = ANY ('{diagram}'::text[])) AND (deleted_at IS NULL))
                                Heap Blocks: exact=265
                                Buffers: shared hit=267
                                ->  Bitmap Index Scan on resources_type_idx  (cost=0.00..8.47 rows=419 width=0) (actual time=0.022..0.022 rows=419 loops=1)
                                      Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (type = ANY ('{diagram}'::text[])))
                                      Buffers: shared hit=2
                          ->  Result  (cost=0.72..10.47 rows=5 width=32) (actual time=0.004..0.004 rows=1 loops=419)
                                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                Buffers: shared hit=2873
                                ->  Nested Loop  (cost=0.72..10.47 rows=5 width=32) (actual time=0.003..0.003 rows=1 loops=419)
                                      Buffers: shared hit=2873
                                      ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..7.65 rows=2 width=48) (actual time=0.001..0.001 rows=1 loops=419)
                                            Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (source_resource_id = r.id))
                                            Filter: (deleted_at IS NULL)
                                            Buffers: shared hit=1245
                                      ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.38 rows=2 width=32) (actual time=0.002..0.002 rows=1 loops=407)
                                            Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n2.id))
                                            Filter: ((deleted_at IS NULL) AND (state = ANY ('{new,learning,review,relearning}'::text[])))
                                            Buffers: shared hit=1628
        SubPlan 1
          ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=12)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=12)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
        SubPlan 2
          ->  Result  (cost=0.28..8.30 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=12)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=8) (actual time=0.000..0.000 rows=0 loops=12)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=12)
                Buffers: shared hit=35
                ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=1 loops=12)
                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                      Buffers: shared hit=35
                      ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.002 rows=1 loops=12)
                            Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                            Heap Fetches: 11
                            Buffers: shared hit=35
Planning:
  Buffers: shared hit=5
Planning Time: 0.383 ms
Execution Time: 1.886 ms
```

## listResources: sort cardCount desc

Przebiegi [ms]: 93.4, 97.4, 84.7, 77.5, 77.2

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
Limit  (cost=128622.06..134236.74 rows=51 width=353) (actual time=78.373..80.504 rows=51 loops=1)
  Buffers: shared hit=54817
  ->  Result  (cost=128622.06..458897.47 rows=3000 width=353) (actual time=50.092..52.218 rows=51 loops=1)
        Buffers: shared hit=54817
        ->  Sort  (cost=128622.06..128629.56 rows=3000 width=241) (actual time=49.926..49.936 rows=51 loops=1)
              Sort Key: ((SubPlan 5)) DESC, r.id
              Sort Method: top-N heapsort  Memory: 44kB
              Buffers: shared hit=52922
              ->  Result  (cost=0.01..128521.97 rows=3000 width=241) (actual time=0.082..48.786 rows=3000 loops=1)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                    Buffers: shared hit=52922
                    ->  Seq Scan on resources r  (cost=0.01..783.01 rows=3000 width=206) (actual time=0.015..1.655 rows=3000 loops=1)
                          Filter: ((deleted_at IS NULL) AND (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid))
                          Rows Removed by Filter: 3000
                          Buffers: shared hit=708
                    SubPlan 5
                      ->  Aggregate  (cost=42.57..42.58 rows=1 width=8) (actual time=0.015..0.015 rows=1 loops=3000)
                            Buffers: shared hit=52214
                            ->  Result  (cost=0.72..42.55 rows=7 width=0) (actual time=0.005..0.014 rows=10 loops=3000)
                                  One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                                  Buffers: shared hit=52214
                                  ->  Nested Loop  (cost=0.72..42.55 rows=7 width=0) (actual time=0.004..0.013 rows=10 loops=3000)
                                        Buffers: shared hit=52214
                                        ->  Index Scan using notes_source_resource_idx on notes n2_1  (cost=0.29..11.77 rows=2 width=32) (actual time=0.002..0.003 rows=3 loops=3000)
                                              Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                                              Filter: (deleted_at IS NULL)
                                              Buffers: shared hit=15153
                                        ->  Index Scan using cards_note_ord_uq on cards c1_1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.003 rows=3 loops=9158)
                                              Index Cond: ((user_id = r.user_id) AND (note_id = n2_1.id))
                                              Filter: (deleted_at IS NULL)
                                              Buffers: shared hit=37061
        SubPlan 1
          ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                Buffers: shared hit=27
                ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                      Buffers: shared hit=27
        SubPlan 2
          ->  Result  (cost=0.28..8.30 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=51)
                One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                Buffers: shared hit=27
                ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.30 rows=1 width=8) (actual time=0.000..0.000 rows=0 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                      Buffers: shared hit=27
        SubPlan 3
          ->  Aggregate  (cost=8.31..8.32 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=51)
                Buffers: shared hit=151
                ->  Result  (cost=0.28..8.30 rows=1 width=16) (actual time=0.003..0.003 rows=1 loops=51)
                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                      Buffers: shared hit=151
                      ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=1 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                            Heap Fetches: 49
                            Buffers: shared hit=151
        SubPlan 4
          ->  Aggregate  (cost=42.57..42.58 rows=1 width=8) (actual time=0.037..0.037 rows=1 loops=51)
                Buffers: shared hit=1690
                ->  Result  (cost=0.72..42.55 rows=7 width=0) (actual time=0.007..0.035 rows=41 loops=51)
                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = r.user_id)
                      Buffers: shared hit=1690
                      ->  Nested Loop  (cost=0.72..42.55 rows=7 width=0) (actual time=0.006..0.032 rows=41 loops=51)
                            Buffers: shared hit=1690
                            ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..11.77 rows=2 width=32) (actual time=0.003..0.007 rows=6 loops=51)
                                  Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                                  Filter: (deleted_at IS NULL)
                                  Buffers: shared hit=412
                            ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.004 rows=7 loops=311)
                                  Index Cond: ((user_id = r.user_id) AND (note_id = n2.id))
                                  Filter: (deleted_at IS NULL)
                                  Buffers: shared hit=1278
Planning:
  Buffers: shared hit=8
Planning Time: 0.803 ms
JIT:
  Functions: 83
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 2.744 ms (Deform 1.331 ms), Inlining 0.000 ms, Optimization 1.486 ms, Emission 26.878 ms, Total 31.108 ms
Execution Time: 83.402 ms
```

## answerCard (transakcja: blokada, log, rodzeństwo, update)

Przebiegi [ms]: 5.4, 3.9, 4.2, 4.7, 6.7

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

### hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (SELECT count(*) FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = ANY($2::uuid[])) = 2 ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1622.89..65292.85 rows=51 width=32) (actual time=138.808..138.813 rows=4 loops=1)
  Buffers: shared hit=192532
  ->  Incremental Sort  (cost=1622.89..635825.57 rows=508 width=32) (actual time=138.807..138.812 rows=4 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 25kB  Peak Memory: 25kB
        Buffers: shared hit=192532
        ->  Result  (cost=372.03..635802.71 rows=508 width=32) (actual time=94.973..138.800 rows=4 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=192532
              ->  Nested Loop  (cost=372.03..635802.71 rows=508 width=32) (actual time=94.969..138.793 rows=4 loops=1)
                    Join Filter: (n.id = c.note_id)
                    Rows Removed by Join Filter: 306149
                    Buffers: shared hit=192532
                    ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..20965.32 rows=101567 width=64) (actual time=0.009..13.328 rows=102052 loops=1)
                          Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                          Buffers: shared hit=9823
                    ->  Materialize  (cost=371.60..387839.92 rows=149 width=32) (actual time=0.000..0.001 rows=3 loops=102052)
                          Buffers: shared hit=182709
                          ->  Bitmap Heap Scan on notes n  (cost=371.60..387839.18 rows=149 width=32) (actual time=46.152..93.018 rows=3 loops=1)
                                Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (deleted_at IS NULL))
                                Filter: ((SubPlan 1) = 2)
                                Rows Removed by Filter: 29997
                                Heap Blocks: exact=1755
                                Buffers: shared hit=182709
                                ->  Bitmap Index Scan on notes_folder_idx  (cost=0.00..371.56 rows=29770 width=0) (actual time=1.153..1.153 rows=30000 loops=1)
                                      Index Cond: (user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                      Buffers: shared hit=41
                                SubPlan 1
                                  ->  Aggregate  (cost=12.87..12.88 rows=1 width=8) (actual time=0.003..0.003 rows=1 loops=30000)
                                        Buffers: shared hit=180913
                                        ->  Result  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = n.user_id)
                                              Buffers: shared hit=180913
                                              ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                                    Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])) AND (note_id = n.id))
                                                    Heap Fetches: 913
                                                    Buffers: shared hit=180913
Planning:
  Buffers: shared hit=3
Planning Time: 0.266 ms
Execution Time: 138.856 ms
```

### hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t
         WHERE t.user_id = $1 AND t.tag_id = ANY($2::uuid[]) GROUP BY t.user_id, t.note_id HAVING count(*) = 2) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=824.12..824.13 rows=3 width=32) (actual time=0.726..0.728 rows=4 loops=1)
  Buffers: shared hit=439
  ->  Sort  (cost=824.12..824.13 rows=3 width=32) (actual time=0.726..0.727 rows=4 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=439
        ->  Result  (cost=801.14..824.10 rows=3 width=32) (actual time=0.667..0.723 rows=4 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=439
              ->  Nested Loop  (cost=801.14..824.10 rows=3 width=32) (actual time=0.665..0.720 rows=4 loops=1)
                    Buffers: shared hit=439
                    ->  Nested Loop  (cost=800.71..822.69 rows=1 width=48) (actual time=0.659..0.706 rows=3 loops=1)
                          Buffers: shared hit=427
                          ->  HashAggregate  (cost=800.29..805.82 rows=2 width=32) (actual time=0.652..0.692 rows=3 loops=1)
                                Group Key: t.note_id
                                Filter: (count(*) = 2)
                                Batches: 1  Memory Usage: 169kB
                                Rows Removed by Filter: 907
                                Buffers: shared hit=415
                                ->  Result  (cost=29.40..798.08 rows=443 width=32) (actual time=0.094..0.476 rows=913 loops=1)
                                      One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
                                      Buffers: shared hit=415
                                      ->  Bitmap Heap Scan on note_tags t  (cost=29.40..798.08 rows=443 width=32) (actual time=0.093..0.414 rows=913 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                                            Heap Blocks: exact=400
                                            Buffers: shared hit=415
                                            ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.28 rows=443 width=0) (actual time=0.059..0.059 rows=913 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = ANY ('{2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f,6f48da70-8294-4183-8623-f7e1b32fbb52}'::uuid[])))
                                                  Buffers: shared hit=15
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=3)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = t.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=12
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=3 width=64) (actual time=0.004..0.004 rows=1 loops=3)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=12
Planning:
  Buffers: shared hit=6
Planning Time: 0.330 ms
Execution Time: 0.755 ms
```

### hasAll – C: osobny EXISTS na każdy tag

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $2::uuid)
         AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $3::uuid) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1086.60..1086.61 rows=6 width=32) (actual time=0.517..0.519 rows=4 loops=1)
  Buffers: shared hit=625
  ->  Sort  (cost=1086.60..1086.61 rows=6 width=32) (actual time=0.516..0.518 rows=4 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=625
        ->  Result  (cost=554.68..1086.52 rows=6 width=32) (actual time=0.442..0.514 rows=4 loops=1)
              One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid)
              Buffers: shared hit=625
              ->  Nested Loop  (cost=554.68..1086.52 rows=6 width=32) (actual time=0.439..0.511 rows=4 loops=1)
                    Buffers: shared hit=625
                    ->  Nested Loop  (cost=554.25..1083.72 rows=2 width=64) (actual time=0.435..0.500 rows=3 loops=1)
                          Buffers: shared hit=613
                          ->  Hash Join  (cost=553.84..1076.09 rows=1 width=64) (actual time=0.429..0.488 rows=3 loops=1)
                                Hash Cond: (t.note_id = t_1.note_id)
                                Buffers: shared hit=601
                                ->  Bitmap Heap Scan on note_tags t  (cost=14.69..536.37 rows=222 width=32) (actual time=0.055..0.186 rows=460 loops=1)
                                      Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = '2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f'::uuid))
                                      Heap Blocks: exact=289
                                      Buffers: shared hit=297
                                      ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.64 rows=222 width=0) (actual time=0.031..0.031 rows=460 loops=1)
                                            Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = '2ce5481f-5a8e-4efe-9fa2-4c5a3701e68f'::uuid))
                                            Buffers: shared hit=8
                                ->  Hash  (cost=536.37..536.37 rows=222 width=32) (actual time=0.267..0.267 rows=453 loops=1)
                                      Buckets: 1024  Batches: 1  Memory Usage: 37kB
                                      Buffers: shared hit=304
                                      ->  Bitmap Heap Scan on note_tags t_1  (cost=14.69..536.37 rows=222 width=32) (actual time=0.050..0.217 rows=453 loops=1)
                                            Recheck Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = '6f48da70-8294-4183-8623-f7e1b32fbb52'::uuid))
                                            Heap Blocks: exact=297
                                            Buffers: shared hit=304
                                            ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.64 rows=222 width=0) (actual time=0.027..0.027 rows=453 loops=1)
                                                  Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (tag_id = '6f48da70-8294-4183-8623-f7e1b32fbb52'::uuid))
                                                  Buffers: shared hit=7
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..7.62 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=3)
                                Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (id = t.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=12
                    ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=3 width=64) (actual time=0.003..0.003 rows=1 loops=3)
                          Index Cond: ((user_id = 'e73b7594-152d-4372-b2bd-da61c14dc81a'::uuid) AND (note_id = n.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=12
Planning:
  Buffers: shared hit=5
Planning Time: 0.807 ms
Execution Time: 0.543 ms
```

