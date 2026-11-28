---
id: browser-web-perf
title: Browser & Web Performance
group: Frontend
icon: 🌐
summary: How the browser loads and renders pages, the event loop, storage, caching, HTTP/2/3, Core Web Vitals, bundle and image optimization, memory leaks and resource hints.
---

## What happens when you type a URL in the browser and press Enter? {mid}

### Short answer
The browser parses the URL, finds the IP through DNS, opens a TCP and TLS connection (or QUIC for HTTP/3), sends an HTTP request, gets HTML back, and then parses it, loads sub-resources, builds the DOM and CSSOM, and paints pixels. Each step is a place where you can lose time.

### Deep dive
1. **URL parsing and cache checks.** The browser checks HSTS lists, the HTTP cache, and whether a Service Worker controls the URL.
2. **DNS.** Browser cache, OS cache, then the resolver. Can take 20-120 ms cold.
3. **Connection.** TCP handshake (1 round trip), then TLS 1.3 (1 round trip). HTTP/3 uses QUIC over UDP and combines transport and TLS setup, so it needs fewer round trips.
4. **Request and response.** The first byte arrives after the server work. This is TTFB. A CDN edge cuts the distance.
5. **Parsing.** The HTML parser works in a streaming way. It builds the DOM as bytes arrive. A preload scanner looks ahead for `<link>`, `<script>`, and `<img>` and starts those fetches early.
6. **Render pipeline.** DOM + CSSOM become the render tree, then layout, paint and composite.
7. **JavaScript** runs on the main thread and may block parsing or rendering.

```html
<!-- Browser sees this early and fetches in parallel -->
<link rel="stylesheet" href="/app.css">
<script src="/app.js" defer></script>
```

### Senior-level insight
A mid-level answer lists the steps. A senior answer says where each step is optimized: `preconnect` for DNS+TCP+TLS, a CDN for TTFB, `Cache-Control` to skip the network, streaming HTML (SSR streaming) so the first bytes show up early, and the 103 Early Hints response for preloading while the server is still computing. Also mention that redirects (http to https, www to non-www) each cost a full round trip, which HSTS preload removes.

### Follow-ups interviewers ask
- What is the critical rendering path? See the next question.
- How does HTTP/3 change connection setup? See the HTTP/2 and HTTP/3 question.
- How do you reduce TTFB? CDN, caching, streaming SSR, fewer redirects.

## What is the critical rendering path and how do you optimize it? {mid}

### Short answer
It is the sequence of steps from bytes to pixels: HTML to DOM, CSS to CSSOM, combine into a render tree, layout, paint, composite. CSS blocks rendering and synchronous JS blocks parsing, so optimizing means shipping less of both and making them non-blocking.

### Deep dive
The browser cannot paint until it has the CSSOM, because it must not show unstyled content. So **CSS is render-blocking**. A classic `<script>` without `async` or `defer` is **parser-blocking**: HTML parsing stops, the script is fetched and run, and the script also waits for pending CSS because it might read styles.

Optimization levers:
- **Inline critical CSS** (above-the-fold rules) and load the rest later. Frameworks like Next.js do part of this for you.
- **Reduce CSS size.** Remove unused rules, split by media with `media="print"` style tricks.
- **Use `defer`** for scripts, move non-critical JS out of the first load.
- **Fewer round trips.** HTTP/2 multiplexing, preload for late-discovered resources such as fonts and the LCP image.
- **Keep the DOM small.** Layout cost grows with node count.

```html
<link rel="preload" href="/hero.avif" as="image" fetchpriority="high">
<link rel="stylesheet" href="/print.css" media="print">
<script src="/app.js" defer></script>
```

You measure it in the DevTools Performance panel: look at the main thread flame chart, "Parse HTML", "Recalculate Style", "Layout", "Paint".

### Senior-level insight
The critical path is about **round trips and blocking edges**, not only file size. A 5 KB CSS file that is discovered late (imported inside another CSS file with `@import`) can hurt more than a 50 KB file in the `<head>`. Avoid `@import` chains and avoid font or image discovery that depends on CSS or JS.

### Follow-ups interviewers ask
- Is CSS blocking parsing or rendering? Rendering, and also scripts that follow it.
- async vs defer? Next question.
- How do you find what blocks first paint? Lighthouse and the Performance panel.

## What is the difference between script async, defer and type="module"? {mid}

### Short answer
A normal script blocks HTML parsing. `async` downloads in parallel and runs as soon as it arrives, in any order. `defer` downloads in parallel and runs after parsing finishes, in order. `type="module"` is deferred by default and uses the ES module graph.

### Deep dive
| Attribute | Download | Execution | Order |
|---|---|---|---|
| none | blocks parser | immediately | in order |
| `async` | parallel | as soon as ready, may pause parser | not guaranteed |
| `defer` | parallel | after HTML parsed, before `DOMContentLoaded` | in order |
| `module` | parallel | deferred like `defer` | dependency order |

Use **`defer`** for your app code that touches the DOM or depends on other scripts. Use **`async`** for independent scripts like analytics, where order does not matter. Modules can also have `async`, which makes them run when ready. Modules run in strict mode, have their own scope, and the same module URL is only executed once.

```html
<script defer src="/vendor.js"></script>
<script defer src="/app.js"></script>   <!-- runs after vendor -->
<script async src="/analytics.js"></script>
<script type="module" src="/main.js"></script>
<script nomodule src="/legacy.js"></script>
```

### Senior-level insight
`async` scripts can run before the DOM is ready, which causes race bugs when the script assumes elements exist. Also, inline scripts are not deferred. Put scripts in `<head>` with `defer` instead of at the end of `<body>`: the preload scanner finds them earlier, so the download starts sooner while behavior stays the same.

### Follow-ups interviewers ask
- When does `DOMContentLoaded` fire relative to `defer`? After deferred scripts have run.
- What is the module graph? Browser fetches imports recursively, so use `modulepreload` for deep trees.
- How does third-party script loading affect INP? See the Core Web Vitals question.

## What is the difference between reflow, repaint and composite, and what is layout thrashing? {senior}

### Short answer
Reflow (layout) calculates sizes and positions. Repaint draws pixels for changed visuals. Composite combines layers, often on the GPU. Layout is the most expensive, composite the cheapest. Layout thrashing is mixing DOM reads and writes in a loop so the browser must recompute layout again and again.

### Deep dive
Changing `width`, `top`, `font-size` or adding nodes invalidates layout, which then triggers paint and composite. Changing `color` or `background` skips layout but still paints. Changing `transform` and `opacity` on an element that has its own compositor layer can skip both layout and paint, and run on the compositor thread, so it stays smooth even if the main thread is busy.

The browser batches style and layout work and usually does it once per frame. But reading a layout property such as `offsetHeight`, `getBoundingClientRect()` or `scrollTop` after a write **forces a synchronous layout** to give a correct answer.

```js
// Bad: forced layout on every iteration
items.forEach(el => {
  el.style.width = box.offsetWidth + 'px'; // read, then write, repeat
});

// Good: batch reads first, then writes
const w = box.offsetWidth;
items.forEach(el => { el.style.width = w + 'px'; });
```

Fixes: batch reads then writes, use `requestAnimationFrame` for writes, animate `transform` and `opacity`, use `will-change` sparingly, use CSS `contain` and `content-visibility: auto` to limit layout scope.

### Senior-level insight
`will-change` and `translateZ(0)` hacks create extra layers that use GPU memory. Too many layers can make things slower, especially on mobile. Measure in the DevTools "Layers" and "Rendering > Paint flashing" tools. In React, thrashing often hides inside `useLayoutEffect` that reads and then sets state.

### Follow-ups interviewers ask
- Which properties are safe to animate? `transform`, `opacity` (and `filter` in many browsers).
- How do you detect forced reflow? Performance panel shows purple "Layout" with a warning.
- What does `content-visibility` do? Skips rendering work for offscreen content.

## How does the browser event loop work, and where do requestAnimationFrame and requestIdleCallback fit? {senior}

### Short answer
JavaScript runs on one main thread. The event loop picks one task from the task queue, runs it, drains all microtasks, then may run a rendering step (rAF callbacks, style, layout, paint) before the next task. `requestAnimationFrame` runs right before paint. `requestIdleCallback` runs when the browser has spare time.

### Deep dive
Order for one loop turn:
1. Run one macrotask (a click handler, a `setTimeout` callback, a message).
2. Run **all microtasks** (Promise `then`, `queueMicrotask`, MutationObserver). If microtasks keep adding microtasks, rendering is starved.
3. If it is time to render (usually every ~16.7 ms at 60 Hz): run rAF callbacks, recalc style, layout, paint.
4. If there is spare time, idle callbacks run.

```js
setTimeout(() => console.log('timeout'), 0);
Promise.resolve().then(() => console.log('micro'));
requestAnimationFrame(() => console.log('raf'));
console.log('sync');
// sync, micro, then timeout/raf (raf usually before the next paint)
```

Use rAF for visual updates, since it syncs with the display. Use `requestIdleCallback` for low-priority work like analytics batching or prefetching. Safari did not support it for a long time, so check support or use a fallback. To break a long task, yield to the main thread with `scheduler.yield()` where available, or `setTimeout(0)` / `MessageChannel`.

### Senior-level insight
Any task over 50 ms is a "long task" and hurts INP. A senior engineer splits heavy work into chunks, moves pure computation to a Web Worker, and knows that a `Promise` chain does not yield to rendering. Also `setTimeout(fn, 0)` is clamped (about 4 ms after nesting), so it is not truly zero.

### Follow-ups interviewers ask
- Why can't `await` in a loop fix a frozen UI? Microtasks do not let rendering happen.
- How does React's scheduler relate to this? It slices work using `MessageChannel` and yields.
- Where does `requestIdleCallback` not work well? Busy pages may never get idle time; use `timeout`.

## Explain event bubbling, capturing and event delegation. When is delegation a bad idea? {mid}

### Short answer
An event travels in three phases: capture from `window` down to the target, the target phase, then bubble back up. By default listeners fire in the bubble phase. Delegation means putting one listener on a parent and using `event.target` to handle many children.

### Deep dive
Add a listener with `{ capture: true }` to listen in the capture phase. `stopPropagation()` stops the event travelling further, `stopImmediatePropagation()` also stops other listeners on the same node. `event.target` is the original element, `event.currentTarget` is the element the listener is on.

```js
document.querySelector('#list').addEventListener('click', e => {
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  console.log('clicked', li.dataset.id);
});
```

Benefits of delegation: one listener instead of thousands (less memory), and it works for items added later. Not every event bubbles: `focus`, `blur`, `mouseenter`, `scroll` on elements, and `load` do not bubble (use `focusin`, `focusout`, `mouseover`, or capture).

Passive listeners: `addEventListener('touchstart', fn, { passive: true })` promises not to call `preventDefault`, so the browser can scroll without waiting for your handler. This matters for scroll performance.

### Senior-level insight
React 17+ attaches events to the root container, not `document`, and uses delegation internally. Mixing native `stopPropagation` with React synthetic events gives surprising results. Delegation is a bad idea when handlers need very fast, element-specific logic on high-frequency events like `mousemove`, or when a child calls `stopPropagation` and breaks the chain. Also avoid it with Shadow DOM, where `event.target` is retargeted.

### Follow-ups interviewers ask
- Difference between `target` and `currentTarget`? See deep dive.
- What is a passive listener? Hint that the handler will not block scroll.
- Which events do not bubble? Focus and mouse enter/leave, and a few others.

## Compare cookies, localStorage, sessionStorage, IndexedDB and the Cache API. When would you use each? {mid}

### Short answer
Cookies are small and sent on every request, good for session IDs. localStorage and sessionStorage are small synchronous key-value stores. IndexedDB is an async, large, structured database. The Cache API stores Request/Response pairs, mainly for Service Workers.

### Deep dive
| Store | Size (typical) | Sent to server | Sync/async | Lifetime |
|---|---|---|---|---|
| Cookie | ~4 KB each | Yes, every request | sync | until expiry |
| localStorage | ~5 MB | No | sync | persistent |
| sessionStorage | ~5 MB | No | sync | per tab |
| IndexedDB | large (quota based, often hundreds of MB+) | No | async | persistent |
| Cache API | quota based | No | async | persistent |

Use cookies for server-read state (auth session, with `HttpOnly`, `Secure`, `SameSite`). Use localStorage for tiny preferences like theme. Use sessionStorage for per-tab flows. Use IndexedDB for offline data, large lists, or blobs. Use the Cache API for offline assets and runtime caching in a Service Worker.

```js
// localStorage is synchronous and strings only
localStorage.setItem('theme', 'dark');
JSON.parse(localStorage.getItem('prefs') ?? '{}');
```

localStorage is **synchronous** and blocks the main thread, so do not store big JSON blobs there. It is not available in Workers. IndexedDB works in Workers and has a clumsy API, so people use wrappers like `idb`.

### Senior-level insight
Storage is per-origin and can be evicted under pressure unless you request `navigator.storage.persist()`. Safari can clear script-writable storage after about 7 days of no interaction (ITP rules). Never store secrets in localStorage because any XSS can read it. Always wrap access in try/catch: private modes and full quota throw errors.

### Follow-ups interviewers ask
- Where do you store auth tokens? See the web security section.
- How do you sync across tabs? The `storage` event or `BroadcastChannel`.
- Why is localStorage bad for performance? Synchronous, serialization cost.

## What are Web Workers and Service Workers, and what problems does each solve? {senior}

### Short answer
A Web Worker runs JavaScript on a separate thread so heavy computation does not block the UI. A Service Worker is a special worker that sits between the page and the network as a programmable proxy, enabling offline support, custom caching and push notifications.

### Deep dive
**Web Workers** have no DOM access. They communicate by `postMessage`, which copies data with structured clone. For big buffers use **transferable objects** (`ArrayBuffer`) to move without copying, or `SharedArrayBuffer` (needs cross-origin isolation headers).

```js
// main.js
const worker = new Worker(new URL('./parse.js', import.meta.url), { type: 'module' });
worker.postMessage(bigArrayBuffer, [bigArrayBuffer]); // transfer
worker.onmessage = e => render(e.data);
```

**Service Workers** have a lifecycle: register, install (precache), activate (clean old caches), then intercept `fetch`. They only work on HTTPS (and localhost), are event-driven, and can be killed by the browser at any time, so never keep state in globals.

Caching strategies: cache-first (static assets), network-first (HTML, API data), stale-while-revalidate (fast and fresh). Libraries like Workbox implement these.

```js
self.addEventListener('fetch', e => {
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
```

### Senior-level insight
The hardest part of Service Workers is **updates**. A new worker waits until all tabs using the old one close, unless you call `skipWaiting()`, and doing that can serve mismatched HTML and JS. A buggy cache-first strategy on `index.html` can lock users on an old version. Always version caches and have a kill-switch plan. Worker message passing has a cost, so offloading tiny tasks is slower than running them inline.

### Follow-ups interviewers ask
- When would you not use a Worker? Small tasks, anything needing the DOM.
- What is a worklet? A lightweight worker-like thing for audio or paint.
- How do you update a Service Worker safely? Versioned cache, prompt user to reload.

## How does HTTP caching work? Explain Cache-Control, ETag, stale-while-revalidate and the role of a CDN. {senior}

### Short answer
The server sends headers that tell the browser and shared caches how long a response is fresh (`Cache-Control: max-age`) and how to revalidate it (`ETag`, `Last-Modified`). Hashed static assets get a long immutable cache; HTML gets a short or revalidated cache.

### Deep dive
- `Cache-Control: max-age=31536000, immutable`: fresh for a year, browser will not even revalidate. Use with content-hashed filenames (`app.3f9a1c.js`).
- `no-cache`: you may store it, but you must revalidate before using. `no-store`: do not store at all (sensitive data).
- `private` means only the browser may cache, `public` allows CDNs. `s-maxage` sets the shared cache TTL separately.
- **Validation**: the browser sends `If-None-Match: "etag"`. If it is unchanged the server returns `304 Not Modified` with no body, saving bandwidth but not the round trip.
- `stale-while-revalidate=60`: serve a stale copy instantly for 60 s after expiry while refreshing in the background. `stale-if-error` serves stale if the origin fails.
- `Vary: Accept-Encoding` (or `Accept-Language`) tells caches the response differs by that header.

```http
# Hashed JS/CSS
Cache-Control: public, max-age=31536000, immutable

# HTML
Cache-Control: no-cache

# API data, CDN can reuse
Cache-Control: public, s-maxage=60, stale-while-revalidate=300
```

A CDN caches responses at edge locations, reducing latency and origin load. Purge by URL or tag when content changes.

### Senior-level insight
The classic bug is caching `index.html` for a long time: users never see new deploys. Another is a wrong `Vary` that makes the CDN serve one user's response to another, including personalized data (leak). Use `private`/`no-store` for anything user-specific. Remember the "heuristic freshness": with no explicit headers, browsers guess a lifetime from `Last-Modified`, which causes confusing behavior.

### Follow-ups interviewers ask
- Difference between `no-cache` and `no-store`? See deep dive.
- How does Next.js cache static assets? Hashed files under `/_next/static` with immutable.
- How do you invalidate a CDN? Purge, versioned URLs, surrogate keys.

## What do HTTP/2 and HTTP/3 change for frontend performance, and which old optimizations become anti-patterns? {senior}

### Short answer
HTTP/2 multiplexes many requests over one TCP connection with header compression, so many small files are fine. HTTP/3 runs on QUIC over UDP, removing TCP head-of-line blocking and speeding up connection setup. Old tricks like domain sharding and giant concatenated bundles matter less.

### Deep dive
**HTTP/1.1**: about 6 parallel connections per host, so people used sprites, concatenation and domain sharding.

**HTTP/2**: one connection, many streams, HPACK header compression, stream priorities. Problem: it still runs on TCP. If one packet is lost, all streams wait (TCP head-of-line blocking). Server Push was added but was hard to use well and Chrome removed it. Use `preload` and 103 Early Hints instead.

**HTTP/3**: QUIC has independent streams, so a lost packet blocks only its own stream. It builds TLS 1.3 into the handshake (1 RTT, 0-RTT for repeat visits) and supports connection migration (switch from Wi-Fi to mobile without a new handshake). It helps most on lossy mobile networks.

Practical effects:
- Domain sharding is now harmful (extra DNS, TLS, no shared multiplexing).
- Splitting bundles into a moderate number of chunks is good for caching. But thousands of tiny modules still cost: each has request overhead and poor compression.
- Browsers discover HTTP/3 through the `Alt-Svc` header or DNS HTTPS records, so the first visit often uses HTTP/2.

### Senior-level insight
"HTTP/2 means no bundling" is a half-truth. Bundling still reduces request count, helps compression, and cuts waterfalls of nested imports. The real goal is good cache granularity: split vendor and app code, so a small change does not bust a big file. Also coalescing: HTTP/2 can reuse one connection for several hostnames sharing a certificate and IP, which can undo sharding benefits anyway.

### Follow-ups interviewers ask
- Why did Server Push fail? Hard to know what the client already cached.
- What is head-of-line blocking? One slow or lost item stalls those behind it.
- Does HTTP/3 always help? Mostly on lossy networks; gains are small on stable wired ones.

## What are Core Web Vitals (LCP, INP, CLS), and how do you improve each? {senior}

### Short answer
LCP measures how fast the largest visible content loads (good is 2.5 s or less). INP measures how responsive the page is to interactions (good is 200 ms or less). CLS measures unexpected layout shifts (good is 0.1 or less). They are judged at the 75th percentile of real user data.

### Deep dive
**LCP** is often a hero image or heading. It has four parts: TTFB, resource load delay, resource load time, render delay. Fixes:
- Reduce TTFB (CDN, caching, streaming SSR).
- Make the LCP image discoverable in HTML (no lazy-loading it, no CSS background), add `fetchpriority="high"` or `<link rel="preload">`.
- Use modern formats (AVIF/WebP) and correct sizes.
- Avoid render-blocking CSS and JS.

**INP** replaced FID. It looks at the latency of all clicks, taps and key presses across the visit and reports a high percentile. It includes input delay, processing time, and presentation delay. Fixes:
- Break up long tasks (over 50 ms), yield with `scheduler.yield()` or `setTimeout`.
- Move heavy work to Web Workers.
- Reduce hydration cost, use less third-party JS, use `useTransition` or `useDeferredValue` in React so urgent updates win.
- Keep the DOM small.

**CLS** fixes:
- Set `width` and `height` (or `aspect-ratio`) on images, video and embeds.
- Reserve space for ads and banners.
- Use `font-display: swap` with size-adjusted fallback fonts.
- Animate with `transform`, not `top` or `height`.

```html
<img src="/hero.avif" width="1200" height="600" fetchpriority="high" alt="">
```

### Senior-level insight
Lab data (Lighthouse) and field data (CrUX, RUM) often disagree. Fix what real users see: collect data with the `web-vitals` library and segment by device, country and page. Lighthouse does not measure INP directly (it uses TBT as a proxy). Also CWV shifts caused by user interaction within 500 ms are not counted in CLS.

### Follow-ups interviewers ask
- Why did INP replace FID? FID measured only the first input's delay.
- How do you measure in production? `web-vitals` library plus RUM.
- What is TBT? Lab proxy: blocking time of long tasks between FCP and TTI.

## How do you optimize images, fonts and JavaScript bundles? {senior}

### Short answer
Serve the right image size and format with responsive `srcset`, lazy-load below-the-fold images, and preload the hero. Self-host a few subsetted WOFF2 fonts with `font-display`. For JS, ship less: tree-shake, split, compress and remove unused dependencies.

### Deep dive
**Images**
- AVIF or WebP over JPEG/PNG where supported, with fallbacks through `<picture>`.
- `srcset` and `sizes` so phones do not download desktop images.
- `loading="lazy"` and `decoding="async"` for offscreen images, but never on the LCP image.
- Set dimensions to avoid CLS. Next.js `<Image>` does most of this.

**Fonts**
- WOFF2, subset to needed glyphs, limit weights.
- `font-display: swap` (or `optional`) avoids invisible text.
- Preload the one critical font with `crossorigin`.

**JS bundles**
- Analyze with `webpack-bundle-analyzer` or `source-map-explorer`.
- Tree-shaking needs ES modules and `sideEffects: false`.
- Replace heavy libraries (moment with date-fns or Day.js, full lodash with per-method imports).
- Brotli compression is usually smaller than gzip.
- Modern build target to avoid shipping old polyfills.
- Remove duplicate packages in the lockfile.

```html
<picture>
  <source type="image/avif" srcset="a-480.avif 480w, a-960.avif 960w" sizes="(max-width: 600px) 480px, 960px">
  <img src="a-960.jpg" width="960" height="540" alt="..." loading="lazy">
</picture>
```

### Senior-level insight
Set a **performance budget** (for example, 170 KB of compressed JS on the critical path) and enforce it in CI. Bytes of JS cost more than bytes of images because JS must also be parsed, compiled and executed, which is slow on low-end phones. Always test with CPU throttling, not only on a fast laptop.

### Follow-ups interviewers ask
- How does tree-shaking work? Static analysis of ES `import/export`, dead code removed.
- Why is JS more costly than an image of equal size? Parse and execute cost.
- How do you cut third-party cost? Defer, facade, Partytown, or remove.

## How do code splitting and lazy loading work, and how do you do them well in React and Next.js? {senior}

### Short answer
Code splitting breaks the bundle into chunks loaded on demand, using dynamic `import()`. Lazy loading means loading a chunk or resource only when needed, like a route or a modal. This lowers the initial JS and speeds up first load.

### Deep dive
Bundlers (webpack, Vite/Rollup, Turbopack) turn every `import()` into a separate chunk. Split points: routes (the best default), heavy components (charts, editors, maps), and rarely used features.

```jsx
import { lazy, Suspense } from 'react';
const Chart = lazy(() => import('./Chart'));

function Dashboard() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Chart />
    </Suspense>
  );
}
```

In Next.js, the App Router splits by route automatically, and `next/dynamic` lazy loads components (with `ssr: false` for browser-only code). Server Components send no component JS to the client at all, which is the biggest saving.

To avoid a loading delay after click, **prefetch**: `<Link>` prefetches visible routes, or call `import('./Chart')` on hover. Webpack supports magic comments such as `/* webpackPrefetch: true */`.

Chunk strategy: put stable vendor code in its own chunk for long-term caching, and avoid too many tiny chunks.

### Senior-level insight
Over-splitting creates **waterfalls**: chunk A loads, then imports chunk B, and so on. Prefer splitting at route level and preloading predictable next steps. Handle failure too: a user with an old tab after a deploy gets a 404 for a chunk that no longer exists. Catch `ChunkLoadError` and reload. Also, lazy loading above-the-fold content hurts LCP.

### Follow-ups interviewers ask
- What does `Suspense` do here? Shows a fallback while the chunk loads.
- How do you stop a flash of loading UI? Prefetch on hover, or use transitions.
- How does the App Router help? Server Components stay on the server.

## How do IntersectionObserver and list virtualization work, and when do you need each? {senior}

### Short answer
`IntersectionObserver` tells you asynchronously when an element enters or leaves the viewport, without scroll listeners. Virtualization renders only the visible rows of a long list and fakes the rest with spacing, so DOM size stays small.

### Deep dive
Before IntersectionObserver, people listened to `scroll` and called `getBoundingClientRect()`, which forces layout and runs on the main thread constantly. The observer is computed by the browser and batched.

```js
const io = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (e.isIntersecting) {
      e.target.src = e.target.dataset.src;
      io.unobserve(e.target);
    }
  }
}, { rootMargin: '200px' });
document.querySelectorAll('img[data-src]').forEach(img => io.observe(img));
```

Uses: lazy images, infinite scroll (observe a sentinel at the bottom), impression tracking, pausing videos.

**Virtualization** (`react-window`, `@tanstack/react-virtual`): a list of 50,000 rows would create 50,000 nodes. Instead, you compute which rows fit the scroll offset (plus overscan), render only those inside a container with the total height, and position them with `transform`. Variable row height needs measuring and is harder. Also consider CSS `content-visibility: auto` as a cheaper option for moderate lists.

### Senior-level insight
Virtualization breaks browser find-in-page, accessibility (screen readers see only some rows), and anchor links. Use proper ARIA (`aria-rowcount`, `aria-rowindex`). Try pagination first when the product allows it. For infinite scroll, also cap memory by dropping very old pages, and keep scroll position when going back.

### Follow-ups interviewers ask
- Why not use scroll events? Layout reads on each event, main thread cost.
- What is `rootMargin`? Expands the trigger area to load early.
- When is virtualization not worth it? Under a few hundred simple rows.

## How do you find and fix memory leaks in a browser app? {senior}

### Short answer
Leaks happen when objects stay reachable and the garbage collector cannot free them: forgotten listeners, timers, detached DOM nodes, closures and growing caches. You find them in DevTools with heap snapshots and allocation timelines, comparing before and after repeating an action.

### Deep dive
The GC frees objects that are not reachable from roots. A leak is unwanted reachability.

Common causes:
- `addEventListener` on `window` or `document` without removal.
- `setInterval`, subscriptions, WebSocket handlers not cleaned up.
- **Detached DOM nodes**: removed from the page but still referenced in a variable or closure.
- Global or module-level arrays/Maps that only grow (use `WeakMap` / `WeakRef` where fitting).
- Closures that capture big objects.
- In React: missing cleanup in `useEffect`.

```js
useEffect(() => {
  const onResize = () => setW(window.innerWidth);
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}, []);
```

Workflow in Chrome DevTools:
1. Memory tab, take a heap snapshot.
2. Repeat the suspected action (open and close a modal) several times.
3. Take a second snapshot and use the "Comparison" view, or filter "Detached" to see detached nodes.
4. Check the **Retainers** panel to see who holds the object.
5. Use the Performance panel with the Memory checkbox: a sawtooth that climbs over time means a leak.

`AbortController` helps: pass its `signal` to listeners and `fetch` to cancel them all together.

### Senior-level insight
Force a GC with the trash can icon before snapshots so you do not chase garbage that is just not collected yet. A growing heap alone does not prove a leak; the number of retained objects after a full GC does. In SPAs, leaks hide in route changes, so test navigation loops. Production: track `performance.memory` (Chrome) or `measureUserAgentSpecificMemory` in RUM for long sessions.

### Follow-ups interviewers ask
- WeakMap vs Map? WeakMap keys do not stop GC.
- How do you profile CPU? Performance panel, flame chart, bottom-up view.
- How does `AbortController` help? One signal cancels many things.

## What are resource hints (preload, prefetch, preconnect, dns-prefetch), and how do you use them without hurting performance? {senior}

### Short answer
`preconnect` opens a connection early. `dns-prefetch` only resolves DNS. `preload` fetches a resource needed on this page, with high priority. `prefetch` fetches something for a likely future navigation at low priority. Overusing them wastes bandwidth and can delay important resources.

### Deep dive
```html
<link rel="preconnect" href="https://cdn.example.com" crossorigin>
<link rel="dns-prefetch" href="https://analytics.example.com">
<link rel="preload" href="/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/hero.avif" as="image" fetchpriority="high">
<link rel="prefetch" href="/checkout.js">
<link rel="modulepreload" href="/main.js">
```

- **preconnect**: saves DNS + TCP + TLS, good for the 1-2 third-party origins you surely use. Idle connections close after a short time, so it is wasteful if unused.
- **preload**: for late-discovered critical assets: fonts (found only after CSS), the LCP background image, key chunks. You must set `as`, and `crossorigin` for fonts, or the browser fetches twice.
- **prefetch**: low priority, runs in idle time, cached for the next page.
- **fetchpriority** (`high`/`low`) adjusts priority of normal elements.
- Speculation Rules API (`<script type="speculationrules">`) enables prefetch or prerender of next pages in supporting browsers.

### Senior-level insight
Preloading everything makes nothing a priority. Chrome warns in the console when a preloaded resource is unused within a few seconds. Check the Network panel "Priority" column and waterfall before and after. Preconnect more than about 4 origins and you burn connections. Also `preload` for a resource requested with different credentials mode fails to match, causing a double download.

### Follow-ups interviewers ask
- Preload vs prefetch? Current page critical vs future page likely.
- Why does a font preload need `crossorigin`? Fonts are fetched in CORS mode.
- What is the Speculation Rules API? Declarative prefetch and prerender of next pages.
