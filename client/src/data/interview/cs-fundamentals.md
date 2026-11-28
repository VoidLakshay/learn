---
id: cs-fundamentals
title: OS, Networks & Git
group: CS Fundamentals
icon: 🖥️
summary: Processes, threads, memory, synchronization, deadlocks, I/O models, TCP/HTTP/TLS/DNS, load balancers, real-time transports, and Git internals and workflows.
---

## What is the difference between a process, a thread and a coroutine? {mid}

### Short answer
A process is an isolated program with its own address space. A thread is a unit of execution inside a process and shares its memory with other threads. A coroutine is a function that can pause and resume, and it is scheduled by the program or runtime, not by the OS kernel.

### Deep dive
**Process**: the kernel gives it its own virtual address space, file descriptor table and page tables. Creating one is costly (`fork`/`exec`), but a crash in one process does not corrupt another.

**Thread**: has its own stack (often 1-8 MB reserved, committed lazily) and registers, but shares heap, globals and open files. The kernel schedules it. Sharing memory is fast but you need locks, and one bad thread can crash the whole process.

**Coroutine / green thread**: the runtime keeps a small state object (often a few KB or less) and switches between tasks in user space. No kernel call is needed to switch. Examples: Go goroutines (multiplexed on OS threads by the Go scheduler), Rust `async` tasks, Python `asyncio`, JS `async/await` on one event loop.

```go
// 100k goroutines is fine; 100k OS threads is usually not
var wg sync.WaitGroup
for i := 0; i < 100000; i++ {
    wg.Add(1)
    go func() { defer wg.Done(); time.Sleep(time.Second) }()
}
wg.Wait()
```

Choose processes for isolation and security (Chrome tabs, Node `cluster`). Choose threads for CPU-bound parallel work with shared data. Choose coroutines for many concurrent I/O-bound tasks.

### Senior-level insight
- Cooperative coroutines (JS, Python asyncio) cannot be pre-empted: one CPU-heavy loop blocks every other task. Go pre-empts goroutines since 1.14.
- Node is single-threaded for JS but uses a libuv thread pool (default 4) for fs, DNS lookup and crypto. Use `worker_threads` for CPU work.
- Threads have a cost beyond memory: kernel scheduling, cache pollution, and lock contention. More threads than cores does not mean more speed.

### Follow-ups interviewers ask
- What does a context switch cost? See the context switching question.
- How do two processes talk to each other? See the IPC question.
- How does an event loop handle many connections with one thread? See the I/O models question.

## What happens during a context switch, and how does the OS decide which task runs next? {mid}

### Short answer
A context switch saves the CPU state of the running task (registers, program counter, stack pointer) and loads the state of another. The scheduler decides who runs next using a policy that balances fairness, latency and throughput.

### Deep dive
Steps: a timer interrupt or a blocking call enters the kernel, the kernel saves registers into the task's control block (PCB or `task_struct`), picks the next runnable task, loads its registers, and returns to user mode. Switching between processes also changes the page table (CR3 on x86), which can flush the TLB and hurt cache hits. Thread switches inside one process skip that part, so they are cheaper. Typical direct cost is a few microseconds, but the indirect cost (cold CPU caches, cold TLB) is often larger.

**Scheduling algorithms**:
- **FCFS**: simple, but a long job blocks short ones (convoy effect).
- **Shortest job first**: optimal average wait, but needs to know run time and can starve long jobs.
- **Round robin**: each task gets a time slice (a few ms). Fair, good for interactive work. Too small a slice wastes time on switches.
- **Priority**: urgent tasks first; use *aging* to prevent starvation.
- **Multilevel feedback queue**: tasks that use their whole slice (CPU-bound) move down, tasks that block often (I/O-bound) stay high.

Linux uses CFS (Completely Fair Scheduler), which tracks virtual runtime per task in a red-black tree and always runs the task with the least runtime. Newer kernels use EEVDF, but the idea of fair share stays the same.

### Senior-level insight
- Real-time tasks use `SCHED_FIFO`/`SCHED_RR`; normal tasks use `nice` values.
- In containers, CPU limits (cgroups quota) can throttle a process even when the machine is idle. This causes latency spikes that look like random slowness.
- A very high context switch rate (check `vmstat` `cs` column or `pidstat -w`) means too many threads or too much lock contention.
- User-space switching (goroutines, async) is cheaper because there is no kernel entry and no page table change.

### Follow-ups interviewers ask
- Why are coroutines cheaper than threads? See the process/thread/coroutine question.
- What is priority inversion? Low-priority task holds a lock needed by a high-priority one; fix with priority inheritance.
- What is the TLB and why does it matter? See the virtual memory question.

## How does virtual memory work, and what is the difference between the stack and the heap? {senior}

### Short answer
Each process sees its own continuous virtual address space. The OS and the MMU map virtual pages (usually 4 KB) to physical frames using page tables, and load pages from disk only when needed. The stack holds function call frames and is managed automatically; the heap holds dynamically allocated data with a lifetime you or a garbage collector control.

### Deep dive
**Translation**: a virtual address is split into a page number and an offset. The MMU looks up the page in a multi-level page table. Recent translations are cached in the **TLB**. If the page is not mapped to RAM, the CPU raises a **page fault**.

**Page fault types**:
- **Minor**: page is in RAM but not yet mapped (first touch of allocated memory, shared library page). Cheap.
- **Major**: page must be read from disk (swap or memory-mapped file). Costs milliseconds.
- **Invalid**: access to unmapped memory gives `SIGSEGV`.

This enables lazy allocation (`malloc` of 1 GB does not use 1 GB until touched), `mmap` of files, copy-on-write after `fork`, and process isolation. When RAM is full the kernel evicts pages (LRU-like), and if it cannot, **thrashing** happens: constant swapping. The OOM killer is the last resort on Linux.

**Stack vs heap**:
- Stack: LIFO, fixed size per thread (often 8 MB on Linux main thread), very fast (move a pointer), data dies when the function returns. Deep recursion causes stack overflow.
- Heap: large and flexible, allocated by `malloc`/`new`/GC, slower, can fragment, and needs freeing or garbage collection.

Escape analysis in Go and the borrow checker in Rust decide what can stay on the stack. In JS, objects live on the V8 heap; only small values and call frames are on the stack.

### Senior-level insight
- RSS vs virtual size: a process can show huge virtual memory with small real usage. Look at RSS and page fault counters.
- Memory leaks in GC languages are usually reachable objects you forgot (caches, listeners), not lost pointers.
- Huge pages reduce TLB misses for databases (but PostgreSQL and Redis docs have specific advice about them, so check before enabling).

### Follow-ups interviewers ask
- What is copy-on-write and where is it used? `fork` and Redis snapshots (RDB) rely on it.
- Why does Redis RDB save sometimes double memory? Heavy writes during copy-on-write copy many pages.
- What causes `JavaScript heap out of memory` in Node? V8 old-space limit, adjustable with `--max-old-space-size`.

## How do mutexes, semaphores and atomics differ, and how do you avoid race conditions? {senior}

### Short answer
A race condition happens when the result depends on the timing of threads that touch shared data. A mutex lets one thread at a time into a critical section, a semaphore allows up to N, and an atomic operation does a single read-modify-write step that cannot be interrupted.

### Deep dive
Classic bug: `counter++` is three steps (read, add, write). Two threads can both read 5 and both write 6, so one update is lost.

```go
var mu sync.Mutex
var n int64
// Option 1: mutex
mu.Lock(); n++; mu.Unlock()
// Option 2: atomic, no lock needed for a single counter
atomic.AddInt64(&n, 1)
```

**Mutex**: ownership matters. The thread that locked it must unlock it. Good for protecting multi-step invariants (move money between two accounts).

**Semaphore**: a counter. `acquire` decrements and blocks at 0; `release` increments. Use it to limit concurrency, for example "at most 10 DB connections" or a worker limit. A binary semaphore looks like a mutex but has no owner.

**Atomics**: use CPU instructions like compare-and-swap (CAS). Fast and lock-free for one variable, but you cannot protect a multi-variable invariant with them easily. Memory ordering also matters: atomics add the right barriers so other cores see the write.

**Other tools**: read-write locks (many readers, one writer), condition variables (wait for a state change), channels (Go: share memory by communicating), immutability, and thread confinement.

Even single-threaded Node has races: two async requests can both read a value, `await` something, then write back. This is a check-then-act race across `await`. In databases the fix is a transaction with `SELECT ... FOR UPDATE`, an atomic `UPDATE x = x + 1`, or optimistic locking with a version column.

### Senior-level insight
- Keep critical sections small and never call unknown code or do I/O while holding a lock.
- Tools: Go `-race`, ThreadSanitizer, Rust's `Send`/`Sync` rules that prevent data races at compile time.
- Lock-free code is hard: the ABA problem and memory ordering bugs. Use well-tested libraries.
- Distributed races need distributed answers: DB constraints, idempotency keys, Redis locks with care.

### Follow-ups interviewers ask
- What is a deadlock? See the next question.
- Mutex vs spinlock? Spinlocks busy-wait; only good for very short waits on multi-core.
- How do you prevent double-processing a RabbitMQ message? Idempotent consumers plus unique keys.

## What is a deadlock, what conditions cause it, and how do you prevent it? {senior}

### Short answer
A deadlock is when two or more tasks wait for each other forever, each holding a resource the other needs. It needs four conditions at once (Coffman conditions), and you prevent it by breaking at least one of them, most commonly with a global lock order.

### Deep dive
**The four conditions**:
1. **Mutual exclusion**: a resource can be held by only one task.
2. **Hold and wait**: a task holds one resource while waiting for another.
3. **No preemption**: resources cannot be taken away by force.
4. **Circular wait**: a cycle of tasks, each waiting for the next.

```js
// Classic DB deadlock (PostgreSQL)
// Tx A: UPDATE accounts SET ... WHERE id = 1;  then id = 2
// Tx B: UPDATE accounts SET ... WHERE id = 2;  then id = 1
// Each waits for the row the other holds.
```

**Prevention and handling**:
- **Lock ordering** (break circular wait): always lock the lower id first. This is the most practical fix.
- **Acquire all at once** or use `tryLock` with back-off (break hold and wait).
- **Timeouts**: give up and retry.
- **Detection and recovery**: PostgreSQL detects cycles after `deadlock_timeout` (1s default) and aborts one transaction with error `40P01`. Your code must retry.
- **Avoid shared locks**: use message passing, single-writer design, or immutable data.

Related problems: **livelock** (tasks keep reacting to each other and make no progress), **starvation** (a task never gets the resource), and **priority inversion**.

### Senior-level insight
- Most production deadlocks are in the database or across services, not in in-process mutexes. Keep transactions short, touch rows in a consistent order, and handle `40P01` with a retry.
- Async code can deadlock too, for example a bounded worker pool where each task waits for another task that needs a free worker.
- Debug by dumping thread stacks (`jstack`, Go's `SIGQUIT` dump, `pg_locks` joined with `pg_stat_activity`).

### Follow-ups interviewers ask
- How does a database find deadlocks? Wait-for graph cycle detection.
- Deadlock vs livelock? Blocked and idle vs active but no progress.
- How would you prevent it across two microservices? Avoid cross-service locks; use sagas and timeouts.

## How do processes communicate with each other, and what are file descriptors? {senior}

### Short answer
A file descriptor (FD) is a small integer that a process uses to refer to an open file, pipe or socket. Processes talk through IPC mechanisms: pipes, Unix domain sockets, TCP sockets, shared memory, signals and message queues.

### Deep dive
On Unix "everything is a file". `open`, `socket` and `pipe` return an FD, and you use `read`, `write` and `close` on it. FDs 0, 1, 2 are stdin, stdout, stderr. Each process has an FD table that points to kernel objects, and the limit is per process (`ulimit -n`, often 1024 by default, so a busy server needs it raised). Running out gives `EMFILE` ("too many open files"), which is a common production bug caused by leaked sockets or files.

**IPC options**:
- **Pipe**: one-way byte stream, parent to child (`ls | grep`). Named pipes (FIFO) work between unrelated processes.
- **Unix domain socket**: two-way, local only, faster than TCP loopback, supports passing FDs. Used by Docker, PostgreSQL local connections, nginx to PHP-FPM.
- **TCP/HTTP/gRPC**: works across machines; the default for services.
- **Shared memory**: fastest (no copying), but you must synchronize yourself. Used in databases and `SharedArrayBuffer`.
- **Message queues**: RabbitMQ is network-level IPC with durability and routing.
- **Signals**: tiny async notifications (`SIGTERM` for graceful shutdown, `SIGKILL` cannot be caught).

```js
// Node: parent and child talk through a pipe-like IPC channel
const { fork } = require('child_process');
const child = fork('./worker.js');
child.on('message', (m) => console.log('result', m));
child.send({ job: 42 });
```

### Senior-level insight
- Handle `SIGTERM` in containers: stop accepting requests, drain, close FDs, then exit. Kubernetes sends `SIGTERM` then `SIGKILL` after the grace period.
- Pipes have a limited buffer (64 KB on Linux); a slow reader blocks the writer, which is natural backpressure.
- Child processes inherit FDs unless marked close-on-exec, which is a classic leak and security bug.

### Follow-ups interviewers ask
- Why use a Unix socket instead of TCP on the same host? Less overhead and file-permission-based access control.
- How do you find which process leaks FDs? `lsof -p <pid>` or `ls /proc/<pid>/fd`.
- How does Node's `cluster` share a port? The primary process accepts and passes handles, or workers share the listening socket.

## Explain blocking, non-blocking and async I/O, and how epoll lets one thread serve thousands of connections. {senior}

### Short answer
Blocking I/O parks the thread until data is ready. Non-blocking I/O returns immediately with "not ready" and you check later. `epoll` (Linux) lets one thread watch thousands of FDs and wake only when some are ready, which is how Node, nginx and Redis handle many connections.

### Deep dive
**Models**:
1. **Blocking**: `read()` sleeps. Simple, but one thread per connection does not scale (memory, context switches).
2. **Non-blocking + polling**: `read()` returns `EAGAIN`. Busy-looping wastes CPU.
3. **I/O multiplexing** (`select`, `poll`, `epoll`, `kqueue`, IOCP on Windows): ask the kernel "tell me which of these FDs are ready". `select`/`poll` scan all FDs each call, which is O(n). `epoll` keeps an interest list in the kernel and returns only ready FDs, so cost scales with active connections.
4. **True async** (`io_uring`, Windows IOCP): you submit the operation and the kernel completes it, then notifies you. This also works for disk files.

**Event loop pattern**: register sockets with `epoll`, call `epoll_wait`, handle each ready FD without blocking, repeat. libuv (Node) wraps this. Disk file I/O is often not epoll-friendly, so libuv pushes it to its thread pool.

```js
// Node: one thread, many connections
require('net').createServer((sock) => {
  sock.on('data', (buf) => sock.write(buf)); // runs only when data is ready
}).listen(3000);
```

**Edge vs level triggered**: level-triggered `epoll` reports while data remains; edge-triggered only reports on change, so you must read until `EAGAIN`.

### Senior-level insight
- The C10K problem (10,000 connections) led to this design. Today the limit is memory per connection, FDs and CPU for TLS, not the thread count.
- One blocking call in the event loop (sync `fs`, heavy `JSON.parse`, regex backtracking) stalls every connection. Watch event loop lag.
- Go hides this: goroutines look blocking but the runtime uses `epoll` underneath (the netpoller).

### Follow-ups interviewers ask
- Why is disk I/O different from network I/O in libuv? See the thread pool point above.
- What is backpressure? Slow consumer signals producer to stop; streams do this with `drain`.
- When would you still use thread-per-request? Blocking libraries, simple low-traffic services.

## How do TCP and UDP differ, and how do the TCP handshake, flow control and congestion control work? {senior}

### Short answer
TCP is connection-oriented, reliable and ordered, so it retransmits lost data and slows down when the network is congested. UDP just sends datagrams with no guarantee of delivery or order, so it has lower latency and overhead. TCP uses a 3-way handshake to open, a receive window for flow control, and a congestion window for congestion control.

### Deep dive
**Choose**: TCP for HTTP, databases, SSH, anything that needs correctness. UDP for DNS, video/voice, games, and QUIC (which rebuilds reliability on top of UDP).

**Handshake**: client sends `SYN` (with initial sequence number), server replies `SYN-ACK`, client sends `ACK`. One round trip before data (the client can send data with the final ACK). Closing uses `FIN`/`ACK` in each direction, and the side that closes first sits in `TIME_WAIT` (about 60s) so old packets die out. Many `TIME_WAIT` sockets on a busy client mean port exhaustion; use connection pooling and keep-alive.

**Reliability**: sequence numbers, ACKs, retransmission on timeout or after 3 duplicate ACKs (fast retransmit).

**Flow control**: the receiver advertises a **window** (free buffer space). The sender never has more unacknowledged bytes than that. This protects the receiver.

**Congestion control**: the sender keeps a **congestion window (cwnd)** to protect the network.
- **Slow start**: cwnd starts small (about 10 segments) and doubles each RTT.
- **Congestion avoidance**: after a threshold, grow by about one segment per RTT.
- On loss: cut cwnd (halve it in classic Reno/CUBIC) and recover.
- Modern variants: CUBIC (Linux default), BBR (model-based, uses bandwidth and RTT estimates instead of loss).

Sending rate is roughly min(receive window, cwnd) per RTT, so high-latency links are slow to ramp up.

### Senior-level insight
- Head-of-line blocking: one lost packet stalls every byte behind it. This motivated HTTP/3 over QUIC.
- Nagle's algorithm plus delayed ACKs can add ~40ms latency for small writes; set `TCP_NODELAY` (Node sockets do by default now in many cases, but check your client).
- `SYN` floods are handled with SYN cookies. Load balancers and `somaxconn` backlog settings matter under load.

### Follow-ups interviewers ask
- Why does a new HTTPS connection feel slow? Handshake RTTs plus slow start; see TLS and HTTP questions.
- What is `TIME_WAIT` trouble in practice? Port exhaustion from short connections.
- Can UDP be reliable? Yes, if the app adds it (QUIC, game protocols).

## What are the differences between HTTP/1.1, HTTP/2 and HTTP/3? {senior}

### Short answer
HTTP/1.1 is text-based and handles one request at a time per connection, so browsers open several connections. HTTP/2 is binary and multiplexes many streams on one TCP connection with header compression. HTTP/3 does the same over QUIC (UDP), which removes TCP head-of-line blocking and speeds up connection setup.

### Deep dive
**HTTP/1.1**: persistent connections (keep-alive), but requests on a connection go in order. A slow response blocks later ones (application-level head-of-line blocking). Pipelining existed but was broken in practice. Workarounds: 6 connections per host, domain sharding, sprite sheets, bundling.

**HTTP/2**: binary frames, many **streams** on one connection, **HPACK** header compression, stream priorities, and server push (now mostly removed from browsers). Bundling and sharding become less useful. But it runs on TCP: one lost packet blocks all streams (transport-level head-of-line blocking), which hurts on lossy mobile networks.

**HTTP/3**: runs on **QUIC**, built on UDP, with TLS 1.3 built in. Streams are independent, so loss only blocks the stream it hit. Faster handshake (1 RTT, or 0-RTT on resume), and **connection migration** (a connection ID survives a Wi-Fi to mobile switch). Header compression is **QPACK**.

| | 1.1 | 2 | 3 |
|---|---|---|---|
| Transport | TCP | TCP | QUIC/UDP |
| Multiplexing | No | Yes | Yes, no TCP HOL |
| Headers | text | HPACK | QPACK |

Servers advertise HTTP/3 with the `Alt-Svc` header, and the browser upgrades on later requests.

### Senior-level insight
- Do not mix up "HTTP/2 is faster" with "always": for one big download or on a lossy network, gains are small.
- Many APIs are fine on HTTP/1.1 with keep-alive. Node's `http2` module and gRPC need HTTP/2.
- QUIC may be blocked by some firewalls (UDP 443), so clients must fall back to HTTP/2.
- 0-RTT data can be replayed, so only use it for idempotent requests.

### Follow-ups interviewers ask
- Why does gRPC need HTTP/2? Streams, trailers and multiplexing.
- Is bundling still useful with HTTP/2? Less, but fewer requests still help compression and caching decisions.
- What is HOL blocking? One slow or lost item stalls those queued behind it.

## How does the TLS handshake work, and what does it protect? {senior}

### Short answer
TLS gives encryption, integrity and server authentication. In the handshake the client and server agree on a cipher, the server proves its identity with a certificate, and both derive a shared session key using ephemeral key exchange. After that all data is encrypted with fast symmetric crypto.

### Deep dive
**TLS 1.3 flow (1 RTT)**:
1. **ClientHello**: supported ciphers, a random value, and the client's key share (ECDHE public value), plus SNI (server name).
2. **ServerHello**: chosen cipher and the server's key share. Both sides now compute the same shared secret. The rest of the handshake is already encrypted.
3. Server sends its **certificate** and a signature over the handshake (proof it holds the private key), then **Finished**.
4. Client checks the certificate and sends **Finished**. Application data starts.

**Certificate validation**: the client checks the chain up to a trusted root CA, the hostname matches (SAN field), the dates are valid, and revocation (OCSP stapling or CRLs). That prevents man-in-the-middle attacks.

**Forward secrecy**: because keys are ephemeral (ECDHE), stealing the server's long-term private key later does not decrypt recorded traffic.

TLS 1.2 needed 2 RTT and allowed weaker options. **Session resumption** (tickets, PSK) skips the full handshake; 0-RTT resumption is faster but replayable.

**mTLS**: the server also verifies a client certificate. Common between internal services and in service meshes.

### Senior-level insight
- Asymmetric crypto is used only to set up keys; bulk data uses AES-GCM or ChaCha20-Poly1305.
- Common outages: expired certificates (automate renewal, monitor expiry), a missing intermediate certificate, and SNI problems behind proxies.
- Where to terminate TLS: at the load balancer (simple, offloads CPU, but traffic inside is plain unless you re-encrypt) or end-to-end (safer, more work).
- HSTS tells browsers to always use HTTPS.

### Follow-ups interviewers ask
- Why not use asymmetric encryption for everything? Too slow.
- What does SNI do? Lets one IP host many certificates.
- How does a certificate chain build trust? Each cert is signed by the next up to a root in the trust store.

## How do load balancers, reverse proxies and CDNs work, and where does each fit? {senior}

### Short answer
A reverse proxy sits in front of servers and forwards client requests to them. A load balancer is a reverse proxy focused on spreading traffic across many healthy instances. A CDN is a geographically distributed cache and proxy that serves content from an edge near the user.

### Deep dive
**Forward vs reverse proxy**: a forward proxy acts for clients (corporate proxy, VPN); a reverse proxy acts for servers (nginx, HAProxy, Envoy). A reverse proxy can do TLS termination, compression, caching, rate limiting, auth, and routing by path or host.

**L4 vs L7 load balancing**:
- **L4** (TCP/UDP): routes by IP and port; very fast; does not see HTTP. Example: AWS NLB.
- **L7** (HTTP): reads headers and paths; can route `/api` and `/static` differently, do sticky sessions, retries. Example: nginx, ALB, Envoy.

**Algorithms**: round robin, least connections, weighted, IP hash, and consistent hashing (good for caches, since adding a node moves few keys). Use **health checks** and remove bad nodes automatically. The balancer itself must not be a single point of failure (active-passive pair, anycast, or a cloud-managed one).

**Sticky sessions** pin a user to a server; better to keep servers stateless and put session data in Redis.

**CDN**: DNS or anycast sends the user to the nearest edge. On a cache hit the edge answers; on a miss it fetches from the **origin**, then caches by `Cache-Control`, `s-maxage` and `Vary`. Good for static assets, images and cacheable API responses. Invalidate with versioned filenames (`app.3f2a.js`) or purge APIs. It also absorbs DDoS traffic and shortens TLS round trips.

### Senior-level insight
- Behind a proxy the real client IP is in `X-Forwarded-For`; only trust it from known proxies (in Express set `trust proxy` correctly).
- Retry only idempotent requests, or you may duplicate side effects.
- Check idle timeout alignment: if the LB idle timeout is shorter than the app keep-alive, you get random 502s.
- Caching private data at the edge by mistake (missing `Cache-Control: private`) is a real data leak.

### Follow-ups interviewers ask
- How does consistent hashing work? Keys and nodes on a ring; a key goes to the next node clockwise.
- How do you do zero-downtime deploys behind an LB? Drain connections, health checks, rolling or blue-green.
- How is a CDN purge different from TTL expiry? Purge forces early removal.

## When would you use WebSockets, Server-Sent Events or long polling? {senior}

### Short answer
Use WebSockets for two-way, low-latency messaging like chat or multiplayer. Use SSE for one-way server-to-client streams like notifications, live feeds or LLM token streaming. Use long polling only as a fallback when the others are blocked.

### Deep dive
**Long polling**: client sends a request, the server holds it open until there is data or a timeout, then the client immediately asks again. Works everywhere over plain HTTP, but has overhead from repeated requests and headers, and can add latency.

**SSE** (`EventSource`): one long-lived HTTP response with `Content-Type: text/event-stream`. One direction only (server to client), text only, auto-reconnect with `Last-Event-ID`, works with normal HTTP infrastructure and HTTP/2 multiplexing. Browsers cap about 6 connections per host on HTTP/1.1.

**WebSocket**: starts as an HTTP request with `Upgrade: websocket`, then switches to a full-duplex framed protocol over the same TCP connection. Supports text and binary and low overhead per message. But there is no built-in reconnect, auth is awkward (no custom headers from the browser API), and proxies/load balancers must support it.

```js
// Express SSE endpoint
app.get('/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  const t = setInterval(() => res.write(`data: ${Date.now()}\n\n`), 1000);
  req.on('close', () => clearInterval(t));
});
```

### Senior-level insight
- Many "real-time" needs are really one-way, so SSE is simpler and cheaper to run than WebSockets.
- WebSockets are stateful: a connection is tied to one server. To broadcast to users across many instances you need a pub/sub backplane (Redis pub/sub, or RabbitMQ) and sticky routing or a gateway.
- Plan for scale: each connection costs memory and an FD; add heartbeats (ping/pong) to detect dead peers, and backoff with jitter on reconnect to avoid reconnect storms after a deploy.
- Authenticate on connect (short-lived token) and re-check permissions on messages.

### Follow-ups interviewers ask
- How do you scale WebSockets to many servers? Pub/sub backplane plus connection registry.
- Why can SSE break behind some proxies? Response buffering; disable it for that route.
- How does the WebSocket handshake work? HTTP 101 Switching Protocols with `Sec-WebSocket-Accept`.

## What happens, from a network point of view, when you type a URL into the browser and press Enter? {senior}

### Short answer
The browser resolves the domain to an IP with DNS, opens a TCP connection (or QUIC), does a TLS handshake, sends an HTTP request, possibly through a CDN or load balancer, and then receives and renders the response. Caches at each layer can skip steps.

### Deep dive
1. **Parse URL**: scheme, host, port, path. Check HSTS list and HTTP cache first.
2. **DNS resolution**: browser cache, then OS cache and `hosts` file, then the configured recursive resolver (ISP or 8.8.8.8). If not cached, the resolver walks the tree: ask a **root server** (gets the `.com` TLD servers), ask the **TLD server** (gets the domain's authoritative name servers), ask the **authoritative server** (gets the `A`/`AAAA` record). Results are cached for the record's **TTL**. CDNs often answer with an IP near the user.
3. **TCP handshake** with that IP on port 443 (1 RTT), or QUIC if HTTP/3 is known.
4. **TLS handshake** (1 RTT on TLS 1.3), with SNI and certificate check.
5. **HTTP request**: `GET /path`, headers, cookies. It may hit a CDN edge (cache hit ends here), then a load balancer, a reverse proxy, then your Node/Express app, which may query PostgreSQL or Redis.
6. **Response**: status, headers, body (compressed with gzip or brotli). Redirects (301/302) repeat steps.
7. **Render**: parse HTML, fetch CSS, JS, images (more requests, often multiplexed on the same HTTP/2 connection), build DOM and CSSOM, run JS, paint.

Latency add-up for a cold HTTPS page on HTTP/1.1 or 2: DNS (0-1+ RTT) + TCP (1) + TLS (1) + request (1) = about 3-4 RTTs before the first byte arrives.

### Senior-level insight
- Optimise by reducing RTTs: keep-alive, HTTP/3, `preconnect` and `dns-prefetch` hints, CDN, TLS session resumption.
- DNS is a frequent hidden cause of slow or failed requests; TTLs also control how fast a failover takes effect.
- Know how to measure: browser DevTools Network timing (DNS, connect, SSL, TTFB, download), `dig`, `curl -w`, `traceroute`.

### Follow-ups interviewers ask
- Why is the first request slow and later ones fast? Cold DNS, TCP, TLS, and slow start.
- How does DNS failover work? Low TTL plus health-checked records; clients may still cache longer.
- Where could this process fail? Each step: DNS failure, refused connection, cert error, 5xx.

## How does Git store data internally, and what are objects and refs? {senior}

### Short answer
Git is a content-addressed database. It stores four object types (blob, tree, commit, tag), each named by the hash of its content. Branches and tags are just small files called refs that point to a commit hash.

### Deep dive
**Objects** (in `.git/objects`, compressed, named by SHA-1 or SHA-256):
- **blob**: file contents only (no name).
- **tree**: a directory listing: names, modes and hashes of blobs and subtrees.
- **commit**: points to one tree (the snapshot), parent commit(s), author, message.
- **annotated tag**: points to an object with a name and message.

Same content gives the same hash, so identical files are stored once, and any change to history changes every later hash (this is why history rewrite makes new commits). Git stores snapshots, not diffs; for space, `git gc` packs objects into **packfiles** with delta compression.

**Refs**: `.git/refs/heads/main` is a text file holding a commit hash. `HEAD` usually contains `ref: refs/heads/main`. When you commit, Git creates the objects and moves the current branch ref forward. A **detached HEAD** means HEAD points directly to a commit. **Remote-tracking refs** (`origin/main`) record where the remote was at last fetch. The **reflog** records where refs used to point, so you can recover "lost" commits.

```bash
git cat-file -p HEAD          # show the commit object
git cat-file -p HEAD^{tree}   # show its tree
git rev-parse main            # branch -> hash
git reflog                    # recover after a bad reset
```

The **index** (staging area) is a file that holds the next tree to be committed.

### Senior-level insight
- Understanding that a branch is a movable pointer explains why branching is cheap and why `reset`, `rebase` and `cherry-pick` are safe to reason about.
- Committed data is rarely truly lost: use `git reflog` before panicking. Unreachable objects are removed only after gc expiry.
- Secrets once committed stay in history; rotate the secret, then rewrite history if needed.
- Large binaries bloat the repo forever; use Git LFS.

### Follow-ups interviewers ask
- What does `git reset --hard` do to refs and the working tree? Moves the branch ref and overwrites index and files.
- How does `git fetch` differ from `pull`? Fetch updates remote refs only; pull is fetch plus merge or rebase.
- How do you recover a deleted branch? Find the hash in reflog and create a branch there.

## What is the difference between merge and rebase, how do you resolve conflicts, and how do you use git bisect? {senior}

### Short answer
Merge joins two histories with a merge commit and keeps the true history. Rebase replays your commits on top of another branch to make a straight line, creating new commits. Conflicts are resolved by editing the marked files and continuing; `git bisect` does a binary search through commits to find which one introduced a bug.

### Deep dive
**Merge**: `git merge main` creates a commit with two parents. Safe, non-destructive, but history can get noisy. A fast-forward merge just moves the pointer when there is no divergence.

**Rebase**: `git rebase main` finds the common ancestor, takes your commits, and re-applies them after the tip of `main`. They get new hashes. History is linear and easier to read. `git rebase -i` lets you squash, reorder, reword and drop commits before a PR.

**Golden rule**: never rebase commits others already pulled (shared branches). If you must update your own pushed branch, use `git push --force-with-lease`, which fails if someone else pushed in the meantime.

**Squash merge** gives one clean commit per PR; rebase-merge keeps each commit but linear.

**Conflicts**: happen when both sides changed the same lines. Git writes markers:
```text
<<<<<<< HEAD
your change
=======
their change
>>>>>>> feature
```
Edit to the right result (not just pick a side; understand both intents), remove markers, `git add`, then `git merge --continue` or `git rebase --continue`. `--abort` returns to the start. Enable `git rerere` to remember resolutions. Prevent conflicts with small, short-lived branches and frequent syncing.

**Bisect**:
```bash
git bisect start
git bisect bad            # current commit is broken
git bisect good v1.4.0    # last known good
# Git checks out a middle commit; test it, then mark good/bad
git bisect run npm test   # or automate it
git bisect reset
```
It finds the culprit in about log2(n) steps: 1000 commits need about 10 tests.

### Senior-level insight
- Merge for shared long-lived branches, rebase for cleaning up your own local work. Pick one team convention and enforce it.
- Bisect works best with small atomic commits and a fast reproducible test.
- Use `git revert` (new commit that undoes) for shared history, and `reset` only for local.

### Follow-ups interviewers ask
- What is the difference between `reset`, `revert` and `restore`? Move branch, undo by new commit, restore files.
- What does `cherry-pick` do? Copies a commit onto another branch as a new commit.
- How do you undo a bad merge already pushed? `git revert -m 1 <merge>`.

## Which Git branching strategy would you choose for a team, and why? {staff}

### Short answer
For most web teams with CI and frequent deploys, trunk-based development with short-lived branches and feature flags works best. GitFlow fits scheduled, versioned releases that need long-lived support branches. The right choice depends on release cadence, test automation and how many versions you must maintain.

### Deep dive
**Trunk-based development**: everyone merges small changes to `main` at least daily, via short branches (hours to 2 days) and PRs. Unfinished work is hidden behind **feature flags**. Releases are cut from `main` (tags or release branches only when needed). Needs strong CI, fast tests and good review habits. Benefits: fewer merge conflicts, quick feedback, and deploys on demand. This is what DORA research links to high delivery performance.

**GitHub Flow**: `main` is always deployable; branch, PR, review, merge, deploy. Simple and close to trunk-based.

**GitFlow**: `main`, `develop`, `feature/*`, `release/*`, `hotfix/*`. Gives structure for products with versioned releases (mobile apps, on-premise software, libraries supporting several major versions). Costs: long-lived branches, big painful merges, delayed integration.

**Environment branches** (`dev`, `staging`, `prod` branches): usually a smell, because the same code gets promoted by different commits. Prefer building one artifact and promoting it through environments.

**Practical rules**:
- Protect `main`: required reviews and passing CI.
- Keep PRs small (a few hundred lines).
- Use semantic versioning and tags for releases; backport fixes with cherry-pick.
- Hotfix: branch from the released tag, fix, merge back to `main`.

### Senior-level insight
- Strategy is mostly about **integration frequency**. The longer a branch lives, the more merge risk and the less real feedback.
- Feature flags need hygiene: remove old flags, or you get a hidden combinatorial test matrix.
- Monorepo or many repos changes the picture: monorepos need path-based CI and code owners.
- Do not choose by fashion; ask what hurts today (conflicts, slow releases, broken main) and pick the lightest process that fixes it.

### Follow-ups interviewers ask
- How do feature flags help with rollback? Turn off the flag with no redeploy.
- How do you handle a release that needs a hotfix while `main` has unfinished work? Release branch or tag-based hotfix.
- Squash vs merge commits on `main`? Squash for readability, merge commits for preserving history; be consistent.
