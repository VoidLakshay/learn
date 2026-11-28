---
id: react-core
title: React Core & Hooks
group: Frontend
icon: ⚛️
summary: Rendering model, JSX, state, effects, refs, memoization, context, keys, forms, error boundaries and composition patterns.
---

## What happens when a React component "renders"? What is the difference between the render phase and the commit phase, and what triggers a re-render? {mid}

### Short answer
Rendering means React calls your component function to get a description of the UI (React elements). The render phase is pure calculation and can be paused or thrown away. The commit phase applies the changes to the DOM and runs effects. A re-render is triggered by a state update, a parent re-rendering, or a context value change.

### Deep dive
There are three steps: trigger, render, commit.

- **Trigger:** the first render (`createRoot().render`), or a state setter call (`setState`, `dispatch`).
- **Render phase:** React calls your component, then compares the new element tree with the previous one (reconciliation). No DOM is touched. This phase must be pure: same props, state and context give the same output. In StrictMode React calls it twice to help find impurities.
- **Commit phase:** React mutates the DOM, updates refs, then runs layout effects (`useLayoutEffect`) synchronously. The browser paints. Then `useEffect` callbacks run.

A component re-renders when its own state changes, when its parent re-renders (even if props are the same, unless wrapped in `React.memo`), or when a context it reads changes. Props changing is not a trigger by itself. The parent re-render is the trigger, and the new props just come along.

Important: "render" does not mean "DOM update". A component can render many times and React may change zero DOM nodes, because the diff shows nothing changed.

```jsx
function Parent() {
  const [n, setN] = useState(0);
  return (
    <>
      <button onClick={() => setN(n + 1)}>{n}</button>
      <Child /> {/* re-renders every click, no props needed */}
    </>
  );
}
```

### Senior-level insight
- Many people say "React re-renders when props change". That is wrong and interviewers listen for it.
- Re-rendering is usually cheap. The real cost is expensive render work or huge subtrees, so measure with the Profiler before optimizing.
- Side effects (fetching, mutating variables, subscriptions) never belong in the render body.

### Follow-ups interviewers ask
- Why does StrictMode double-render? See the effects question and purity above.
- How do I stop a child re-rendering? `React.memo`, or move state down (see performance section).
- When do effects run relative to paint? `useLayoutEffect` before paint, `useEffect` after.

## What does JSX compile to, and why does it matter? {mid}

### Short answer
JSX is syntax sugar. A compiler (Babel, TypeScript, SWC) turns `<div className="a">hi</div>` into a function call that creates a plain object called a React element. It is not HTML and not a template. It is just JavaScript.

### Deep dive
With the modern automatic runtime (React 17+), JSX compiles to calls to `jsx` / `jsxs` imported from `react/jsx-runtime`. The old runtime used `React.createElement`, which is why older code needed `import React` in every file.

```jsx
// Source
const el = <Button size="lg" onClick={go}>Save</Button>;

// Compiled (automatic runtime)
import { jsx as _jsx } from "react/jsx-runtime";
const el = _jsx(Button, { size: "lg", onClick: go, children: "Save" });

// Result is a plain object, roughly:
// { $$typeof: Symbol(react.element), type: Button, props: {...}, key: null, ref: null }
```

Things that follow from this:

- Lowercase tag (`div`) becomes a string type (a host element). Capitalized (`Button`) becomes a reference to a function or class. This is why component names must start with a capital letter.
- `key` and `ref` are special and are pulled out of props (in React 19, `ref` can be passed as a normal prop to function components).
- Elements are cheap, immutable descriptions. Creating them is not "rendering to the DOM".
- `{expr}` accepts any JavaScript expression, not statements. So you use ternaries, `&&`, and `.map` instead of `if` and `for`.
- JSX escapes strings by default, which protects against XSS. `dangerouslySetInnerHTML` bypasses it.

### Senior-level insight
- A classic bug: `{count && <List />}` renders `0` when count is 0. Use `count > 0 && ...`.
- Because elements are objects, you can store them in variables, pass them as props (`icon={<Icon />}`) and return them from functions. This is the base of composition patterns.
- Creating an element inside a component each render is not expensive by itself. The identity of the element type matters: defining a component inside another component creates a new type every render, so React unmounts and remounts it and state is lost.

### Follow-ups interviewers ask
- Why is defining a component inside a component bad? New type each render, remount, lost state.
- What is the `$$typeof` field for? It helps block injected JSON from being treated as an element.
- Difference between an element and a component instance? Element is a description, instance is managed by React internally.

## What is the difference between props and state, and why must state be treated as immutable? {mid}

### Short answer
Props are inputs passed from a parent and are read-only for the child. State is memory owned by the component and changes over time. State must be updated by creating new values, because React detects changes with `Object.is` comparison, and mutating in place gives the same reference so React sees no change.

### Deep dive
Props flow down, and a child asks for changes by calling a function the parent passed (callbacks). State lives in the nearest component that needs it, and if two siblings need it, you lift it up to the common parent.

When you call `setState(next)`, React compares `next` with the current value using `Object.is`. If equal, it bails out and does not re-render (mostly). If you mutate an object and pass the same reference, nothing happens on screen, or worse, it updates only sometimes.

```jsx
const [user, setUser] = useState({ name: "Ann", tags: ["a"] });

// Wrong: same reference, React may skip the update
user.name = "Bob";
setUser(user);

// Right: new object, copy what is unchanged
setUser({ ...user, name: "Bob" });
setUser(u => ({ ...u, tags: [...u.tags, "b"] }));
```

Why immutability is worth it:
- Cheap change detection (reference check instead of deep compare). This is what makes `React.memo`, `useMemo` and dependency arrays work.
- Predictable updates, time-travel debugging, safe concurrent rendering where React may render the same state multiple times.
- No hidden shared mutation between old and new renders.

For deeply nested state, use Immer (`produce`, or `useImmerReducer`) or flatten the state shape.

### Senior-level insight
- Do not copy props into state (`useState(props.value)`) unless you really want an initial value. The state will not follow later prop changes. This is a very common bug.
- Derive values during render instead of storing them: `const fullName = first + " " + last` needs no state and no effect.
- Shallow copy is only one level deep. Mutating a nested object inside a copied parent still breaks memoized children.

### Follow-ups interviewers ask
- How do you reset state when a prop changes? Use a `key` on the component.
- What is "derived state" and why avoid it? See above, compute in render.
- Does `Object.is` treat `NaN` and `+0/-0` differently from `===`? Yes, slightly.

## How does useState batching work, and when do you need the functional update form? {mid}

### Short answer
React batches multiple state updates in the same event into one re-render. The state variable inside a render is a snapshot and does not change until the next render. So if the new value depends on the previous one, use `setState(prev => ...)`, otherwise several calls in a row will all use the same stale value.

### Deep dive
Each render has its own fixed values of props and state. Calling a setter does not change the variable in the running function. It schedules a re-render with the new value.

```jsx
function Counter() {
  const [n, setN] = useState(0);
  function addThree() {
    setN(n + 1);
    setN(n + 1);
    setN(n + 1);   // result: 1, because n is 0 in all three
  }
  function addThreeRight() {
    setN(p => p + 1);
    setN(p => p + 1);
    setN(p => p + 1); // result: 3, updater functions are queued
  }
}
```

Updater functions are put in a queue and React runs them in order during the next render. They must be pure.

Batching changes by version:
- React 17: batched only inside React event handlers. Updates in `setTimeout`, promises or native handlers each caused a separate render.
- React 18 with `createRoot`: automatic batching everywhere (timeouts, promises, native events).
- To force a synchronous flush for one update, use `flushSync` from `react-dom` (rare, for example to read the DOM right after).

Other details:
- Lazy initial state: `useState(() => expensive())` runs the function only on the first render. `useState(expensive())` runs it every render and throws the result away.
- Setting the same value (by `Object.is`) bails out, though React may still call the component once more before bailing.

### Senior-level insight
- If you find yourself needing the "latest" value inside an async callback, use the updater form or a ref, not the closure variable.
- Do not read state right after setting it and expect the new value. Compute the next value in a local variable if you need it.
- With many related fields that change together, `useReducer` is clearer than many functional updates.

### Follow-ups interviewers ask
- Why did my interval counter stick at 1? Stale closure, see stale closure question.
- What does `flushSync` do and when is it used? Forces synchronous render, rarely needed.
- What changed in automatic batching in React 18? Batching outside event handlers.

## How does useEffect work? Explain dependencies, cleanup, and why effects run twice in StrictMode. {senior}

### Short answer
`useEffect` lets a component synchronize with something outside React (network, subscription, DOM API, timers). It runs after the commit and paint. The dependency array says when to re-synchronize, and the cleanup function undoes the previous run. In development StrictMode mounts, unmounts and mounts again on purpose, to check that your cleanup is correct.

### Deep dive
Think of an effect as "start synchronizing" with a matching "stop synchronizing", not as a lifecycle method.

- **No array:** runs after every render.
- **`[]`:** runs on mount, cleanup on unmount.
- **`[a, b]`:** runs on mount and whenever `a` or `b` change (compared with `Object.is`). Before each re-run, React runs the previous cleanup.

The dependency list is not a choice. It must list every reactive value (props, state, anything derived from them) that the effect reads. The `react-hooks/exhaustive-deps` lint rule enforces this. If it is annoying, the fix is to change the code, not to silence the rule.

```jsx
useEffect(() => {
  const ctrl = new AbortController();
  fetch(`/api/users/${id}`, { signal: ctrl.signal })
    .then(r => r.json())
    .then(setUser)
    .catch(e => { if (e.name !== "AbortError") setError(e); });
  return () => ctrl.abort();   // cleanup: ignore stale response
}, [id]);
```

StrictMode (development only) does a simulated unmount and remount after the first mount. If your effect has no proper cleanup, you see double fetches, double subscriptions or duplicate analytics. That is a feature: it surfaces bugs that real cases cause too, such as fast navigation, Fast Refresh, or future features like reusable state with Offscreen/Activity. The fix is cleanup, not removing StrictMode.

### Senior-level insight
- Race conditions: without abort or an `ignore` flag, a slow earlier response can overwrite a newer one.
- Objects and functions created in render have a new identity each time, so putting them in deps re-runs the effect every render. Move them inside the effect, outside the component, or memoize.
- Do not use an effect for things that are caused by an event. That belongs in the event handler.
- `useEffect` runs after paint, so reading layout and then changing it causes a flicker. Use `useLayoutEffect` in that case.

### Follow-ups interviewers ask
- When do you use `useLayoutEffect`? Measure DOM before paint, see above.
- Why not fetch in effects? Waterfalls, races, no caching. Use a data library or framework loader.
- What is `useEffectEvent`? Lets an effect read the latest values without them being dependencies (stable in recent React versions, check your version).

## When should you NOT use an effect? Explain effects vs event handlers and "you might not need an effect". {senior}

### Short answer
Effects are for synchronizing with external systems. If you are only transforming data for rendering, or reacting to a user action, you do not need one. Derive values during render, put user-caused logic in event handlers, and reset state with a `key`. Extra effects add extra renders and bugs.

### Deep dive
Common cases where an effect is the wrong tool:

1. **Derived data.** Filtering a list from props and a search string: compute it in render. Store nothing.
2. **Expensive derived data.** Use `useMemo` if it is really expensive, still no effect.
3. **Resetting state when a prop changes.** Pass `key={userId}` to the component, so React creates a fresh instance.
4. **User actions.** "After the user clicks Buy, send a POST and show a toast" is an event handler. The effect version cannot tell why something changed, and can fire when it should not (for example after remount).
5. **Chains of effects** that each set state to trigger the next one. Move the logic into one handler or calculate it in one place.
6. **Notifying the parent** of a state change via an effect. Call the parent's callback in the same event handler that changes the state.

```jsx
// Bad: extra render, flicker, and state can be out of sync
const [visible, setVisible] = useState([]);
useEffect(() => setVisible(items.filter(i => i.name.includes(q))), [items, q]);

// Good
const visible = items.filter(i => i.name.includes(q));
```

Good uses of effects: connecting a WebSocket, subscribing to a browser API (or better `useSyncExternalStore`), setting up an observer, syncing a third-party widget, analytics on "component displayed".

### Senior-level insight
- The test: "Why does this code run?" If the answer is "because the component appeared on screen", it is an effect. If it is "because the user did something", it is a handler.
- For external stores use `useSyncExternalStore`, not an effect plus state. It avoids tearing in concurrent rendering.
- For data fetching, prefer TanStack Query, SWR, router loaders, or Server Components. Hand-written fetch effects miss caching, dedupe and retries.

### Follow-ups interviewers ask
- How do you reset a form when the selected item changes? `key`.
- What is `useSyncExternalStore` for? Safe subscription to external stores.
- Is `useEffect` for analytics fine? Yes, it is a sync with an external system.

## How do useRef and refs work, and how are they different from state? {mid}

### Short answer
`useRef` returns a stable object `{ current }` that lives for the whole life of the component. Changing `ref.current` does not cause a re-render. Use it for DOM nodes and for mutable values that are not part of what is shown on screen, such as timer IDs or the previous value.

### Deep dive
Differences from state:

| | State | Ref |
|---|---|---|
| Change triggers render | Yes | No |
| Value in render | Snapshot | Mutable box |
| Safe to read in render | Yes | Avoid (not tracked) |

Common uses:
- **DOM access:** `<input ref={inputRef} />`, then `inputRef.current.focus()`. React sets `current` at commit time, so it is `null` during the first render.
- **Instance variables:** interval IDs, a WebSocket, an `AbortController`, "is mounted" flags.
- **Latest value for callbacks:** store the newest callback in a ref to avoid re-subscribing (the "latest ref" pattern).
- **Previous value:** update the ref in an effect after render.

```jsx
function useInterval(cb, ms) {
  const saved = useRef(cb);
  useEffect(() => { saved.current = cb; });          // always latest
  useEffect(() => {
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}
```

Callback refs (`ref={node => ...}`) run when a node attaches and detaches, useful when you need to react to a node appearing. In React 19 a ref callback can return a cleanup function, and function components receive `ref` as a normal prop, so `forwardRef` is no longer needed in new code. `useImperativeHandle` exposes a limited API to a parent instead of the raw DOM node.

### Senior-level insight
- Do not write to or read from `ref.current` during render (except for lazy init). It breaks purity and concurrent rendering.
- If the UI must change when a value changes, it is state, not a ref.
- Reaching for refs to control child components imperatively usually means the design should be changed to props.

### Follow-ups interviewers ask
- Why is `ref.current` null in render? Not attached until commit.
- How do you forward a ref to a child? `forwardRef` (older) or `ref` prop in 19.
- Can a ref hold a previous value? Yes, update in effect.

## When do useMemo and useCallback help, and when do they hurt? {senior}

### Short answer
They cache a value or a function between renders so its identity stays the same while dependencies do not change. They help in two cases: skipping really expensive calculations, and keeping a stable reference for a `memo`-ed child, an effect dependency, or a context value. Used everywhere "just in case", they add cost, noise and bugs without benefit.

### Deep dive
`useMemo(fn, deps)` stores the result. `useCallback(fn, deps)` is the same as `useMemo(() => fn, deps)`.

They help when:
- A calculation is measurably slow (sorting or filtering thousands of items, heavy parsing). Check with `console.time` or the Profiler.
- You pass a prop to a child wrapped in `React.memo`. A new object or function each render breaks the memo.
- A value is a dependency of `useEffect`, `useMemo` or another hook, and a new identity would re-run it.
- You build a context value object (see context question).

They hurt when:
- The child is not memoized. The stable reference buys nothing and you still pay for deps comparison and memory.
- The calculation is cheap. Memoizing `a + b` costs more than computing it.
- Dependencies change almost every render, so the cache never hits.
- Wrong deps cause stale values, a hard bug class.

```jsx
const rows = useMemo(
  () => data.filter(r => r.name.includes(q)).sort(byDate),
  [data, q]
);
const onSelect = useCallback(id => setSelected(id), []);
<Table rows={rows} onSelect={onSelect} />   // Table is React.memo
```

The cache is a performance hint, not a guarantee. React may drop it (for example during development or in future features), so correctness must never depend on it.

### Senior-level insight
- Fix the structure first: move state down, split components, pass children. These remove the need for memoization.
- React Compiler (React 19 era, opt-in) auto-memoizes components and hooks at build time, so manual `useMemo`/`useCallback` becomes less needed. Mention that you would check whether the project uses it.
- A memo wrapper plus one unstable prop (such as inline object `style={{}}`) makes the memo useless. Check all props.

### Follow-ups interviewers ask
- How do you prove memoization helped? React Profiler, compare commits.
- What does React Compiler do? Automatic memoization, see performance section.
- `useMemo` vs `React.memo`? Value vs component.

## When would you use useReducer instead of useState? {mid}

### Short answer
Use `useReducer` when state has several related fields, when the next state depends on complex rules, or when many different actions update it. It moves the update logic into one pure function, which is easier to test and reason about than many scattered `setState` calls.

### Deep dive
A reducer is `(state, action) => newState`. You describe what happened (`dispatch({ type: "added", item })`) and the reducer decides how state changes.

```jsx
function cartReducer(state, action) {
  switch (action.type) {
    case "add": {
      const found = state.items.find(i => i.id === action.id);
      return found
        ? { ...state, items: state.items.map(i =>
            i.id === action.id ? { ...i, qty: i.qty + 1 } : i) }
        : { ...state, items: [...state.items, { id: action.id, qty: 1 }] };
    }
    case "clear":
      return { ...state, items: [] };
    default:
      throw new Error("Unknown action " + action.type);
  }
}
const [state, dispatch] = useReducer(cartReducer, { items: [] });
```

Benefits:
- All transitions in one place, easy to unit test without React.
- `dispatch` has a stable identity, so you can pass it down or put it in effect deps without issues.
- Modeling state machines (idle, loading, success, error) avoids impossible combinations such as `loading && error`.
- With context, you can expose `dispatch` separately from `state` so components that only dispatch do not re-render on state change.

Use `useState` for independent simple values (a toggle, an input). Do not use a reducer just because it feels more "enterprise".

### Senior-level insight
- Reducers must be pure: no fetch, no random, no Date inside. In StrictMode React calls them twice to catch this.
- Use discriminated union action types in TypeScript so the compiler checks each case.
- If the same logic is needed app-wide with devtools and middleware, that is where Redux Toolkit or Zustand enter.

### Follow-ups interviewers ask
- Why is `dispatch` stable? React guarantees it.
- How to combine with Context? Two contexts, one for state, one for dispatch.
- How to do async with reducers? Do the async in handlers/effects, then dispatch results.

## How does Context work, and what is its re-render problem? How do you fix it? {senior}

### Short answer
Context lets a provider pass a value to any descendant without prop drilling. The problem is that every component that calls `useContext(X)` re-renders whenever the provider's value changes (by `Object.is`), even if it only uses a small part of the value. There is no built-in selector. The fix is to split contexts, memoize the value, or use a store with selectors.

### Deep dive
When the provider re-renders with a new `value`, React walks the tree and marks all consumers of that context to re-render. Components in between do not need to re-render, but consumers do, and `React.memo` does not stop a context update from reaching a consumer.

The most common mistake:

```jsx
function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState("light");
  // new object every render, so ALL consumers re-render
  return <Ctx.Provider value={{ user, setUser, theme, setTheme }}>{children}</Ctx.Provider>;
}
```

Fixes, from simple to heavier:
1. **Memoize the value:** `useMemo(() => ({...}), [user, theme])`. This stops renders caused only by the provider's parent re-rendering.
2. **Split by concern and by change frequency:** `UserContext`, `ThemeContext`. Split state and dispatch: `StateContext` and `DispatchContext`.
3. **Pass `children`:** the provider's own state change does not re-render `children` elements passed from above, because the element identity is the same.
4. **Use a store with selectors:** Zustand, Redux, Jotai, or `use-context-selector`. Components subscribe to a slice and re-render only when that slice changes (via `useSyncExternalStore`).

### Senior-level insight
- Context is dependency injection, not a state manager. It is good for low-frequency data: theme, locale, auth user, feature flags. It is poor for fast-changing state such as form input or mouse position.
- Default value only applies when there is no provider above. Throw an error in your custom `useX` hook if the context is missing, to catch mistakes early.
- In React 19 you can write `<Ctx value={...}>` instead of `<Ctx.Provider>`, and read context conditionally with `use(Ctx)`.

### Follow-ups interviewers ask
- Why doesn't `React.memo` block context updates? Consumers subscribe directly.
- Context vs Redux? See state management question in the performance section.
- How to avoid a provider "pyramid"? Compose providers in one component.

## What is a custom hook, and how do you design a good one? {mid}

### Short answer
A custom hook is a function whose name starts with `use` and which calls other hooks. It lets you share stateful logic between components without sharing state itself. Each call gets its own independent state. A good hook has a small clear API, hides details, and cleans up after itself.

### Deep dive
Hooks work because React tracks them by call order inside a component. This gives the Rules of Hooks: call hooks only at the top level (not in loops, conditions or nested functions) and only from components or other hooks. Custom hooks follow the same rules, and the `use` prefix lets the linter check them.

```jsx
function useDebouncedValue(value, ms = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

function Search() {
  const [q, setQ] = useState("");
  const dq = useDebouncedValue(q);
  // fetch using dq
}
```

Design guidelines:
- One job per hook (`useOnlineStatus`, `useLocalStorage`, `useMediaQuery`).
- Return a stable, minimal shape: a value, a tuple, or an object. Keep function identities stable with `useCallback` when consumers may put them in deps.
- Accept options as an object so you can add fields without breaking callers.
- Handle cleanup and race conditions inside the hook.
- Make it SSR-safe: do not read `window` during render. Use `useSyncExternalStore` for browser subscriptions.

### Senior-level insight
- Do not create wrapper hooks for lifecycle only, like `useMount`. They hide the real dependencies and fight the model.
- Hooks share logic, not state. If two components need the same state, lift it up or use context or a store.
- Test hooks with `renderHook` from React Testing Library.
- Custom hooks that return many things often hide a component that should be split.

### Follow-ups interviewers ask
- Why can't hooks be in conditions? Order-based tracking.
- How would you write `useLocalStorage` safely for SSR? `useSyncExternalStore` or read in effect.
- How do you test a hook? `renderHook` and `act`.

## Why do keys matter in lists, and what bugs come from bad keys? {mid}

### Short answer
A `key` tells React which item is which between renders, so it can keep, move or remove the right component instance. Keys must be stable and unique among siblings. Using the array index as key on a list that can reorder, insert or delete causes wrong state to stick to wrong items.

### Deep dive
During reconciliation, React matches children of the same parent by key, then by position and type if there is no key. If the key and type match, the instance is reused (with its state and DOM). If not, it is destroyed and a new one is created.

Index keys fail like this: a list of inputs, each with its own local state. You delete the first item. Items shift, so the index 0 now belongs to what used to be item 1, but the component at index 0 keeps item 0's input state. You see the wrong text in the wrong row.

```jsx
// Bad if list can change order or length
items.map((item, i) => <Row key={i} item={item} />)

// Good: stable ID from data
items.map(item => <Row key={item.id} item={item} />)
```

Rules:
- Use IDs from your data. If none exist, generate them once when the item is created (`crypto.randomUUID()`), not during render.
- Never use `Math.random()` as key. A new key each render means remount of every row each time: slow and loses focus and state.
- Index is acceptable only for static lists that never reorder or change.
- Keys are only unique among siblings, not globally. Keys are not passed as a prop.

Trick: changing a component's `key` deliberately forces a remount, which is the clean way to reset all its state.

### Senior-level insight
- Wrong keys can cause bugs that look like state bugs: stale inputs, animations playing on the wrong row, lost focus.
- Fragments in lists need keys too: `<Fragment key={id}>`, short syntax `<>` does not accept key.
- Performance: stable keys let React move DOM nodes instead of recreate them.

### Follow-ups interviewers ask
- How do you reset a component's state from outside? Change `key`.
- Are keys needed for a static list? Not strictly, but no harm.
- What does React do with duplicate keys? Warns, and behavior is undefined.

## What is the difference between controlled and uncontrolled components? How do you handle forms at scale? {senior}

### Short answer
A controlled input has its value held in React state and updated by `onChange`. An uncontrolled input keeps its value in the DOM and you read it with a ref or `FormData` when needed. For small forms controlled is simple. For large forms, re-rendering on every keystroke gets costly, so use uncontrolled inputs through a library such as React Hook Form, plus schema validation.

### Deep dive
Controlled:

```jsx
const [email, setEmail] = useState("");
<input value={email} onChange={e => setEmail(e.target.value)} />
```

React is the single source of truth. You can validate, format and disable submit on each change. Cost: every keystroke re-renders the component that owns the state.

Uncontrolled:

```jsx
<form onSubmit={e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.currentTarget));
  save(data);
}}>
  <input name="email" defaultValue="" />
</form>
```

The DOM keeps the value, so there are no re-renders while typing. Use `defaultValue`, not `value`. A file input is always uncontrolled.

Forms at scale (dozens of fields, dynamic arrays, wizards):
- **React Hook Form:** registers uncontrolled inputs through refs, so typing does not re-render the form. Subscribe only to what you need (`watch`, `useWatch`, `formState`).
- **Schema validation:** Zod (or Yup) as the single source for types and rules, shared with the server, via a resolver.
- **Field-level components:** each field isolated so one change re-renders one field.
- **React 19 form features:** `<form action={fn}>`, `useActionState`, `useFormStatus`, `useOptimistic`, which work well with server actions.
- Always validate again on the server. Client validation is only for UX.

### Senior-level insight
- Switching an input between `value={undefined}` and a string makes React warn that it changes from uncontrolled to controlled. Initialize with `""`.
- Do accessibility: labels, `aria-invalid`, error messages tied with `aria-describedby`, and focus the first error.
- Consider what you store: raw input strings in state, and parse to numbers or dates at submit.

### Follow-ups interviewers ask
- Why is React Hook Form fast? Uncontrolled via refs.
- How to handle dynamic field arrays? `useFieldArray` with stable IDs as keys.
- How do you handle server-side errors? Map them to fields with `setError`.

## What are error boundaries and portals, and what are their limits? {senior}

### Short answer
An error boundary is a class component that catches errors thrown while rendering its child tree and shows a fallback UI instead of crashing the whole app. A portal renders children into a different DOM node (such as `document.body`) while keeping them in the same React tree, which is how modals and tooltips escape `overflow` and `z-index` problems.

### Deep dive
**Error boundaries** use `static getDerivedStateFromError` (to switch to fallback) and `componentDidCatch` (to log). There is still no hook version, so people use a class or the `react-error-boundary` library.

```jsx
class Boundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { report(error, info.componentStack); }
  render() {
    return this.state.error ? <Fallback /> : this.props.children;
  }
}
```

What they catch: errors in render, lifecycle methods and constructors of descendants. What they do **not** catch: errors in event handlers, async code (promises, `setTimeout`), SSR, and errors in the boundary itself. For handlers, use try/catch. A trick is to throw in a `setState` callback so the boundary sees it. Put boundaries at several levels: one around the app, and others around widgets or routes so one broken part does not take the page down. Add a "retry" that resets the boundary. In React 19 there are also `onCaughtError` and `onUncaughtError` options on `createRoot` for central reporting.

**Portals:** `createPortal(children, domNode)`. The DOM location is different, but the React tree is the same. So context works, and events bubble through the React tree to React parents, not the DOM parents.

```jsx
function Modal({ children }) {
  return createPortal(<div role="dialog">{children}</div>, document.body);
}
```

### Senior-level insight
- Log boundary errors to a service (Sentry) with the component stack. A boundary without reporting hides production bugs.
- Portal modals need focus trapping, `Escape` to close, `aria-modal`, and restoring focus. The native `<dialog>` element helps.
- With Suspense and data libraries, errors thrown from fetches are caught by boundaries too, so pair `Suspense` with an error boundary.

### Follow-ups interviewers ask
- Why do event handler errors skip boundaries? They are not part of render.
- Do events bubble through portals? Yes, through the React tree.
- How do you reset a boundary after an error? Change a `resetKey` or call a reset function.

## What are the main component composition patterns: compound components, render props, and HOCs? When would you use each? {senior}

### Short answer
They are ways to share behavior and build flexible APIs. Compound components give a group of components that share implicit state (like `<Tabs>`, `<Tabs.Tab>`). Render props pass a function that returns UI. Higher-order components wrap a component to add behavior. Today custom hooks replace most render props and HOCs, but compound components are still very useful for design systems.

### Deep dive
**Compound components:** a parent holds state in context, and children read it. The user controls layout and gets a clean API.

```jsx
const TabsCtx = createContext(null);
function Tabs({ children, defaultValue }) {
  const [value, setValue] = useState(defaultValue);
  return <TabsCtx.Provider value={{ value, setValue }}>{children}</TabsCtx.Provider>;
}
Tabs.Tab = function Tab({ id, children }) {
  const { value, setValue } = useContext(TabsCtx);
  return <button aria-selected={value === id} onClick={() => setValue(id)}>{children}</button>;
};
// <Tabs defaultValue="a"><Tabs.Tab id="a">A</Tabs.Tab>...</Tabs>
```

**Render props:** `<Mouse>{pos => <Cursor {...pos} />}</Mouse>`. The component owns logic, the caller owns markup. Useful when you also need to inject into the render flow (virtualized lists, `Downshift`). Downside: nesting.

**HOCs:** `withAuth(Page)` returns a new component. They are used by older libraries (`connect` in Redux, `withRouter`). Downsides: wrapper hell, prop name clashes, lost static methods, hard types, refs need forwarding.

**Others:** `children` as slots (`<Layout header={...}>`), and "containment" which avoids prop drilling and avoids re-renders because elements are created by the parent.

Choose: hooks for logic reuse, compound components for rich UI kits, render props when the caller needs to control rendering per item, HOCs mainly for cross-cutting wrapping you cannot do inside (rare).

### Senior-level insight
- Prefer composition over configuration. A component with 15 boolean props usually needs to be split into parts.
- Headless libraries (Radix, React Aria, Headless UI) show the pattern: behavior and accessibility in hooks or compound parts, styling by the user.
- In compound components, check for the context and throw a clear error when used outside its parent.

### Follow-ups interviewers ask
- Why did hooks replace HOCs? No wrapper nesting, easier typing.
- How do you make a compound component work with TypeScript? Static properties or named exports.
- What is prop drilling and how do you avoid it? Composition, context, store.

## What is a stale closure in React hooks, and how do you fix it? {senior}

### Short answer
Every render creates new functions that capture the props and state of that render. If a callback created in an old render runs later (inside a timer, listener or async code), it still sees the old values. That is a stale closure. Fix it with correct dependencies, functional updates, or a ref that holds the latest value.

### Deep dive
Classic example, a counter that does not count past 1:

```jsx
function Counter() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN(n + 1), 1000); // n is always 0 here
    return () => clearInterval(id);
  }, []);                                            // empty deps hide the bug
  return <p>{n}</p>;
}
```

The effect ran only on mount, so the closure captured `n = 0` forever, and each tick sets 1.

Fixes:
1. **Functional update:** `setN(p => p + 1)`. No need to read `n`, and deps can stay `[]`.
2. **Correct deps:** `[n]` re-creates the interval each tick. It works, but is wasteful for timers.
3. **Latest ref:** store the newest callback or value in a ref and read `ref.current` in the long-lived callback (see `useInterval` in the refs question).
4. **`useEffectEvent`** (where available): a function that always sees fresh values but is not a dependency.

Where stale closures hide: `setTimeout`, `addEventListener`, WebSocket handlers, debounced functions made once, `useCallback` with missing deps, and async functions that `await` and then read state after the user changed it.

For async flows, the closure shows the values of when the call began. Often this is actually what you want ("the id I clicked"), so decide on purpose which value you need: the one at call time, or the latest.

### Senior-level insight
- Never "fix" it by deleting deps or disabling the lint rule. The rule finds exactly this bug.
- A debounced function created inside render without `useMemo`/`useRef` is recreated each render and does not debounce at all.
- Stale closures are not a React bug. It is how JavaScript closures work, combined with render snapshots.

### Follow-ups interviewers ask
- Why does `setN(n + 1)` inside a timer fail? Captured `n`.
- What is the latest-ref pattern? Ref updated every render.
- How does this relate to the exhaustive-deps rule? The rule warns about it.
