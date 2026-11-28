---
id: frontend-system-design
title: Frontend System Design
group: Design & Practice
icon: 🖼️
summary: The RADIO framework and full frontend designs: feed, autocomplete, chat, media UIs, collaborative editor, whiteboard, dashboards, e-commerce, Kanban, tables, design systems, micro-frontends, offline-first and cross-cutting concerns.
---

## How do you approach a frontend system design interview? What is the RADIO framework? {mid}

### Short answer
I use RADIO: Requirements, Architecture, Data model, Interface (API), Optimizations. I first clarify what we build and what matters (devices, scale, offline, accessibility), then draw components and data flow, define the state and API shapes, and finish with performance, accessibility and failure handling. It keeps me structured and shows trade-offs.

### Deep dive
1. **Requirements**: functional (what the user does), non-functional (latency, device, network, SEO, a11y, i18n), and scope. Ask: how many items, how often does data change, mobile or desktop, real-time needed?
2. **Architecture**: a box diagram. Client components (view, state store, data layer, cache), server pieces (REST/GraphQL/WebSocket), CDN. Say which part renders where (CSR, SSR, streaming).
3. **Data model**: entities, normalised vs nested, which state is server state (cached, shared) and which is UI state (local). Where it lives: URL, component state, store, IndexedDB.
4. **Interface**: component props (public API of the main components) and network API (endpoints, pagination, errors, events).
5. **Optimizations**: loading (code splitting, lazy load, prefetch), rendering (virtualization, memo), network (batching, caching, debounce), perceived speed (skeletons, optimistic updates), a11y, security.

A short template to say out loud: "Let me confirm requirements, then sketch the architecture, define the data model and API, and spend the last part on optimisation and edge cases."

### Senior-level insight
Time-box it: about 5 minutes requirements, 10 architecture, 10 data and API, 10 deep dive on the hardest part. Do not try to cover everything. Pick the two or three risky parts (for example, ordering of real-time updates, or rendering 100k rows) and go deep, and state trade-offs with reasons ("I choose cursor pagination because offsets break when items are inserted"). A mid-level answer lists libraries; a senior answer explains constraints and what would change the decision.

### Follow-ups interviewers ask
- How do you decide between client and server state? Shared and cached vs local and ephemeral.
- What do you cut if time is short? Nice-to-have features, not error handling or a11y.
- How do you handle ambiguity? Ask, then state assumptions.

## Design a news feed with infinite scroll. {senior}

### Short answer
Use cursor-based pagination, an IntersectionObserver sentinel to load the next page, a virtualized or windowed list to keep the DOM small, and a normalised cache keyed by post id. Handle new posts, deletes, and scroll position restore. Server provides a cursor and the client never relies on page numbers.

### Deep dive
**Architecture**: Feed container, a `PostList` (virtualized), `PostCard`, a data hook (`useInfiniteQuery`-style), and a normalised store `{ postsById, feedIds, cursor }`.

**API**:

```
GET /feed?cursor=abc&limit=20
-> { items: [{ id, author, text, media, likeCount, likedByMe }], nextCursor: "def", hasMore: true }
POST /posts/:id/like   -> { likeCount, likedByMe }
```

**Data flow**: sentinel enters viewport (with `rootMargin: '800px'` to prefetch early) -> fetch next page -> append ids to `feedIds`, merge entities in `postsById` -> render. A like updates one entity, so every place that shows that post updates, and only that card re-renders.

```js
const io = new IntersectionObserver(([e]) => {
  if (e.isIntersecting && hasMore && !loading) loadMore();
}, { rootMargin: '800px' });
io.observe(sentinelEl);
```

**Trade-offs**:
- Cursor vs offset: offset duplicates or skips items when new posts arrive. Cursor is stable.
- Virtualization vs full DOM: virtualization keeps memory flat but needs measured or estimated heights (variable-height cards, images). Many apps keep the DOM and only unmount far-away media.
- New posts: show a "N new posts" pill instead of shifting the list under the user.

### Senior-level insight
Reserve image space (aspect ratio) to avoid layout shift that breaks the scroll position. Deduplicate by id when merging pages. Keep scroll position and the loaded pages on back navigation (cache in memory or `history.state`). Use `aria-busy`, `role="feed"` and `article` roles, and give keyboard users a way to skip past the feed to the footer, since infinite scroll traps focus. Pause videos that are off-screen and cancel in-flight requests on unmount.

### Follow-ups interviewers ask
- How do you handle a post deleted while loaded? Mark or remove by id from the store.
- How do you do optimistic likes? Update store first, roll back on error.
- How do you prefetch smartly? Observer margin plus idle-time fetch of the next page.

## Design an autocomplete/typeahead component. {senior}

### Short answer
Debounce keystrokes, cancel stale requests, cache results by query, and render a keyboard-accessible listbox using the ARIA combobox pattern. The server returns ranked suggestions for a prefix. Key risks are race conditions (old response arriving after a newer one) and accessibility.

### Deep dive
**Component API**:

```ts
<Autocomplete
  fetchSuggestions={(q: string, signal: AbortSignal) => Promise<Item[]>}
  onSelect={(item) => void}
  minChars={2} debounceMs={200} />
```

**Data flow**: input change -> update local text immediately -> debounce 150 to 300 ms -> check cache (`Map<query, Item[]>`) -> otherwise fetch with `AbortController`, aborting the previous request -> set results -> render list -> arrow keys move `activeIndex` -> Enter selects.

```js
let ctrl;
async function search(q) {
  if (cache.has(q)) return setResults(cache.get(q));
  ctrl?.abort();
  ctrl = new AbortController();
  try {
    const res = await fetch(`/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
    const data = await res.json();
    cache.set(q, data); setResults(data);
  } catch (e) { if (e.name !== 'AbortError') setError(e); }
}
```

**Server side**: a trie or an index (Elasticsearch prefix queries, Redis sorted sets) ranked by popularity. A CDN can cache popular short prefixes.

**Trade-offs**: debounce reduces load but adds delay; throttle gives steadier feedback. Client cache makes backspace instant. For small data sets (under about a few thousand items) filter locally with no network. Highlight the matched part using safe text splitting, not `innerHTML`.

### Senior-level insight
Accessibility: input has `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`; the list is `role="listbox"` with `role="option"` items. Focus stays on the input. Handle IME composition (`compositionstart/end`) so you do not search mid-composition for Chinese or Japanese. Ignore responses whose query no longer equals the current input, even with abort. Handle empty and error states, and keep the previous results visible while loading to avoid flicker.

### Follow-ups interviewers ask
- Debounce or throttle? Debounce for search; throttle for scroll or resize.
- How do you rank results? Server-side by popularity and personalisation; client only highlights.
- How would you test it? Fake timers, race condition tests, keyboard tests.

## Design a chat/messaging UI like WhatsApp Web or Slack. {senior}

### Short answer
Use a WebSocket for real-time delivery with a REST fallback for history, optimistic sending with client-generated ids, a reverse-infinite-scroll message list that is virtualized, and a store keyed by conversation. Handle ordering, duplicates, reconnect and unread counts.

### Deep dive
**Architecture**: conversation list, message list, composer, a connection manager (WebSocket with heartbeat and exponential backoff), a store `{ conversations, messagesByConv, unread }`, and a local outbox for unsent messages (IndexedDB for persistence).

**API and events**:

```
GET  /conversations/:id/messages?before=<cursor>&limit=30
WS client -> { type: "send", clientId, convId, text }
WS server -> { type: "message", id, clientId, convId, text, ts, seq }
WS server -> { type: "ack", clientId, id }
WS both   -> { type: "typing" | "read", convId, ... }
```

**Data flow (send)**: user hits Enter -> create message with `clientId` and status `sending` -> show it instantly -> send -> on `ack` replace the temp id with the real id and set `sent` -> on failure set `failed` with a retry button. Incoming messages with an existing `clientId` are merged, not duplicated.

**Ordering**: trust a server `seq` per conversation, not client clocks. If a gap in `seq` is detected after reconnect, fetch missed messages from the last seen `seq`.

**Trade-offs**:
- WebSocket vs SSE vs long polling: WebSocket is bi-directional and fine for chat; SSE is simpler for one-way streams and works well through proxies.
- Virtualization vs not: long history needs it, but variable height and scroll anchoring when loading older messages are tricky.

### Senior-level insight
Scroll behaviour is where most bugs live: when older messages are prepended, keep the visible message anchored (`overflow-anchor` or adjust `scrollTop` by the height difference). Auto-scroll to the bottom only if the user was already at the bottom, otherwise show a "new messages" button. Throttle typing events. Treat a presence indicator as best effort. Group media upload with progress and resumable upload. For end-to-end encryption, the client holds the keys and the server only relays ciphertext, which affects search and history sync.

### Follow-ups interviewers ask
- How do you handle offline sending? Outbox in IndexedDB, flush on reconnect.
- How do you guarantee no duplicates? `clientId` idempotency and server dedupe.
- How do you scale group chats with thousands of members? Fan-out on the server, client subscribes only to the open conversation plus summary channel.

## Design a media UI: an image carousel/gallery and a video player. {mid}

### Short answer
For a carousel, render only the current and neighbouring slides, use CSS scroll-snap or transforms for smooth motion, lazy load images with reserved aspect ratio, and make it keyboard and screen reader friendly. For a video player, build a custom control layer around the `<video>` element, use adaptive streaming (HLS or DASH), and keep playback state in one small store.

### Deep dive
**Carousel**:
- State: `index`, `slides`, `isDragging`. API: `<Carousel items index onChange loop autoPlay />`.
- Use CSS `scroll-snap-type: x mandatory` for native swipe, or `transform: translateX()` for custom animation (GPU friendly, avoids layout).
- Preload the next slide and lazy load the rest (`loading="lazy"`, `srcset` for sizes, blur placeholder).
- Looping trick: clone first and last slides, or use modulo on index with a window of 3 slides.
- Accessibility: `role="region"` with `aria-roledescription="carousel"`, previous/next buttons, pause for autoplay (WCAG requires a way to stop moving content), arrow key support, `aria-live="polite"` only when autoplay is off.

**Video player**:
- Architecture: `<video>` element, a `Controls` layer (play, seek bar, volume, captions, quality, fullscreen), a state store `{ playing, currentTime, buffered, volume, rate, quality, error }`.
- Streaming: HLS (via `hls.js` where needed, native in Safari) or DASH with multiple bitrates. The player picks quality by measured bandwidth (ABR) and buffer level.
- Seek bar: listen to `timeupdate` (about 4 times per second) but update the UI with `requestAnimationFrame`; show buffered ranges and thumbnail previews from a sprite sheet and VTT file.
- Events to analytics: play, pause, buffering time, startup time, errors.

### Senior-level insight
Autoplay is blocked by browsers unless muted. Always provide captions (`<track>`), keyboard shortcuts (space, arrows, `f`, `m`), and respect `prefers-reduced-motion`. On a slow network, startup time and rebuffering ratio are the key quality metrics. Pause the video when the tab is hidden or when scrolled off-screen, and release resources on unmount. For DRM content, use Encrypted Media Extensions with a licence server, and keep that logic out of the UI layer.

### Follow-ups interviewers ask
- How do you avoid layout shift in a gallery? Fixed aspect ratio boxes.
- How does adaptive bitrate work? Client measures throughput and switches renditions per segment.
- How do you build a thumbnail preview on hover? Sprite sheet plus time-to-position mapping.

## How would you design a collaborative editor like Google Docs, and what are OT and CRDT? {staff}

### Short answer
Multiple users edit the same document, so concurrent changes must converge to the same result. Operational Transformation (OT) uses a central server that transforms operations against each other. CRDTs give every character or element a unique id so operations commute and merge with no central ordering. The client applies local edits instantly and syncs in the background.

### Deep dive
**Architecture**: editor view (ProseMirror, Slate, Tiptap or Lexical) -> local document model -> sync engine -> WebSocket -> server (persist operations, broadcast) -> presence layer (cursors, selections) kept separate from the document.

**OT idea**: user A inserts "x" at position 2, user B deletes position 1 at the same time. Without care, positions shift and results differ. The server transforms B's operation against A's so both end with the same text. It needs a central server to order operations, and a carefully proven transform function for every pair of operation types. Google Docs uses OT.

**CRDT idea**: each character has a unique, ordered id (for example, (siteId, counter) plus a position relative to neighbours). Inserts say "after character X"; deletes mark a tombstone. Because operations are commutative and idempotent, any order of arrival gives the same state. Libraries: Yjs, Automerge.

```js
// Yjs sketch
const ydoc = new Y.Doc();
const ytext = ydoc.getText('body');
new WebsocketProvider('wss://sync.example.com', 'doc-42', ydoc);
ytext.insert(0, 'Hello');   // merged automatically with other clients
```

**Trade-offs**:
- OT: smaller documents and mature, but complex and server-centric.
- CRDT: great for offline and peer-to-peer, but metadata and tombstones grow, so you need compaction or snapshots.
- Presence (cursors) is ephemeral: do not store it in the document; send it over a throttled side channel.

### Senior-level insight
Never block typing on the network. Store snapshots plus an operation log, so loading a document does not replay thousands of operations. Use an undo stack per user, not global. Intent preservation is the hard part (for example, formatting while someone deletes the same range). Permissions, comments anchored to ranges, and version history all depend on stable ids, which CRDTs provide naturally. In an interview, it is fine to say you would use Yjs and explain why, instead of inventing your own algorithm.

### Follow-ups interviewers ask
- What happens offline for an hour? CRDT merges on reconnect; OT needs the server to rebase.
- How do you show remote cursors? Awareness protocol, positions mapped through edits.
- How do you scale to many editors on one doc? One room per document, sharded by doc id.

## Design a whiteboard like Excalidraw or Figma. {staff}

### Short answer
Model the board as a list of shape objects with ids, render them on a canvas (or SVG for few shapes), keep the camera (pan and zoom) separate from the document, and sync shape changes with a CRDT or last-write-wins per property. Performance depends on rendering only what is visible and redrawing only what changed.

### Deep dive
**Data model**:

```ts
type Shape = { id: string; type: 'rect'|'ellipse'|'arrow'|'text'|'path';
               x: number; y: number; w: number; h: number; angle: number;
               z: string; // fractional index for ordering
               props: Record<string, unknown>; version: number };
type Board = { shapes: Record<string, Shape>; camera: { x: number; y: number; zoom: number } };
```

**Rendering**: Canvas 2D for thousands of shapes (WebGL for very large scenes like Figma). SVG is simpler and good for accessibility, but gets slow beyond a few thousand nodes. Use two layers: a static canvas for committed shapes and an interactive layer for the selection and the shape being dragged. Cull shapes outside the viewport, and use `requestAnimationFrame` batching.

**Interaction**: a state machine for tools (select, draw, pan). Hit testing with a spatial index (quadtree or R-tree). Transform coordinates between screen and world space using the camera. Transform handles for resize and rotate.

**Sync**: send small operations (`update shape id, props`). Conflict rule: per-property last-writer-wins with a logical clock, which works well here because two people rarely change the same property of the same shape. Z-order uses fractional indexing so inserts do not renumber everything. Pointer cursors are ephemeral and sent throttled (about 20 to 30 Hz) over a separate channel.

**Trade-offs**: LWW is simple but can lose a concurrent edit; full CRDT merging is heavier. Undo/redo should be per user, built on inverse operations.

### Senior-level insight
Keep pointer events fast: do not update React state per mousemove for the dragged shape; mutate a transient state and commit on pointer up (while still sending throttled previews). Use `devicePixelRatio` for sharp canvas, and offscreen canvases or caches for complex shapes. Autosave through a debounced snapshot, and export to SVG/PNG from the same data model. Accessibility on canvas is limited, so provide a shape list or keyboard navigation as an alternative.

### Follow-ups interviewers ask
- Canvas vs SVG vs WebGL? Count of objects and need for DOM features.
- How do you do undo with multiple users? Per-user stack of inverse operations.
- How do you handle a very large board? Tiles, culling, level of detail.

## Design a real-time dashboard and a notification center. {senior}

### Short answer
Pick the transport by direction and frequency: Server-Sent Events or WebSocket for push, polling for simple cases. Batch updates on the client (render at most once per frame or per second), keep a rolling window of data, and render charts efficiently. A notification center is the same pattern with a list, unread count and read state.

### Deep dive
**Real-time dashboard**:
- Architecture: widgets subscribe to topics through one shared connection manager (one WebSocket, many subscriptions). Store: `{ seriesById: { cpu: [{t, v}, ...] }, connection }`.
- Server sends deltas, for example `{ topic: "cpu", t: 1710000000, v: 63 }`. On connect, the client first fetches a snapshot by REST, then applies deltas that have a higher sequence number, so no data is missed or double counted.
- Client rate control: collect messages in a buffer and flush once per `requestAnimationFrame` or every 500 ms. Down-sample on the server or client for charts (for example, LTTB algorithm) so you plot a few hundred points, not 100k.
- Charts: Canvas or WebGL for high frequency; SVG for a small number of points. Keep a ring buffer for the last N minutes.
- Resilience: reconnect with backoff, show "stale since 12:03" when data is old, pause updates when the tab is hidden.

**Notification center**:
- API: `GET /notifications?cursor=`, `POST /notifications/read` (ids or all), push via WebSocket or SSE, plus Web Push for background.
- State: `{ byId, order, unreadCount }`. Marking as read is optimistic. Group similar items ("5 people liked your post").
- UI: bell with badge (`aria-live="polite"` for new items, with a cap such as "99+"), a dropdown list with infinite scroll, and a toast for urgent ones.

### Senior-level insight
Choose SSE when you only need server-to-client updates: it reuses HTTP, reconnects automatically with `Last-Event-ID`, and works with most proxies. WebSocket is better for two-way and low latency. Watch for memory leaks from unbounded arrays and from subscriptions not cleaned up. Throttle notification toasts to avoid spam, sync the unread count across tabs with `BroadcastChannel`, and let users control preferences by channel.

### Follow-ups interviewers ask
- How do you avoid missing events between snapshot and stream? Sequence numbers or timestamps.
- Polling or push? Polling for low frequency and simplicity, push for freshness.
- How do you keep many tabs efficient? One connection through a SharedWorker or leader tab.

## Design an e-commerce product listing page and shopping cart. {senior}

### Short answer
The listing is SEO-critical, so render it on the server (SSR or ISR) with URL-driven filters, sort and pagination, then enhance on the client. The cart is a mix of local state and server truth: optimistic updates, price and stock validated on the server, and a persisted cart for guests and logged-in users.

### Deep dive
**Listing**:
- URL is the source of truth: `/shoes?brand=nike&size=10&sort=price_asc&page=2`. This gives shareable links, back button support and crawlable pages.
- API: `GET /products?brand=nike&sort=price_asc&cursor=...` returns `{ items, facets: { brand: [{value, count}] }, total, nextCursor }`. Facet counts come from the search engine (Elasticsearch/Algolia).
- Client: filter changes update the URL, trigger a fetch (keep the previous results visible while loading), debounce price sliders. Images use responsive `srcset` and lazy loading, with a fixed aspect ratio. Prefetch the product page on hover.
- Canonical tags for filter combinations, and structured data (`Product`, `Offer`) for rich results.

**Cart**:
- Data: `{ items: [{ skuId, qty }], currency }`. Keep only ids and quantity on the client; the server computes prices, taxes, discounts and returns a priced cart.
- API: `PUT /cart/items/:sku { qty }` (idempotent), `GET /cart`, `POST /cart/merge` on login.
- Flow: click Add -> optimistic increment -> request -> reconcile with server response; if stock is gone, show an inline message and revert.
- Persistence: guest cart in a cookie id with server-side storage (or localStorage); merge on login. Sync across tabs with the `storage` event or `BroadcastChannel`.

**Trade-offs**: SSR/ISR gives speed and SEO but personalised prices need client or edge fetch after load. Server-priced carts are safe but add latency, so optimistic UI hides it.

### Senior-level insight
Never trust client prices. Handle the "price changed" and "out of stock" cases at checkout clearly. Use an idempotency key for the order submit button to prevent double charges. Measure Core Web Vitals on listing pages, as LCP images matter for revenue. Keep a11y for filters (a labelled `fieldset`, announce result counts with `aria-live`).

### Follow-ups interviewers ask
- How do you keep filters and URL in sync? Parse URL into state, never duplicate.
- How would you do infinite scroll vs pagination here? Pagination is better for SEO and returning to a position.
- How do you handle flash sale stock? Server reservation with expiry, clear error states.

## Design a Kanban board with drag and drop. {senior}

### Short answer
Model columns and cards with ordered ids, implement drag and drop with pointer events (or a library like dnd-kit), update the UI optimistically, and persist the new position using fractional ordering so one move changes only one record. Add keyboard support for accessibility.

### Deep dive
**Data model** (normalised):

```ts
type Board = {
  columns: Record<string, { id: string; title: string; cardIds: string[] }>;
  cards: Record<string, { id: string; title: string; columnId: string; rank: string }>;
  columnOrder: string[];
};
```

**API**: `PATCH /cards/:id { columnId, afterId?, beforeId? }` or `{ rank }`. The server returns the final rank. With ranks as strings ("fractional indexing", like LexoRank), inserting between two cards computes a key between their keys, so no mass renumbering is needed.

**Interaction flow**: pointer down starts a drag after a small distance (so clicks still work) -> render a drag overlay following the pointer (`transform`, not top/left) -> compute the drop target by hit testing column and card midpoints -> show a placeholder -> on drop, update state optimistically -> send PATCH -> on failure roll back and show a message. Auto-scroll when near the edges.

**Trade-offs**:
- HTML5 Drag and Drop API: easy but poor on touch devices and hard to style. Pointer events or dnd-kit: more code, much more control.
- Array index vs rank: arrays are simple locally, but concurrent moves from two users conflict. Ranks give clean merges.
- Large boards: virtualize long columns.

### Senior-level insight
Keyboard accessibility is a must: focus a card, press Space to lift, arrows to move, Space to drop, Escape to cancel, with `aria-live` announcements ("Card moved to In Progress, position 2 of 5"). Real-time collaboration means applying remote moves while the local user is dragging, so keep the dragged card's identity stable. Rebalance ranks occasionally when keys grow long. Use `touch-action: none` on handles so touch dragging does not scroll the page.

### Follow-ups interviewers ask
- How do you resolve two users moving the same card? Last write wins by server order, notify the loser.
- How do you handle a failed move? Roll back to the previous snapshot.
- How would you add real-time updates? WebSocket events by board id, merged into the store.

## Design a data table that handles 100k rows (virtualization, sorting, filtering). {senior}

### Short answer
Never render all rows. Use windowing (virtualization) so only visible rows plus a small buffer are in the DOM, and push sorting, filtering and pagination to the server when data is large. Keep column definitions declarative and memoize cell rendering.

### Deep dive
**Component API** (like TanStack Table or AG Grid):

```ts
<DataTable
  columns={[{ id: 'name', header: 'Name', accessor: r => r.name, sortable: true, width: 200 }]}
  rowCount={total}
  getRows={(range: {start: number; end: number}, sort, filters) => Promise<Row[]>}
  rowHeight={40} />
```

**Virtualization**: a scroll container has an inner spacer of height `rowCount * rowHeight`. On scroll, compute `start = floor(scrollTop / rowHeight)`, render rows `start - overscan` to `end + overscan`, positioned with `transform: translateY(...)`. With 100k rows you keep about 30 to 50 DOM rows. Variable height needs measured sizes and an estimate cache. Sticky header and columns are done with `position: sticky`.

**Data strategy**:
- Under about 10k rows: load all, sort and filter in the client (use a Web Worker if it blocks the UI).
- Larger: server-side. Request pages of rows by range (`GET /rows?offset=&limit=&sort=&filter=`), keep a block cache, show skeleton rows for blocks being loaded, and cancel requests when the user scrolls past.
- Sorting and filter state live in the URL so the view can be shared.

**Trade-offs**: virtualization breaks browser find (Ctrl+F) and can confuse screen readers. Offset paging is fine for random scroll access; cursor paging is better for changing data.

### Senior-level insight
Use `role="grid"` with `aria-rowcount`, `aria-rowindex` and `aria-colcount` so assistive tech understands the full size even when only a slice is in the DOM. Avoid re-rendering all cells on each scroll tick: memoize row components and keep row identity stable by id. Column resize, reorder and pinning make state grow, so persist user table settings. For exports, do it on the server, not by walking the DOM.

### Follow-ups interviewers ask
- How do you do inline editing? Edit state per cell, commit on blur, optimistic update.
- How do you handle row selection across pages? Store selected ids or "all except these ids".
- How would you test performance? Profile scroll with 100k rows, check frame times.

## How would you design a design system or component library, and when would you use micro-frontends? {senior}

### Short answer
A design system is design tokens plus accessible, themeable, well-documented components published as a versioned package. Micro-frontends split a large app into independently deployed pieces owned by different teams, loaded at runtime or build time. Both solve organisational scale, not technical elegance, so I use them only when the team size justifies the cost.

### Deep dive
**Design system**:
- Layers: tokens (colour, spacing, type as CSS variables) -> primitives (Button, Input, Dialog) -> patterns (forms, tables). Headless primitives (Radix, React Aria) handle behaviour and a11y; styling sits on top.
- API design: small, composable props; `asChild`/polymorphic `as`; controlled and uncontrolled modes; forward refs; no hidden global state; theme via CSS variables for runtime theming and dark mode.
- Delivery: monorepo package, ESM with tree-shaking and `sideEffects: false`, TypeScript types, Storybook for docs and visual regression tests (Chromatic or Playwright), semantic versioning with changesets, codemods for breaking changes.

**Micro-frontends**:
- Integration options: build-time npm packages (simple but couples releases), runtime Module Federation, iframes (strong isolation, poor UX), Web Components, or server-side composition (edge includes).
- Contracts: shared shell owns routing, auth and layout; teams own routes or widgets. Cross-app communication through URL, custom events or a small typed event bus, not shared global state.
- Share React and the design system as singletons to avoid downloading twice and to avoid two Reacts breaking hooks.

**Trade-offs**: independent deploys and team autonomy vs duplicate dependencies, inconsistent UX, harder performance and harder debugging.

### Senior-level insight
Most companies that adopt micro-frontends early regret it; a well-structured monorepo with clear ownership (and independent CI) often gives 80 percent of the benefit. The design system succeeds when adoption is easy: good docs, escape hatches, and a team that treats product teams as customers. Track usage with analytics on component imports, and deprecate gradually. Version drift between apps is the main long-term cost, so decide upgrade policy upfront.

### Follow-ups interviewers ask
- How do you theme without rebuilding? CSS variables.
- How do you prevent style clashes in micro-frontends? Scoped CSS, CSS modules, shadow DOM, naming conventions.
- How do you handle shared auth state? Shell owns it and passes it by contract.

## How do you design offline-first and PWA apps, and structure state in a large frontend? {staff}

### Short answer
Offline-first means the local database is the source the UI reads from, and the network syncs in the background. Use a service worker for assets and API caching, IndexedDB for data, and an outbox queue for writes. For state architecture, separate server state, client UI state, URL state and form state, and use the right tool for each.

### Deep dive
**Offline and PWA**:
- App shell: a service worker precaches JS, CSS and the shell (Workbox). Use cache-first for hashed static assets, stale-while-revalidate for API reads, and network-first for critical fresh data.
- Data: IndexedDB (via Dexie or idb) stores entities. UI reads local data first, then refreshes from the server.
- Writes: put each mutation in an outbox with an idempotency key, update the UI optimistically, and flush when online (Background Sync where available, or on the `online` event). Mark items `pending`, `synced` or `failed`.
- Conflicts: last-write-wins with version numbers or timestamps for simple data; field-level merge or CRDTs for rich data; ask the user for rare, important conflicts.
- Also: web app manifest for install, push notifications, storage quota handling, and a clear offline indicator.

**State architecture**:
1. **Server state** (cached remote data): TanStack Query or SWR, with keys, stale time, invalidation.
2. **URL state**: filters, tabs, pagination, so links are shareable.
3. **Local UI state**: `useState` or `useReducer` close to the component.
4. **Global client state**: small store (Zustand, Redux Toolkit) only for truly app-wide things such as the session and theme.
5. **Form state**: React Hook Form or similar with schema validation (Zod).

### Senior-level insight
A common mistake is copying server data into Redux and then writing sync logic by hand; a query cache does that better. Service worker update flow needs care: a new version waits until old tabs close, so show a "Reload to update" prompt and avoid breaking a running page with mismatched assets. Test offline modes in the browser dev tools, including flaky "lie-fi" connections, which are worse than fully offline. Plan schema migrations for IndexedDB and clear data on logout.

### Follow-ups interviewers ask
- Cache-first or network-first? By data type: assets vs fresh data.
- How do you handle a failed queued write? Retry with backoff, then surface to the user.
- When is Redux still useful? Complex client-only workflows with many cross-cutting updates.

## How do you handle performance budgets, accessibility, i18n, error handling and observability in any frontend design? {staff}

### Short answer
I treat these as requirements from the start, not polish at the end. Set measurable performance budgets enforced in CI, build accessibility into component APIs, design for locale and direction early, use layered error handling (error boundaries, retries, fallbacks), and instrument with real user monitoring, logging and tracing.

### Deep dive
**Performance budgets**: example targets: LCP under 2.5 s, INP under 200 ms, CLS under 0.1 (the Core Web Vitals "good" thresholds), and a JS budget such as 170 KB compressed on the critical path for mobile (pick your own number from your users' devices). Enforce with Lighthouse CI or `bundlesize` checks in CI, and track field data with the `web-vitals` library. Techniques: code splitting per route, lazy load below the fold, image optimisation, font subsetting, preconnect and preload for the LCP resource, avoiding long tasks over 50 ms.

**Accessibility**: semantic HTML first, ARIA only when needed, visible focus, keyboard paths for every action, colour contrast (4.5:1 for normal text), labels for inputs, focus management in dialogs and route changes, `prefers-reduced-motion`. Automated checks (axe) catch only part of issues, so add manual keyboard and screen reader testing.

**i18n**: externalise strings (ICU message format for plurals), use `Intl` for dates, numbers and currency, support RTL with CSS logical properties (`margin-inline-start`), allow text expansion (German can be 30 percent longer), load locale bundles lazily, and avoid concatenating strings.

**Error handling**: error boundaries per feature area, typed API errors, retry with exponential backoff and jitter for idempotent calls only, graceful degradation (show cached data), user-friendly messages with a recovery action, and form-level plus field-level validation.

**Observability**: Sentry-style error tracking with source maps and release tags, structured client logs, RUM for vitals by route, device and country, tracing with a request id passed from client to backend, feature flags and staged rollouts, and alerts on error rate and vitals regressions.

### Senior-level insight
The point is to make the good path the default: lint rules for a11y, a component library with built-in accessibility, CI budgets that fail the build, and a dashboard the team actually reads. Always say what you would measure to know the design works. Do not log personal data, sample noisy events, and watch the cost of third-party scripts, as they often dominate main-thread time.

### Follow-ups interviewers ask
- How do you set a budget? From user device data and business goals, then ratchet down.
- How do you test accessibility? Automated axe checks plus keyboard and screen reader passes.
- How do you debug a production-only error? Source maps, breadcrumbs, request ids, session replay with privacy controls.
