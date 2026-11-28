---
id: system-design-backend
title: System Design (Backend)
group: Design & Practice
icon: 🏗️
summary: System design framework, estimation, scaling, caching, databases, consistency, events, resilience, observability, API design, and full case studies from URL shortener to RAG.
---

## How do you approach a system design interview, including back-of-envelope estimation and API design? {mid}

### Short answer
Follow a fixed order: clarify requirements, estimate scale, define the API, sketch the data model, draw a high-level design, then deep dive on the hardest part and discuss bottlenecks. Spend the first five minutes on requirements and numbers, because every later choice depends on them.

### Deep dive
1. **Requirements**: functional (what the system does) and non-functional (latency, availability, consistency, durability, scale). Ask about read/write ratio, users, and what is out of scope.
2. **Estimation**: turn users into QPS, storage and bandwidth. Useful numbers: a day is about 86,400 s (round to 100k); 1M requests/day is about 12 QPS; peak is often 2-5x average. 1 million users x 1 KB is 1 GB. A single PostgreSQL or Redis node handles roughly thousands to tens of thousands of simple ops per second, depending on the workload. Round freely and show the arithmetic.
3. **API**: list the main endpoints, with method, path, key params, and pagination. Prefer cursor pagination for large or changing lists. Make writes idempotent with an `Idempotency-Key` where retries are likely. Choose REST for public CRUD, gRPC for internal service calls, WebSocket for push.
4. **Data model**: entities, keys, indexes, and the SQL vs NoSQL choice driven by access patterns.
5. **High-level design**: client, load balancer, stateless services, cache, DB, queue, object store.
6. **Deep dive and bottlenecks**: pick the hardest 1-2 parts and say how they fail.

Example estimate: 100M DAU, each reads the feed 10 times a day: 1B reads/day, about 11.5k QPS average, about 35k QPS at peak (3x).

### Senior-level insight
Interviewers grade your reasoning, not a perfect diagram. State trade-offs out loud: "I choose X because reads dominate; the cost is Y." Start simple (one server, one DB) and scale only where numbers prove it is needed. Name what you would measure in production. Mid-level candidates jump to Kafka and microservices; seniors earn each component from a requirement.

### Follow-ups interviewers ask
- How would the design change at 10x traffic? See the scaling and database questions.
- What if the read/write ratio flips? Rethink caching and data model.
- How would you version the API? Path or header versioning; see the API discussion above.

## How do load balancers work (L4 vs L7, algorithms), and when do you scale horizontally vs vertically? {mid}

### Short answer
A load balancer spreads requests over many servers and removes unhealthy ones. L4 balances by IP and port (fast, protocol-blind); L7 understands HTTP, so it can route by path, header or cookie and terminate TLS. Vertical scaling means a bigger machine, simple but limited; horizontal means more machines, which needs stateless services.

### Deep dive
**L4** (TCP/UDP) forwards connections without reading the payload. Very fast, low overhead. **L7** (HTTP) parses requests: path-based routing (`/api` vs `/static`), header rules, retries, rate limiting, WebSocket upgrades. Examples: NGINX, HAProxy, Envoy, AWS ALB (L7) and NLB (L4).

**Algorithms**:
- Round robin: simple, assumes equal requests.
- Weighted round robin: for unequal servers.
- Least connections: better when request time varies.
- IP hash / consistent hash: the same client or key goes to the same server (useful for caches or sticky sessions).
- Power of two choices: pick two random servers, send to the less loaded; very effective and cheap.

**Health checks** remove dead nodes. The load balancer itself must not be a single point of failure: use active-passive or active-active pairs, DNS, or anycast.

**Horizontal vs vertical**: vertical is easy (no code change) but has a hardware ceiling and a single point of failure. Horizontal gives redundancy and near-linear growth but needs **stateless** services: keep sessions in Redis or JWTs, files in object storage, and jobs in a queue.

### Senior-level insight
Sticky sessions hide state problems and cause uneven load; prefer externalising state. Long-lived connections (WebSockets, gRPC streams) make "least connections" matter and complicate deploys, so drain connections gracefully. Also remember that scaling the app tier is easy; the database is usually the real limit. Vertical scaling is often the correct first step for a database.

### Follow-ups interviewers ask
- How do you do zero-downtime deploys? Rolling or blue-green behind the load balancer with connection draining.
- How do you balance WebSockets? L7 with connection-aware algorithm plus a pub/sub backplane.
- What is global load balancing? GeoDNS or anycast to the nearest region.

## How do caching layers and CDNs fit into a design, and what do you cache where? {mid}

### Short answer
Cache at several layers: browser, CDN, API gateway, application (in-process or Redis), and database buffer cache. The closer to the user, the faster and cheaper, but the harder to invalidate. A CDN serves static and cacheable content from edge servers near users.

### Deep dive
- **Browser cache**: `Cache-Control`, `ETag`. Free, but you cannot purge it, so use versioned file names (`app.3f9a.js`).
- **CDN** (CloudFront, Cloudflare, Fastly): caches images, video segments, JS/CSS, and even public API responses. Pull CDN fetches from your origin on a miss; push CDN needs you to upload. Use `s-maxage` for CDN TTL, and purge by URL or tag when content changes.
- **Application cache**: Redis or Memcached for hot rows, computed results, sessions. Patterns: cache-aside, write-through.
- **In-process cache**: fastest, but each server has its own copy and can be stale.
- **DB cache**: buffer pool keeps hot pages in memory.

What to cache: read-heavy, expensive to compute, tolerant to slight staleness. What not: highly personalised or rapidly changing data like account balances.

Key metric: **hit ratio**. A 95% hit rate means the database sees only 5% of traffic. Size caches with the 80/20 rule: if 20% of the data gets 80% of reads, cache that 20%.

```text
Cache-Control: public, max-age=60, s-maxage=3600, stale-while-revalidate=30
```

### Senior-level insight
Caching adds a second source of truth, so define the staleness you accept per data type. Plan for cache failure (cold start can overload the DB), for hot keys, and for stampedes. For CDN, remember that cookies and query strings can accidentally make every URL unique and destroy the hit rate. Signed URLs protect private content on a CDN.

### Follow-ups interviewers ask
- How do you invalidate a CDN? Purge by path or tag; prefer versioned URLs.
- What is a cache stampede? See the Redis section on stampede and avalanche.
- Local vs distributed cache? Speed vs consistency and shared capacity.

## How do you scale a database: replication, sharding, consistent hashing and hot keys? {senior}

### Short answer
First optimise: indexes, queries, caching, and a bigger instance. Then add read replicas for read-heavy loads. When writes or data size outgrow one node, shard (partition) the data by a key. Consistent hashing lets you add or remove shards while moving only a small part of the data. Hot keys need special handling.

### Deep dive
**Replication**: a primary takes writes; replicas copy via the log (WAL in PostgreSQL). Async replicas are fast but lag, so a user may not see their own write (fix: read-your-writes by routing recent writers to the primary). Sync replication is safer but slower. Failover promotes a replica; risk is losing the last unreplicated writes.

**Sharding**: split rows across nodes.
- **Range**: easy range queries, but hot spots (for example, all new IDs hit the last shard).
- **Hash**: even spread, but range queries scatter.
- **Directory/lookup**: flexible, extra hop.

Choose a shard key with high cardinality that matches your main access pattern (for example, `user_id`). Cross-shard joins and transactions become hard, so avoid them by design.

**Consistent hashing**: map servers and keys onto a ring; a key belongs to the next server clockwise. Adding a node moves about `1/N` of keys instead of nearly all (as with `hash(key) % N`). Use **virtual nodes** (many points per server) to balance load. Used by Cassandra, DynamoDB-like systems, and cache clusters.

```js
// naive: changing N remaps almost every key
const shard = hash(userId) % numShards;
```

**Hot keys**: one celebrity or one popular product overloads one shard. Fixes: cache it, replicate that key, add a random suffix to spread writes (`counter:42:{0..9}`) and sum on read, or isolate it on a dedicated shard.

### Senior-level insight
Sharding is a one-way door: resharding is painful, so delay it. Pre-split into many logical shards (for example, 256) mapped to fewer machines, so you can move logical shards later without rehashing. Auto-increment IDs do not work across shards; use Snowflake-style IDs or UUIDv7. Consider managed or distributed SQL (Citus, Vitess, CockroachDB) before building your own.

### Follow-ups interviewers ask
- How to handle a cross-shard transaction? Avoid it, or use a saga; see the saga question.
- Why virtual nodes? Even load and smooth rebalancing.
- Replica lag problem? Read-your-writes routing or sticky primary reads.

## Explain CAP, PACELC and consistency models. How do you choose for a real system? {senior}

### Short answer
CAP says that during a network partition, a distributed system must choose between consistency (every read sees the latest write) and availability (every request gets a response). PACELC adds that even with no partition, you trade latency against consistency. Models range from strong (linearizable) to eventual, and you pick per feature.

### Deep dive
**CAP** is only about behaviour **during a partition**. Partitions happen, so the real choice is CP (reject or delay requests to stay correct, like ZooKeeper, etcd, a single-leader SQL setup) or AP (answer with possibly stale data and reconcile later, like Cassandra or DynamoDB defaults). "CA" is not a real option for a distributed system.

**PACELC**: if Partition, choose Availability or Consistency; Else, choose Latency or Consistency. This explains why a replicated DB is slower when you ask for strong reads, even with a healthy network.

**Consistency models** (strong to weak):
- **Linearizable**: behaves like one copy, real-time order.
- **Sequential / causal**: operations keep a logical order; causal keeps cause-effect order (a reply never appears before its post).
- **Read-your-writes / monotonic reads**: session guarantees, cheap and often enough.
- **Eventual**: replicas converge if writes stop.

**Quorums**: with N replicas, write to W and read from R; if `R + W > N`, reads overlap the latest write. For N=3, W=2, R=2 gives strong-ish reads.

Choose by feature: payments and inventory counts need strong consistency; likes, view counts and feeds tolerate eventual consistency.

### Senior-level insight
Avoid "we chose AP" as a slogan. Say what the user sees: "during a partition, the cart still accepts items and merges later." Conflict resolution matters for AP systems: last-write-wins (loses data), vector clocks, or CRDTs. Also note ACID's "C" is not CAP's "C". Most systems mix models, with a strongly consistent core and an eventually consistent edge.

### Follow-ups interviewers ask
- What does quorum give you? Overlap between reads and writes if `R + W > N`.
- How does a user see their own writes? Session consistency routing.
- How do you resolve write conflicts? LWW, vector clocks, CRDTs, or app-level merge.

## When do you use message queues, event-driven architecture, CQRS and event sourcing? {senior}

### Short answer
Use a queue to decouple services, absorb traffic spikes and do slow work asynchronously. Event-driven design lets services react to facts ("OrderPlaced") without knowing each other. CQRS separates the write model from read models. Event sourcing stores the sequence of events as the source of truth. The last two add real complexity, so use them only when needed.

### Deep dive
**Queues**: the API accepts the request, puts a job in a queue, replies fast; workers process it. Benefits: smoothing bursts, retries, independent scaling, failure isolation. Costs: eventual consistency, duplicates (so idempotent consumers), harder debugging.

**Event-driven**: producers publish events; any number of consumers subscribe (fan-out via Kafka topics or RabbitMQ exchanges). Prefer events for notifications and integration. Distinguish **commands** ("SendEmail", one receiver) from **events** ("UserRegistered", facts in the past).

**CQRS**: separate models for writing (normalised, validated) and reading (denormalised views, search index, cache). Read models are updated from events and are eventually consistent. Good when reads and writes have very different shapes or scale.

**Event sourcing**: store every state change as an immutable event; current state = fold of events. Gains: full audit trail, time travel, rebuild new read models. Costs: event schema evolution, replay time (fix with snapshots), harder queries, unfamiliar to most teams.

```text
Command -> validate -> append events -> publish -> projector -> read model (Postgres/Elasticsearch)
```

### Senior-level insight
CQRS does not require event sourcing, and event sourcing is rarely worth it outside finance, ledgers and audit-heavy domains. Most systems do well with a relational DB plus an outbox and a few read models. Always answer "what happens on duplicate, reorder, and poison events?" Ordering is only guaranteed per partition or key, so key by aggregate id.

### Follow-ups interviewers ask
- How do you guarantee the event is published? Outbox pattern; see the Redis and queues section.
- How to change an event schema? Versioned events with upcasters.
- Queue or direct call? Queue when the caller does not need the result now.

## Microservices or monolith? How do sagas, 2PC and the outbox keep data consistent across services? {senior}

### Short answer
Start with a modular monolith; split into microservices when team size, independent scaling or deploy cadence justify the cost. Once data is split across services, you lose a single ACID transaction. Two-phase commit (2PC) is strict but blocking and rarely used across services; sagas use a chain of local transactions with compensating actions, usually with the outbox for reliable messaging.

### Deep dive
**Monolith**: one deploy, simple transactions, easy debugging, fast local calls. Problem: large teams collide, one component cannot scale alone, risky deploys. A **modular monolith** with clear boundaries gives most of the benefit.

**Microservices**: independent deploys and scaling, team autonomy, fault isolation. Costs: network failures, distributed tracing, versioning, data duplication, and operational overhead. Rule: each service owns its data; no shared database.

**2PC**: a coordinator asks all participants to prepare, then commit. Atomic, but if the coordinator dies after prepare, participants hold locks (blocking). Poor availability and latency; most cloud brokers and NoSQL stores do not support it.

**Saga**: a business transaction as steps with compensations.
Example order flow: create order, reserve stock, charge payment. If payment fails, run compensations: release stock, cancel order.
- **Choreography**: services react to each other's events. Simple at first, hard to follow at scale.
- **Orchestration**: a coordinator (or workflow engine like Temporal) tells each step what to do and tracks state. Easier to reason about.

Compensation is a new business action, not a rollback (you refund, not "un-charge"). Steps and compensations must be **idempotent**, and each service uses the **outbox** to update its DB and publish atomically.

### Senior-level insight
Sagas give **eventual** consistency and no isolation: other users may see intermediate states, so design for "pending" statuses. Some steps are not reversible (email sent); put them last. Seniors ask first whether two services should simply be one, because that avoids the saga entirely. Add timeouts and a stuck-saga monitor.

### Follow-ups interviewers ask
- Choreography vs orchestration? See the saga point above.
- What if compensation fails? Retry with backoff, then alert a human.
- How do services share data? APIs or events with local read copies, never a shared DB.

## How do you make a system resilient (rate limiting, circuit breakers, retries, timeouts, bulkheads) and observable? {senior}

### Short answer
Assume dependencies fail. Set timeouts on every call, retry only safe operations with backoff and jitter, trip a circuit breaker when a dependency is failing, isolate resources with bulkheads, and shed load with rate limits. To see what is happening, use metrics, logs and traces tied to SLIs and SLOs.

### Deep dive
- **Timeouts**: the most important one. No timeout means threads and sockets pile up. Set client timeouts shorter than the caller's timeout (a deadline budget that propagates).
- **Retries**: only for idempotent or keyed operations, with exponential backoff plus **jitter**, and a retry cap. Beware retry storms: three layers each retrying 3 times means 27 requests for one.
- **Circuit breaker**: states closed, open, half-open. After a failure threshold it opens and fails fast, then probes. Protects the caller and gives the dependency time to recover.
- **Bulkhead**: separate pools (threads, connections, queues) per dependency so one slow service cannot exhaust everything.
- **Rate limiting and load shedding**: reject early with `429` or `503` rather than collapse. Add graceful degradation (serve cached or partial data).

```js
async function withRetry(fn, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) {
      if (i === tries - 1) throw e;
      const base = 100 * 2 ** i;
      await new Promise(r => setTimeout(r, Math.random() * base)); // full jitter
    }
  }
}
```

**Observability**:
- **Metrics** (Prometheus): rates, errors, latency percentiles (p50, p95, p99). Use RED (rate, errors, duration) for services and USE (utilisation, saturation, errors) for resources.
- **Logs**: structured JSON with a request/trace id.
- **Traces** (OpenTelemetry): follow one request across services.
- **SLI** is a measured indicator (percent of requests under 300 ms). **SLO** is the target (99.9% over 30 days). The **error budget** is `1 - SLO`; when spent, freeze features and fix reliability.

### Senior-level insight
Alert on symptoms users feel (SLO burn rate), not on every CPU spike. Watch tail latency: p99 matters because one page may call many services. Test failure on purpose (chaos tests, load tests). Retries without idempotency cause duplicates.

### Follow-ups interviewers ask
- Why jitter? Prevents synchronised retries.
- What is an error budget? Allowed unreliability that guides release pace.
- Why p99 not average? Averages hide slow outliers.

## Design a URL shortener. {mid}

### Short answer
Generate a short unique code per long URL, store the mapping, and redirect with HTTP 301/302. The system is very read-heavy, so cache hot codes. The hardest part is generating unique short codes at scale without collisions.

### Deep dive
**Requirements**: create short link, redirect, optional custom alias and expiry, analytics. Non-functional: low latency redirects, high availability, links not guessable if private.

**Estimates**: 100M new URLs per month is about 40 writes/s. Read:write 100:1 gives about 4,000 reads/s average, maybe 10-20k at peak. 5 years is 6B records x about 500 bytes is about 3 TB. A 7-character base62 code gives `62^7` (about 3.5 trillion) combinations, enough.

**API**:
- `POST /urls { longUrl, alias?, expiresAt? }` returns `{ shortUrl }`
- `GET /{code}` returns `302 Location: longUrl`

**Data model**: `urls(code PK, long_url, user_id, created_at, expires_at)`. Key-value access by code, so a key-value store or a sharded SQL table by code both work.

**Architecture**: client, load balancer, stateless app servers, Redis cache, DB, an async analytics pipeline (click events to a queue).

**Deep dive: code generation**:
1. Hash the URL (MD5/SHA, take 7 chars): collisions need checking, and the same URL always maps to the same code.
2. Random code with a unique constraint and retry on conflict: simple, collisions are rare.
3. **Counter + base62**: a global counter gives unique ids. Avoid one hot counter by giving each app server a **range** (for example, 1M ids) from a coordination service. Codes are guessable and sequential, so shuffle bits or encrypt the id if privacy matters.

```js
const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const toBase62 = (n) => { let s = ''; do { s = A[n % 62] + s; n = Math.floor(n / 62); } while (n); return s; };
```

**Bottlenecks**: the ID generator, DB write path (shard by code), cache hit rate on viral links, and abuse (rate limit creation, scan for malicious URLs). 301 is cacheable by browsers (less load, but you lose analytics); 302 lets you count every click.

### Senior-level insight
Say your trade-off: 301 vs 302, and range-based IDs vs random codes. Expired links need a cleanup job, not a hot-path check only. Make click counting async so redirects never wait for analytics.

### Follow-ups interviewers ask
- How do you handle the same long URL twice? Optional dedup by hash lookup.
- How do you scale the counter? Range allocation per server.
- How do you do analytics? Queue clicks, aggregate in batches.

## Design a notification system (push, email, SMS). {senior}

### Short answer
Accept notification requests through an API or events, apply user preferences, render templates, and place each message on a per-channel queue. Workers send through providers (APNs/FCM, email, SMS) with retries, rate limits and deduplication. The hardest part is reliable, non-duplicated delivery across unreliable providers.

### Deep dive
**Requirements**: multi-channel, templated, scheduled and immediate, per-user opt-out and quiet hours, at-least-once delivery, no duplicate sends, high throughput during campaigns.

**Estimates**: 10M users, 5 notifications per day is 50M/day, about 600/s average, with campaign bursts of 20-50k/s. That is a strong reason to use queues.

**API**: `POST /notifications { userId | segment, type, templateId, data, idempotencyKey }`; `GET/PUT /users/{id}/preferences`.

**Data model**: `preferences(user_id, channel, enabled, quiet_hours)`, `devices(user_id, token, platform)`, `templates`, `notification_log(id, user_id, channel, status, provider_id, created_at)` with a unique idempotency key.

**Architecture**: API / event consumers, then a **notification service** (check preferences, dedup, render), then one queue per channel (push, email, SMS) with priority tiers, then workers calling providers, then a status/callback handler updating the log.

**Deep dive: reliable delivery**:
- Dedup via idempotency key in Redis or a unique DB constraint before enqueueing.
- Workers ack after the provider accepts; failures retry with exponential backoff, then go to a DLQ.
- Provider rate limits: per-provider token bucket; fall back to a second provider for email/SMS.
- Remove dead device tokens when APNs/FCM report invalid tokens.
- Priority: OTP and security alerts use a separate high-priority queue so a marketing blast cannot delay them.
- Fan-out for campaigns: split a segment into batches of a few thousand, each batch a job.

**Bottlenecks**: provider throttling, campaign bursts starving urgent messages, per-user spam (add a per-user frequency cap), and exactly-once expectations (you can only reach effectively once).

### Senior-level insight
Delivery receipts from providers are asynchronous webhooks, so status is eventually consistent. Treat "sent" and "delivered" as different states. Respect legal needs (unsubscribe, consent). Store the rendered payload so retries send the same content.

### Follow-ups interviewers ask
- How do you prevent duplicates? Idempotency key plus idempotent worker.
- How do you schedule notifications? Delayed jobs or a time-sorted store polled by a scheduler.
- How do you keep OTP fast during campaigns? Separate priority queues and worker pools.

## Design a chat application with WebSockets. {senior}

### Short answer
Clients keep a WebSocket connection to a chat gateway. Messages are persisted first, then routed to recipients: directly if they are connected to the same or another gateway (through pub/sub or a session registry), otherwise through push notifications. The hardest part is routing to the right connection while keeping order and handling offline users.

### Deep dive
**Requirements**: 1:1 and group chat, delivery and read receipts, message history, online presence, offline delivery. Ordering within a conversation. Low latency (under about 200 ms).

**Estimates**: 50M DAU, 40 messages each per day is 2B messages/day, about 23k/s average, around 70k/s peak. At 100 bytes per message that is about 200 GB per day. One gateway holds maybe 50-100k idle connections, so 10M concurrent users need on the order of 100-200 gateway servers.

**API**: WebSocket events `send_message`, `ack`, `typing`, `presence`; REST `GET /conversations/{id}/messages?before=cursor`.

**Data model**: `messages(conversation_id, message_id, sender_id, body, created_at)` partitioned by `conversation_id`, clustered by time-ordered `message_id` (Snowflake or UUIDv7). Cassandra, ScyllaDB or a sharded SQL DB fit this append-and-range-read pattern. `conversations`, `members`.

**Architecture**: client, L7 load balancer (WebSocket aware), chat gateways, chat service, message store, Redis (presence, user-to-gateway map), pub/sub or Kafka between gateways, push service for offline users.

**Deep dive: routing and ordering**:
1. Sender sends `send_message` with a client-generated id (for idempotent retry).
2. Server assigns a per-conversation sequence number or time-ordered id, writes to the store, then acks the sender.
3. Server looks up each recipient's gateway in Redis (`user:42 -> gw-17`) and publishes to that gateway (Redis pub/sub or a topic per gateway). The gateway pushes over the socket.
4. If the recipient is offline, send a push notification; on reconnect, the client asks for messages `after last_seen_id`.
5. Large groups: fan-out on read (store once, members pull) rather than copy per member.

```js
ws.on('message', async (raw) => {
  const m = JSON.parse(raw);
  const saved = await store.save({ ...m, id: nextId() });  // persist first
  ws.send(JSON.stringify({ type: 'ack', clientId: m.clientId, id: saved.id }));
  await bus.publishToRecipients(saved);                    // then route
});
```

**Bottlenecks**: connection count per gateway, reconnect storms after a deploy (use jittered backoff), huge groups, hot conversations, presence traffic (batch it and use heartbeats with TTL).

### Senior-level insight
Persist before delivering, so a crash does not lose messages. Delivery is at-least-once, so clients dedup by message id. Use heartbeats to detect dead connections. End-to-end encryption changes server-side search and multi-device sync, so ask whether it is required.

### Follow-ups interviewers ask
- How do you keep order? Per-conversation sequence number.
- How do you handle multiple devices? Track per-device cursors.
- How do you scale presence? Heartbeat with TTL in Redis, push only to friends who are online.

## Design a news feed or timeline (Twitter/Instagram feed). {senior}

### Short answer
Choose between fan-out on write (precompute each follower's feed when a post is created) and fan-out on read (build the feed at read time). Fan-out on write gives fast reads but is costly for celebrities, so real systems use a hybrid: push for normal users, pull for celebrities, merged at read time.

### Deep dive
**Requirements**: post, follow, home timeline sorted by time or rank, fast reads (under about 200 ms), eventual consistency is fine.

**Estimates**: 300M DAU, each opens the feed 10 times: 3B reads/day, about 35k reads/s, 100k+ at peak. Posts: 100M/day, about 1.2k writes/s. Average 200 followers means 240k feed inserts per second under fan-out on write, which is fine until a user has 50M followers.

**API**: `POST /posts`, `POST /follow/{id}`, `GET /feed?cursor=...&limit=20`.

**Data model**: `posts(post_id, author_id, content, media, created_at)`; `follows(follower_id, followee_id)` (sharded by follower and by followee, or both); `feed:{userId}` as a Redis sorted set of post ids (score = time), capped at about 800 entries.

**Architecture**: post service writes to the post store and emits an event; a **fan-out workers** pool reads the follower list and pushes the post id into each follower's feed list; the feed service reads the list, hydrates post bodies from a cache or the DB, then returns.

**Deep dive: hybrid fan-out**:
- Normal authors: push post id to all followers' feed lists (async via queue).
- Celebrities (over, say, 100k followers): do not push. At read time, fetch the user's precomputed feed plus recent posts of followed celebrities, and merge.
- Inactive users: skip precomputing; build on first login.
- Ranking: a ranker service scores candidates (recency, affinity, engagement). Keep it separate so you can change models.

**Bottlenecks**: fan-out queue lag for big authors, hot post reads (cache), memory of per-user feed lists, hydration cost (batch `MGET`), and deletions (lazy-filter deleted posts on read).

### Senior-level insight
Feed lists store only ids, not content, so edits and deletes need no rewrite. Use cursor pagination keyed by post id or time, not offset, because the list changes while users scroll. State clearly that the feed is eventually consistent and that a new post may take seconds to appear.

### Follow-ups interviewers ask
- What is the celebrity problem? One post triggers millions of writes; see the hybrid answer.
- How do you rank the feed? Candidate generation, then scoring.
- How do you handle deletes? Filter on read, clean up async.

## Design YouTube or Instagram (blob storage and CDN), and a Google Drive style file sync service. {senior}

### Short answer
Never store big files in the app database. Upload to object storage (S3-like) directly with pre-signed URLs or chunked uploads, keep metadata in a database, process media asynchronously (transcode, thumbnails), and serve through a CDN. For Drive-style sync, split files into chunks, hash them, upload only changed chunks, and sync through a metadata service with change notifications.

### Deep dive
**Requirements (video/photo)**: upload, process, stream or view quickly worldwide, high durability. **Estimates**: 500 hours of video uploaded per minute (about 30k hours/hour) at, say, 1 GB per hour of source is around 700 TB per day before multiple renditions. Reads dominate by orders of magnitude, so the CDN carries most traffic.

**API**: `POST /uploads` (returns a pre-signed URL or upload id), `PUT` chunks, `POST /uploads/{id}/complete`, `GET /videos/{id}` (metadata and manifest URL).

**Data model**: `videos(id, owner, title, status, renditions[], created_at)` in a DB; blobs in object storage keyed by id; engagement counters separately.

**Pipeline**: client uploads chunks directly to object storage, then an event triggers a **transcoding queue**; workers split the video into segments, encode several resolutions (360p to 4K), produce **HLS/DASH** manifests, thumbnails, and write results back. Status moves `uploaded -> processing -> ready`. The player picks a rendition by bandwidth (adaptive bitrate). The CDN caches segments; popular content is served from edge, long-tail from origin.

**Deep dive: Drive-style file sync**:
- Split files into chunks (for example, 4 MB), hash each (SHA-256). The client asks "which chunk hashes do you lack?", then uploads only those (dedup and delta sync).
- A **metadata service** stores the file tree, versions and the ordered chunk list per version (in SQL).
- A **notification channel** (long polling or WebSocket) tells other devices that a file changed; they download the changed chunks.
- **Conflicts**: two devices edit the same version. Keep both: save one as "file (conflicted copy)", or use version vectors.
- Resumable uploads: track which chunks completed.

**Bottlenecks**: transcoding cost (autoscale workers by queue depth), CDN egress cost, hot videos at premiere time, metadata DB hot spots for shared folders, and uploads from poor networks.

### Senior-level insight
Use pre-signed URLs so file bytes never pass through your servers. Content-addressed chunks give dedup for free but need care for privacy (cross-user dedup leaks existence). Use lifecycle rules to move old blobs to cheaper tiers. Virus scanning and content moderation fit as async pipeline steps.

### Follow-ups interviewers ask
- How do you stream with low startup time? Small segments, adaptive bitrate, CDN.
- How do you resume a failed upload? Chunked upload with a completed-chunk list.
- How does sync detect changes? Chunk hashes and version numbers.

## Design Uber (geospatial matching) and a ticket booking or payment system. {staff}

### Short answer
For Uber, drivers send location updates that are stored in a geospatial index (geohash, quadtree or H3 cells), and matching queries nearby cells. The hardest part is fast spatial lookup and assigning each driver to only one ride. For ticket booking and payments, the hardest part is correctness: never double-sell a seat and never double-charge, using holds, transactions and idempotency.

### Deep dive
**Uber requirements**: request ride, match a nearby driver in seconds, live tracking, ETA, pricing. **Estimates**: 1M active drivers sending a location every 4 s is 250k writes/s. This is high write volume of tiny, short-lived data, so keep the latest position in memory (Redis geo or an in-memory grid), and write history asynchronously to a log or time-series store.

**Geospatial index**: divide the map into cells (geohash or H3 hexagons). A driver belongs to a cell; a rider query reads the rider's cell plus neighbours, filters by distance, and ranks by ETA. A quadtree adapts cell size to density.

**Matching deep dive**: send an offer to the best driver; lock that driver (`SET driver:9:lock ride:1 NX PX 15000`) so one driver is not offered two rides; on timeout or decline, offer to the next. Use a ride state machine (`requested -> matched -> en_route -> started -> completed`) stored in a strongly consistent DB. Shard by city or region, since rides rarely cross regions.

**Ticket booking deep dive**: the problem is concurrency on scarce seats.
1. Show seats; the user picks one. Create a **hold** with expiry (5-10 minutes): `UPDATE seats SET status='HELD', held_by=$u, hold_until=now()+interval '10 min' WHERE id=$s AND status='AVAILABLE'`; check affected rows = 1.
2. Payment: call the provider with an **idempotency key**; on success, mark `BOOKED` in a transaction; on failure or expiry, release the hold with a sweeper job.
3. Hot events (a concert on-sale) cause huge spikes: use a **virtual waiting room queue** to admit users at a controlled rate.

**Payments**: store an immutable ledger (double-entry), process asynchronously via webhooks, reconcile daily with the provider, and make every step idempotent. Never trust the client for the amount.

**Bottlenecks**: location write rate, hot cells in city centres, seat row contention (use short transactions and row-level locks), provider timeouts leaving unknown payment state (query the provider by idempotency key before retrying).

### Senior-level insight
Correctness beats speed on money and seats, so use a relational DB with transactions for those paths and let everything else be eventually consistent. For unknown payment outcomes, design a reconciliation job rather than hoping. Surge pricing is computed per cell from supply and demand counts.

### Follow-ups interviewers ask
- How do you avoid double booking? Conditional update or `SELECT ... FOR UPDATE` plus hold expiry.
- Geohash vs quadtree? Simplicity vs adaptive density.
- What if the payment call times out? Query by idempotency key, then reconcile.

## Design typeahead (autocomplete), a search engine and a web crawler. {staff}

### Short answer
Typeahead needs very fast prefix lookup: a trie or precomputed top-K suggestions per prefix, cached and updated offline. A search engine builds an inverted index (term to document list) and ranks results. A web crawler uses a URL frontier, politeness rules and deduplication to fetch pages at scale. The hardest part in each is the offline pipeline that feeds a fast read path.

### Deep dive
**Typeahead**: requirements: under 100 ms, top 5-10 suggestions per prefix. Estimates: 10B searches/day, each typed over several keystrokes, means hundreds of thousands of prefix requests per second, so cache heavily.
- Data: query log aggregated into `(query, count)`.
- Structure: a **trie** where each node stores top-K completions, built offline (hourly or daily) with MapReduce or Spark; serve from memory or Redis (`prefix -> top-K list`). Shard by first letters or by hash of prefix.
- Client: debounce keystrokes by about 100-200 ms, cache results locally.
- Freshness: merge trending queries from a streaming job.

**Search engine**: documents are tokenised, normalised (lowercase, stemming), and stored in an **inverted index**: `term -> sorted list of (docId, positions)`. A query intersects posting lists and ranks with TF-IDF or BM25 plus signals (freshness, popularity). Elasticsearch/OpenSearch/Lucene do this. Shard the index by document; every query fans out to all shards (scatter-gather) and merges top results; replicate for availability. Writes go to the DB first, then a change stream (CDC or outbox) updates the index asynchronously.

**Web crawler deep dive**:
1. **URL frontier**: priority queue plus per-host queues (politeness: respect `robots.txt` and limit requests per host).
2. Fetchers (many workers) download pages; DNS cache helps.
3. Parser extracts text and links; new URLs are checked for duplicates using a **Bloom filter** or a seen-set, and normalised (strip fragments, sort params).
4. Content dedup: hash or simhash to detect near-duplicate pages.
5. Store raw pages in object storage; send text to the indexer.
6. Handle **spider traps** (infinite URLs) with depth limits and per-domain caps. Recrawl based on how often a page changes.

**Bottlenecks**: trie memory (keep only top-K, prune rare queries), index size and merge cost, crawl politeness vs throughput, and freshness lag.

### Senior-level insight
These systems separate a fast, mostly read-only serving path from a slow offline build path. Say so explicitly. Ranking quality (relevance) matters more than infrastructure in a real search product. For typeahead, filter offensive or private suggestions.

### Follow-ups interviewers ask
- How do you update typeahead for trending terms? Streaming aggregation merged with the daily build.
- Why scatter-gather for search? Each shard holds only part of the documents.
- How do you avoid crawling the same URL? Normalise and use a Bloom filter or seen-set.

## Design a RAG or LLM application architecture for production. {staff}

### Short answer
A RAG system has an offline ingestion pipeline (parse, chunk, embed, index) and an online query path (embed the question, retrieve top chunks, rerank, build a prompt, call the LLM, stream the answer with citations). The hardest part is retrieval quality and controlling cost, latency and safety, not calling the model.

### Deep dive
**Requirements**: answer questions over private documents, with citations, per-user access control, low time to first token (about 1-2 s), predictable cost, and measurable quality.

**Estimates**: 1M documents x 20 chunks is 20M vectors. At 1536 dimensions in float32 that is about 6 KB each, so roughly 120 GB raw (quantisation can cut it a lot). 50 queries/s x about 4k prompt tokens is 200k input tokens per second, so cost and rate limits matter.

**API**: `POST /chat { conversationId, message }` with streaming (SSE); `POST /documents` to ingest; `GET /documents/{id}/status`.

**Data model**: documents and chunks in Postgres (with `pgvector`) or a vector DB (Qdrant, Pinecone, etc.); chunk row: `id, doc_id, text, embedding, metadata (tenant, ACL, source)`; conversation and message history; an evaluation dataset.

**Architecture**:
- Ingestion: upload to object storage, queue, workers parse (PDF/HTML), **chunk** (200-500 tokens with overlap, respecting headings), embed in batches, upsert to the index. Idempotent by content hash.
- Query: auth, rewrite the query using history, **hybrid retrieval** (vector plus keyword BM25), apply metadata filters (tenant, ACL) *in the query*, **rerank** top 50 down to 5-8 with a cross-encoder, assemble the prompt, call the LLM with streaming, return answer plus source links.
- Cache: embeddings of repeated queries, and full answers for repeated questions (semantic cache with care).

**Deep dive: retrieval quality**: most bad answers come from bad retrieval. Levers: chunk size and structure, hybrid search, reranking, query rewriting, metadata filters, and fresh index updates. Measure with a labelled set: recall@k for retrieval, then faithfulness and answer relevance for generation (LLM-as-judge plus human spot checks). Tell the model to answer only from context and say "I don't know" otherwise.

**Bottlenecks and risks**: LLM latency and rate limits (queue, retries with backoff, fallback model), token cost (trim context, cache, route easy questions to a smaller model), **prompt injection** from retrieved documents (treat context as untrusted data, no tools with dangerous power, output checks), data leakage across tenants (enforce ACL at retrieval, not in the prompt), and tracing every step (retrieved chunks, prompts, tokens, latency) for debugging.

### Senior-level insight
Treat the LLM as an unreliable, slow, costly dependency: apply timeouts, circuit breakers, and budgets like any external service. Ship an evaluation harness before tuning anything. Agentic flows add loops that need step limits and cost caps. Say when you would not use RAG (small corpus fits in context; the answer needs structured SQL instead).

### Follow-ups interviewers ask
- How do you reduce hallucinations? Better retrieval, grounded prompts, citations, "I don't know" path.
- How do you handle per-user permissions? Filter by ACL at retrieval time.
- How do you evaluate the system? Retrieval recall plus answer faithfulness on a labelled set.
