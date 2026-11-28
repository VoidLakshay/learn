---
id: scenarios-debugging
title: Production Scenarios & Debugging
group: Design & Practice
icon: 🔥
summary: Structured investigations for slow APIs, leaks, blocked event loops, database problems, races, stampedes, bad deploys, incidents and graceful degradation.
---

## Your API suddenly became slow, and p99 latency spiked while the average looks fine. How do you investigate? {mid}

### Short answer
I first define the symptom with data: which endpoints, since when, how big. Then I check what changed (deploys, traffic, config, dependencies), and walk the request path from the edge to the database using metrics and traces. For p99 specifically, I look for something that hits only a few requests: GC pauses, lock waits, cold caches, retries or one slow dependency.

### Deep dive
A fixed order saves time:
1. **Scope**: one endpoint or all? One region or all? Compare p50, p95, p99. If only p99 moved, it is a tail problem.
2. **What changed**: deploys, feature flags, config, traffic mix, a data size threshold, a cron job, a dependency release.
3. **Signals**: use the RED method (rate, errors, duration) per endpoint, and USE (utilisation, saturation, errors) for CPU, memory, connections, disk.
4. **Trace a slow request**: a distributed trace shows which span is slow: database, Redis, external API, or your own code.
5. **Narrow down** with the most likely causes: slow query or lock wait, connection pool exhaustion (requests wait for a free connection), event loop blocked, a downstream call without timeout, GC pause, CPU throttling in containers, noisy neighbour.

Why average hides tail: if 1 percent of requests take 3 seconds and the rest take 50ms, the average is about 80ms but users with many requests per page load will often hit the slow one. Fan-out makes it worse: a page that calls 10 services meets a slow one 10 times more often.

Tail causes to check: retries stacking, timeouts set too high, queueing at saturation (latency grows sharply when utilisation passes about 70 to 80 percent), and cache misses.

### Senior-level insight
- Mitigate first if users are hurting: roll back, scale out, disable the feature. Then find the root cause.
- Use percentiles and histograms, never only averages.
- Good senior answer includes the fix and the guardrail: timeouts, alerts on p99, load tests.

### Follow-ups interviewers ask
- How do you find which dependency is slow? (Traces with spans.)
- Why do queues cause sudden latency jumps near saturation? (Queueing theory, nonlinear growth.)
- What would you add so you detect this earlier? (SLO alerts, tracing.)

## How do you find and fix a memory leak in a Node.js service? {senior}

### Short answer
I confirm the leak by watching heap usage after garbage collection over time. Then I take heap snapshots at two points, compare them in Chrome DevTools to see which objects grow, and follow the retaining path to the code that holds them. Common causes are unbounded caches, listeners never removed, and closures holding big objects.

### Deep dive
**Confirm**: RSS growing is not always a leak. Check `process.memoryUsage()` or metrics for `heapUsed` after GC. A sawtooth that returns to the same base is healthy. A rising base is a leak. Also check external memory like Buffers.

**Capture**:
```js
// run with: node --inspect server.js
const v8 = require('node:v8');
process.on('SIGUSR2', () => {
  const file = v8.writeHeapSnapshot();
  console.log('snapshot written', file);
});
```
Take snapshot A, apply load for a few minutes, take snapshot B. In DevTools, use the "Comparison" view and sort by size delta and count.

**Typical culprits**:
- A `Map` or object used as a cache with no size limit or TTL.
- `emitter.on(...)` inside a request handler, never removed (Node warns after 10 listeners).
- Closures keeping large request objects alive, timers that are never cleared.
- Global arrays for logs or metrics with high-cardinality labels.
- Promises that never settle, holding their context.

**Fix**: bound the cache (LRU with max size), remove listeners, use `WeakMap` for object-keyed metadata, clear timers, and stream data instead of buffering.

### Senior-level insight
- Set `--max-old-space-size` sensibly for the container so the process fails before the OOM killer, and make sure the service restarts cleanly. A restart is a mitigation, not a fix.
- Add a memory alert on the post-GC heap trend.
- Reproduce with a load test before and after the fix to prove it.

### Follow-ups interviewers ask
- How do you tell a leak from normal growth? (Post-GC baseline.)
- How would you debug in production safely? (Snapshot one instance, take it out of rotation.)
- What is a WeakMap good for? (Caches keyed by objects without blocking GC.)

## The Node.js server stops responding even though CPU on other cores looks fine. How do you find a blocked event loop? {senior}

### Short answer
Node runs your JavaScript on one thread. A long synchronous task, like a big JSON parse, a heavy regex or a CPU loop, blocks every request. I measure event loop delay, capture a CPU profile to find the hot function, and then move that work off the main thread or make it incremental.

### Deep dive
**Detect**: monitor event loop lag with `perf_hooks.monitorEventLoopDelay`:
```js
const { monitorEventLoopDelay } = require('node:perf_hooks');
const h = monitorEventLoopDelay({ resolution: 20 });
h.enable();
setInterval(() => {
  console.log('p99 loop delay ms', h.percentile(99) / 1e6);
  h.reset();
}, 5000);
```
If p99 delay is far above a few ms, something is blocking.

**Find**: use `node --cpu-prof` or `--inspect` and record a CPU profile while it happens. A flame graph shows the function holding the thread. In production, use a sampling profiler on one instance.

**Common causes**:
- `JSON.parse` or `JSON.stringify` on very large payloads.
- Catastrophic regex backtracking (ReDoS) on user input.
- Sync APIs like `fs.readFileSync`, `crypto.pbkdf2Sync`, or sync compression in a request path.
- Big loops over large arrays, sorting thousands of items per request.
- A hot `for` loop in a template renderer.

**Fix**:
- Move CPU work to `worker_threads` or a separate worker service/queue.
- Use streaming parsers. Break loops into chunks with `setImmediate`.
- Replace risky regex, add input length limits.
- Use async versions of crypto and fs calls.

### Senior-level insight
- Health checks run on the same loop. A blocked loop makes the load balancer think the pod is dead, which can cause restart storms.
- libuv's thread pool (default size 4) is shared by fs, dns lookup and crypto. Saturating it also causes stalls even if the loop is free.
- Add input size limits at the edge. They are the cheapest protection.

### Follow-ups interviewers ask
- When would you use worker threads versus clustering? (CPU task versus more request capacity.)
- What is ReDoS and how do you prevent it? (Safe regex, limits, timeouts.)
- Why did the health check fail? (Same loop is blocked.)

## Postgres CPU is at 100% and queries are slow. How do you investigate? {senior}

### Short answer
I look at what is running right now with `pg_stat_activity`, then at the heaviest queries over time with `pg_stat_statements`. For the top query I read `EXPLAIN (ANALYZE, BUFFERS)`, and usually the fix is an index, a rewritten query, or fewer calls. I mitigate first by cancelling bad queries or adding capacity.

### Deep dive
**Now**:
```sql
SELECT pid, state, now() - query_start AS runtime, wait_event_type, query
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY runtime DESC;
```
Cancel a runaway with `pg_cancel_backend(pid)`, or `pg_terminate_backend(pid)` if needed.

**Over time**: `pg_stat_statements` shows total time, calls and mean time per query shape. Sort by total time. A cheap query called 50,000 times a minute can cost more than one slow report.

**Per query**: `EXPLAIN (ANALYZE, BUFFERS)` shows the real plan. Look for:
- Sequential scans on big tables where an index should be used.
- Big gap between estimated and actual rows (stale statistics: run `ANALYZE`).
- Sorts or hash joins spilling to disk.
- Nested loops over huge row counts.

**Common causes**: missing or wrong index (column order in composite indexes), a function on an indexed column that prevents index use, `OFFSET` pagination on large tables, `SELECT *` with big JSON columns, too many connections each running queries, autovacuum falling behind (bloat), and a plan change after a data growth threshold.

**Fix**: add the index with `CREATE INDEX CONCURRENTLY`, rewrite the query, use keyset pagination, cache hot reads, add a read replica for reports, use a connection pooler like PgBouncer.

### Senior-level insight
- Do not add indexes blindly. Each index slows writes and uses memory.
- A sudden change usually has a trigger: a deploy, a new feature, or table growth. Ask what changed.
- Set `statement_timeout` for web queries to protect the database from one bad query.

### Follow-ups interviewers ask
- How do you add an index without locking writes? (`CONCURRENTLY`.)
- What does a high connection count do to Postgres? (Memory and context-switch overhead, use a pooler.)
- What if the plan is good but it is still slow? (Too many calls, I/O, bloat.)

## How do you detect and fix an N+1 query problem in production? {mid}

### Short answer
N+1 means one query to get a list and then one extra query per item. I detect it with query logs, traces showing many near-identical queries per request, or ORM query counts. I fix it by batching: a join, `include` in Prisma, or an `IN` query, or a DataLoader in GraphQL.

### Deep dive
**Symptoms**: a request is slow only for large lists, the database shows thousands of calls per minute of a tiny query, and traces show a "comb" of repeated spans.

**Example in Prisma**:
```js
// N+1: 1 query for posts, then 1 query per post
const posts = await prisma.post.findMany();
for (const p of posts) {
  p.author = await prisma.user.findUnique({ where: { id: p.authorId } });
}

// Fixed: one or two queries
const posts2 = await prisma.post.findMany({ include: { author: true } });
```
Prisma's `include` runs a second batched query with `IN (...)` or a join, depending on the strategy. You can also fetch authors with `findMany({ where: { id: { in: ids } } })` and map in memory.

**Detect in CI**: count queries per request in tests and fail if above a budget. In production, use `pg_stat_statements` for high `calls` counts or tracing tools.

**Fix options**:
- Eager loading (`include`, joins).
- Batch with `IN` and a lookup map.
- DataLoader to batch per tick in GraphQL resolvers.
- Denormalise or cache for read-heavy fields.

### Senior-level insight
- Eager loading can over-fetch. Select only the fields you need, and avoid huge joins that multiply rows.
- Cap list sizes with pagination so the worst case is bounded.
- Add a query count assertion to critical endpoint tests so it does not come back.

### Follow-ups interviewers ask
- When is a join worse than separate queries? (Row multiplication in one-to-many joins.)
- How does DataLoader work? (Collects keys per tick and issues one batch.)
- How do you stop this regressing? (Query budget tests, tracing alerts.)

## What causes deadlocks in a database, and how do you handle them in production? {senior}

### Short answer
A deadlock happens when two transactions each hold a lock the other needs. Postgres detects it and aborts one with error `40P01`. I fix it by locking rows in a consistent order, keeping transactions short, and retrying the aborted transaction safely.

### Deep dive
**Classic example**: transaction A updates row 1 then row 2. Transaction B updates row 2 then row 1. If they interleave, A waits for B's lock on row 2 and B waits for A's lock on row 1. Postgres notices after `deadlock_timeout` (default 1 second), and cancels one of them.

```sql
-- Tx A: UPDATE accounts SET bal = bal - 10 WHERE id = 1;
-- Tx B: UPDATE accounts SET bal = bal - 10 WHERE id = 2;
-- Tx A: UPDATE accounts SET bal = bal + 10 WHERE id = 2;  -- waits for B
-- Tx B: UPDATE accounts SET bal = bal + 10 WHERE id = 1;  -- deadlock
```

**Investigate**: the Postgres log shows the deadlock detail with the queries and processes involved. Turn on `log_lock_waits`. Check `pg_locks` joined with `pg_stat_activity` for current waits.

**Prevent**:
- Always touch rows in the same order, for example sort by id before updating many rows.
- Keep transactions small. Do not call external APIs while holding locks.
- Use `SELECT ... FOR UPDATE` in a consistent order, or `SKIP LOCKED` for queue-like workloads.
- Use proper indexes, because scans that lock more rows increase conflicts.
- Foreign key checks also take locks, which can surprise you.

**Handle**: wrap business transactions in a retry (with a limit and jitter) for deadlock and serialization errors. The operation must be idempotent.

### Senior-level insight
- Deadlocks are normal in busy systems. The goal is fewer of them and safe retries.
- Long transactions are the usual root cause. Look for "idle in transaction" sessions.
- Application-level locks (like Redis locks) can deadlock too, and need timeouts.

### Follow-ups interviewers ask
- Deadlock versus lock timeout versus slow query? (Cycle versus waiting versus working.)
- What does `SKIP LOCKED` do? (Skips rows locked by others, good for job queues.)
- How do you retry safely? (Idempotency and bounded retries.)

## Customers were charged twice. How do you investigate and prevent a race condition like a double charge? {senior}

### Short answer
Double charges come from the same request being processed twice at the same time: user double click, client retry, or a duplicated queue message. I find the duplicates in logs, then fix it with idempotency keys backed by a unique constraint in the database, plus proper locking or atomic updates, so a second attempt cannot repeat the effect.

### Deep dive
**Investigate**: get the affected order ids, compare timestamps and request ids. Look for two requests milliseconds apart, retries after a timeout (the first one actually succeeded), or a webhook delivered twice. Check whether "check then act" logic exists: `if (!order.paid) charge()`. Two concurrent requests can both see `paid = false`.

**Fix 1: idempotency key**. The client sends a unique key per payment attempt. The server stores it with a unique constraint:
```js
async function pay(key, orderId) {
  try {
    await db.query(
      'INSERT INTO payment_attempts(idem_key, order_id) VALUES ($1,$2)',
      [key, orderId]
    ); // unique(idem_key)
  } catch (e) {
    if (e.code === '23505') return loadPreviousResult(key); // duplicate
    throw e;
  }
  return chargeProvider(orderId, { idempotencyKey: key });
}
```
Also pass the key to the payment provider, since providers like Stripe support idempotency keys.

**Fix 2: atomic state change**:
```sql
UPDATE orders SET status = 'paid' WHERE id = $1 AND status = 'pending';
-- check rows affected = 1 before charging
```
**Other tools**: `SELECT ... FOR UPDATE`, advisory locks, serializable transactions, and a unique constraint on (order_id, charge purpose).

**Repair**: refund duplicates, notify customers, reconcile with the provider's records.

### Senior-level insight
- A Redis lock alone is weak: it can expire during a slow call. Prefer database constraints as the final guard.
- Message queues are at-least-once, so consumers must be idempotent.
- Reconciliation jobs against the provider catch what code misses.

### Follow-ups interviewers ask
- What if the charge succeeded but we crashed before saving? (Idempotency at provider, reconcile.)
- How long do you keep idempotency keys? (Longer than the client's retry window, such as 24 hours.)
- Optimistic versus pessimistic locking here? (Conflict rate and cost.)

## After a deploy, the cache was cold and the database got overwhelmed. What is a cache stampede and how do you prevent it? {senior}

### Short answer
A cache stampede is when many requests miss the same key at once and all hit the database to rebuild it. I prevent it with request coalescing (only one request rebuilds), TTL jitter, stale-while-revalidate, and cache warming before cutting over traffic.

### Deep dive
**Why it happens**: a hot key expires, or a deploy or restart empties the cache. 5,000 requests per second see a miss and each runs the expensive query. The database slows down, rebuilds take longer, and more requests pile up: a feedback loop.

**Defences**:
- **Single flight / coalescing**: within a process, share the in-flight promise.
```js
const inflight = new Map();
async function getCached(key, load, ttl) {
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);
  if (inflight.has(key)) return inflight.get(key);
  const p = load().then(async (v) => {
    await redis.set(key, JSON.stringify(v), 'EX', ttl);
    return v;
  }).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
```
- **Distributed lock** (`SET key NX PX`) so only one instance rebuilds across the fleet, others wait briefly or serve stale data.
- **TTL jitter**: add random seconds so many keys do not expire together.
- **Stale-while-revalidate**: serve the old value while one worker refreshes it.
- **Warm the cache** before a deploy for the hottest keys, and do rolling deploys so only part of the cache is lost.
- **Protect the database**: rate limit rebuilds, use a pool limit, circuit breaker.

### Senior-level insight
- Also watch cache penetration (requests for keys that never exist). Cache negative results briefly.
- Per-process single flight is cheap and removes most of the load. A distributed lock is stronger but adds failure modes (lock expiry).
- A cold cache after a restart should be a planned scenario in load tests.

### Follow-ups interviewers ask
- What if the lock holder dies? (Lock TTL, fallback.)
- Stale data versus fresh data trade-off? (Business tolerance per key.)
- How do you test it? (Flush cache in staging under load.)

## Your RabbitMQ queue backlog keeps growing. How do you investigate and fix it? {senior}

### Short answer
A growing queue means messages arrive faster than they are processed, or consumers are stuck. I check publish rate versus consumer ack rate, consumer count, and prefetch, look for slow or failing handlers and redelivery loops, then scale consumers or fix the slow step, with a dead-letter queue for poison messages.

### Deep dive
**Measure**:
- Publish rate, deliver rate, ack rate, `messages_ready` versus `messages_unacknowledged`.
- Consumer count and consumer utilisation.
- Message age if you track it. Backlog size alone is less useful than time in queue.

**Causes**:
1. **Slow consumers**: a downstream API or database is slow. Check handler duration percentiles.
2. **Poison message**: a message always fails and is requeued in a loop, blocking progress. Look for a high redelivered rate.
3. **Not enough consumers or prefetch too low or too high**: a high prefetch lets one consumer hoard messages while others idle.
4. **Traffic burst or a producer bug** publishing duplicates.
5. **Unacked messages stuck**: consumers hold messages but never ack (a hung handler).

**Fixes**:
- Scale consumers horizontally if the work is parallel and the downstream can take it.
- Set a retry limit and use a dead-letter exchange with delayed retry and backoff.
- Make handlers idempotent and set timeouts.
- Tune prefetch (`channel.prefetch(n)`) to match handler time.
- Batch work, or split into separate queues by priority.
- Apply back-pressure: limit producers, or shed low priority work.

### Senior-level insight
- Scaling consumers can overload the database. Fix the real bottleneck.
- Alert on message age and consumer count, not only queue length.
- Plan the drain: a huge backlog may take hours, so prioritise fresh traffic first if you can.

### Follow-ups interviewers ask
- At-least-once versus exactly-once? (At-least-once plus idempotent consumers.)
- What goes in a DLQ and who looks at it? (Failed messages, with alerts and a replay tool.)
- How do you keep ordering with many consumers? (Partition by key.)

## A bad deploy just reached production. How do you roll back, and what deploy strategy reduces this risk? {senior}

### Short answer
I stabilise first: roll back to the last good version or turn off the feature flag, confirm recovery with metrics, then investigate. To reduce risk, I use progressive delivery: canary or blue-green deploys with automatic rollback on error rate or latency, feature flags, and backward-compatible database migrations.

### Deep dive
**During the incident**:
- Rolling back code is usually faster and safer than a hot fix. Keep the previous artifact ready and make rollback a one-command action.
- Feature flags allow turning off a change without a deploy.
- Confirm with dashboards: error rate, latency, business metrics.

**The hard part: the database.** Code can roll back, data changes often cannot. Use the expand and contract pattern:
1. Expand: add the new column or table (nullable, no lock-heavy changes).
2. Deploy code that writes both and reads old or new.
3. Backfill in batches.
4. Switch reads to the new column.
5. Contract: remove the old column in a later release.
Never ship a deploy that needs the migration and cannot run with the old schema.

**Strategies**:
- **Rolling**: replace instances gradually. Simple, but both versions run together, so they must be compatible.
- **Blue-green**: switch traffic between two full environments. Fast rollback, double cost.
- **Canary**: send 1 to 5 percent of traffic to the new version, compare metrics, then increase. Best for catching problems early.

**Gates**: health checks, smoke tests, error budget alerts, and automatic rollback if the canary is worse than baseline.

### Senior-level insight
- Small, frequent deploys are safer than big releases.
- Avoid Friday risk without needing a Friday ban: good automation makes deploys boring.
- Version your APIs and message formats so old and new code can coexist.

### Follow-ups interviewers ask
- What if the migration already ran? (Expand and contract, forward fix.)
- How do you decide rollback versus fix forward? (Time to recover and risk.)
- What metrics gate a canary? (Errors, latency, saturation, business KPIs.)

## How do you deal with flaky tests in a CI pipeline? {mid}

### Short answer
I treat flaky tests as bugs with a cause, not noise. I measure the flake rate, quarantine the worst tests so they do not block the team, and then find the root cause: shared state, timing, randomness, order dependence or real concurrency bugs in the code.

### Deep dive
**Measure**: track pass or fail per test over many runs. A test that fails sometimes on the same commit is flaky. Many CI tools can rerun to detect it.

**Typical causes**:
- **Timing**: `sleep(500)` instead of waiting for a condition. Fix with polling or events (`await waitFor(...)`).
- **Shared state**: tests share a database, global variable or file. Fix with isolation: a fresh schema or transaction rollback per test, unique data.
- **Order dependence**: one test relies on another. Run in random order to expose it.
- **Time and randomness**: use fake timers and seeded random values.
- **Network and external services**: mock them or use a local stub.
- **Resource limits** in CI: slow machines, parallel runs fighting for ports.
- **A real race condition** in production code. Do not ignore this one.

**Process**:
1. Reproduce by running the test in a loop, and in CI conditions (parallel, slow CPU).
2. Fix the cause, not with retries.
3. Quarantine if you cannot fix quickly: mark it, ticket it, with an owner and a deadline.
4. Allow limited automatic retries only as a safety net, and report retried tests.

### Senior-level insight
- Flaky tests destroy trust, and people begin to ignore red builds.
- Keep a test pyramid: many fast unit tests, fewer integration tests, few end to end. End to end tests flake most.
- Make flake rate a visible team metric.

### Follow-ups interviewers ask
- Should you auto-retry failed tests? (Limited, and report them.)
- How do you isolate database tests? (Transactions, per-test schema.)
- How do you test async code reliably? (Wait for conditions, fake timers.)

## Your React app is slow on low-end devices, and memory grows the longer users stay on the page. How do you investigate? {senior}

### Short answer
I profile on a throttled CPU with the browser Performance and React Profiler tabs, find long tasks and needless re-renders, and then reduce work: split the bundle, virtualise long lists, memoise carefully, and move heavy work off the main thread. For growing memory I compare heap snapshots to find detached DOM nodes, listeners and timers that are never cleaned up.

### Deep dive
**Slowness**:
1. Test on real or throttled hardware (4x to 6x CPU slowdown). Low-end phones are often 5 to 10 times slower than a developer laptop.
2. Measure: Core Web Vitals (LCP, INP, CLS), long tasks over 50ms, bundle size, hydration time.
3. React Profiler: find components that render often or slowly, and why they rendered.
4. Fixes: code splitting and lazy loading, remove heavy libraries, virtualise lists (windowing), debounce input, avoid creating new object or function props for memoised children, use `useMemo` only where profiling shows benefit, use transitions (`useTransition`) for non-urgent updates, optimise images, and use a web worker for heavy computing.

**SPA memory leak**:
- Heap snapshots before and after repeating an action (open and close a modal 20 times). Search for "Detached" DOM nodes.
- Typical causes: `addEventListener`, `setInterval`, websocket or observer subscriptions that are not removed in the effect cleanup; global stores that keep growing; closures holding large data; stale caches of fetched data.
```js
useEffect(() => {
  const onResize = () => setWidth(window.innerWidth);
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}, []);
```
- Also abort fetches on unmount (`AbortController`) and limit cache size in data libraries.

### Senior-level insight
- Measure real users (RUM), not only lab tests. Segment by device class.
- Set performance budgets in CI for bundle size.
- Removing work beats optimising work: render less, fetch less, ship less JavaScript.

### Follow-ups interviewers ask
- When is `React.memo` harmful? (Comparison cost with little benefit.)
- What is INP and how do you improve it? (Responsiveness, break up long tasks.)
- How does virtualisation help? (Renders only visible rows.)

## You see hydration errors in production that you cannot reproduce locally. How do you debug them? {senior}

### Short answer
A hydration error means the HTML rendered on the server is different from what React renders first in the browser. I look at which content differs: usually time, random values, locale, user-specific data, `window` or `localStorage` use during render, invalid HTML nesting, or browser extensions and CDN rewriting. Then I make the first client render match the server and move the browser-only logic into effects.

### Deep dive
**Why production only**:
- Different data or time zone: server renders in UTC, user is in another zone. `new Date().toLocaleString()` differs.
- Random ids or `Math.random()` in render. Use `useId` instead.
- Branches like `typeof window !== 'undefined'` inside render, which change output between server and client.
- Reading cookies, `localStorage` or `navigator` during the first render.
- Invalid HTML nesting, like `<div>` inside `<p>` or a `<table>` without `<tbody>`, which the browser repairs before React sees it.
- Cached HTML (CDN) from an older deploy served with newer JavaScript.
- Browser extensions, translation tools or proxies that change the DOM. Minifiers in a CDN can also alter HTML.

**Debug**:
1. Get the exact error message (React shows a diff in recent versions in development). In production, use error monitoring with the component stack and sourcemaps, and record URL, user agent and locale.
2. Try to reproduce with the same time zone, locale and data.
3. Compare "view source" with the hydrated DOM.

**Fix patterns**:
```jsx
function Clock() {
  const [now, setNow] = useState(null);
  useEffect(() => setNow(new Date()), []);
  return <span>{now ? now.toLocaleTimeString() : ''}</span>;
}
```
Render a stable placeholder first, then update after mount. For truly client-only parts, use dynamic import with SSR disabled, or `suppressHydrationWarning` for tiny, known differences like timestamps.

### Senior-level insight
- Hydration mismatches can cost performance because React may discard server HTML and re-render on the client.
- Ensure HTML and JS bundles come from the same deploy (cache headers, skew protection).
- Add a lint rule or test that renders pages in different time zones.

### Follow-ups interviewers ask
- What does `useId` solve? (Stable ids across server and client.)
- What is deployment version skew? (Old HTML with new JS.)
- When is `suppressHydrationWarning` acceptable? (One-level text differences you know are safe.)

## A secret (API key or database password) was leaked in a public repository. What do you do? {senior}

### Short answer
Treat it as compromised right away. First rotate or revoke the secret, then check logs for misuse, then clean up and prevent a repeat. Deleting the commit is not enough because the secret is already in history and may have been copied by bots within minutes.

### Deep dive
**Immediate steps** (in this order):
1. **Revoke and rotate** the credential at the provider. Do this first, even before removing it from Git.
2. **Assess exposure**: how long was it public, what permissions did it have, which systems does it reach?
3. **Look for abuse**: provider audit logs, cloud access logs, unusual billing, new users or keys, data access. Check for lateral use of the same secret elsewhere.
4. **Contain**: restrict network access, invalidate sessions or tokens that the secret could have signed (for example, rotating a JWT signing key logs everyone out).
5. **Clean the repo**: remove from history with `git filter-repo` or BFG, force push, and ask forks and caches to be removed. Understand that this is cleanup, not safety.
6. **Notify**: security team, and if user data was accessed, legal and users as required by law and policy.

**Prevent**:
- Secrets in a manager (Vault, cloud secret manager) or environment variables injected at runtime, never in code.
- Pre-commit and CI secret scanning (gitleaks, GitHub secret scanning with push protection).
- Short-lived, least-privilege credentials, and separate keys per environment.
- Rotation as a routine, so rotating is easy and not scary.
- `.env` in `.gitignore`, with `.env.example` committed.

**Write a blameless postmortem**: how did it get committed and why did tooling not stop it.

### Senior-level insight
- Speed matters: automated scanners find exposed keys within minutes.
- If rotation is painful, the incident is worse. Design for easy rotation.
- Check for the same secret in logs, build artifacts, and Docker images.

### Follow-ups interviewers ask
- Is removing the commit enough? (No. Rotate first.)
- How do you handle a leaked JWT signing key? (Rotate, invalidate tokens.)
- How do you stop this in CI? (Secret scanning, push protection.)

## Two services disagree about the same data (for example, order is paid in one and pending in another). How do you find and fix data inconsistency? {staff}

### Short answer
First I find how big the gap is and which side is the source of truth. Then I find the failure that caused it: lost or duplicated events, a partial failure after a write, out-of-order messages, or a bug. I repair with a replay or reconciliation job and then fix the design with the outbox pattern, idempotent consumers and periodic reconciliation.

### Deep dive
**Investigate**:
- Decide the source of truth per entity. One service owns each fact.
- Query for mismatches and measure: how many, since when, which pattern (all after a certain deploy, only some customers).
- Trace one example end to end through logs and events.

**Common root causes**:
- **Dual write**: the service writes to its database and then publishes an event. If it crashes between the two, the event is lost.
- **At-least-once delivery** with a non-idempotent consumer: duplicates apply twice.
- **Out-of-order events**: an older "pending" arrives after "paid" and overwrites it. Use version numbers or timestamps and ignore older updates.
- **Failed consumer** with messages sent to a DLQ and forgotten.
- **Retries after timeouts** where the first call actually succeeded.
- Clock differences and schema changes.

**Fix the cause**:
- **Transactional outbox**: write the event to an outbox table in the same transaction as the data. A relay publishes it later. This gives at-least-once without losing events.
- **Idempotent consumers**: store processed event ids, or use upserts with version checks.
- **Sagas** with compensations for multi-step workflows across services.
- **Reconciliation jobs**: regularly compare both sides and repair, or alert.

**Repair now**: replay events from the log, or run a one-off script that re-syncs from the source of truth, with a dry run first.

### Senior-level insight
- Distributed transactions across services are rarely worth it. Accept eventual consistency and design for it.
- Show users honest states ("processing") instead of guessing.
- Monitor lag and DLQ size as first-class metrics.

### Follow-ups interviewers ask
- Outbox versus change data capture? (Both work. CDC reads the log and needs less app code.)
- How do you ensure ordering? (Partition key, version checks.)
- When would you pick two-phase commit? (Rarely, when strong consistency is required and the system supports it.)

## How do you run an incident and write a good postmortem? {senior}

### Short answer
During an incident I assign clear roles (incident lead, communicator, investigators), mitigate first, update stakeholders on a fixed schedule, and keep a timeline. Afterwards I write a blameless postmortem covering impact, timeline, root causes, what went well or badly, and action items with owners and dates.

### Deep dive
**During**:
1. **Declare** it, set a severity, and open one channel and one shared document.
2. **Roles**: the incident commander coordinates and decides, someone communicates to users and leadership, others investigate. The commander does not debug.
3. **Mitigate before diagnosing**: rollback, feature flag, failover, scale, or shed load.
4. **Hypothesis driven**: state a guess, test it, record the result. Avoid everyone changing things at once.
5. **Communicate** every 15 to 30 minutes, even if the update is "no new information".
6. **Handoff** for long incidents so people can rest.
7. **Close** when metrics are stable, and name the follow-up owner.

**Postmortem sections**:
- Summary and impact (users, duration, money).
- Timeline with timestamps: detection, response, mitigation, resolution.
- Root cause and contributing factors. Ask "why" repeatedly, but stay on systems: why could one change take down the service?
- What went well, what went badly, where we got lucky.
- Action items: specific, owned and dated. For example "add a lock timeout alert, owner A, due next sprint". Mix quick fixes and deeper ones.
- Measure: time to detect, time to mitigate.

**Blameless** does not mean no accountability. It means we assume people acted reasonably with the information they had, and we fix the system that let a mistake cause harm.

### Senior-level insight
- Track action items to completion. Postmortems without follow-through are theatre.
- Review patterns across incidents, not only single ones.
- Define SLOs and an error budget so you decide when reliability work beats features.

### Follow-ups interviewers ask
- How do you decide severity? (User impact and scope.)
- What do you do when the cause is unknown after an hour? (Wider mitigation, more help, escalate.)
- How do you avoid blame in practice? (Language, focus on system causes.)

## How do you design a system for graceful degradation? {staff}

### Short answer
I decide up front which features are essential and which are optional, then design so that when a dependency fails or load spikes, the core still works. Tools are timeouts, circuit breakers, bulkheads, load shedding, fallbacks like cached or default data, and feature flags to turn off expensive parts.

### Deep dive
**Start with the business**: for a shop, browsing and checkout are core. Recommendations, reviews and analytics are optional. Write this down as tiers and match your alerts and capacity to it.

**Building blocks**:
- **Timeouts everywhere**: never wait forever. Set them shorter than the caller's timeout.
- **Retries with backoff and jitter**, and a retry budget. Naive retries multiply load during an outage (a retry storm).
- **Circuit breaker**: after repeated failures, stop calling the dependency for a while and fail fast, then probe to recover.
- **Bulkheads**: separate thread pools, connection pools or queues per dependency, so one slow service cannot use up all resources.
- **Fallbacks**: serve cached or stale data, default content, or a simplified response. For an AI feature, fall back from the LLM to a cached answer or a plain search.
- **Load shedding and rate limiting**: reject low-priority or excess requests early with `429` or `503` and `Retry-After`, protecting the core.
- **Queues for async work** so spikes become delay instead of failure.
- **Feature flags / kill switches** to disable heavy features during an incident.
- **Idempotency** so retries are safe.

**Simple example**:
```js
async function getRecommendations(userId) {
  try {
    return await withTimeout(recoClient.get(userId), 300);
  } catch {
    return cache.get('popular-items') ?? []; // degrade, do not fail the page
  }
}
```

**Test it**: chaos tests, dependency failure drills, and load tests that go beyond expected peak.

### Senior-level insight
- Degradation must be visible: metrics for fallback rate, so silent degradation does not hide a long outage.
- A fallback has to be tested too. An untested fallback often fails when needed.
- Design the user message: honest and calm ("Recommendations are unavailable").

### Follow-ups interviewers ask
- Circuit breaker states? (Closed, open, half-open.)
- What is a retry storm? (Clients retrying amplify the overload.)
- How do you choose what to shed first? (By priority tiers.)
