---
id: golang
title: Go
group: Languages
icon: 🐹
summary: Goroutines and the scheduler, channels, sync, context, slices and maps, interfaces, errors, generics, GC, net/http, testing and project layout.
---

## How do goroutines work, and what is the GMP scheduler? {mid}

### Short answer
A goroutine is a lightweight task managed by the Go runtime, not by the OS. The runtime multiplexes many goroutines (G) onto a few OS threads (M) using logical processors (P). Each P has a local run queue, and the scheduler moves work between Ps, so a program can run hundreds of thousands of goroutines cheaply.

### Deep dive
- **G** is the goroutine: a small struct plus its own stack. The stack starts at about 2 KB and grows by copying to a bigger block, so you do not pay for a big fixed stack like an OS thread.
- **M** is an OS thread. It must hold a P to run Go code.
- **P** is a scheduling context. The number of Ps equals `GOMAXPROCS`, which defaults to the CPU count. Each P has a local queue of runnable Gs (up to 256), and there is also a global queue.

When a P runs out of work, it steals half of the work from another P. When a goroutine blocks on a channel or a mutex, the scheduler parks it and runs another G on the same thread. No OS thread switch is needed. For network I/O the runtime uses a netpoller (epoll/kqueue), so a goroutine waiting on a socket does not hold a thread. If a goroutine makes a blocking syscall, the P is detached and handed to another M so other goroutines keep running.

Since Go 1.14 the scheduler has asynchronous preemption (signal based). Before that, a tight loop with no function calls could starve others.

```go
func main() {
    var wg sync.WaitGroup
    for i := 0; i < 3; i++ {
        wg.Add(1)
        go func() {
            defer wg.Done()
            fmt.Println("worker", i) // Go 1.22+: i is per-iteration
        }()
    }
    wg.Wait()
}
```

### Senior-level insight
- Goroutines are cheap, not free. Unbounded `go f()` per request can exhaust memory. Use worker pools or a semaphore.
- In containers, `GOMAXPROCS` used to read the host CPU count, not the cgroup limit, which caused CPU throttling. Newer Go versions handle this; on older ones use `automaxprocs`.
- Scheduling order is not guaranteed. Never depend on it for correctness.

### Follow-ups interviewers ask
- What happens when a goroutine blocks in a syscall? The P is handed off to another M.
- How is this different from async/await in Node? Go is preemptive and multi-core; Node is cooperative and single-threaded per loop.
- How do you limit concurrency? A buffered channel as a semaphore, or `errgroup.SetLimit`.

## How do channels work, and how do closing, buffering, nil channels and select behave? {mid}

### Short answer
A channel is a typed, thread-safe queue used to pass values between goroutines. Unbuffered channels synchronise sender and receiver; buffered channels let the sender run ahead until the buffer is full. `select` waits on several channel operations at once and picks one that is ready.

### Deep dive
Internally a channel (`hchan`) holds a ring buffer, a lock, and two wait queues for blocked senders and receivers.

- **Unbuffered**: a send blocks until a receiver is ready. It is a handoff and a synchronisation point.
- **Buffered**: a send blocks only when full; a receive blocks only when empty.
- **Close**: receiving from a closed channel returns buffered values first, then the zero value with `ok == false`. Sending on a closed channel panics. Closing a closed or nil channel panics.
- **Nil channel**: send and receive block forever. This is useful inside `select`, because setting a channel variable to nil disables that case.

`select` picks randomly among ready cases, so no case starves. `default` makes it non-blocking.

```go
func merge(a, b <-chan int) <-chan int {
    out := make(chan int)
    go func() {
        defer close(out)
        for a != nil || b != nil {
            select {
            case v, ok := <-a:
                if !ok { a = nil; continue }
                out <- v
            case v, ok := <-b:
                if !ok { b = nil; continue }
                out <- v
            }
        }
    }()
    return out
}
```

### Senior-level insight
- **Only the sender closes**, and only when there is one clear owner. Closing is a signal ("no more values"), not a cleanup requirement.
- Use channels to transfer ownership or coordinate; use a mutex to protect shared state. Do not force a channel on a simple counter.
- Do not use `time.After` in a hot loop without thinking; create a `time.NewTimer` and reuse it, or rely on a context deadline.
- A buffer size is a design choice. A big buffer often hides a back-pressure problem.

### Follow-ups interviewers ask
- Why does a nil channel in select help? It disables a case without changing the loop shape.
- How do you broadcast to many goroutines? Close a channel; all receivers wake.
- What does `<-chan T` mean? A receive-only direction type, which makes APIs safer.

## What are the sync primitives (Mutex, RWMutex, WaitGroup, Once, atomic), and what does the Go memory model guarantee? {senior}

### Short answer
`sync.Mutex` gives mutual exclusion, `RWMutex` allows many readers or one writer, `WaitGroup` waits for goroutines, `Once` runs code once, and `sync/atomic` does lock-free operations on single values. The Go memory model says a write is only guaranteed visible to another goroutine if there is a happens-before edge, such as a mutex unlock/lock pair or a channel send/receive.

### Deep dive
- **Mutex**: not reentrant and must not be copied after first use (`go vet` warns). Always `defer mu.Unlock()`.
- **RWMutex**: good when reads are many and long. A pending writer blocks new readers, so you cannot take a read lock twice in a nested way. For short critical sections, a plain Mutex is often faster.
- **WaitGroup**: call `Add` before starting the goroutine, not inside it. `Done` is `Add(-1)`.
- **Once**: `sync.Once`, or `sync.OnceValue` (Go 1.21+), for lazy init.
- **atomic**: typed wrappers such as `atomic.Int64` and `atomic.Pointer[T]` are the clean way.

Happens-before rules: `Unlock` happens before the next `Lock`; a send happens before the matching receive completes; `close` happens before a receive that sees the closed state; `go` statement happens before the goroutine starts.

```go
type Counter struct {
    mu sync.Mutex
    m  map[string]int
}
func (c *Counter) Inc(k string) {
    c.mu.Lock()
    defer c.mu.Unlock()
    c.m[k]++
}

var hits atomic.Int64 // lock-free, single value
```

### Senior-level insight
- A data race is undefined behaviour in practice. "It works on my machine" is not a defence. Run tests with `-race` in CI.
- Do not hold a lock while calling unknown code or doing I/O.
- Do not use a mutex-protected map when `sync.Map` is not needed; `sync.Map` is only better for write-once/read-many keys or disjoint key sets.
- Atomics protect one variable. Two atomics together are not a consistent snapshot.

### Follow-ups interviewers ask
- Mutex or channel? Mutex for state, channel for flow of ownership and events.
- What does the race detector find? Unsynchronised memory accesses at runtime (see the testing question).
- Can you upgrade an RLock to a Lock? No. Release and reacquire, then recheck.

## How do you use context for cancellation and deadlines? {mid}

### Short answer
`context.Context` carries a cancellation signal, a deadline, and request-scoped values across API boundaries and goroutines. You pass it as the first parameter, and every blocking call should respect `ctx.Done()`. Always call the `cancel` function to release resources.

### Deep dive
Contexts form a tree. Cancelling a parent cancels all its children. Constructors:

- `WithCancel(parent)` returns a context and a cancel function.
- `WithTimeout` and `WithDeadline` cancel automatically with `context.DeadlineExceeded`.
- `WithCancelCause` lets you record why it was cancelled.
- `WithValue` attaches a value. Keep it for request-scoped data like a trace ID, with a private key type. Do not use it to pass optional function parameters.

Standard libraries accept contexts: `http.NewRequestWithContext`, `db.QueryContext`, `exec.CommandContext`.

```go
func fetch(ctx context.Context, url string) ([]byte, error) {
    ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
    defer cancel()

    req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
    if err != nil {
        return nil, err
    }
    resp, err := http.DefaultClient.Do(req)
    if err != nil {
        return nil, err // may wrap context.DeadlineExceeded
    }
    defer resp.Body.Close()
    return io.ReadAll(resp.Body)
}
```

For your own loops:

```go
select {
case <-ctx.Done():
    return ctx.Err()
case job := <-jobs:
    handle(job)
}
```

### Senior-level insight
- Forgetting `defer cancel()` leaks the timer and the child registration until the parent ends. `go vet` catches the common case.
- Cancellation is cooperative. A function that never checks the context will not stop.
- Do not store a context in a struct (except short-lived request types). Pass it as an argument.
- In an HTTP server, `r.Context()` is cancelled when the client disconnects. Use it for downstream calls so you stop wasted work.
- Pick a timeout budget at the edge and let each layer use what remains.

### Follow-ups interviewers ask
- How do you test for `DeadlineExceeded`? `errors.Is(err, context.DeadlineExceeded)`.
- What if a library ignores the context? Wrap it in a goroutine and select, but accept that the work may continue.
- How does `errgroup.WithContext` help? It cancels siblings when one returns an error.

## What is a goroutine leak, how do you find one, and how do you prevent it? {senior}

### Short answer
A goroutine leak is a goroutine that blocks forever and is never cleaned up, usually waiting on a channel or lock nobody will release. Leaks hold memory and whatever they reference, and they build up until the service slows or dies. Prevent them by giving every goroutine a clear way to stop, usually through a context.

### Deep dive
Typical causes:

1. Sending on an unbuffered channel when the receiver has already returned (for example, after a timeout).
2. Receiving from a channel that is never closed.
3. A `for { select { ... } }` loop with no `ctx.Done()` case.
4. A forgotten `wg.Done()` or an unreleased lock.

The classic bug:

```go
func first(ctx context.Context) string {
    ch := make(chan string) // unbuffered
    go func() { ch <- slowCall() }() // leaks if we time out
    select {
    case v := <-ch:
        return v
    case <-ctx.Done():
        return ""
    }
}
```

Fix: use `make(chan string, 1)` so the sender can always finish, or make the goroutine itself select on `ctx.Done()`.

Detection:
- `runtime.NumGoroutine()` trending up in metrics.
- `pprof` goroutine profile (`/debug/pprof/goroutine?debug=2`) shows stacks; many identical stacks point to the leak.
- In tests, `go.uber.org/goleak` fails a test if goroutines remain.

### Senior-level insight
- Whoever starts a goroutine must know when and how it ends. Write that down in the design.
- Prefer structured concurrency: `errgroup` so a function does not return before its goroutines do.
- Remember `time.Ticker`: call `Stop()`. Also close `resp.Body`, or the HTTP transport goroutines and connections leak.
- A leaked goroutine also keeps everything on its stack alive, so a small leak can hold large buffers.

### Follow-ups interviewers ask
- Why does a buffer of 1 fix the example? The send never blocks, so the goroutine exits.
- How does `errgroup` help? It waits for all and propagates the first error and cancellation.
- How do you alert on this in production? Track goroutine count and set an alarm on slope.

## How do slices and maps work internally, and what are the aliasing and concurrency pitfalls? {senior}

### Short answer
A slice is a small header (pointer, length, capacity) pointing to an underlying array. Copying a slice copies the header, not the data, so slices can share memory. A map is a hash table that is not safe for concurrent writes, has random iteration order, and panics on writes to a nil map.

### Deep dive
`append` writes into the existing array if `len < cap`. Otherwise it allocates a bigger array (growth is about 2x for small slices and slower for large ones), copies, and returns a new header. This is why you must always use the result: `s = append(s, x)`.

```go
a := make([]int, 3, 4)   // len 3, cap 4
b := append(a, 100)      // fits: shares array with a
c := append(a, 200)      // overwrites b[3]!
fmt.Println(b[3], c[3])  // 200 200

d := a[:2:2]             // full slice expr: cap limited to 2
d = append(d, 1)         // forces a copy, a is safe
```

Other slice traps:
- A small subslice of a huge array keeps the whole array alive. Copy with `slices.Clone` when you keep only a small piece.
- A nil slice and an empty slice both have length 0 and work with `append` and `range`, but `JSON` encodes nil as `null` and empty as `[]`.

Maps:
- Zero value is nil: reading is fine, writing panics.
- Iteration order is intentionally random. Sort the keys if you need order.
- Concurrent read and write is detected by the runtime and crashes the program (`fatal error: concurrent map writes`). Use a mutex or `sync.Map`.
- Map elements are not addressable: `m[k].field = 1` does not compile for struct values. Store pointers or copy, modify, write back.
- Maps never shrink their memory after deletes. Rebuild a new map if needed. Recent Go versions use a Swiss-table implementation (1.24), but the semantics are the same.

### Senior-level insight
- Pre-size with `make([]T, 0, n)` and `make(map[K]V, n)` when you know the size. It removes repeated growth.
- Never keep a slice of a pooled buffer after returning the buffer.
- Use `slices` and `maps` packages (Go 1.21+) instead of hand-written helpers.

### Follow-ups interviewers ask
- What does `copy` do when sizes differ? Copies `min(len(dst), len(src))`.
- Can you delete while ranging over a map? Yes, it is safe.
- When do you use `sync.Map`? Mostly-read caches or disjoint keys; otherwise map plus RWMutex.

## What is the nil interface versus nil pointer pitfall in Go? {senior}

### Short answer
An interface value has two parts: a dynamic type and a dynamic value. It is `nil` only when both are empty. If you put a nil pointer of a concrete type inside an interface, the interface has a type, so it is not equal to `nil`. This often shows up when a function returns a typed nil pointer as `error`.

### Deep dive
Internally a non-empty interface is a pair (itab, data pointer). The itab holds the concrete type and the method table. `var p *MyErr = nil` has type `*MyErr`. When assigned to `error`, the pair is (`*MyErr`, nil), which is not the nil interface.

```go
type MyErr struct{}
func (*MyErr) Error() string { return "boom" }

func do() error {
    var e *MyErr // nil pointer
    return e     // interface (*MyErr, nil) -> not nil!
}

func main() {
    if err := do(); err != nil {
        fmt.Println("surprise: non-nil error")
    }
}
```

Fix: return the literal `nil` on success paths, and never declare a concrete error variable and return it as `error`.

```go
func do() error {
    if bad {
        return &MyErr{}
    }
    return nil
}
```

Related interface facts:
- Methods on a nil pointer receiver can be called; they only fail when they dereference.
- Comparing interfaces compares both type and value, and panics at runtime if the dynamic type is not comparable (like a slice).
- Accept interfaces, return concrete types. Define interfaces where they are used (the consumer), and keep them small.

### Senior-level insight
- This bug is hard to see in logs: the error prints as `<nil>` but the check `err != nil` is true.
- `any` (empty interface) loses compile-time safety. Prefer generics or a specific interface.
- Converting a value to an interface may allocate, which matters in hot paths.

### Follow-ups interviewers ask
- How do you detect a nil inside an interface? Reflection (`reflect.ValueOf(x).IsNil()`), but better to avoid the situation.
- What is a type switch? A branch on the dynamic type: `switch v := x.(type)`.
- Why small interfaces? Easier to satisfy, mock and compose (`io.Reader`).

## How do method sets and pointer receivers work, and how is embedding different from inheritance? {senior}

### Short answer
The method set of type `T` has only value-receiver methods, and the method set of `*T` has both value and pointer receiver methods. So only `*T` satisfies an interface that needs pointer-receiver methods. Embedding promotes the methods of an inner type to the outer type, but it is composition: there is no virtual dispatch back to the outer type.

### Deep dive
Use a pointer receiver when the method mutates the receiver, when the struct is large, or when it holds a lock. Use a value receiver for small, immutable types. Do not mix both on one type without a reason.

```go
type Counter struct{ n int }
func (c *Counter) Inc() { c.n++ }
func (c Counter) Get() int { return c.n }

type Incer interface{ Inc() }

var _ Incer = &Counter{} // ok
// var _ Incer = Counter{} // compile error: Inc has pointer receiver
```

Calling `c.Inc()` on an addressable variable works because Go takes `&c` for you. It fails for non-addressable values like map elements.

Embedding:

```go
type Animal struct{ Name string }
func (a Animal) Speak() string { return a.Name + " makes a sound" }
func (a Animal) Intro() string { return a.Speak() }

type Dog struct{ Animal }
func (d Dog) Speak() string { return d.Name + " barks" }

func main() {
    d := Dog{Animal{"Rex"}}
    fmt.Println(d.Speak()) // Rex barks
    fmt.Println(d.Intro()) // Rex makes a sound  (no override!)
}
```

`Intro` calls `Animal.Speak`, because the receiver inside `Intro` is the `Animal`, not the `Dog`. There is no "super" and no polymorphism through embedding. Polymorphism comes from interfaces.

### Senior-level insight
- Embedding `sync.Mutex` in a struct exposes `Lock` and `Unlock` publicly. Usually use a named private field.
- Embedding an interface in a struct is a handy trick for partial mocks or decorators, but a nil embedded interface panics when called.
- If two embedded types have the same method at the same depth, calling it is ambiguous and does not compile.
- Copying a struct that has a mutex copies the lock state. Pass a pointer.

### Follow-ups interviewers ask
- Why can a map element not call a pointer method? It is not addressable.
- Is embedding "is-a"? No, it is "has-a" with shortcut syntax.
- How do you assert an interface at compile time? `var _ I = (*T)(nil)`.

## How does error handling work in Go, including wrapping with errors.Is and errors.As? {mid}

### Short answer
Errors are ordinary values returned as the last result, and you check them explicitly. You add context by wrapping with `fmt.Errorf("...: %w", err)`. Callers then test with `errors.Is` for a specific error value and `errors.As` for a specific error type, and both walk the wrap chain.

### Deep dive
The `error` interface has one method, `Error() string`. Common patterns:

- **Sentinel errors**: `var ErrNotFound = errors.New("not found")`, compared with `errors.Is`.
- **Typed errors**: a struct implementing `error` that carries data (status code, field name), extracted with `errors.As`.
- **Wrapping**: `%w` keeps the original error accessible through `Unwrap`. `%v` only formats text and breaks the chain.
- `errors.Join` (Go 1.20+) combines several errors.

```go
var ErrNotFound = errors.New("not found")

type ValidationError struct{ Field string }
func (e *ValidationError) Error() string { return "invalid " + e.Field }

func load(id string) error {
    return fmt.Errorf("load user %s: %w", id, ErrNotFound)
}

func main() {
    err := load("42")
    if errors.Is(err, ErrNotFound) {
        fmt.Println("404:", err)
    }
    var ve *ValidationError
    if errors.As(err, &ve) {
        fmt.Println("bad field", ve.Field)
    }
}
```

### Senior-level insight
- Handle an error once: either log it or return it, not both. Logging at every layer produces duplicate noise.
- Wrap with what you were doing ("load user 42"), not just "failed".
- Wrapping makes the underlying error part of your API. If you do not want callers to depend on it, use `%v` or convert to your own error.
- Do not compare errors with `==` when wrapping is possible. Use `errors.Is`.
- Map domain errors to HTTP status codes at the edge, in one place.
- Do not use `panic` for normal control flow.

### Follow-ups interviewers ask
- Why not exceptions? Explicit flow and visible failure paths; the cost is verbosity.
- How does `errors.As` find the type? It checks each error in the chain for assignability to the target.
- What is the nil-interface trap? See the interface question.

## How do defer, panic and recover work? {mid}

### Short answer
`defer` schedules a call to run when the surrounding function returns, in last-in-first-out order. `panic` stops normal flow and runs deferred calls while unwinding the stack. `recover`, called directly inside a deferred function, stops the panic and returns its value.

### Deep dive
Rules to remember:

1. Deferred call arguments are evaluated when the `defer` statement runs, not when the call happens.
2. Deferred functions can read and change **named** return values.
3. `recover` only works when called directly by a deferred function.
4. A panic in one goroutine crashes the whole program unless that same goroutine recovers it.

```go
func safeDiv(a, b int) (res int, err error) {
    defer func() {
        if r := recover(); r != nil {
            err = fmt.Errorf("recovered: %v", r)
        }
    }()
    return a / b, nil // b == 0 -> runtime panic
}

func demo() {
    for i := 0; i < 3; i++ {
        defer fmt.Println("deferred", i) // prints 2, 1, 0
    }
}
```

Defers are cheap in modern Go (open-coded defers since 1.14), but a `defer` inside a long loop does not run until the function ends, so it can hold files or locks too long. Wrap the loop body in a function instead.

### Senior-level insight
- Use `panic` for programmer bugs and impossible states, not for expected errors like bad input.
- `net/http` recovers panics per request and logs them, but your own goroutines get no such safety. Add a recover at the top of long-lived goroutines you start.
- Common idiom: `defer mu.Unlock()`, `defer f.Close()`. For writers, check the `Close` error, because it can report a failed flush.
- If you re-panic after logging, keep the stack with `debug.Stack()`.
- Do not swallow panics silently; it hides bugs and can leave shared state broken.

### Follow-ups interviewers ask
- What is the order of multiple defers? Reverse (LIFO).
- Can recover catch a panic from another goroutine? No.
- What does `os.Exit` do to defers? They do not run.

## How do generics work in Go, and when should you use them? {senior}

### Short answer
Generics (Go 1.18+) let you write functions and types with type parameters constrained by interfaces. They remove duplicated code for containers and algorithms while keeping static type safety. Use them when the logic is identical across types; use plain interfaces when you only need behaviour.

### Deep dive
A type parameter has a constraint. Constraints can list types and use `~` for "any type with this underlying type". `comparable` allows `==`, and `cmp.Ordered` (Go 1.21+) allows `<`.

```go
type Number interface{ ~int | ~int64 | ~float64 }

func Sum[T Number](xs []T) T {
    var s T
    for _, x := range xs {
        s += x
    }
    return s
}

func Map[T, U any](xs []T, f func(T) U) []U {
    out := make([]U, 0, len(xs))
    for _, x := range xs {
        out = append(out, f(x))
    }
    return out
}

type Stack[T any] struct{ items []T }
func (s *Stack[T]) Push(v T) { s.items = append(s.items, v) }
```

Implementation: Go uses "GC shape stenciling with dictionaries". Types with the same memory shape (for example all pointers) share one compiled body, and a dictionary passes type info. So generics are not always as fast as hand-written specialised code, and the cost is between full monomorphization and interface boxing.

Limits: methods cannot have their own type parameters, and there is no specialisation or operator overloading.

### Senior-level insight
- Do not reach for generics first. If an `io.Reader` style interface works, use it.
- Good fits: collections, `slices`/`maps` helpers, typed caches, result wrappers.
- Bad fits: business logic that happens to take two types; it only makes code harder to read.
- Type inference usually removes the need to write `Sum[int]`, but a clear error message sometimes needs explicit parameters.
- Do not benchmark by assumption: generic code can be slower than an interface call or faster, depending on the shape.

### Follow-ups interviewers ask
- What does `~int` mean? Any type whose underlying type is `int`.
- Generics versus `any`? Compile-time checks and no manual type assertions.
- Can an interface with type lists be used as a normal type? No, only as a constraint.

## What is escape analysis, and how does Go's garbage collector work? {senior}

### Short answer
Escape analysis is a compile-time step that decides whether a value can live on the goroutine stack or must go to the heap. Stack allocation is nearly free and needs no GC. Go's GC is a concurrent, non-generational, non-moving tri-color mark and sweep collector that is tuned for low pause times.

### Deep dive
A value escapes to the heap when the compiler cannot prove it is unused after the function returns: returning a pointer to a local, storing it in an interface or a global, capturing it in a closure that outlives the call, or sending it on a channel. Check with:

```bash
go build -gcflags='-m' ./...
# ./main.go:9:6: moved to heap: x
```

```go
func newUser() *User {
    u := User{Name: "a"} // escapes: pointer returned
    return &u
}
func sum(xs []int) int { // xs does not escape; stays on stack
    t := 0
    for _, x := range xs { t += x }
    return t
}
```

GC details:
- Phases: short stop-the-world to start, concurrent mark with write barriers, short stop-the-world to finish, concurrent sweep.
- `GOGC` (default 100) means the next cycle starts when the heap has grown 100% over the live data from the last cycle.
- `GOMEMLIMIT` (Go 1.19+) sets a soft memory cap, helpful in containers.
- GC cost is proportional to live pointer-heavy data, not to garbage. Many small pointer objects are the most expensive.

### Senior-level insight
- Measure before tuning. Use `pprof` allocation profiles and `-benchmem` (allocs/op).
- Reduce allocation: pre-size slices, reuse buffers with `sync.Pool`, avoid converting to `interface{}` in hot paths, use `strings.Builder`.
- Pointer-free data (like `[]byte` or `[]int`) is cheap to scan. A huge `map[string]*T` is costly.
- Setting a high `GOGC` with a `GOMEMLIMIT` trades memory for lower CPU, a common tuning for services with spare RAM.
- `sync.Pool` can be emptied at any GC; it is for caching temporary objects, not for resources.

### Follow-ups interviewers ask
- Is a pointer always on the heap? No, only if it escapes.
- Why no generational GC? Go favours simplicity and low pause latency; stack allocation already handles most short-lived data.
- How to see GC activity? `GODEBUG=gctrace=1` or runtime metrics.

## How would you design a production net/http server with graceful shutdown? {senior}

### Short answer
Create an explicit `http.Server` with timeouts, run `ListenAndServe` in a goroutine, wait for SIGINT or SIGTERM, then call `server.Shutdown(ctx)` with a deadline. Shutdown stops accepting new connections and lets in-flight requests finish. This avoids dropped requests during deploys.

### Deep dive
`http.ListenAndServe` has no timeouts, so a slow client can hold connections forever (slowloris). Always set `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout` and `IdleTimeout`. Each request runs in its own goroutine. Since Go 1.22 the standard mux supports method and path patterns, so a small service needs no router library.

```go
func main() {
    mux := http.NewServeMux()
    mux.HandleFunc("GET /users/{id}", func(w http.ResponseWriter, r *http.Request) {
        fmt.Fprintf(w, "user %s", r.PathValue("id"))
    })

    srv := &http.Server{
        Addr:              ":8080",
        Handler:           mux,
        ReadHeaderTimeout: 5 * time.Second,
        IdleTimeout:       60 * time.Second,
    }

    ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
    defer stop()

    go func() {
        if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
            log.Fatal(err)
        }
    }()

    <-ctx.Done()
    shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
    defer cancel()
    if err := srv.Shutdown(shutdownCtx); err != nil {
        log.Println("forced shutdown:", err)
    }
}
```

Layers: middleware for logging, request ID, recover, auth; handlers that parse input and call a service layer; services that take a `context.Context` and talk to the DB.

### Senior-level insight
- In Kubernetes, the pod gets SIGTERM, but the load balancer may keep sending traffic for a few seconds. Fail the readiness probe first, wait a short time, then shut down.
- `Shutdown` does not close hijacked connections (WebSockets) or stop your background goroutines. Handle those yourself.
- Always close the request body in clients and cap request size with `http.MaxBytesReader`.
- Reuse one `http.Client` with timeouts; the default client has none.

### Follow-ups interviewers ask
- Shutdown versus Close? Shutdown is graceful; Close drops active connections.
- How do you pass request-scoped data? Through `r.Context()` with typed keys.
- How do you protect against overload? Timeouts, a concurrency limit, and rate limiting.

## How do you test and profile Go code (table tests, benchmarks, pprof, race detector), and how do you lay out a project? {senior}

### Short answer
Use table-driven tests with `t.Run`, benchmarks with `go test -bench -benchmem`, the race detector with `-race`, and `pprof` for CPU and memory profiles. For layout, keep it simple: `cmd/<app>` for entry points, `internal/` for private code, and packages organised by domain, not by type.

### Deep dive
Table-driven test:

```go
func TestAdd(t *testing.T) {
    tests := []struct {
        name string
        a, b int
        want int
    }{
        {"positive", 1, 2, 3},
        {"negative", -1, -2, -3},
    }
    for _, tc := range tests {
        t.Run(tc.name, func(t *testing.T) {
            t.Parallel()
            if got := Add(tc.a, tc.b); got != tc.want {
                t.Errorf("Add(%d,%d)=%d, want %d", tc.a, tc.b, got, tc.want)
            }
        })
    }
}

func BenchmarkAdd(b *testing.B) {
    for i := 0; i < b.N; i++ {
        Add(1, 2)
    }
}
```

Commands:
- `go test -race ./...` finds data races at runtime (about 5-10x slower, so run it in CI).
- `go test -bench . -benchmem -cpuprofile cpu.out` then `go tool pprof cpu.out`.
- In a server, import `net/http/pprof` on an internal port, then profile CPU, heap, goroutine and mutex data live.
- `go test -fuzz` for fuzzing; `-cover` for coverage.

Layout example:

```
cmd/api/main.go
internal/user/    (handler, service, repository)
internal/order/
pkg/              (only if you truly publish reusable code)
```

### Senior-level insight
- The race detector only finds races that actually happen in a run, so combine it with tests that exercise concurrency.
- Benchmarks lie if the compiler removes the work. Store results in a package variable.
- Test through interfaces defined at the consumer; fake the database, but also run integration tests against a real Postgres (for example with testcontainers).
- Do not create a package per layer (`models`, `controllers`); it causes import cycles and weak boundaries.
- Keep `main` thin: parse config, wire dependencies, start the server.

### Follow-ups interviewers ask
- What does `internal/` do? The compiler blocks imports from outside the parent tree.
- How do you find a memory leak? Compare heap profiles over time with `pprof -base`.
- Why `t.Parallel()`? Faster tests, and it exposes shared-state bugs.
