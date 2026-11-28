---
id: web-security
title: Web Security (Frontend)
group: Frontend
icon: 🛡️
summary: Same-origin policy, CORS, XSS, CSRF, CSP, cookie flags, token storage, clickjacking, supply-chain risks, secure headers, third-party scripts, postMessage, HTML sanitizing and Next.js security.
---

## What is the same-origin policy, and how does CORS relax it? {mid}

### Short answer
The same-origin policy stops a page from reading responses from a different origin (scheme + host + port). CORS is a way for a server to say "this other origin is allowed to read my response" using response headers. CORS protects the user's browser, not the server.

### Deep dive
Two URLs have the same origin only if scheme, host and port all match. `https://app.com` and `https://api.app.com` are different origins (and different from `http://app.com`).

SOP does **not** block sending requests. A page can still make a cross-origin request, via a form post, `<img>`, or `fetch`. SOP blocks **reading** the response in JavaScript. That is why CORS does not stop CSRF.

With CORS, the browser adds an `Origin` header, and the server replies:

```http
Access-Control-Allow-Origin: https://app.com
Vary: Origin
```

If the header does not match, the browser hides the response from your script, and you see a CORS error in the console. The server did still receive and process the request (for simple requests).

```js
// Express: allow only a known origin
const allowed = new Set(['https://app.com']);
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (allowed.has(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
  }
  next();
});
```

### Senior-level insight
Common mistakes: reflecting any `Origin` back (that is the same as `*` but works with credentials, which is dangerous), allowing `null` origin, and matching origins with a loose regex like `endsWith('app.com')`, which also matches `evilapp.com`. CORS is not an auth mechanism. Server-to-server calls and curl ignore it completely. Also always send `Vary: Origin` when the header changes per origin, or a CDN can cache the wrong value.

### Follow-ups interviewers ask
- Does CORS protect my API from attackers? No, it only controls browsers.
- What is a preflight? Next question.
- Why can't I use `*` with cookies? Next question.

## How do CORS preflight requests and credentials work? {senior}

### Short answer
For "non-simple" requests the browser first sends an `OPTIONS` preflight asking if the real request is allowed. If you send cookies cross-origin, you need `credentials: 'include'` on the client and `Access-Control-Allow-Credentials: true` on the server, and the allowed origin must be explicit, not `*`.

### Deep dive
A request is **simple** if it uses GET/HEAD/POST, only safe headers, and a content type of `text/plain`, `application/x-www-form-urlencoded` or `multipart/form-data`. Anything else is preflighted: methods like PUT/DELETE/PATCH, custom headers like `Authorization`, or `Content-Type: application/json`.

Preflight:

```http
OPTIONS /api/items
Origin: https://app.com
Access-Control-Request-Method: PUT
Access-Control-Request-Headers: content-type, authorization
```

Server response:

```http
204 No Content
Access-Control-Allow-Origin: https://app.com
Access-Control-Allow-Methods: GET, PUT, POST, DELETE
Access-Control-Allow-Headers: content-type, authorization
Access-Control-Allow-Credentials: true
Access-Control-Max-Age: 600
Vary: Origin
```

`Access-Control-Max-Age` caches the preflight (browsers cap it, Chrome at 2 hours by default limits) so you avoid an extra round trip every time.

Credentials: by default cross-origin `fetch` does not send cookies. Use `fetch(url, { credentials: 'include' })`. With credentials, the browser rejects `Access-Control-Allow-Origin: *` and wildcard headers or methods. Also the preflight itself never carries cookies, so do not require auth on `OPTIONS`.

### Senior-level insight
Preflights add latency, so design APIs to limit them: same-origin API through a reverse proxy (`/api` on the same domain) removes CORS entirely and also helps with `SameSite` cookies. A typical debugging trap: the error is in a response from a 500 or a redirect that lacks CORS headers, so it looks like a CORS problem but the root cause is the server error. Also, a redirect during preflight fails.

### Follow-ups interviewers ask
- How do you avoid CORS in Next.js? Use rewrites or Route Handlers as a proxy.
- Which headers are exposed to JS by default? Only a small safe list; use `Access-Control-Expose-Headers` for more.
- Does CORS apply to WebSockets? No, check `Origin` yourself on the server.

## What are the types of XSS and how do you prevent them? {mid}

### Short answer
XSS is when an attacker gets their JavaScript to run in your page. Stored XSS is saved on the server (a comment), reflected XSS comes from the request (a query param), DOM XSS happens fully in client code that puts untrusted data into a dangerous sink. Prevent it with output encoding, safe APIs, sanitizing, and CSP.

### Deep dive
Once script runs in your origin, it can read the DOM, call your APIs with the user's cookies, and read localStorage. It is "game over" for that session.

- **Stored**: payload saved in DB, shown to every visitor.
- **Reflected**: payload in the URL, echoed into the response.
- **DOM-based**: client JS reads `location.hash` or `postMessage` data and writes it to a sink such as `innerHTML`, `document.write`, `eval`, `setTimeout(string)`, or `href="javascript:..."`.

```js
// Vulnerable
el.innerHTML = new URLSearchParams(location.search).get('name');

// Safe: treated as text, not HTML
el.textContent = new URLSearchParams(location.search).get('name');
```

Prevention, in layers:
1. **Escape output by context** (HTML body, attribute, JS, URL, CSS each need different encoding). Use templating that auto-escapes.
2. Use safe sinks: `textContent`, `setAttribute` for safe attributes. React escapes by default.
3. Avoid `dangerouslySetInnerHTML`, `innerHTML`, `eval`. If you need rich HTML, sanitize it (DOMPurify).
4. Validate URLs (allow only `http:` and `https:`).
5. **CSP** as a second line of defense.
6. `HttpOnly` cookies so scripts cannot read the session cookie.

### Senior-level insight
Input validation alone does not stop XSS; encoding at output does, because the right encoding depends on where data lands. React is not immune: `<a href={userUrl}>` with `javascript:` URLs, `dangerouslySetInnerHTML`, server-rendered HTML injected into scripts (`JSON.stringify` inside `<script>` must escape `<`), and third-party libraries are real vectors. Mention Trusted Types as a modern way to lock down DOM sinks.

### Follow-ups interviewers ask
- Is React safe from XSS? Mostly, with exceptions above.
- What is Trusted Types? Browser API that forces sinks to accept only sanitized typed values.
- How does CSP help? Next but one question.

## What is CSRF, and how do SameSite cookies and tokens defend against it? {mid}

### Short answer
CSRF tricks a logged-in user's browser into sending an unwanted request to your site, and the browser attaches the cookies automatically. Defenses are `SameSite` cookies, anti-CSRF tokens, and checking `Origin`/`Referer`.

### Deep dive
Example: the user is logged into bank.com. An evil page has a hidden form that posts to `bank.com/transfer`. The browser sends the session cookie, so the bank thinks it is a real request. The attacker cannot read the response but does not need to for a state-changing action.

Defenses:
- **SameSite cookie**: `Lax` (the default in modern browsers when not set) does not send the cookie on cross-site subrequests and POSTs, only on top-level GET navigation. `Strict` never sends cross-site. `None; Secure` sends always.
- **CSRF token** (synchronizer token or double-submit cookie): server issues a random token tied to the session, client sends it in a header or hidden field, server compares. An attacker's page cannot read it because of SOP.
- **Origin / Referer check** on state-changing requests.
- **Custom header requirement** (such as `X-Requested-With`): cross-site forms cannot add custom headers without a CORS preflight.
- Do not change state in GET requests.

```http
Set-Cookie: sid=abc; HttpOnly; Secure; SameSite=Lax; Path=/
```

### Senior-level insight
"Site" is not "origin": `SameSite` is about the registrable domain (eTLD+1), so `a.example.com` and `b.example.com` are same-site. A takeover of a sibling subdomain can still be used for CSRF. `Lax` still allows GET top-level navigation, so any state-changing GET is exposed. If you use bearer tokens in an `Authorization` header (not cookies), classic CSRF does not apply, because the browser does not attach it automatically, but XSS risk shifts.

### Follow-ups interviewers ask
- Is CORS a CSRF defense? No, SOP blocks reading, not sending.
- What is the "login CSRF"? Attacker logs the victim into the attacker's account.
- Why does `SameSite=None` need `Secure`? Browsers require it.

## What is a Content Security Policy (CSP) and how do you roll it out safely? {senior}

### Short answer
CSP is a response header that tells the browser which sources of scripts, styles, images and other resources are allowed. A strict CSP blocks injected inline scripts, so it limits the damage of XSS. You roll it out in report-only mode first.

### Deep dive
```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'nonce-r4nd0m' 'strict-dynamic';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: https:;
  connect-src 'self' https://api.example.com;
  frame-ancestors 'none';
  object-src 'none';
  base-uri 'none';
  report-to csp-endpoint
```

- **Allowlist-based CSP** (listing CDNs) is fragile, since many allowed hosts host JSONP or script gadgets that bypass it.
- **Nonce-based**: the server generates a fresh random nonce per response, puts it on every legit `<script nonce="...">`. Injected scripts do not have it, so they are blocked. `'strict-dynamic'` lets those trusted scripts load others.
- **Hash-based**: allow specific inline script by its SHA-256 hash, good for static pages.
- Avoid `'unsafe-inline'` and `'unsafe-eval'` in `script-src`.
- `frame-ancestors` controls who can frame you (clickjacking defense). `object-src 'none'` and `base-uri` close known bypasses.

Rollout: use `Content-Security-Policy-Report-Only` with a reporting endpoint, fix violations, then enforce.

### Senior-level insight
CSP is defense in depth, not a replacement for fixing XSS. Nonces require dynamic rendering, so fully static or CDN-cached HTML is harder (use hashes). Browser extensions and analytics tools cause noisy reports. In Next.js you set the nonce in middleware and read it in the layout; it forces dynamic rendering for those pages. Beware of a `style-src 'unsafe-inline'` compromise: CSS injection is weaker than script injection but still leaks data.

### Follow-ups interviewers ask
- Why a nonce instead of an allowlist? Allowlists get bypassed.
- What is `strict-dynamic`? Trust propagates to scripts loaded by trusted scripts.
- Can CSP stop clickjacking? Yes, with `frame-ancestors`.

## What do the HttpOnly, Secure, SameSite and other cookie attributes do? {mid}

### Short answer
`HttpOnly` hides the cookie from JavaScript. `Secure` sends it only over HTTPS. `SameSite` controls whether it is sent on cross-site requests. `Domain`, `Path`, `Max-Age` and the `__Host-` prefix control scope and lifetime.

### Deep dive
```http
Set-Cookie: __Host-sid=abc123; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600
```

- **HttpOnly**: `document.cookie` cannot read it. Stops XSS from stealing the session cookie directly (XSS can still make requests as the user).
- **Secure**: never sent over plain HTTP.
- **SameSite**: `Strict`, `Lax`, `None`. See the CSRF question.
- **Domain**: if set, the cookie is shared with subdomains. If omitted, it is host-only (safer).
- **Path**: not a security boundary, since other paths on the same origin can reach each other via iframes.
- **Max-Age / Expires**: omit for a session cookie.
- **Prefixes**: `__Secure-` requires Secure. `__Host-` requires Secure, no Domain, Path=/, which prevents subdomains from overwriting it.
- **Partitioned (CHIPS)**: cookies keyed by top-level site, used for embedded third-party contexts as third-party cookies are phased out in some browsers.

### Senior-level insight
Cookie tossing: an attacker who controls a sibling subdomain can set a cookie for the parent domain and override or fix the session of your app. `__Host-` stops that. Also mind cookie size (about 4 KB), and that the cookie is attached to every request, including static assets, which wastes bandwidth if you put it on a shared domain. Rotate the session ID after login to prevent session fixation.

### Follow-ups interviewers ask
- Does HttpOnly fully stop XSS impact? No, attacker can still act in-page.
- What is session fixation? Attacker sets a known session id before login.
- What is a third-party cookie? Cookie set by a domain other than the top-level site.

## Where should you store auth tokens: localStorage or cookies? What are the trade-offs? {senior}

### Short answer
Best practice for a browser app is usually an `HttpOnly; Secure; SameSite` cookie that holds a session ID or short-lived token, because JavaScript cannot read it. localStorage is easy but any XSS can steal the token. Cookies bring CSRF risk, which you handle with SameSite and tokens.

### Deep dive
| | localStorage | HttpOnly cookie |
|---|---|---|
| Read by XSS | Yes, can exfiltrate | No (but XSS can still use it) |
| CSRF risk | No (manual header) | Yes, mitigate with SameSite/token |
| Sent automatically | No | Yes |
| Works cross-origin APIs | Easy with header | Needs CORS credentials |
| Mobile / non-browser clients | Fine | Awkward |

A common modern pattern: short-lived access token (about 5-15 minutes) kept **in memory**, plus a long-lived refresh token in an `HttpOnly`, `SameSite`, `Secure` cookie scoped to the refresh path. On page reload, call `/refresh` to get a new access token. Use **refresh token rotation** and detect reuse.

Another pattern is the BFF (backend-for-frontend): the browser never sees the tokens at all. A server holds OAuth tokens and gives the browser only a session cookie.

```js
// Access token in memory only
let accessToken = null;
async function api(url) {
  return fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
}
```

### Senior-level insight
"localStorage is insecure" is too simple. If an attacker has XSS, an HttpOnly cookie still lets them send authenticated requests from the victim's browser, just not take the token away to use later. The real answer: prevent XSS first (CSP, sanitizing), limit token lifetime and scope, and choose HttpOnly cookies to reduce blast radius. Server-side sessions are easier to revoke than stateless JWTs.

### Follow-ups interviewers ask
- How do you revoke a JWT? Short expiry, denylist, or server sessions.
- What is a BFF pattern? Server proxy that holds tokens.
- What is refresh token rotation? New refresh token each use, reuse flags theft.

## What is clickjacking and how do you prevent it? {mid}

### Short answer
Clickjacking loads your site in an invisible iframe on a malicious page, so the user clicks something on your site while thinking they click something else. Prevent it by controlling who can frame your pages with `frame-ancestors` in CSP, or the older `X-Frame-Options`.

### Deep dive
The attacker styles an iframe with `opacity: 0` and positions it over a fake button. The click goes to your page, for example "Delete account" or "Approve payment", with the user's cookies attached.

Defenses:

```http
Content-Security-Policy: frame-ancestors 'none'
X-Frame-Options: DENY
```

- `frame-ancestors 'none'` blocks all framing. `'self'` allows same origin. You can list trusted origins.
- `X-Frame-Options: DENY | SAMEORIGIN` is older but widely supported. Use both for coverage. If both exist, modern browsers prefer CSP.
- `SameSite=Lax/Strict` cookies help, because the framed page loads without the login cookie in cross-site context.
- Old "frame busting" JavaScript is unreliable and can be bypassed (sandbox attribute). Do not rely on it.
- For sensitive actions, require re-authentication or a confirmation step.

If you must allow embedding (a widget product), allow only specific origins in `frame-ancestors`.

### Senior-level insight
Also think of "UI redressing" variants: drag-and-drop attacks and cursor hijacking. A widget that must be embeddable should avoid sensitive actions and expose only a limited UI. Check that your CDN or hosting layer does not strip or override the header on some routes (error pages, static files).

### Follow-ups interviewers ask
- Why is frame busting weak? Attackers can sandbox the iframe.
- Where do you set the header in Next.js? `next.config.js` `headers()` or middleware.
- Which is better, XFO or CSP? CSP `frame-ancestors`, with XFO as fallback.

## What are open redirect vulnerabilities and why are they dangerous? {mid}

### Short answer
An open redirect is when your site redirects to a URL taken from user input without checking it, like `/login?next=https://evil.com`. Attackers use your trusted domain in phishing links and can steal OAuth codes or tokens. Fix it by allowing only relative paths or an allowlist of hosts.

### Deep dive
Why it is dangerous: a link that starts with `https://yourbank.com/...` looks safe, and then sends the user to a fake login page. In OAuth, a loose `redirect_uri` lets an attacker receive the authorization code or token.

Bad:

```js
app.get('/login-done', (req, res) => res.redirect(req.query.next));
```

Safer:

```js
function safeNext(next) {
  try {
    const u = new URL(next, 'https://app.example.com');
    if (u.origin !== 'https://app.example.com') return '/';
    return u.pathname + u.search;
  } catch { return '/'; }
}
app.get('/login-done', (req, res) => res.redirect(safeNext(req.query.next)));
```

Tricks attackers use: `//evil.com` (protocol-relative), `https:evil.com`, `/\evil.com`, `https://app.example.com@evil.com`, URL-encoded variants, and `javascript:` URLs when you set `location.href` on the client. Do not check with `startsWith('/')` alone since `//evil.com` passes.

Client side: validate before `window.location = url`, and allow only `http:` and `https:` schemes.

### Senior-level insight
Parse with the `URL` class and compare the **origin**, rather than doing string checks. For OAuth, register exact redirect URIs and match them exactly (no wildcards). An alternative for login flows is to store the return path in a server-side session instead of the URL.

### Follow-ups interviewers ask
- How does it relate to OAuth? Loose redirect_uri leaks codes.
- Why is `startsWith('/')` not enough? Protocol-relative URLs.
- Is it rated high severity? Usually low alone, high when chained.

## What are the supply-chain risks with npm packages, and how do you reduce them? {senior}

### Short answer
Your app runs hundreds of packages you did not write. Attackers use typosquatting, hijacked maintainer accounts, malicious install scripts, and dependency confusion to run code on your machines and in your users' browsers. Reduce risk with lockfiles, auditing, fewer dependencies, pinned versions and restricted install scripts.

### Deep dive
Attack types:
- **Typosquatting**: `reacct`, `lodahs`.
- **Account takeover or maintainer turns malicious**: a popular package ships a bad version (real incidents like `event-stream`, `ua-parser-js`, and more recent npm worm campaigns).
- **Install scripts**: `preinstall` / `postinstall` run arbitrary code at install time.
- **Dependency confusion**: an internal package name published publicly with a higher version, and your build picks it.
- **Transitive dependencies**: one package pulls 200 others.

Defenses:
- Commit the lockfile and use `npm ci` in CI so installs are reproducible.
- `npm audit`, Dependabot or Renovate, but review updates, do not auto-merge blindly.
- Pin or use a cooldown before upgrading to brand-new releases.
- `npm install --ignore-scripts` in CI where possible, or allowlist scripts (pnpm has a build allowlist).
- Use scoped packages and registry config so internal scopes only resolve from your registry.
- Check package provenance and signatures (`npm audit signatures`), 2FA on your own publishing accounts.
- Prefer small, well-known deps; remove unused ones; don't add a package for a 5-line function.
- Run builds with least privilege and no production secrets in CI install steps.

### Senior-level insight
Lockfile changes in a PR deserve a review like code, since that is where a swapped tarball hides. A malicious dev dependency can steal CI tokens, so secrets scope matters. For frontend, the final bundle is what users run, so a compromised UI library is XSS on all your users, which is why CSP and SRI matter, too.

### Follow-ups interviewers ask
- What is dependency confusion? See deep dive.
- How does Subresource Integrity help? Next question.
- What does `npm ci` do differently? Installs exactly from the lockfile, fails on mismatch.

## What is Subresource Integrity (SRI), and what are the risks of third-party scripts? {senior}

### Short answer
SRI lets you add a hash of a file to a `<script>` or `<link>` tag, and the browser refuses to run it if the content differs. It protects against a compromised CDN. Third-party scripts have full power in your page, so you need to limit and monitor them.

### Deep dive
```html
<script src="https://cdn.example.com/lib.min.js"
  integrity="sha384-BASE64HASH"
  crossorigin="anonymous"></script>
```

If the file changes by even one byte, it is blocked. You need `crossorigin` so the browser can check it. SRI only works for **static, versioned** files. It cannot protect a tag-manager or vendor script that changes without notice (analytics, chat widgets, ads). Those are the most risky: they can read forms, keystrokes (payment card skimming, "Magecart"), cookies that are not HttpOnly, and inject anything.

Mitigations for third-party scripts:
- Load as few as possible, and review what each one does.
- Use a strict **CSP** with `connect-src` so a script cannot send data to random hosts.
- Put payment fields in an **iframe** from the provider (Stripe Elements), so your page and third-party scripts cannot read card numbers.
- Sandbox in an iframe with the `sandbox` attribute or run in a worker (Partytown) when possible.
- Load with `async`/`defer` for performance, and monitor script changes (CSP reports, tools like Report URI).
- Self-host and version-pin critical libraries.

### Senior-level insight
A tag manager is effectively a remote code execution channel into your frontend, controlled by whoever has access to it. Limit who can publish there. Security and performance goals match: third-party JS is often your top INP and LCP offender too.

### Follow-ups interviewers ask
- Why `crossorigin` on SRI tags? Needed for the hash check on cross-origin files.
- Can SRI protect Google Tag Manager? No, content changes dynamically.
- How do you isolate a widget? Sandboxed iframe, postMessage with checks.

## What are the security pitfalls of postMessage, and how do you use it safely? {senior}

### Short answer
`postMessage` lets windows talk across origins. The pitfalls are accepting messages from any origin, sending to `'*'`, and trusting the message data. Always check `event.origin` on receive, give an exact `targetOrigin` on send, and validate the payload.

### Deep dive
Receiver:

```js
window.addEventListener('message', (event) => {
  if (event.origin !== 'https://widget.example.com') return; // exact match
  const msg = event.data;
  if (typeof msg !== 'object' || msg.type !== 'resize') return;
  frame.style.height = Math.min(Number(msg.height) || 0, 2000) + 'px';
});
```

Sender:

```js
iframe.contentWindow.postMessage({ type: 'init', token }, 'https://widget.example.com');
```

If you use `'*'` as `targetOrigin`, and the iframe navigated to another site, that site gets your data (token leak). If the receiver does not check `origin`, any page that has a reference to your window (`window.open`, iframe) can send commands, causing DOM XSS if the data goes into `innerHTML`, `eval`, or a URL.

Rules:
1. Check `event.origin` with exact string equality (not `includes` or `endsWith`).
2. Check `event.source` if you expect a specific window.
3. Treat `event.data` as untrusted input: validate type and shape (use a schema validator like Zod).
4. Never send secrets to `'*'`.
5. Never pass the data to dangerous sinks.

### Senior-level insight
`event.origin` tells you who sent it, not that the data is safe. A trusted origin can itself be compromised or have XSS. Use `MessageChannel` for a private channel after a handshake, so random windows cannot send. For OAuth popup flows, mind the same pattern: verify origin and the `state` value.

### Follow-ups interviewers ask
- Why not use `'*'`? Data can go to the wrong origin.
- What is `MessageChannel`? Private two-way port pair.
- How does `window.opener` risk relate? Use `rel="noopener"` on links.

## How do you safely handle user-provided HTML, and what is the right way to sanitize it? {senior}

### Short answer
Prefer not to accept HTML at all: use Markdown or plain text and render safely. If you must render user HTML, sanitize it with a well-maintained allowlist library like DOMPurify, preferably on both server and client, and pair it with CSP. Never write your own regex sanitizer.

### Deep dive
HTML parsing is complicated (mutation XSS, odd browser behaviors, SVG, MathML), so regexes always fail. A sanitizer parses the HTML and keeps only allowed tags and attributes.

```js
import DOMPurify from 'dompurify';

const clean = DOMPurify.sanitize(userHtml, {
  ALLOWED_TAGS: ['b', 'i', 'a', 'p', 'ul', 'li', 'code'],
  ALLOWED_ATTR: ['href'],
});
container.innerHTML = clean;
```

Key points:
- **Allowlist, not blocklist**: allow known-safe tags and attributes only.
- Strip event handlers (`onerror`), `javascript:` URLs, `<script>`, `<iframe>`, `<style>` if not needed.
- For links, add `rel="noopener noreferrer"`, and consider `nofollow ugc`.
- Sanitize **after** all transformations (for example, after Markdown to HTML), and as late as possible, right before inserting.
- Sanitize on the server for stored content so every client is safe, and again on render if the sanitizer version may change.
- The browser has a built-in **Sanitizer API** in progress, but support is not universal yet, so check before relying on it.
- Use Trusted Types to force all `innerHTML` writes through a sanitizer policy.

In React: `dangerouslySetInnerHTML={{ __html: clean }}`. The name is a warning to you.

### Senior-level insight
Mutation XSS: sanitized output can change when re-parsed (for example, inside `<noscript>` or when moved to another parent), so never modify sanitized HTML after sanitizing. Keep DOMPurify updated, since bypasses are found and fixed over time. Sanitizing is a safety net, so also set a CSP.

### Follow-ups interviewers ask
- Why not regex? HTML grammar and browser quirks.
- Where to sanitize, input or output? Preferably at output time, and also storing sanitized is a plus.
- What is mutation XSS? Parser re-serialization changes meaning.

## How do you secure a Next.js (SSR / App Router) application? {staff}

### Short answer
Treat the server and the client as separate trust zones. Keep secrets on the server only, validate and authorize every Server Action and Route Handler, avoid leaking data through props, set security headers and CSP, and protect against SSRF, XSS and CSRF like in any app.

### Deep dive
**Secrets and data leaks**
- Only variables prefixed `NEXT_PUBLIC_` are bundled to the browser. Everything else stays on the server, but anything you pass as a prop from a Server Component to a Client Component is serialized into the HTML/RSC payload. Return only the fields needed (use DTOs), not full DB rows.
- `import 'server-only'` in modules that must never reach the client.

**AuthZ**
- Middleware is good for fast checks, but do not make it your only barrier. Check auth and permission in the data layer, Route Handlers and every **Server Action**. Server Actions are public HTTP endpoints, so anyone can call them with crafted input.
- Validate all input with a schema (Zod).

```ts
'use server';
import { z } from 'zod';
const Schema = z.object({ id: z.string().uuid() });

export async function deletePost(formData: FormData) {
  const session = await getSession();
  if (!session) throw new Error('Unauthorized');
  const { id } = Schema.parse({ id: formData.get('id') });
  await db.post.deleteMany({ where: { id, authorId: session.userId } });
}
```

**Other areas**
- **CSRF**: Server Actions only accept POST and compare `Origin` with `Host`, and SameSite cookies add protection. Custom Route Handlers need your own checks.
- **XSS**: JSX escapes, but be careful with `dangerouslySetInnerHTML` and with JSON embedded in `<script>`. Set a nonce-based CSP in middleware.
- **SSRF**: any server-side fetch of a user-given URL (image proxy, webhooks, link previews) can hit internal services or cloud metadata (169.254.169.254). Allowlist hosts, resolve DNS and block private IPs. Restrict `images.remotePatterns` in `next/image`.
- **Headers** via `next.config.js` `headers()`: HSTS, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors`.
- Keep Next.js and React patched: framework-level vulnerabilities (such as the 2025 middleware auth-bypass issue, CVE-2025-29927) show that you should update quickly and not rely only on middleware.

### Senior-level insight
Cached or static output can leak per-user data if you render personalized content in a cached route, or fetch with a shared cache. Be explicit about `cache: 'no-store'` or dynamic APIs for user data. Logs must not contain tokens. Review what error pages reveal in production.

### Follow-ups interviewers ask
- Are Server Actions secure by default? No, treat them as public endpoints.
- What is SSRF and how do you block it? Allowlist hosts, block private IP ranges.
- Why is middleware-only auth risky? One bypass opens everything.

## Which security headers should every web app send, and what does each do? {senior}

### Short answer
At minimum: `Strict-Transport-Security` (force HTTPS), `Content-Security-Policy` (limit script and resource sources, framing), `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`. Add cross-origin isolation headers when you need them.

### Deep dive
```http
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-site
```

- **HSTS**: after the first HTTPS visit the browser upgrades all requests to HTTPS for `max-age`, stopping SSL-stripping attacks. `preload` puts your domain in the browser list, which removes the first-visit gap, but it is hard to undo, so be sure all subdomains support HTTPS before using `includeSubDomains; preload`.
- **CSP**: see the CSP question.
- **nosniff**: stops the browser from guessing a MIME type, so an uploaded file served as `text/plain` is not run as a script.
- **Referrer-Policy**: controls what URL info leaks to other sites (tokens in URLs are a leak risk).
- **Permissions-Policy**: turn off powerful features you do not use, including for embedded frames.
- **COOP / COEP / CORP**: isolate your window from cross-origin popups, and control who can load your resources. COOP + COEP are required for `SharedArrayBuffer` (cross-origin isolation) and protect against Spectre-class side channels.
- Remove `X-Powered-By` and server version info (minor hardening). `X-XSS-Protection` is obsolete, do not rely on it.

### Senior-level insight
Test with securityheaders.com or Mozilla Observatory, but treat grades as a hint, not the goal. Set headers on **all** responses including error pages, redirects and static assets, usually at the edge or reverse proxy. HSTS mistakes can lock users out of a subdomain that only has HTTP, so roll out with a small `max-age` first and increase.

### Follow-ups interviewers ask
- What does HSTS preload mean? Domain is hard-coded in browsers as HTTPS only.
- Why is `nosniff` useful for uploads? Prevents MIME confusion execution.
- What is cross-origin isolation? COOP + COEP to unlock SharedArrayBuffer safely.
