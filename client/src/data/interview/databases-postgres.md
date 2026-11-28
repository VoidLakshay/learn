---
id: databases-postgres
title: PostgreSQL, Prisma & DBMS
group: Data & Infra
icon: 🐘
summary: ACID, isolation levels, MVCC, indexes, EXPLAIN, joins, N+1, locking, pooling, migrations, Prisma pitfalls, scaling, SQL vs NoSQL, window functions, search and backups.
---

## What does ACID mean, and how does PostgreSQL provide each property? {mid}

### Short answer
ACID is Atomicity, Consistency, Isolation, Durability. A transaction either fully happens or not at all, keeps the data valid, does not see messy half-done work from others, and survives a crash once committed. Postgres gives atomicity and durability with a write-ahead log (WAL), and isolation with MVCC.

### Deep dive
- **Atomicity:** all statements in `BEGIN ... COMMIT` take effect together, or `ROLLBACK` undoes them. Postgres does this by marking row versions with the transaction ID. A rolled-back transaction's rows are simply never visible.
- **Consistency:** the database moves from one valid state to another. Constraints (`NOT NULL`, `UNIQUE`, `FOREIGN KEY`, `CHECK`) are enforced by the DB. Business rules beyond that are your job.
- **Isolation:** concurrent transactions do not interfere. Postgres uses MVCC so readers do not block writers. The strength depends on the isolation level.
- **Durability:** before `COMMIT` returns, the WAL record is flushed to disk (`fsync`). After a crash, Postgres replays the WAL to recover. Data files are written later by checkpoints.

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT; -- both or neither
```

### Senior-level insight
- Setting `synchronous_commit = off` trades a small window of possible lost commits (not corruption) for speed. Know it exists, and use it only for data you can afford to lose.
- The "C" in ACID is not the "C" in CAP. Say that out loud, interviewers like it.
- In Postgres, DDL is transactional too. You can `BEGIN; ALTER TABLE ...; ROLLBACK;`. That is great for migrations.
- Every statement outside a transaction is its own auto-commit transaction.

### Follow-ups interviewers ask
- What are isolation levels? See the next question.
- How does MVCC work? See the MVCC question.
- What is the WAL used for besides recovery? Replication and PITR.

## What are the transaction isolation levels and the anomalies they prevent? {senior}

### Short answer
The anomalies are dirty read, non-repeatable read, phantom read, and write skew. Postgres offers Read Committed (default), Repeatable Read, and Serializable; Read Uncommitted behaves like Read Committed. Higher levels prevent more anomalies but can fail with serialization errors that you must retry.

### Deep dive
| Anomaly | Meaning |
|---|---|
| Dirty read | Read data another transaction has not committed |
| Non-repeatable read | Same row read twice gives different values |
| Phantom | Same query twice returns a different set of rows |
| Write skew | Two transactions read overlapping data, then write different rows, breaking a rule |

**Read Committed:** each statement sees a snapshot as of the statement start. No dirty reads. Non-repeatable reads and phantoms are possible.

**Repeatable Read:** the whole transaction uses one snapshot taken at the first statement. In Postgres this also prevents phantoms (stronger than the SQL standard requires). Write skew is still possible. If you try to update a row changed by another committed transaction, you get `could not serialize access`.

**Serializable:** uses SSI (serializable snapshot isolation). It tracks read-write dependencies and aborts a transaction if the outcome could not be produced by some serial order. This stops write skew.

**Write skew example:** a rule "at least one doctor on call". Two doctors each check that two are on call, then each sets themselves off call. Both succeed under Repeatable Read, and nobody is on call.

```sql
BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM doctors WHERE on_call;
UPDATE doctors SET on_call = false WHERE id = 1;
COMMIT; -- may fail with SQLSTATE 40001, retry the whole transaction
```

### Senior-level insight
- Always wrap Repeatable Read and Serializable transactions in a retry loop for SQLSTATE `40001` and `40P01`.
- Alternatives to Serializable: lock the rows with `SELECT ... FOR UPDATE`, or add a constraint or a single row to lock on.
- Keep transactions short. Long ones hold snapshots and block vacuum.
- Most apps run on Read Committed and use explicit locks or constraints where it matters.

### Follow-ups interviewers ask
- How does MVCC make this work? See the next question.
- How would you prevent a double booking? Unique constraint or exclusion constraint.
- What is SSI? Detects dangerous dependency cycles at runtime.

## How does MVCC work in Postgres, and why do we need VACUUM? {senior}

### Short answer
MVCC (multi-version concurrency control) keeps multiple versions of a row so readers see a consistent snapshot without blocking writers. An UPDATE writes a new row version and leaves the old one. The old versions become dead and VACUUM reclaims their space.

### Deep dive
Each row version (tuple) has hidden fields: `xmin` (transaction that created it) and `xmax` (transaction that deleted or replaced it). A query takes a snapshot listing which transaction IDs are visible, and for each tuple decides whether `xmin` is committed and visible, and `xmax` is not.

So `UPDATE` = mark the old tuple with `xmax` + insert a new tuple. `DELETE` only sets `xmax`. Nothing is removed right away.

Consequences:
- **Bloat:** dead tuples take space. Tables and indexes grow.
- **VACUUM** marks dead tuples' space as reusable, updates the visibility map (which helps index-only scans) and freezes old transaction IDs. It does not usually shrink the file; `VACUUM FULL` rewrites the table but takes an exclusive lock.
- **Autovacuum** runs this in the background, triggered by the number of dead rows.
- **HOT updates:** if an update changes no indexed column and the new version fits on the same page, Postgres skips index updates. Setting a lower `fillfactor` on hot-update tables leaves room.
- **Transaction ID wraparound:** XIDs are 32-bit, so old rows must be frozen by vacuum. If this falls behind, Postgres eventually stops accepting writes to protect data.

```sql
SELECT relname, n_dead_tup, last_autovacuum
FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;
```

### Senior-level insight
- A long-running transaction or an abandoned replication slot stops vacuum from removing dead rows, causing bloat. Monitor `idle in transaction` sessions.
- Tune autovacuum per table for high-churn tables (lower scale factor).
- Queue-like tables (many updates and deletes) are bloat hotspots.
- Do not disable autovacuum.

### Follow-ups interviewers ask
- Why is `COUNT(*)` slow on big tables? It must check visibility on rows.
- How do you fix a bloated table online? `pg_repack`.
- What does `VACUUM ANALYZE` do? Also refreshes planner statistics.

## How do indexes work in Postgres? Explain B-tree, composite index order, covering and partial indexes. {senior}

### Short answer
The default index is a B-tree: a sorted, balanced tree that finds a key in O(log n) and supports equality, ranges and ordering. In a composite index the column order matters: it serves queries that use a leftmost prefix. Covering indexes avoid table lookups, and partial indexes index only the rows you care about.

### Deep dive
**B-tree:** pages of sorted keys pointing to heap row locations (TIDs). Works for `=`, `<`, `>`, `BETWEEN`, `ORDER BY`, and `LIKE 'abc%'` (with the right operator class or C collation).

**Composite order:** index `(tenant_id, status, created_at)` helps for:
- `tenant_id = ?`
- `tenant_id = ? AND status = ?`
- `tenant_id = ? AND status = ? ORDER BY created_at`

It does not help much for `status = ?` alone. Rule of thumb: equality columns first, then the range or sort column last.

**Covering index:** `CREATE INDEX ON orders (user_id) INCLUDE (total);` lets the planner do an **index-only scan**, reading only the index, if the visibility map says the pages are all-visible.

**Partial index:** index a subset, which makes it small and fast.
```sql
CREATE INDEX idx_pending ON jobs (created_at) WHERE status = 'pending';
CREATE UNIQUE INDEX uniq_active_email ON users (lower(email)) WHERE deleted_at IS NULL;
```

**GIN:** inverted index for "contains" queries: arrays, `jsonb`, and full-text `tsvector`.
```sql
CREATE INDEX idx_meta ON events USING GIN (meta jsonb_path_ops);
SELECT * FROM events WHERE meta @> '{"type":"click"}';
```

Other types: GiST (geometry, ranges), BRIN (huge append-only tables ordered by time), Hash (equality only).

### Senior-level insight
- Every index slows writes and takes space. Drop unused ones (`pg_stat_user_indexes.idx_scan = 0`).
- Wrapping a column in a function (`WHERE lower(email) = ?`) will not use a plain index. Use an expression index.
- `CREATE INDEX CONCURRENTLY` avoids blocking writes, but cannot run inside a transaction.
- Low-selectivity columns (a boolean) are poor standalone indexes, but fine inside a partial index.
- A foreign key column is not indexed automatically in Postgres. Index it.

### Follow-ups interviewers ask
- Why was my index not used? See the EXPLAIN question.
- When do you pick GIN over B-tree on JSONB? Containment queries.
- What is index bloat? See MVCC and `REINDEX CONCURRENTLY`.

## How do you read EXPLAIN ANALYZE and find why a query is slow? {senior}

### Short answer
`EXPLAIN` shows the planner's chosen plan with estimated costs. `EXPLAIN ANALYZE` actually runs the query and adds real times and row counts. I look for big gaps between estimated and actual rows, sequential scans on large tables, and expensive sorts or nested loops.

### Deep dive
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE user_id = 42 ORDER BY created_at DESC LIMIT 10;
```
Read the plan from the innermost, most-indented node outward. Key things per node:
- **Scan type:** `Seq Scan` (reads the whole table), `Index Scan`, `Index Only Scan`, `Bitmap Heap Scan`.
- **cost=0.43..8.45:** startup cost..total cost, in planner units, not milliseconds.
- **rows= vs actual rows=:** if the estimate is 10 and actual is 100,000, the planner has bad statistics, and it may pick the wrong join or scan. Run `ANALYZE`, raise the statistics target, or add extended statistics.
- **loops=:** actual time is per loop, so multiply by loops. A nested loop with 50,000 loops is the usual culprit.
- **Buffers: shared hit/read:** hits come from cache, reads from disk.
- **Sort Method: external merge Disk:** the sort spilled to disk, so consider `work_mem` or an index that gives sorted order.
- **Rows Removed by Filter:** large numbers mean the index is not selective enough or is missing.

Fix path: add or fix the index (matching `WHERE` + `ORDER BY`), rewrite the query, update stats, or reduce the data.

### Senior-level insight
- `EXPLAIN ANALYZE` really executes writes. Wrap `UPDATE`/`DELETE` in a transaction and roll back.
- A Seq Scan is not always bad. For a small table or when you need most of the rows, it is the fastest.
- Test with production-like data volumes. A plan on 100 rows says nothing about 100 million.
- Use `pg_stat_statements` first to find which queries cost the most in total, not just the slowest single one.
- Prepared statements can use a generic plan that is worse for skewed data (`plan_cache_mode`).

### Follow-ups interviewers ask
- Why does the planner ignore my index? Low selectivity, stale stats, type mismatch or function wrapping.
- What is a bitmap scan? Combines multiple index results, then reads heap pages in order.
- How do you find slow queries in production? `pg_stat_statements`, slow query log.

## Explain the join algorithms in Postgres and when each is chosen. {senior}

### Short answer
Postgres uses three join algorithms: nested loop, hash join, and merge join. Nested loop is best when one side is small or has a good index. Hash join is best for large unsorted inputs with equality. Merge join is good when both sides are already sorted.

### Deep dive
**Nested loop:** for each row of the outer side, look up matching rows on the inner side. Great with an index on the inner join key and few outer rows: O(n log m). Terrible if both sides are big and there is no index: O(n*m).

**Hash join:** build an in-memory hash table from the smaller input, then probe it with each row of the larger one. About O(n+m). Only works for `=` conditions. If the hash table does not fit in `work_mem`, it spills in batches to disk, which is slower.

**Merge join:** sort both inputs on the join key (or read from an index that is already ordered), then walk both in step. Good for large inputs and when results must be sorted anyway.

Join types are separate: `INNER`, `LEFT` (keep all left rows), `RIGHT`, `FULL`, `CROSS`, and `LATERAL` (the right side can reference the left row, for example "top 3 orders per user").

```sql
SELECT u.id, o.*
FROM users u
CROSS JOIN LATERAL (
  SELECT * FROM orders WHERE user_id = u.id ORDER BY created_at DESC LIMIT 3
) o;
```

### Senior-level insight
- The planner picks the algorithm from statistics. Wrong row estimates cause a nested loop over millions of rows. That is the classic production disaster.
- Join order matters, and the planner searches it up to a limit (`join_collapse_limit`).
- A `LEFT JOIN` with a `WHERE` on the right table silently becomes an inner join. A common bug.
- `EXISTS` is usually better than `IN` or a `JOIN` with `DISTINCT` for "has any" checks.

### Follow-ups interviewers ask
- How do you see which join was chosen? `EXPLAIN`.
- Why did a join suddenly get slow? Stats changed, data grew past `work_mem`.
- INNER vs LEFT join semantics? Unmatched rows.

## Normalization vs denormalization: when would you break the rules? {mid}

### Short answer
Normalization removes duplication so each fact is stored once, which keeps data consistent and writes simple. Denormalization copies data on purpose to make reads faster. I normalize first (usually to 3NF), then denormalize only where a measured read problem justifies it.

### Deep dive
- **1NF:** atomic values, no repeating groups.
- **2NF:** every non-key column depends on the whole key (matters for composite keys).
- **3NF:** non-key columns depend only on the key, not on other non-key columns. Example: do not store `city` and `zip_code` and `city_name` of the zip in the same row.

Normalized design means a join to read, but one place to update.

**Denormalization techniques:**
- Store a derived value: `orders.total` or `posts.like_count` instead of counting each time.
- Duplicate a column: `orders.customer_name` snapshot (this is often correct anyway, since the name at purchase time should not change).
- A `jsonb` column for flexible attributes.
- Materialized views for heavy aggregates, refreshed on a schedule.
- Read models (CQRS) in a search index or cache.

The cost: you must keep copies in sync. Use triggers, transactions, or an async pipeline, and accept possible drift.

```sql
CREATE MATERIALIZED VIEW daily_sales AS
SELECT date_trunc('day', created_at) d, sum(total) FROM orders GROUP BY 1;
REFRESH MATERIALIZED VIEW CONCURRENTLY daily_sales; -- needs a unique index
```

### Senior-level insight
- Joins on indexed keys are cheap. "Joins are slow" is usually a missing index, not a normalization problem.
- Snapshot data (price at purchase) is not denormalization, it is correct modelling.
- Counter columns under heavy concurrency create row lock contention. Consider sharded counters or async aggregation.
- Analytics workloads (OLAP) often prefer wide denormalized tables; OLTP prefers normalized.

### Follow-ups interviewers ask
- How do you keep a denormalized counter correct? Transaction updates, or periodic reconcile.
- When is jsonb a good choice? Sparse, flexible attributes you rarely filter on.
- What is a star schema? Fact table plus dimension tables for analytics.

## What is the N+1 query problem and how do you fix it, including in Prisma? {mid}

### Short answer
N+1 means you run one query to get a list, then one extra query per item to load related data, giving N+1 round trips. Fix it by loading the related data in bulk: a JOIN, or one batched query with `IN`. In Prisma, use `include` or `select` with relations, or a DataLoader in GraphQL.

### Deep dive
The bug:
```js
const posts = await prisma.post.findMany();                 // 1 query
for (const p of posts) {
  p.author = await prisma.user.findUnique({ where: { id: p.authorId } }); // N queries
}
```
With 500 posts that is 501 queries. Each costs a network round trip, so latency explodes even though each is "fast".

Fixes:
```js
// Prisma include: 2 queries (relationLoadStrategy 'query') or 1 join
const posts = await prisma.post.findMany({ include: { author: true } });

// Only needed columns
const posts2 = await prisma.post.findMany({
  select: { id: true, title: true, author: { select: { name: true } } },
});
```
By default Prisma loads relations with separate batched queries using `IN`, so it does 2 queries, not N+1. Newer versions can also use database joins via the `relationLoadStrategy: 'join'` option (check your Prisma version).

In GraphQL, resolvers per field cause N+1 naturally. Use **DataLoader** to collect keys in one tick and run one batched query.

In raw SQL, it is a `JOIN` or `WHERE id = ANY($1)`.

### Senior-level insight
- Find it with query logging (`log: ['query']` in Prisma) or APM tracing that counts queries per request.
- Over-fetching is the opposite trap: `include` of deep trees can return huge row sets. Use `select`.
- Pagination with joins to a one-to-many relation multiplies rows. Paginate the parent first.
- Add tests that assert a max query count for key endpoints.

### Follow-ups interviewers ask
- Include vs select in Prisma? Include adds relations; select picks fields.
- How does DataLoader work? Batching plus per-request caching.
- Is N+1 always bad? Fine for tiny N, deadly in lists.

## How do locking, SELECT FOR UPDATE, deadlocks and optimistic locking work? {senior}

### Short answer
Postgres takes row locks when you write, and you can take them explicitly with `SELECT ... FOR UPDATE` to protect a read-modify-write. Deadlocks happen when two transactions wait for each other's locks; Postgres detects it and aborts one. Optimistic locking avoids holding locks by checking a version column at write time.

### Deep dive
**Lost update problem:** two requests read `balance = 100`, both compute and write. One write is lost.

**Pessimistic lock:**
```sql
BEGIN;
SELECT balance FROM accounts WHERE id = 1 FOR UPDATE; -- others wait here
UPDATE accounts SET balance = balance - 30 WHERE id = 1;
COMMIT;
```
Variants: `FOR NO KEY UPDATE`, `FOR SHARE`, `NOWAIT` (fail at once), `SKIP LOCKED` (skip locked rows, perfect for job queues).

```sql
SELECT id FROM jobs WHERE status='pending'
ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED;
```

**Atomic update** is often simplest: `UPDATE accounts SET balance = balance - 30 WHERE id = 1 AND balance >= 30;` and check the affected row count.

**Optimistic lock:** add `version int`.
```sql
UPDATE docs SET body = $1, version = version + 1 WHERE id = $2 AND version = $3;
-- 0 rows updated => someone else changed it, reload and retry or tell the user
```
Good when conflicts are rare and the user may think for minutes (edit forms), because no lock is held.

**Deadlock:** T1 locks row A then wants B; T2 locks B then wants A. After `deadlock_timeout` (1s default) Postgres kills one with SQLSTATE `40P01`. Prevent it by always locking in a consistent order (for example sorted by id) and keeping transactions short.

**Advisory locks** (`pg_advisory_xact_lock`) lock an app-defined key, for example "only one worker runs this cron".

### Senior-level insight
- Never hold a transaction open while calling an external API or waiting for a user.
- Retry on `40P01` and `40001`.
- Hot rows (global counters) become a serial bottleneck.
- Schema changes need heavy locks (`ACCESS EXCLUSIVE`) that queue behind long transactions and then block everyone. Set `lock_timeout`.

### Follow-ups interviewers ask
- How do you build a job queue on Postgres? `SKIP LOCKED`.
- Optimistic vs pessimistic? Contention level decides.
- Prisma and `FOR UPDATE`? Needs `$queryRaw` inside `$transaction`.

## Why do we need connection pooling, and how does PgBouncer work? {senior}

### Short answer
Each Postgres connection is a separate OS process using several MB of memory, so thousands of connections hurt performance. A pooler such as PgBouncer sits between the app and the database, and shares a small number of real connections among many clients. This matters a lot for serverless and many app instances.

### Deep dive
Postgres forks a backend process per connection. A typical healthy setup has tens to a few hundred active connections (`max_connections` is often 100 by default). More processes means more memory, context switching and lock manager overhead, with little throughput gain once you pass the number of CPU cores by a good margin.

**App-side pool:** `pg.Pool` or Prisma's internal pool (`connection_limit` in the URL). Each app instance keeps N connections. With 20 instances x 10 connections = 200 connections, which can overwhelm the DB.

**PgBouncer modes:**
- **Session:** a client keeps one server connection while connected. Little savings.
- **Transaction:** a server connection is lent only for the duration of one transaction. Highest reuse. This is the usual choice.
- **Statement:** per statement, no multi-statement transactions. Rare.

Transaction mode limits: session state does not persist between transactions, so avoid session-level `SET`, `LISTEN/NOTIFY`, advisory session locks, and (older versions) protocol-level prepared statements. Prisma needs `?pgbouncer=true` in the URL for this reason.

```
DATABASE_URL="postgresql://app:pw@pgbouncer:6432/db?pgbouncer=true&connection_limit=5"
DIRECT_URL="postgresql://app:pw@db:5432/db"   # for migrations
```

### Senior-level insight
- Serverless functions can each open their own connection and exhaust the DB in a traffic spike. Always use a pooler or a serverless-friendly proxy.
- Run migrations over a direct connection, not the pooler, because they use session features and advisory locks.
- Pool size is about throughput, not about client count. Smaller is often faster. Start near `cores * 2` for active queries and measure.
- Watch for `idle in transaction`, which hold connections and block vacuum. Set `idle_in_transaction_session_timeout`.

### Follow-ups interviewers ask
- What breaks in transaction pooling mode? Session state features.
- How do you size the pool? Measure; fewer than you think.
- Where do read replicas fit? Separate pool and routing for reads.

## How do you run schema migrations with zero downtime? {staff}

### Short answer
Use the expand and contract pattern: make backward-compatible changes first, deploy code that works with both old and new schema, backfill, then remove the old parts later. Avoid operations that take long exclusive locks on big tables, and set a `lock_timeout` so a migration never blocks the whole app.

### Deep dive
**Dangerous operations:**
- `ALTER TABLE ... ADD COLUMN ... DEFAULT` was a table rewrite before Postgres 11. Now a constant default is cheap, but volatile defaults (like `random()`) still rewrite.
- `ADD COLUMN ... NOT NULL` with no default fails or needs a scan.
- `CREATE INDEX` blocks writes. Use `CREATE INDEX CONCURRENTLY`.
- Adding a foreign key or check constraint scans the table under a lock. Use `NOT VALID` then `VALIDATE CONSTRAINT`, which takes a weaker lock.
- Changing a column type often rewrites the whole table.

**Safe NOT NULL:**
```sql
ALTER TABLE users ADD COLUMN plan text;                       -- fast
-- backfill in batches of 1000-10000 rows, with pauses
ALTER TABLE users ADD CONSTRAINT plan_nn CHECK (plan IS NOT NULL) NOT VALID;
ALTER TABLE users VALIDATE CONSTRAINT plan_nn;                 -- no long exclusive lock
ALTER TABLE users ALTER COLUMN plan SET NOT NULL;              -- uses the validated check (PG12+)
```

**Rename a column (expand and contract):**
1. Add the new column.
2. Deploy code that writes both and reads the old.
3. Backfill old rows.
4. Deploy code that reads the new.
5. Stop writing the old, then drop it in a later release.

Never ship code and a breaking schema change at the same moment: during rolling deploys both versions run together.

### Senior-level insight
- A lock queue is the hidden danger: an `ALTER TABLE` waits behind a long query, and then every new query waits behind the `ALTER`. Use `SET lock_timeout = '3s'` and retry.
- Backfill in small batches, with throttling, so replication lag and WAL stay under control.
- Test migrations on a production-sized copy.
- Prisma Migrate generates plain SQL. Read it and edit it (for example to add `CONCURRENTLY`, which also needs it to be in its own migration without a transaction).

### Follow-ups interviewers ask
- How do you drop a column safely? Stop using it first, then drop.
- How do you migrate a huge table to a new type? Shadow column and batched copy.
- How do you roll back? Prefer forward fixes; keep changes reversible.

## What are common Prisma pitfalls, and when should you drop to raw SQL? {senior}

### Short answer
Prisma is great for typed CRUD and migrations, but it hides the SQL it generates. Typical pitfalls are N+1 loops, over-fetching, connection exhaustion, lack of some Postgres features, and surprising behavior in transactions. For complex reports, window functions, locking, bulk upserts or special indexes, I use `$queryRaw` or a typed SQL tool.

### Deep dive
**Pitfalls**
- **Too many connections:** each `PrismaClient` has its own pool. Create one instance and reuse it (watch hot reload in Next.js dev, which creates many).
- **Over-fetching:** a plain `findMany` returns every column. Use `select`.
- **Pagination:** `skip/take` with a large `skip` is slow (the DB still scans the skipped rows). Use cursor pagination.
- **Interactive transactions** (`$transaction(async tx => ...)`) hold a connection and have a default 5-second timeout. Do not call external APIs inside.
- **Batch transactions** `$transaction([...])` do not let you use the result of one query in the next.
- **Missing features:** no native support for `FOR UPDATE`, window functions, CTEs, partial indexes (limited), complex `GROUP BY` or `DISTINCT ON`.
- **Large `IN` lists** and big `createMany` can hit the 65535 parameter limit.
- Decimal and BigInt need care when serializing to JSON.

**Raw SQL, safely**
```js
const rows = await prisma.$queryRaw`
  SELECT user_id, sum(total) AS spent,
         rank() OVER (ORDER BY sum(total) DESC) AS rnk
  FROM orders WHERE created_at > ${since}
  GROUP BY user_id`;   // tagged template = parameterized
```
Never use `$queryRawUnsafe` with user input.

### Senior-level insight
- Pragmatic mix: Prisma for 90 percent of simple queries, raw SQL for hot paths and reports. Keep raw SQL in a repository layer, and give it real return types.
- Always enable query logging in development to see what Prisma sends.
- Schema in `schema.prisma` cannot express everything; add custom SQL to migration files (extensions, partial indexes, triggers, RLS).
- Know the migration drift problem: manual DB changes make `migrate dev` ask to reset.

### Follow-ups interviewers ask
- How do you fix `Too many connections` with Prisma? One client, `connection_limit`, PgBouncer.
- Offset vs cursor pagination? See above.
- Prisma vs Drizzle or Kysely? SQL transparency and typing trade-off.

## How do replication, partitioning and sharding differ, and how do you decide when to use each? {staff}

### Short answer
Replication copies the same data to other servers for read scaling and failover. Partitioning splits one big table into pieces inside one database for manageability and speed. Sharding splits data across multiple database servers for write and storage scale. I exhaust simpler options (indexes, caching, replicas, partitioning) before sharding.

### Deep dive
**Replication**
- **Streaming (physical):** replicas replay the primary's WAL. Can be async (small lag, may lose recent commits on failover) or synchronous (no loss, higher write latency).
- **Logical:** replicates changes by table. Useful for upgrades, migrating, and feeding other systems.
- Read replicas scale reads, but have **replication lag**. Reading your own write right after writing may return old data; route that read to the primary.
- Failover: tools like Patroni or a managed service promote a replica.

**Partitioning (declarative)**
```sql
CREATE TABLE events (id bigint, created_at timestamptz, data jsonb)
PARTITION BY RANGE (created_at);
CREATE TABLE events_2026_01 PARTITION OF events
  FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
```
Benefits: partition pruning (queries on a date range touch few partitions), cheap deletion of old data (`DROP` a partition instead of a huge `DELETE`), smaller indexes and faster vacuum. Types: range, list, hash. A unique key must include the partition key.

**Sharding**
Split rows across servers by a shard key (for example `tenant_id`). Brings: cross-shard joins and transactions are hard, rebalancing is painful, and the shard key choice is hard to change. Tools: Citus, Vitess (MySQL), application-level routing.

### Senior-level insight
- Most products never need sharding. A single well-tuned Postgres handles a lot (large machines, tuned indexes, a cache in front).
- Multi-tenant SaaS shards naturally by tenant, which keeps most queries single-shard.
- Choose a shard key with even distribution and that matches your query pattern. Avoid hot shards (sequential IDs, big tenants).
- Partitioning is not a free speedup: queries without the partition key scan all partitions.

### Follow-ups interviewers ask
- How do you handle replication lag? Read-your-writes routing, or sticky reads.
- Consistent hashing vs range sharding? Rebalancing and range scans.
- What breaks with cross-shard transactions? Need 2PC or sagas.

## SQL vs NoSQL: how do you choose? {mid}

### Short answer
I choose by access patterns and consistency needs, not fashion. Relational databases like Postgres are the default for structured data with relationships and transactions. I pick NoSQL when I need something specific: massive horizontal write scale, flexible documents, key-value speed, graph traversal, or time-series.

### Deep dive
| Need | Good fit |
|---|---|
| Relations, transactions, ad hoc queries | PostgreSQL |
| Cache, sessions, counters, rate limits | Redis (key-value) |
| Huge write volume, known key access, global scale | DynamoDB, Cassandra (wide-column) |
| Documents with varying shape | MongoDB, or Postgres `jsonb` |
| Graph traversal | Neo4j |
| Full-text search, logs | Elasticsearch / OpenSearch |
| Metrics, time-series | TimescaleDB, InfluxDB |

Trade-offs:
- SQL gives joins, constraints, strong consistency and flexible queries. Scaling writes beyond one node is harder.
- Many NoSQL stores give up joins and multi-row transactions to scale out, so you must model data around queries up front (for example a DynamoDB single-table design). A new query type can mean a redesign.
- Eventual consistency (in some distributed stores) means reads may be stale. This is fine for a feed, not for money.

Postgres is very flexible: `jsonb` with GIN indexes, full-text search, pgvector, and JSON functions cover many "NoSQL" needs in one system, which reduces operational cost.

### Senior-level insight
- Polyglot persistence has a real cost: more systems to run, back up, and keep in sync. Add one only for a clear reason.
- "Schemaless" really means the schema lives in your application code, and you must handle old shapes forever.
- Start with Postgres, measure, and move specific workloads out when they outgrow it.
- Know CAP at a basic level, and that many databases let you tune consistency per query.

### Follow-ups interviewers ask
- Why not use MongoDB for everything? Joins, transactions, data integrity.
- How would you model many-to-many in DynamoDB? Adjacency lists, duplication.
- When is Postgres not enough? Extreme write scale, specialized search or graph workloads.

## How do CTEs and window functions work, and when would you use them? {mid}

### Short answer
A CTE (`WITH` query) names a subquery so complex SQL reads step by step, and a recursive CTE can walk trees and graphs. Window functions compute values across related rows (ranking, running totals, previous row) without collapsing rows like `GROUP BY` does.

### Deep dive
**CTE**
```sql
WITH recent AS (
  SELECT user_id, sum(total) AS spent
  FROM orders WHERE created_at > now() - interval '30 days'
  GROUP BY user_id
)
SELECT u.name, r.spent FROM recent r JOIN users u ON u.id = r.user_id
WHERE r.spent > 1000;
```
Since Postgres 12, a simple non-recursive CTE used once is inlined, like a subquery. Add `MATERIALIZED` to force it to run once and be reused, or `NOT MATERIALIZED` to force inlining.

**Recursive CTE** (org chart, category tree):
```sql
WITH RECURSIVE tree AS (
  SELECT id, parent_id, name, 0 AS depth FROM categories WHERE parent_id IS NULL
  UNION ALL
  SELECT c.id, c.parent_id, c.name, t.depth + 1
  FROM categories c JOIN tree t ON c.parent_id = t.id
)
SELECT * FROM tree;
```

**Window functions** use `OVER (PARTITION BY ... ORDER BY ...)`:
```sql
SELECT user_id, created_at, total,
  row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn,
  sum(total)   OVER (PARTITION BY user_id ORDER BY created_at) AS running_total,
  lag(total)   OVER (PARTITION BY user_id ORDER BY created_at) AS prev_total
FROM orders;
```
Common use: **top N per group**, filter `rn <= 3` in an outer query. Also `rank()`, `dense_rank()`, `lead()`, `ntile()`, and moving averages with frame clauses.

### Senior-level insight
- Window functions run after `WHERE` and `GROUP BY`, so you cannot filter on them in the same `WHERE`. Wrap in a subquery or CTE.
- Before PG 12, CTEs were optimization fences, which caused slow plans in old code.
- A recursive CTE with a cycle in the data loops forever. Add a depth limit or `CYCLE` detection.
- `DISTINCT ON (user_id)` with `ORDER BY` is a handy Postgres-specific "latest row per group".

### Follow-ups interviewers ask
- `row_number` vs `rank` vs `dense_rank`? Handling of ties.
- GROUP BY vs window function? Collapses rows or not.
- How would you get the latest row per user fast? `DISTINCT ON` or lateral join with index.

## How would you add full-text search and vector search in Postgres? {senior}

### Short answer
For keyword search, use `tsvector` and `tsquery` with a GIN index. For semantic search over embeddings, use the `pgvector` extension, which adds a `vector` type, distance operators and approximate indexes (HNSW or IVFFlat). Together they give hybrid search inside one database.

### Deep dive
**Full-text search**
```sql
ALTER TABLE articles ADD COLUMN search tsvector
  GENERATED ALWAYS AS (to_tsvector('english', title || ' ' || body)) STORED;
CREATE INDEX idx_articles_search ON articles USING GIN (search);

SELECT id, title, ts_rank(search, q) AS score
FROM articles, websearch_to_tsquery('english', 'postgres index tips') q
WHERE search @@ q
ORDER BY score DESC LIMIT 10;
```
It does stemming, stop words and ranking. For typo tolerance use `pg_trgm` (trigram similarity). It is good for many apps; move to Elasticsearch or OpenSearch if you need advanced relevance, facets at scale, or heavy analyzers.

**pgvector**
```sql
CREATE EXTENSION vector;
CREATE TABLE docs (id bigserial PRIMARY KEY, content text, embedding vector(1536));
CREATE INDEX ON docs USING hnsw (embedding vector_cosine_ops);

SELECT id, content FROM docs
ORDER BY embedding <=> $1   -- cosine distance
LIMIT 5;
```
- Operators: `<->` L2, `<=>` cosine, `<#>` negative inner product.
- **HNSW:** better recall and speed, slower to build, more memory. **IVFFlat:** faster to build, needs training data and tuning `lists`/`probes`.
- Indexes are **approximate**: you trade some recall for speed. Without an index, search is exact but scans everything.

**Hybrid search:** combine the vector score and the text score (for example Reciprocal Rank Fusion), which helps RAG retrieval with exact terms like product codes.

### Senior-level insight
- The vector dimension must match your embedding model. Changing models means re-embedding everything.
- Filtering with `WHERE tenant_id = ?` plus an ANN index can return fewer than K results, because the filter applies after the index scan. Check the version's options for iterative scans or use partitioning.
- Store the embedding model name with each row.
- Index build memory (`maintenance_work_mem`) matters for HNSW.

### Follow-ups interviewers ask
- pgvector vs a dedicated vector DB? Simplicity and joins vs scale and features.
- GIN vs GiST for text search? GIN is faster to read, slower to update.
- How do you evaluate retrieval quality? Recall at K on a labelled set.

## How do backups and point-in-time recovery work in Postgres? {senior}

### Short answer
There are two kinds: logical backups (`pg_dump`, SQL or data export) and physical backups (a copy of the data files). For serious systems you take a base backup and continuously archive the WAL, which lets you restore to any moment (PITR). A backup is only real if you have tested restoring it.

### Deep dive
**Logical:** `pg_dump -Fc db > db.dump`, restore with `pg_restore`. Portable across versions, can restore single tables. Slow for big databases and only captures one moment. No PITR.

**Physical + WAL archiving:**
1. `pg_basebackup` (or a tool like pgBackRest, WAL-G, Barman) takes a base copy of the cluster.
2. With `archive_mode = on` and an `archive_command`, each finished WAL segment is shipped to object storage (S3).
3. To recover: restore the base backup, set `restore_command` and `recovery_target_time = '2026-03-01 10:14:00'`, and start Postgres. It replays WAL up to that moment, so you can recover to just before someone ran `DELETE` without a `WHERE`.

```
# postgresql.conf during recovery
restore_command = 'wal-g wal-fetch %f %p'
recovery_target_time = '2026-03-01 10:14:00+00'
recovery_target_action = 'promote'
```

Replicas are **not** backups: a bad `DROP TABLE` replicates instantly.

Two business numbers drive the design:
- **RPO** (how much data can we lose): continuous WAL archiving gives seconds.
- **RTO** (how long can we be down): restoring a large base backup takes time; frequent base backups and replicas reduce it.

### Senior-level insight
- Test restores on a schedule and measure the real RTO. Untested backups fail when you need them.
- Keep backups in a different account or region, encrypted, with retention and immutability to survive ransomware or credential compromise.
- Managed services (RDS, Cloud SQL, Neon) offer PITR, but still check the retention window and cross-region copies.
- Monitor WAL archive failures. If archiving stalls, WAL piles up on disk and can fill it.
- Backups of large `jsonb` or bloated tables are bigger and slower, so vacuum health matters here too.

### Follow-ups interviewers ask
- Logical vs physical backup? Portability vs speed and PITR.
- What are RPO and RTO? Data loss tolerance and downtime tolerance.
- How do you upgrade major versions with low downtime? Logical replication, or `pg_upgrade`.
