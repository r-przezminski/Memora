# Faza 0d: pełne plany zapytań (plik generowany)

## getStudyCounts (bez filtra)

Przebiegi [ms]: 24.4, 19.3, 18.6, 17.4, 17.4

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.006..0.007 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=1)
        Filter: (id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.060 ms
Execution Time: 0.016 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1301.79..1301.80 rows=1 width=8) (actual time=0.308..0.308 rows=1 loops=1)
  Buffers: shared hit=40
  ->  Hash Right Anti Join  (cost=1208.95..1298.31 rows=348 width=5) (actual time=0.298..0.302 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=40
        ->  Seq Scan on review_voids v  (cost=0.00..84.09 rows=1967 width=32) (actual time=0.003..0.176 rows=1967 loops=1)
              Filter: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
              Rows Removed by Filter: 2040
              Buffers: shared hit=34
        ->  Hash  (cost=1204.57..1204.57 rows=350 width=37) (actual time=0.028..0.028 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=6
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1204.57 rows=350 width=37) (actual time=0.013..0.021 rows=60 loops=1)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (reviewed_at >= '2026-12-11 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=6
Planning Time: 0.105 ms
Execution Time: 0.322 ms
```

### Zapytanie #3

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'new' limit $3) as "q"
```

```
Aggregate  (cost=14.07..14.08 rows=1 width=4) (actual time=0.059..0.059 rows=1 loops=1)
  Buffers: shared hit=43
  ->  Limit  (cost=0.42..13.90 rows=14 width=4) (actual time=0.033..0.057 rows=14 loops=1)
        Buffers: shared hit=43
        ->  Nested Loop  (cost=0.42..28363.56 rows=29475 width=4) (actual time=0.032..0.056 rows=14 loops=1)
              Buffers: shared hit=43
              ->  Seq Scan on cards c  (cost=0.00..7620.81 rows=29475 width=32) (actual time=0.004..0.011 rows=14 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:24.969+00'::timestamp with time zone)) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (state = 'new'::text))
                    Rows Removed by Filter: 38
                    Buffers: shared hit=3
              ->  Memoize  (cost=0.42..0.99 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=14)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 4  Misses: 10  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                    Buffers: shared hit=40
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.98 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=10)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=40
Planning:
  Buffers: shared hit=3
Planning Time: 0.159 ms
Execution Time: 0.072 ms
```

### Zapytanie #4

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz limit $4) as "q"
```

```
Aggregate  (cost=149.00..149.02 rows=1 width=4) (actual time=0.410..0.411 rows=1 loops=1)
  Buffers: shared hit=465
  ->  Limit  (cost=0.42..147.18 rows=146 width=4) (actual time=0.028..0.402 rows=146 loops=1)
        Buffers: shared hit=465
        ->  Nested Loop  (cost=0.42..28807.57 rows=28659 width=4) (actual time=0.028..0.393 rows=146 loops=1)
              Buffers: shared hit=465
              ->  Seq Scan on cards c  (cost=0.00..8132.92 rows=28659 width=32) (actual time=0.004..0.181 rows=146 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:24.969+00'::timestamp with time zone)) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (state = 'review'::text))
                    Rows Removed by Filter: 1446
                    Buffers: shared hit=33
              ->  Memoize  (cost=0.42..1.01 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=146)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 38  Misses: 108  Evictions: 0  Overflows: 0  Memory Usage: 16kB
                    Buffers: shared hit=432
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=108)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=432
Planning:
  Buffers: shared hit=3
Planning Time: 0.149 ms
Execution Time: 0.423 ms
```

### Zapytanie #5

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz) as "q"
```

```
Aggregate  (cost=9844.12..9844.14 rows=1 width=4) (actual time=16.193..16.194 rows=1 loops=1)
  Buffers: shared hit=5554
  ->  Hash Join  (cost=5194.36..9838.70 rows=2171 width=0) (actual time=12.073..16.072 rows=3718 loops=1)
        Hash Cond: (c.note_id = n.id)
        Buffers: shared hit=5554
        ->  Bitmap Heap Scan on cards c  (cost=562.28..5200.92 rows=2171 width=32) (actual time=0.609..4.036 rows=3718 loops=1)
              Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (due <= '2026-12-11 17:54:24.969+00'::timestamp with time zone) AND (deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text))
              Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:24.969+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])))
              Rows Removed by Filter: 9650
              Heap Blocks: exact=2016
              Buffers: shared hit=2045
              ->  Bitmap Index Scan on cards_review_queue_idx  (cost=0.00..561.74 rows=30132 width=0) (actual time=0.442..0.442 rows=13368 loops=1)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (due <= '2026-12-11 17:54:24.969+00'::timestamp with time zone))
                    Buffers: shared hit=29
        ->  Hash  (cost=4259.00..4259.00 rows=29846 width=32) (actual time=11.455..11.456 rows=30000 loops=1)
              Buckets: 32768  Batches: 1  Memory Usage: 2131kB
              Buffers: shared hit=3509
              ->  Seq Scan on notes n  (cost=0.00..4259.00 rows=29846 width=32) (actual time=0.002..8.881 rows=30000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                    Rows Removed by Filter: 30000
                    Buffers: shared hit=3509
Planning:
  Buffers: shared hit=3
Planning Time: 0.132 ms
Execution Time: 16.212 ms
```

## getStudyBatch 30 kart (bez filtra)

Przebiegi [ms]: 10.0, 9.8, 9.6, 9.3, 9.5

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.006..0.007 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.005 rows=1 loops=1)
        Filter: (id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.001 rows=1 loops=1)
        Filter: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.037 ms
Execution Time: 0.013 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1301.79..1301.80 rows=1 width=8) (actual time=0.299..0.300 rows=1 loops=1)
  Buffers: shared hit=40
  ->  Hash Right Anti Join  (cost=1208.95..1298.31 rows=348 width=5) (actual time=0.289..0.293 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=40
        ->  Seq Scan on review_voids v  (cost=0.00..84.09 rows=1967 width=32) (actual time=0.003..0.171 rows=1967 loops=1)
              Filter: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
              Rows Removed by Filter: 2040
              Buffers: shared hit=34
        ->  Hash  (cost=1204.57..1204.57 rows=350 width=37) (actual time=0.024..0.024 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=6
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1204.57 rows=350 width=37) (actual time=0.009..0.018 rows=60 loops=1)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (reviewed_at >= '2026-12-11 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=6
Planning Time: 0.094 ms
Execution Time: 0.314 ms
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=12.49..353.68 rows=30 width=301) (actual time=4.181..4.184 rows=30 loops=1)
  Buffers: shared hit=11125
  ->  Incremental Sort  (cost=12.49..24703.51 rows=2171 width=301) (actual time=4.181..4.182 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: top-N heapsort  Average Memory: 39kB  Peak Memory: 39kB
        Pre-sorted Groups: 1  Sort Method: top-N heapsort  Average Memory: 39kB  Peak Memory: 39kB
        Buffers: shared hit=11125
        ->  Nested Loop  (cost=0.83..24607.81 rows=2171 width=301) (actual time=3.427..4.097 rows=300 loops=1)
              Buffers: shared hit=11125
              ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..14971.43 rows=2171 width=64) (actual time=3.419..3.533 rows=300 loops=1)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (due <= '2026-12-11 17:54:25.057+00'::timestamp with time zone))
                    Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:25.057+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])))
                    Rows Removed by Filter: 9631
                    Buffers: shared hit=9925
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..4.44 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=300)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=1200
Planning:
  Buffers: shared hit=3
Planning Time: 0.152 ms
Execution Time: 4.198 ms
```

### Zapytanie #4

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=2.61..41.01 rows=30 width=301) (actual time=0.130..0.133 rows=30 loops=1)
  Buffers: shared hit=158
  ->  Incremental Sort  (cost=2.61..36680.71 rows=28659 width=301) (actual time=0.130..0.131 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 39kB  Peak Memory: 39kB
        Buffers: shared hit=158
        ->  Nested Loop  (cost=0.84..35684.42 rows=28659 width=301) (actual time=0.031..0.120 rows=31 loops=1)
              Buffers: shared hit=158
              ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..15009.77 rows=28659 width=64) (actual time=0.007..0.020 rows=31 loops=1)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:25.057+00'::timestamp with time zone)) AND (state = 'review'::text))
                    Buffers: shared hit=34
              ->  Memoize  (cost=0.42..1.01 rows=1 width=285) (actual time=0.003..0.003 rows=1 loops=31)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 0  Misses: 31  Evictions: 0  Overflows: 0  Memory Usage: 11kB
                    Buffers: shared hit=124
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=31)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=124
Planning:
  Buffers: shared hit=3
Planning Time: 0.182 ms
Execution Time: 0.150 ms
```

### Zapytanie #5

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and "c"."state" = $3 order by "c"."note_id" asc, "c"."ord" asc limit $4
```

```
Limit  (cost=0.84..18.25 rows=14 width=301) (actual time=0.031..0.054 rows=14 loops=1)
  Buffers: shared hit=45
  ->  Nested Loop  (cost=0.84..36647.37 rows=29475 width=301) (actual time=0.031..0.052 rows=14 loops=1)
        Buffers: shared hit=45
        ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15904.62 rows=29475 width=64) (actual time=0.007..0.010 rows=14 loops=1)
              Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:25.057+00'::timestamp with time zone))
              Rows Removed by Filter: 1
              Buffers: shared hit=5
        ->  Memoize  (cost=0.42..0.99 rows=1 width=285) (actual time=0.003..0.003 rows=1 loops=14)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 4  Misses: 10  Evictions: 0  Overflows: 0  Memory Usage: 4kB
              Buffers: shared hit=40
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.98 rows=1 width=285) (actual time=0.001..0.001 rows=1 loops=10)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=40
Planning:
  Buffers: shared hit=3
Planning Time: 0.146 ms
Execution Time: 0.065 ms
```

## getStudyBatch 30 kart, filtr: folder z podfolderami

Przebiegi [ms]: 15.1, 15.2, 15.2, 15.3, 14.5

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.006..0.007 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=1)
        Filter: (id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.001 rows=1 loops=1)
        Filter: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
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
Aggregate  (cost=1301.79..1301.80 rows=1 width=8) (actual time=0.346..0.347 rows=1 loops=1)
  Buffers: shared hit=40
  ->  Hash Right Anti Join  (cost=1208.95..1298.31 rows=348 width=5) (actual time=0.337..0.341 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=40
        ->  Seq Scan on review_voids v  (cost=0.00..84.09 rows=1967 width=32) (actual time=0.003..0.200 rows=1967 loops=1)
              Filter: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
              Rows Removed by Filter: 2040
              Buffers: shared hit=34
        ->  Hash  (cost=1204.57..1204.57 rows=350 width=37) (actual time=0.026..0.027 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=6
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1204.57 rows=350 width=37) (actual time=0.010..0.019 rows=60 loops=1)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (reviewed_at >= '2026-12-11 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=6
Planning Time: 0.098 ms
Execution Time: 0.361 ms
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
Limit  (cost=3263.98..3264.06 rows=30 width=301) (actual time=10.786..10.790 rows=30 loops=1)
  Buffers: shared hit=13715
  ->  Sort  (cost=3263.98..3264.11 rows=50 width=301) (actual time=10.785..10.788 rows=30 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 51kB
        Buffers: shared hit=13715
        ->  Nested Loop  (cost=24.06..3262.57 rows=50 width=301) (actual time=0.062..10.644 rows=347 loops=1)
              Buffers: shared hit=13715
              ->  Nested Loop  (cost=23.64..2292.57 rows=692 width=301) (actual time=0.022..1.927 rows=2718 loops=1)
                    Buffers: shared hit=2722
                    ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.017..0.029 rows=31 loops=1)
                          Group Key: fc1.user_id, fc1.descendant_id
                          Batches: 1  Memory Usage: 24kB
                          Buffers: shared hit=4
                          ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.008..0.011 rows=31 loops=1)
                                Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                Heap Blocks: exact=2
                                Buffers: shared hit=4
                                ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.006 rows=31 loops=1)
                                      Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                      Buffers: shared hit=2
                    ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.39 rows=43 width=301) (actual time=0.002..0.046 rows=88 loops=31)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (folder_id = fc1.descendant_id))
                          Buffers: shared hit=2718
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.39 rows=1 width=64) (actual time=0.003..0.003 rows=0 loops=2718)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:25.156+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])) AND (due <= '2026-12-11 17:54:25.156+00'::timestamp with time zone))
                    Rows Removed by Filter: 3
                    Buffers: shared hit=10993
Planning:
  Buffers: shared hit=3
Planning Time: 0.273 ms
Execution Time: 10.814 ms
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
Limit  (cost=69.33..1988.72 rows=30 width=301) (actual time=1.855..1.858 rows=30 loops=1)
  Buffers: shared hit=1479
  ->  Incremental Sort  (cost=69.33..42615.82 rows=665 width=301) (actual time=1.854..1.856 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 38kB  Peak Memory: 38kB
        Buffers: shared hit=1479
        ->  Nested Loop Semi Join  (cost=5.29..42585.89 rows=665 width=301) (actual time=0.135..1.841 rows=31 loops=1)
              Join Filter: (n.folder_id = fc1.descendant_id)
              Rows Removed by Join Filter: 8610
              Buffers: shared hit=1479
              ->  Nested Loop  (cost=0.84..35684.42 rows=28659 width=333) (actual time=0.037..1.127 rows=295 loops=1)
                    Buffers: shared hit=1475
                    ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..15009.77 rows=28659 width=64) (actual time=0.008..0.208 rows=295 loops=1)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone))
                          Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:25.156+00'::timestamp with time zone)) AND (state = 'review'::text))
                          Buffers: shared hit=299
                    ->  Memoize  (cost=0.42..1.01 rows=1 width=301) (actual time=0.003..0.003 rows=1 loops=295)
                          Cache Key: c.note_id
                          Cache Mode: logical
                          Hits: 1  Misses: 294  Evictions: 0  Overflows: 0  Memory Usage: 103kB
                          Buffers: shared hit=1176
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=301) (actual time=0.002..0.002 rows=1 loops=294)
                                Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=1176
              ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=29 loops=295)
                    Buffers: shared hit=4
                    ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.011..0.016 rows=31 loops=1)
                          Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                          Heap Blocks: exact=2
                          Buffers: shared hit=4
                          ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.007 rows=31 loops=1)
                                Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.343 ms
Execution Time: 1.884 ms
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
Limit  (cost=74.85..832.47 rows=14 width=301) (actual time=0.077..0.533 rows=14 loops=1)
  Buffers: shared hit=41
  ->  Nested Loop Semi Join  (cost=74.85..37089.94 rows=684 width=301) (actual time=0.077..0.532 rows=14 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 5601
        Buffers: shared hit=41
        ->  Merge Join  (cost=70.41..29992.63 rows=29475 width=333) (actual time=0.013..0.131 rows=188 loops=1)
              Merge Cond: (c.note_id = n.id)
              Buffers: shared hit=37
              ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15904.62 rows=29475 width=64) (actual time=0.006..0.049 rows=188 loops=1)
                    Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-11 17:34:25.156+00'::timestamp with time zone))
                    Rows Removed by Filter: 4
                    Buffers: shared hit=20
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..13862.66 rows=29846 width=301) (actual time=0.004..0.046 rows=198 loops=1)
                    Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=17
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=188)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.007..0.011 rows=31 loops=1)
                    Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.005 rows=31 loops=1)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.306 ms
Execution Time: 0.549 ms
```

## listCards: folder + tagi (hasAny) + tekst, strona 1 (50)

Przebiegi [ms]: 6.7, 6.6, 6.0, 5.7, 6.0

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($2::uuid[])
      ) AND EXISTS (SELECT 1 FROM "note_tags" AS "t2"
        WHERE "t2"."user_id" = "n"."user_id" AND "t2"."note_id" = "n"."id" AND "t2"."tag_id" = ANY($3::uuid[])) AND "n"."search_text" LIKE '%' || f_norm($4::text) || '%') order by "c"."due" asc, "c"."id" asc limit $5
```

```
Limit  (cost=2695.93..2695.94 rows=7 width=184) (actual time=3.214..3.221 rows=51 loops=1)
  Buffers: shared hit=5506
  ->  Sort  (cost=2695.93..2695.94 rows=7 width=184) (actual time=3.213..3.217 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 48kB
        Buffers: shared hit=5506
        ->  Nested Loop  (cost=24.48..2695.83 rows=7 width=184) (actual time=0.048..3.175 rows=103 loops=1)
              Buffers: shared hit=5506
              ->  Nested Loop Semi Join  (cost=24.06..2690.02 rows=2 width=104) (actual time=0.041..3.020 rows=32 loops=1)
                    Buffers: shared hit=5376
                    ->  Nested Loop  (cost=23.64..2289.97 rows=259 width=88) (actual time=0.028..1.616 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.022..0.029 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.011..0.015 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.007 rows=31 loops=1)
                                            Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.49 rows=16 width=72) (actual time=0.003..0.049 rows=28 loops=31)
                                Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.54 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=874)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])))
                          Heap Fetches: 32
                          Buffers: shared hit=2654
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..2.86 rows=3 width=128) (actual time=0.002..0.003 rows=3 loops=32)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=130
Planning:
  Buffers: shared hit=3
Planning Time: 0.626 ms
Execution Time: 3.250 ms
```

## listCards: folder + tagi + tekst, strona 2 (kursor)

Przebiegi [ms]: 5.6, 5.4, 5.2, 5.2, 4.8

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (EXISTS (
        SELECT 1 FROM folder_closure AS "fc1"
        WHERE "fc1"."user_id" = "c"."user_id"
          AND "fc1"."descendant_id" = "n"."folder_id"
          AND "fc1"."ancestor_id" = ANY($2::uuid[])
      ) AND EXISTS (SELECT 1 FROM "note_tags" AS "t2"
        WHERE "t2"."user_id" = "n"."user_id" AND "t2"."note_id" = "n"."id" AND "t2"."tag_id" = ANY($3::uuid[])) AND "n"."search_text" LIKE '%' || f_norm($4::text) || '%') and (("c"."due" > $5::timestamptz) OR ("c"."due" = $6::timestamptz AND "c"."id" > $7::uuid)) order by "c"."due" asc, "c"."id" asc limit $8
```

```
Limit  (cost=2695.88..2695.89 rows=4 width=184) (actual time=2.828..2.835 rows=51 loops=1)
  Buffers: shared hit=5506
  ->  Sort  (cost=2695.88..2695.89 rows=4 width=184) (actual time=2.828..2.832 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: quicksort  Memory: 38kB
        Buffers: shared hit=5506
        ->  Nested Loop  (cost=24.48..2695.84 rows=4 width=184) (actual time=0.041..2.810 rows=53 loops=1)
              Buffers: shared hit=5506
              ->  Nested Loop Semi Join  (cost=24.06..2690.02 rows=2 width=104) (actual time=0.035..2.695 rows=32 loops=1)
                    Buffers: shared hit=5376
                    ->  Nested Loop  (cost=23.64..2289.97 rows=259 width=88) (actual time=0.023..1.434 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.018..0.024 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.009..0.012 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.006..0.006 rows=31 loops=1)
                                            Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.49 rows=16 width=72) (actual time=0.003..0.044 rows=28 loops=31)
                                Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.54 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=874)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])))
                          Heap Fetches: 32
                          Buffers: shared hit=2654
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..2.88 rows=2 width=128) (actual time=0.002..0.003 rows=2 loops=32)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND ((due > '2026-12-20 13:42:06.410721+00'::timestamp with time zone) OR ((due = '2026-12-20 13:42:06.410721+00'::timestamp with time zone) AND (id > '019d07cd-03fa-7aa7-a11f-84d97d5591a1'::uuid))))
                    Rows Removed by Filter: 2
                    Buffers: shared hit=130
Planning:
  Buffers: shared hit=3
Planning Time: 0.591 ms
Execution Time: 2.862 ms
```

## listCards: tagi hasAll (2 tagi)

Przebiegi [ms]: 146.9, 127.4, 128.6, 128.5, 125.8

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and ((SELECT count(*) FROM "note_tags" AS "t1"
        WHERE "t1"."user_id" = "n"."user_id" AND "t1"."note_id" = "n"."id" AND "t1"."tag_id" = ANY($2::uuid[])) = $3::int8) order by "c"."created_at" desc, "c"."id" asc limit $4
```

```
Limit  (cost=903.25..46837.64 rows=51 width=184) (actual time=151.999..152.002 rows=17 loops=1)
  Buffers: shared hit=310872
  ->  Incremental Sort  (cost=903.25..461147.82 rows=511 width=184) (actual time=151.997..152.000 rows=17 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 29kB  Peak Memory: 29kB
        Buffers: shared hit=310872
        ->  Nested Loop  (cost=0.84..461124.83 rows=511 width=184) (actual time=1.385..151.978 rows=17 loops=1)
              Buffers: shared hit=310872
              ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..21105.57 rows=102362 width=128) (actual time=0.008..13.806 rows=102325 loops=1)
                    Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                    Buffers: shared hit=9945
              ->  Memoize  (cost=0.42..13.49 rows=1 width=72) (actual time=0.001..0.001 rows=0 loops=102325)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 72325  Misses: 30000  Evictions: 0  Overflows: 0  Memory Usage: 2345kB
                    Buffers: shared hit=300927
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..13.48 rows=1 width=72) (actual time=0.004..0.004 rows=0 loops=30000)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                          Filter: ((deleted_at IS NULL) AND ((SubPlan 1) = '2'::bigint))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=300927
                          SubPlan 1
                            ->  Aggregate  (cost=12.87..12.88 rows=1 width=8) (actual time=0.002..0.002 rows=1 loops=30000)
                                  Buffers: shared hit=180927
                                  ->  Index Only Scan using note_tags_reverse_idx on note_tags t1  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                        Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])) AND (note_id = n.id))
                                        Heap Fetches: 927
                                        Buffers: shared hit=180927
Planning:
  Buffers: shared hit=3
Planning Time: 0.225 ms
Execution Time: 152.036 ms
```

## listCards: relacja source (typ diagram)

Przebiegi [ms]: 2.4, 2.5, 2.3, 2.4, 2.5

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and EXISTS (
    SELECT 1 FROM resources AS "r1"
    WHERE "r1"."user_id" = "n"."user_id"
      AND "r1"."id" = "n"."source_resource_id"
      AND "r1"."deleted_at" IS NULL
      AND ("r1"."type" = ANY($2::text[]))
  ) order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=4.48..176.82 rows=51 width=184) (actual time=1.081..1.286 rows=51 loops=1)
  Buffers: shared hit=1617
  ->  Incremental Sort  (cost=4.48..48315.57 rows=14297 width=184) (actual time=1.081..1.280 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 36kB  Peak Memory: 36kB
        Buffers: shared hit=1617
        ->  Nested Loop  (cost=1.14..47672.20 rows=14297 width=184) (actual time=0.192..1.257 rows=52 loops=1)
              Buffers: shared hit=1617
              ->  Nested Loop  (cost=0.84..42887.32 rows=102362 width=168) (actual time=0.050..0.911 rows=1195 loops=1)
                    Buffers: shared hit=1341
                    ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..21105.57 rows=102362 width=128) (actual time=0.007..0.128 rows=1195 loops=1)
                          Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                          Buffers: shared hit=101
                    ->  Memoize  (cost=0.42..0.60 rows=1 width=72) (actual time=0.000..0.000 rows=1 loops=1195)
                          Cache Key: c.note_id
                          Cache Mode: logical
                          Hits: 885  Misses: 310  Evictions: 0  Overflows: 0  Memory Usage: 52kB
                          Buffers: shared hit=1240
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=72) (actual time=0.001..0.001 rows=1 loops=310)
                                Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=1240
              ->  Memoize  (cost=0.29..0.42 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=1195)
                    Cache Key: n.source_resource_id
                    Cache Mode: logical
                    Hits: 1102  Misses: 93  Evictions: 0  Overflows: 0  Memory Usage: 8kB
                    Buffers: shared hit=276
                    ->  Index Scan using resources_pkey on resources r1  (cost=0.28..0.41 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=93)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = n.source_resource_id))
                          Filter: ((deleted_at IS NULL) AND (type = ANY ('{diagram}'::text[])))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=276
Planning:
  Buffers: shared hit=8
Planning Time: 0.333 ms
Execution Time: 1.306 ms
```

## listCards: sam tekst, słowo rzadkie

Przebiegi [ms]: 2.0, 1.9, 1.9, 1.8, 1.8

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "n"."search_text" LIKE '%' || f_norm($2::text) || '%' order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=1997.36..1997.39 rows=10 width=184) (actual time=1.033..1.034 rows=0 loops=1)
  Buffers: shared hit=452
  ->  Sort  (cost=1997.36..1997.39 rows=10 width=184) (actual time=1.033..1.034 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=452
        ->  Nested Loop  (cost=1939.63..1997.20 rows=10 width=184) (actual time=1.032..1.032 rows=0 loops=1)
              Buffers: shared hit=452
              ->  Bitmap Heap Scan on notes n  (cost=1939.21..1950.99 rows=3 width=72) (actual time=1.032..1.032 rows=0 loops=1)
                    Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (search_text ~~ '%xylofon%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=452
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1939.21 rows=3 width=0) (actual time=1.030..1.030 rows=0 loops=1)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (search_text ~~ '%xylofon%'::text))
                          Buffers: shared hit=452
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=128) (never executed)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.182 ms
Execution Time: 1.049 ms
```

## listCards: bez filtra, sort due asc

Przebiegi [ms]: 53.1, 62.9, 56.9, 55.3, 53.0

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE order by "c"."due" asc, "c"."id" asc limit $2
```

```
Limit  (cost=11828.03..11833.98 rows=51 width=184) (actual time=51.560..55.139 rows=51 loops=1)
  Buffers: shared hit=7735
  ->  Gather Merge  (cost=11828.03..21780.63 rows=85302 width=184) (actual time=51.558..55.134 rows=51 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=7735
        ->  Sort  (cost=10828.01..10934.64 rows=42651 width=184) (actual time=43.338..43.342 rows=42 loops=3)
              Sort Key: c.due, c.id
              Sort Method: top-N heapsort  Memory: 47kB
              Buffers: shared hit=7735
              Worker 0:  Sort Method: top-N heapsort  Memory: 47kB
              Worker 1:  Sort Method: top-N heapsort  Memory: 47kB
              ->  Parallel Hash Join  (cost=3976.95..9405.08 rows=42651 width=184) (actual time=5.784..34.994 rows=34108 loops=3)
                    Hash Cond: (c.note_id = n.id)
                    Buffers: shared hit=7643
                    ->  Parallel Seq Scan on cards c  (cost=0.00..5102.91 rows=42651 width=128) (actual time=0.006..9.417 rows=34108 loops=3)
                          Filter: ((deleted_at IS NULL) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                          Rows Removed by Filter: 34174
                          Buffers: shared hit=4036
                    ->  Parallel Hash  (cost=3821.50..3821.50 rows=12436 width=72) (actual time=5.605..5.605 rows=10000 loops=3)
                          Buckets: 32768  Batches: 1  Memory Usage: 3008kB
                          Buffers: shared hit=3509
                          ->  Parallel Seq Scan on notes n  (cost=0.00..3821.50 rows=12436 width=72) (actual time=1.066..3.796 rows=10000 loops=3)
                                Filter: ((deleted_at IS NULL) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                                Rows Removed by Filter: 10000
                                Buffers: shared hit=3509
Planning:
  Buffers: shared hit=3
Planning Time: 0.175 ms
Execution Time: 55.169 ms
```

## listCards: lapses >= 5, sort lapses desc + due

Przebiegi [ms]: 36.3, 37.9, 37.8, 37.6, 37.6

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", ("c"."lapses")::text as "__k0", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k1" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."lapses" >= $2::int4 order by "c"."lapses" desc, "c"."due" asc, "c"."id" asc limit $3
```

```
Limit  (cost=7065.69..7111.24 rows=51 width=216) (actual time=31.758..35.398 rows=51 loops=1)
  Buffers: shared hit=4348
  ->  Nested Loop  (cost=7065.69..30948.62 rows=26740 width=216) (actual time=31.756..35.392 rows=51 loops=1)
        Buffers: shared hit=4348
        ->  Gather Merge  (cost=7065.26..10179.58 rows=26740 width=128) (actual time=31.693..35.136 rows=51 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=4144
              ->  Sort  (cost=6065.24..6093.09 rows=11142 width=128) (actual time=15.577..15.587 rows=300 loops=3)
                    Sort Key: c.lapses DESC, c.due, c.id
                    Sort Method: quicksort  Memory: 3647kB
                    Buffers: shared hit=4144
                    Worker 0:  Sort Method: quicksort  Memory: 464kB
                    Worker 1:  Sort Method: quicksort  Memory: 463kB
                    ->  Parallel Seq Scan on cards c  (cost=0.00..5316.29 rows=11142 width=128) (actual time=0.008..8.358 rows=8996 loops=3)
                          Filter: ((deleted_at IS NULL) AND (lapses >= 5) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                          Rows Removed by Filter: 59286
                          Buffers: shared hit=4036
        ->  Memoize  (cost=0.42..1.05 rows=1 width=72) (actual time=0.004..0.004 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 51  Evictions: 0  Overflows: 0  Memory Usage: 9kB
              Buffers: shared hit=204
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.04 rows=1 width=72) (actual time=0.003..0.003 rows=1 loops=51)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=204
Planning:
  Buffers: shared hit=3
Planning Time: 0.169 ms
Execution Time: 35.432 ms
```

## countByFilter: folder + tagi + tekst (cap 1000)

Przebiegi [ms]: 4.7, 4.1, 4.0, 4.2, 4.0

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
Aggregate  (cost=2695.88..2695.89 rows=1 width=4) (actual time=2.657..2.659 rows=1 loops=1)
  Buffers: shared hit=5506
  ->  Limit  (cost=24.48..2695.79 rows=7 width=4) (actual time=0.037..2.651 rows=103 loops=1)
        Buffers: shared hit=5506
        ->  Nested Loop  (cost=24.48..2695.79 rows=7 width=4) (actual time=0.037..2.646 rows=103 loops=1)
              Buffers: shared hit=5506
              ->  Nested Loop Semi Join  (cost=24.06..2690.02 rows=2 width=64) (actual time=0.033..2.561 rows=32 loops=1)
                    Buffers: shared hit=5376
                    ->  Nested Loop  (cost=23.64..2289.97 rows=259 width=48) (actual time=0.021..1.356 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.017..0.022 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.008..0.011 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.006 rows=31 loops=1)
                                            Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (ancestor_id = ANY ('{77a534c1-0c8d-4e45-833c-1cfd4a8df35c}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..141.49 rows=16 width=48) (actual time=0.003..0.041 rows=28 loops=31)
                                Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.54 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=874)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])))
                          Heap Fetches: 32
                          Buffers: shared hit=2654
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..2.86 rows=3 width=32) (actual time=0.002..0.002 rows=3 loops=32)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=130
Planning:
  Buffers: shared hit=3
Planning Time: 0.555 ms
Execution Time: 2.680 ms
```

## countByFilter: wszystkie karty (cap 1000 → 1000+)

Przebiegi [ms]: 1.4, 1.5, 1.3, 1.4, 1.4

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE limit $2) as "matched"
```

```
Aggregate  (cost=290.45..290.46 rows=1 width=4) (actual time=0.757..0.757 rows=1 loops=1)
  Buffers: shared hit=1089
  ->  Limit  (cost=0.42..277.93 rows=1001 width=4) (actual time=0.047..0.716 rows=1001 loops=1)
        Buffers: shared hit=1089
        ->  Nested Loop  (cost=0.42..28378.32 rows=102362 width=4) (actual time=0.047..0.670 rows=1001 loops=1)
              Buffers: shared hit=1089
              ->  Seq Scan on cards c  (cost=0.00..6596.58 rows=102362 width=32) (actual time=0.003..0.109 rows=1001 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                    Buffers: shared hit=21
              ->  Memoize  (cost=0.42..0.60 rows=1 width=32) (actual time=0.000..0.000 rows=1 loops=1001)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 734  Misses: 267  Evictions: 0  Overflows: 0  Memory Usage: 38kB
                    Buffers: shared hit=1068
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=267)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1068
Planning:
  Buffers: shared hit=3
Planning Time: 0.119 ms
Execution Time: 0.771 ms
```

## countByFilter: tagi hasAll

Przebiegi [ms]: 80.1, 76.3, 75.8, 78.0, 78.5

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and ((SELECT count(*) FROM "note_tags" AS "t1"
        WHERE "t1"."user_id" = "n"."user_id" AND "t1"."note_id" = "n"."id" AND "t1"."tag_id" = ANY($2::uuid[])) = $3::int8) limit $4) as "matched"
```

```
Aggregate  (cost=391022.52..391022.54 rows=1 width=4) (actual time=81.848..81.850 rows=1 loops=1)
  Buffers: shared hit=182719
  ->  Limit  (cost=372.59..391016.14 rows=511 width=4) (actual time=17.866..81.813 rows=22 loops=1)
        Buffers: shared hit=182719
        ->  Nested Loop  (cost=372.59..391016.14 rows=511 width=4) (actual time=12.500..76.443 rows=22 loops=1)
              Buffers: shared hit=182719
              ->  Bitmap Heap Scan on notes n  (cost=372.17..388819.96 rows=149 width=32) (actual time=12.474..76.366 rows=7 loops=1)
                    Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (deleted_at IS NULL))
                    Filter: ((SubPlan 1) = '2'::bigint)
                    Rows Removed by Filter: 29993
                    Heap Blocks: exact=1755
                    Buffers: shared hit=182690
                    ->  Bitmap Index Scan on notes_folder_idx  (cost=0.00..372.14 rows=29846 width=0) (actual time=1.020..1.021 rows=30000 loops=1)
                          Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                          Buffers: shared hit=40
                    SubPlan 1
                      ->  Aggregate  (cost=12.87..12.88 rows=1 width=8) (actual time=0.002..0.002 rows=1 loops=30000)
                            Buffers: shared hit=180895
                            ->  Index Only Scan using note_tags_reverse_idx on note_tags t1  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                  Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,9397b819-6d45-4524-acec-b6b49b3b5040}'::uuid[])) AND (note_id = n.id))
                                  Heap Fetches: 895
                                  Buffers: shared hit=180895
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..14.71 rows=3 width=32) (actual time=0.006..0.007 rows=3 loops=7)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=29
Planning:
  Buffers: shared hit=3
Planning Time: 0.197 ms
JIT:
  Functions: 22
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 0.725 ms (Deform 0.298 ms), Inlining 0.000 ms, Optimization 0.345 ms, Emission 5.067 ms, Total 6.137 ms
Execution Time: 82.661 ms
```

## listResources: tekst (tytuł/treść/wyciągi)

Przebiegi [ms]: 6.5, 6.4, 6.4, 6.4, 6.4

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", to_char("r"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and ("r"."search_text" LIKE '%' || f_norm($2::text) || '%' OR EXISTS (
        SELECT 1 FROM resource_extracts AS "e1"
        WHERE "e1"."user_id" = "r"."user_id"
          AND "e1"."resource_id" = "r"."id"
          AND "e1"."search_text" LIKE '%' || f_norm($3::text) || '%'
      )) order by "r"."created_at" desc, "r"."id" asc limit $4
```

```
Limit  (cost=13.58..693.06 rows=51 width=217) (actual time=4.974..5.015 rows=51 loops=1)
  Buffers: shared hit=222
  ->  Incremental Sort  (cost=13.58..27685.73 rows=2077 width=217) (actual time=4.974..5.013 rows=51 loops=1)
        Sort Key: r.created_at DESC, r.id
        Presorted Key: r.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
        Buffers: shared hit=222
        ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..27592.26 rows=2077 width=217) (actual time=0.010..4.994 rows=52 loops=1)
              Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
              Filter: ((search_text ~~ '%fotosynteza%'::text) OR (ANY ((user_id = (hashed SubPlan 2).col1) AND (id = (hashed SubPlan 2).col2))))
              Rows Removed by Filter: 19
              Buffers: shared hit=222
              SubPlan 2
                ->  Seq Scan on resource_extracts e1  (cost=0.00..220.32 rows=1 width=32) (actual time=0.006..4.716 rows=1226 loops=1)
                      Filter: (search_text ~~ '%fotosynteza%'::text)
                      Buffers: shared hit=205
Planning:
  Buffers: shared hit=5
Planning Time: 0.321 ms
Execution Time: 5.029 ms
```

## listResources: hasDueCards

Przebiegi [ms]: 1.9, 1.9, 1.7, 1.9, 1.7

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", to_char("r"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and EXISTS (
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
Limit  (cost=8.40..387.89 rows=51 width=217) (actual time=0.338..0.513 rows=51 loops=1)
  Buffers: shared hit=1034
  ->  Incremental Sort  (cost=8.40..19771.45 rows=2656 width=217) (actual time=0.338..0.510 rows=51 loops=1)
        Sort Key: r.created_at DESC, r.id
        Presorted Key: r.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
        Buffers: shared hit=1034
        ->  Nested Loop Semi Join  (cost=0.99..19651.93 rows=2656 width=217) (actual time=0.012..0.493 rows=52 loops=1)
              Buffers: shared hit=1034
              ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..2674.38 rows=3000 width=201) (actual time=0.004..0.016 rows=87 loops=1)
                    Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                    Buffers: shared hit=18
              ->  Nested Loop  (cost=0.71..7.31 rows=2 width=32) (actual time=0.005..0.005 rows=1 loops=87)
                    Buffers: shared hit=1016
                    ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..4.52 rows=2 width=48) (actual time=0.001..0.001 rows=2 loops=87)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (source_resource_id = r.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=342
                    ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.38 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=168)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n2.id))
                          Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone))
                          Rows Removed by Filter: 2
                          Buffers: shared hit=674
Planning:
  Buffers: shared hit=5
Planning Time: 0.219 ms
Execution Time: 0.527 ms
```

## listResources: diagramy bez fiszek (cards noneMatch)

Przebiegi [ms]: 3.1, 3.1, 2.7, 2.4, 2.2

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", to_char("r"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "resources" as "r" where "r"."user_id" = $1 and "r"."deleted_at" is null and ("r"."type" = ANY($2::text[]) AND (NOT EXISTS (
    SELECT 1 FROM cards AS "c1"
    JOIN notes AS "n2" ON "n2"."user_id" = "c1"."user_id" AND "n2"."id" = "c1"."note_id"
    WHERE "c1"."user_id" = "r"."user_id"
      AND "n2"."source_resource_id" = "r"."id"
      AND "c1"."deleted_at" IS NULL AND "n2"."deleted_at" IS NULL
      AND ("c1"."state" = ANY($3::text[]))
  ))) order by "r"."created_at" desc, "r"."id" asc limit $4
```

```
Limit  (cost=2482.42..2482.54 rows=48 width=217) (actual time=1.405..1.408 rows=12 loops=1)
  Buffers: shared hit=3140
  ->  Sort  (cost=2482.42..2482.54 rows=48 width=217) (actual time=1.405..1.407 rows=12 loops=1)
        Sort Key: r.created_at DESC, r.id
        Sort Method: quicksort  Memory: 28kB
        Buffers: shared hit=3140
        ->  Nested Loop Anti Join  (cost=9.28..2481.08 rows=48 width=217) (actual time=0.322..1.400 rows=12 loops=1)
              Buffers: shared hit=3140
              ->  Bitmap Heap Scan on resources r  (cost=8.58..652.80 rows=419 width=201) (actual time=0.041..0.164 rows=419 loops=1)
                    Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (type = ANY ('{diagram}'::text[])) AND (deleted_at IS NULL))
                    Heap Blocks: exact=265
                    Buffers: shared hit=267
                    ->  Bitmap Index Scan on resources_type_idx  (cost=0.00..8.47 rows=419 width=0) (actual time=0.020..0.021 rows=419 loops=1)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (type = ANY ('{diagram}'::text[])))
                          Buffers: shared hit=2
              ->  Nested Loop  (cost=0.71..10.48 rows=7 width=32) (actual time=0.003..0.003 rows=1 loops=419)
                    Buffers: shared hit=2873
                    ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..7.66 rows=2 width=48) (actual time=0.001..0.001 rows=1 loops=419)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (source_resource_id = r.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1245
                    ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.38 rows=3 width=32) (actual time=0.001..0.001 rows=1 loops=407)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n2.id))
                          Filter: ((deleted_at IS NULL) AND (state = ANY ('{new,learning,review,relearning}'::text[])))
                          Buffers: shared hit=1628
Planning:
  Buffers: shared hit=5
Planning Time: 0.217 ms
Execution Time: 1.424 ms
```

## listResources: sort cardCount desc

Przebiegi [ms]: 47.0, 47.1, 46.7, 49.6, 49.2

### Zapytanie #1

```sql
select "r"."id", "r"."type", "r"."title", "r"."description", "r"."folder_id", "r"."url", "r"."url_host", "r"."file_id", "r"."processing_status", "r"."created_at", "r"."updated_at", ((SELECT count(*) FROM cards AS "c1"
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
Limit  (cost=128578.22..132920.75 rows=51 width=225) (actual time=50.901..52.130 rows=51 loops=1)
  Buffers: shared hit=54664
  ->  Result  (cost=128578.22..384020.99 rows=3000 width=225) (actual time=36.480..37.705 rows=51 loops=1)
        Buffers: shared hit=54664
        ->  Sort  (cost=128578.22..128585.72 rows=3000 width=209) (actual time=36.400..36.404 rows=51 loops=1)
              Sort Key: ((SubPlan 2)) DESC, r.id
              Sort Method: top-N heapsort  Memory: 45kB
              Buffers: shared hit=52947
              ->  Seq Scan on resources r  (cost=0.00..128478.14 rows=3000 width=209) (actual time=0.062..35.464 rows=3000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                    Rows Removed by Filter: 3000
                    Buffers: shared hit=52947
                    SubPlan 2
                      ->  Aggregate  (cost=42.56..42.57 rows=1 width=8) (actual time=0.011..0.011 rows=1 loops=3000)
                            Buffers: shared hit=52239
                            ->  Nested Loop  (cost=0.71..42.54 rows=7 width=0) (actual time=0.003..0.010 rows=10 loops=3000)
                                  Buffers: shared hit=52239
                                  ->  Index Scan using notes_source_resource_idx on notes n2_1  (cost=0.29..11.77 rows=2 width=32) (actual time=0.001..0.003 rows=3 loops=3000)
                                        Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=15153
                                  ->  Index Scan using cards_note_ord_uq on cards c1_1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.002 rows=3 loops=9158)
                                        Index Cond: ((user_id = r.user_id) AND (note_id = n2_1.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=37086
        SubPlan 1
          ->  Aggregate  (cost=42.56..42.57 rows=1 width=8) (actual time=0.024..0.025 rows=1 loops=51)
                Buffers: shared hit=1717
                ->  Nested Loop  (cost=0.71..42.54 rows=7 width=0) (actual time=0.004..0.023 rows=41 loops=51)
                      Buffers: shared hit=1717
                      ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..11.77 rows=2 width=32) (actual time=0.002..0.004 rows=6 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=419
                      ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.003 rows=7 loops=318)
                            Index Cond: ((user_id = r.user_id) AND (note_id = n2.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=1298
Planning:
  Buffers: shared hit=8
Planning Time: 0.297 ms
JIT:
  Functions: 45
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 1.534 ms (Deform 0.901 ms), Inlining 0.000 ms, Optimization 0.878 ms, Emission 13.582 ms, Total 15.994 ms
Execution Time: 53.759 ms
```

## answerCard (transakcja: blokada, log, rodzeństwo, update)

Przebiegi [ms]: 5.0, 3.8, 3.7, 4.4, 3.2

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

### hasAll – A: obecna postać (skorelowane count(*) = N)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (SELECT count(*) FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = ANY($2::uuid[])) = 2 ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=903.25..46837.38 rows=51 width=32) (actual time=143.778..143.782 rows=17 loops=1)
  Buffers: shared hit=310886
  ->  Incremental Sort  (cost=903.25..461145.27 rows=511 width=32) (actual time=143.777..143.779 rows=17 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 26kB  Peak Memory: 26kB
        Buffers: shared hit=310886
        ->  Nested Loop  (cost=0.84..461122.27 rows=511 width=32) (actual time=1.320..143.765 rows=17 loops=1)
              Buffers: shared hit=310886
              ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..21105.57 rows=102362 width=64) (actual time=0.008..13.189 rows=102325 loops=1)
                    Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
                    Buffers: shared hit=9959
              ->  Memoize  (cost=0.42..13.49 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=102325)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 72325  Misses: 30000  Evictions: 0  Overflows: 0  Memory Usage: 2345kB
                    Buffers: shared hit=300927
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..13.48 rows=1 width=32) (actual time=0.003..0.003 rows=0 loops=30000)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                          Filter: ((deleted_at IS NULL) AND ((SubPlan 1) = 2))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=300927
                          SubPlan 1
                            ->  Aggregate  (cost=12.87..12.88 rows=1 width=8) (actual time=0.002..0.002 rows=1 loops=30000)
                                  Buffers: shared hit=180927
                                  ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                        Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])) AND (note_id = n.id))
                                        Heap Fetches: 927
                                        Buffers: shared hit=180927
Planning:
  Buffers: shared hit=3
Planning Time: 0.203 ms
Execution Time: 143.814 ms
```

### hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t
         WHERE t.user_id = $1 AND t.tag_id = ANY($2::uuid[]) GROUP BY t.user_id, t.note_id HAVING count(*) = 2) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=827.70..827.70 rows=3 width=32) (actual time=0.639..0.641 rows=17 loops=1)
  Buffers: shared hit=468
  ->  Sort  (cost=827.70..827.70 rows=3 width=32) (actual time=0.639..0.640 rows=17 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=468
        ->  Nested Loop  (cost=804.67..827.67 rows=3 width=32) (actual time=0.573..0.634 rows=17 loops=1)
              Buffers: shared hit=468
              ->  Nested Loop  (cost=804.25..826.27 rows=1 width=48) (actual time=0.569..0.615 rows=6 loops=1)
                    Buffers: shared hit=444
                    ->  HashAggregate  (cost=803.84..809.40 rows=2 width=32) (actual time=0.564..0.599 rows=6 loops=1)
                          Group Key: t.note_id
                          Filter: (count(*) = 2)
                          Batches: 1  Memory Usage: 169kB
                          Rows Removed by Filter: 915
                          Buffers: shared hit=420
                          ->  Bitmap Heap Scan on note_tags t  (cost=29.41..801.61 rows=446 width=32) (actual time=0.086..0.387 rows=927 loops=1)
                                Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])))
                                Heap Blocks: exact=405
                                Buffers: shared hit=420
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.30 rows=446 width=0) (actual time=0.055..0.056 rows=927 loops=1)
                                      Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (tag_id = ANY ('{a38867eb-1b9e-44fb-9035-b930c742493a,556ead72-53ae-4d5d-818a-cb38628cfc48}'::uuid[])))
                                      Buffers: shared hit=15
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=6)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=24
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=3 width=64) (actual time=0.002..0.003 rows=3 loops=6)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=24
Planning:
  Buffers: shared hit=6
Planning Time: 0.286 ms
Execution Time: 0.663 ms
```

### hasAll – C: osobny EXISTS na każdy tag

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $2::uuid)
         AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $3::uuid) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1087.57..1087.58 rows=6 width=32) (actual time=0.396..0.399 rows=17 loops=1)
  Buffers: shared hit=654
  ->  Sort  (cost=1087.57..1087.58 rows=6 width=32) (actual time=0.396..0.398 rows=17 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=654
        ->  Nested Loop  (cost=555.17..1087.49 rows=6 width=32) (actual time=0.313..0.393 rows=17 loops=1)
              Buffers: shared hit=654
              ->  Nested Loop  (cost=554.75..1084.69 rows=2 width=64) (actual time=0.310..0.379 rows=6 loops=1)
                    Buffers: shared hit=630
                    ->  Hash Join  (cost=554.33..1077.06 rows=1 width=64) (actual time=0.307..0.367 rows=6 loops=1)
                          Hash Cond: (t.note_id = t_1.note_id)
                          Buffers: shared hit=606
                          ->  Bitmap Heap Scan on note_tags t  (cost=14.70..536.84 rows=223 width=32) (actual time=0.045..0.142 rows=454 loops=1)
                                Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (tag_id = 'a38867eb-1b9e-44fb-9035-b930c742493a'::uuid))
                                Heap Blocks: exact=285
                                Buffers: shared hit=293
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.65 rows=223 width=0) (actual time=0.025..0.025 rows=454 loops=1)
                                      Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (tag_id = 'a38867eb-1b9e-44fb-9035-b930c742493a'::uuid))
                                      Buffers: shared hit=8
                          ->  Hash  (cost=536.84..536.84 rows=223 width=32) (actual time=0.195..0.195 rows=473 loops=1)
                                Buckets: 1024  Batches: 1  Memory Usage: 38kB
                                Buffers: shared hit=313
                                ->  Bitmap Heap Scan on note_tags t_1  (cost=14.70..536.84 rows=223 width=32) (actual time=0.042..0.154 rows=473 loops=1)
                                      Recheck Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (tag_id = '556ead72-53ae-4d5d-818a-cb38628cfc48'::uuid))
                                      Heap Blocks: exact=306
                                      Buffers: shared hit=313
                                      ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.65 rows=223 width=0) (actual time=0.022..0.022 rows=473 loops=1)
                                            Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (tag_id = '556ead72-53ae-4d5d-818a-cb38628cfc48'::uuid))
                                            Buffers: shared hit=7
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..7.63 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=6)
                          Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=24
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=3 width=64) (actual time=0.002..0.002 rows=3 loops=6)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=24
Planning:
  Buffers: shared hit=5
Planning Time: 0.793 ms
Execution Time: 0.415 ms
```

### sort due – bez dodatkowego indeksu

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL ORDER BY c.due ASC, c.id ASC LIMIT 51
```

```
Limit  (cost=9383.28..9400.07 rows=51 width=24) (actual time=28.258..31.929 rows=51 loops=1)
  Buffers: shared hit=4244, temp read=354 written=461
  ->  Nested Loop  (cost=9383.28..43086.34 rows=102362 width=24) (actual time=28.257..31.925 rows=51 loops=1)
        Buffers: shared hit=4244, temp read=354 written=461
        ->  Gather Merge  (cost=9382.85..21304.60 rows=102362 width=56) (actual time=28.191..31.801 rows=51 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=4128, temp read=354 written=461
              ->  Sort  (cost=8382.83..8489.46 rows=42651 width=56) (actual time=19.251..19.274 rows=563 loops=3)
                    Sort Key: c.due, c.id
                    Sort Method: external merge  Disk: 3680kB
                    Buffers: shared hit=4128, temp read=354 written=461
                    Worker 0:  Sort Method: quicksort  Memory: 2017kB
                    Worker 1:  Sort Method: quicksort  Memory: 2713kB
                    ->  Parallel Seq Scan on cards c  (cost=0.00..5102.91 rows=42651 width=56) (actual time=0.009..10.330 rows=34108 loops=3)
                          Filter: ((deleted_at IS NULL) AND (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid))
                          Rows Removed by Filter: 34174
                          Buffers: shared hit=4036
        ->  Memoize  (cost=0.42..0.60 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 22  Misses: 29  Evictions: 0  Overflows: 0  Memory Usage: 5kB
              Buffers: shared hit=116
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=29)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=116
Planning:
  Buffers: shared hit=3
Planning Time: 0.165 ms
Execution Time: 32.221 ms
```

### sort due – z indeksem (user_id, due, id) WHERE deleted_at IS NULL

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL ORDER BY c.due ASC, c.id ASC LIMIT 51
```

```
Limit  (cost=0.84..21.33 rows=51 width=24) (actual time=0.049..0.109 rows=51 loops=1)
  Buffers: shared hit=125
  ->  Nested Loop  (cost=0.84..40978.73 rows=102027 width=24) (actual time=0.049..0.106 rows=51 loops=1)
        Buffers: shared hit=125
        ->  Index Scan using perf_exp_cards_due_idx on cards c  (cost=0.42..18894.62 rows=102027 width=56) (actual time=0.007..0.013 rows=51 loops=1)
              Index Cond: (user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid)
              Buffers: shared hit=9
        ->  Memoize  (cost=0.42..0.60 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 22  Misses: 29  Evictions: 0  Overflows: 0  Memory Usage: 5kB
              Buffers: shared hit=116
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=29)
                    Index Cond: ((user_id = 'e3dc0faa-656d-4311-92c6-62a53c409871'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=116
Planning:
  Buffers: shared hit=3
Planning Time: 0.132 ms
Execution Time: 0.122 ms
```

