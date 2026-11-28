---
id: react-internals-performance
title: React Internals, Performance & State
group: Frontend
icon: 🧬
summary: Reconciliation, Fiber, concurrent rendering, Suspense, Server Components, hydration, re-render tuning, state management, TanStack Query, testing and app architecture.
---

## How does React's reconciliation algorithm decide what to update? What are the diffing heuristics? {mid}

### Short answer
Reconciliation compares the new element tree with the previous one and works out the smallest set of DOM changes. A general tree diff is O(n^3), so React uses two heuristics to get O(n): elements of different types produce different trees, and keys tell which children are stable across renders.

### Deep dive
React compares level by level, starting at the root:

1. **Different type** (`<div>` to `<span>`, or `<A>` to `<B>`): React destroys the old subtree (unmounts, state lost) and builds a new one. It does not try to match children.
2. **Same host type** (`<div>` to `<div>`): keep the DOM node, update only changed attributes and styles, then recurse into children.
3. **Same component type:** keep the instance and its state, call it with new props, recurse into the result.
4. **Lists:** children are matched by `key` first, then by index if no key. With keys, a reorder becomes moves. Without them, React updates items in place by position and may mix up state.

```jsx
// State is lost on toggle because the type at that position changes
{isAdmin ? <AdminPanel /> : <UserPanel />}

// Same type, same position: state is kept, props change
{isAdmin ? <Panel role="admin" /> : <Panel role="user" />}
```

Position matters: state belongs to a component at a certain place in the tree. Same type at the same place means "the same component". That is why changing `key` resets state.

React never compares deeply across levels. If a big subtree moves to a different parent, it is remounted. Design components so that wrappers do not change type conditionally.

### Senior-level insight
- Defining components inside components gives a new type each render, so a full remount each time. This is the most common reconciliation bug.
- Conditional wrappers (`cond ? <Wrapper><X/></Wrapper> : <X/>`) change the position of `X` and remount it.
- Diffing is separate from rendering cost. Rendering calls your functions, diffing then limits DOM work.

### Follow-ups interviewers ask
- Why is a general tree diff O(n^3)? Edit distance on trees, see above.
- How does keyed diffing work internally? Map of existing children by key, see Fiber question.
- How can you intentionally reset state? Change key or type.

## Explain the Fiber architecture. What problem did it solve and how does the work loop run? {staff}

### Short answer
Fiber is the rewrite of React's core (React 16) that turned rendering from a recursive, uninterruptible call stack into a linked list of units of work that can be paused, resumed, prioritized and thrown away. It is what makes concurrent features possible.

### Deep dive
The old "stack reconciler" recursed through the whole tree in one go. A big update blocked the main thread, so input and animation froze.

A **fiber** is a JavaScript object, one per component instance or host node. It holds `type`, `key`, `props`, `state`, and pointers `child`, `sibling` and `return` (parent). So the tree is a linked structure React can walk with a loop instead of recursion, and stop at any fiber.

**Work loop:**
- `beginWork(fiber)`: calls the component, reconciles children, creates or reuses child fibers. Walks down.
- `completeWork(fiber)`: when a node has no more children, builds the DOM node and bubbles effect flags up. Walks sideways, then up.
- In concurrent mode, the loop checks `shouldYield()` between fibers. If the time slice (about 5 ms) is used up, React yields to the browser and continues later with a scheduler (MessageChannel based).

**Double buffering:** React keeps two trees, `current` (on screen) and `workInProgress` (being built). Each fiber has an `alternate` pointing to its twin. When work finishes, the commit phase swaps the root pointer so `workInProgress` becomes `current`. If the render is interrupted, abandoning the work-in-progress tree is free.

**Lanes:** each update gets a lane, a bit in a bitmask, representing priority (sync for discrete events like clicks, default, transition lanes, idle). The root works on the highest-priority lanes first. A high-priority update can interrupt a transition render, and then the low-priority one restarts.

The render phase can be restarted or repeated, so it must be pure. The commit phase (DOM mutations, layout effects) is synchronous and cannot be interrupted.

### Senior-level insight
- Fiber is an implementation detail. Interviewers want you to link it to its effects: time slicing, Suspense, transitions, pure render rules.
- Because render may run multiple times or be discarded, never rely on render-phase side effects.
- Priority inversion is handled by lanes: lower lanes are "entangled" or bumped when they have waited too long.

### Follow-ups interviewers ask
- Why must render be pure? Interruptible, repeatable.
- What does double buffering buy? Abandon work without touching screen.
- How does React know when to yield? `shouldYield` with the scheduler.

## What is concurrent rendering, and how do useTransition and useDeferredValue use it? {senior}

### Short answer
Concurrent rendering lets React prepare a new UI in the background without blocking the screen, and interrupt that work if something more urgent arrives. `useTransition` marks a state update as non-urgent. `useDeferredValue` gives you a lagging copy of a value. Both keep typing and clicking responsive while heavy rendering catches up.

### Deep dive
Concurrency is not parallelism. There is still one thread. React splits work into small slices and decides what to do first.

`useTransition` returns `[isPending, startTransition]`. Updates inside `startTransition` get a low-priority lane. An urgent update (typing) can interrupt it.

```jsx
function Search({ items }) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [isPending, startTransition] = useTransition();

  function onChange(e) {
    setQ(e.target.value);                      // urgent: input stays smooth
    startTransition(() => setQuery(e.target.value)); // heavy list can wait
  }
  return (<>
    <input value={q} onChange={onChange} />
    {isPending && <Spinner />}
    <HeavyList query={query} items={items} />
  </>);
}
```

`useDeferredValue(value)` is for when you do not own the setter (for example it comes from props). React first renders with the old value, then re-renders in the background with the new one. Pair it with `memo` on the heavy child, otherwise the child re-renders anyway for the urgent pass.

Behavior of transitions:
- If a transition suspends, React keeps showing the old UI instead of a fallback (no loading flicker).
- Transitions are interruptible and a newer one replaces an older one.
- In React 19, `startTransition` can take async functions (Actions), and `isPending` stays true until they finish.

Limits: transitions do not make the render itself faster. They only keep the app responsive. They cannot wrap controlled input value updates, because those must be synchronous.

### Senior-level insight
- Debounce reduces work by waiting. Transitions keep work but schedule it smartly. Use debounce when you also want to reduce network calls.
- First fix the render cost (virtualize, memoize). Transitions are not a substitute.
- Deferred value plus stale UI should be shown as such (reduced opacity) so users know it is catching up.

### Follow-ups interviewers ask
- Transition vs debounce? Priority vs delay.
- Why does `useDeferredValue` need `memo`? Else child re-renders urgently.
- What is `isPending` for? Show subtle pending UI.

## How does Suspense work, and how does streaming SSR use it? {senior}

### Short answer
Suspense lets a component "wait" for something (code, data) and shows a fallback until it is ready. The component signals waiting by throwing a promise (or by using `use(promise)`). On the server, Suspense boundaries let React stream HTML in pieces so the shell shows early and slow parts arrive later.

### Deep dive
When a component suspends, React walks up to the nearest `<Suspense>`, shows its `fallback`, and retries rendering when the promise resolves. Boundaries can be nested to reveal content step by step.

```jsx
<Suspense fallback={<Skeleton />}>
  <Comments postId={id} />   {/* may suspend */}
</Suspense>
```

Suspense works with `React.lazy`, with `use(promise)` in React 19, and with data libraries and frameworks that integrate (TanStack Query `useSuspenseQuery`, Relay, Next.js). It does not detect plain `useEffect` fetches. Do not create the promise inside the render, because a new promise each render loops forever. Cache it, or get it from a parent or framework.

**Streaming SSR** (`renderToPipeableStream`, `renderToReadableStream`):
1. Server sends the shell HTML immediately, with fallbacks for suspended parts.
2. When slow data is ready, the server sends the real HTML plus a tiny inline script that swaps it in.
3. **Selective hydration:** React hydrates boundaries independently, and prioritizes the one the user clicks on. Before this, the whole page had to download, render and hydrate before anything was interactive.

This improves Time to First Byte and First Contentful Paint, and avoids one slow query blocking the whole page.

### Senior-level insight
- Place boundaries where the design has independent loading regions, not around every component. Too many causes popcorn loading.
- A boundary re-suspending after the first reveal shows the fallback again. Use a transition to keep old UI instead.
- Pair with error boundaries. Fallback covers waiting, the error boundary covers failure.
- Avoid request waterfalls: start fetches in parallel (in a loader or a parent), not in nested suspending children one after another.

### Follow-ups interviewers ask
- What does `use` do? Reads a promise or context, can be called conditionally.
- What is selective hydration? Hydrate boundaries in priority order.
- Why does a new promise per render break? Infinite suspend loop.

## What are React Server Components, and how do they differ from Client Components and from SSR? {staff}

### Short answer
Server Components render only on the server and send a serialized result (the RSC payload) to the client. Their code is never shipped to the browser, so they can read the database directly and keep heavy dependencies out of the bundle. Client Components (`"use client"`) ship JavaScript and can use state, effects and browser APIs. SSR is different: it renders HTML for first paint, but all components still hydrate on the client.

### Deep dive
- **Server Component (default in the Next.js App Router):** can be `async`, can `await` a DB or API call, cannot use `useState`, `useEffect`, event handlers or browser APIs. Zero client JS from the component itself.
- **Client Component:** marked with `"use client"` at the top of a file. This marks a boundary: the module and everything it imports become client code. It is still pre-rendered to HTML on the server (SSR) and then hydrated.
- Server Components can render Client Components and pass them serializable props (not functions, except Server Actions). Client Components cannot import Server Components, but can receive them as `children` or props.

```jsx
// app/posts/page.jsx  (Server Component)
import Like from "./Like";               // "use client"
export default async function Page() {
  const posts = await db.post.findMany();
  return posts.map(p => (
    <article key={p.id}>
      <h2>{p.title}</h2>
      <Like id={p.id} />
    </article>
  ));
}
```

How it flows: the server renders the Server Component tree into a special streamed format with placeholders for Client Components. The client React merges it into its tree. On navigation, only the changed server parts are fetched and merged, and client state is preserved.

Server Actions (`"use server"`) are functions that run on the server, callable from forms and client code, used for mutations.

### Senior-level insight
- RSC reduces bundle size and removes client-server waterfalls, but adds a mental model: serialization limits, where the boundary is, and caching rules of the framework.
- Push `"use client"` as far down the tree as possible (small interactive leaves like a button).
- Secrets and DB access are safe in Server Components only. Never put an import of server-only code into a client file (the `server-only` package helps enforce it).
- Treat Server Actions like public API endpoints: authenticate, authorize and validate input.

### Follow-ups interviewers ask
- Is SSR the same as RSC? No, see above.
- Can a Client Component render a Server Component? Only as children or props passed from a server parent.
- How do you share state between server and client parts? Props, cookies, URL, not React state.

## What is hydration, and what causes hydration mismatches? {senior}

### Short answer
Hydration is when React attaches event handlers and state to HTML that the server already rendered, by running the components in the browser and matching them with the existing DOM. A mismatch happens when the HTML React would render on the client differs from the server HTML.

### Deep dive
`hydrateRoot(container, <App />)` walks the existing DOM while rendering and reuses nodes instead of creating them. If it finds a difference, React logs a hydration error. React 18 and later try to recover by client-rendering the affected Suspense boundary (or the whole root in the worst case), which costs performance and can cause flashes.

Typical causes:
- **Non-deterministic values in render:** `Date.now()`, `Math.random()`, `new Date().toLocaleString()` with different time zone or locale on server and client.
- **Browser-only data during render:** `window.innerWidth`, `localStorage`, `navigator.language`.
- **Invalid HTML nesting:** `<div>` inside `<p>`, `<a>` inside `<a>`. The browser parser fixes it before React sees it.
- **Browser extensions or CDNs** that alter the HTML (inject nodes, minify).
- Different data on server and client (a cached page with user-specific content).

Fixes:

```jsx
// Render the same thing first, then update on client after mount
const [mounted, setMounted] = useState(false);
useEffect(() => setMounted(true), []);
return <span>{mounted ? new Date().toLocaleTimeString() : ""}</span>;
```

- Use `useId` for IDs (stable between server and client), not random numbers.
- Use `useSyncExternalStore` with a `getServerSnapshot` for browser-only values.
- `suppressHydrationWarning` on a single element for unavoidable small differences like a timestamp. It is one level deep and not a general fix.
- Load client-only widgets with `dynamic(..., { ssr: false })` in Next.js.

### Senior-level insight
- A mismatch is a correctness and performance bug, not only a warning. The user may briefly see wrong content.
- Hydration cost is why RSC and partial hydration matter: less JS to hydrate means faster interactivity (INP, TTI).
- In production the error messages are minified, so reproduce in development to see the exact diff.

### Follow-ups interviewers ask
- What does `useId` solve? Matching IDs on server and client.
- What is selective hydration? See Suspense question.
- How do you handle theme from localStorage without flash? Inline script setting a class before paint, or cookie read on the server.

## What are the key features of React 18 and React 19? {mid}

### Short answer
React 18 introduced concurrent rendering by default with `createRoot`, automatic batching, transitions, Suspense on the server with streaming, and new hooks (`useId`, `useSyncExternalStore`, `useTransition`, `useDeferredValue`). React 19 added Actions for async mutations, new form hooks, the `use` API, `ref` as a prop, Server Components and Server Actions as stable features, and document metadata support.

### Deep dive
**React 18:**
- `createRoot` opt-in to the concurrent renderer.
- Automatic batching in timeouts, promises and native handlers.
- `startTransition`, `useTransition`, `useDeferredValue`.
- Streaming SSR and selective hydration.
- `useId`, `useSyncExternalStore`, `useInsertionEffect` (for CSS-in-JS libraries).
- StrictMode double-invokes effects on mount in development.

**React 19:**
- **Actions:** functions used in transitions that can be async. React tracks pending state, errors and optimistic updates.
- **`useActionState`** (form state and pending), **`useFormStatus`** (pending state in child of a form), **`useOptimistic`** (show the expected result immediately, roll back on failure).
- **`<form action={fn}>`:** pass a function directly. Works with Server Actions and resets uncontrolled fields after success.
- **`use(resource)`:** read a promise or context, also inside conditions and loops.
- **`ref` as a prop**, ref callback cleanup, no need for `forwardRef` in new code.
- `<Context value>` without `.Provider`.
- Native `<title>`, `<meta>`, `<link>` rendering and hoisting to `<head>`, and better handling of stylesheets and async scripts.
- Better error reporting (one error message with diff for hydration, `onCaughtError`).
- React Compiler is a separate build-time tool for auto-memoization (released alongside, adoption is opt-in).

```jsx
function Add({ addItem }) {
  const [state, action, pending] = useActionState(async (prev, fd) => {
    const res = await addItem(fd.get("name"));
    return res.ok ? { error: null } : { error: res.error };
  }, { error: null });
  return <form action={action}><input name="name" /><button disabled={pending}>Add</button>{state.error}</form>;
}
```

### Senior-level insight
- Be able to say why: 18 is about scheduling, 19 is about data mutation and server integration.
- Check the exact API status for your React version before you use something in production.
- Know what breaks on upgrade: legacy `ReactDOM.render` removed in 19, `propTypes` and `defaultProps` for function components dropped, string refs removed.

### Follow-ups interviewers ask
- What is `useOptimistic`? Temporary state shown during an Action.
- How to migrate to `createRoot`? Replace `render` with `createRoot(el).render`.
- What does the React Compiler change? Less manual memo.

## How do you find and fix unnecessary re-renders? {senior}

### Short answer
First measure with the React DevTools Profiler (and "highlight updates") to see which components render and why. Then fix the cause in this order: move state closer to where it is used (colocation), pass `children` so slow subtrees do not re-render, split contexts, and only then use `React.memo`, `useMemo` and `useCallback` with stable props.

### Deep dive
**Find:**
- React DevTools Profiler: record an interaction, see flame graph, "why did this render" (props, state, hooks, parent), and render time per component.
- Settings: "Highlight updates when components render".
- `console.count` in a suspect component, or `why-did-you-render` in development.
- Browser Performance panel and INP metric to confirm real user pain.

**Fix, cheapest first:**
1. **State colocation:** if only `<SearchBox>` needs the query, keep the state inside it, not in a top-level page.
2. **Children as props:** a stateful wrapper that receives `children` does not re-render those elements when its own state changes.

```jsx
// Slow tree re-renders on every mouse move:
function Page() {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  return <div onMouseMove={e => setPos({ x: e.clientX, y: e.clientY })}><Slow /></div>;
}
// Fix: isolate the state in its own component, and pass <Slow /> as children
function Tracker({ children }) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  return <div onMouseMove={e => setPos({ x: e.clientX, y: e.clientY })}>{children}</div>;
}
```

3. **Split context** by change frequency, memoize provider values.
4. **`React.memo`** on pure components that re-render often with the same props. It does a shallow props compare. Stabilize object, array and function props with `useMemo`/`useCallback`, otherwise memo never hits.
5. **Virtualize** long lists, **defer** heavy work with transitions.
6. **React Compiler** can automate much of the memoization.

### Senior-level insight
- Do not memoize everything. Each `memo` costs a comparison and memory, and bugs from stale deps.
- Check key issues: inline component definitions, `key={Math.random()}`, large objects recreated each render.
- Many "slow React" problems are really slow work in render (big maps, parsing) or too much DOM, not re-render count.
- Always compare before and after in the Profiler, in a production build.

### Follow-ups interviewers ask
- Why does `React.memo` not help here? An unstable prop, see above.
- What is state colocation? Keep state near its users.
- How do you avoid re-rendering on context changes? Split or use selectors.

## How would you render a list of 50,000 rows? Explain virtualization and code splitting. {senior}

### Short answer
Render only the rows visible in the viewport (plus a small buffer), using a windowing library like TanStack Virtual or react-window. For loading cost, split the bundle by route or heavy feature with `React.lazy` and dynamic `import()` so users download only what they need.

### Deep dive
**Virtualization:** the DOM is the bottleneck. 50,000 rows means hundreds of thousands of nodes, slow layout and high memory. A virtualizer:
- keeps a container with total height (`count * rowHeight`) so the scrollbar is right,
- computes the visible index range from `scrollTop`,
- renders only those rows, absolutely positioned with a `transform`,
- handles variable heights by measuring and caching them.

```jsx
import { useVirtualizer } from "@tanstack/react-virtual";
function List({ rows }) {
  const parentRef = useRef(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current,
    estimateSize: () => 36, overscan: 8 });
  return (
    <div ref={parentRef} style={{ height: 500, overflow: "auto" }}>
      <div style={{ height: v.getTotalSize(), position: "relative" }}>
        {v.getVirtualItems().map(r => (
          <div key={r.key} style={{ position: "absolute", top: 0, height: r.size,
            transform: `translateY(${r.start}px)` }}>{rows[r.index].name}</div>
        ))}
      </div>
    </div>
  );
}
```

Trade-offs: browser find (Ctrl+F) and some accessibility features do not see off-screen rows, and dynamic heights are harder. Alternatives: pagination, infinite scroll, or CSS `content-visibility: auto`.

**Code splitting:**

```jsx
const Chart = lazy(() => import("./Chart"));
<Suspense fallback={<Skeleton />}><Chart /></Suspense>
```

- Split by route first (biggest win), then by heavy components (editors, charts, maps) loaded on interaction.
- Prefetch on hover or when idle so the click feels instant.
- `lazy` needs a default export and a Suspense boundary. Pair with an error boundary for failed chunk loads.
- Analyze with a bundle visualizer, and watch big dependencies (moment, lodash full import).

### Senior-level insight
- Measure Core Web Vitals (LCP, INP, CLS) and bundle size in CI, not just by feeling.
- Do the work on the server when it can be: filtering, sorting, pagination in SQL beats shipping 50,000 rows.
- Keep row components cheap and memoized; stable keys and sizes help the virtualizer.

### Follow-ups interviewers ask
- Virtualization vs pagination? UX and data size trade-off.
- Problems with `lazy` in SSR? Needs framework support, e.g. `next/dynamic`.
- How do you handle variable row height? Measure and cache.

## Context vs Redux Toolkit vs Zustand vs Jotai: how do you choose a state management approach? {senior}

### Short answer
First separate kinds of state: server state (use a data-fetching library), URL state, local UI state, and shared client state. For shared client state, Context is fine for low-frequency values, Redux Toolkit suits large teams needing structure and devtools, Zustand is a small store with selectors and little boilerplate, and Jotai uses small atoms for fine-grained derived state.

### Deep dive
| Tool | Model | Re-render control | Best for |
|---|---|---|---|
| Context | Provider value | Every consumer re-renders | Theme, auth user, locale |
| Redux Toolkit | One store, slices, reducers | Selectors with `useSelector` | Large apps, strict patterns, middleware, devtools |
| Zustand | Hook-based store, no provider | Selector per component | Medium apps, simple global state |
| Jotai | Atoms, bottom-up | Per-atom subscriptions | Many small pieces of derived state |

```js
// Zustand
const useCart = create(set => ({
  items: [],
  add: item => set(s => ({ items: [...s.items, item] })),
}));
const count = useCart(s => s.items.length); // re-renders only when length changes
```

Redux Toolkit uses Immer inside `createSlice`, so you can write "mutating" code safely, and has RTK Query for server state. It forces conventions (actions, reducers, selectors), which helps big teams and testing, at the cost of more ceremony.

All the external stores integrate with React through `useSyncExternalStore`, which is safe for concurrent rendering.

How to choose:
- Most "global state" in apps is really server data. Use TanStack Query or RTK Query, and the remaining client state often shrinks to a little.
- Put filters, tabs, pagination in the URL so links and the back button work.
- Start with local state and context. Add Zustand when prop drilling or context re-renders hurt. Choose Redux Toolkit when you need strict structure, time-travel debugging or many developers.

### Senior-level insight
- Talk about trade-offs and team, not favorites. Consistency beats cleverness.
- A global store used as a cache of server data leads to manual invalidation bugs.
- Keep store state minimal and serializable, and derive the rest with selectors (memoized with `reselect` or computed in atoms).
- Avoid creating a store as a module singleton in SSR apps without care, because it is shared between requests on the server.

### Follow-ups interviewers ask
- Why does Context re-render everyone? No selectors, see core section.
- What is RTK Query? Data fetching and caching in Redux Toolkit.
- How do you persist state? Middleware, like Zustand `persist`.

## How does TanStack Query manage server state? Explain caching, staleness, invalidation and optimistic updates. {senior}

### Short answer
TanStack Query caches async data by a query key, tracks whether it is fresh or stale, refetches in the background when needed, and gives you loading and error states. Mutations change data on the server, then you invalidate related queries so they refetch. For instant UI, you do an optimistic update and roll back on error.

### Deep dive
Server state is different from client state: it is remote, shared, and can become outdated without you knowing. A query library handles this.

- **Query key:** `["todos", { status }]` identifies the cache entry. Changing the key triggers a new fetch, and the same key shares one request across components (deduplication).
- **`staleTime`** (default 0): how long data is considered fresh. Fresh data is served from cache with no refetch. Stale data is still shown, but refetched on mount, window focus or reconnect.
- **`gcTime`** (default 5 minutes, formerly `cacheTime`): how long unused cache stays in memory.
- **Retries:** failed queries retry 3 times by default with backoff.
- **Invalidation:** `queryClient.invalidateQueries({ queryKey: ["todos"] })` marks matching queries stale and refetches active ones.

```jsx
const qc = useQueryClient();
const m = useMutation({
  mutationFn: updateTodo,
  onMutate: async next => {
    await qc.cancelQueries({ queryKey: ["todos"] });
    const prev = qc.getQueryData(["todos"]);
    qc.setQueryData(["todos"], old => old.map(t => t.id === next.id ? next : t));
    return { prev };                              // context for rollback
  },
  onError: (_e, _v, ctx) => qc.setQueryData(["todos"], ctx.prev),
  onSettled: () => qc.invalidateQueries({ queryKey: ["todos"] }),
});
```

Other features: `useInfiniteQuery`, prefetching, `placeholderData`, dependent queries (`enabled`), Suspense mode, and SSR hydration with `dehydrate`/`HydrationBoundary`.

### Senior-level insight
- The default `staleTime` of 0 causes many refetches. Set it based on how fast the data really changes.
- Design key factories (`todoKeys.list(filters)`) so invalidation is precise and consistent.
- Optimistic updates need the cancel-then-snapshot-then-rollback steps, or an in-flight refetch will overwrite your change. A simpler option is to show the mutation variables in the UI while pending.
- Do not copy query data into `useState`. Use it directly or derive it with `select`.

### Follow-ups interviewers ask
- Stale vs gc time? Freshness vs memory lifetime.
- How do you avoid waterfalls? Parallel queries, prefetch, `useQueries`.
- When would you not use it? Pure server rendering with framework data loading.

## How do you test React components? What should you test and what not? {mid}

### Short answer
Use React Testing Library with Jest or Vitest. Test behavior the way a user experiences it: render, find elements by role and text, interact with `userEvent`, and assert on what is visible. Do not test implementation details like state variables or internal method calls. Mock the network at the boundary (MSW), not your own components.

### Deep dive
RTL's rule: "the more your tests resemble the way your software is used, the more confidence they give you."

```jsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

test("adds a todo", async () => {
  const user = userEvent.setup();
  render(<Todos />);
  await user.type(screen.getByRole("textbox", { name: /new todo/i }), "Buy milk");
  await user.click(screen.getByRole("button", { name: /add/i }));
  expect(await screen.findByText("Buy milk")).toBeInTheDocument();
});
```

Practical rules:
- Query priority: `getByRole` (with name), `getByLabelText`, `getByText`, and `getByTestId` as the last resort. Role queries also check accessibility.
- `getBy` throws if missing, `queryBy` returns null (use for "not present"), `findBy` waits (async).
- Use `userEvent` over `fireEvent`, since it simulates real sequences (focus, keydown, input).
- Mock HTTP with MSW so the same handlers work in tests, Storybook and dev. Create a fresh `QueryClient` per test with `retry: false`.
- Hooks: `renderHook`. Context: wrap with a custom `render` that adds providers.

Test pyramid for UI:
- **Unit:** pure logic, reducers, utilities.
- **Component/integration (most value):** a screen with real children and mocked network.
- **E2E (Playwright, Cypress):** a few critical flows like login and checkout.
- Visual regression (Storybook, Chromatic) for design systems.

### Senior-level insight
- Snapshot tests of large trees are brittle and get approved without reading. Use small, targeted snapshots only.
- Tests that break when you refactor internals without changing behavior are a smell.
- Async Server Components are hard to unit test, so test them with E2E or by testing the data functions separately.
- Fix flaky tests by awaiting the right condition (`findBy`, `waitFor`), not by adding sleeps.

### Follow-ups interviewers ask
- `getBy` vs `queryBy` vs `findBy`? Sync-throws, sync-null, async.
- How do you test a component using React Query? Provider with fresh client, MSW.
- What do you not test? Library internals, implementation details, styling.

## How would you design a scalable folder structure and architecture for a large React app? {staff}

### Short answer
Organize by feature (domain), not by file type. Each feature folder holds its own components, hooks, API calls and tests, and exposes a small public interface. Shared code lives in a separate layer with a one-way dependency rule: app uses features, features use shared, never the reverse and not across features.

### Deep dive
A common layout:

```
src/
  app/            # routing, providers, app shell
  features/
    cart/
      components/
      hooks/
      api/        # query functions, keys
      model/      # types, schemas, reducers
      index.ts    # public API of the feature
    auth/
  shared/
    ui/           # design system components
    lib/          # utilities, http client
    hooks/
  pages/ or routes/
```

Principles:
- **Colocation:** keep things that change together close together (component, styles, test, story).
- **Dependency direction:** enforce with ESLint rules (`eslint-plugin-boundaries`, `import/no-restricted-paths`) or tools like Nx module boundaries. Features import from other features only via `index.ts`.
- **Separate concerns:** UI components (presentational), hooks (logic and data), API layer (typed functions), so you can swap the transport or test each part.
- **Server state in a query library**, URL for navigational state, local state by default, a small global store only if needed.
- **TypeScript and schemas (Zod)** at boundaries: API responses, forms, env.
- **Design system** as its own package or folder, with tokens and accessible primitives.
- **Error and loading strategy:** error boundaries per route, Suspense regions, consistent skeletons.
- **Tooling:** path aliases, Vitest/RTL, Playwright for critical flows, Storybook, CI checks for types, lint, bundle size.

For very large orgs: a monorepo (Turborepo or Nx) with packages (`ui`, `config`, `api-client`) and several apps, or micro-frontends (Module Federation) if separate teams must deploy independently, with the cost of shared dependencies and consistency.

### Senior-level insight
- Do not over-engineer at the start. Begin simple, and split a feature when it hurts. A rigid structure for a small app is waste.
- Architecture is for people: onboarding time, clear ownership, small pull requests, and tests that run fast.
- Avoid a giant `utils` and `components` dump. If something is used by one feature, keep it there.
- In Next.js, align this with the App Router: route folders own their server components, and push `"use client"` leaves into feature components.

### Follow-ups interviewers ask
- When do micro-frontends make sense? Independent team deployment at scale.
- How do you stop circular imports? Boundary lint rules and public APIs.
- Where does shared state go? Lift to the lowest common feature, or a store in shared.
