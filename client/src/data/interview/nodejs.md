---
id: nodejs
title: Node.js Internals
group: Backend
icon: 🟩
summary: V8 and libuv, the event loop, thread pool, streams, scaling, modules, errors, shutdown, memory, profiling, security and testing.
---

## How does Node.js work under the hood, and why can one thread handle thousands of connections? {mid}

### Short answer
Node runs your JavaScript on a single main thread using the V8 engine. Network and file work is handed to the operating system or to libuv, which tells Node when it is done. Because the main thread never waits for I/O, it can serve thousands of connections at once.

### Deep dive
Node has three main parts:
- **V8** compiles and runs JavaScript. It has the heap, the call stack and the garbage collector.
- **libuv** is a C library that provides the event loop, the thread pool, and a cross-platform layer over epoll (Linux), kqueue (macOS) and IOCP (Windows).
- **Node bindings and core modules** (`fs`, `net`, `http`, `crypto`) connect JS to libuv and to C/C++ code.

When you call `socket.read()` or `fs.readFile()`, Node passes the request to libuv and returns right away. Your callback is stored. When the OS says the socket is readable, libuv puts the callback in a queue and the event loop runs it on the main thread.

So the model is: many waiting operations, one thread running small pieces of JS. This works well for I/O-bound work, like APIs that mostly wait for a database. It does not work well for CPU-bound work, because a long calculation on the main thread stops every other request.

```js
const http = require('http');
http.createServer((req, res) => {
  // runs on the main thread, must be short
  res.end('ok');
}).listen(3000);
```

### Senior-level insight
- "Node is single-threaded" is only half true. Your JS is single-threaded, but libuv has a thread pool, V8 uses helper threads for GC and compilation, and you can add `worker_threads`.
- Concurrency comes from non-blocking I/O, not from parallel JS. Say this clearly.
- The real limit is CPU per request. A senior answer names this and says how to move CPU work out (workers, queues, other services).

### Follow-ups interviewers ask
- What are the phases of the event loop? See the next question.
- Which operations use the thread pool? See the thread pool question.
- What if my work is CPU-heavy? See the worker_threads and blocking questions.

## What are the phases of the event loop, and how do process.nextTick, promises, setTimeout and setImmediate fit in? {senior}

### Short answer
Each loop turn goes through timers, pending callbacks, idle/prepare, poll, check and close callbacks. `process.nextTick` and promise microtasks run between each callback, before the loop moves on. `setImmediate` runs in the check phase, right after poll.

### Deep dive
The phases in order:
1. **Timers**: runs expired `setTimeout` and `setInterval` callbacks.
2. **Pending callbacks**: some deferred system callbacks, such as certain TCP errors.
3. **Idle, prepare**: internal use.
4. **Poll**: waits for and runs I/O callbacks. If there is nothing to do and `setImmediate` is queued, it moves on to check. Otherwise it can block here until a timer is due.
5. **Check**: runs `setImmediate` callbacks.
6. **Close callbacks**: for example `socket.on('close')`.

Between every callback (since Node 11), Node drains two queues: first the `process.nextTick` queue, then the promise microtask queue. These are not loop phases. They run as soon as the current JS stack is empty.

```js
setTimeout(() => console.log('timeout'), 0);
setImmediate(() => console.log('immediate'));
process.nextTick(() => console.log('nextTick'));
Promise.resolve().then(() => console.log('promise'));
// nextTick, promise, then timeout/immediate
```

From the main module, `timeout` vs `immediate` order is not guaranteed; it depends on process speed. Inside an I/O callback, `setImmediate` always runs first, because the loop is in poll and goes to check next.

### Senior-level insight
- Recursive `process.nextTick` or recursive promise chains can starve I/O, because the queues must be empty before the loop continues. Use `setImmediate` to yield.
- `setTimeout(fn, 0)` really means at least 1 ms.
- Timers are not exact. They run "no sooner than", and a busy loop delays them.

### Follow-ups interviewers ask
- Why can nextTick starve the loop? Because the queue is drained fully each time.
- How does this differ from browsers? Browsers have task and microtask queues plus rendering; Node has libuv phases.
- Where do `await` continuations run? As promise microtasks.

## What is the libuv thread pool, and which operations use it? {senior}

### Short answer
libuv keeps a pool of worker threads, default size 4, for work that has no non-blocking OS API. It is used for `fs`, `dns.lookup`, some `crypto` and `zlib` functions. Network sockets do not use it.

### Deep dive
Operating systems offer good async APIs for sockets (epoll, kqueue, IOCP) but not for regular file I/O on many platforms. So libuv runs those blocking calls on pool threads and posts the result back to the loop.

What uses the pool:
- Most `fs.*` async functions
- `dns.lookup` (uses `getaddrinfo`). `dns.resolve*` does not, it uses c-ares and the network.
- `crypto.pbkdf2`, `crypto.scrypt`, `crypto.randomBytes`, and some others
- `zlib` async compression

What does not: TCP/UDP sockets, HTTP, pipes in most cases, timers.

You change the size with `UV_THREADPOOL_SIZE` (max 1024), and it must be set before the pool is first used, so set it in the environment at start.

```js
const crypto = require('crypto');
const t = Date.now();
for (let i = 0; i < 8; i++) {
  crypto.pbkdf2('pw', 'salt', 1e6, 64, 'sha512', () =>
    console.log(i, Date.now() - t));
}
// With 4 threads you see two batches of 4 finishing
```

### Senior-level insight
- A classic production bug: many slow `bcrypt` or `fs` calls fill the 4 threads, and then `dns.lookup` calls wait behind them. Outgoing HTTP requests look slow, but the cause is the pool queue.
- Raising the pool size beyond the CPU core count helps only for I/O-style waits, not for CPU-heavy work.
- Use `dns.lookup` caching or a resolver cache if DNS is a bottleneck.

### Follow-ups interviewers ask
- How do you know the pool is saturated? Event loop delay is fine, but async calls are slow; measure queue wait.
- Is the pool the same as worker_threads? No, workers run your JS; the pool runs native tasks.
- Why does `dns.lookup` use the pool? It calls blocking `getaddrinfo`.

## How do you block the event loop by accident, and how do you detect and fix it? {senior}

### Short answer
Any long synchronous work on the main thread blocks it: big `JSON.parse`, heavy regex, sync `fs` calls, large loops, crypto in sync mode. You detect it by measuring event loop delay, and fix it by splitting the work, moving it to workers, or using a different design.

### Deep dive
Common causes:
- `JSON.parse` / `JSON.stringify` of multi-MB payloads
- Regex with catastrophic backtracking (ReDoS), such as `/(a+)+$/`
- `fs.readFileSync`, `crypto.pbkdf2Sync` in request handlers
- Sorting or mapping huge arrays
- A tight `for` loop on large data

Detection:
- `perf_hooks.monitorEventLoopDelay()` gives a histogram of loop delay. Alert when p99 is above, say, 100 ms.
- Symptoms: latency spikes for all routes at the same time, health checks time out, while CPU is at 100% on one core.
- Profiling: `node --cpu-prof` or Clinic.js Doctor shows the long tasks.

```js
const { monitorEventLoopDelay } = require('perf_hooks');
const h = monitorEventLoopDelay({ resolution: 10 });
h.enable();
setInterval(() => {
  console.log('p99 ms', h.percentile(99) / 1e6);
  h.reset();
}, 5000);
```

Fixes:
1. Move CPU work to `worker_threads` or a job queue.
2. Chunk the work and yield with `setImmediate` between chunks.
3. Use streaming parsers for large JSON.
4. Use safe regex or a linear-time engine; limit input size.

### Senior-level insight
- One blocked request hurts every other request on that process. This is the biggest difference from thread-per-request servers.
- User-supplied input to a regex or a parser is a denial-of-service risk. Limit body sizes (`express.json({ limit })`).
- Do not "fix" it by adding more processes only; find the blocking code.

### Follow-ups interviewers ask
- How would you move CPU work off the main thread? See worker_threads question.
- What is ReDoS? A regex that takes exponential time on crafted input.
- How do you test for blocking in CI? Load test and assert loop delay.

## What are streams and Buffers, and what is backpressure? How do you handle it correctly? {senior}

### Short answer
Streams process data in chunks instead of loading everything in memory. Backpressure is the signal that the consumer is slower than the producer, so the producer must pause. In Node, use `pipeline()` or `pipe()` and respect the return value of `write()`.

### Deep dive
There are four types: Readable, Writable, Duplex and Transform. Each has an internal buffer with a limit called `highWaterMark` (16 KB by default for byte streams, 16 objects in object mode).

When `writable.write(chunk)` returns `false`, the buffer is full. The producer should stop and wait for the `'drain'` event. `pipe()` and `pipeline()` do this for you. If you ignore it, memory grows without bound, because the reader keeps pushing data faster than the writer drains it.

```js
const { pipeline } = require('stream/promises');
const fs = require('fs');
const zlib = require('zlib');

await pipeline(
  fs.createReadStream('big.log'),
  zlib.createGzip(),
  fs.createWriteStream('big.log.gz')
);
```

Prefer `pipeline` over `pipe` because `pipe` does not forward errors or clean up on failure. `pipeline` destroys all streams if one fails and gives you one promise to await.

Async iteration also works: `for await (const chunk of readable)`. It respects backpressure naturally.

### Buffers
Stream chunks are usually `Buffer`s: fixed-size raw bytes outside the V8 heap, a subclass of `Uint8Array`. `Buffer.alloc(n)` is zero-filled; `allocUnsafe(n)` is faster but may hold old data. `subarray()` shares memory instead of copying. Byte length is not string length for non-ASCII text (`Buffer.from('héllo').length` is 6). Converting chunks to strings one by one can split a multi-byte character, so use `StringDecoder` or concat first. Buffer memory shows as `external` or `arrayBuffers` in `process.memoryUsage()`, not in the heap.

### Senior-level insight
- Serving a 2 GB file with `readFile` and `res.send` would crash or spike memory. Streaming keeps memory flat.
- Always handle `'error'` events. An unhandled stream error can crash the process.
- Slow clients (slowloris style) can hold buffers; set timeouts.
- Transform streams are a good place for per-chunk parsing, such as CSV to rows.

### Follow-ups interviewers ask
- What does `highWaterMark` do? Sets the buffer threshold that triggers backpressure.
- Why `pipeline` over `pipe`? Error handling and cleanup.
- How do you stream a DB export to an HTTP response? Cursor, Transform to CSV, `pipeline` to `res`.

## Compare cluster, worker_threads and child_process, and how do you scale Node across cores and machines? {senior}

### Short answer
`cluster` runs several Node processes that share one server port, to use all CPU cores for request handling. `worker_threads` run JS in threads inside one process, good for CPU-heavy tasks and shared memory. `child_process` starts any external program or a separate Node script.

### Deep dive
| Tool | Isolation | Memory | Best for |
|---|---|---|---|
| `cluster` | Separate processes | Not shared | Scaling an HTTP server across cores |
| `worker_threads` | Threads, own V8 isolate | Can share `SharedArrayBuffer` | CPU-bound JS (image resize, parsing, hashing) |
| `child_process` | Separate process | Not shared, uses IPC or pipes | Running other programs (ffmpeg, git, Python) |

`cluster` has a primary that forks workers. On Linux, the primary accepts connections and distributes them round-robin (default on most platforms except Windows). A worker crash does not kill the others.

`worker_threads` start faster and use less memory than processes, and can pass data by transfer (`ArrayBuffer`) or share it. But they do not make I/O faster, because I/O is already non-blocking.

```js
const { Worker, isMainThread, parentPort, workerData } =
  require('worker_threads');
if (isMainThread) {
  const w = new Worker(__filename, { workerData: 40 });
  w.on('message', (r) => console.log('fib', r));
} else {
  const fib = (n) => (n < 2 ? n : fib(n - 1) + fib(n - 2));
  parentPort.postMessage(fib(workerData));
}
```

### Scaling across cores and machines
Run one process per core, put a load balancer in front, and make the app stateless: sessions, rate-limit counters, caches and websocket rooms go to Redis or a database. Move slow work to queues (RabbitMQ, BullMQ). Autoscale on event loop lag or queue depth, not only CPU. Watch total DB connections: 20 pods with 10 connections each is 200, so use a pooler like PgBouncer. The database is usually the first bottleneck, not Node.

### Senior-level insight
- Creating a worker per request is expensive. Use a pool (for example `piscina`).
- In containers, many teams skip `cluster` and run one process per container, letting Kubernetes scale pods. It is simpler and gives better isolation.
- With `cluster`, in-memory state (sessions, caches, websocket rooms) is not shared. Use Redis.

### Follow-ups interviewers ask
- Do workers share memory? Only through `SharedArrayBuffer`.
- Why not use `cluster` in Kubernetes? Orchestrator already scales processes.
- How do you send big data to a worker without copying? Transfer an `ArrayBuffer`.

## How does the Node module system work? Explain CommonJS vs ESM, the require cache and resolution. {senior}

### Short answer
CommonJS uses `require` and `module.exports`, loads synchronously and caches the result. ES modules use `import`/`export`, are statically analysed, load asynchronously and export live bindings. Node picks the system by file extension (`.mjs`, `.cjs`) or the `type` field in `package.json`.

### Deep dive
**CJS**: `require('./a')` resolves the path, reads the file, wraps it in a function `(exports, require, module, __filename, __dirname)`, runs it and stores `module.exports` in `require.cache`. The second `require` of the same file returns the cached object, so a module runs once. Circular dependencies return a partially filled `exports`.

**ESM**: imports are parsed before running, so the graph is known ahead. Exports are live bindings, not copies. Top-level `await` works. No `__dirname`; use `import.meta.url`. File extensions are required in relative imports.

**Resolution** for a bare name like `lodash`: look in `node_modules` of the current folder, then each parent folder, up to the root. Then read the package's `exports` field (or `main`). `exports` can give different files for `import` and `require` (conditional exports) and blocks deep imports not listed.

```js
// ESM importing CJS works (default import)
import fs from 'node:fs';
// CJS requiring ESM needs dynamic import
const mod = await import('./esm-only.mjs');
```

### Senior-level insight
- Interop pain points: ESM can import CJS easily; CJS importing ESM needs `import()` (newer Node versions have added some support for `require` of ESM, so check your version).
- The require cache is why singletons "just work" in CJS, and why duplicate package versions in `node_modules` create two instances (a classic bug with `instanceof`).
- Use the `node:` prefix for built-ins to avoid name clashes.
- Dual packages (CJS + ESM) can load twice. Be careful with state.

### Follow-ups interviewers ask
- What is the module wrapper? The function that provides `require`, `module` and others.
- How do you clear the cache? `delete require.cache[path]`, mostly for tests or hot reload.
- What does `exports` in `package.json` do? Defines public entry points.

## How should you handle errors in Node, including EventEmitter errors? Explain operational vs programmer errors, uncaughtException and unhandledRejection. {senior}

### Short answer
Operational errors are expected runtime problems (network failure, bad input, timeout) and should be handled. Programmer errors are bugs (undefined is not a function) and should crash the process so it restarts in a clean state. Use `uncaughtException` and `unhandledRejection` only to log and exit, not to continue.

### Deep dive
**Operational errors**: database down, request timeout, invalid user input, file not found. You plan for them with retries, timeouts, fallbacks and clear responses.

**Programmer errors**: wrong argument types, null access, logic bugs. After one, the process state may be corrupt (half-updated objects, locks held). Safest action: log, finish what you can, exit, and let a supervisor (PM2, systemd, Kubernetes) restart it.

Mechanics:
- Sync code: `try/catch`.
- Promises/async: `await` inside `try/catch`, or `.catch`.
- Callbacks: error-first convention.
- Emitters: `'error'` listener.
- Since Node 15, an unhandled rejection throws by default, which triggers `uncaughtException`.

```js
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'unhandled rejection');
  throw reason; // fall through to uncaughtException
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'uncaught exception');
  shutdown(1); // flush logs, close server, exit
});
```

Use custom error classes with a `code`, `statusCode` and an `isOperational` flag, so the top-level handler can decide what to do.

### EventEmitter
Many core classes (streams, servers, sockets, `process`) extend `EventEmitter`. `emit` is synchronous, and emitting `'error'` with no listener throws. Listeners added per request and never removed leak memory; use `once`, `off` or `AbortSignal`. An async listener that rejects becomes an unhandled rejection.

### Senior-level insight
- Do not swallow errors with `process.on('uncaughtException', () => {})`. This keeps a broken process alive and hides bugs.
- Add a hard timeout in the shutdown path so a stuck connection cannot keep the process alive forever.
- Preserve the cause: `new Error('msg', { cause: err })`.
- An `async` function that is not awaited can fail silently or become an unhandled rejection. Lint for floating promises.

### Follow-ups interviewers ask
- Why crash instead of continue? State may be inconsistent.
- How do you avoid losing in-flight requests on crash? Graceful shutdown and retries by clients.
- What changed in Node 15? Unhandled rejections now throw.

## How do you shut down a Node service gracefully? {senior}

### Short answer
Listen for `SIGTERM` and `SIGINT`, stop accepting new connections, wait for in-flight requests and jobs to finish, close database and queue connections, then exit. Add a timeout as a safety net.

### Deep dive
In Kubernetes or Docker, a deploy sends `SIGTERM`, waits a grace period (often 30 s), then sends `SIGKILL`. You must finish in that time.

Steps:
1. On `SIGTERM`, mark the instance as not ready (readiness probe fails) so the load balancer stops sending traffic.
2. Call `server.close()`. It stops new connections and calls back when existing ones end. Idle keep-alive connections can hold it open, so use `server.closeIdleConnections()` (Node 18.2+) or `closeAllConnections()` after a delay.
3. Stop consumers (RabbitMQ `cancel`), finish the current message, ack it.
4. Close DB pool, Redis, flush logs and metrics.
5. `process.exit(0)`. If a timer expires first, `process.exit(1)`.

```js
let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('got', signal);
  setTimeout(() => process.exit(1), 25_000).unref();
  server.close(async () => {
    await db.end();
    await redis.quit();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
```

### Senior-level insight
- If you run `npm start` as PID 1 in Docker, signals may not reach Node. Use `node server.js` directly, or an init like `tini`.
- Some platforms need a short delay after readiness fails, because the load balancer takes a moment to stop routing.
- Make job handlers idempotent anyway, because `SIGKILL` can still happen.

### Follow-ups interviewers ask
- Why does `server.close` hang? Keep-alive connections still open.
- Which signals cannot be caught? `SIGKILL` and `SIGSTOP`.
- How does this relate to zero-downtime deploys? Readiness plus graceful drain.

## How do you find and fix a memory leak in a Node service? {senior}

### Short answer
Watch memory over time to confirm a leak (heap grows and does not drop after GC). Take heap snapshots at different times, compare them in Chrome DevTools, and find which objects grow and what retains them. Then fix the retaining reference.

### Deep dive
First confirm it. Track `process.memoryUsage()`: `heapUsed`, `rss`, `external`, `arrayBuffers`. A sawtooth pattern that returns to a baseline is normal GC. A rising floor is a leak. If only `rss` or `external` grows, suspect Buffers or native addons, not JS objects.

Taking snapshots:
- `node --inspect`, then Chrome DevTools Memory tab, take snapshot 1, run load, take snapshot 2, and use the "Comparison" view.
- Or `v8.writeHeapSnapshot()` in code, or `--heapsnapshot-signal=SIGUSR2`.
- Look at "Retainers" to see the path from a GC root to the leaked object.

Typical causes:
- Unbounded caches or maps (`Map` that never evicts)
- Event listeners added per request and never removed
- Closures holding big objects, timers never cleared
- Global arrays used for "logging" or "metrics"
- Promises that never settle, holding their context

```js
const cache = new Map();
app.get('/user/:id', async (req, res) => {
  // leak: grows forever
  cache.set(req.params.id, await loadUser(req.params.id));
  res.json(cache.get(req.params.id));
});
// fix: use an LRU with max size and TTL
```

### Senior-level insight
- Snapshots pause the process and double memory use, so do not take them on a hot production instance without care; take it from one instance removed from traffic.
- Set `--max-old-space-size` according to the container limit, otherwise you get an OOM kill rather than a clear V8 error.
- `WeakMap` and `WeakRef` help for caches keyed by objects, but they are not a replacement for bounded caches.
- Slow growth plus restarts can hide leaks. Alert on trends, not only on crashes.

### Follow-ups interviewers ask
- Heap grows vs RSS grows, what is the difference? JS objects vs total process memory including native.
- How do you avoid listener leaks? `once`, `off`, `AbortSignal`.
- How do you limit V8 heap? `--max-old-space-size`.

## How do you profile and speed up a slow Node service? {senior}

### Short answer
Measure first. Use `--cpu-prof` or `--prof` for CPU hotspots, Clinic.js (Doctor, Flame, Bubbleprof) for a guided view, and event loop delay metrics. Fix the biggest hotspot, then measure again.

### Deep dive
Tools:
- **`node --prof app.js`** writes a V8 tick log. Process it with `node --prof-process isolate-*.log` to see where time went.
- **`node --cpu-prof`** writes a `.cpuprofile` that you can open in Chrome DevTools.
- **Clinic Doctor** checks for CPU, I/O, memory and event loop issues and suggests which tool next. **Clinic Flame** draws flame graphs. **Clinic Bubbleprof** shows async flow delays.
- **autocannon** or **k6** to generate load.
- **`perf_hooks`** and `performance.mark/measure` for custom timings.

Process:
1. Reproduce with realistic load (autocannon with the right payloads).
2. Look at the symptom: high CPU (flame graph), high latency with low CPU (waiting on I/O, DB or pool), or loop delay.
3. Fix the hotspot: remove sync calls, cache, batch DB queries, reduce JSON size, avoid N+1.
4. Re-run and compare numbers.

```bash
npx autocannon -c 100 -d 20 http://localhost:3000/items
node --cpu-prof --cpu-prof-dir=./prof server.js
```

### Senior-level insight
- Most Node "performance problems" are really database or downstream problems. A flame graph that is mostly idle points there.
- Profile in production-like mode (`NODE_ENV=production`) because many libraries behave differently.
- Optimizations like micro-benchmarks rarely matter. Reduce work per request first: fewer queries, smaller payloads, caching, compression at the proxy.
- Watch for deopts: changing object shapes in hot paths can make V8 slower.

### Follow-ups interviewers ask
- High latency but low CPU, what do you check? DB, pool queue, downstream calls, DNS.
- What is a flame graph? Stack samples, width is time spent.
- How do you track regressions? Benchmarks in CI, p95 and p99 dashboards.

## What is AsyncLocalStorage and how would you use it for request context? {staff}

### Short answer
`AsyncLocalStorage` keeps data that follows an async flow, like thread-local storage for async code. You use it to carry a request ID, user or trace context through all awaited calls without passing it as an argument.

### Deep dive
In an HTTP server many requests interleave on one thread, so a plain global variable would mix them. `AsyncLocalStorage` (from `node:async_hooks`) tracks the async resource chain, so `als.getStore()` returns the store of the request that started the current chain, across `await`, timers and promises.

```js
const { AsyncLocalStorage } = require('node:async_hooks');
const als = new AsyncLocalStorage();

app.use((req, res, next) => {
  als.run({ requestId: crypto.randomUUID() }, next);
});

function log(msg) {
  const ctx = als.getStore();
  console.log(JSON.stringify({ msg, requestId: ctx?.requestId }));
}

app.get('/', async (req, res) => {
  await somethingAsync();
  log('done'); // still has the right requestId
  res.send('ok');
});
```

Uses: request IDs in logs, trace and span context (OpenTelemetry uses it), per-request DB transaction, tenant ID in multi-tenant apps, user identity for audit logs.

Cost: there is some overhead, which has improved in recent Node versions, but it is usually small compared with the benefit. Measure on hot paths.

### Senior-level insight
- Context can be lost with libraries that use their own queues or callbacks without async tracking, such as some connection pools or event emitters. Use `AsyncResource.bind` or `als.run` again at the boundary.
- Do not store large objects or mutable shared state. Keep it a small immutable context.
- It is implicit magic. Overusing it hides dependencies, so keep it for cross-cutting concerns like logging and tracing, and pass business data explicitly.

### Follow-ups interviewers ask
- How does it differ from a global variable? Scoped per async chain.
- Where does context get lost? Callback-based libraries and pools.
- How does tracing use it? Active span stored in the context.

## How do you do file and network I/O efficiently and safely in Node, and what are the key security basics for a Node app? {senior}

### Short answer
Use async APIs and streams for files and sockets, set timeouts, and reuse connections with keep-alive agents. For security: validate all input, keep dependencies patched, never trust user paths or regex input, set limits, and run with least privilege.

### Deep dive
**I/O**:
- Use `fs.promises` and streams. Avoid `*Sync` in servers (fine in start-up scripts).
- For outgoing HTTP, reuse connections with an `Agent` (`keepAlive: true`). Node 19+ enables keep-alive by default for the global agent.
- Always set timeouts (`AbortSignal.timeout(5000)` with `fetch`). Without a timeout, a hung dependency holds your connections and memory.
- Limit concurrency to downstream services (a pool or `p-limit`), or you will overload them.

**Security basics**:
- Validate and sanitize input with a schema (zod, Joi). Use parameterized queries to prevent SQL injection.
- Path traversal: resolve and check that the final path stays inside your base folder.
- Prototype pollution: do not merge untrusted objects into your own with naive deep merge.
- Command injection: use `execFile` with an argument array, never `exec` with user strings.
- ReDoS: avoid complex regex on user input and limit input length.
- Set body size limits, request timeouts and rate limits.
- Dependencies: `npm audit`, lockfile, pin versions, review install scripts.
- Secrets in environment or a secret manager, never in the repo. Do not log secrets.
- Run as non-root in containers, and use `helmet` for headers on web apps.

```js
const path = require('path');
function safeJoin(base, userPath) {
  const full = path.resolve(base, userPath);
  if (!full.startsWith(path.resolve(base) + path.sep)) {
    throw new Error('invalid path');
  }
  return full;
}
```

### Senior-level insight
- Supply chain risk is the biggest Node-specific threat. A single bad transitive package runs with your process permissions.
- Newer Node versions have an experimental permission model to restrict file and network access. Check your version before relying on it.
- Security is also operational: log auth failures, rotate secrets, and monitor.

### Follow-ups interviewers ask
- Why `execFile` over `exec`? No shell, so no injection through metacharacters.
- How do you prevent path traversal? Resolve and check the prefix.
- How do you manage dependency risk? Audit, lockfile, minimal deps, automated updates.

## How do you test a Node service properly? {senior}

### Short answer
Use a pyramid: many fast unit tests, fewer integration tests against a real database and queue (often in containers), and a few end-to-end tests. Use the built-in `node:test` runner or Vitest/Jest, mock only the edges, and test failure and shutdown paths too.

### Deep dive
Layers:
- **Unit**: pure functions and services with dependencies injected. Fast, no I/O.
- **Integration**: real Postgres or Redis through Testcontainers or docker compose, testing repositories, migrations, queue consumers and HTTP routes.
- **Contract**: check API shape against OpenAPI or consumer contracts (Pact).
- **E2E/smoke**: a few paths through a deployed environment.

Practical points:
- Node has a built-in runner: `node --test`, with `describe`, `it`, mocks and coverage.
- Make the app creatable without listening: export `createApp()` and let tests call it, so you can use `supertest` and avoid port clashes.
- Control time with fake timers, and randomness with seeds.
- Use a clean DB per test file (transaction rollback or schema per worker).
- Test async errors: a rejected promise must reach your error handler.

```js
const test = require('node:test');
const assert = require('node:assert');

test('retries on failure', async (t) => {
  const fn = t.mock.fn(async () => { throw new Error('x'); });
  await assert.rejects(() => withRetry(fn, 3));
  assert.strictEqual(fn.mock.callCount(), 3);
});
```

### Senior-level insight
- Over-mocking gives green tests with broken production. Prefer real dependencies for data access.
- Flaky tests usually come from shared state, real timers or unawaited promises. Fix them rather than adding retries.
- Test graceful shutdown and the unhandled rejection path; many teams never do, and these fail in production.
- Add a load test and event loop delay check for critical endpoints.

### Follow-ups interviewers ask
- How do you test without opening a port? Export the app and use supertest.
- Unit vs integration for a repository? Integration with a real database.
- How do you test time-based code? Fake timers.
