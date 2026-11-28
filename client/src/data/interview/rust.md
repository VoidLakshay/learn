---
id: rust
title: Rust
group: Languages
icon: 🦀
summary: Ownership and borrowing, lifetimes, traits, error handling, smart pointers, Send/Sync, async and Tokio, iterators, unsafe, macros, Rust vs Go, and axum with sqlx.
---

## What are ownership and borrowing in Rust, and why does the borrow checker exist? {mid}

### Short answer
Every value in Rust has exactly one owner, and the value is dropped when the owner goes out of scope. You can lend access with references: either many shared references (`&T`) or one mutable reference (`&mut T`), never both at the same time. The borrow checker enforces this at compile time, so you get memory safety and data-race freedom without a garbage collector.

### Deep dive
Three rules:
1. Each value has one owner.
2. Assigning or passing a value by value **moves** ownership.
3. When the owner goes out of scope, `Drop` runs and memory is freed.

Borrowing rules: at any time you have either any number of `&T`, or exactly one `&mut T`. References must never outlive the value they point to.

```rust
fn main() {
    let mut v = vec![1, 2, 3];
    let first = &v[0];      // shared borrow
    v.push(4);              // ERROR: needs &mut v while `first` is alive
    println!("{first}");
}
```

This is rejected because `push` may reallocate the buffer and leave `first` dangling. In C++ this is iterator invalidation, a classic bug. In Rust it cannot compile.

Why this design? Most memory bugs (use-after-free, double free, dangling pointers, data races) come from **aliasing plus mutation**. Rust's rule, "aliasing XOR mutation", removes the whole class. It also gives deterministic cleanup (RAII) with no GC pauses. Since Rust 2018, non-lexical lifetimes (NLL) end a borrow at its last use, not at the end of the scope, which makes many programs compile that did not before.

### Senior-level insight
- "Fighting the borrow checker" usually means the data design has unclear ownership. Restructure: clone a small value, split a struct into parts, use indices instead of references, or pass ownership.
- Prefer `&str` and `&[T]` in function parameters; they accept more callers than `&String` or `&Vec<T>`.
- The checker is conservative. Some safe programs are rejected; the escape hatches are interior mutability (`RefCell`, `Mutex`) or `unsafe` with a safe wrapper.
- The same rule that stops use-after-free also makes data races a compile error. That is the base of "fearless concurrency".

### Follow-ups interviewers ask
- What is a dangling reference and how does Rust prevent it? Lifetimes (see the lifetimes question).
- What is NLL? Borrows end at last use.
- How does Rust free memory without GC? Drop at scope end, decided at compile time.

## What is the difference between move and copy, and how do the stack, the heap and Box fit in? {mid}

### Short answer
Types that implement `Copy` (integers, floats, `bool`, `char`, shared references) are duplicated bit by bit on assignment. Everything else is moved: the old variable becomes unusable. Fixed-size data lives on the stack; data that grows or has an unknown size lives on the heap, and `Box<T>` is the simplest owner of heap data.

### Deep dive
A `String` or `Vec<T>` is a small stack struct (pointer, length, capacity) that owns a heap buffer. A move copies those three words and invalidates the source, so there is never a double free. `Clone` is the explicit, possibly expensive, deep copy. `Copy` is only allowed for types where a bit copy is a valid copy and that have no `Drop`.

```rust
let a = String::from("hi");
let b = a;              // move: `a` is no longer valid
// println!("{a}");     // compile error
let c = b.clone();      // explicit deep copy

let x = 5;
let y = x;              // Copy: both usable
```

`Box<T>` puts one value on the heap with a single owner. Use it for:
- **Recursive types**: `enum List { Cons(i32, Box<List>), Nil }` needs a known size, and a `Box` is pointer-sized.
- **Large values** you want to move cheaply.
- **Trait objects**: `Box<dyn Trait>`.

Layout facts: `Option<Box<T>>` is the same size as `Box<T>` because the compiler uses the null pointer as the `None` value (a niche optimisation). By default (`repr(Rust)`) the compiler may reorder struct fields to reduce padding; use `#[repr(C)]` when you need a fixed C layout.

### Senior-level insight
- Heap allocation is not free: each one costs time and fragments memory. Prefer stack values, `Vec` with capacity, and borrowing. Do not `Box` something just because it feels like Java.
- Passing a `Vec` by value moves three words, not the whole buffer, so moves are cheap.
- Do not derive `Copy` on types that may grow later; adding a non-`Copy` field is a breaking change.
- `size_of::<T>()` and `align_of::<T>()` help you check layout when performance matters.

### Follow-ups interviewers ask
- Why can a `&T` be `Copy` but `&mut T` cannot? Two live `&mut` would break exclusivity.
- When use `Rc` instead of `Box`? When you need several owners (see smart pointers).
- What is a niche? An invalid bit pattern used to store enum tags for free.

## What are lifetimes, and when do you need to write them? {senior}

### Short answer
A lifetime is the region of code where a reference is valid. Lifetime annotations like `'a` do not change how long anything lives; they describe how the lifetimes of inputs and outputs relate, so the compiler can prove no reference outlives its data. You write them when the compiler cannot infer the relationship, mostly in functions returning references and structs holding references.

### Deep dive
Classic example: which input does the returned reference come from?

```rust
fn longest<'a>(x: &'a str, y: &'a str) -> &'a str {
    if x.len() >= y.len() { x } else { y }
}

struct Parser<'a> {
    input: &'a str,   // Parser cannot outlive the text it borrows
}
```

The annotation says: the result lives no longer than the shorter of the two inputs. The caller then cannot use the result after either input is dropped.

**Lifetime elision** covers common cases:
1. Each reference parameter gets its own lifetime.
2. If there is exactly one input lifetime, it is given to all outputs.
3. For methods, `&self`'s lifetime is given to the outputs.

So `fn first_word(s: &str) -> &str` needs no annotation.

`'static` means the reference can live for the entire program (string literals do). It also appears as a bound `T: 'static`, which means "owns its data or has only static references". That is not the same as "lives forever": an owned `String` satisfies `T: 'static`. Thread spawn requires `'static` because the thread may outlive the caller's stack.

### Senior-level insight
- If lifetimes in a struct become painful, ask whether it should own its data (`String` instead of `&str`). Owning is often simpler and costs little.
- Lifetimes are erased at runtime. They are purely a compile-time proof.
- Returning a reference to a local variable is the canonical error: the compiler is right, return an owned value instead.
- Self-referential structs cannot be expressed in safe Rust. This is the reason `Pin` exists for async.
- `std::thread::scope` lets threads borrow local data safely, avoiding `Arc` and `'static`.

### Follow-ups interviewers ask
- Does `'a` extend a value's life? No, it only constrains and checks.
- What does `T: 'static` mean? No non-static borrowed data inside `T`.
- What is a higher-ranked bound (`for<'a>`)? "Works for any lifetime", often seen in closures.

## How do traits work, and when do you choose generics (static dispatch) over trait objects (dynamic dispatch)? {senior}

### Short answer
A trait defines shared behaviour. With generics (`fn f<T: Trait>(x: T)`) the compiler generates a separate copy for each concrete type (monomorphization), so calls are direct and can be inlined. With trait objects (`&dyn Trait`, `Box<dyn Trait>`) there is one copy of the code and calls go through a vtable at runtime.

### Deep dive
```rust
trait Shape { fn area(&self) -> f64; }
struct Circle(f64);
struct Rect(f64, f64);
impl Shape for Circle { fn area(&self) -> f64 { 3.14159 * self.0 * self.0 } }
impl Shape for Rect   { fn area(&self) -> f64 { self.0 * self.1 } }

fn total_static<T: Shape>(items: &[T]) -> f64 {
    items.iter().map(|s| s.area()).sum()
}
fn total_dyn(items: &[Box<dyn Shape>]) -> f64 {
    items.iter().map(|s| s.area()).sum()
}
```

`total_static` only accepts a slice of one type (all `Circle`), but is fastest. `total_dyn` accepts a mixed list of circles and rectangles.

A `&dyn Trait` is a **fat pointer**: a data pointer plus a vtable pointer. The vtable has the method addresses, the size and the drop function.

| | Generics | Trait objects |
|---|---|---|
| Dispatch | static, inlinable | dynamic, via vtable |
| Binary size | larger (copies) | smaller |
| Mixed types in one collection | no | yes |
| Compile time | slower | faster |

Trait objects need the trait to be **dyn compatible** (formerly "object safe"): no generic methods, and no methods returning `Self` without a `where Self: Sized` opt-out.

`impl Trait` in argument position is sugar for generics; in return position it hides one concrete type (static dispatch). Rust has no inheritance, but traits can have default methods and supertraits (`trait A: B`).

### Senior-level insight
- Default to generics in libraries and hot code. Use `dyn` for plugin-like designs, heterogeneous collections, and to cut compile time and code bloat.
- The vtable cost is usually small (one indirect call); the real loss is that the compiler cannot inline across it.
- The orphan rule: you can implement a trait only if the trait or the type is local to your crate. The newtype pattern works around it.
- Associated types (`Iterator::Item`) versus generic parameters: use an associated type when there is one natural choice per implementor.

### Follow-ups interviewers ask
- What is monomorphization? Compiling one specialised copy per concrete type.
- Why can't `Clone` be a trait object? `clone` returns `Self`, which has no fixed size behind `dyn`.
- What is a blanket impl? `impl<T: Display> MyTrait for T`.

## How do Option, Result and the `?` operator work, and when do you use thiserror versus anyhow? {mid}

### Short answer
Rust has no null and no exceptions. `Option<T>` is `Some(T)` or `None`; `Result<T, E>` is `Ok(T)` or `Err(E)`. The `?` operator returns early on `None` or `Err`, converting the error type with `From`. Use `thiserror` to define precise error types in libraries and `anyhow` for application-level code where you just want context and propagation.

### Deep dive
```rust
use std::fs;
use std::num::ParseIntError;

#[derive(Debug, thiserror::Error)]
enum ConfigError {
    #[error("cannot read file: {0}")]
    Io(#[from] std::io::Error),
    #[error("bad number: {0}")]
    Parse(#[from] ParseIntError),
}

fn read_port(path: &str) -> Result<u16, ConfigError> {
    let text = fs::read_to_string(path)?;   // io::Error -> ConfigError
    let port = text.trim().parse::<u16>()?; // ParseIntError -> ConfigError
    Ok(port)
}
```

`?` expands to roughly: on `Err(e)`, return `Err(From::from(e))`. That is why `#[from]` makes the conversion automatic.

Useful helpers: `map`, `and_then`, `ok_or`, `unwrap_or_else`, and `collect::<Result<Vec<_>, _>>()` to stop at the first error.

- **thiserror** (a derive macro): callers can match on error variants. Right for libraries and domain layers.
- **anyhow**: `anyhow::Result<T>` holds any error plus a context chain via `.context("while loading config")`. Right for `main`, CLIs and web handlers. Callers cannot match on a concrete type easily.

### Senior-level insight
- `unwrap()` and `expect()` panic. They are fine in tests and for invariants that truly cannot fail, with `expect("why this is safe")`. In production paths, return errors.
- Do not use `anyhow` in a public library API; it hides the error type your users need to handle.
- Panics are for bugs; `Result` is for expected failures. Panics can be set to abort in release builds, which reduces size.
- In a web service, define one app error enum and implement `IntoResponse` for it, so handlers just use `?`.
- Keep error messages lowercase and without trailing punctuation, since they get chained.

### Follow-ups interviewers ask
- What does `?` need on the error type? A `From` conversion from the source error.
- `Option` versus `Result`? Absence is `Option`; failure with a reason is `Result`.
- How do you add context? `anyhow::Context` or wrapping in your own variant with `#[source]`.

## What are Rc, Arc, RefCell and Mutex, and when do you use each? {senior}

### Short answer
`Rc<T>` gives shared ownership in one thread via reference counting, and `Arc<T>` does the same with atomic counts so it is safe across threads. `RefCell<T>` and `Mutex<T>` provide interior mutability: they let you mutate through a shared reference, with the borrow rules checked at runtime (`RefCell`) or enforced with a lock (`Mutex`).

### Deep dive
Normally, shared access means read-only. Smart pointers move some checks from compile time to runtime.

- `Box<T>`: single owner, heap.
- `Rc<T>`: many owners, single thread, non-atomic count (cheap). Not `Send`.
- `Arc<T>`: many owners, threads, atomic count (a bit slower).
- `RefCell<T>`: `borrow()` and `borrow_mut()` are checked at runtime and **panic** on a violation. Single thread only.
- `Mutex<T>` / `RwLock<T>`: thread-safe interior mutability. The data is inside the mutex, and you get a guard that unlocks on drop.
- `Weak<T>`: a non-owning reference used to break cycles. A cycle of `Rc`s leaks memory because the counts never reach zero. That is safe, but still a leak.

```rust
use std::sync::{Arc, Mutex};
use std::thread;

fn main() {
    let counter = Arc::new(Mutex::new(0));
    let handles: Vec<_> = (0..4).map(|_| {
        let c = Arc::clone(&counter);
        thread::spawn(move || {
            *c.lock().unwrap() += 1;
        })
    }).collect();
    for h in handles { h.join().unwrap(); }
    println!("{}", *counter.lock().unwrap()); // 4
}
```

Common combos: `Rc<RefCell<T>>` for single-threaded shared mutable state, `Arc<Mutex<T>>` or `Arc<RwLock<T>>` for threaded code.

### Senior-level insight
- `Rc<RefCell<T>>` everywhere is a design smell, a way to rebuild a garbage-collected object graph. Try to restructure ownership, or use indices into a `Vec` (an arena).
- Lock poisoning: if a thread panics while holding a `std::sync::Mutex`, later `lock()` returns `Err`. Decide on a policy instead of unwrapping blindly.
- Keep lock scopes small, and never hold a std `MutexGuard` across `.await` (see the Tokio question).
- Prefer message passing (`mpsc`, `tokio::sync::mpsc`) or immutable shared data (`Arc<T>`) over a big shared mutex when possible.
- `Arc::clone` is cheap, but the atomic increment still costs under contention.

### Follow-ups interviewers ask
- Why is `Rc` not `Send`? Its non-atomic count would race.
- When does `RefCell` panic? When you break borrow rules at runtime, for example two `borrow_mut()` at once.
- `Arc<Mutex<T>>` versus channels? Shared state versus ownership transfer.

## What are Send and Sync, and how do they give "fearless concurrency"? {senior}

### Short answer
`Send` means a value can be moved to another thread. `Sync` means a shared reference `&T` can be used from several threads, which is the same as saying `&T` is `Send`. They are marker traits that the compiler implements automatically based on a type's fields, and `thread::spawn` requires `Send`, so unsafe sharing fails to compile.

### Deep dive
- `Rc<T>` is neither `Send` nor `Sync`: its counter is not atomic.
- `Arc<T>` is `Send + Sync` if `T` is `Send + Sync`.
- `RefCell<T>` is `Send` (if `T` is) but not `Sync`: two threads with `&RefCell` could break runtime borrow tracking.
- `Mutex<T>` is `Sync` if `T: Send`. The lock makes shared access safe.
- Raw pointers are neither, until you wrap them and `unsafe impl Send`.

```rust
use std::rc::Rc;
use std::thread;

fn main() {
    let data = Rc::new(5);
    // thread::spawn(move || println!("{data}"));
    // ^ error: `Rc<i32>` cannot be sent between threads safely
}
```

The data-race rules come from ownership. Sending a value moves ownership, so the sender cannot touch it again. Sharing needs `&T` (read-only unless inside a `Mutex`/atomic). Since you cannot have `&mut` and `&` at once, a data race (two threads, one write, no sync) is impossible in safe code.

Scoped threads let you borrow without `Arc`:

```rust
let mut nums = vec![1, 2, 3];
std::thread::scope(|s| {
    s.spawn(|| println!("len {}", nums.len()));
});
nums.push(4); // fine: threads are done
```

### Senior-level insight
- Rust prevents **data races**, not **race conditions** or **deadlocks**. Logic errors, lock ordering and starvation are still your job.
- `unsafe impl Send` is a promise you must prove. Many soundness bugs come from wrong manual `Send`/`Sync` impls.
- Channels (`std::sync::mpsc`, `crossbeam`, `tokio::sync`) transfer ownership and are often cleaner than locks.
- For CPU-parallel work, `rayon` turns `.iter()` into `.par_iter()` with the same guarantees.

### Follow-ups interviewers ask
- Why is `RefCell` not `Sync`? Runtime borrow flags are not atomic.
- Are atomics `Sync`? Yes, they are designed for sharing.
- Does Rust prevent deadlocks? No.

## How does async/await work in Rust, and what are futures and Pin? {senior}

### Short answer
An `async fn` returns a `Future`, a state machine that does nothing until it is polled. `.await` polls the inner future and, if it is not ready, returns control to the executor, which polls again when a `Waker` signals progress. Rust has no built-in runtime, so you need one such as Tokio. `Pin` guarantees that a future will not be moved in memory after it starts, which is needed because async state machines can hold references into themselves.

### Deep dive
The trait is:

```rust
trait Future {
    type Output;
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output>;
}
```

The compiler turns each `async` block into an enum-like struct, with one state per `.await`. Local variables that live across an `.await` are stored in the struct. If one of them is a reference to another local, the struct becomes **self-referential**. Moving it would leave a dangling pointer, so `Pin<&mut Self>` promises "this will not move". Most types are `Unpin` (safe to move even when pinned); futures from `async` are `!Unpin`.

Key properties:
- **Lazy**: creating a future does no work. Calling `async fn` without `.await` or spawning does nothing.
- **Zero allocation by default**: the state machine is a normal value. `Box::pin` or `tokio::spawn` allocate when you need to store or send it.
- **Cancellation by drop**: dropping a future stops it at its next `.await` point. That is how `timeout` and `select!` work.

```rust
#[tokio::main]
async fn main() {
    let a = tokio::spawn(async { 1 + 1 });
    let b = async { 2 + 2 };
    let (x, y) = tokio::join!(async { a.await.unwrap() }, b);
    println!("{x} {y}");
}
```

### Senior-level insight
- Rust async is cooperative and lazy, unlike JS promises, which start eagerly.
- Cancellation safety: if a future is dropped in the middle of an operation (for example inside `select!`), partial work may be lost. Check each API's docs for "cancel safe".
- `async fn` in traits is supported in stable Rust (1.75+), but using it through `dyn` still needs boxing helpers such as the `async-trait` crate.
- Async is not always faster. For low concurrency or CPU work, plain threads are simpler.

### Follow-ups interviewers ask
- Why Pin? To keep self-referential state machines at a fixed address.
- What is a Waker? A handle the future gives the executor to say "poll me again".
- Is async the same as threads? No; many tasks can share a few threads.

## How does Tokio schedule tasks, and what are the blocking pitfalls? {senior}

### Short answer
Tokio's multi-thread runtime has a pool of worker threads with work-stealing queues, running many lightweight tasks. Scheduling is cooperative: a task only yields at an `.await`. If a task blocks a worker thread (sleeping, heavy CPU, blocking I/O), it stalls the other tasks on that thread, so blocking work must go to `spawn_blocking` or a separate thread pool.

### Deep dive
Each `tokio::spawn` creates a task. By default the runtime has one worker per CPU core. Because there is no preemption, one task that runs for 100 ms without awaiting delays everything queued behind it on that worker. Tokio also uses a cooperative budget on its own resources to avoid starvation, but it cannot fix your CPU loop.

Common mistakes:

1. `std::thread::sleep` in async code. Use `tokio::time::sleep`.
2. Synchronous file, DB or HTTP clients (like blocking `reqwest`) inside tasks.
3. Heavy CPU work (hashing, image resize, JSON of huge payloads).
4. Holding a `std::sync::MutexGuard` across `.await`. It is often a compile error because the guard is not `Send`, and it can deadlock.

```rust
use tokio::task;

async fn hash_password(pw: String) -> String {
    task::spawn_blocking(move || expensive_hash(&pw))
        .await
        .unwrap()
}
fn expensive_hash(pw: &str) -> String { format!("hash:{}", pw.len()) }
```

Tools: `spawn_blocking` (a separate, growable pool for blocking calls), `tokio::sync::Mutex` (can be held across await, but slower), `tokio::sync::mpsc`, `Semaphore`, `select!`, and `JoinSet`.

### Senior-level insight
- Rule of thumb: if work takes more than tens of microseconds without awaiting, it is a risk. For long CPU jobs, use `rayon` or a dedicated thread pool and send the result back over a channel.
- A `std::sync::Mutex` is fine if you lock, do a quick change, and unlock without any `.await` in between. It is faster than the async mutex.
- Use `tokio-console` or tracing to find tasks that poll for too long.
- Unbounded channels and unbounded `spawn` are hidden memory leaks; use bounded channels for back pressure.
- A dropped `JoinHandle` detaches the task; it does not cancel it. Use `abort()` or a cancellation token for that.

### Follow-ups interviewers ask
- Current-thread versus multi-thread runtime? The first runs on one thread, useful for tests or `!Send` futures.
- How do you limit concurrency? `Semaphore` or `buffer_unordered`.
- What does `block_in_place` do? Lets the current worker block while others take over its tasks.

## How do iterators work in Rust, and what does "zero-cost abstraction" mean? {mid}

### Short answer
An iterator is anything that implements `Iterator` with a `next()` method. Adapters like `map` and `filter` are lazy and nothing runs until a consumer such as `collect`, `sum` or a `for` loop pulls values. The compiler monomorphizes and inlines the chain, so it usually compiles to the same machine code as a hand-written loop. That is the zero-cost idea: you do not pay at runtime for the abstraction.

### Deep dive
```rust
let total: u32 = (1..=1_000)
    .filter(|n| n % 2 == 0)
    .map(|n| n * n)
    .take(10)
    .sum();

let words = vec!["a", "bb", "ccc"];
let lens: Vec<usize> = words.iter().map(|w| w.len()).collect();

let parsed: Result<Vec<i32>, _> = ["1", "2", "x"].iter().map(|s| s.parse::<i32>()).collect();
// Err(...): collect stops at the first error
```

Three ways to iterate a collection `v`:
- `v.iter()` yields `&T`.
- `v.iter_mut()` yields `&mut T`.
- `v.into_iter()` yields owned `T` and consumes `v`. `for x in v` uses this.

Why it is fast: every adapter is a generic struct (`Map<Filter<Range, F1>, F2>`) with closure types known at compile time. There is no virtual call and no allocation, so LLVM can inline, unroll, and in many cases vectorise. Bounds checks that a manual index loop needs are often removed because iterators know the range.

Other useful tools: `zip`, `enumerate`, `windows`, `chunks`, `fold`, `flat_map`, `peekable`, `rev`, and `impl Iterator<Item = T>` as a return type (no boxing).

### Senior-level insight
- Iterator chains are not always faster than loops, and a clear `for` loop is sometimes more readable. Choose clarity, then profile.
- Collecting into a `Vec` in the middle of a chain just to iterate again wastes an allocation. Keep the chain lazy.
- Returning `Box<dyn Iterator>` costs an allocation and dynamic calls; use `impl Iterator` unless you need different types in different branches.
- Laziness and side effects: `map` with a side effect does nothing without a consumer. Use `for_each` or a loop for side effects.
- `rayon`'s `par_iter()` gives data parallelism with the same API shape.

### Follow-ups interviewers ask
- Is `collect` lazy? No, it is a consumer.
- What is the difference between `iter` and `into_iter`? Borrow versus consume.
- What does zero-cost not mean? It does not mean free; code size and compile time can grow.

## What does unsafe Rust allow, how does FFI work, and what is a safe abstraction? {senior}

### Short answer
`unsafe` unlocks five extra abilities: dereferencing raw pointers, calling unsafe functions, accessing mutable statics, implementing unsafe traits, and accessing union fields. It does not turn off the borrow checker; it tells the compiler "I have checked the invariants myself". The goal is to wrap small unsafe blocks in a safe API so the rest of the code stays safe.

### Deep dive
Typical uses: FFI with C libraries, low-level data structures, performance tricks, and OS or hardware access. The standard library itself (`Vec`, `Rc`, `Mutex`) is built with unsafe inside and a safe interface outside.

FFI example, calling C from Rust:

```rust
unsafe extern "C" {
    fn abs(x: i32) -> i32;
}

fn safe_abs(x: i32) -> i32 {
    unsafe { abs(x) } // safe wrapper: abs has no preconditions
}
```

Exposing Rust to C needs a stable ABI and layout:

```rust
#[repr(C)]
pub struct Point { pub x: f64, pub y: f64 }

#[unsafe(no_mangle)]
pub extern "C" fn point_len(p: Point) -> f64 {
    (p.x * p.x + p.y * p.y).sqrt()
}
```

Notes: the exact attribute spelling differs by edition (in the 2024 edition `no_mangle` and `extern` blocks must be marked unsafe). `#[repr(C)]` gives C field order and padding; the default Rust layout is unspecified. Tools like `bindgen` generate Rust bindings from C headers, and `cbindgen` goes the other way.

**Undefined behaviour** is the risk: dangling or misaligned pointer reads, data races, invalid values (a `bool` that is not 0 or 1), breaking aliasing rules, and unwinding a panic across an `extern "C"` boundary.

### Senior-level insight
- Keep unsafe blocks tiny, add a `// SAFETY:` comment stating the invariant, and write tests. Use **Miri** (`cargo miri test`) to detect many UB bugs.
- Safety depends on the whole module's invariants, not just the block. A bug in safe code can break an unsafe block's assumptions (for example, changing a `len` field).
- At an FFI boundary, treat all foreign data as untrusted: check null pointers and lengths, and decide who frees memory. Memory allocated by C must be freed by C, and Rust memory by Rust.
- If you can solve it without unsafe, do. Look for an existing audited crate first.

### Follow-ups interviewers ask
- Does `unsafe` disable the borrow checker? No.
- What does `repr(C)` give? A defined, C-compatible layout.
- How do you test unsafe code? Miri, sanitizers and fuzzing.

## How do macros work in Rust, and when should you write one? {senior}

### Short answer
Macros generate code at compile time. Declarative macros (`macro_rules!`) match on token patterns and expand to code. Procedural macros are Rust functions that take a token stream and return a token stream, used for `#[derive(...)]`, attribute macros and function-like macros. Macros are hygienic and work before type checking, which lets them do things functions cannot, like variable arguments.

### Deep dive
Why macros exist: Rust functions have a fixed number of typed arguments, no reflection, and no runtime code generation. Macros fill those gaps: `println!`, `vec!`, `format!`, `assert_eq!`, `serde`'s derive, and `sqlx::query!` all use them.

Declarative example:

```rust
macro_rules! square_all {
    ($($x:expr),* $(,)?) => {
        vec![$($x * $x),*]
    };
}

fn main() {
    let v = square_all!(1, 2, 3);
    println!("{v:?}"); // [1, 4, 9]
}
```

Procedural kinds:
1. **Derive**: `#[derive(Serialize, Deserialize)]` generates an `impl` from a struct's fields.
2. **Attribute**: `#[tokio::main]`, `#[get("/")]` rewrites the item it is attached to.
3. **Function-like**: `sql!(...)` looks like `macro_rules!` but is arbitrary Rust code.

Proc macros live in their own crate (`proc-macro = true`) and commonly use `syn` to parse and `quote` to generate code.

Hygiene: identifiers created inside a `macro_rules!` do not clash with the caller's variables.

### Senior-level insight
- Use a function or a generic first. Macros are harder to read, debug and get good error messages from, and they slow compile times (proc macros especially).
- Debug with `cargo expand` to see the generated code.
- A macro evaluates its arguments where you place them in the expansion, so `$x` used twice runs the expression twice. Bind it to a variable first.
- Derive macros are great for removing boilerplate. Writing your own is rarely needed in application code.
- Compile-time checked SQL (`sqlx::query!`) is a macro talking to the database at build time, a powerful but build-environment-sensitive feature.

### Follow-ups interviewers ask
- What is the difference between `macro_rules!` and proc macros? Pattern matching on tokens versus arbitrary Rust code on token streams.
- Why does `println!` need to be a macro? Variadic arguments and compile-time format string checks.
- What are the costs? Compile time, tooling, and readability.

## Rust versus Go: when would you choose each? {staff}

### Short answer
Choose Go when you want fast development, simple concurrency, quick compiles and an easy-to-hire team for network services and tooling. Choose Rust when you need predictable low latency without a GC, tight memory control, maximum performance, or strong compile-time guarantees, for example in data planes, embedded work, game engines, parsers and security-critical code.

### Deep dive
| | Go | Rust |
|---|---|---|
| Memory | GC (low pause) | Ownership, no GC |
| Concurrency | Goroutines, channels, built-in scheduler | Threads or async with a runtime (Tokio) |
| Learning curve | Days to weeks | Weeks to months |
| Compile speed | Very fast | Slow, especially with heavy generics and macros |
| Error handling | `if err != nil` | `Result` and `?` |
| Safety | Data races possible, nil panics | Data races blocked at compile time, no null |
| Generics | Simple, since 1.18 | Rich, with traits and zero-cost dispatch |
| Binary and deploy | Static binary, simple | Static binary, more setup for some targets |

Think about the **bottleneck**. Most web back ends are limited by the database and network, where Go and Rust perform similarly and developer speed matters more. Rust shines when GC pauses or memory overhead hurt (tail latency at high throughput, proxies, databases, real-time), when you embed in other languages (via FFI or WASM), or when correctness bugs are very costly.

Go's model is easier to scale across a big team with mixed experience: one obvious way to do things, fast onboarding, good tooling. Rust's type system moves more bugs to compile time, but the team must pay up front in learning and slower iteration.

### Senior-level insight
- Do not decide by microbenchmarks. Decide by team skills, hiring, time to market, operational needs and the real bottleneck.
- Hybrid is common: Go for orchestration and APIs, Rust for a hot, isolated component behind gRPC or FFI.
- For a TypeScript or Node team, Go is usually the smaller step; Rust gives the biggest win in CPU-bound or latency-critical parts.
- Async Rust has a steeper curve than goroutines. If your main need is "lots of concurrent I/O", Go gets you there quicker.
- Maintenance cost matters: a Rust codebase often has fewer production surprises, but fewer people can safely change it.

### Follow-ups interviewers ask
- How does Rust achieve safe concurrency without a GC? Ownership plus `Send`/`Sync`.
- Where would Go's GC hurt? Very large live heaps and strict tail-latency budgets.
- What would you migrate first? The measured hot path, not the whole system.

## How would you build a web service in Rust with axum and sqlx? {senior}

### Short answer
Use `axum` (on Tokio and Hyper) for routing and extractors, `sqlx` for async SQL with a connection pool, and `serde` for JSON. Share state (the `PgPool`) through axum's `State`, define an error type that implements `IntoResponse`, and add graceful shutdown. Structure the code as handlers, a service or repository layer, and a thin `main` that wires them up.

### Deep dive
```rust
use axum::{extract::{Path, State}, routing::get, Json, Router, http::StatusCode,
           response::{IntoResponse, Response}};
use serde::Serialize;
use sqlx::{postgres::PgPoolOptions, PgPool};

#[derive(Serialize, sqlx::FromRow)]
struct User { id: i64, name: String }

enum AppError { NotFound, Db(sqlx::Error) }
impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self { AppError::Db(e) }
}
impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        match self {
            AppError::NotFound => StatusCode::NOT_FOUND.into_response(),
            AppError::Db(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
        }
    }
}

async fn get_user(State(db): State<PgPool>, Path(id): Path<i64>)
    -> Result<Json<User>, AppError> {
    let user = sqlx::query_as::<_, User>("SELECT id, name FROM users WHERE id = $1")
        .bind(id).fetch_optional(&db).await?.ok_or(AppError::NotFound)?;
    Ok(Json(user))
}

#[tokio::main]
async fn main() {
    let db = PgPoolOptions::new().max_connections(10)
        .connect(&std::env::var("DATABASE_URL").unwrap()).await.unwrap();
    let app = Router::new().route("/users/{id}", get(get_user)).with_state(db);
    let listener = tokio::net::TcpListener::bind("0.0.0.0:3000").await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
```

Notes: the `{id}` path syntax is for axum 0.8; older versions use `:id`. Extractors (`State`, `Path`, `Json`, `Query`) parse the request, and the `Json` body extractor must be the last argument. `sqlx::query!` and `query_as!` macros check SQL against a real database at compile time; set `DATABASE_URL`, or run `cargo sqlx prepare` to save metadata for offline builds (CI). Run migrations with `sqlx migrate` and `sqlx::migrate!()`.

For production add: `tower_http` layers (tracing, timeout, CORS, compression), `axum::serve(...).with_graceful_shutdown(signal)`, structured logging with `tracing`, config from env, and a `/health` endpoint.

### Senior-level insight
- Handlers must be `Send` futures. Holding a non-`Send` value across `.await` gives long compiler errors; `#[axum::debug_handler]` makes them readable.
- Size the pool carefully: pool size times instance count must stay under Postgres `max_connections` (or use PgBouncer).
- Use transactions (`db.begin()`) for multi-step writes, and map unique-violation errors to a 409, not a 500.
- Never return raw DB errors to clients. Log them with context, and return a generic body.
- Compile-time-checked queries catch typos early but need DB access in CI or the offline cache.

### Follow-ups interviewers ask
- How do you share state? `State<T>` with an `Arc` or a cheaply clonable handle like `PgPool`.
- How do you do auth? A `tower` middleware or a custom extractor that validates a token.
- Why sqlx over an ORM? Plain SQL with type-checked results and no hidden queries; an ORM like Diesel or SeaORM gives more abstraction.
