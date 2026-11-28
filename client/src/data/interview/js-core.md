---
id: js-core
title: JavaScript Core
group: Frontend
icon: 🟨
summary: Execution context, closures, this, prototypes, event loop, promises, coercion, memory, modules, generators, Proxy, copying, polyfills and V8 basics.
---

## What is an execution context, and how does the call stack work? {mid}

### Short answer
An execution context is the environment where a piece of code runs. It holds the variables, the scope chain and the value of `this`. The call stack is a LIFO stack of these contexts: calling a function pushes one, returning pops it. JavaScript has one call stack per thread, so it runs one thing at a time.

### Deep dive
There are three kinds: global, function, and `eval`. Each context is created in two phases. In the **creation phase** the engine sets up the environment: it registers `var` declarations (as `undefined`), function declarations (fully), and `let`/`const`/`class` bindings (uninitialized). It also resolves the outer scope reference and `this`. In the **execution phase** the code runs line by line and assigns values.

The scope chain is made from lexical environments. Each context points to its outer environment, which is decided where the function is **written**, not where it is called. This is lexical scoping.

```js
function a() { b(); }
function b() { c(); }
function c() { console.log(new Error().stack); }
a(); // stack: c <- b <- a <- global
```

If recursion never stops, the stack grows until the engine throws `RangeError: Maximum call stack size exceeded`. The limit depends on the engine and on frame size, so never rely on a specific depth.

### Senior-level insight
- Stack overflow is common with deep recursion on big input (tree walks, JSON-like structures). Fix it with an explicit stack or a loop. Do not count on tail-call optimization: only Safari implements it.
- A long synchronous task on the stack blocks everything, including rendering and event handlers. That is why we split work with `setTimeout`, `requestIdleCallback` or workers.
- Async functions do not keep the old stack after an `await`. Stack traces for async code are rebuilt by the engine ("async stack traces").

### Follow-ups interviewers ask
- What is the difference between the call stack and the heap? See memory management question.
- Why does `await` not block the stack? See event loop question.
- What is the scope chain vs the prototype chain? See closures and prototypes questions.

## How do hoisting and the temporal dead zone work? {mid}

### Short answer
Hoisting means declarations are registered in their scope before any code runs. `var` is hoisted and initialized to `undefined`. Function declarations are hoisted with their body. `let`, `const` and `class` are hoisted too, but stay uninitialized until the declaration line, and reading them before that throws a `ReferenceError`. That gap is the temporal dead zone (TDZ).

### Deep dive
Nothing is physically moved. During the creation phase of a context, the engine finds all declarations and creates bindings. The difference is the initial state of the binding.

```js
console.log(a); // undefined
var a = 1;

console.log(typeof b); // ReferenceError (TDZ), typeof does not save you
let b = 2;

sayHi(); // works
function sayHi() { console.log("hi"); }

hello(); // TypeError: hello is not a function
var hello = function () {};
```

The last case is a classic: `var hello` is hoisted as `undefined`, so calling it gives `TypeError`, not `ReferenceError`.

TDZ exists because `var` behavior caused many bugs (use before assignment silently gives `undefined`). Failing loudly is safer. It also makes `const` meaningful: a `const` can never be seen in an uninitialized state by correct code.

TDZ is based on **time**, not position in the file. This is fine:

```js
function f() { return x; }
let x = 5;
f(); // 5, because f runs after x is initialized
```

Default parameters also have a TDZ: `function g(a = b, b = 1) {}` throws when `g()` is called.

### Senior-level insight
- `let` in a loop creates a new binding per iteration. That is why closures in `for (let i...)` work but fail with `var`.
- A class declaration is in TDZ too, so you cannot use a class before its definition.
- Bundlers that turn ES modules into one scope can expose TDZ errors with circular imports.

### Follow-ups interviewers ask
- Why do closures in a `var` loop print the same number? See closures question.
- What does `typeof` do for undeclared variables vs TDZ variables? Undeclared returns `"undefined"`, TDZ throws.
- How do circular imports relate to TDZ? See modules question.

## What is a closure, and what is a stale closure bug? {mid}

### Short answer
A closure is a function together with a reference to the lexical environment where it was created. It keeps access to outer variables even after the outer function has returned. A stale closure bug happens when a function captured an old value of a variable and keeps using it after that value has changed in the real world, which is very common in React hooks.

### Deep dive
The function does not copy the values. It keeps a reference to the **environment**, so it sees updates to a variable if the same binding is changed. Closures are used for private state, factories, callbacks, memoization and partial application.

```js
function counter() {
  let n = 0;
  return { inc: () => ++n, get: () => n };
}
const c = counter();
c.inc(); c.inc();
console.log(c.get()); // 2
```

Classic loop bug:

```js
for (var i = 0; i < 3; i++) setTimeout(() => console.log(i)); // 3 3 3
for (let i = 0; i < 3; i++) setTimeout(() => console.log(i)); // 0 1 2
```

Stale closure in React:

```js
function Timer() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setCount(count + 1), 1000); // always sees count = 0
    return () => clearInterval(id);
  }, []);
}
```

Each render creates a new `count` binding. The effect with `[]` ran once, so its closure holds the first render's `count`. Fixes: `setCount(c => c + 1)`, put `count` in the dependency array, or keep the latest value in a `useRef`.

### Senior-level insight
- Closures keep the whole captured environment alive in some engines (V8 shares one context per scope), so one big variable can stay in memory because a small closure exists. This is a real leak source.
- The same stale problem happens with event listeners, debounced callbacks created once, and WebSocket handlers.
- The `react-hooks/exhaustive-deps` lint rule catches most of these. Do not silence it without a reason.

### Follow-ups interviewers ask
- How would you implement `once` or `memoize` using closures? See polyfills question.
- How can closures cause memory leaks? See memory question.
- How does `useRef` help avoid staleness?

## How does `this` work, and how do call, apply, bind and arrow functions affect it? {senior}

### Short answer
`this` is decided by **how a function is called**, not where it is defined. The rules, in order: `new`, explicit binding (`call`/`apply`/`bind`), method call (`obj.fn()`), then default (global object, or `undefined` in strict mode). Arrow functions have no own `this`; they take it from the enclosing scope and it can never be changed.

### Deep dive
```js
const user = {
  name: "Ana",
  hi() { return this.name; },
  later() { return () => this.name; },
};
user.hi();             // "Ana"
const f = user.hi;
f();                   // undefined (strict) or global.name; the receiver was lost
f.call({ name: "Bo" }); // "Bo"
user.later()();        // "Ana", arrow uses later's this
```

- `call(thisArg, a, b)` calls now with arguments listed.
- `apply(thisArg, [a, b])` calls now with an array.
- `bind(thisArg, a)` returns a new function with `this` fixed. Binding an already bound function does not change `this`.
- `new` creates a fresh object, links its prototype, runs the function with `this` as that object, and returns it (unless the function returns another object).

Because arrow functions capture `this` lexically, they are good for callbacks inside methods. They are bad as object methods or prototype methods (wrong `this`), and they cannot be used with `new`. They also have no `arguments` object.

Class methods are not bound automatically. Passing `this.handle` as a callback loses `this`. Fix with a class field arrow function, `bind` in the constructor, or an inline arrow.

### Senior-level insight
- Losing `this` happens when extracting a method: `const { hi } = user`, `setTimeout(user.hi)`, or passing a method to `.map`.
- In event handlers added with `addEventListener`, a normal function gets `this` as the element; an arrow does not.
- Class field arrows create one function per instance, which costs memory. For thousands of instances prefer prototype methods.

### Follow-ups interviewers ask
- Implement your own `bind`. See polyfills question.
- What is `this` at the top of an ES module? `undefined`.
- Why can't you `new` an arrow function? It has no `[[Construct]]` and no `prototype`.

## How does the prototype chain work, and what does `new` actually do? {senior}

### Short answer
Every object has an internal link, `[[Prototype]]`, to another object or `null`. When you read a property and it is not found on the object, the engine follows this link until it finds it or reaches `null`. `new F()` creates an object whose `[[Prototype]]` is `F.prototype`, runs `F` with `this` set to it, and returns it. `class` is mostly syntax over this system.

### Deep dive
`F.prototype` is a normal property on a function. `obj.__proto__` (or `Object.getPrototypeOf(obj)`) is the actual link. Reads walk the chain; writes go to the object itself (unless the inherited property is a setter or read-only).

What `new` does in four steps:

1. Create an empty object.
2. Set its `[[Prototype]]` to `F.prototype`.
3. Call `F` with `this` bound to the object.
4. If `F` returns an object, return that; otherwise return the new object.

```js
function myNew(F, ...args) {
  const obj = Object.create(F.prototype);
  const r = F.apply(obj, args);
  return r !== null && typeof r === "object" ? r : obj;
}

class Animal {
  constructor(n) { this.name = n; }
  speak() { return this.name + " makes a sound"; }
}
class Dog extends Animal {
  speak() { return super.speak() + ": woof"; }
}
const d = new Dog("Rex");
Object.getPrototypeOf(d) === Dog.prototype;           // true
Object.getPrototypeOf(Dog.prototype) === Animal.prototype; // true
```

Class details: class bodies are strict mode, class declarations have a TDZ, methods are non-enumerable, and calling a class without `new` throws. `#private` fields are truly private (not on the prototype chain, not visible to `Object.keys`). `extends` sets up two chains: instances and constructors (`Dog.__proto__ === Animal`).

### Senior-level insight
- Methods on the prototype are shared by all instances (memory efficient). Per-instance arrow fields are not.
- Do not change a prototype at runtime on hot objects (`Object.setPrototypeOf`): it can deoptimize code in V8.
- Use `Object.create(null)` for dictionary-like objects to avoid inherited keys like `toString`, or use `Map`.
- Prototype pollution (`__proto__` in merged user JSON) is a real security bug. Validate keys or use `Object.hasOwn` and safe merge functions.

### Follow-ups interviewers ask
- What is the difference between `hasOwnProperty`, `in` and `Object.hasOwn`?
- How would you implement inheritance without `class`?
- How does prototype pollution work and how do you prevent it?

## Explain the event loop. What is the difference between microtasks and macrotasks? {senior}

### Short answer
JavaScript runs on one thread. The event loop takes tasks from queues and runs each one to completion on the call stack. After each task (macrotask), the engine drains the whole microtask queue (promise callbacks, `queueMicrotask`) before moving on, and the browser may render. So microtasks always run before the next macrotask such as `setTimeout`.

### Deep dive
Macrotasks (tasks): script execution, `setTimeout`, `setInterval`, I/O callbacks, UI events, `MessageChannel`. Microtasks: `.then/.catch/.finally` callbacks, `await` continuations, `queueMicrotask`, `MutationObserver`.

One loop turn: run one macrotask, then run **all** microtasks (including new ones added while draining), then render if needed, then pick the next macrotask.

```js
console.log("1");
setTimeout(() => console.log("2"), 0);
Promise.resolve().then(() => console.log("3"));
(async () => { console.log("4"); await null; console.log("5"); })();
console.log("6");
// 1 4 6 3 5 2
```

Walk-through: sync code prints 1, 4, 6. The `await` continuation and the `.then` are microtasks, queued in order: 3 then 5. After the script task ends, microtasks run, then the timer task prints 2.

Node has extra phases (timers, poll, check for `setImmediate`) and `process.nextTick`, which runs before promise microtasks. A microtask that keeps queuing microtasks starves rendering and timers forever.

`setTimeout(fn, 0)` is not instant: there is a minimum delay (browsers clamp nested timers to about 4 ms), and it waits for the current task and microtasks.

### Senior-level insight
- Heavy CPU work in a callback blocks the loop. Use Web Workers, `worker_threads`, or chunk the work.
- Use microtasks for "run right after this sync code", macrotasks to let the browser paint in between.
- Interview ordering puzzles: always list sync first, then microtasks in queue order, then timers by delay and insertion order.

### Follow-ups interviewers ask
- What is the order of `nextTick`, promise and `setImmediate` in Node?
- How does `await` map to microtasks?
- How do you keep a UI responsive during a 2 second loop?

## How do Promise.all, allSettled, race and any differ, and how does promise chaining work? {senior}

### Short answer
`all` resolves with all results and rejects on the first rejection. `allSettled` waits for everything and never rejects; it gives `{status, value|reason}` for each. `race` settles with the first promise that settles, success or failure. `any` resolves with the first fulfilled promise and rejects with `AggregateError` only if all reject. In a chain, each `.then` returns a new promise, and returning a value or promise from a handler feeds the next step.

### Deep dive
| Method | Resolves when | Rejects when |
|---|---|---|
| `all` | all fulfil | first rejection |
| `allSettled` | all settle | never |
| `race` | first settles (fulfil) | first settles (reject) |
| `any` | first fulfils | all reject |

Chaining rules: `then(onFul, onRej)` returns a new promise. If the handler returns a value, the new promise fulfils with it. If it returns a promise, the new one follows it. If it throws, the new one rejects. A `.catch` that returns normally **recovers** the chain.

```js
fetchUser()
  .then(u => fetchOrders(u.id))   // returns a promise, chain waits
  .then(o => o.length)
  .catch(err => { log(err); return 0; }) // recovered
  .finally(() => hideSpinner());
```

Use cases: `all` for independent required data, `allSettled` for best-effort batches (send 10 emails and report failures), `race` for timeouts, `any` for the fastest mirror or fallback.

**Unhandled rejections**: a rejected promise with no handler by the end of the microtask drain triggers `unhandledrejection` in browsers. In Node 15+ it crashes the process by default. Always return or await promises, and add a global handler only for logging.

### Senior-level insight
- `Promise.all` does not cancel the other promises when one rejects. They keep running. Use `AbortController` for real cancellation.
- `race` with a timeout does not stop the slow operation either.
- A forgotten `return` inside `.then` is the most common chain bug: the next step gets `undefined` and runs too early.
- `new Promise(async (res) => ...)` is an anti-pattern: thrown errors inside are lost.

### Follow-ups interviewers ask
- Implement `Promise.all`. See polyfills question.
- How do you retry with backoff?
- What happens if you resolve a promise twice? Later calls are ignored.

## How do you handle errors in async/await and control concurrency? {senior}

### Short answer
Use `try/catch` around `await`, or `.catch` on the promise. Awaiting in a loop runs tasks one by one; `Promise.all` over a map runs them all at once. For real workloads you want a limit: process in a bounded pool so you do not overload a database or API.

### Deep dive
`await` turns a rejection into a thrown exception at that line, so `try/catch` works. Errors from a promise you never await are not caught.

```js
async function load(id) {
  try {
    return await fetchUser(id); // without await, catch would NOT catch rejection
  } catch (e) {
    if (e.name === "AbortError") throw e;
    return null;
  }
}
```

Note: `return promise` inside `try` without `await` skips the catch. That detail is a classic trap.

Sequential vs parallel:

```js
for (const id of ids) await work(id);         // slow, sequential
await Promise.all(ids.map(work));             // all at once, can be 10,000 calls
```

A simple concurrency limiter:

```js
async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}
```

This works because JavaScript is single threaded: `i++` is atomic between awaits.

### Senior-level insight
- `forEach(async ...)` does not wait. Use `for...of` or `Promise.all(map)`.
- Decide error policy: fail fast (`all`), collect (`allSettled`), or retry with exponential backoff and jitter.
- Always pair limits with timeouts and `AbortController`. Libraries like `p-limit` exist; know how they work.
- In Express (v4), a rejected async handler is not caught automatically; wrap it or use a helper.

### Follow-ups interviewers ask
- What is the difference between `return await` and `return` in try/catch?
- How do you cancel a fetch?
- How would you limit a queue to 5 parallel jobs with retries?

## How do equality and type coercion work in JavaScript? {mid}

### Short answer
`===` compares without conversion (same type and value). `==` converts types first using the abstract equality rules, which gives surprising results. Coercion happens in `+`, comparisons, `if` conditions, and template strings. Use `===` by default, and know the few rules that cause most bugs.

### Deep dive
Key rules for `==`:
- `null == undefined` is true, and they equal nothing else.
- If one side is a number and the other a string, the string becomes a number.
- A boolean becomes a number first (`true` -> 1).
- An object is converted to a primitive with `Symbol.toPrimitive`, then `valueOf`/`toString`.

```js
"5" == 5        // true
0 == ""         // true
null == 0       // false (null only equals undefined)
[] == false     // true  ([] -> "" -> 0)
NaN === NaN     // false; use Number.isNaN
Object.is(NaN, NaN) // true
Object.is(0, -0)    // false
"5" + 1 // "51"   (+ with a string concatenates)
"5" - 1 // 4      (- always numeric)
```

Falsy values: `false, 0, -0, 0n, "", null, undefined, NaN`. Everything else is truthy, including `"0"`, `[]` and `{}`.

`+` rule: if either operand (after conversion to primitive) is a string, it concatenates; otherwise it adds numbers. `typeof null` is `"object"`, a historic bug that stays for compatibility.

### Senior-level insight
- Use `??` instead of `||` for defaults when `0` or `""` are valid values.
- `==` is acceptable for `x == null` to check null or undefined together; many style guides allow only this.
- `Object.is` and `Number.isNaN` avoid the `NaN` traps; `Array.prototype.includes` uses SameValueZero (finds `NaN`), `indexOf` does not.
- Sorting numbers: default `sort()` compares strings, so `[10, 9, 1].sort()` gives `[1, 10, 9]`.

### Follow-ups interviewers ask
- What does `[] + {}` give and why?
- What is the difference between `||`, `??` and `?.`?
- How does `Symbol.toPrimitive` change coercion?

## How does memory management work in JavaScript, and what causes memory leaks? {senior}

### Short answer
Memory is managed automatically by a garbage collector. It frees objects that are no longer **reachable** from roots (globals, the stack, active closures). V8 uses a generational, mark-and-sweep collector. Leaks happen when you keep a reference to something you no longer need, so the collector cannot free it.

### Deep dive
Reference counting is not used by modern engines because it cannot handle cycles. Reachability can: two objects pointing to each other are freed if nothing from a root reaches them.

V8 splits the heap into a **young generation** (small, collected often by a fast copying "scavenger") and an **old generation** (collected by mark-sweep-compact, mostly with incremental and concurrent work to reduce pauses). Most objects die young, which makes this design fast.

Common leak sources:
- Unbounded caches or global arrays and maps (no eviction).
- Event listeners and timers never removed (`setInterval`, `addEventListener`).
- Closures that capture large objects.
- Detached DOM nodes still referenced from JS.
- Subscriptions in React effects without cleanup.

```js
const cache = new Map();
function get(key, load) {
  if (!cache.has(key)) cache.set(key, load(key)); // grows forever
  return cache.get(key);
}
// Fix: LRU with max size, or WeakMap keyed by objects
```

How to find leaks: Chrome DevTools heap snapshots (take two, compare, look at retained size and retainers), the Allocation timeline, and in Node `--inspect` plus `process.memoryUsage()`. A sawtooth heap graph is healthy; a staircase that never drops is a leak.

### Senior-level insight
- `WeakMap`/`WeakRef`/`FinalizationRegistry` help, but GC timing is not guaranteed, so never rely on them for program logic.
- In Node, a leak often shows as rising RSS and long GC pauses before an out-of-memory crash. The old space limit can be raised with `--max-old-space-size`, but that hides the bug.
- Memory pressure from large buffers lives outside the V8 heap (`ArrayBuffer`, `Buffer`), so heap snapshots may not show it all.

### Follow-ups interviewers ask
- What is the difference between WeakMap and Map?
- How would you debug a leak in a Node service in production?
- Why do closures sometimes keep more alive than expected?

## What are the differences between ES modules and CommonJS, including live bindings and cycles? {senior}

### Short answer
CommonJS (`require`) loads synchronously at runtime and exports a **copy of a value** through `module.exports`. ES modules (`import`) are static, parsed before running, loaded asynchronously, and export **live bindings**: the importer sees later updates. Because imports are static, bundlers can tree-shake.

### Deep dive
ESM has three phases: **construction** (find and parse all modules, build the graph), **instantiation** (allocate memory for exports and link imports to them, no values yet), and **evaluation** (run code, fill values). Imports are read-only views of the exporter's variable.

```js
// counter.mjs
export let count = 0;
export function inc() { count++; }
// main.mjs
import { count, inc } from "./counter.mjs";
inc();
console.log(count); // 1, live binding
```

With CommonJS, `const { count } = require("./counter")` copies the value at that time; later changes are not seen (unless you keep the object and read `obj.count`).

Cycles: in CJS, a module in a cycle gets the **partial** `module.exports` of the other (whatever was exported so far), so you may see `undefined`. In ESM, bindings exist from instantiation, so function declarations work across a cycle, but accessing a `let`/`const`/`class` before its module has evaluated throws a TDZ `ReferenceError`.

Other differences: ESM has top-level `await`, strict mode always, `import.meta.url` instead of `__dirname`, and `this` is `undefined` at the top. In Node, ESM is chosen by `.mjs` or `"type": "module"`. `import()` is dynamic and returns a promise (code splitting).

### Senior-level insight
- Mixed codebases are painful: `require` of an ESM file is limited in older Node versions; check your Node version's support.
- Default-export interop (`module.exports = fn` vs `export default`) is a frequent bug source in TypeScript builds.
- Break cycles by moving shared code to a third module; do not depend on evaluation order.

### Follow-ups interviewers ask
- Why is tree shaking easier with ESM?
- What does `import()` give you for performance?
- How do you handle `__dirname` in ESM?

## How do iterators, generators and async iterators work? {senior}

### Short answer
An iterator is an object with `next()` that returns `{ value, done }`. An iterable has a `[Symbol.iterator]()` method that returns an iterator; `for...of`, spread and destructuring use it. A generator (`function*`) is a function that can pause at `yield` and resume later, and it creates iterators easily. Async iterators use `Symbol.asyncIterator` and `for await...of` for streams of async data.

### Deep dive
Generators are lazy: code runs only when `next()` is called. `yield` pauses and can send a value out; `next(x)` sends a value in. Generators can also be used for infinite sequences without holding all items in memory.

```js
function* range(a, b) {
  for (let i = a; i < b; i++) yield i;
}
console.log([...range(0, 3)]); // [0, 1, 2]

async function* pages(url) {
  let next = url;
  while (next) {
    const res = await fetch(next).then(r => r.json());
    yield* res.items;
    next = res.nextUrl;
  }
}
for await (const item of pages("/api/items")) { /* process one by one */ }
```

Early exit: `break` in `for...of` calls the iterator's `return()`, so generators can run `finally` blocks and clean up (close files, connections). Node streams are async iterable, so `for await (const chunk of stream)` handles backpressure naturally, because the loop only pulls the next chunk when the body finishes.

Before async/await, libraries like `co` used generators plus promises to emulate it. Today `async/await` is built on similar pausing ideas.

### Senior-level insight
- Generators are good for lazy pipelines, pagination, tree traversal (`yield*`), and state machines.
- Iterators are consumed once; a generator object cannot be restarted.
- Async generators process items sequentially. For parallel work, combine with a concurrency pool.
- Redux-Saga is the best known production use of generators.

### Follow-ups interviewers ask
- What does `yield*` do?
- How do you read a large file line by line in Node?
- How do you make a custom class iterable?

## What are Proxy, Reflect, WeakMap, WeakRef and Symbol used for? {senior}

### Short answer
`Proxy` wraps an object and intercepts operations (get, set, has, delete) with traps; `Reflect` provides the default behavior for those operations. `WeakMap` holds entries keyed by objects without stopping them from being garbage collected. `WeakRef` holds a weak pointer to an object. `Symbol` is a unique primitive, used for hidden keys and protocols like `Symbol.iterator`.

### Deep dive
```js
const target = { name: "Ana" };
const p = new Proxy(target, {
  get(t, key, receiver) {
    console.log("read", String(key));
    return Reflect.get(t, key, receiver);
  },
  set(t, key, value, receiver) {
    if (key === "age" && typeof value !== "number") throw new TypeError("age must be number");
    return Reflect.set(t, key, value, receiver);
  },
});
p.name;      // logs read name
p.age = "x"; // TypeError
```

Using `Reflect` inside traps keeps correct `this`/receiver behavior and returns the proper boolean for `set`. Real uses: Vue 3 reactivity, validation, logging, API clients (dynamic methods), and mocks. The cost: proxies are slower than plain objects and are hard for the JIT to optimize.

`WeakMap` keys must be objects (or non-registered symbols), are not enumerable, and have no `size`. Use it for private data per object or caches tied to object lifetime (for example, memoizing results for a DOM node). When the key object is collected, the entry goes away.

`WeakRef` + `FinalizationRegistry` allow cache-like structures, but the spec says callbacks may run late or never.

`Symbol("id")` is always unique; `Symbol.for("id")` is shared in a global registry. Well-known symbols (`Symbol.iterator`, `Symbol.toPrimitive`, `Symbol.asyncIterator`) let objects customize built-in behavior. Symbol keys do not show up in `Object.keys` or `JSON.stringify`.

### Senior-level insight
- Do not use Proxy on hot paths. Measure first.
- `#private` fields are usually better than WeakMap for private state in modern code.
- Proxy invariants: a trap cannot lie about non-configurable properties; the engine throws.
- Proxies do not work with built-ins that need internal slots (for example `Map` methods called on a proxy of a Map throw), unless you bind methods to the target.

### Follow-ups interviewers ask
- How does Vue 3 reactivity use Proxy?
- Why can't a WeakMap be iterated?
- When would you use `Symbol.for`?

## What is the difference between shallow copy, deep copy and structuredClone, and why does immutability matter? {mid}

### Short answer
A shallow copy copies only the top level; nested objects are still shared. A deep copy duplicates everything nested. `structuredClone` is the built-in deep copy; it handles Dates, Maps, Sets, typed arrays and cycles, but not functions or class prototypes. Immutability means you create new values instead of changing old ones, which makes change detection and reasoning easy.

### Deep dive
```js
const a = { n: 1, inner: { x: 1 } };
const s1 = { ...a };               // shallow
const s2 = Object.assign({}, a);   // shallow
s1.inner.x = 99;                   // a.inner.x is 99 too

const d = structuredClone(a);      // deep
```

`JSON.parse(JSON.stringify(x))` is a lossy trick: it drops `undefined`, functions and symbols, turns Dates into strings, turns `NaN` into `null`, fails on cycles and BigInt, and loses Map/Set. `structuredClone` throws on functions and DOM nodes (`DataCloneError`), and class instances become plain objects.

`Object.freeze` is shallow and only protects at runtime (silently ignored in sloppy mode, throws in strict mode). For nested data, freeze recursively or use a library.

Why immutability: React and Redux detect changes by reference (`prev !== next`), so mutating state in place hides updates. It also gives safe sharing across components, easy undo/redo, and avoids bugs where a function changes its input. Updating nested state immutably:

```js
const next = { ...state, user: { ...state.user, name: "Bo" } };
```

Structural sharing: only the changed path is copied, the rest is reused. Immer gives a mutable-looking API with immutable output using Proxies.

### Senior-level insight
- A deep clone on every update is expensive for big objects. Prefer structural sharing.
- Array methods `toSorted`, `toReversed`, `with` are non-mutating versions of `sort`, `reverse` and index assignment. Check your runtime support.
- `const` does not mean immutable; it only prevents rebinding.

### Follow-ups interviewers ask
- How does React decide to re-render using references?
- What does `Object.freeze` not protect?
- How does Immer work?

## How would you implement debounce, throttle, currying, memoize and a Promise polyfill? {senior}

### Short answer
These are all closure exercises. Debounce delays a call until input stops for N ms; throttle allows at most one call per N ms. Currying turns `f(a, b, c)` into `f(a)(b)(c)`. Memoize caches results by arguments. A Promise polyfill is a small state machine (pending, fulfilled, rejected) with a queue of callbacks scheduled as microtasks.

### Deep dive
```js
function debounce(fn, ms) {
  let t;
  return function (...args) {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), ms);
  };
}

function throttle(fn, ms) {
  let last = 0;
  return function (...args) {
    const now = Date.now();
    if (now - last >= ms) { last = now; fn.apply(this, args); }
  };
}

const curry = fn => function c(...a) {
  return a.length >= fn.length ? fn(...a) : (...b) => c(...a, ...b);
};

function memoize(fn) {
  const cache = new Map();
  return (...args) => {
    const k = JSON.stringify(args);
    if (!cache.has(k)) cache.set(k, fn(...args));
    return cache.get(k);
  };
}
```

Use debounce for search boxes and resize end; throttle for scroll and mouse move. Production versions add leading/trailing options and `cancel()`.

Promise polyfill core: keep `state`, `value`, and an array of handlers. `then` returns a new promise; handlers are run asynchronously with `queueMicrotask`; if a handler returns a thenable, resolve by following it. `Promise.all` is a counter: resolve when `count === n`, reject on the first error, and keep results by index (not by arrival order).

### Senior-level insight
- Memoize by `JSON.stringify` breaks with functions, cycles and key order. Use a nested Map or a custom key function, and bound the cache size.
- Memoize caches errors/promises too: caching a rejected promise forever is a bug.
- Debounce with `this` and `cancel` support is what interviewers check; also note a trailing debounce never fires if events never pause.
- In React, create the debounced function once (`useMemo`/`useRef`), otherwise each render makes a new timer.

### Follow-ups interviewers ask
- What is the difference between debounce and throttle in a search box vs scroll?
- How would you add leading-edge execution?
- Why must Promise callbacks be async even when already resolved?

## How does the V8 engine run JavaScript: JIT, hidden classes and inline caches? {staff}

### Short answer
V8 parses code to bytecode and runs it in an interpreter (Ignition). Hot functions are compiled to optimized machine code by the optimizing compiler (TurboFan), using type feedback collected while running. Hidden classes (shapes/maps) describe object layout, and inline caches remember those shapes so property access becomes fast. If assumptions break, the engine deoptimizes.

### Deep dive
Pipeline: source -> parser -> AST -> Ignition bytecode -> (hot code) -> TurboFan optimized code. V8 also has mid-tier compilers (Sparkplug, and in newer versions Maglev) between them. The exact tiers change across versions, so describe the idea, not exact names, unless sure.

**Hidden classes**: objects with the same properties added in the same order share a hidden class. A property read becomes "check shape, then load at fixed offset" instead of a dictionary lookup. **Inline caches** store the shape seen at each access site: monomorphic (one shape) is fastest, polymorphic (a few) is okay, megamorphic (many) is slow.

```js
function Point(x, y) { this.x = x; this.y = y; }   // same shape, good
const a = new Point(1, 2);

const o1 = { x: 1, y: 2 };
const o2 = { y: 2, x: 1 };  // different order = different shape
```

Things that cause **deoptimization**: changing types a function was optimized for (a number argument suddenly becomes a string), adding or deleting properties after creation (`delete obj.x` can switch to slow dictionary mode), holes in arrays, and mixing element kinds (SMI ints -> doubles -> generic).

Practical rules: initialize all properties in the constructor in the same order, keep function argument types stable, avoid `delete`, use arrays of one element type, and avoid changing prototypes later.

### Senior-level insight
- Do not micro-optimize without a profiler. Use Chrome DevTools Performance, `node --prof` or `--cpu-prof`, and look at real hotspots.
- Algorithmic cost and I/O almost always matter more than shape tricks.
- Know that other engines (SpiderMonkey, JavaScriptCore) have similar ideas with different names.

### Follow-ups interviewers ask
- What is the difference between a monomorphic and megamorphic call site?
- Why is `delete` discouraged on hot objects?
- How does GC interact with JIT-compiled code? See memory question.
