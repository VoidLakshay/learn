---
id: nextjs-rendering
title: Next.js & Rendering Strategies
group: Frontend
icon: ▲
summary: CSR, SSR, SSG, ISR and streaming, hydration, App Router, Server Components, caching layers, Server Actions, middleware, auth, deployment and production pitfalls in Next.js.
---

## What are CSR, SSR, SSG, ISR and streaming SSR, and how do you choose between them? {mid}

### Short answer
They differ in WHERE and WHEN the HTML is produced. CSR builds HTML in the browser, SSR builds it on the server per request, SSG builds it once at build time, ISR is SSG that refreshes in the background, and streaming SSR sends HTML in chunks as data becomes ready. I choose by how personal and how fresh the data is, and by how much SEO and first paint matter.

### Deep dive
- **CSR**: the server sends an almost empty HTML shell plus JS. The browser fetches data and renders. Cheap to host, but slow first paint and weak SEO for crawlers that do not run JS well.
- **SSR**: on each request the server fetches data, renders HTML, and the browser hydrates it. Good for personalised or fast-changing pages. Cost: every request uses server CPU, and TTFB depends on your slowest data call.
- **SSG**: HTML is built at build time and served from a CDN. Fastest and cheapest. Bad when content changes often or there are millions of pages.
- **ISR**: a static page has a `revalidate` time or a tag. After it expires, the next request gets the stale page and a rebuild runs in the background (stale-while-revalidate). You get static speed with bounded staleness.
- **Streaming SSR**: the server sends the shell immediately and streams slow parts as they resolve, using React `Suspense`. It fixes the "one slow query blocks the whole page" problem of classic SSR.

A simple decision guide:

| Page | Choice |
|---|---|
| Marketing, docs, blog | SSG or ISR |
| Product page, catalogue | ISR with on-demand revalidation |
| Dashboard behind login | CSR or SSR with streaming |
| Search results, personalised feed | SSR with streaming |

### Senior-level insight
In the App Router these are not separate modes any more. A route is static unless it uses a dynamic API (`cookies()`, `headers()`, `searchParams`, uncached fetch). You mix them per component: a static shell with a streamed, dynamic hole. A senior answer talks about the real metrics (TTFB, LCP, INP) and the cost per request, not just the names. Also remember that SSR does not remove JS cost: you still pay hydration.

### Follow-ups interviewers ask
- Why can SSR hurt TTFB, and how does streaming help? See Streaming and Suspense question.
- How does ISR avoid rebuilding the whole site? See caching and revalidation question.
- What is hydration? See the next question.

## What is hydration, and why do hydration mismatches happen? {mid}

### Short answer
Hydration is React attaching event handlers and state to HTML that the server already rendered. React rebuilds the tree in the browser and expects it to match the server HTML. A mismatch happens when the first client render produces different output than the server did.

### Deep dive
During hydration React does not create DOM nodes. It walks the existing DOM and the virtual tree together, and reuses nodes. If the output differs, React logs a warning, and in recent versions it may throw away the server markup for that boundary and re-render on the client. That wastes the SSR work and can cause layout shift.

Common causes:
- Non-deterministic values in render: `Date.now()`, `Math.random()`, `new Date().toLocaleString()` (server timezone and locale differ from the user).
- Reading browser-only data during render: `window`, `localStorage`, `matchMedia`.
- Invalid HTML nesting, such as `<div>` inside `<p>`, which the browser fixes before React sees it.
- Browser extensions or CDNs that rewrite HTML.

The standard fix is to render the same thing first, then change after mount:

```jsx
'use client';
import { useState, useEffect } from 'react';

export function LocalTime({ iso }) {
  const [text, setText] = useState(iso); // same on server and first client render
  useEffect(() => {
    setText(new Date(iso).toLocaleString());
  }, [iso]);
  return <time dateTime={iso}>{text}</time>;
}
```

For values that are expected to differ, `suppressHydrationWarning` on that single element is an escape hatch. `useId` gives stable ids for server and client.

### Senior-level insight
Hydration cost grows with the amount of client JS and DOM. That is the main reason for Server Components, selective hydration with `Suspense`, and lazy loading below-the-fold widgets. Do not hide mismatches with `suppressHydrationWarning` everywhere. Also mention that a page can look ready but not respond to clicks until hydrated, which hurts INP.

### Follow-ups interviewers ask
- How do Server Components reduce hydration work? See Server vs Client Components.
- What is selective hydration? Suspense boundaries hydrate independently, see streaming question.
- How would you render a theme from localStorage without flicker? Inline script before hydration, or a cookie read on the server.

## What are the main differences between the Pages Router and the App Router? {mid}

### Short answer
The Pages Router uses `pages/` with `getServerSideProps` and `getStaticProps`, and every component is a client component. The App Router uses `app/`, built on React Server Components, nested layouts, streaming and the built-in `fetch` caching. It is the recommended default for new projects.

### Deep dive
Pages Router: each file is a route. Data is loaded at the page level by `getStaticProps`, `getServerSideProps` or `getStaticPaths`, then passed as props. All page JS ships to the browser and hydrates. `_app` and `_document` wrap pages, and layouts are done by hand.

App Router: folders define routes, with special files: `layout.tsx`, `page.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `route.ts`. Key differences:
- Components are Server Components by default. They can be `async` and fetch data directly.
- Layouts are nested and persist across navigation (no re-render, state kept).
- Loading and error UI are file conventions built on `Suspense` and error boundaries.
- Mutations can use Server Actions.
- More caching layers, with more rules to learn.

Both routers can live in the same app, so migration can be gradual. Route conflicts are not allowed between them.

### Senior-level insight
The App Router is not always the right call. It has a steeper mental model (server/client boundary, caching), and some libraries that rely on context or browser APIs need `'use client'` wrappers. For a team with an existing large Pages app that works, an incremental move route by route is safer than a rewrite. A senior answer names the trade: smaller client bundles and streaming vs more complexity and more ways to get stale data.

### Follow-ups interviewers ask
- How do you migrate step by step? Move route by route, share components, keep `pages/api` until replaced with route handlers.
- Where did `getServerSideProps` go? Async Server Components with dynamic APIs.
- How do layouts differ from `_app`? Nested and persistent per segment.

## What is the difference between Server Components and Client Components, and how does the "use client" boundary work? {senior}

### Short answer
Server Components run only on the server, send no JS for themselves, and can read data directly. Client Components are the normal React components that hydrate and handle state and events. `'use client'` at the top of a file marks the boundary: that file and everything it imports becomes part of the client bundle.

### Deep dive
Server Components render to a special format, the RSC payload, which describes the tree and holds references to client components. The browser merges it into the React tree. Their code, and the big libraries they use (markdown parsers, date libs, ORM), never reach the browser.

Rules:
- Server Components: can be `async`, use secrets, call the database. Cannot use `useState`, `useEffect`, event handlers or browser APIs.
- Client Components: can use hooks and events. They still render on the server for the first HTML, then hydrate.
- A Server Component can import and render a Client Component. A Client Component cannot import a Server Component, but it can receive one as `children` or a prop, because the server renders it first.
- Props crossing the boundary must be serialisable: no functions (except Server Actions), no class instances.

```tsx
// app/product/[id]/page.tsx  (server)
import { db } from '@/lib/db';
import AddToCart from './AddToCart';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const product = await db.product.findUnique({ where: { id } });
  return (
    <main>
      <h1>{product?.name}</h1>
      <AddToCart productId={id} /> {/* client island */}
    </main>
  );
}
```

### Senior-level insight
Push `'use client'` down to the smallest leaf (a button, a form), not the page. Putting it high in the tree pulls everything below it into the bundle. Use the `server-only` package to make the build fail if secret code is imported by a client file. Context providers must be client components, so wrap them in a small `Providers` file and pass server-rendered `children` through. A common mistake is passing a whole database object with sensitive fields as a prop: it all ends up in the HTML payload.

### Follow-ups interviewers ask
- Can a Client Component render a Server Component? Only as `children`/props.
- Where does state live then? In client leaves, URL, or the server.
- How does this affect third-party UI libraries? They often need a `'use client'` wrapper.

## How does data fetching work in the App Router, and what is request memoization? {senior}

### Short answer
In the App Router you fetch inside async Server Components, close to where the data is used, with `fetch` or a direct database call. React memoizes identical `fetch` calls (same URL and options) during a single render pass, so many components can ask for the same data without extra network calls.

### Deep dive
Instead of one `getServerSideProps` at the top, each component loads its own data. This avoids prop drilling, but it creates a risk of waterfalls: a parent awaits, then renders a child that awaits.

```tsx
// Waterfall: B waits for A
const a = await getA();
const b = await getB(a.id);

// Parallel when the calls are independent
const [user, posts] = await Promise.all([getUser(id), getPosts(id)]);
```

**Request memoization** is a React feature. During one server render, if two components call `fetch('/api/user/1')` with the same options, only one request goes out. It lives only for that request and is cleared after render. It only covers `fetch` with GET. For a database client (Prisma, SQL), wrap the function in React `cache()`:

```ts
import { cache } from 'react';
export const getUser = cache(async (id: string) => db.user.findUnique({ where: { id } }));
```

Now `generateMetadata` and the page can both call `getUser(id)` and the query runs once.

### Senior-level insight
Memoization is not the Data Cache. Memoization is per request and in memory. The Data Cache persists across requests. Mixing them up is a very common interview error. Also, `cache()` only works in Server Components, not in route handlers' separate calls from outside React. Prefer fetching in the server component that needs the data and use `Suspense` for slow parts, rather than a giant fetch at the top that blocks everything. Use `preload` patterns to start a fetch early when the waterfall is unavoidable.

### Follow-ups interviewers ask
- What is the Data Cache and how long does it live? See caching question.
- How do you avoid waterfalls? Parallel `Promise.all`, preload, Suspense.
- How do you share data between layout and page? `cache()` or fetch memoization.

## Explain the four caching layers in Next.js and how they interact. {staff}

### Short answer
There are four: request memoization (per render, in memory), the Data Cache (persisted `fetch` results on the server), the Full Route Cache (cached HTML and RSC payload of static routes), and the Router Cache (client-side cache of visited route segments). Each answers a different question, and the main skill is knowing which one is serving stale data.

### Deep dive
1. **Request memoization**: dedupes identical fetches inside one render. Lives for one request.
2. **Data Cache**: server-side, persistent across requests and deploys (depending on host). Stores `fetch` results. Controlled by `cache`, `next.revalidate` and `next.tags` options.
3. **Full Route Cache**: at build time, static routes are rendered to HTML and an RSC payload and stored. A route that uses dynamic APIs skips it. Revalidating data invalidates this too.
4. **Router Cache**: in the browser, in memory. It keeps the RSC payload of visited and prefetched segments so back/forward and repeat navigation are instant. It is cleared on refresh, and by `router.refresh()`, Server Actions that revalidate, or when cookies are set.

Defaults have changed between versions. In Next.js 14, `fetch` was cached by default. From Next.js 15, `fetch` requests, GET route handlers and the client Router Cache for page segments are no longer cached by default, and you opt in. Newer releases are also moving toward explicit caching with the `use cache` directive. Always check the docs for the version you run.

### Senior-level insight
When someone says "my page shows old data", walk the layers in order: browser Router Cache, Full Route Cache, Data Cache, then CDN in front. Also a CDN or reverse proxy is a fifth layer you control. Another trap: `revalidatePath` clears the server caches, but the user's already-open tab keeps its Router Cache until refresh or navigation rules apply. In `next dev` caching behaves differently, so test with `next build && next start`.

### Follow-ups interviewers ask
- How do you opt a route out of caching? Dynamic APIs, `cache: 'no-store'`, `export const dynamic = 'force-dynamic'`.
- Which layer is per-user? Router Cache only; the others are shared.
- How does this change in newer versions? Explicit opt-in caching.

## How does revalidation work in Next.js: time-based, on-demand, tags? {senior}

### Short answer
Time-based revalidation marks cached data as stale after N seconds and refreshes it in the background on the next request. On-demand revalidation lets you invalidate immediately with `revalidatePath` or `revalidateTag`, usually from a Server Action or webhook. Tags are the better tool because one tag can cover many pages.

### Deep dive
Time-based, stale-while-revalidate:

```ts
const res = await fetch(url, { next: { revalidate: 60, tags: ['products'] } });
```

The first request after 60 seconds still gets the old data, and a regeneration starts. The next request gets fresh data. This keeps latency low but means one user sees stale content.

On-demand:

```ts
'use server';
import { revalidateTag } from 'next/cache';

export async function updateProduct(id: string, data: FormData) {
  await db.product.update({ where: { id }, data: { name: String(data.get('name')) } });
  revalidateTag('products');
}
```

A CMS webhook can hit a route handler that calls `revalidateTag` after checking a shared secret. Pair a long `revalidate` as a safety net with tags for instant updates.

Tag design matters: `product:123`, `products`, `user:42:cart`. Fine-grained tags avoid purging too much.

### Senior-level insight
On self-hosted multi-instance setups, each instance has its own local cache by default, so an invalidation on one pod does not reach the others. You need a shared cache handler (for example Redis-backed) configured in `next.config`. Another point: revalidation after a mutation can race with replica lag in the database, so a page may re-cache old data. Revalidate after the write is committed and read from the primary if it matters. Also protect the revalidate endpoint, otherwise anyone can purge your cache and cause load spikes.

### Follow-ups interviewers ask
- How would you handle a thundering herd after a purge? Stale-while-revalidate, request coalescing, a shared cache.
- `revalidatePath` vs `revalidateTag`? Path is by URL, tag is by data.
- How does ISR work on a self-hosted server? Local file cache, needs shared handler for scale.

## What are Server Actions, and how do you use them safely? {senior}

### Short answer
Server Actions are async functions marked with `'use server'` that run on the server and can be called from forms or client code. Next.js turns each into a POST endpoint behind the scenes. They are convenient for mutations, but they are public HTTP endpoints, so you must validate input and check authorization inside every one.

### Deep dive
```tsx
// actions.ts
'use server';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';

const Schema = z.object({ title: z.string().min(1).max(100) });

export async function createPost(prev: unknown, formData: FormData) {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  const parsed = Schema.safeParse({ title: formData.get('title') });
  if (!parsed.success) return { error: 'Invalid title' };
  await db.post.create({ data: { title: parsed.data.title, authorId: session.userId } });
  revalidatePath('/posts');
  return { ok: true };
}
```

Use it in a form with `action={...}`; it works before hydration (progressive enhancement). On the client, `useActionState` handles returned state and `useFormStatus` or `useOptimistic` handle pending and optimistic UI.

Things to know:
- Arguments are serialised, so they come from the client and cannot be trusted.
- Next.js encrypts closed-over variables and blocks cross-origin calls by checking the Origin header, but this is not a replacement for auth.
- Actions run one at a time per client by default, so they are not ideal for fast parallel reads. Use route handlers or server components for reads.

### Senior-level insight
Treat every exported action like a public API: authenticate, authorize on the specific resource (not just "logged in"), validate with a schema, rate limit. Do not return raw errors or database messages. Never assume a hidden button means a protected action. For public APIs consumed by mobile apps or third parties, a Route Handler is better, since Server Action URLs are not a stable contract.

### Follow-ups interviewers ask
- Server Action vs Route Handler? Actions for in-app mutations, handlers for public or webhook APIs.
- How do you show optimistic UI? `useOptimistic`.
- How do you handle file uploads? FormData, but mind body size limits.

## What are Route Handlers, Middleware and the Edge runtime, and when do you use each? {senior}

### Short answer
Route Handlers (`route.ts`) are API endpoints in the App Router, using the Web Request and Response APIs. Middleware runs before a request is matched and is good for redirects, rewrites, headers and light checks. Edge runtime is a small, fast-starting V8 environment with limited APIs, and Node runtime is the full Node.js.

### Deep dive
Route Handler:

```ts
// app/api/health/route.ts
export async function GET() {
  return Response.json({ ok: true });
}
```

Use it for webhooks, public JSON APIs, file streaming, and anything a non-React client calls.

Middleware (`middleware.ts` at the root; renamed to `proxy` in newer Next.js versions, check your version) runs for every matching request, controlled by a `matcher`. Typical uses: redirect unauthenticated users, locale detection, A/B bucketing via cookie, setting security headers. It has to be fast because it is in front of everything.

Runtimes:
- **Edge**: starts in milliseconds, runs close to users, but has no `fs`, limited Node APIs, small size limit, and many database drivers do not work. Fine for JWT verification and header logic.
- **Node**: full ecosystem (Prisma, native modules), longer cold start, runs in one region unless you replicate.

Choose per route with `export const runtime = 'edge' | 'nodejs'`. Middleware was Edge-only for a long time; newer versions allow Node runtime for it, so check the docs.

### Senior-level insight
Do not put heavy logic or database calls in middleware: it adds latency to every request including static assets and prefetches. Do not rely on middleware as the only auth check, because a bug in your `matcher` can leave routes open, and a known vulnerability in the past showed that middleware checks can be bypassed. Authorize again near the data. Also, Edge is not automatically faster if it must call a database in one far region: a round trip across the world cancels the benefit.

### Follow-ups interviewers ask
- Why choose Node over Edge for most apps? Library support, DB drivers.
- How do you limit middleware to some paths? `config.matcher`.
- Are GET route handlers cached? Depends on version; static by default in older versions, not in 15.

## How do loading.tsx, error.tsx and Suspense create streaming UI? {senior}

### Short answer
`loading.tsx` wraps a route segment in a `Suspense` boundary automatically, so the layout can show immediately while the page data loads. `error.tsx` wraps it in an error boundary. Under the hood React streams the HTML in chunks, so slow parts do not block fast parts.

### Deep dive
When the server renders, it sends the shell (layout and fallback) first. Each suspended part continues in the background. When its data resolves, the server streams the real HTML plus a tiny inline script that swaps it into the placeholder. The browser can start loading CSS and JS before the full page is done.

```tsx
export default function Page() {
  return (
    <>
      <Header />
      <Suspense fallback={<ReviewsSkeleton />}>
        <Reviews />   {/* async server component, slow */}
      </Suspense>
      <Recommendations />
    </>
  );
}
```

Details:
- `error.tsx` must be a Client Component and gets `error` and `reset`. It catches errors in the segment below it, not in the same-level `layout`. Use `global-error.tsx` for root layout errors.
- `not-found.tsx` with `notFound()` handles 404 cases.
- Selective hydration: each Suspense boundary can hydrate on its own, and React prioritises the one the user clicks.

### Senior-level insight
Once streaming starts, the HTTP status code is already sent, usually 200. So an error or `notFound()` inside a suspended part cannot change the status for the response, which matters for SEO. Put things that decide status (404, redirect) before the first Suspense boundary, or resolve them in the layout. Also, many small boundaries cause popcorn loading: pick boundaries by user meaning, not by component. Make sure the skeleton has the same size as the content to avoid layout shift.

### Follow-ups interviewers ask
- How does streaming help SEO and Core Web Vitals? Faster TTFB and FCP; crawlers get full HTML eventually.
- Why does `error.tsx` need `'use client'`? Error boundaries are class components, client only.
- How do you handle a redirect in a streamed page? Do it before streaming starts.

## How do next/image and next/font work, and how do you handle SEO and metadata? {mid}

### Short answer
`next/image` serves resized, modern-format images (WebP/AVIF) with lazy loading and reserved space to prevent layout shift. `next/font` self-hosts fonts at build time and removes the extra network request and layout shift. For SEO, the Metadata API (`metadata` and `generateMetadata`) renders titles, descriptions, Open Graph and canonical tags on the server.

### Deep dive
**Image**: you give `width` and `height` (or `fill`), and Next generates sizes through its optimiser and a `srcset`. Use `priority` only for the LCP image, since it disables lazy loading and adds preload. Remote images must be allowed in `images.remotePatterns`, which stops others abusing your optimiser.

**Font**: `next/font/google` downloads the font at build, serves it from your domain, and sets `size-adjust` fallback metrics so text does not jump when the font loads.

**Metadata**:

```tsx
export async function generateMetadata({ params }) {
  const { slug } = await params;
  const post = await getPost(slug);   // memoized, same call as the page
  return {
    title: post.title,
    description: post.summary,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: { images: [post.cover] },
  };
}
```

Also: `sitemap.ts`, `robots.ts`, and JSON-LD structured data in a `<script type="application/ld+json">`.

### Senior-level insight
The image optimiser uses CPU and memory on your server when self-hosting, so install `sharp` and put a CDN in front, or use a loader for an external service. Unbounded variations (many widths and qualities) fill the cache. For SEO the main risks are: client-rendered content crawlers miss, duplicate URLs with query params without canonical tags, and soft 404s that return 200 (see streaming status code issue). Measure with Lighthouse and real user data, not only lab scores.

### Follow-ups interviewers ask
- Which image gets `priority`? Only the above-the-fold LCP image.
- How do you avoid CLS with images? Set dimensions or `fill` with a sized parent.
- How would you set metadata per locale? `generateMetadata` with locale param and `alternates.languages`.

## How would you implement authentication in a Next.js app? {senior}

### Short answer
Pick between session cookies and stateless JWTs, store the token in an HttpOnly, Secure, SameSite cookie, and verify it on the server. Use middleware only for fast optimistic redirects, and do the real authorization in a data access layer next to the data. Libraries like Auth.js or a managed provider reduce risk.

### Deep dive
Patterns:
- **Server session**: a random session id in a cookie, with data in Redis or the database. Easy to revoke, a lookup per request.
- **JWT in cookie**: no lookup, but harder to revoke before expiry. Use short expiry plus a refresh token.
- **OAuth/OIDC** via Auth.js, Clerk, etc. for social login and SSO.

Where to check:
1. **Middleware**: read the cookie, redirect to `/login` when missing. Cheap, but only optimistic.
2. **Data Access Layer**: one server module that every page, action and handler calls:

```ts
import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';

export const getUser = cache(async () => {
  const token = (await cookies()).get('session')?.value;
  const session = token ? await verifySession(token) : null;
  if (!session) return null;
  return db.user.findUnique({ where: { id: session.userId }, select: { id: true, role: true } });
});
```

3. **Per resource**: check that this user may touch this record.

Reading `cookies()` makes the route dynamic, which is expected for personal pages.

### Senior-level insight
Do not check auth only in a layout: layouts do not re-render on client navigation between pages, and pages can be rendered in parallel, so a layout check can be skipped. Check in each page or in the data layer. Add CSRF protection for cookie auth outside Server Actions (SameSite and Origin checks). Return only the fields needed from the DTO. Hash passwords with argon2 or bcrypt, rate limit login, and rotate session ids after login.

### Follow-ups interviewers ask
- Why not localStorage for tokens? XSS can read it.
- How do you log a user out everywhere? Server sessions make this easy; JWT needs a deny list.
- How do you protect a Server Action? Call the same auth helper first.

## How do you deploy and self-host Next.js, and what changes compared to Vercel? {senior}

### Short answer
You can run `next start` on Node behind a reverse proxy, or build a Docker image using `output: 'standalone'`. You then own things Vercel does for you: CDN, cache storage shared across instances, image optimisation capacity, and rolling deploys without breaking clients.

### Deep dive
Options: Vercel (zero config), Node server or container (`next start`), static export (`output: 'export'`, no server features), and adapters for other platforms.

A good container setup:
- `output: 'standalone'` copies only needed files into `.next/standalone`, giving a small image. Copy `public` and `.next/static` yourself.
- Run as non-root, set `NODE_ENV=production`, handle SIGTERM for graceful shutdown.
- Put Nginx, a load balancer or a CDN in front for TLS, compression and caching of `/_next/static/*` (immutable, hashed names).

Multi-instance concerns:
- **Cache**: the default ISR and Data Cache are on local disk, so instances disagree. Configure a custom `cacheHandler` backed by Redis.
- **Build id**: all instances must serve the same build; set a stable `generateBuildId` for the deployment.
- **Server Actions encryption key**: set `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` the same on all instances, otherwise actions break across versions or pods.
- **Env vars**: `NEXT_PUBLIC_*` values are inlined at build time, so they are not runtime config.

### Senior-level insight
Version skew is the sneaky issue: during a rolling deploy, a client with the old JS calls the new server (or the reverse) and gets chunk 404s or action mismatch. Keep old static assets for a while, or use skew protection. Also watch memory (image optimiser, large ISR caches), set healthcheck routes, and stream responses without a proxy that buffers them (disable proxy buffering for streaming routes).

### Follow-ups interviewers ask
- Why do NEXT_PUBLIC variables not change at runtime? They are replaced at build.
- How do you scale image optimisation? CDN, external loader, or a dedicated service.
- How do you do zero-downtime deploys? Rolling update, health checks, asset retention.

## What are the most common production pitfalls in Next.js apps, and how do you avoid them? {staff}

### Short answer
The big ones are stale data from misunderstood caching, accidental client bundle growth, leaking secrets or data through props, waterfalls, auth checks in the wrong place, and differences between dev and production. I avoid them with explicit caching choices, bundle monitoring, a data access layer, and testing a real production build.

### Deep dive
1. **Caching surprises**: data is stale in prod but fresh in dev. Decide per fetch what the policy is, and write it down. Add tags early.
2. **Client bundle bloat**: `'use client'` too high, or one big library imported in a client file. Use the bundle analyzer (`@next/bundle-analyzer`), dynamic imports (`next/dynamic`) for heavy widgets, and check the "First Load JS" column in the build output.
3. **Secrets and data leaks**: only `NEXT_PUBLIC_` env vars go to the browser, but props passed to client components are public. Use `server-only` and pass DTOs.
4. **Waterfalls and slow TTFB**: sequential awaits, a slow API in the root layout. Use `Promise.all`, Suspense, and move slow data into streamed parts.
5. **Dynamic by accident**: calling `cookies()` or reading `searchParams` in a layout makes the whole subtree dynamic and drops static speed. Isolate it in a small Suspense child.
6. **Memory and CPU**: unbounded `generateStaticParams`, image optimiser load, large in-memory caches.
7. **Observability**: use `instrumentation.ts` with OpenTelemetry, structured logs, Sentry for server and client errors, and Web Vitals reporting.
8. **Hydration errors** from dates, locale, extensions (see hydration question).

### Senior-level insight
Treat the framework version as part of your architecture: defaults changed between 14, 15 and later, so pin versions, read release notes, and run codemods on upgrades. Add a smoke test that runs `next build` in CI and fails when a route unexpectedly flips from static to dynamic (the build output marks routes with symbols). Load test a production build, not dev. Have a rollback plan, because cache contents may outlive a bad deploy.

### Follow-ups interviewers ask
- How do you find what makes a route dynamic? Build output markers and checking dynamic API usage.
- How would you cut a 400 KB first-load bundle? Analyzer, push boundary down, dynamic imports, remove duplicates.
- How do you monitor performance in production? Web Vitals, RUM, tracing with OpenTelemetry.
