---
id: redis-caching-queues
title: Redis, Caching & Message Queues
group: Data & Infra
icon: 🧰
summary: Redis data structures, persistence, eviction, caching patterns, locks, rate limiters, RabbitMQ, delivery guarantees, BullMQ, outbox pattern and queue failure handling.
---

## What are the main Redis data structures and what is each one good for? {mid}

### Short answer
Redis is a data structure server, not just a key-value store. Strings, hashes, lists, sets, sorted sets, streams, bitmaps, HyperLogLog and geospatial indexes each fit a different job. Picking the right structure is what makes Redis useful beyond simple caching.

### Deep dive
- **String**: bytes up to 512 MB. Use for cached JSON, counters (`INCR` is atomic), and locks (`SET NX`).
- **Hash**: field-value map under one key. Good for objects like a user profile; you can update one field without rewriting the whole value.
- **List**: linked list of strings. `LPUSH`/`RPOP` makes a simple queue. `BLPOP` blocks until an item arrives.
- **Set**: unique members, with `SINTER`/`SUNION`. Good for tags, "who liked this", unique visitors.
- **Sorted set (ZSET)**: members with a score, kept in order (skip list plus hash table). Good for leaderboards, delayed job queues (score = run time), sliding window rate limiters.
- **Stream**: append-only log with consumer groups. Good for event pipelines.
- **Bitmap / HyperLogLog**: bitmaps for daily active flags (1 bit per user); HyperLogLog counts unique items approximately with about 12 KB and roughly 0.81% error.
- **Geo**: store coordinates and query by radius (built on sorted sets).

```js
// Leaderboard with a sorted set
await redis.zadd('lb', 1500, 'alice', 900, 'bob');
await redis.zincrby('lb', 200, 'bob');
const top = await redis.zrevrange('lb', 0, 9, 'WITHSCORES'); // top 10
```

### Senior-level insight
Most operations are O(1) or O(log N), but some are O(N): `KEYS *`, `SMEMBERS` on a huge set, `HGETALL` on a huge hash, `LRANGE 0 -1`. Because Redis runs commands on one thread, one slow command blocks everyone. Use `SCAN`, `SSCAN`, `HSCAN` instead. Also watch for "big keys" and "hot keys". A senior answer names the structure and its complexity, and explains why a ZSET beats a list for a priority queue.

### Follow-ups interviewers ask
- Why can one slow command hurt all clients? See "Why is Redis fast and single-threaded?".
- How would you build a rate limiter with these types? See the rate limiter question.
- When use a stream instead of a list? See "Pub/sub vs streams".

## Why is Redis so fast even though it is single-threaded? {mid}

### Short answer
Redis keeps all data in memory, uses efficient data structures, and runs commands on one thread with an event loop (I/O multiplexing). That means no locks, no context switches, and no waiting on disk for reads. The CPU is rarely the bottleneck; network and memory are.

### Deep dive
Each command is tiny (microseconds). A single thread executing them one by one avoids lock contention, so every command is **atomic** without extra work. An event loop using `epoll`/`kqueue` handles thousands of sockets from that one thread, similar to Node.js.

Since Redis 6, **I/O threads** can be enabled to read and write sockets in parallel, but command execution is still single-threaded. Background work also runs elsewhere: persistence uses a forked child process, and `UNLINK` frees big keys lazily in a background thread.

How to scale beyond one core: run **Redis Cluster** (16384 hash slots spread across nodes), or run several instances per machine. Use **pipelining** to send many commands in one round trip, because network round trip time (often 0.1 to 1 ms) usually costs more than the command itself.

```js
const pipe = redis.pipeline();
for (const id of ids) pipe.get(`user:${id}`);
const results = await pipe.exec(); // 1 round trip, not N
```

### Senior-level insight
Single-threaded means a blocking command is a global outage for that instance. Avoid `KEYS`, large `SORT`, long Lua scripts and huge `DEL` (use `UNLINK`). Atomicity also gives you `MULTI/EXEC` and Lua scripts as cheap transactions, but there is no rollback: if a command fails inside `MULTI`, the others still run. A mid-level answer says "it is in memory". A senior answer also mentions the event loop, no lock cost, pipelining and cluster.

### Follow-ups interviewers ask
- What happens when a command takes 500 ms? Every other client waits; see the big key point.
- How does Redis Cluster shard data? See the hash slots point above.
- Is a Lua script atomic? Yes, and it blocks others while it runs; see the rate limiter question.

## How do Redis persistence (RDB and AOF) and eviction policies work? {mid}

### Short answer
RDB takes point-in-time snapshots; AOF logs every write command. RDB is compact and fast to restart but can lose minutes of data; AOF loses at most about one second with the default `everysec` setting. Separately, when memory is full, the `maxmemory-policy` decides which keys to evict.

### Deep dive
**RDB**: Redis forks a child process, which writes a snapshot file while the parent keeps serving (copy-on-write memory). Triggered by `save 3600 1`-style rules or `BGSAVE`. Good for backups, fast restarts. Bad: data since the last snapshot is lost on a crash, and fork on a large dataset can cause a latency spike.

**AOF**: appends every write to a log. `appendfsync` options: `always` (safest, slowest), `everysec` (default, lose up to ~1 s), `no` (OS decides). The log grows, so Redis rewrites it in the background. Restart is slower because it replays commands. Modern Redis stores AOF as a base file plus incremental files. Many setups enable both.

**Eviction** applies only when `maxmemory` is set:
- `noeviction`: writes fail with an error when full.
- `allkeys-lru` / `allkeys-lfu`: evict any key (best default for a pure cache).
- `volatile-lru` / `volatile-lfu` / `volatile-ttl` / `volatile-random`: only keys that have a TTL.
- `allkeys-random`.

LRU and LFU in Redis are **approximate**: Redis samples a few keys (`maxmemory-samples`, default 5) and evicts the best candidate, which is cheaper than an exact list.

### Senior-level insight
Do not use Redis as the only copy of important data unless you accept the loss window. For a cache use `allkeys-lru` or `allkeys-lfu`. For BullMQ or other queue data, use `noeviction`, because evicting a job key silently breaks the queue. Remember `volatile-*` policies act like `noeviction` if no key has a TTL. Also leave memory headroom: fork and copy-on-write can nearly double memory use during heavy writes.

### Follow-ups interviewers ask
- RDB or AOF for a session store? Usually AOF `everysec`, or accept loss and use RDB.
- Why does BGSAVE spike latency? Fork cost grows with memory size.
- What is the difference between LRU and LFU? LFU keeps frequently used keys, resists one-time scans.

## What are cache-aside, write-through and write-behind, and when do you use each? {mid}

### Short answer
Cache-aside: the app reads the cache, on a miss reads the database and fills the cache. Write-through: every write goes to the cache and the database together. Write-behind: write to the cache first and flush to the database later, asynchronously. Cache-aside is the default; the others trade consistency or safety for speed.

### Deep dive
**Cache-aside (lazy loading)**: simple and resilient, because the cache can fail and the app still works. Only requested data is cached. Downside: a miss costs two trips, and data can be stale after a write unless you invalidate.

```js
async function getUser(id) {
  const key = `user:${id}`;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);
  const user = await db.user.findUnique({ where: { id } });
  if (user) await redis.set(key, JSON.stringify(user), 'EX', 300);
  return user;
}
// on update: write to DB, then redis.del(key)
```

**Write-through**: the cache is always fresh for written keys, reads are fast. But writes are slower (two writes), and you may cache data nobody reads. Needs a layer that does both writes.

**Write-behind (write-back)**: very fast writes and batching to the DB. Risk: if the cache dies before flushing, data is lost; ordering and failure handling are hard. Good for counters, view counts, analytics.

**Read-through** is like cache-aside, but the cache library loads from the DB itself.

### Senior-level insight
For updates, **delete the key** rather than set it. Setting the new value can race: two writers may leave the older value in the cache. Even delete has a race (a slow reader can refill an old value after your delete), so use a TTL as a safety net. Always put a TTL on cached values with a bit of random jitter. A senior answer states the consistency model: cache-aside is eventually consistent by design.

### Follow-ups interviewers ask
- How do you handle stale data after update? See the cache invalidation question.
- What happens if Redis is down? Fall back to the DB, with limits so it is not overloaded.
- Where would you use write-behind? View counters and metrics, not payments.

## How do you handle cache invalidation, stampede, penetration and avalanche? {senior}

### Short answer
Invalidate by TTL plus explicit delete on write. For the three failure modes: a stampede (many requests rebuild one expired hot key) is solved with locking or request coalescing; penetration (requests for keys that do not exist) with negative caching or a Bloom filter; avalanche (many keys expire together) with TTL jitter.

### Deep dive
**Invalidation** options: TTL only (simple, stale until expiry), delete on write (fresher, needs every writer to do it), event-based (publish a change event, consumers delete keys), versioned keys (`user:42:v7`, no delete needed, old keys expire). It is hard because writers and cache are different systems.

**Stampede / thundering herd**: a hot key expires, 5,000 requests all miss, and all hit the database. Fixes:
- Per-key lock: one request rebuilds, others wait or serve stale.
- In-process coalescing (singleflight): share one in-flight promise per key.
- Stale-while-revalidate: store a soft TTL inside the value, return stale data and refresh in the background.
- Early probabilistic refresh before expiry.

```js
const inflight = new Map();
function load(key, fn) {
  if (inflight.has(key)) return inflight.get(key);
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
```

**Penetration**: attackers ask for ids that never exist, so every request goes to the DB. Cache "not found" with a short TTL (30-60 s), validate input, or put a **Bloom filter** of valid ids in front.

**Avalanche**: many keys set with the same TTL expire at once, or Redis restarts empty. Use `ttl + random(0..10%)`, warm the cache, and add rate limits and replicas.

### Senior-level insight
The in-process singleflight only protects one server; with 50 servers you still get 50 rebuilds, which is usually fine. Use a Redis lock only when the rebuild is truly expensive. Also protect the database itself with limits, because caching is an optimisation, not a safety guarantee. Mention hot key replication (local in-memory cache with 1-5 s TTL) for extreme traffic.

### Follow-ups interviewers ask
- Bloom filter downside? False positives, cannot delete easily; see the penetration point.
- How would you warm a cache after restart? Preload top keys or replay from logs.
- Why jitter? So expiries spread out.

## How do you build a distributed lock with Redis, and what is the Redlock debate? {senior}

### Short answer
Use `SET key token NX PX ttl` to acquire, and release with a Lua script that deletes the key only if the value still matches your token. A single-node lock is fine for efficiency, but it is not a perfect safety guarantee. Redlock tries to improve this across several nodes, and critics like Martin Kleppmann argue it still is not safe for correctness without fencing tokens.

### Deep dive
Acquire: `NX` means set only if absent, `PX` sets an expiry so a crashed client does not hold the lock forever. The value is a random token that identifies the owner.

```js
const token = crypto.randomUUID();
const ok = await redis.set('lock:order:42', token, 'PX', 10000, 'NX');
if (ok) {
  try { await doWork(); }
  finally {
    await redis.eval(
      `if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end`,
      1, 'lock:order:42', token);
  }
}
```

Why the Lua script: without the token check, you might delete a lock that expired and was taken by someone else.

**Problems**: (1) the work takes longer than the TTL, so the lock expires while you still work, and two holders exist. (2) A GC pause or network delay can make a client act after its lock expired. (3) Failover: a master dies before replicating the key, and a replica becomes master with no lock.

**Redlock**: acquire the lock on a majority of N (usually 5) independent Redis nodes within a time limit. The Kleppmann critique: it assumes bounded clock drift and pauses, which real systems do not guarantee. His advice: for correctness use a **fencing token** (increasing number checked by the resource) or a real consensus system (ZooKeeper, etcd); use Redis locks only for efficiency (avoid duplicate work).

### Senior-level insight
First ask whether you need a lock at all. A database unique constraint, `SELECT ... FOR UPDATE`, an optimistic version column, or a single-consumer queue is often safer. If you do use a lock, make the protected operation idempotent, keep the TTL longer than the worst case, and consider renewing it (a "watchdog").

### Follow-ups interviewers ask
- What is a fencing token? An increasing number the storage rejects if older; see the Redlock point.
- Lock vs idempotency key? Idempotency fixes duplicates without waiting.
- How to extend a lock safely? Check the token in Lua, then `PEXPIRE`.

## How would you build a rate limiter with Redis (fixed window, sliding window, token bucket)? {senior}

### Short answer
Fixed window uses `INCR` plus `EXPIRE` per time bucket: simple but allows bursts at the window edge. Sliding window log uses a sorted set of timestamps: accurate but uses more memory. Token bucket refills tokens at a steady rate and allows controlled bursts. To keep checks atomic, run them in a Lua script.

### Deep dive
**Fixed window**: key `rl:user:42:<minute>`; `INCR`; set `EXPIRE` on first hit; reject above limit. Problem: 100 requests at 12:00:59 and 100 more at 12:01:00 is 200 in two seconds.

**Sliding window log**: sorted set with timestamp as score. Remove old entries, count, add new.

```js
const lua = `
local now=tonumber(ARGV[1]); local win=tonumber(ARGV[2]); local lim=tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE',KEYS[1],0,now-win)
if redis.call('ZCARD',KEYS[1])<lim then
  redis.call('ZADD',KEYS[1],now,ARGV[4]); redis.call('PEXPIRE',KEYS[1],win); return 1
end
return 0`;
const allowed = await redis.eval(lua, 1, `rl:${userId}`, Date.now(), 60000, 100, crypto.randomUUID());
```

**Sliding window counter**: keep counts for the current and previous fixed window and weight them. Approximate, cheap, usually good enough.

**Token bucket**: store `tokens` and `last_refill` in a hash. On each request compute `tokens = min(cap, tokens + elapsed * rate)`, then subtract one. Allows bursts up to capacity, with a steady long-term rate. Do the read-compute-write in one Lua script, otherwise concurrent requests race.

### Senior-level insight
Atomicity is the key point: separate `GET` then `SET` calls from many app servers will let extra requests through. Decide the failure mode: if Redis is down, fail open (allow) or fail closed (block)? Usually fail open for general APIs, closed for login or payment. Return `429` with `Retry-After`. Use Redis server time (`TIME`) inside Lua if app server clocks may differ. In Cluster, keep all keys for one user in the same slot.

### Follow-ups interviewers ask
- Which algorithm would you pick? Token bucket for APIs with bursts; see the token bucket point.
- How to rate limit across regions? Local limits with periodic sync, accept some looseness.
- Where to place the limiter? API gateway or middleware before the business logic.

## What is the difference between Redis pub/sub and Redis Streams? {senior}

### Short answer
Pub/sub is fire-and-forget: messages go to currently connected subscribers and are not stored. Streams are a persistent append-only log with consumer groups, acknowledgements and replay. Use pub/sub for ephemeral notifications, and streams when messages must not be lost.

### Deep dive
**Pub/sub**: `PUBLISH channel msg` delivers to whoever is subscribed right now. If a subscriber is offline or slow, it misses messages (at-most-once). No history, no ack. Good for cache invalidation broadcasts, live presence, or fan-out of WebSocket messages between server instances.

**Streams**: `XADD` appends an entry with an auto id like `1700000000000-0`. Consumers read with `XREAD` or, in a group, `XREADGROUP`. Each group tracks its position; each entry delivered to a consumer goes into a **pending entries list** until `XACK`. If a consumer crashes, another can claim stuck messages with `XAUTOCLAIM`. You can trim with `MAXLEN` to cap memory.

```js
await redis.xadd('orders', '*', 'orderId', '42');
await redis.xgroup('CREATE', 'orders', 'workers', '$', 'MKSTREAM');
const res = await redis.xreadgroup('GROUP', 'workers', 'w1', 'COUNT', 10, 'BLOCK', 5000, 'STREAMS', 'orders', '>');
// process, then: await redis.xack('orders', 'workers', id);
```

### Senior-level insight
Streams give at-least-once delivery, so consumers need to be idempotent. Streams are limited by memory (everything lives in RAM) and, unlike Kafka, they do not give you cheap long retention or huge partitioned throughput. If you need durable, replayable event history at scale, use Kafka; if you need complex routing and per-message retry control, use RabbitMQ. Streams are a good middle choice when you already run Redis and the volume is moderate.

### Follow-ups interviewers ask
- Can pub/sub lose messages? Yes, any time a subscriber is down.
- How do you handle a crashed stream consumer? `XPENDING` and `XAUTOCLAIM`.
- Streams vs Kafka? See the Kafka comparison question.

## How does RabbitMQ route messages: exchanges, queues and bindings? {mid}

### Short answer
Producers never send to a queue directly. They publish to an **exchange**, which routes the message to one or more **queues** based on **bindings** and a routing key. Consumers read from queues. The exchange type decides the routing rule: direct, fanout, topic or headers.

### Deep dive
- **Direct exchange**: routing key must equal the binding key exactly. Good for task routing like `email` vs `sms`.
- **Fanout**: copies the message to every bound queue and ignores the key. Good for broadcasts.
- **Topic**: pattern matching with `*` (one word) and `#` (zero or more words), e.g. `order.*.created`.
- **Headers**: match on message headers; rarely used.
- The **default exchange** is a direct exchange where the queue name is the routing key, which is why "send to queue" seems to work in tutorials.

This design decouples producers from consumers: you can add a new queue (say, an analytics consumer) bound to the same exchange without touching the producer.

```js
// amqplib
const ch = await conn.createChannel();
await ch.assertExchange('orders', 'topic', { durable: true });
await ch.assertQueue('billing', { durable: true });
await ch.bindQueue('billing', 'orders', 'order.*.created');
ch.publish('orders', 'order.eu.created', Buffer.from(JSON.stringify({ id: 1 })), { persistent: true });
```

**Competing consumers**: several consumers on one queue share messages round-robin. For pub/sub style, give each service its own queue.

### Senior-level insight
For durability you need three things together: durable exchange/queue, persistent messages, and publisher confirms. Prefer **quorum queues** (Raft-based replication) over classic mirrored queues for important data. Use one connection per process and one channel per thread or task, because channels are cheap but connections are not. Unroutable messages are silently dropped unless you use the `mandatory` flag or an alternate exchange.

### Follow-ups interviewers ask
- How do you not lose a published message? Publisher confirms; see the delivery guarantees question.
- Topic vs fanout? Topic filters by pattern.
- What happens to an unbound message? Dropped, unless `mandatory` or alternate exchange.

## How do acks, prefetch, dead-letter queues and retries work in RabbitMQ, and how do you handle poison messages and backpressure? {senior}

### Short answer
A consumer must `ack` after it finishes work; if it dies, RabbitMQ requeues the message. `prefetch` limits how many unacked messages one consumer holds, which controls load and backpressure. Failed messages go to a dead-letter exchange (DLQ) after retries, and poison messages (ones that always fail) must be capped so they do not loop forever.

### Deep dive
**Acks**: manual ack after success. `nack`/`reject` with `requeue=false` sends the message to the dead-letter exchange if one is set. Auto-ack is fast but loses the message if the worker crashes.

**Prefetch** (`channel.prefetch(n)`): without it, RabbitMQ pushes the whole queue to one consumer. With `prefetch(10)`, each consumer has at most 10 unacked messages. Low prefetch gives fair distribution; high prefetch gives throughput. Start around 10-50 for fast tasks and 1 for long tasks.

**DLQ**: set `x-dead-letter-exchange` on the queue. Messages are dead-lettered when rejected, when TTL expires, or when queue length is exceeded (quorum queues also support a delivery limit).

**Retry with backoff**: a common pattern is retry queues with TTL: failed message goes to `retry-5s` (with TTL and a dead-letter exchange pointing back to the main queue), then `retry-30s`, then finally the DLQ. Track attempt count in a header.

```js
ch.prefetch(20);
ch.consume('billing', async (msg) => {
  try { await handle(JSON.parse(msg.content)); ch.ack(msg); }
  catch (e) {
    const tries = (msg.properties.headers['x-tries'] || 0) + 1;
    if (tries >= 5) ch.nack(msg, false, false);           // to DLQ
    else { ch.publish('', 'billing.retry', msg.content, { headers: { 'x-tries': tries } }); ch.ack(msg); }
  }
});
```

### Senior-level insight
A bare `nack` with `requeue=true` on a bad message makes it spin at full speed (a poison message loop) and starves good messages. Always cap attempts, and alert on DLQ depth. Validate the schema early so malformed messages go straight to the DLQ without retry. For **backpressure**: monitor queue depth and consumer lag, scale consumers, set `x-max-length` or a TTL so memory is bounded, and use publisher confirms plus flow control so producers slow down. A growing queue means consumers are slower than producers; fix the rate, not just the symptom.

### Follow-ups interviewers ask
- How do you replay DLQ messages? Fix the bug, then shovel them back to the main queue.
- Why not requeue forever? Poison loops; see the senior insight.
- How do you keep ordering with retries? You usually cannot; design for it.

## What delivery guarantees do queues give, and how do you build idempotent consumers? {senior}

### Short answer
Real systems give at-most-once or at-least-once delivery. True "exactly once" over a network is not possible, so you get **effectively once** by combining at-least-once delivery with idempotent consumers. Duplicates will happen, so the handler must be safe to run twice.

### Deep dive
- **At-most-once**: ack before processing. No duplicates, but a crash loses the message.
- **At-least-once**: ack after processing. A crash before the ack means redelivery, so duplicates are possible. This is the normal choice.
- **Exactly-once**: only inside a closed system (for example, Kafka transactions with idempotent producers, or SQS FIFO deduplication within a window). End to end it needs idempotency.

Duplicates also come from producers: a publish times out, the producer retries, and both messages arrive.

**Idempotent consumer** patterns:
1. Natural idempotency: `SET status = 'paid'` rather than `balance = balance + 10`.
2. Dedup table: store the message id with a unique constraint, in the same DB transaction as the business change.
3. Idempotency key from the producer (like the order id plus event type).

```js
await prisma.$transaction(async (tx) => {
  try { await tx.processedMessage.create({ data: { id: msg.id } }); }
  catch (e) { if (e.code === 'P2002') return; throw e; } // already handled
  await tx.payment.update({ where: { id: msg.paymentId }, data: { status: 'PAID' } });
});
```

The dedup insert and the business update must commit together; otherwise a crash between them breaks the guarantee.

### Senior-level insight
External side effects (sending an email, calling a payment API) cannot join your DB transaction. Pass an idempotency key to the third party (Stripe supports this), or record "intent" first and send afterwards. Keep the dedup table bounded with a retention period longer than the maximum redelivery window. Never claim a broker is "exactly once" in an interview without saying under what conditions.

### Follow-ups interviewers ask
- How do you make an HTTP POST idempotent? Idempotency-Key header stored with the response.
- What about message ordering? See the Kafka comparison for partition ordering.
- How does the outbox pattern fit? It guarantees the publish side; see the outbox question.

## How do RabbitMQ, Kafka and SQS differ, and how do you choose? {senior}

### Short answer
RabbitMQ is a smart broker with flexible routing and per-message acks, best for task queues and work distribution. Kafka is a distributed append-only log with partitions, replay and very high throughput, best for event streaming. SQS is a fully managed, simple queue with almost no operations work. Choose based on routing needs, replay, throughput and who runs it.

### Deep dive
| | RabbitMQ | Kafka | SQS |
|---|---|---|---|
| Model | Broker pushes messages from queues | Consumers pull from a partitioned log | Consumers poll a managed queue |
| Retention | Removed after ack | Kept by time or size, replayable | Removed after delete (up to 14 days) |
| Ordering | Per queue (weak with many consumers) | Per partition | Only in FIFO queues |
| Scale | Moderate, tens of thousands msg/s per node | Very high via partitions | Very high, managed |
| Routing | Rich (exchanges, topics) | Topic plus key | Basic (SNS adds fan-out) |

**Kafka**: consumers track an offset, so many independent consumer groups can read the same data and replay history. Parallelism is capped by partition count. Good for event sourcing, log pipelines, analytics, CDC.

**RabbitMQ**: per-message ack, priorities, TTL, delayed messages (via plugin), dead-lettering. Good for background jobs and request routing between services.

**SQS**: standard queues are at-least-once with best-effort ordering; FIFO queues give ordering per message group and deduplication. Visibility timeout hides a message while being processed, and a redrive policy moves it to a DLQ after `maxReceiveCount` attempts.

### Senior-level insight
Do not choose Kafka just because it is popular; its operations cost is real and per-message retry or delay is awkward. Do not choose a task queue when you need replay or many independent consumers. Decision shortcut: replay and stream processing means Kafka; job processing with routing and retries means RabbitMQ; on AWS and wanting zero operations means SQS (plus SNS for fan-out). Many companies run two of them.

### Follow-ups interviewers ask
- How does Kafka keep order? Same key goes to the same partition.
- How do you scale RabbitMQ consumers? Competing consumers, tuned prefetch.
- Can SQS replay? No; once deleted it is gone.

## How would you run background jobs with BullMQ in a Node.js app? {mid}

### Short answer
BullMQ is a Node.js job queue built on Redis. Your API adds jobs to a `Queue`, and separate `Worker` processes pick them up. It gives retries with backoff, delayed and repeatable jobs, concurrency, rate limiting and job flows, so you do not write that plumbing yourself.

### Deep dive
```js
import { Queue, Worker } from 'bullmq';
const connection = { host: '127.0.0.1', port: 6379 };

export const emailQueue = new Queue('emails', { connection });
await emailQueue.add('welcome', { userId: 42 }, {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: 1000,
  removeOnFail: 5000,
  jobId: 'welcome:42',          // dedup: same id is not added twice
});

new Worker('emails', async (job) => {
  await sendWelcomeEmail(job.data.userId);   // throw to trigger retry
}, { connection, concurrency: 10, limiter: { max: 100, duration: 1000 } });
```

Features: **delayed** jobs (`delay: 60000`), **repeatable** schedules (cron-like), **priorities**, **flows** (parent job waits for children), and events for monitoring. Workers renew a lock on active jobs; if a worker dies, the job is marked **stalled** and picked up again.

Why a separate worker process: heavy CPU or slow I/O stays out of your HTTP server, and you can scale workers independently.

### Senior-level insight
Delivery is at-least-once, so handlers must be idempotent. Redis must run with `maxmemory-policy noeviction` and persistence (AOF) enabled, or jobs can vanish. Set `removeOnComplete`/`removeOnFail` limits or Redis memory grows forever. Handle graceful shutdown (`await worker.close()`) so jobs finish. A custom `jobId` is a simple dedup tool. Know the limit: BullMQ is great for jobs, but it is not an event log; for cross-service events with replay use Kafka or RabbitMQ.

### Follow-ups interviewers ask
- What if a job runs longer than the lock? It may stall and run twice; keep jobs short or idempotent.
- How do you schedule recurring jobs? Repeatable jobs or job schedulers.
- BullMQ vs RabbitMQ? Simplicity and Node-native vs routing and cross-language.

## What is the dual-write problem and how does the outbox pattern solve it? {staff}

### Short answer
The dual-write problem: you write to your database and publish a message to a broker as two separate steps, and a crash between them leaves them inconsistent. The outbox pattern writes the event into an `outbox` table in the same DB transaction as the business change, and a separate relay publishes it to the broker afterward.

### Deep dive
Naive code:

```js
await db.order.create(...);      // commit OK
await broker.publish('order.created', ...);  // crash here: event lost
```

Reverse the order and you may publish an event for an order that never committed. A distributed transaction (2PC) across a DB and a broker is usually unavailable or too costly.

**Outbox**:
```js
await prisma.$transaction([
  prisma.order.create({ data: order }),
  prisma.outbox.create({ data: { type: 'order.created', payload: order } }),
]);
```
Both rows commit atomically or not at all. A **relay** then reads unsent outbox rows and publishes them, marking them sent. Two relay styles:
- **Polling publisher**: a worker queries `WHERE sent = false ORDER BY id` (use `FOR UPDATE SKIP LOCKED` for several relays).
- **Change data capture (CDC)**: a tool like Debezium reads the Postgres WAL and streams outbox inserts to Kafka. No polling load, lower latency.

The relay can crash after publishing but before marking sent, so events are delivered **at least once**. Consumers must be idempotent (include a unique event id).

### Senior-level insight
Ordering: events for one aggregate should be published in order, so partition or key by aggregate id. Clean up sent rows regularly, or the table becomes a problem. The inbox pattern is the consumer-side mirror (dedup table). Outbox is the foundation for sagas and event-driven systems with a relational database. Mid-level engineers say "retry the publish"; seniors explain why a retry cannot fix a crash between two commits.

### Follow-ups interviewers ask
- Why not 2PC? Availability and broker support; see the system design saga question.
- Polling vs CDC trade-off? Simplicity vs latency and DB load.
- How do consumers stay safe from duplicates? Idempotent consumer question.
