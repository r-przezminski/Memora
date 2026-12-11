# Faza 0d: pełne plany zapytań (plik generowany)

## getStudyCounts (bez filtra)

Przebiegi [ms]: 21.5, 18.3, 17.9, 18.3, 19.2

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.005 rows=1 loops=1)
        Filter: (id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.064 ms
Execution Time: 0.018 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1308.34..1308.36 rows=1 width=8) (actual time=0.345..0.345 rows=1 loops=1)
  Buffers: shared hit=42
  ->  Hash Right Anti Join  (cost=1215.81..1304.84 rows=350 width=5) (actual time=0.334..0.339 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=42
        ->  Seq Scan on review_voids v  (cost=0.00..83.53 rows=2054 width=32) (actual time=0.004..0.192 rows=2054 loops=1)
              Filter: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
              Rows Removed by Filter: 1908
              Buffers: shared hit=34
        ->  Hash  (cost=1211.41..1211.41 rows=352 width=37) (actual time=0.033..0.033 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=8
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1211.41 rows=352 width=37) (actual time=0.014..0.026 rows=60 loops=1)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (reviewed_at >= '2026-12-11 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=8
Planning Time: 0.114 ms
Execution Time: 0.361 ms
```

### Zapytanie #3

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'new' limit $3) as "q"
```

```
Aggregate  (cost=13.91..13.92 rows=1 width=4) (actual time=0.057..0.057 rows=1 loops=1)
  Buffers: shared hit=22
  ->  Limit  (cost=0.42..13.73 rows=14 width=4) (actual time=0.039..0.055 rows=14 loops=1)
        Buffers: shared hit=22
        ->  Nested Loop  (cost=0.42..28378.08 rows=29855 width=4) (actual time=0.038..0.054 rows=14 loops=1)
              Buffers: shared hit=22
              ->  Seq Scan on cards c  (cost=0.00..7575.67 rows=29855 width=32) (actual time=0.006..0.010 rows=14 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.364+00'::timestamp with time zone)) AND (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (state = 'new'::text))
                    Rows Removed by Filter: 23
                    Buffers: shared hit=2
              ->  Memoize  (cost=0.42..0.98 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=14)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 9  Misses: 5  Evictions: 0  Overflows: 0  Memory Usage: 1kB
                    Buffers: shared hit=20
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.97 rows=1 width=32) (actual time=0.003..0.003 rows=1 loops=5)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=20
Planning:
  Buffers: shared hit=3
Planning Time: 0.176 ms
Execution Time: 0.073 ms
```

### Zapytanie #4

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz limit $4) as "q"
```

```
Aggregate  (cost=148.67..148.69 rows=1 width=4) (actual time=0.441..0.441 rows=1 loops=1)
  Buffers: shared hit=447
  ->  Limit  (cost=0.42..146.85 rows=146 width=4) (actual time=0.036..0.432 rows=146 loops=1)
        Buffers: shared hit=447
        ->  Nested Loop  (cost=0.42..28790.59 rows=28707 width=4) (actual time=0.035..0.423 rows=146 loops=1)
              Buffers: shared hit=447
              ->  Seq Scan on cards c  (cost=0.00..8084.76 rows=28707 width=32) (actual time=0.006..0.195 rows=146 loops=1)
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.364+00'::timestamp with time zone)) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone) AND (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (state = 'review'::text))
                    Rows Removed by Filter: 1366
                    Buffers: shared hit=31
              ->  Memoize  (cost=0.42..1.01 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=146)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 42  Misses: 104  Evictions: 0  Overflows: 0  Memory Usage: 15kB
                    Buffers: shared hit=416
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=104)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=416
Planning:
  Buffers: shared hit=3
Planning Time: 0.166 ms
Execution Time: 0.457 ms
```

### Zapytanie #5

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz) as "q"
```

```
Aggregate  (cost=9826.87..9826.89 rows=1 width=4) (actual time=18.545..18.548 rows=1 loops=1)
  Buffers: shared hit=5552
  ->  Hash Join  (cost=5198.38..9821.42 rows=2181 width=0) (actual time=13.608..18.403 rows=3730 loops=1)
        Hash Cond: (c.note_id = n.id)
        Buffers: shared hit=5552
        ->  Bitmap Heap Scan on cards c  (cost=563.63..5180.95 rows=2181 width=32) (actual time=0.676..4.640 rows=3730 loops=1)
              Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (due <= '2026-12-11 18:43:22.364+00'::timestamp with time zone) AND (deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text))
              Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.364+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])))
              Rows Removed by Filter: 9467
              Heap Blocks: exact=2013
              Buffers: shared hit=2043
              ->  Bitmap Index Scan on cards_review_queue_idx  (cost=0.00..563.08 rows=30266 width=0) (actual time=0.486..0.486 rows=13197 loops=1)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (due <= '2026-12-11 18:43:22.364+00'::timestamp with time zone))
                    Buffers: shared hit=30
        ->  Hash  (cost=4259.00..4259.00 rows=30060 width=32) (actual time=12.922..12.923 rows=30000 loops=1)
              Buckets: 32768  Batches: 1  Memory Usage: 2131kB
              Buffers: shared hit=3509
              ->  Seq Scan on notes n  (cost=0.00..4259.00 rows=30060 width=32) (actual time=0.003..9.676 rows=30000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid))
                    Rows Removed by Filter: 30000
                    Buffers: shared hit=3509
Planning:
  Buffers: shared hit=3
Planning Time: 0.156 ms
Execution Time: 18.575 ms
```

## getStudyBatch 30 kart (bez filtra)

Przebiegi [ms]: 15.1, 14.2, 14.6, 14.4, 14.5

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.007..0.008 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.005..0.005 rows=1 loops=1)
        Filter: (id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.041 ms
Execution Time: 0.014 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1308.34..1308.36 rows=1 width=8) (actual time=0.357..0.358 rows=1 loops=1)
  Buffers: shared hit=42
  ->  Hash Right Anti Join  (cost=1215.81..1304.84 rows=350 width=5) (actual time=0.346..0.351 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=42
        ->  Seq Scan on review_voids v  (cost=0.00..83.53 rows=2054 width=32) (actual time=0.004..0.211 rows=2054 loops=1)
              Filter: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
              Rows Removed by Filter: 1908
              Buffers: shared hit=34
        ->  Hash  (cost=1211.41..1211.41 rows=352 width=37) (actual time=0.028..0.028 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=8
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1211.41 rows=352 width=37) (actual time=0.010..0.021 rows=60 loops=1)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (reviewed_at >= '2026-12-11 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=8
Planning Time: 0.101 ms
Execution Time: 0.372 ms
```

### Zapytanie #3

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state IN ('learning', 'relearning') AND c.due <= $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=12.41..351.33 rows=30 width=301) (actual time=4.135..4.137 rows=30 loops=1)
  Buffers: shared hit=11075
  ->  Incremental Sort  (cost=12.41..24651.51 rows=2181 width=301) (actual time=4.134..4.136 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: top-N heapsort  Average Memory: 39kB  Peak Memory: 39kB
        Pre-sorted Groups: 1  Sort Method: top-N heapsort  Average Memory: 38kB  Peak Memory: 38kB
        Buffers: shared hit=11075
        ->  Nested Loop  (cost=0.83..24555.39 rows=2181 width=301) (actual time=3.343..4.046 rows=325 loops=1)
              Buffers: shared hit=11075
              ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..14894.66 rows=2181 width=64) (actual time=3.333..3.455 rows=325 loops=1)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (due <= '2026-12-11 18:43:22.482+00'::timestamp with time zone))
                    Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.482+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])))
                    Rows Removed by Filter: 9451
                    Buffers: shared hit=9775
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..4.43 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=325)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=1300
Planning:
  Buffers: shared hit=3
Planning Time: 0.168 ms
Execution Time: 4.152 ms
```

### Zapytanie #4

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and c.state = 'review' AND c.due < $3::timestamptz order by "c"."due" asc, "c"."id" asc limit $4
```

```
Limit  (cost=0.84..40.20 rows=30 width=301) (actual time=5.063..5.158 rows=30 loops=1)
  Buffers: shared hit=3662
  ->  Nested Loop  (cost=0.84..37660.04 rows=28707 width=301) (actual time=5.063..5.156 rows=30 loops=1)
        Buffers: shared hit=3662
        ->  Index Scan using cards_due_idx on cards c  (cost=0.42..16954.21 rows=28707 width=64) (actual time=5.032..5.047 rows=30 loops=1)
              Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone))
              Filter: ((suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.482+00'::timestamp with time zone)) AND (state = 'review'::text))
              Rows Removed by Filter: 27915
              Buffers: shared hit=3542
        ->  Memoize  (cost=0.42..1.01 rows=1 width=285) (actual time=0.003..0.003 rows=1 loops=30)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 30  Evictions: 0  Overflows: 0  Memory Usage: 10kB
              Buffers: shared hit=120
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=30)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=120
Planning:
  Buffers: shared hit=3
Planning Time: 0.186 ms
Execution Time: 5.173 ms
```

### Zapytanie #5

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "n"."template", "n"."fields", "n"."source_resource_id", "n"."source_anchor", "n"."source_reveal" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."suspended_at" is null and ("c"."buried_until" is null or "c"."buried_until" <= $2) and TRUE and "c"."state" = $3 order by "c"."note_id" asc, "c"."ord" asc limit $4
```

```
Limit  (cost=0.84..18.02 rows=14 width=301) (actual time=0.030..0.044 rows=14 loops=1)
  Buffers: shared hit=24
  ->  Nested Loop  (cost=0.84..36635.79 rows=29855 width=301) (actual time=0.030..0.043 rows=14 loops=1)
        Buffers: shared hit=24
        ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15833.38 rows=29855 width=64) (actual time=0.006..0.009 rows=14 loops=1)
              Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
              Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.482+00'::timestamp with time zone))
              Buffers: shared hit=4
        ->  Memoize  (cost=0.42..0.98 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=14)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 9  Misses: 5  Evictions: 0  Overflows: 0  Memory Usage: 2kB
              Buffers: shared hit=20
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.97 rows=1 width=285) (actual time=0.002..0.002 rows=1 loops=5)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=20
Planning:
  Buffers: shared hit=3
Planning Time: 0.147 ms
Execution Time: 0.055 ms
```

## getStudyBatch 30 kart, filtr: folder z podfolderami

Przebiegi [ms]: 15.3, 15.0, 16.0, 15.7, 15.6

### Zapytanie #1

```sql
select "u"."id", "u"."timezone", "u"."day_start_hour", "s"."new_per_day", "s"."reviews_per_day", "s"."desired_retention", "s"."fsrs_params", "s"."preferences" from "users" as "u" inner join "user_settings" as "s" on "s"."user_id" = "u"."id" where "u"."id" = $1
```

```
Nested Loop  (cost=0.00..2.06 rows=1 width=85) (actual time=0.006..0.007 rows=1 loops=1)
  Buffers: shared hit=2
  ->  Seq Scan on users u  (cost=0.00..1.02 rows=1 width=32) (actual time=0.004..0.004 rows=1 loops=1)
        Filter: (id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
  ->  Seq Scan on user_settings s  (cost=0.00..1.02 rows=1 width=69) (actual time=0.001..0.002 rows=1 loops=1)
        Filter: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
        Rows Removed by Filter: 1
        Buffers: shared hit=1
Planning Time: 0.037 ms
Execution Time: 0.014 ms
```

### Zapytanie #2

```sql
select count(*) FILTER (WHERE l.state_before = 'new')::int as "new", count(*) FILTER (WHERE l.state_before = 'review')::int as "review" from "review_logs" as "l" where "l"."user_id" = $1 and "l"."affects_schedule" = $2 and "l"."reviewed_at" >= $3 and "l"."reviewed_at" < $4 and not exists (select "v"."log_id" from "review_voids" as "v" where "v"."user_id" = "l"."user_id" and "v"."log_id" = "l"."id")
```

```
Aggregate  (cost=1308.34..1308.36 rows=1 width=8) (actual time=0.335..0.335 rows=1 loops=1)
  Buffers: shared hit=42
  ->  Hash Right Anti Join  (cost=1215.81..1304.84 rows=350 width=5) (actual time=0.325..0.329 rows=60 loops=1)
        Hash Cond: (v.log_id = l.id)
        Buffers: shared hit=42
        ->  Seq Scan on review_voids v  (cost=0.00..83.53 rows=2054 width=32) (actual time=0.004..0.181 rows=2054 loops=1)
              Filter: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
              Rows Removed by Filter: 1908
              Buffers: shared hit=34
        ->  Hash  (cost=1211.41..1211.41 rows=352 width=37) (actual time=0.030..0.030 rows=60 loops=1)
              Buckets: 1024  Batches: 1  Memory Usage: 13kB
              Buffers: shared hit=8
              ->  Index Only Scan using review_logs_day_idx on review_logs l  (cost=0.42..1211.41 rows=352 width=37) (actual time=0.010..0.022 rows=60 loops=1)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (reviewed_at >= '2026-12-11 03:00:00+00'::timestamp with time zone) AND (reviewed_at < '2026-12-12 03:00:00+00'::timestamp with time zone))
                    Heap Fetches: 60
                    Buffers: shared hit=8
Planning Time: 0.111 ms
Execution Time: 0.351 ms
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
Limit  (cost=3306.52..3306.60 rows=30 width=301) (actual time=8.133..8.136 rows=30 loops=1)
  Buffers: shared hit=13726
  ->  Sort  (cost=3306.52..3306.65 rows=51 width=301) (actual time=8.132..8.134 rows=30 loops=1)
        Sort Key: c.due, c.id
        Sort Method: top-N heapsort  Memory: 48kB
        Buffers: shared hit=13726
        ->  Nested Loop  (cost=24.06..3305.08 rows=51 width=301) (actual time=0.088..8.030 rows=358 loops=1)
              Buffers: shared hit=13726
              ->  Nested Loop  (cost=23.64..2337.88 rows=699 width=301) (actual time=0.039..1.502 rows=2718 loops=1)
                    Buffers: shared hit=2722
                    ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.034..0.040 rows=31 loops=1)
                          Group Key: fc1.user_id, fc1.descendant_id
                          Batches: 1  Memory Usage: 24kB
                          Buffers: shared hit=4
                          ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.023..0.026 rows=31 loops=1)
                                Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                Heap Blocks: exact=2
                                Buffers: shared hit=4
                                ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.007 rows=31 loops=1)
                                      Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                      Buffers: shared hit=2
                    ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.21 rows=44 width=301) (actual time=0.002..0.036 rows=88 loops=31)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (folder_id = fc1.descendant_id))
                          Buffers: shared hit=2718
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.37 rows=1 width=64) (actual time=0.002..0.002 rows=0 loops=2718)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND ((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.593+00'::timestamp with time zone)) AND (state = ANY ('{learning,relearning}'::text[])) AND (due <= '2026-12-11 18:43:22.593+00'::timestamp with time zone))
                    Rows Removed by Filter: 3
                    Buffers: shared hit=11004
Planning:
  Buffers: shared hit=3
Planning Time: 0.471 ms
Execution Time: 8.175 ms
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
Limit  (cost=69.09..1981.31 rows=30 width=301) (actual time=2.022..2.025 rows=30 loops=1)
  Buffers: shared hit=2104
  ->  Incremental Sort  (cost=69.09..42584.22 rows=667 width=301) (actual time=2.021..2.023 rows=30 loops=1)
        Sort Key: c.due, c.id
        Presorted Key: c.due
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 39kB  Peak Memory: 39kB
        Buffers: shared hit=2104
        ->  Nested Loop Semi Join  (cost=5.29..42554.21 rows=667 width=301) (actual time=0.069..2.009 rows=32 loops=1)
              Join Filter: (n.folder_id = fc1.descendant_id)
              Rows Removed by Join Filter: 12532
              Buffers: shared hit=2104
              ->  Nested Loop  (cost=0.84..35641.22 rows=28707 width=333) (actual time=0.033..1.187 rows=423 loops=1)
                    Buffers: shared hit=2100
                    ->  Index Scan using cards_review_queue_idx on cards c  (cost=0.42..14935.39 rows=28707 width=64) (actual time=0.006..0.209 rows=423 loops=1)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone))
                          Filter: (((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.593+00'::timestamp with time zone)) AND (state = 'review'::text))
                          Buffers: shared hit=428
                    ->  Memoize  (cost=0.42..1.01 rows=1 width=301) (actual time=0.002..0.002 rows=1 loops=423)
                          Cache Key: c.note_id
                          Cache Mode: logical
                          Hits: 5  Misses: 418  Evictions: 0  Overflows: 0  Memory Usage: 145kB
                          Buffers: shared hit=1672
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.00 rows=1 width=301) (actual time=0.002..0.002 rows=1 loops=418)
                                Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=1672
              ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=423)
                    Buffers: shared hit=4
                    ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.009..0.012 rows=31 loops=1)
                          Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                          Heap Blocks: exact=2
                          Buffers: shared hit=4
                          ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.005..0.005 rows=31 loops=1)
                                Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.307 ms
Execution Time: 2.048 ms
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
Limit  (cost=74.89..822.37 rows=14 width=301) (actual time=0.097..0.385 rows=14 loops=1)
  Buffers: shared hit=33
  ->  Nested Loop Semi Join  (cost=74.89..37128.39 rows=694 width=301) (actual time=0.097..0.383 rows=14 loops=1)
        Join Filter: (n.folder_id = fc1.descendant_id)
        Rows Removed by Join Filter: 4521
        Buffers: shared hit=33
        ->  Merge Join  (cost=70.45..29939.88 rows=29855 width=333) (actual time=0.012..0.094 rows=151 loops=1)
              Merge Cond: (c.note_id = n.id)
              Buffers: shared hit=29
              ->  Index Scan using cards_new_queue_idx on cards c  (cost=0.41..15833.38 rows=29855 width=64) (actual time=0.006..0.041 rows=151 loops=1)
                    Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
                    Filter: ((buried_until IS NULL) OR (buried_until <= '2026-12-11 18:23:22.593+00'::timestamp with time zone))
                    Rows Removed by Filter: 9
                    Buffers: shared hit=16
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..13876.77 rows=30060 width=301) (actual time=0.004..0.029 rows=139 loops=1)
                    Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=13
        ->  Materialize  (cost=4.44..23.35 rows=16 width=32) (actual time=0.000..0.001 rows=30 loops=151)
              Buffers: shared hit=4
              ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.006..0.009 rows=31 loops=1)
                    Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                    Heap Blocks: exact=2
                    Buffers: shared hit=4
                    ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.004..0.004 rows=31 loops=1)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                          Buffers: shared hit=2
Planning:
  Buffers: shared hit=3
Planning Time: 0.273 ms
Execution Time: 0.399 ms
```

## listCards: folder + tagi (hasAny) + tekst, strona 1 (50)

Przebiegi [ms]: 5.9, 6.3, 5.1, 5.0, 6.2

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
Limit  (cost=2752.75..2752.77 rows=7 width=184) (actual time=3.481..3.487 rows=51 loops=1)
  Buffers: shared hit=5474
  ->  Sort  (cost=2752.75..2752.77 rows=7 width=184) (actual time=3.480..3.484 rows=51 loops=1)
        Sort Key: c.due, c.id
        Sort Method: quicksort  Memory: 48kB
        Buffers: shared hit=5474
        ->  Nested Loop  (cost=24.48..2752.65 rows=7 width=184) (actual time=0.183..3.448 rows=90 loops=1)
              Buffers: shared hit=5474
              ->  Nested Loop Semi Join  (cost=24.06..2747.17 rows=2 width=104) (actual time=0.175..3.300 rows=26 loops=1)
                    Buffers: shared hit=5370
                    ->  Nested Loop  (cost=23.64..2335.32 rows=275 width=88) (actual time=0.027..1.840 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.021..0.027 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.010..0.014 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.007..0.007 rows=31 loops=1)
                                            Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.32 rows=17 width=72) (actual time=0.003..0.056 rows=28 loops=31)
                                Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.50 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=874)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                          Heap Fetches: 26
                          Buffers: shared hit=2648
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..2.69 rows=3 width=128) (actual time=0.003..0.003 rows=3 loops=26)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=104
Planning:
  Buffers: shared hit=3
Planning Time: 0.640 ms
Execution Time: 3.519 ms
```

## listCards: folder + tagi + tekst, strona 2 (kursor)

Przebiegi [ms]: 6.1, 5.5, 5.8, 5.8, 5.5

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
Limit  (cost=2752.66..2752.67 rows=3 width=184) (actual time=3.254..3.259 rows=40 loops=1)
  Buffers: shared hit=5474
  ->  Sort  (cost=2752.66..2752.67 rows=3 width=184) (actual time=3.253..3.257 rows=40 loops=1)
        Sort Key: c.due, c.id
        Sort Method: quicksort  Memory: 35kB
        Buffers: shared hit=5474
        ->  Nested Loop  (cost=24.48..2752.64 rows=3 width=184) (actual time=0.169..3.237 rows=40 loops=1)
              Buffers: shared hit=5474
              ->  Nested Loop Semi Join  (cost=24.06..2747.17 rows=2 width=104) (actual time=0.161..3.115 rows=26 loops=1)
                    Buffers: shared hit=5370
                    ->  Nested Loop  (cost=23.64..2335.32 rows=275 width=88) (actual time=0.029..1.689 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.024..0.030 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.012..0.016 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.008..0.008 rows=31 loops=1)
                                            Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.32 rows=17 width=72) (actual time=0.003..0.051 rows=28 loops=31)
                                Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.50 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=874)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                          Heap Fetches: 26
                          Buffers: shared hit=2648
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..2.71 rows=1 width=128) (actual time=0.003..0.003 rows=2 loops=26)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: ((deleted_at IS NULL) AND ((due > '2027-02-04 04:17:03.53453+00'::timestamp with time zone) OR ((due = '2027-02-04 04:17:03.53453+00'::timestamp with time zone) AND (id > '01a05a29-1ee5-7e8b-ade5-1f2b2b794da4'::uuid))))
                    Rows Removed by Filter: 2
                    Buffers: shared hit=104
Planning:
  Buffers: shared hit=3
Planning Time: 0.939 ms
Execution Time: 3.293 ms
```

## listCards: tagi hasAll (2 tagi)

Przebiegi [ms]: 1.8, 1.8, 1.5, 1.4, 1.4

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and (("n"."user_id", "n"."id") IN (
            SELECT "t1"."user_id", "t1"."note_id"
            FROM "note_tags" AS "t1"
            WHERE "t1"."user_id" = $2::uuid
              AND "t1"."tag_id" = ANY($3::uuid[])
            GROUP BY "t1"."user_id", "t1"."note_id"
            HAVING count(*) = $4::int8
          )) order by "c"."created_at" desc, "c"."id" asc limit $5
```

```
Limit  (cost=823.21..823.22 rows=3 width=184) (actual time=0.519..0.521 rows=12 loops=1)
  Buffers: shared hit=465
  ->  Sort  (cost=823.21..823.22 rows=3 width=184) (actual time=0.519..0.520 rows=12 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 28kB
        Buffers: shared hit=465
        ->  Nested Loop  (cost=800.24..823.19 rows=3 width=184) (actual time=0.444..0.512 rows=12 loops=1)
              Buffers: shared hit=465
              ->  Nested Loop  (cost=799.82..821.79 rows=1 width=88) (actual time=0.438..0.487 rows=7 loops=1)
                    Buffers: shared hit=437
                    ->  HashAggregate  (cost=799.41..804.92 rows=2 width=32) (actual time=0.433..0.471 rows=7 loops=1)
                          Group Key: t1.note_id
                          Filter: (count(*) = '2'::bigint)
                          Batches: 1  Memory Usage: 169kB
                          Rows Removed by Filter: 873
                          Buffers: shared hit=409
                          ->  Bitmap Heap Scan on note_tags t1  (cost=29.37..797.20 rows=442 width=32) (actual time=0.076..0.263 rows=887 loops=1)
                                Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                                Heap Blocks: exact=393
                                Buffers: shared hit=409
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.26 rows=442 width=0) (actual time=0.047..0.047 rows=887 loops=1)
                                      Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                                      Buffers: shared hit=16
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=72) (actual time=0.002..0.002 rows=1 loops=7)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = t1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=28
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=128) (actual time=0.002..0.002 rows=2 loops=7)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=28
Planning:
  Buffers: shared hit=6
Planning Time: 0.258 ms
Execution Time: 0.542 ms
```

## listCards: relacja source (typ diagram)

Przebiegi [ms]: 2.9, 2.9, 3.0, 2.9, 2.8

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
Limit  (cost=4.45..175.22 rows=51 width=184) (actual time=1.036..1.734 rows=51 loops=1)
  Buffers: shared hit=2458
  ->  Incremental Sort  (cost=4.45..48205.49 rows=14395 width=184) (actual time=1.035..1.731 rows=51 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
        Buffers: shared hit=2458
        ->  Nested Loop  (cost=1.14..47557.72 rows=14395 width=184) (actual time=0.170..1.703 rows=64 loops=1)
              Buffers: shared hit=2458
              ->  Nested Loop  (cost=0.84..42799.46 rows=103068 width=168) (actual time=0.051..1.239 rows=1562 loops=1)
                    Buffers: shared hit=2029
                    ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..20971.17 rows=103068 width=128) (actual time=0.007..0.161 rows=1562 loops=1)
                          Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
                          Buffers: shared hit=133
                    ->  Memoize  (cost=0.42..0.60 rows=1 width=72) (actual time=0.000..0.000 rows=1 loops=1562)
                          Cache Key: c.note_id
                          Cache Mode: logical
                          Hits: 1088  Misses: 474  Evictions: 0  Overflows: 0  Memory Usage: 80kB
                          Buffers: shared hit=1896
                          ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=72) (actual time=0.001..0.001 rows=1 loops=474)
                                Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                                Filter: (deleted_at IS NULL)
                                Buffers: shared hit=1896
              ->  Memoize  (cost=0.29..0.42 rows=1 width=32) (actual time=0.000..0.000 rows=0 loops=1562)
                    Cache Key: n.source_resource_id
                    Cache Mode: logical
                    Hits: 1418  Misses: 144  Evictions: 0  Overflows: 0  Memory Usage: 13kB
                    Buffers: shared hit=429
                    ->  Index Scan using resources_pkey on resources r1  (cost=0.28..0.41 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=144)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = n.source_resource_id))
                          Filter: ((deleted_at IS NULL) AND (type = ANY ('{diagram}'::text[])))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=429
Planning:
  Buffers: shared hit=8
Planning Time: 0.291 ms
Execution Time: 1.753 ms
```

## listCards: sam tekst, słowo rzadkie

Przebiegi [ms]: 2.1, 2.0, 2.1, 2.2, 2.0

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."created_at" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "n"."search_text" LIKE '%' || f_norm($2::text) || '%' order by "c"."created_at" desc, "c"."id" asc limit $3
```

```
Limit  (cost=1997.37..1997.39 rows=10 width=184) (actual time=1.073..1.074 rows=0 loops=1)
  Buffers: shared hit=452
  ->  Sort  (cost=1997.37..1997.39 rows=10 width=184) (actual time=1.072..1.073 rows=0 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=452
        ->  Nested Loop  (cost=1939.63..1997.20 rows=10 width=184) (actual time=1.071..1.072 rows=0 loops=1)
              Buffers: shared hit=452
              ->  Bitmap Heap Scan on notes n  (cost=1939.21..1950.99 rows=3 width=72) (actual time=1.071..1.071 rows=0 loops=1)
                    Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (search_text ~~ '%xylofon%'::text))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=452
                    ->  Bitmap Index Scan on notes_search_idx  (cost=0.00..1939.21 rows=3 width=0) (actual time=1.069..1.069 rows=0 loops=1)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (search_text ~~ '%xylofon%'::text))
                          Buffers: shared hit=452
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..15.36 rows=3 width=128) (never executed)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
Planning:
  Buffers: shared hit=3
Planning Time: 0.202 ms
Execution Time: 1.087 ms
```

## listCards: bez filtra, sort due asc

Przebiegi [ms]: 1.4, 1.5, 1.6, 1.4, 1.5

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k0" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE order by "c"."due" asc, "c"."id" asc limit $2
```

```
Limit  (cost=0.84..21.88 rows=51 width=184) (actual time=0.058..0.153 rows=51 loops=1)
  Buffers: shared hit=99
  ->  Nested Loop  (cost=0.84..42514.80 rows=103068 width=184) (actual time=0.058..0.150 rows=51 loops=1)
        Buffers: shared hit=99
        ->  Index Scan using cards_due_idx on cards c  (cost=0.42..20171.17 rows=103068 width=128) (actual time=0.006..0.015 rows=51 loops=1)
              Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
              Buffers: shared hit=7
        ->  Memoize  (cost=0.42..0.60 rows=1 width=72) (actual time=0.002..0.002 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 28  Misses: 23  Evictions: 0  Overflows: 0  Memory Usage: 4kB
              Buffers: shared hit=92
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=72) (actual time=0.001..0.001 rows=1 loops=23)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=92
Planning:
  Buffers: shared hit=3
Planning Time: 0.221 ms
Execution Time: 0.168 ms
```

## listCards: lapses >= 5, sort lapses desc + due

Przebiegi [ms]: 38.0, 38.4, 38.4, 39.3, 40.4

### Zapytanie #1

```sql
select "c"."id", "c"."note_id", "c"."ord", "c"."state", "c"."due", "c"."stability", "c"."difficulty", "c"."reps", "c"."lapses", "c"."last_review_at", "c"."suspended_at", "c"."buried_until", "c"."created_at", "c"."updated_at", "n"."template", "n"."folder_id", "n"."source_resource_id", ("c"."lapses")::text as "__k0", to_char("c"."due" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "__k1" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and "c"."lapses" >= $2::int4 order by "c"."lapses" desc, "c"."due" asc, "c"."id" asc limit $3
```

```
Limit  (cost=7054.26..7099.04 rows=51 width=216) (actual time=31.378..35.306 rows=51 loops=1)
  Buffers: shared hit=4324
  ->  Nested Loop  (cost=7054.26..31106.28 rows=27389 width=216) (actual time=31.376..35.299 rows=51 loops=1)
        Buffers: shared hit=4324
        ->  Gather Merge  (cost=7053.83..10243.73 rows=27389 width=128) (actual time=31.310..35.017 rows=51 loops=1)
              Workers Planned: 2
              Workers Launched: 2
              Buffers: shared hit=4120
              ->  Sort  (cost=6053.81..6082.34 rows=11412 width=128) (actual time=19.083..19.094 rows=297 loops=3)
                    Sort Key: c.lapses DESC, c.due, c.id
                    Sort Method: quicksort  Memory: 2486kB
                    Buffers: shared hit=4120
                    Worker 0:  Sort Method: quicksort  Memory: 1061kB
                    Worker 1:  Sort Method: quicksort  Memory: 1045kB
                    ->  Parallel Seq Scan on cards c  (cost=0.00..5284.74 rows=11412 width=128) (actual time=0.011..10.784 rows=9061 loops=3)
                          Filter: ((deleted_at IS NULL) AND (lapses >= 5) AND (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid))
                          Rows Removed by Filter: 58819
                          Buffers: shared hit=4012
        ->  Memoize  (cost=0.42..1.03 rows=1 width=72) (actual time=0.004..0.004 rows=1 loops=51)
              Cache Key: c.note_id
              Cache Mode: logical
              Hits: 0  Misses: 51  Evictions: 0  Overflows: 0  Memory Usage: 9kB
              Buffers: shared hit=204
              ->  Index Scan using notes_pkey on notes n  (cost=0.41..1.02 rows=1 width=72) (actual time=0.003..0.003 rows=1 loops=51)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=204
Planning:
  Buffers: shared hit=3
Planning Time: 0.276 ms
Execution Time: 35.354 ms
```

## countByFilter: folder + tagi + tekst (cap 1000)

Przebiegi [ms]: 4.3, 4.2, 4.2, 4.5, 4.2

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
Aggregate  (cost=2752.70..2752.72 rows=1 width=4) (actual time=2.798..2.799 rows=1 loops=1)
  Buffers: shared hit=5474
  ->  Limit  (cost=24.48..2752.62 rows=7 width=4) (actual time=0.151..2.793 rows=90 loops=1)
        Buffers: shared hit=5474
        ->  Nested Loop  (cost=24.48..2752.62 rows=7 width=4) (actual time=0.151..2.788 rows=90 loops=1)
              Buffers: shared hit=5474
              ->  Nested Loop Semi Join  (cost=24.06..2747.17 rows=2 width=64) (actual time=0.146..2.708 rows=26 loops=1)
                    Buffers: shared hit=5370
                    ->  Nested Loop  (cost=23.64..2335.32 rows=275 width=48) (actual time=0.024..1.446 rows=874 loops=1)
                          Buffers: shared hit=2722
                          ->  HashAggregate  (cost=23.35..23.51 rows=16 width=32) (actual time=0.019..0.025 rows=31 loops=1)
                                Group Key: fc1.user_id, fc1.descendant_id
                                Batches: 1  Memory Usage: 24kB
                                Buffers: shared hit=4
                                ->  Bitmap Heap Scan on folder_closure fc1  (cost=4.44..23.27 rows=16 width=32) (actual time=0.009..0.013 rows=31 loops=1)
                                      Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                      Heap Blocks: exact=2
                                      Buffers: shared hit=4
                                      ->  Bitmap Index Scan on folder_closure_pkey  (cost=0.00..4.44 rows=16 width=0) (actual time=0.006..0.006 rows=31 loops=1)
                                            Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (ancestor_id = ANY ('{aa819b1c-74de-4bb3-a023-fe5bdd601cda}'::uuid[])))
                                            Buffers: shared hit=2
                          ->  Index Scan using notes_folder_idx on notes n  (cost=0.29..144.32 rows=17 width=48) (actual time=0.003..0.044 rows=28 loops=31)
                                Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (folder_id = fc1.descendant_id))
                                Filter: (search_text ~~ '%mitochondrium%'::text)
                                Rows Removed by Filter: 59
                                Buffers: shared hit=2718
                    ->  Index Only Scan using note_tags_pkey on note_tags t2  (cost=0.42..1.50 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=874)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                          Heap Fetches: 26
                          Buffers: shared hit=2648
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..2.69 rows=3 width=32) (actual time=0.002..0.003 rows=3 loops=26)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=104
Planning:
  Buffers: shared hit=3
Planning Time: 0.578 ms
Execution Time: 2.824 ms
```

## countByFilter: wszystkie karty (cap 1000 → 1000+)

Przebiegi [ms]: 1.4, 1.4, 1.5, 1.3, 1.4

### Zapytanie #1

```sql
select count(*)::int as "n" from (select 1 as "one" from "cards" as "c" inner join "notes" as "n" on "n"."user_id" = "c"."user_id" and "n"."id" = "c"."note_id" where "c"."user_id" = $1 and "c"."deleted_at" is null and "n"."deleted_at" is null and TRUE limit $2) as "matched"
```

```
Aggregate  (cost=288.62..288.63 rows=1 width=4) (actual time=0.723..0.724 rows=1 loops=1)
  Buffers: shared hit=1077
  ->  Limit  (cost=0.42..276.10 rows=1001 width=4) (actual time=0.044..0.686 rows=1001 loops=1)
        Buffers: shared hit=1077
        ->  Nested Loop  (cost=0.42..28385.76 rows=103068 width=4) (actual time=0.044..0.643 rows=1001 loops=1)
              Buffers: shared hit=1077
              ->  Seq Scan on cards c  (cost=0.00..6557.48 rows=103068 width=32) (actual time=0.002..0.106 rows=1001 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid))
                    Buffers: shared hit=21
              ->  Memoize  (cost=0.42..0.60 rows=1 width=32) (actual time=0.000..0.000 rows=1 loops=1001)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 737  Misses: 264  Evictions: 0  Overflows: 0  Memory Usage: 38kB
                    Buffers: shared hit=1056
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..0.59 rows=1 width=32) (actual time=0.001..0.001 rows=1 loops=264)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1056
Planning:
  Buffers: shared hit=3
Planning Time: 0.096 ms
Execution Time: 0.738 ms
```

## countByFilter: tagi hasAll

Przebiegi [ms]: 1.6, 1.4, 1.5, 1.5, 1.4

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
Aggregate  (cost=823.21..823.22 rows=1 width=4) (actual time=0.478..0.479 rows=1 loops=1)
  Buffers: shared hit=469
  ->  Limit  (cost=800.24..823.17 rows=3 width=4) (actual time=0.423..0.477 rows=10 loops=1)
        Buffers: shared hit=469
        ->  Nested Loop  (cost=800.24..823.17 rows=3 width=4) (actual time=0.422..0.476 rows=10 loops=1)
              Buffers: shared hit=469
              ->  Nested Loop  (cost=799.82..821.79 rows=1 width=48) (actual time=0.420..0.463 rows=7 loops=1)
                    Buffers: shared hit=441
                    ->  HashAggregate  (cost=799.41..804.92 rows=2 width=32) (actual time=0.415..0.449 rows=7 loops=1)
                          Group Key: t1.note_id
                          Filter: (count(*) = '2'::bigint)
                          Batches: 1  Memory Usage: 169kB
                          Rows Removed by Filter: 896
                          Buffers: shared hit=413
                          ->  Bitmap Heap Scan on note_tags t1  (cost=29.37..797.20 rows=442 width=32) (actual time=0.083..0.258 rows=910 loops=1)
                                Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,b95f445a-11c2-4f5c-97e4-64c7ee8e99cf}'::uuid[])))
                                Heap Blocks: exact=398
                                Buffers: shared hit=413
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.26 rows=442 width=0) (actual time=0.054..0.054 rows=910 loops=1)
                                      Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,b95f445a-11c2-4f5c-97e4-64c7ee8e99cf}'::uuid[])))
                                      Buffers: shared hit=15
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=7)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = t1.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=28
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=32) (actual time=0.001..0.002 rows=1 loops=7)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=28
Planning:
  Buffers: shared hit=6
Planning Time: 0.250 ms
Execution Time: 0.499 ms
```

## listResources: tekst (tytuł/treść/wyciągi)

Przebiegi [ms]: 6.2, 7.1, 7.1, 6.9, 6.9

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
Limit  (cost=13.58..693.06 rows=51 width=217) (actual time=5.575..5.620 rows=51 loops=1)
  Buffers: shared hit=222
  ->  Incremental Sort  (cost=13.58..27685.73 rows=2077 width=217) (actual time=5.574..5.617 rows=51 loops=1)
        Sort Key: r.created_at DESC, r.id
        Presorted Key: r.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
        Buffers: shared hit=222
        ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..27592.26 rows=2077 width=217) (actual time=0.012..5.598 rows=52 loops=1)
              Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
              Filter: ((search_text ~~ '%fotosynteza%'::text) OR (ANY ((user_id = (hashed SubPlan 2).col1) AND (id = (hashed SubPlan 2).col2))))
              Rows Removed by Filter: 19
              Buffers: shared hit=222
              SubPlan 2
                ->  Seq Scan on resource_extracts e1  (cost=0.00..220.32 rows=1 width=32) (actual time=0.007..5.293 rows=1226 loops=1)
                      Filter: (search_text ~~ '%fotosynteza%'::text)
                      Buffers: shared hit=205
Planning:
  Buffers: shared hit=5
Planning Time: 0.354 ms
Execution Time: 5.636 ms
```

## listResources: hasDueCards

Przebiegi [ms]: 2.1, 1.7, 1.9, 1.9, 1.5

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
Limit  (cost=8.51..393.51 rows=51 width=217) (actual time=0.298..0.515 rows=51 loops=1)
  Buffers: shared hit=1032
  ->  Incremental Sort  (cost=8.51..19673.77 rows=2605 width=217) (actual time=0.297..0.512 rows=51 loops=1)
        Sort Key: r.created_at DESC, r.id
        Presorted Key: r.created_at
        Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 33kB  Peak Memory: 33kB
        Buffers: shared hit=1032
        ->  Nested Loop Semi Join  (cost=0.99..19556.55 rows=2605 width=217) (actual time=0.016..0.493 rows=52 loops=1)
              Buffers: shared hit=1032
              ->  Index Scan Backward using resources_created_idx on resources r  (cost=0.28..2674.38 rows=3000 width=201) (actual time=0.004..0.017 rows=87 loops=1)
                    Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
                    Buffers: shared hit=18
              ->  Nested Loop  (cost=0.71..7.27 rows=2 width=32) (actual time=0.005..0.005 rows=1 loops=87)
                    Buffers: shared hit=1014
                    ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..4.52 rows=2 width=48) (actual time=0.001..0.001 rows=2 loops=87)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (source_resource_id = r.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=342
                    ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.37 rows=1 width=32) (actual time=0.002..0.002 rows=0 loops=168)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n2.id))
                          Filter: ((deleted_at IS NULL) AND (suspended_at IS NULL) AND (state <> 'new'::text) AND (due < '2026-12-12 03:00:00+00'::timestamp with time zone))
                          Rows Removed by Filter: 2
                          Buffers: shared hit=672
Planning:
  Buffers: shared hit=5
Planning Time: 0.223 ms
Execution Time: 0.530 ms
```

## listResources: diagramy bez fiszek (cards noneMatch)

Przebiegi [ms]: 2.7, 2.4, 2.3, 2.3, 2.1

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
Limit  (cost=2509.78..2509.90 rows=51 width=217) (actual time=1.302..1.304 rows=12 loops=1)
  Buffers: shared hit=3140
  ->  Sort  (cost=2509.78..2509.91 rows=55 width=217) (actual time=1.301..1.303 rows=12 loops=1)
        Sort Key: r.created_at DESC, r.id
        Sort Method: quicksort  Memory: 28kB
        Buffers: shared hit=3140
        ->  Nested Loop Anti Join  (cost=9.28..2508.19 rows=55 width=217) (actual time=0.281..1.297 rows=12 loops=1)
              Buffers: shared hit=3140
              ->  Bitmap Heap Scan on resources r  (cost=8.58..652.80 rows=419 width=201) (actual time=0.035..0.145 rows=419 loops=1)
                    Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (type = ANY ('{diagram}'::text[])) AND (deleted_at IS NULL))
                    Heap Blocks: exact=265
                    Buffers: shared hit=267
                    ->  Bitmap Index Scan on resources_type_idx  (cost=0.00..8.47 rows=419 width=0) (actual time=0.017..0.018 rows=419 loops=1)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (type = ANY ('{diagram}'::text[])))
                          Buffers: shared hit=2
              ->  Nested Loop  (cost=0.71..10.45 rows=7 width=32) (actual time=0.003..0.003 rows=1 loops=419)
                    Buffers: shared hit=2873
                    ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..7.66 rows=2 width=48) (actual time=0.001..0.001 rows=1 loops=419)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (source_resource_id = r.id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=1245
                    ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..1.37 rows=3 width=32) (actual time=0.001..0.001 rows=1 loops=407)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n2.id))
                          Filter: ((deleted_at IS NULL) AND (state = ANY ('{new,learning,review,relearning}'::text[])))
                          Buffers: shared hit=1628
Planning:
  Buffers: shared hit=5
Planning Time: 0.212 ms
Execution Time: 1.319 ms
```

## listResources: sort cardCount desc

Przebiegi [ms]: 49.4, 49.9, 46.8, 49.1, 46.3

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
Limit  (cost=128584.82..132927.58 rows=51 width=225) (actual time=45.508..46.670 rows=51 loops=1)
  Buffers: shared hit=54621
  ->  Result  (cost=128584.82..384040.80 rows=3000 width=225) (actual time=33.126..34.284 rows=51 loops=1)
        Buffers: shared hit=54621
        ->  Sort  (cost=128584.82..128592.32 rows=3000 width=209) (actual time=33.054..33.058 rows=51 loops=1)
              Sort Key: ((SubPlan 2)) DESC, r.id
              Sort Method: top-N heapsort  Memory: 44kB
              Buffers: shared hit=52930
              ->  Seq Scan on resources r  (cost=0.00..128484.74 rows=3000 width=209) (actual time=0.056..32.218 rows=3000 loops=1)
                    Filter: ((deleted_at IS NULL) AND (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid))
                    Rows Removed by Filter: 3000
                    Buffers: shared hit=52930
                    SubPlan 2
                      ->  Aggregate  (cost=42.56..42.57 rows=1 width=8) (actual time=0.010..0.010 rows=1 loops=3000)
                            Buffers: shared hit=52222
                            ->  Nested Loop  (cost=0.71..42.54 rows=7 width=0) (actual time=0.003..0.009 rows=10 loops=3000)
                                  Buffers: shared hit=52222
                                  ->  Index Scan using notes_source_resource_idx on notes n2_1  (cost=0.29..11.77 rows=2 width=32) (actual time=0.001..0.002 rows=3 loops=3000)
                                        Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=15153
                                  ->  Index Scan using cards_note_ord_uq on cards c1_1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.002 rows=3 loops=9158)
                                        Index Cond: ((user_id = r.user_id) AND (note_id = n2_1.id))
                                        Filter: (deleted_at IS NULL)
                                        Buffers: shared hit=37069
        SubPlan 1
          ->  Aggregate  (cost=42.56..42.57 rows=1 width=8) (actual time=0.023..0.023 rows=1 loops=51)
                Buffers: shared hit=1691
                ->  Nested Loop  (cost=0.71..42.54 rows=7 width=0) (actual time=0.004..0.022 rows=41 loops=51)
                      Buffers: shared hit=1691
                      ->  Index Scan using notes_source_resource_idx on notes n2  (cost=0.29..11.77 rows=2 width=32) (actual time=0.002..0.004 rows=6 loops=51)
                            Index Cond: ((user_id = r.user_id) AND (source_resource_id = r.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=412
                      ->  Index Scan using cards_note_ord_uq on cards c1  (cost=0.42..15.36 rows=3 width=32) (actual time=0.002..0.002 rows=7 loops=311)
                            Index Cond: ((user_id = r.user_id) AND (note_id = n2.id))
                            Filter: (deleted_at IS NULL)
                            Buffers: shared hit=1279
Planning:
  Buffers: shared hit=8
Planning Time: 0.281 ms
JIT:
  Functions: 45
  Options: Inlining false, Optimization false, Expressions true, Deforming true
  Timing: Generation 1.499 ms (Deform 0.884 ms), Inlining 0.000 ms, Optimization 0.823 ms, Emission 11.592 ms, Total 13.914 ms
Execution Time: 48.267 ms
```

## answerCard (transakcja: blokada, log, rodzeństwo, update)

Przebiegi [ms]: 5.5, 4.2, 4.0, 3.7, 3.5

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
Limit  (cost=900.51..46696.20 rows=51 width=32) (actual time=134.733..134.736 rows=12 loops=1)
  Buffers: shared hit=310763
  ->  Incremental Sort  (cost=900.51..462449.16 rows=514 width=32) (actual time=134.732..134.734 rows=12 loops=1)
        Sort Key: c.created_at DESC, c.id
        Presorted Key: c.created_at
        Full-sort Groups: 1  Sort Method: quicksort  Average Memory: 25kB  Peak Memory: 25kB
        Buffers: shared hit=310763
        ->  Nested Loop  (cost=0.84..462426.03 rows=514 width=32) (actual time=0.184..134.722 rows=12 loops=1)
              Buffers: shared hit=310763
              ->  Index Scan Backward using cards_created_idx on cards c  (cost=0.42..20971.17 rows=103068 width=64) (actual time=0.010..12.440 rows=102320 loops=1)
                    Index Cond: (user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid)
                    Buffers: shared hit=9876
              ->  Memoize  (cost=0.42..13.49 rows=1 width=32) (actual time=0.001..0.001 rows=0 loops=102320)
                    Cache Key: c.note_id
                    Cache Mode: logical
                    Hits: 72320  Misses: 30000  Evictions: 0  Overflows: 0  Memory Usage: 2345kB
                    Buffers: shared hit=300887
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..13.48 rows=1 width=32) (actual time=0.003..0.003 rows=0 loops=30000)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = c.note_id))
                          Filter: ((deleted_at IS NULL) AND ((SubPlan 1) = 2))
                          Rows Removed by Filter: 1
                          Buffers: shared hit=300887
                          SubPlan 1
                            ->  Aggregate  (cost=12.87..12.88 rows=1 width=8) (actual time=0.002..0.002 rows=1 loops=30000)
                                  Buffers: shared hit=180887
                                  ->  Index Only Scan using note_tags_reverse_idx on note_tags t  (cost=0.42..12.87 rows=1 width=0) (actual time=0.002..0.002 rows=0 loops=30000)
                                        Index Cond: ((user_id = n.user_id) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])) AND (note_id = n.id))
                                        Heap Fetches: 887
                                        Buffers: shared hit=180887
Planning:
  Buffers: shared hit=3
Planning Time: 0.219 ms
Execution Time: 134.767 ms
```

### hasAll – B: (user_id, note_id) IN (… GROUP BY … HAVING count(*) = N) – wprowadzona (P1)

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND (n.user_id, n.id) IN (SELECT t.user_id, t.note_id FROM note_tags t
         WHERE t.user_id = $1 AND t.tag_id = ANY($2::uuid[]) GROUP BY t.user_id, t.note_id HAVING count(*) = 2) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=823.20..823.20 rows=3 width=32) (actual time=0.532..0.533 rows=12 loops=1)
  Buffers: shared hit=465
  ->  Sort  (cost=823.20..823.20 rows=3 width=32) (actual time=0.531..0.532 rows=12 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=465
        ->  Nested Loop  (cost=800.24..823.17 rows=3 width=32) (actual time=0.471..0.528 rows=12 loops=1)
              Buffers: shared hit=465
              ->  Nested Loop  (cost=799.82..821.79 rows=1 width=48) (actual time=0.468..0.512 rows=7 loops=1)
                    Buffers: shared hit=437
                    ->  HashAggregate  (cost=799.41..804.92 rows=2 width=32) (actual time=0.463..0.497 rows=7 loops=1)
                          Group Key: t.note_id
                          Filter: (count(*) = 2)
                          Batches: 1  Memory Usage: 169kB
                          Rows Removed by Filter: 873
                          Buffers: shared hit=409
                          ->  Bitmap Heap Scan on note_tags t  (cost=29.37..797.20 rows=442 width=32) (actual time=0.073..0.307 rows=887 loops=1)
                                Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                                Heap Blocks: exact=393
                                Buffers: shared hit=409
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..29.26 rows=442 width=0) (actual time=0.046..0.046 rows=887 loops=1)
                                      Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = ANY ('{a2cec2db-437c-46f0-8ac9-5437d28a9fa1,fc837c0c-b473-49fd-9f67-aa77f9aa975c}'::uuid[])))
                                      Buffers: shared hit=16
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..8.43 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=7)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=28
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=64) (actual time=0.002..0.002 rows=2 loops=7)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=28
Planning:
  Buffers: shared hit=6
Planning Time: 0.260 ms
Execution Time: 0.552 ms
```

### hasAll – C: osobny EXISTS na każdy tag

```sql
SELECT c.id, c.due FROM cards c
      JOIN notes n ON n.user_id = c.user_id AND n.id = c.note_id
      WHERE c.user_id = $1 AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $2::uuid)
         AND EXISTS (SELECT 1 FROM note_tags t WHERE t.user_id = n.user_id AND t.note_id = n.id AND t.tag_id = $3::uuid) ORDER BY c.created_at DESC, c.id ASC LIMIT 51
```

```
Limit  (cost=1082.97..1082.98 rows=6 width=32) (actual time=0.390..0.392 rows=12 loops=1)
  Buffers: shared hit=643
  ->  Sort  (cost=1082.97..1082.98 rows=6 width=32) (actual time=0.390..0.391 rows=12 loops=1)
        Sort Key: c.created_at DESC, c.id
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=643
        ->  Nested Loop  (cost=552.86..1082.89 rows=6 width=32) (actual time=0.239..0.387 rows=12 loops=1)
              Buffers: shared hit=643
              ->  Nested Loop  (cost=552.44..1080.13 rows=2 width=64) (actual time=0.236..0.372 rows=7 loops=1)
                    Buffers: shared hit=615
                    ->  Hash Join  (cost=552.03..1072.51 rows=1 width=64) (actual time=0.232..0.358 rows=7 loops=1)
                          Hash Cond: (t.note_id = t_1.note_id)
                          Buffers: shared hit=587
                          ->  Bitmap Heap Scan on note_tags t  (cost=14.68..534.58 rows=221 width=32) (actual time=0.044..0.143 rows=451 loops=1)
                                Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = 'a2cec2db-437c-46f0-8ac9-5437d28a9fa1'::uuid))
                                Heap Blocks: exact=285
                                Buffers: shared hit=293
                                ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.63 rows=221 width=0) (actual time=0.024..0.024 rows=451 loops=1)
                                      Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = 'a2cec2db-437c-46f0-8ac9-5437d28a9fa1'::uuid))
                                      Buffers: shared hit=8
                          ->  Hash  (cost=534.58..534.58 rows=221 width=32) (actual time=0.186..0.187 rows=436 loops=1)
                                Buckets: 1024  Batches: 1  Memory Usage: 36kB
                                Buffers: shared hit=294
                                ->  Bitmap Heap Scan on note_tags t_1  (cost=14.68..534.58 rows=221 width=32) (actual time=0.040..0.149 rows=436 loops=1)
                                      Recheck Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = 'fc837c0c-b473-49fd-9f67-aa77f9aa975c'::uuid))
                                      Heap Blocks: exact=286
                                      Buffers: shared hit=294
                                      ->  Bitmap Index Scan on note_tags_reverse_idx  (cost=0.00..14.63 rows=221 width=0) (actual time=0.022..0.022 rows=436 loops=1)
                                            Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (tag_id = 'fc837c0c-b473-49fd-9f67-aa77f9aa975c'::uuid))
                                            Buffers: shared hit=8
                    ->  Index Scan using notes_pkey on notes n  (cost=0.41..7.62 rows=1 width=32) (actual time=0.002..0.002 rows=1 loops=7)
                          Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (id = t.note_id))
                          Filter: (deleted_at IS NULL)
                          Buffers: shared hit=28
              ->  Index Scan using cards_note_ord_uq on cards c  (cost=0.42..1.35 rows=3 width=64) (actual time=0.002..0.002 rows=2 loops=7)
                    Index Cond: ((user_id = 'f4e758d8-3e0b-4376-97b3-399f039ed8bc'::uuid) AND (note_id = n.id))
                    Filter: (deleted_at IS NULL)
                    Buffers: shared hit=28
Planning:
  Buffers: shared hit=5
Planning Time: 0.709 ms
Execution Time: 0.409 ms
```

