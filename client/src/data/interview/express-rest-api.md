---
id: express-rest-api
title: Express & REST API Design
group: Backend
icon: 🚏
summary: Express middleware and errors, REST design, validation, pagination, rate limiting, auth, security, caching, observability, testing, layering, and when to pick other API styles.
---

## How does the Express middleware chain work, and how does error-handling middleware fit in? {mid}

### Short answer
Express runs middleware functions in the order you register them. Each gets `(req, res, next)` and either ends the response or calls `next()` to pass control on. Error-handling middleware has four arguments `(err, req, res, next)` and runs when you call `next(err)` or a handler throws.

### Deep dive
An Express app is a stack of layers. A request walks through the stack in order, and only layers whose path and method match are used. A layer can:
- End the cycle: `res.json(...)`, `res.send(...)`.
- Pass on: `next()`.
- Fail: `next(err)`, which skips all normal middleware and jumps to the next error handler.

Order matters. Body parsers, request ID, logging and security headers go first; routes next; the 404 handler after routes; the error handler last.

```js
const express = require('express');
const app = express();

app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => { req.startedAt = Date.now(); next(); });

app.get('/users/:id', (req, res, next) => {
  if (!/^\d+$/.test(req.params.id)) {
    const e = new Error('Invalid id'); e.status = 400;
    return next(e);
  }
  res.json({ id: req.params.id });
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // 4 args is required
  res.status(err.status || 500).json({ error: err.message });
});
```

Express identifies an error handler by `fn.length === 4`, so you must declare all four parameters even if you do not use `next`.

### Senior-level insight
- If the response headers were already sent, call `next(err)` and let the default handler close the connection. Do not try to send again.
- Never leak stack traces or internal messages to clients in production. Log them with the request ID instead.
- Forgetting to call `next()` or to end the response makes requests hang until the client times out.
- Mount error handlers last, and you can have several: one to log, one to format.

### Follow-ups interviewers ask
- Why must the error handler have four arguments? Express uses the arity to detect it.
- How do you handle 404? A catch-all middleware after all routes.
- What is the difference between `app.use` and `app.get`? `use` matches any method and path prefix.

## How do you handle async errors in Express, and how do you structure routes in a larger app? {mid}

### Short answer
In Express 4, a rejected promise in an async handler is not caught, so you must wrap handlers or call `next(err)`. Express 5 forwards rejected promises to the error handler automatically. For structure, split code into routers per resource, and keep route files thin.

### Deep dive
In Express 4 this code hangs the request and causes an unhandled rejection:

```js
app.get('/a', async (req, res) => {
  const row = await db.find(); // throws -> not forwarded
  res.json(row);
});
```

Fixes:
- A wrapper: `const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);`
- The `express-async-errors` package (patches Express 4).
- Upgrade to Express 5, where returned promises that reject call `next(err)` for you.

```js
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

router.get('/:id', wrap(async (req, res) => {
  const user = await userService.get(req.params.id);
  if (!user) throw new NotFoundError('user');
  res.json(user);
}));
```

**Structure**: use `express.Router()` per resource (`/users`, `/orders`), mounted in one place. Group by feature (`users/users.routes.ts`, `users.controller.ts`, `users.service.ts`) rather than by file type once the app grows. Build the app in a `createApp()` function and keep `listen` in a separate file, so tests can import the app.

### Senior-level insight
- Sync throws in handlers are caught by Express; only async ones need help. Mixed behaviour confuses juniors.
- Use custom error classes (`NotFoundError`, `ValidationError`) with a status code, and map them in one error handler, instead of choosing status codes in every route.
- Routers can have their own middleware, such as auth for `/admin`.

### Follow-ups interviewers ask
- What changed in Express 5? Promise rejections are forwarded to error handling.
- Why separate `app` from `server`? Testing and clean shutdown.
- Feature folders vs layer folders? Features scale better.

## What are the core REST principles, and how do you model resources well? {mid}

### Short answer
REST models your API as resources identified by URLs, manipulated with standard HTTP methods, with stateless requests and clear representations (usually JSON). A good model uses nouns for resources, nested paths only where ownership is clear, and consistent shapes.

### Deep dive
Key ideas from REST:
- **Resources and URLs**: `/orders/42`, not `/getOrder?id=42`.
- **Uniform interface**: methods carry the meaning (`GET` read, `POST` create, `PUT` replace, `PATCH` update, `DELETE` remove).
- **Stateless**: each request has all information needed (auth token, ids). The server keeps no session in memory, so any instance can answer.
- **Cacheable** responses and a layered system (proxies, CDN, gateway).
- HATEOAS (links in responses) is part of strict REST, but most real APIs skip it.

Modelling tips:
- Use plural nouns: `/users`, `/users/{id}/orders`.
- Keep nesting to one or two levels. `/orders/{id}` is better than `/users/1/orders/5/items/9`.
- Actions that do not fit CRUD: model as a sub-resource or a state change, such as `POST /orders/42/cancellations` or `POST /payments/{id}/refund`.
- Use one error format everywhere, for example RFC 7807 problem details: `type`, `title`, `status`, `detail`.
- Use consistent naming (camelCase or snake_case, not both), ISO 8601 dates in UTC, and string or numeric ids consistently.

```http
POST /orders
{ "items": [{ "sku": "A1", "qty": 2 }] }

201 Created
Location: /orders/9001
{ "id": 9001, "status": "pending" }
```

### Senior-level insight
- Do not leak the database shape. Design the resource around what clients need.
- Many "REST" APIs are really RPC over HTTP. That is fine; be consistent and document it.
- Avoid verbs in paths except for real commands. Never expose internal auto-increment ids if enumeration is a risk; use UUIDs or opaque ids.

### Follow-ups interviewers ask
- PUT vs PATCH? Full replace vs partial update.
- How do you model long-running operations? Return `202 Accepted` with a status resource.
- Is REST stateless if I use JWT? Yes, the token travels with each request.

## Explain HTTP methods, status codes and idempotency. How do idempotency keys make POST safe to retry? {senior}

### Short answer
`GET`, `PUT` and `DELETE` are idempotent: repeating them gives the same server state. `POST` is not. For payments or orders, clients send an `Idempotency-Key` header and the server stores the first result, returning it again for retries.

### Deep dive
| Method | Safe | Idempotent |
|---|---|---|
| GET, HEAD | yes | yes |
| PUT, DELETE | no | yes |
| POST | no | no |
| PATCH | no | not guaranteed |

Status codes to use properly: `200` OK, `201` Created (with `Location`), `202` Accepted (async), `204` No Content, `400` bad input, `401` not authenticated, `403` not allowed, `404` not found, `409` conflict, `412` precondition failed, `422` validation failed, `429` too many requests, `500` server bug, `502/503/504` upstream or availability problems.

Networks fail. If a client sends `POST /payments` and times out, it does not know whether the payment happened. Retrying may charge twice. The idempotency key pattern:
1. Client generates a unique key (UUID) per logical operation.
2. Server looks up the key (in Redis or a DB table with a unique constraint).
3. If new: process, store the response (status and body) under the key.
4. If seen and finished: return the stored response.
5. If seen and still running: return `409` or wait.

```js
async function idempotent(req, res, next) {
  const key = req.get('Idempotency-Key');
  if (!key) return next();
  const ok = await redis.set(`idem:${key}`, 'processing', 'NX', 'EX', 86400);
  if (!ok) {
    const saved = await redis.get(`idem:${key}:res`);
    return saved ? res.json(JSON.parse(saved)) : res.status(409).end();
  }
  next(); // handler later stores the response under idem:key:res
}
```

### Senior-level insight
- Also hash the request body with the key; the same key with a different body should return an error.
- The real guarantee needs atomicity with the business write (same DB transaction or unique constraint), not only a Redis check.
- Make `PUT` and `DELETE` truly idempotent: deleting something already gone should still be a success (or a consistent `404`), by a documented rule.
- Do not use `GET` for actions with side effects. Crawlers and prefetchers call it.

### Follow-ups interviewers ask
- 401 vs 403? Not authenticated vs authenticated but not allowed.
- 400 vs 422? Malformed request vs valid format but failed rules.
- How long do you keep idempotency keys? Typically 24 hours, long enough for retries.

## How would you version an API and evolve it without breaking clients? {senior}

### Short answer
Prefer additive, backward-compatible changes so you rarely need a new version. When a breaking change is unavoidable, use a version in the URL path (`/v1/`) or a header, run both versions, and deprecate the old one with a clear timeline.

### Deep dive
Options:
- **URL path** (`/v1/users`): simple, visible, easy to route and cache. Most common.
- **Header or media type** (`Accept: application/vnd.myapi.v2+json`): cleaner URLs, but harder to test in a browser and to cache.
- **Query parameter** (`?version=2`): easy but messy.
- **Date-based versions** (as some public APIs do): pin each client to the version at signup and let them upgrade.

Non-breaking (safe) changes: adding a field, adding an optional parameter, adding a new endpoint. Breaking changes: removing or renaming a field, changing a type, changing meaning, making an optional field required, tightening validation.

Practical approach:
1. Clients must ignore unknown fields (tolerant reader).
2. Mount routers per version: `app.use('/v1', v1Router); app.use('/v2', v2Router);` and share the service layer, with thin mappers per version.
3. Announce deprecation with `Deprecation` and `Sunset` headers and docs.
4. Track usage per version in metrics, so you know when it is safe to remove the old one.

### Senior-level insight
- Versioning the whole API for one changed endpoint creates a lot of duplicate code. Keep versions as thin as possible: shared domain logic, versioned DTOs.
- Internal APIs with one client can often skip versions and use coordinated deploys, but mobile apps cannot, since old app versions live for years.
- Contract tests catch accidental breaking changes before release.

### Follow-ups interviewers ask
- Is adding a field breaking? No, if clients are tolerant readers.
- How do you retire a version? Metrics, notice, sunset header, then remove.
- Header vs URL versioning? Cleanliness vs simplicity and cacheability.

## How do you validate requests in Express, and what does contract-first with OpenAPI add? {senior}

### Short answer
Validate every input at the edge with a schema library such as zod or Joi, in a middleware that rejects bad requests with a clear `400` or `422`. Contract-first means writing the OpenAPI spec first and generating docs, types, validators and tests from it.

### Deep dive
Never trust `req.body`, `req.query` or `req.params`. A schema gives you three things at once: validation, parsing (coercing `"5"` to `5`), and TypeScript types.

```js
const { z } = require('zod');

const CreateUser = z.object({
  email: z.string().email(),
  age: z.coerce.number().int().min(18).optional(),
}).strict(); // reject unknown keys

const validate = (schema, where = 'body') => (req, res, next) => {
  const r = schema.safeParse(req[where]);
  if (!r.success) {
    return res.status(422).json({ errors: r.error.flatten() });
  }
  req[where] = r.data; // use parsed data
  next();
};

app.post('/users', validate(CreateUser), createUser);
```

Zod gives type inference (`z.infer`), while Joi has a long history and rich rules. Both work; pick one and use it everywhere.

**Contract-first with OpenAPI**: the spec (YAML or JSON) is the source of truth. Benefits: shared agreement between frontend and backend before code, generated client SDKs and docs (Swagger UI), request/response validation (for example `express-openapi-validator`), and mock servers. Code-first (spec generated from code) is faster to start and keeps spec and code in sync, but the contract can drift from design intent.

### Senior-level insight
- Validate responses in tests (not always in production) so the spec stays true.
- Use `.strict()` or strip unknown keys to avoid mass-assignment bugs, such as a client setting `isAdmin: true`.
- Business rules that need the database (unique email) belong in the service layer, backed by a DB constraint, not only in the schema.
- Set body size limits and reject wrong content types.

### Follow-ups interviewers ask
- Why validate if you have TypeScript? Types vanish at runtime.
- 400 or 422? Either, but be consistent and document it.
- Contract-first vs code-first trade-off? Design intent vs convenience.

## Compare offset and cursor pagination. How do you add filtering and sorting safely? {senior}

### Short answer
Offset pagination (`?page=3&limit=20`) is simple but slow on big tables and unstable when data changes. Cursor (keyset) pagination uses the last seen value to fetch the next page, so it is fast and stable. Filtering and sorting should use an allow-list of fields.

### Deep dive
**Offset**: `SELECT ... ORDER BY id LIMIT 20 OFFSET 10000`. The database must read and discard 10000 rows, so cost grows with page number. If rows are inserted or deleted between requests, items repeat or go missing. Good for small data and "jump to page N" UIs.

**Cursor/keyset**: `WHERE (created_at, id) < ($1, $2) ORDER BY created_at DESC, id DESC LIMIT 20`. It uses an index, so cost is constant, and results are stable. The cursor is an opaque string (often base64 of the last sort values). You cannot jump to a random page, and the sort key must be unique (add `id` as a tie-breaker).

```js
const limit = Math.min(Number(req.query.limit) || 20, 100);
const cursor = req.query.cursor
  ? JSON.parse(Buffer.from(req.query.cursor, 'base64url').toString())
  : null;
const rows = await db.query(
  `SELECT * FROM posts
   WHERE ($1::timestamptz IS NULL OR (created_at, id) < ($1, $2))
   ORDER BY created_at DESC, id DESC LIMIT $3`,
  [cursor?.t ?? null, cursor?.id ?? null, limit + 1]);
const hasMore = rows.length > limit;
const items = rows.slice(0, limit);
res.json({ items, nextCursor: hasMore ? encode(items.at(-1)) : null });
```

Fetching `limit + 1` rows tells you if there is a next page without a count query.

**Filtering and sorting**: accept `?status=paid&sort=-createdAt`. Map allowed field names to columns in code, and use parameters for values. Never put user input directly in `ORDER BY` or column names.

### Senior-level insight
- `COUNT(*)` on large tables is expensive. Offer a total only when needed, or an estimate.
- Always cap `limit`. Otherwise one request can pull the whole table.
- Make sure the filter and sort columns have a matching composite index.
- Encode cursors as opaque so you can change their content later.

### Follow-ups interviewers ask
- Why is offset slow at large pages? The DB scans and discards skipped rows.
- Why add `id` to the sort? Ties in `created_at` would break the cursor.
- How do you prevent SQL injection in sorting? Allow-list of columns.

## How would you implement rate limiting for an API? {senior}

### Short answer
Count requests per client key (API key, user ID or IP) in a shared store like Redis, and return `429 Too Many Requests` with `Retry-After` when the limit is passed. Choose an algorithm that fits: fixed window, sliding window or token bucket.

### Deep dive
Algorithms:
- **Fixed window**: counter per minute. Simple, but allows a burst of 2x at the window edge.
- **Sliding window** (log or counter): smoother and more accurate, costs more memory.
- **Token bucket**: tokens refill at a steady rate, and a request takes one. Allows short bursts and a steady average. Most popular.
- **Leaky bucket**: smooths output to a constant rate.

In-memory limiters (like the default store of `express-rate-limit`) work only per process. With several instances, each has its own counter, so the real limit is multiplied. Use a shared store such as Redis, with an atomic operation (a Lua script or `INCR` plus `EXPIRE`).

```js
async function limiter(req, res, next) {
  const key = `rl:${req.user?.id ?? req.ip}:${Math.floor(Date.now() / 60000)}`;
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, 60);
  res.set('X-RateLimit-Remaining', String(Math.max(0, 100 - n)));
  if (n > 100) {
    res.set('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
}
```

Tips: different limits per route (login is stricter), per plan, and per key type. Send headers so clients can back off, and tell clients to retry with exponential backoff plus jitter.

### Senior-level insight
- Behind a proxy, `req.ip` is the proxy's address unless you set `trust proxy` correctly. A wrong setting lets attackers spoof `X-Forwarded-For` and bypass limits.
- Often it is better to rate limit at the edge (gateway, CDN, nginx) and keep fine-grained, per-user limits in the app.
- Decide what happens if Redis is down: fail open (allow) for availability or fail closed for security.
- Rate limiting is not the same as concurrency limiting or load shedding; you may need both.

### Follow-ups interviewers ask
- Why not in-memory? It breaks with multiple instances.
- Token bucket vs fixed window? Burst control and edge effects.
- How do you protect login from brute force? Strict per-account and per-IP limits plus lockout or delays.

## How do you build authentication middleware, and how do CORS and security headers (helmet) fit in? {senior}

### Short answer
Auth middleware reads the credential (a bearer token or session cookie), verifies it, attaches the user to `req`, and returns `401` if it fails. Authorization (roles, ownership) is a separate step that returns `403`. CORS controls which browser origins may call you, and `helmet` sets protective headers.

### Deep dive
Authentication versus authorization:
- **Authentication**: who are you? Verify a JWT signature, expiry, issuer and audience; or look up a session in Redis.
- **Authorization**: what can you do? Check role, permission or resource ownership in each handler or policy layer.

```js
const jwt = require('jsonwebtoken');

function auth(req, res, next) {
  const h = req.get('Authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });
  try {
    req.user = jwt.verify(token, process.env.JWT_PUBLIC_KEY, {
      algorithms: ['RS256'], audience: 'my-api',
    });
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}
const requireRole = (r) => (req, res, next) =>
  req.user?.roles?.includes(r) ? next() : res.status(403).json({ error: 'Forbidden' });
```

**CORS** is a browser rule, not a server security tool. The browser checks `Access-Control-Allow-Origin` headers and sends a preflight `OPTIONS` request for non-simple requests. Use the `cors` package with an explicit allow-list of origins. Never combine `origin: '*'` with credentials.

**helmet** sets headers: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy`, frame protections and removes `X-Powered-By`. For JSON APIs the defaults are a cheap baseline.

### Senior-level insight
- Always pin the JWT algorithm list. Accepting `none` or mixing HS/RS keys has caused real breaches.
- JWTs cannot be revoked easily; use short expiry plus refresh tokens, or a deny-list for sensitive cases.
- Check ownership on every resource (`order.userId === req.user.id`). Missing checks are the classic IDOR bug.
- If you use cookies for auth, you also need CSRF protection (`SameSite`, tokens). Bearer headers do not have this problem.

### Follow-ups interviewers ask
- 401 vs 403? Missing/invalid identity vs not permitted.
- Does CORS protect my API from curl? No, it is only enforced by browsers.
- Cookies vs bearer tokens? CSRF risk vs XSS exposure of storage.

## How do you handle file uploads and large downloads in an Express API? {senior}

### Short answer
Do not load files into memory. Stream uploads to disk or object storage using a multipart parser like `busboy` or `multer`, enforce size and type limits, and stream downloads with `pipeline`. For large files, prefer pre-signed URLs so the file bypasses your server.

### Deep dive
`express.json()` does not parse multipart bodies. Common tools:
- **multer** (built on busboy): easy, supports memory or disk storage. Memory storage is risky for large files.
- **busboy**: low-level streaming, lets you pipe the file directly to S3 without a temp file.

Limits matter: max file size, number of files, allowed MIME types (check magic bytes, not only the client-sent header), and a request timeout.

```js
const multer = require('multer');
const upload = multer({
  dest: '/tmp/uploads',
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) =>
    cb(null, ['image/png', 'image/jpeg'].includes(file.mimetype)),
});
app.post('/avatar', auth, upload.single('file'), async (req, res) => {
  await storage.put(req.file.path, `avatars/${req.user.id}`);
  res.status(201).json({ ok: true });
});
```

**Downloads**: use `fs.createReadStream` and `stream.pipeline` to `res`, set `Content-Type`, `Content-Length` and `Content-Disposition`. Support `Range` requests for video and resume.

**Pre-signed URLs**: the API returns a short-lived signed URL, the client uploads straight to S3 or GCS, then calls your API to confirm. This saves bandwidth, CPU and memory on your servers.

### Senior-level insight
- Never trust the original filename. Generate your own names to prevent path traversal and overwrites.
- Scan files for malware if users can share them, and serve user content from a separate domain to avoid XSS.
- Handle client aborts (`req.on('aborted')` / `close`) so temp files are cleaned up.
- For very large or resumable uploads use a protocol like tus or S3 multipart.

### Follow-ups interviewers ask
- Why not `memoryStorage` for big files? Memory pressure and DoS.
- How do you verify a file type? Magic bytes, not extension.
- Why pre-signed URLs? Avoid proxying bytes through your server.

## How do you add logging, request IDs and observability to an Express service? {senior}

### Short answer
Generate or accept a request ID per request, attach it to every log line (using `AsyncLocalStorage` or a child logger), and log in structured JSON. Add metrics (rate, errors, duration) and distributed tracing, so you can follow one request across services.

### Deep dive
The three pillars: **logs**, **metrics**, **traces**.

**Logs**: use a structured logger such as `pino` (fast) with `pino-http`. Include: request ID, method, route pattern (not the raw URL, to avoid high cardinality), status, duration, user ID. Redact secrets (`authorization`, passwords). Use levels properly and keep logs on stdout; the platform ships them.

**Request ID**: take `X-Request-Id` from the gateway if present, otherwise create one, return it in the response header, and pass it to downstream calls. Support teams can then search all logs for it.

```js
const pino = require('pino-http')({
  genReqId: (req, res) => {
    const id = req.get('x-request-id') || crypto.randomUUID();
    res.set('x-request-id', id);
    return id;
  },
  redact: ['req.headers.authorization'],
});
app.use(pino);
app.get('/x', (req, res) => { req.log.info('handling'); res.send('ok'); });
```

**Metrics**: with Prometheus (`prom-client`) track the RED signals: Rate, Errors, Duration (histogram, with p95 and p99). Label by route pattern and status class, not by user id.

**Tracing**: OpenTelemetry auto-instruments Express, HTTP clients and DB drivers, and propagates the `traceparent` header.

### Senior-level insight
- Log one line per request at the end, with the final status and duration, rather than many noisy lines.
- High-cardinality labels (user id, full URL) can blow up your metrics system.
- Add health endpoints: liveness (process is up) and readiness (dependencies are reachable). Keep them cheap.
- Alert on symptoms (error rate, latency SLO burn), not on every cause.

### Follow-ups interviewers ask
- How does the request ID reach deep functions? `AsyncLocalStorage` or child logger.
- Why route pattern, not URL, in metrics? Cardinality.
- Liveness vs readiness? Restart me vs do not send me traffic.

## How do HTTP caching headers and ETags work, and how would you use them in an API? {senior}

### Short answer
`Cache-Control` tells clients and proxies how long they may reuse a response. An `ETag` is a version fingerprint; the client sends it back in `If-None-Match`, and the server replies `304 Not Modified` with no body if nothing changed. This saves bandwidth and load.

### Deep dive
Main headers:
- `Cache-Control: max-age=60` : cache for 60 seconds. `public` allows shared caches (CDN), `private` only the browser. `no-store` means never store (sensitive data). `no-cache` means store but revalidate every time.
- `ETag` and `If-None-Match`: validation. If it matches, return `304`.
- `Last-Modified` and `If-Modified-Since`: time-based validation.
- `Vary: Accept-Encoding, Authorization`: tells caches which request headers change the response. Missing `Vary` can serve one user's data to another.
- `stale-while-revalidate`: serve stale data while refreshing in the background.

Express generates weak ETags for `res.send`/`res.json` by default, by hashing the body. The server still builds the whole response, so you save bandwidth but not compute. For real savings, compute a version cheaply (for example an `updated_at` or version column) before doing the work.

```js
app.get('/products/:id', async (req, res) => {
  const p = await repo.getMeta(req.params.id); // cheap: id + version
  const etag = `"p-${p.id}-${p.version}"`;
  if (req.get('If-None-Match') === etag) return res.status(304).end();
  const full = await repo.get(req.params.id);
  res.set({ ETag: etag, 'Cache-Control': 'public, max-age=30' });
  res.json(full);
});
```

ETags also help with **optimistic concurrency**: clients send `If-Match` on `PUT`, and the server returns `412 Precondition Failed` if the resource changed, which prevents lost updates.

### Senior-level insight
- Never mark user-specific responses `public`. Use `private` or `no-store`.
- Caching `POST` is rare; design cacheable data as `GET` resources.
- A CDN in front of public read endpoints can cut load a lot, but you need a purge or short TTL plan.

### Follow-ups interviewers ask
- `no-cache` vs `no-store`? Revalidate vs never store.
- What is `Vary` for? Cache key includes those headers.
- How do ETags prevent lost updates? `If-Match` with `412`.

## How do you organise an API in layers (controller, service, repository), and how do you test it with supertest? {senior}

### Short answer
The controller handles HTTP only (parse, validate, call, respond). The service holds business rules and is HTTP-agnostic. The repository talks to the database. This keeps logic testable. Test the HTTP layer with `supertest`, and the service with fast unit tests.

### Deep dive
Responsibilities:
- **Controller/route handler**: read `req`, call the service, map the result or error to a status code and JSON. No SQL, no business rules.
- **Service**: business logic, transactions, calls to other services and queues. Throws domain errors (`NotFoundError`), never touches `req` or `res`.
- **Repository**: queries (Prisma, SQL). Returns domain objects. Easy to swap or fake.

Dependencies are passed in (constructor or factory), so tests can use fakes without heavy mocking tools.

```js
// app.js
function createApp({ userService }) {
  const app = express();
  app.use(express.json());
  app.get('/users/:id', wrap(async (req, res) => {
    res.json(await userService.get(req.params.id));
  }));
  app.use(errorHandler);
  return app;
}

// users.test.js
const request = require('supertest');
test('GET /users/1 returns 404 when missing', async () => {
  const app = createApp({ userService: { get: async () => { throw new NotFoundError(); } } });
  const res = await request(app).get('/users/1');
  expect(res.status).toBe(404);
});
```

`supertest` runs the app on an ephemeral port, so no port clashes and no manual server start. Use it with a real test database (containers) for integration tests, and check status, headers, body shape, auth failures, validation errors and the error format.

### Senior-level insight
- Layers are a tool, not a goal. A tiny CRUD route does not need three files; but once rules grow, move them out of the controller.
- Avoid leaking ORM models through the service to the HTTP layer; map to DTOs so DB changes do not break the API.
- Do not mock the database in repository tests. Mocks hide bad SQL.
- Put transactions in the service (unit of work), not scattered in the repositories.

### Follow-ups interviewers ask
- Where does validation live? At the edge in the controller, with domain rules in the service.
- Why inject dependencies? Testability.
- How do you test auth? Send valid, expired and missing tokens through supertest.

## When would you choose GraphQL, tRPC or gRPC over REST, and what do an API gateway and a BFF add? {staff}

### Short answer
REST is the default for public, cacheable, resource-style APIs. GraphQL fits clients with varied data needs, tRPC fits a TypeScript full-stack with one team, and gRPC fits fast internal service-to-service calls. A gateway centralises cross-cutting concerns, and a BFF shapes data per client type.

### Deep dive
| Style | Strength | Cost |
|---|---|---|
| REST | Simple, cacheable, universal tooling | Over/under-fetching, many round trips |
| GraphQL | Client picks fields, one request for a graph, strong schema | Harder caching, N+1 (needs DataLoader), query cost control, more complexity |
| tRPC | End-to-end TypeScript types, no schema step | TS-only, tight coupling, not for public APIs |
| gRPC | Protobuf binary, streaming, codegen, low latency | Limited browser support (needs gRPC-web), harder to debug |

Rules of thumb:
- Public API for third parties: REST (plus OpenAPI).
- Mobile and web with many different screens and a rapidly changing UI: GraphQL.
- Monorepo with Next.js and Node, one team: tRPC.
- Microservices needing speed and strict contracts: gRPC.

**API gateway**: a single entry point (Kong, AWS API Gateway, Envoy, nginx) that handles TLS, authentication, rate limiting, routing, request logging and sometimes caching, so each service does not repeat that work. Keep business logic out of it.

**BFF (Backend for Frontend)**: a small service per client type (web, mobile) that aggregates calls to backend services and returns exactly the shape that client needs. It reduces round trips and keeps client-specific logic out of core services.

### Senior-level insight
- GraphQL moves complexity to the server: you need depth and cost limits, persisted queries and field-level auth, or one query can take your database down.
- A gateway becomes a bottleneck and a single point of failure if it grows business logic. Keep it thin and highly available.
- A BFF per team can duplicate logic; use it when clients really differ, not by default.
- You can mix styles: REST for public, gRPC internally, GraphQL or a BFF at the edge.

### Follow-ups interviewers ask
- How do you avoid N+1 in GraphQL? DataLoader batching.
- Why not gRPC from a browser? Needs gRPC-web and a proxy.
- Gateway vs BFF? Generic cross-cutting vs client-specific aggregation.
