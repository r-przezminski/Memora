# Faza 7g (skala ×10): pełne plany zapytań (plik generowany)

## getStudyCounts (bez filtra)

Przebiegi [ms]: 90.5, 84.8, 83.7, 83.1, 88.8

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.020..0.022 rows=1 loops=1)
  Buffers: shared read=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.014..0.015 rows=1 loops=1)
        Filter: (id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared read=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.004..0.005 rows=1 loops=1)
        Filter: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared read=1
Planning Time: 0.081 ms
Execution Time: 0.032 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=5534.60..5534.61 rows=1 width=8) (actual time=3.303..3.305 rows=1 loops=1)
  Buffers: shared hit=2 read=189
  ->  Hash Right Anti Join  (cost=4992.60..5506.90 rows=2770 width=6) (actual time=3.285..3.294 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=2 read=189
        ->  Seq Scan on review_voids v  (cost=0.00..459.55 rows=20075 width=32) (actual time=0.008..1.856 rows=20075 loops=1)
              Filter: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
              Rows Removed by Filter: 1969
              Buffers: shared read=184
        ->  Hash  (cost=4957.65..4957.65 rows=2796 width=38) (actual time=0.055..0.056 rows=60 loops=1)
              Buckets: 4096  Batches: 1  Memory Usage: 37kB
              Buffers: shared hit=2 read=5
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.43..4957.65 rows=2796 width=38) (actual time=0.027..0.045 rows=60 loops=1)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=2 read=5
Planning Time: 0.150 ms
Execution Time: 3.325 ms
```

### Zapytanie #3

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'new' limit $3) as "q"
```

```
Aggregate  (cost=10.77..10.78 rows=1 width=4) (actual time=0.189..0.190 rows=1 loops=1)
  Buffers: shared hit=36 read=2
  ->  Limit  (cost=0.43..10.60 rows=14 width=4) (actual time=0.150..0.187 rows=14 loops=1)
        Buffers: shared hit=36 read=2
        ->  Nested Loop  (cost=0.43..213945.94 rows=294722 width=4) (actual time=0.149..0.184 rows=14 loops=1)
              Buffers: shared hit=36 read=2
              ->  Seq Scan on cards c  (cost=0.00..41747.25 rows=294722 width=32) (actual time=0.008..0.017 rows=14 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:33.094+00'::timestamp with time zone)) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (state = 'new'::text))
                    Rows Removed by Filter: 38
                    Buffers: shared hit=2
              ->  Memoize  (cost=0.43..0.74 rows=1 width=32) (actual time=0.012..0.012 rows=1 loops=14)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 5  Misses: 9  Evictions: 0  Overflows: 0  Memory Usage: 2kB
                    Buffers: shared hit=34 read=2
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.73 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=9)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=34 read=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.247 ms
Execution Time: 0.214 ms
```

### Zapytanie #4

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz limit $4) as "q"
```

```
Aggregate  (cost=111.90..111.92 rows=1 width=4) (actual time=0.728..0.729 rows=1 loops=1)
  Buffers: shared hit=408 read=59
  ->  Limit  (cost=0.43..110.08 rows=146 width=4) (actual time=0.120..0.714 rows=146 loops=1)
        Buffers: shared hit=408 read=59
        ->  Nested Loop  (cost=0.43..213382.02 rows=284132 width=4) (actual time=0.120..0.702 rows=146 loops=1)
              Buffers: shared hit=408 read=59
              ->  Seq Scan on cards c  (cost=0.00..44552.86 rows=284132 width=32) (actual time=0.007..0.264 rows=146 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:33.094+00'::timestamp with time zone)) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (state = 'review'::text))
                    Rows Removed by Filter: 1242
                    Buffers: shared hit=11 read=32
              ->  Memoize  (cost=0.43..0.75 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=146)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 40  Misses: 106  Evictions: 0  Overflows: 0  Memory Usage: 15kB
                    Buffers: shared hit=397 read=27
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.74 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=106)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=397 read=27
Planning:
  Buffers: shared hit=3
Planning Time: 0.248 ms
Execution Time: 0.753 ms
```

### Zapytanie #5

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz) as "q"
```

```
Finalize Aggregate  (cost=47153.77..47153.78 rows=1 width=4) (actual time=81.040..85.488 rows=1 loops=1)
  Buffers: shared hit=181 read=37176
  ->  Gather  (cost=47153.55..47153.76 rows=2 width=8) (actual time=80.734..85.481 rows=3 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=181 read=37176
        ->  Partial Aggregate  (cost=46153.55..46153.56 rows=1 width=8) (actual time=69.756..69.758 rows=1 loops=3)
              Buffers: shared hit=181 read=37176
              ->  Parallel Hash Join  (cost=24315.21..46131.39 rows=8863 width=0) (actual time=32.430..69.088 rows=13515 loops=3)
                    Hash Cond: (n.id = c.note_id)
                    Buffers: shared hit=181 read=37176
                    ->  Parallel Seq Scan on notes n  (cost=0.00..20998.75 rows=125400 width=32) (actual time=0.029..23.018 rows=100000 loops=3)
                          Filter: ((deleted_at IS NULL) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid))
                          Rows Removed by Filter: 10000
                          Buffers: shared hit=43 read=19237
                    ->  Parallel Hash  (cost=24204.43..24204.43 rows=8863 width=32) (actual time=32.232..32.233 rows=13515 loops=3)
                          Buckets: 65536 (originally 32768)  Batches: 1 (originally 1)  Memory Usage: 3360kB
                          Buffers: shared hit=70 read=17939
                          ->  Parallel Bitmap Heap Scan on cards c  (cost=1272.36..24204.43 rows=8863 width=32) (actual time=2.869..27.656 rows=13515 loops=3)
                                Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (due <= '2026-12-13 23:09:33.094+00'::timestamp with time zone) AND (deleted_at IS NULL) AND (suspended_at IS NULL) AND (state = ANY ('{learning,relearning}'::text[])))
                                Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:33.094+00'::timestamp with time zone))
                                Heap Blocks: exact=8667
                                Buffers: shared hit=70 read=17939
                                ->  Bitmap Index Scan on cards_learning_due_idx  (cost=0.00..1267.05 rows=21463 width=0) (actual time=5.850..5.850 rows=40546 loops=1)
                                      Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (due <= '2026-12-13 23:09:33.094+00'::timestamp with time zone))
                                      Buffers: shared read=517
Planning:
  Buffers: shared hit=3
Planning Time: 0.254 ms
Execution Time: 85.517 ms
```

## getStudyBatch 30 kart (bez filtra)

Przebiegi [ms]: 7.7, 7.7, 7.9, 8.0, 7.4

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.008..0.009 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.005..0.006 rows=1 loops=1)
        Filter: (id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.002..0.002 rows=1 loops=1)
        Filter: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.045 ms
Execution Time: 0.017 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=5534.60..5534.61 rows=1 width=8) (actual time=2.932..2.933 rows=1 loops=1)
  Buffers: shared hit=191
  ->  Hash Right Anti Join  (cost=4992.60..5506.90 rows=2770 width=6) (actual time=2.915..2.924 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=191
        ->  Seq Scan on review_voids v  (cost=0.00..459.55 rows=20075 width=32) (actual time=0.005..1.560 rows=20075 loops=1)
              Filter: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
              Rows Removed by Filter: 1969
              Buffers: shared hit=184
        ->  Hash  (cost=4957.65..4957.65 rows=2796 width=38) (actual time=0.035..0.035 rows=60 loops=1)
              Buckets: 4096  Batches: 1  Memory Usage: 37kB
              Buffers: shared hit=7
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.43..4957.65 rows=2796 width=38) (actual time=0.013..0.025 rows=60 loops=1)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=7
Planning Time: 0.126 ms
Execution Time: 2.951 ms
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=0.85..135.76 rows=30 width=301) (actual time=0.045..0.187 rows=30 loops=1)
  Buffers: shared hit=152
  ->  Nested Loop  (cost=0.85..95656.73 rows=21271 width=301) (actual time=0.044..0.184 rows=30 loops=1)
        Buffers: shared hit=152
        ->  Index Scan using cards_learning_due_idx on cards c  (cost=0.41..27062.46 rows=21271 width=64) (actual time=0.011..0.047 rows=30 loops=1)
              Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (due <= '2026-12-13 23:09:33.852+00'::timestamp with time zone))
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:33.852+00'::timestamp with time zone))
              Buffers: shared hit=32
        ->  Memoize  (cost=0.43..3.41 rows=1 width=285) (actual time=0.004..0.004 rows=1 loops=30)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 30  Evictions: 0  Overflows: 0  Memory Usage: 11kB
              Buffers: shared hit=120
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..3.40 rows=1 width=285) (actual time=0.003..0.003 rows=1 loops=30)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=120
Planning:
  Buffers: shared hit=3
Planning Time: 0.240 ms
Execution Time: 0.205 ms
```

### Zapytanie #4

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=0.86..28.49 rows=30 width=301) (actual time=0.043..0.203 rows=30 loops=1)
  Buffers: shared hit=153
  ->  Nested Loop  (cost=0.86..261754.82 rows=284132 width=301) (actual time=0.042..0.200 rows=30 loops=1)
        Buffers: shared hit=153
        ->  Index Scan using cards_review_due_idx on cards c  (cost=0.42..58930.71 rows=284132 width=64) (actual time=0.010..0.038 rows=30 loops=1)
              Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:33.852+00'::timestamp with time zone))
              Buffers: shared hit=33
        ->  Memoize  (cost=0.43..0.75 rows=1 width=285) (actual time=0.005..0.005 rows=1 loops=30)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 30  Evictions: 0  Overflows: 0  Memory Usage: 10kB
              Buffers: shared hit=120
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.74 rows=1 width=285) (actual time=0.004..0.004 rows=1 loops=30)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=120
Planning:
  Buffers: shared hit=3
Planning Time: 0.221 ms
Execution Time: 0.219 ms
```

### Zapytanie #5

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and "c"."state" = $3 order by "c"."note_id" asc, "c"."ord" asc limit $4
```

```
Limit  (cost=0.85..13.64 rows=14 width=301) (actual time=0.042..0.068 rows=14 loops=1)
  Buffers: shared hit=36
  ->  Nested Loop  (cost=0.85..269171.61 rows=294722 width=301) (actual time=0.041..0.066 rows=14 loops=1)
        Buffers: shared hit=36
        ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.42..61874.38 rows=294722 width=64) (actual time=0.010..0.014 rows=14 loops=1)
              Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:33.852+00'::timestamp with time zone))
              Buffers: shared hit=4
        ->  Memoize  (cost=0.43..0.74 rows=1 width=285) (actual time=0.003..0.003 rows=1 loops=14)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 6  Misses: 8  Evictions: 0  Overflows: 0  Memory Usage: 3kB
              Buffers: shared hit=32
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.73 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=8)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=32
Planning:
  Buffers: shared hit=3
Planning Time: 0.203 ms
Execution Time: 0.082 ms
```

## getStudyBatch 30 kart, filtr: folder z podfolderami

Przebiegi [ms]: 28.7, 28.6, 28.0, 28.6, 28.7

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.005..0.005 rows=1 loops=1)
        Filter: (id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.048 ms
Execution Time: 0.016 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=5534.60..5534.61 rows=1 width=8) (actual time=2.687..2.688 rows=1 loops=1)
  Buffers: shared hit=191
  ->  Hash Right Anti Join  (cost=4992.60..5506.90 rows=2770 width=6) (actual time=2.671..2.679 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=191
        ->  Seq Scan on review_voids v  (cost=0.00..459.55 rows=20075 width=32) (actual time=0.004..1.414 rows=20075 loops=1)
              Filter: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
              Rows Removed by Filter: 1969
              Buffers: shared hit=184
        ->  Hash  (cost=4957.65..4957.65 rows=2796 width=38) (actual time=0.034..0.034 rows=60 loops=1)
              Buckets: 4096  Batches: 1  Memory Usage: 37kB
              Buffers: shared hit=7
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.43..4957.65 rows=2796 width=38) (actual time=0.013..0.025 rows=60 loops=1)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (reviewed_at >= '2026-12-13 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=7
Planning Time: 0.118 ms
Execution Time: 2.708 ms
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
Limit  (cost=1005.30..5017.50 rows=30 width=301) (actual time=15.399..19.711 rows=30 loops=1)
  Buffers: shared hit=2685 read=34
  ->  Nested Loop Semi Join  (cost=1005.30..65601.65 rows=483 width=301) (actual time=15.398..19.708 rows=30 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 9962
        Buffers: shared hit=2685 read=34
        ->  Gather Merge  (cost=1000.86..60473.31 rows=21271 width=333) (actual time=15.259..18.857 rows=337 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=2681 read=34
              ->  Nested Loop  (cost=0.84..57018.08 rows=8863 width=333) (actual time=0.044..1.107 rows=183 loops=3)
                    Buffers: shared hit=2681 read=34
                    ->  Parallel Index Scan using cards_learning_due_idx on cards c  (cost=0.41..26905.96 rows=8863 width=64) (actual time=0.025..0.352 rows=183 loops=3)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (due <= '2026-12-13 23:09:34.067+00'::timestamp with time zone))
                          Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:34.067+00'::timestamp with time zone))
                          Buffers: shared hit=507 read=14
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..3.40 rows=1 width=301) (actual time=0.004..0.004 rows=1 loops=548)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=2174 read=20
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=337)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.022..0.028 rows=31 loops=1)
                    Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.015..0.016 rows=31 loops=1)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.408 ms
Execution Time: 19.740 ms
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
Limit  (cost=5.30..1542.60 rows=30 width=301) (actual time=0.126..1.795 rows=30 loops=1)
  Buffers: shared hit=1278
  ->  Nested Loop Semi Join  (cost=5.30..330677.88 rows=6453 width=301) (actual time=0.125..1.791 rows=30 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 7365
        Buffers: shared hit=1278
        ->  Nested Loop  (cost=0.86..262462.89 rows=284132 width=333) (actual time=0.044..1.150 rows=254 loops=1)
              Buffers: shared hit=1274
              ->  Index Scan using cards_review_due_idx on cards c  (cost=0.42..58930.71 rows=284132 width=64) (actual time=0.011..0.220 rows=254 loops=1)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:34.067+00'::timestamp with time zone))
                    Buffers: shared hit=258
              ->  Memoize  (cost=0.43..0.75 rows=1 width=301) (actual time=0.003..0.003 rows=1 loops=254)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 0  Misses: 254  Evictions: 0  Overflows: 0  Memory Usage: 88kB
                    Buffers: shared hit=1016
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.74 rows=1 width=301) (actual time=0.003..0.003 rows=1 loops=254)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1016
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=29 loops=254)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.012..0.016 rows=31 loops=1)
                    Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.006..0.007 rows=31 loops=1)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.432 ms
Execution Time: 1.820 ms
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
Limit  (cost=289.97..692.47 rows=14 width=301) (actual time=0.162..0.564 rows=14 loops=1)
  Buffers: shared hit=37
  ->  Nested Loop Semi Join  (cost=289.97..192739.15 rows=6694 width=301) (actual time=0.161..0.563 rows=14 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 4955
        Buffers: shared hit=37
        ->  Merge Join  (cost=285.53..121982.57 rows=294722 width=333) (actual time=0.018..0.140 rows=165 loops=1)
              Merge Cond: (c.note_id = n.id)
              Buffers: shared hit=33
              ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.42..61874.38 rows=294722 width=64) (actual time=0.010..0.055 rows=165 loops=1)
                    Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-13 22:49:34.067+00'::timestamp with time zone))
                    Rows Removed by Filter: 7
                    Buffers: shared hit=18
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..56216.00 rows=300960 width=301) (actual time=0.006..0.050 rows=181 loops=1)
                    Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=15
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=165)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.008..0.012 rows=31 loops=1)
                    Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.005 rows=31 loops=1)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.359 ms
Execution Time: 0.582 ms
```

## listCards: folder + tagi (hasAny) + tekst, strona 1 (50)

Przebiegi [ms]: 39.3, 30.0, 24.6, 24.6, 24.3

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
Limit  (cost=13036.33..13036.45 rows=51 width=368) (actual time=23.315..23.323 rows=51 loops=1)
  Buffers: shared hit=27547
  ->  Sort  (cost=13036.33..13036.83 rows=203 width=368) (actual time=23.313..23.319 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 72kB
        Buffers: shared hit=27547
        ->  Nested Loop  (cost=1384.72..13029.55 rows=203 width=368) (actual time=1.873..23.069 rows=703 loops=1)
              Buffers: shared hit=27547
              ->  Hash Semi Join  (cost=1384.29..12909.51 rows=60 width=288) (actual time=1.859..21.787 rows=238 loops=1)
                    Hash Cond: (n.id = t2.note_id)
                    Buffers: shared hit=26585
                    ->  Nested Loop  (cost=23.77..11541.90 rows=2417 width=272) (actual time=0.033..18.777 rows=8473 loops=1)
                          Buffers: shared hit=26477
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.025..0.038 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.014..0.018 rows=31 loops=1)
                                      Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.009..0.009 rows=31 loops=1)
                                            Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.42..718.36 rows=154 width=256) (actual time=0.006..0.586 rows=273 loops=31)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 598
                                Buffers: shared hit=26473
                    ->  Hash  (cost=1258.79..1258.79 rows=8138 width=32) (actual time=1.798..1.798 rows=9095 loops=1)
                          Buckets: 16384 (originally 8192)  Batches: 1 (originally 1)  Memory Usage: 697kB
                          Buffers: shared hit=108
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t2  (cost=0.42..1258.79 rows=8138 width=32) (actual time=0.012..0.897 rows=9095 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,59a7ae91-fc3c-4cad-b11f-8a5e47264643}'::uuid[])))
                                Heap Fetches: 0
                                Buffers: shared hit=108
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.91 rows=7 width=128) (actual time=0.003..0.003 rows=3 loops=238)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=962
Planning:
  Buffers: shared hit=3
Planning Time: 0.789 ms
Execution Time: 23.365 ms
```

## listCards: folder + tagi + tekst, strona 2 (kursor)

Przebiegi [ms]: 27.0, 22.9, 23.9, 23.0, 23.8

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
Limit  (cost=13038.11..13038.24 rows=51 width=368) (actual time=20.828..20.835 rows=51 loops=1)
  Buffers: shared hit=27547
  ->  Sort  (cost=13038.11..13038.57 rows=183 width=368) (actual time=20.827..20.831 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 71kB
        Buffers: shared hit=27547
        ->  Nested Loop  (cost=1384.72..13032.00 rows=183 width=368) (actual time=1.635..20.626 rows=653 loops=1)
              Buffers: shared hit=27547
              ->  Hash Semi Join  (cost=1384.29..12909.51 rows=60 width=288) (actual time=1.624..19.483 rows=238 loops=1)
                    Hash Cond: (n.id = t2.note_id)
                    Buffers: shared hit=26585
                    ->  Nested Loop  (cost=23.77..11541.90 rows=2417 width=272) (actual time=0.033..16.916 rows=8473 loops=1)
                          Buffers: shared hit=26477
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.026..0.038 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.014..0.018 rows=31 loops=1)
                                      Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.010..0.010 rows=31 loops=1)
                                            Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.42..718.36 rows=154 width=256) (actual time=0.006..0.528 rows=273 loops=31)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 598
                                Buffers: shared hit=26473
                    ->  Hash  (cost=1258.79..1258.79 rows=8138 width=32) (actual time=1.563..1.563 rows=9095 loops=1)
                          Buckets: 16384 (originally 8192)  Batches: 1 (originally 1)  Memory Usage: 697kB
                          Buffers: shared hit=108
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t2  (cost=0.42..1258.79 rows=8138 width=32) (actual time=0.012..0.779 rows=9095 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,59a7ae91-fc3c-4cad-b11f-8a5e47264643}'::uuid[])))
                                Heap Fetches: 0
                                Buffers: shared hit=108
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.97 rows=6 width=128) (actual time=0.003..0.003 rows=3 loops=238)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND ((due > '2026-04-13 15:57:09.568141+00'::timestamp with time zone) OR ((due = '2026-04-13 15:57:09.568141+00'::timestamp with time zone) AND (id > '019d878f-9e40-79c5-8fa7-8086248536cf'::uuid))))
                    Rows Removed by Filter: 0
                    Buffers: shared hit=962
Planning:
  Buffers: shared hit=3
Planning Time: 0.726 ms
Execution Time: 20.877 ms
```

## listCards: tagi hasAll (2 tagi)

Przebiegi [ms]: 5.3, 4.9, 4.9, 4.5, 4.7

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
Limit  (cost=1782.69..1782.82 rows=51 width=368) (actual time=2.878..2.883 rows=51 loops=1)
  Buffers: shared hit=502
  ->  Sort  (cost=1782.69..1783.00 rows=124 width=368) (actual time=2.878..2.880 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: top-N heapsort  Memory: 65kB
        Buffers: shared hit=502
        ->  Nested Loop  (cost=1300.33..1778.55 rows=124 width=368) (actual time=2.037..2.823 rows=128 loops=1)
              Buffers: shared hit=502
              ->  Nested Loop  (cost=1299.90..1737.85 rows=36 width=272) (actual time=2.029..2.607 rows=49 loops=1)
                    Buffers: shared hit=304
                    ->  HashAggregate  (cost=1299.48..1400.14 rows=40 width=32) (actual time=2.023..2.484 rows=49 loops=1)
                          Group Key: t1.note_id
                          Filter: (count(*) = '2'::bigint)
                          Batches: 1  Memory Usage: 1425kB
                          Rows Removed by Filter: 8997
                          Buffers: shared hit=108
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t1  (cost=0.42..1258.79 rows=8138 width=32) (actual time=0.011..0.718 rows=9095 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,59a7ae91-fc3c-4cad-b11f-8a5e47264643}'::uuid[])))
                                Heap Fetches: 0
                                Buffers: shared hit=108
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..8.44 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=49)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = t1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=196
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.04 rows=7 width=128) (actual time=0.002..0.003 rows=3 loops=49)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=198
Planning:
  Buffers: shared hit=6
Planning Time: 0.317 ms
Execution Time: 2.917 ms
```

## listCards: relacja source (typ diagram)

Przebiegi [ms]: 2.8, 2.7, 3.1, 2.9, 3.1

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
Limit  (cost=5.76..235.91 rows=51 width=368) (actual time=1.484..1.734 rows=51 loops=1)
  Buffers: shared hit=2055
  ->  Incremental Sort  (cost=5.76..665309.32 rows=147429 width=368) (actual time=1.483..1.731 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 44kB  Peak Memory: 44kB
        Buffers: shared hit=2055
        ->  Nested Loop  (cost=1.28..658675.02 rows=147429 width=368) (actual time=0.151..1.700 rows=58 loops=1)
              Buffers: shared hit=2055
              ->  Nested Loop  (cost=0.86..619890.51 rows=1022812 width=352) (actual time=0.032..1.194 rows=1353 loops=1)
                    Buffers: shared hit=1603
                    ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.43..117548.70 rows=1022812 width=128) (actual time=0.005..0.160 rows=1353 loops=1)
                          Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                          Buffers: shared hit=123
                    ->  Memoize  (cost=0.43..0.54 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=1353)
                          Cache Key: c.note_id
                          Cache Mode: logical
                          Hits: 983  Misses: 370  Evictions: 0  Overflows: 0  Memory Usage: 130kB
                          Buffers: shared hit=1480
                          ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.53 rows=1 width=256) (actual time=0.001..0.001 rows=1 loops=370)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=1480
              ->  Memoize  (cost=0.42..0.50 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=1353)
                    Cache Key: n.source_resource_id
                    Cache Mode: logical
                    Hits: 1239  Misses: 114  Evictions: 0  Overflows: 0  Memory Usage: 10kB
                    Buffers: shared hit=452
                    ->  Index Scan using resources_pkey on resources r1  (cost=0.41..0.49 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=114)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = n.source_resource_id))
                          Filter: ((deleted_at IS NULL) AND (type = ANY ('{diagram}'::text[])))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=452
Planning:
  Buffers: shared hit=8
Planning Time: 0.330 ms
Execution Time: 1.755 ms
```

## listCards: sam tekst, słowo rzadkie

Przebiegi [ms]: 1.6, 1.5, 1.5, 1.5, 1.4

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "n"."search_text" LIKE '%' || f_norm($2::text) || '%' order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=2288.52..2288.65 rows=51 width=368) (actual time=0.701..0.701 rows=0 loops=1)
  Buffers: shared hit=235
  ->  Sort  (cost=2288.52..2288.78 rows=102 width=368) (actual time=0.700..0.701 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=235
        ->  Nested Loop  (cost=1594.01..2285.12 rows=102 width=368) (actual time=0.699..0.700 rows=0 loops=1)
              Buffers: shared hit=235
              ->  Bitmap Heap Scan on notes n  (cost=1593.58..1710.48 rows=30 width=256) (actual time=0.699..0.699 rows=0 loops=1)
                    Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%xylofon%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=235
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1593.58 rows=30 width=0) (actual time=0.697..0.698 rows=0 loops=1)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%xylofon%'::text))
                          Buffers: shared hit=235
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..19.07 rows=7 width=128) (never executed)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.199 ms
Execution Time: 0.715 ms
```

## listCards: bez filtra, sort due asc

Przebiegi [ms]: 1.3, 1.3, 1.2, 1.2, 1.1

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE order by "c"."due" asc, "c"."id" asc limit $2
```

```
Limit  (cost=0.86..31.67 rows=51 width=368) (actual time=0.033..0.145 rows=51 loops=1)
  Buffers: shared hit=109
  ->  Nested Loop  (cost=0.86..617948.57 rows=1022812 width=368) (actual time=0.033..0.142 rows=51 loops=1)
        Buffers: shared hit=109
        ->  Index Scan using cards_due_idx on cards c  (cost=0.43..110492.70 rows=1022812 width=128) (actual time=0.005..0.013 rows=51 loops=1)
              Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
              Buffers: shared hit=9
        ->  Memoize  (cost=0.43..0.54 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 26  Misses: 25  Evictions: 0  Overflows: 0  Memory Usage: 9kB
              Buffers: shared hit=100
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.53 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=25)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=100
Planning:
  Buffers: shared hit=3
Planning Time: 0.120 ms
Execution Time: 0.162 ms
```

## listCards: lapses >= 5, sort lapses desc + due

Przebiegi [ms]: 1.6, 1.6, 1.4, 1.5, 1.3

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", "n"."fields", ("c"."lapses")::text as "__k0", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k1" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."lapses" >= $2::int4 order by "c"."lapses" desc, "c"."due" asc, "c"."id" asc limit $3
```

```
Limit  (cost=0.86..49.44 rows=51 width=400) (actual time=0.037..0.195 rows=51 loops=1)
  Buffers: shared hit=258
  ->  Nested Loop  (cost=0.86..259276.28 rows=272170 width=400) (actual time=0.037..0.191 rows=51 loops=1)
        Buffers: shared hit=258
        ->  Index Scan using cards_lapses_idx on cards c  (cost=0.43..60338.64 rows=272170 width=128) (actual time=0.008..0.023 rows=51 loops=1)
              Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (lapses >= 5))
              Buffers: shared hit=54
        ->  Memoize  (cost=0.43..0.77 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 51  Evictions: 0  Overflows: 0  Memory Usage: 18kB
              Buffers: shared hit=204
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..0.76 rows=1 width=256) (actual time=0.002..0.002 rows=1 loops=51)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=204
Planning:
  Buffers: shared hit=3
Planning Time: 0.137 ms
Execution Time: 0.211 ms
```

## countByFilter: folder + tagi + tekst (cap 1000)

Przebiegi [ms]: 31.2, 23.4, 23.0, 22.9, 23.1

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
Aggregate  (cost=13031.08..13031.09 rows=1 width=4) (actual time=21.585..21.588 rows=1 loops=1)
  Buffers: shared hit=27547
  ->  Limit  (cost=1384.72..13028.54 rows=203 width=4) (actual time=1.808..21.548 rows=703 loops=1)
        Buffers: shared hit=27547
        ->  Nested Loop  (cost=1384.72..13028.54 rows=203 width=4) (actual time=1.808..21.508 rows=703 loops=1)
              Buffers: shared hit=27547
              ->  Hash Semi Join  (cost=1384.29..12909.51 rows=60 width=64) (actual time=1.801..20.635 rows=238 loops=1)
                    Hash Cond: (n.id = t2.note_id)
                    Buffers: shared hit=26585
                    ->  Nested Loop  (cost=23.77..11541.90 rows=2417 width=48) (actual time=0.031..17.864 rows=8473 loops=1)
                          Buffers: shared hit=26477
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.024..0.037 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.012..0.017 rows=31 loops=1)
                                      Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.008..0.008 rows=31 loops=1)
                                            Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (ancestor_id = ANY ('{4f5c5cee-6d70-49cd-9583-ef64f8a2f5bd}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.42..718.36 rows=154 width=48) (actual time=0.006..0.559 rows=273 loops=31)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 598
                                Buffers: shared hit=26473
                    ->  Hash  (cost=1258.79..1258.79 rows=8138 width=32) (actual time=1.745..1.745 rows=9095 loops=1)
                          Buckets: 16384 (originally 8192)  Batches: 1 (originally 1)  Memory Usage: 697kB
                          Buffers: shared hit=108
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t2  (cost=0.42..1258.79 rows=8138 width=32) (actual time=0.010..0.860 rows=9095 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,59a7ae91-fc3c-4cad-b11f-8a5e47264643}'::uuid[])))
                                Heap Fetches: 0
                                Buffers: shared hit=108
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.91 rows=7 width=32) (actual time=0.003..0.003 rows=3 loops=238)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=962
Planning:
  Buffers: shared hit=3
Planning Time: 0.676 ms
Execution Time: 21.630 ms
```

## countByFilter: wszystkie karty (cap 1000 → 1000+)

Przebiegi [ms]: 7.1, 2.1, 1.6, 1.6, 1.8

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE limit $2) as "matched"
```

```
Aggregate  (cost=363.82..363.83 rows=1 width=4) (actual time=0.961..0.963 rows=1 loops=1)
  Buffers: shared hit=1130 read=39
  ->  Limit  (cost=0.43..351.30 rows=1001 width=4) (actual time=0.010..0.914 rows=1001 loops=1)
        Buffers: shared hit=1130 read=39
        ->  Nested Loop  (cost=0.43..358523.00 rows=1022812 width=4) (actual time=0.010..0.864 rows=1001 loops=1)
              Buffers: shared hit=1130 read=39
              ->  Seq Scan on notes n  (cost=0.00..23405.00 rows=300960 width=32) (actual time=0.004..0.077 rows=285 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid))
                    Buffers: shared hit=8 read=10
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.04 rows=7 width=32) (actual time=0.002..0.002 rows=4 loops=285)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=1122 read=29
Planning:
  Buffers: shared hit=3
Planning Time: 0.124 ms
Execution Time: 0.989 ms
```

## countByFilter: tagi hasAll

Przebiegi [ms]: 4.1, 4.4, 3.9, 3.6, 4.1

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
Aggregate  (cost=1741.38..1741.39 rows=1 width=4) (actual time=3.545..3.546 rows=1 loops=1)
  Buffers: shared hit=664
  ->  Limit  (cost=1273.78..1739.87 rows=121 width=4) (actual time=2.544..3.530 rows=264 loops=1)
        Buffers: shared hit=664
        ->  Nested Loop  (cost=1273.78..1739.87 rows=121 width=4) (actual time=2.543..3.515 rows=264 loops=1)
              Buffers: shared hit=664
              ->  Nested Loop  (cost=1273.35..1699.78 rows=36 width=48) (actual time=2.538..3.263 rows=69 loops=1)
                    Buffers: shared hit=382
                    ->  HashAggregate  (cost=1272.93..1370.52 rows=39 width=32) (actual time=2.529..3.082 rows=69 loops=1)
                          Group Key: t1.note_id
                          Filter: (count(*) = '2'::bigint)
                          Batches: 1  Memory Usage: 1425kB
                          Rows Removed by Filter: 8894
                          Buffers: shared hit=106
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t1  (cost=0.42..1233.50 rows=7886 width=32) (actual time=0.006..0.846 rows=9032 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,cb022d78-c2d8-43ec-b95b-15b2b2f31577}'::uuid[])))
                                Heap Fetches: 1
                                Buffers: shared hit=106
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..8.44 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=69)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = t1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=276
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.04 rows=7 width=32) (actual time=0.003..0.003 rows=4 loops=69)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=282
Planning:
  Buffers: shared hit=6
Planning Time: 0.274 ms
Execution Time: 3.577 ms
```

## listResources: tekst (tytuł/treść/wyciągi)

Przebiegi [ms]: 34.8, 36.1, 41.3, 36.5, 35.2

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
Limit  (cost=11.85..1875.57 rows=51 width=346) (actual time=33.718..33.949 rows=51 loops=1)
  Buffers: shared hit=1542
  ->  Result  (cost=11.85..830318.29 rows=22721 width=346) (actual time=33.717..33.944 rows=51 loops=1)
        Buffers: shared hit=1542
        ->  Incremental Sort  (cost=11.85..260532.41 rows=22721 width=266) (actual time=33.699..33.741 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=1262
              ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.41..259509.97 rows=22721 width=266) (actual time=33.618..33.711 rows=52 loops=1)
                    Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                    Filter: ((search_text ~~ '%fotosynteza%'::text) OR (ANY ((user_id = (hashed SubPlan 5).col1) AND (id = (hashed SubPlan 5).col2))))
                    Rows Removed by Filter: 38
                    Buffers: shared hit=1262
                    SubPlan 5
                      ->  Bitmap Heap Scan on resource_extracts e1  (cost=531.68..535.69 rows=1 width=32) (actual time=1.572..32.400 rows=6708 loops=1)
                            Recheck Cond: (search_text ~~ '%fotosynteza%'::text)
                            Heap Blocks: exact=1119
                            Buffers: shared hit=1245
                            ->  Bitmap Index Scan on resource_extracts_search_idx  (cost=0.00..531.68 rows=1 width=0) (actual time=1.465..1.465 rows=6708 loops=1)
                                  Index Cond: (search_text ~~ '%fotosynteza%'::text)
                                  Buffers: shared hit=126
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.001..0.001 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=54
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.31 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=54
        SubPlan 3
          ->  Aggregate  (cost=8.44..8.45 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=51)
                Buffers: shared hit=172
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.41..8.43 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 18
                      Buffers: shared hit=172
Planning:
  Buffers: shared hit=5
Planning Time: 0.396 ms
Execution Time: 33.986 ms
```

## listResources: hasDueCards

Przebiegi [ms]: 2.4, 1.9, 2.1, 2.1, 2.2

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
Limit  (cost=7.57..1609.94 rows=51 width=346) (actual time=0.364..0.706 rows=51 loops=1)
  Buffers: shared hit=1291
  ->  Result  (cost=7.57..726386.96 rows=23119 width=346) (actual time=0.364..0.702 rows=51 loops=1)
        Buffers: shared hit=1291
        ->  Incremental Sort  (cost=7.57..146620.24 rows=23119 width=266) (actual time=0.354..0.554 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=1053
              ->  Nested Loop Semi Join  (cost=1.26..145579.88 rows=23119 width=266) (actual time=0.021..0.532 rows=52 loops=1)
                    Buffers: shared hit=1053
                    ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.41..10189.33 rows=29991 width=207) (actual time=0.004..0.017 rows=83 loops=1)
                          Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                          Buffers: shared hit=16
                    ->  Nested Loop  (cost=0.84..7.33 rows=4 width=32) (actual time=0.006..0.006 rows=1 loops=83)
                          Buffers: shared hit=1037
                          ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.42..2.93 rows=4 width=48) (actual time=0.001..0.002 rows=2 loops=83)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (source_resource_id = r.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=406
                          ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.43..1.08 rows=2 width=32) (actual time=0.002..0.002 rows=0 loops=157)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n2.id))
                                Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text) AND (due < '2026-12-14 03:00:00+00'::timestamp with time zone))
                                Rows Removed by Filter: 2
                                Buffers: shared hit=631
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=33
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.31 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=33
        SubPlan 3
          ->  Aggregate  (cost=8.44..8.45 rows=1 width=32) (actual time=0.001..0.002 rows=1 loops=51)
                Buffers: shared hit=172
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.41..8.43 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 18
                      Buffers: shared hit=172
Planning:
  Buffers: shared hit=5
Planning Time: 0.336 ms
Execution Time: 0.739 ms
```

## listResources: diagramy bez fiszek (cards noneMatch)

Przebiegi [ms]: 8.0, 7.4, 7.6, 7.6, 7.4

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
Limit  (cost=34.23..2994.80 rows=51 width=346) (actual time=3.147..5.808 rows=51 loops=1)
  Buffers: shared hit=9383
  ->  Result  (cost=34.23..57562.24 rows=991 width=346) (actual time=3.146..5.804 rows=51 loops=1)
        Buffers: shared hit=9383
        ->  Incremental Sort  (cost=34.23..32710.44 rows=991 width=266) (actual time=3.130..5.659 rows=51 loops=1)
              Sort Key: r.created_at DESC, r.id
              Presorted Key: r.created_at
              Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
              Buffers: shared hit=9229
              ->  Nested Loop Anti Join  (cost=1.26..32665.85 rows=991 width=266) (actual time=0.167..5.631 rows=52 loops=1)
                    Buffers: shared hit=9229
                    ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.41..10226.82 rows=4323 width=207) (actual time=0.008..1.475 rows=1045 loops=1)
                          Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                          Filter: (type = ANY ('{diagram}'::text[]))
                          Rows Removed by Filter: 6152
                          Buffers: shared hit=1129
                    ->  Nested Loop  (cost=0.84..12.19 rows=10 width=32) (actual time=0.004..0.004 rows=1 loops=1045)
                          Buffers: shared hit=8100
                          ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.42..7.68 rows=4 width=48) (actual time=0.001..0.001 rows=1 loops=1045)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (source_resource_id = r.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=4128
                          ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.43..1.08 rows=5 width=32) (actual time=0.002..0.002 rows=1 loops=993)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n2.id))
                                Filter: ((deleted_at IS NULL) AND (state = ANY ('{new,learning,review,relearning}'::text[])))
                                Buffers: shared hit=3972
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.31 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
        SubPlan 3
          ->  Aggregate  (cost=8.44..8.45 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=51)
                Buffers: shared hit=154
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.41..8.43 rows=1 width=16) (actual time=0.001..0.001 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 0
                      Buffers: shared hit=154
Planning:
  Buffers: shared hit=5
Planning Time: 0.342 ms
Execution Time: 5.841 ms
```

## listResources: sort cardCount desc

Przebiegi [ms]: 1127.5, 1079.0, 1077.4, 1082.2, 1070.9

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
Limit  (cost=1139924.76..1145062.50 rows=51 width=354) (actual time=1176.484..1179.926 rows=51 loops=1)
  Buffers: shared hit=359757 read=193623 written=2548
  ->  Result  (cost=1139924.76..4161218.47 rows=29991 width=354) (actual time=737.558..740.994 rows=51 loops=1)
        Buffers: shared hit=359757 read=193623 written=2548
        ->  Sort  (cost=1139924.76..1139999.73 rows=29991 width=242) (actual time=737.386..737.409 rows=51 loops=1)
              Sort Key: ((SubPlan 5)) DESC, r.id
              Sort Method: top-N heapsort  Memory: 46kB
              Buffers: shared hit=358420 read=192701 written=2543
              ->  Seq Scan on resources r  (cost=0.00..1138924.19 rows=29991 width=242) (actual time=0.093..727.680 rows=30000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid))
                    Rows Removed by Filter: 3000
                    Buffers: shared hit=358420 read=192701 written=2543
                    SubPlan 5
                      ->  Aggregate  (cost=37.82..37.83 rows=1 width=8) (actual time=0.023..0.023 rows=1 loops=30000)
                            Buffers: shared hit=358420 read=188824 written=2503
                            ->  Nested Loop  (cost=0.84..37.80 rows=7 width=0) (actual time=0.007..0.023 rows=10 loops=30000)
                                  Buffers: shared hit=358420 read=188824 written=2503
                                  ->  Index Scan using notes_source_resource_idx on notes n2_1  (cost=0.42..10.21 rows=2 width=32) (actual time=0.003..0.006 rows=3 loops=30000)
                                        Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=115445 read=65137 written=850
                                  ->  Index Scan using cards_note_ord_uq on cards c1_1  (cost=0.43..13.76 rows=4 width=32) (actual time=0.005..0.005 rows=3 loops=90595)
                                        Index Cond: ((user_id = r.user_id) AND (note_id = n2_1.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=242975 read=123687 written=1653
        SubPlan 1
          ->  Index Scan using files_pkey on files f  (cost=0.28..8.30 rows=1 width=16) (actual time=0.002..0.002 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=14 read=25
        SubPlan 2
          ->  Index Scan using files_pkey on files f_1  (cost=0.28..8.31 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=51)
                Index Cond: ((user_id = r.user_id) AND (id = r.file_id))
                Buffers: shared hit=39
        SubPlan 3
          ->  Aggregate  (cost=8.44..8.45 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=51)
                Buffers: shared hit=99 read=55
                ->  Index Only Scan using resource_tags_pkey on resource_tags rt  (cost=0.41..8.43 rows=1 width=16) (actual time=0.003..0.004 rows=1 loops=51)
                      Index Cond: ((user_id = r.user_id) AND (resource_id = r.id))
                      Heap Fetches: 0
                      Buffers: shared hit=99 read=55
        SubPlan 4
          ->  Aggregate  (cost=37.82..37.83 rows=1 width=8) (actual time=0.062..0.062 rows=1 loops=51)
                Buffers: shared hit=1185 read=842 written=5
                ->  Nested Loop  (cost=0.84..37.80 rows=7 width=0) (actual time=0.010..0.060 rows=53 loops=51)
                      Buffers: shared hit=1185 read=842 written=5
                      ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.42..10.21 rows=2 width=32) (actual time=0.005..0.015 rows=7 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=215 read=302 written=2
                      ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.43..13.76 rows=4 width=32) (actual time=0.004..0.006 rows=7 loops=364)
                            Index Cond: ((user_id = r.user_id) AND (note_id = n2.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=970 read=540 written=3
Planning:
  Buffers: shared hit=3 read=5
Planning Time: 0.377 ms
JIT:
  Functions: 74
  Options: Inlining true, Optimization true, Expressions true, Deforming true
  Timing: Generation 2.407 ms (Deform 1.352 ms), Inlining 9.864 ms, Optimization 253.493 ms, Emission 175.636 ms, Total 441.400 ms
Execution Time: 1182.457 ms
```

## answerCard (transakcja: blokada, log, rodzeństwo, update)

Przebiegi [ms]: 5.5, 9.2, 8.8, 8.5, 7.1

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
Limit  (cost=2288.01..2288.14 rows=51 width=32) (actual time=0.641..0.642 rows=0 loops=1)
  Buffers: shared hit=235
  ->  Sort  (cost=2288.01..2288.27 rows=102 width=32) (actual time=0.641..0.641 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=235
        ->  Nested Loop  (cost=1594.01..2284.61 rows=102 width=32) (actual time=0.639..0.639 rows=0 loops=1)
              Buffers: shared hit=235
              ->  Bitmap Heap Scan on notes n  (cost=1593.58..1710.48 rows=30 width=32) (actual time=0.639..0.639 rows=0 loops=1)
                    Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%xylofon%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=235
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1593.58 rows=30 width=0) (actual time=0.637..0.637 rows=0 loops=1)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%xylofon%'::text))
                          Buffers: shared hit=235
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..19.07 rows=7 width=64) (never executed)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.245 ms
Execution Time: 0.654 ms
```

### tekst „xylofon” – rola memora_app (RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=22573.32..22579.27 rows=51 width=32) (actual time=39.831..44.896 rows=0 loops=1)
  Buffers: shared hit=4884 read=14430
  ->  Gather Merge  (cost=22573.32..22583.12 rows=84 width=32) (actual time=39.830..44.895 rows=0 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=4884 read=14430
        ->  Sort  (cost=21573.29..21573.40 rows=42 width=32) (actual time=30.688..30.690 rows=0 loops=3)
              Sort Key: c.created_at DESC, c.id
              Sort Method: quicksort  Memory: 25kB
              Buffers: shared hit=4884 read=14430
              Worker 0:  Sort Method: quicksort  Memory: 25kB
              Worker 1:  Sort Method: quicksort  Memory: 25kB
              ->  Result  (cost=0.44..21572.16 rows=42 width=32) (actual time=30.661..30.662 rows=0 loops=3)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                    Buffers: shared hit=4850 read=14430
                    ->  Nested Loop  (cost=0.44..21572.16 rows=42 width=32) (actual time=30.658..30.659 rows=0 loops=3)
                          Buffers: shared hit=4850 read=14430
                          ->  Parallel Seq Scan on notes n  (cost=0.00..21342.50 rows=12 width=32) (actual time=30.657..30.657 rows=0 loops=3)
                                Filter: ((deleted_at IS NULL) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%xylofon%'::text))
                                Rows Removed by Filter: 110000
                                Buffers: shared hit=4850 read=14430
                          ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..19.07 rows=7 width=64) (never executed)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                                Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.270 ms
Execution Time: 44.920 ms
```

### tekst „rybosom” (częste) – rola właściciela (bez RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=2288.01..2288.14 rows=51 width=32) (actual time=0.733..0.734 rows=0 loops=1)
  Buffers: shared hit=239
  ->  Sort  (cost=2288.01..2288.27 rows=102 width=32) (actual time=0.732..0.733 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=239
        ->  Nested Loop  (cost=1594.01..2284.61 rows=102 width=32) (actual time=0.726..0.727 rows=0 loops=1)
              Buffers: shared hit=239
              ->  Bitmap Heap Scan on notes n  (cost=1593.58..1710.48 rows=30 width=32) (actual time=0.726..0.727 rows=0 loops=1)
                    Recheck Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%komorka%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=239
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1593.58 rows=30 width=0) (actual time=0.724..0.724 rows=0 loops=1)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%komorka%'::text))
                          Buffers: shared hit=239
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..19.07 rows=7 width=64) (never executed)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.253 ms
Execution Time: 0.747 ms
```

### tekst „rybosom” (częste) – rola memora_app (RLS)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.search_text LIKE '%' || f_norm($2::text) || '%' ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=22573.32..22579.27 rows=51 width=32) (actual time=237.702..243.791 rows=51 loops=1)
  Buffers: shared hit=349532 read=52189 written=716
  ->  Gather Merge  (cost=22573.32..22583.12 rows=84 width=32) (actual time=237.701..243.785 rows=51 loops=1)
        Workers Planned: 2
        Workers Launched: 2
        Buffers: shared hit=349532 read=52189 written=716
        ->  Sort  (cost=21573.29..21573.40 rows=42 width=32) (actual time=227.073..227.075 rows=34 loops=3)
              Sort Key: c.created_at DESC, c.id
              Sort Method: top-N heapsort  Memory: 32kB
              Buffers: shared hit=349532 read=52189 written=716
              Worker 0:  Sort Method: top-N heapsort  Memory: 32kB
              Worker 1:  Sort Method: top-N heapsort  Memory: 32kB
              ->  Result  (cost=0.44..21572.16 rows=42 width=32) (actual time=0.061..200.217 rows=99640 loops=3)
                    One-Time Filter: ((NULLIF(current_setting('app.user_id'::text, true), ''::text))::uuid = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                    Buffers: shared hit=349504 read=52183 written=716
                    ->  Nested Loop  (cost=0.44..21572.16 rows=42 width=32) (actual time=0.056..191.583 rows=99640 loops=3)
                          Buffers: shared hit=349504 read=52183 written=716
                          ->  Parallel Seq Scan on notes n  (cost=0.00..21342.50 rows=12 width=32) (actual time=0.022..56.734 rows=31535 loops=3)
                                Filter: ((deleted_at IS NULL) AND (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (search_text ~~ '%rybosom%'::text))
                                Rows Removed by Filter: 78465
                                Buffers: shared read=19280 written=21
                          ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..19.07 rows=7 width=64) (actual time=0.003..0.004 rows=3 loops=94606)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=349504 read=32903 written=695
Planning:
  Buffers: shared read=3
Planning Time: 0.318 ms
Execution Time: 243.828 ms
```

### hasAll – A: poprzednia postać (skorelowane count(*) = N), do porównania

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (SELECT count(*) FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = ANY($2::uuid[])) = 2 ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1001.64..93537.55 rows=51 width=32) (actual time=108.958..861.610 rows=51 loops=1)
  Buffers: shared hit=1331891 read=23042
  ->  Nested Loop  (cost=1001.64..9281809.30 rows=5115 width=32) (actual time=108.956..861.588 rows=51 loops=1)
        Buffers: shared hit=1331891 read=23042
        ->  Gather Merge  (cost=1001.20..242189.41 rows=1022859 width=64) (actual time=14.884..89.149 rows=446311 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=30753 read=14499
              ->  Incremental Sort  (cost=1.18..123126.07 rows=426191 width=64) (actual time=0.149..108.532 rows=149167 loops=3)
                    Sort Key: c.created_at DESC, c.id
                    Presorted Key: c.created_at
                    Full-sort Groups: 656  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
                    Buffers: shared hit=30753 read=14499
                    Worker 0:  Full-sort Groups: 5993  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
                    Worker 1:  Full-sort Groups: 6014  Sort Method: quicksort  Average Memory: 27kB  Peak Memory: 27kB
                    ->  Parallel Index Scan Backward using cards_created_idx on cards c  (cost=0.43..111589.16 rows=426191 width=64) (actual time=0.029..64.902 rows=149188 loops=3)
                          Index Cond: (user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid)
                          Buffers: shared hit=30649 read=14477
        ->  Memoize  (cost=0.43..13.43 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=446311)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 315343  Misses: 130968  Evictions: 26124  Overflows: 0  Memory Usage: 8193kB
              Buffers: shared hit=1301138 read=8543
              ->  Index Scan using notes_pkey on notes n  (cost=0.42..13.42 rows=1 width=32) (actual time=0.005..0.005 rows=0 loops=130968)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = c.note_id))
                    Filter: ((deleted_at IS NULL) AND ((SubPlan 1) = 2))
                    Rows Removed by Filter: 1
                    Buffers: shared hit=1301138 read=8543
                    SubPlan 1
                      ->  Aggregate  (cost=12.88..12.89 rows=1 width=8) (actual time=0.003..0.003 rows=1 loops=130968)
                            Buffers: shared hit=785763 read=46
                            ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..12.88 rows=1 width=0) (actual time=0.002..0.003 rows=0 loops=130968)
                                  Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,59a7ae91-fc3c-4cad-b11f-8a5e47264643}'::uuid[])) AND (note_id = n.id))
                                  Heap Fetches: 0
                                  Buffers: shared hit=785763 read=46
Planning:
  Buffers: shared read=3
Planning Time: 0.262 ms
Execution Time: 862.390 ms
```

### hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t
         WHERE t.user_id = $1 AND t.tag_id = ANY($2::uuid[]) GROUP BY t.user_id, t.note_id HAVING count(*) = 2) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1782.07..1782.20 rows=51 width=32) (actual time=3.179..3.184 rows=51 loops=1)
  Buffers: shared hit=502
  ->  Sort  (cost=1782.07..1782.38 rows=124 width=32) (actual time=3.179..3.181 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: top-N heapsort  Memory: 30kB
        Buffers: shared hit=502
        ->  Nested Loop  (cost=1300.33..1777.93 rows=124 width=32) (actual time=2.338..3.152 rows=128 loops=1)
              Buffers: shared hit=502
              ->  Nested Loop  (cost=1299.90..1737.85 rows=36 width=48) (actual time=2.333..2.971 rows=49 loops=1)
                    Buffers: shared hit=304
                    ->  HashAggregate  (cost=1299.48..1400.14 rows=40 width=32) (actual time=2.327..2.821 rows=49 loops=1)
                          Group Key: t.note_id
                          Filter: (count(*) = 2)
                          Batches: 1  Memory Usage: 1425kB
                          Rows Removed by Filter: 8997
                          Buffers: shared hit=108
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..1258.79 rows=8138 width=32) (actual time=0.013..0.847 rows=9095 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = ANY ('{72e8a9d8-98b6-4a12-bb31-2306c5874ba4,59a7ae91-fc3c-4cad-b11f-8a5e47264643}'::uuid[])))
                                Heap Fetches: 0
                                Buffers: shared hit=108
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..8.44 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=49)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=196
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.04 rows=7 width=64) (actual time=0.003..0.003 rows=3 loops=49)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=198
Planning:
  Buffers: shared hit=6
Planning Time: 0.352 ms
Execution Time: 3.219 ms
```

### hasAll – C: osobny EXISTS na każdy tag

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $2::uuid)
         AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $3::uuid) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=2009.84..2009.97 rows=51 width=32) (actual time=1.532..1.537 rows=51 loops=1)
  Buffers: shared hit=503
  ->  Sort  (cost=2009.84..2010.31 rows=187 width=32) (actual time=1.532..1.534 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: top-N heapsort  Memory: 32kB
        Buffers: shared hit=503
        ->  Nested Loop  (cost=1.70..2003.60 rows=187 width=32) (actual time=0.024..1.503 rows=128 loops=1)
              Buffers: shared hit=503
              ->  Nested Loop  (cost=1.27..1942.36 rows=55 width=64) (actual time=0.021..1.353 rows=49 loops=1)
                    Join Filter: (n.id = t.note_id)
                    Buffers: shared hit=305
                    ->  Merge Join  (cost=0.84..1490.40 rows=76 width=64) (actual time=0.016..1.233 rows=49 loops=1)
                          Merge Cond: (t.note_id = t_1.note_id)
                          Buffers: shared hit=109
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..707.93 rows=3891 width=32) (actual time=0.007..0.395 rows=4543 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = '72e8a9d8-98b6-4a12-bb31-2306c5874ba4'::uuid))
                                Heap Fetches: 0
                                Buffers: shared hit=54
                          ->  Index Only Scan using note_tags_reverse_idx on note_tags t_1  (cost=0.42..761.36 rows=4247 width=32) (actual time=0.007..0.386 rows=4551 loops=1)
                                Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (tag_id = '59a7ae91-fc3c-4cad-b11f-8a5e47264643'::uuid))
                                Heap Fetches: 0
                                Buffers: shared hit=55
                    ->  Index Scan using notes_pkey on notes n  (cost=0.42..5.93 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=49)
                          Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (id = t_1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=196
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.43..1.04 rows=7 width=64) (actual time=0.002..0.003 rows=3 loops=49)
                    Index Cond: ((user_id = '0fcd00ad-e1b5-4854-aa0b-09235df23202'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=198
Planning:
  Buffers: shared hit=5
Planning Time: 0.947 ms
Execution Time: 1.558 ms
```

