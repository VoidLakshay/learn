---
id: auth-backend-security
title: Authentication & Backend Security
group: Backend
icon: 🔐
summary: Authn vs authz, sessions vs JWT, refresh token rotation, OAuth2/OIDC, RBAC/ABAC, passwords, MFA, OWASP API risks, rate limiting, secrets, service-to-service security and audit logs.
---

## What is the difference between authentication and authorization, and where do teams usually get it wrong? {mid}

### Short answer
Authentication answers "who are you?" and authorization answers "what are you allowed to do?". Authentication happens once per session or request and gives you an identity. Authorization happens on every action and checks that identity against a rule. Most real bugs are in authorization, not authentication.

### Deep dive
Authentication (authn) proves identity: a password, a passkey, a token signed by a trusted issuer. The output is a principal, for example `userId = 42`. Authorization (authz) takes that principal, the action, and the resource, and returns allow or deny.

Two different failures:
- **401 Unauthorized** really means "unauthenticated": no valid identity.
- **403 Forbidden** means "I know who you are, and you cannot do this".

A common design is a middleware for authn and a policy check inside each handler for authz:

```js
app.get('/orders/:id', requireAuth, async (req, res) => {
  const order = await db.order.findUnique({ where: { id: req.params.id } });
  if (!order) return res.sendStatus(404);
  if (order.userId !== req.user.id && !req.user.roles.includes('admin')) {
    return res.sendStatus(403); // object-level check
  }
  res.json(order);
});
```

The check `order.userId !== req.user.id` is the part people forget. Being logged in does not mean you may read any order.

### Senior-level insight
- The top API risk is BOLA (broken object level authorization, also called IDOR). Checking only that a token is valid is not enough.
- Do authz on the server for every request. Hiding a button in the UI is not security.
- Centralize policy (a policy function or library) so rules are not copy-pasted across 200 handlers.
- Sometimes return 404 instead of 403 so you do not leak that a resource exists.
- Default deny: a new endpoint should be locked until someone opens it.

### Follow-ups interviewers ask
- How would you design permissions for a multi-tenant app? See the RBAC vs ABAC question.
- What is BOLA and how do you test for it? See the OWASP API question.
- Why not trust the role inside a JWT forever? See the token revocation question.

## Sessions vs JWT: what are the trade-offs and which would you choose? {mid}

### Short answer
A session stores state on the server and gives the client an opaque ID in a cookie. A JWT is a signed, self-contained token the server can verify without a lookup. Sessions are easy to revoke; JWTs scale statelessly but are hard to revoke. For a normal web app I default to server sessions in an HttpOnly cookie, and use short-lived JWTs where services must verify tokens without calling a central store.

### Deep dive
**Session**: the server creates a random ID (128+ bits), stores `{userId, expiresAt, ...}` in Redis or a DB, and sets `Set-Cookie: sid=...; HttpOnly; Secure; SameSite=Lax`. Each request does one lookup. Logout or "kill all sessions" is just deleting rows.

**JWT**: three base64url parts, `header.payload.signature`. The server verifies the signature (HS256 with a shared secret, or RS256/ES256 with a public key) and reads claims like `sub`, `exp`, `aud`. No DB hit. But until `exp`, the token is valid even if the user was banned.

| | Session | JWT |
|---|---|---|
| State | Server | Client |
| Revocation | Instant | Hard |
| Scaling | Needs shared store | Stateless |
| Size | Tiny cookie | Larger |
| Best for | Browser apps | APIs, microservices, mobile |

Where you store a JWT in the browser matters. `localStorage` is readable by any XSS. An HttpOnly cookie is not readable by JS but needs CSRF protection (SameSite, CSRF token).

### Senior-level insight
- "JWT is stateless" is mostly a myth in practice: once you add revocation, a deny list, or refresh tokens, you have state again.
- Always validate `alg`, `iss`, `aud`, `exp`. Never accept `alg: none`. Pin the allowed algorithm on the server.
- Do not put secrets or large permission lists in the payload. It is only encoded, not encrypted.
- Redis lookup per request costs about a millisecond. For most products that is cheaper than the complexity of JWT revocation.

### Follow-ups interviewers ask
- How do you make JWTs revocable? See the token revocation question.
- How would you protect a cookie session from CSRF? SameSite plus CSRF token, see the OWASP question.
- When is JWT clearly better? Cross-service calls, mobile APIs, third-party access.

## How would you design access and refresh tokens, including rotation and reuse detection? {staff}

### Short answer
Use a short-lived access token (about 5 to 15 minutes) for API calls and a long-lived refresh token to get new ones. On every refresh, issue a new refresh token and invalidate the old one (rotation). If an old refresh token is used again, assume theft and revoke the whole token family.

### Deep dive
Why two tokens: a short access token limits damage if it leaks, and the refresh token is sent only to one endpoint, so it is exposed much less.

Design:
1. Login returns an access JWT and a refresh token. The refresh token is a random opaque string, stored **hashed** in the DB with `userId`, `familyId`, `expiresAt`, `usedAt`.
2. Browser: put the refresh token in an HttpOnly, Secure, SameSite cookie scoped to the `/auth/refresh` path.
3. On refresh: look up the hash. If valid and unused, mark it used, create a new token in the same family, return a new access token.
4. **Reuse detection**: if the presented token was already used, someone has a copy. Delete the whole family, forcing re-login.

```js
async function refresh(rawToken) {
  const row = await db.refreshToken.findUnique({ where: { hash: sha256(rawToken) } });
  if (!row || row.expiresAt < new Date()) throw new Unauthorized();
  if (row.usedAt) {
    await db.refreshToken.deleteMany({ where: { familyId: row.familyId } });
    throw new Unauthorized('reuse detected');
  }
  await db.refreshToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
  return issueTokens(row.userId, row.familyId);
}
```

### Senior-level insight
- Race condition: two tabs refresh at the same time and the second one looks like reuse. Fix with a short grace window (a few seconds) or a single refresh lock on the client.
- Do the "mark as used" step atomically (`UPDATE ... WHERE usedAt IS NULL`) so two requests cannot both win.
- Hash refresh tokens like passwords-lite (SHA-256 is fine, since they are high entropy random values).
- Put an absolute lifetime on the family (for example 30 days) so rotation cannot extend a session forever.
- Bind to device info for audit, but do not rely on IP, since mobile IPs change.

### Follow-ups interviewers ask
- Where do you store the access token in the SPA? In memory, refreshed on page load.
- How do you log out everywhere? Delete all families for the user, see token revocation.
- What about mobile apps? Store the refresh token in Keychain or Keystore.

## How do you revoke tokens when using JWTs? {senior}

### Short answer
Keep access tokens very short-lived, and put control in the refresh token, which is stored server-side and easy to revoke. For instant revocation you can add a deny list in Redis checked by `jti` or a per-user "tokens valid after" timestamp.

### Deep dive
The problem: a signed JWT is valid until `exp`, and the verifier does not call anyone. So banning a user does not stop their existing token.

Options, from cheap to strict:
1. **Short TTL** (5 minutes). A banned user loses access within 5 minutes. Simple and often enough.
2. **Revoke refresh tokens.** Deleting the family stops new access tokens from being issued.
3. **Deny list**: store revoked `jti` values in Redis with TTL equal to the remaining token life. The list stays small because entries expire.
4. **Token version / `validAfter`**: store `users.tokensValidAfter`. The token carries `iat`. If `iat < tokensValidAfter`, reject. One field revokes everything for a user ("logout all", password change).
5. **Token introspection** (OAuth2 RFC 7662): the resource server asks the auth server if the token is active. Strongest, but you gave up the stateless benefit.

```js
function verifyAccess(token) {
  const claims = jwt.verify(token, publicKey, { algorithms: ['RS256'], audience: 'api' });
  const validAfter = await redis.get(`valid_after:${claims.sub}`);
  if (validAfter && claims.iat < Number(validAfter)) throw new Error('revoked');
  return claims;
}
```

### Senior-level insight
- Pick the option from the risk. A social app can accept 15 minutes. A bank or admin panel needs a deny list or introspection.
- Always revoke on password change, MFA reset, and role downgrade.
- A cache of 30 to 60 seconds on the Redis check is a fair middle ground.
- Role changes are a form of revocation too. If roles live in the JWT, they are stale until expiry.

### Follow-ups interviewers ask
- Why not just use sessions? Valid answer in many cases, see sessions vs JWT.
- How does refresh rotation help? See the access and refresh token question.
- What happens if Redis is down? Decide fail-open or fail-closed per route.

## Explain the OAuth2 authorization code flow with PKCE, and when you use client credentials instead. {senior}

### Short answer
Authorization code + PKCE is for apps acting on behalf of a user, including SPAs and mobile apps that cannot keep a secret. The client sends the user to the auth server, gets back a one-time code, and exchanges it for tokens using a secret proof (the code verifier). Client credentials is for machine-to-machine calls with no user involved.

### Deep dive
**Auth code + PKCE steps:**
1. Client creates a random `code_verifier` and sends `code_challenge = BASE64URL(SHA256(verifier))`, plus `state`, `redirect_uri`, `scope`.
2. User logs in at the authorization server and consents.
3. Server redirects back with `?code=...&state=...`.
4. Client posts `code` and the original `code_verifier` to the token endpoint.
5. Server hashes the verifier, compares with the stored challenge, and returns access (and refresh, ID) tokens.

Why PKCE: if an attacker steals the code from the redirect (malicious app on the device, logs, browser history), they do not have the verifier, so the code is useless. PKCE is now recommended for all clients, even confidential ones, and the implicit flow is deprecated.

**`state`** protects against CSRF on the redirect. Validate it. Match `redirect_uri` exactly on the server (no wildcards).

**Client credentials:** the service posts `client_id` and `client_secret` (or a signed assertion) to the token endpoint with `grant_type=client_credentials` and receives an access token for its own identity. Use it for cron jobs, backend integrations, and service-to-service calls.

```http
POST /oauth/token
grant_type=client_credentials&client_id=billing&client_secret=***&scope=invoices:read
```

### Senior-level insight
- OAuth2 is about **delegated authorization**, not login. For login use OpenID Connect on top.
- Never use the password grant. Tokens in URL fragments (implicit) leak.
- Scopes are coarse. Fine-grained permissions still belong in your own authz layer.
- A SPA should preferably use a backend-for-frontend (BFF) that holds tokens in a cookie session.

### Follow-ups interviewers ask
- What is the difference between OAuth2 and OIDC? See the next question.
- Why not store tokens in localStorage? XSS, see sessions vs JWT.
- How do you rotate client secrets? Support two active secrets during overlap.

## What is OpenID Connect and how does an ID token differ from an access token? {senior}

### Short answer
OpenID Connect (OIDC) is an identity layer on top of OAuth2. It adds an ID token, a JWT that tells the client who the user is and how they logged in. The access token is for calling an API; the ID token is for the client app only and must not be sent to APIs as proof of access.

### Deep dive
OAuth2 alone says nothing about who the user is. OIDC adds:
- The `openid` scope.
- An **ID token** (always a JWT) with claims: `iss`, `sub` (stable user ID), `aud` (the client ID), `exp`, `iat`, `nonce`, and optionally `email`, `name`, `auth_time`.
- A `/userinfo` endpoint and a discovery document at `/.well-known/openid-configuration`, which points to the JWKS URL with public signing keys.

The client must validate the ID token: signature (via JWKS), `iss` is the expected issuer, `aud` contains its own client ID, `exp` not passed, and `nonce` matches the one it sent (replay protection).

| | ID token | Access token |
|---|---|---|
| Audience | The client app | The resource server (API) |
| Purpose | Authenticate user | Authorize API calls |
| Format | JWT required | Any (often JWT) |

### Senior-level insight
- Use `sub` plus `iss` as the user key, not email. Emails change and can be reused.
- Do not accept an ID token at your API. Its `aud` is the client, not your API. This confusion causes real vulnerabilities.
- Cache the JWKS and handle key rotation by refetching when you see an unknown `kid`.
- "Login with Google" is OIDC. Libraries like `openid-client` handle validation, so do not hand-roll it.

### Follow-ups interviewers ask
- How does SSO use this? See the SSO question.
- What is `nonce` for? Binds the ID token to the browser session to stop replay.
- How do you verify a JWT signature with rotating keys? JWKS and `kid`.

## How does SSO work, and how does SAML compare to OIDC at a high level? {senior}

### Short answer
Single sign-on means users log in once at an identity provider (IdP) and many apps (service providers) trust that login. SAML does this with signed XML assertions and is common in older enterprise tools. OIDC does it with JSON/JWT over OAuth2 and is simpler for modern web and mobile apps.

### Deep dive
Flow in both: the app sends the user to the IdP; the IdP authenticates them (maybe with MFA); the IdP sends back a signed proof of identity; the app checks the signature and creates its own session.

**SAML 2.0**
- Browser-based redirects and POSTs with XML.
- The IdP sends a signed **assertion** with the user's attributes.
- Trust is set up by exchanging metadata and certificates.
- Heavy but very common in enterprise (Okta, Azure AD, ADFS).

**OIDC**
- REST and JSON, works for SPAs and mobile.
- Discovery document and JWKS make setup easier.

For B2B SaaS, enterprise customers will ask for SAML or OIDC SSO per tenant. Typical design: a `tenant_sso_config` table (issuer, client ID, certificate), route the login by email domain, map IdP groups to your roles, and use **just-in-time provisioning**. For lifecycle (deprovision on leaving the company) add **SCIM**.

### Senior-level insight
- XML signature bugs (signature wrapping) are a classic SAML attack. Use a maintained library, never parse XML yourself.
- Your own session is still needed after SSO. The IdP login does not give you logout for free; plan for single logout limits.
- Validate `Audience`, `Destination`, `NotOnOrAfter` and replay of assertion IDs.
- Often you buy this (WorkOS, Auth0, Keycloak) instead of building. Say so if it is true; it is a senior answer.

### Follow-ups interviewers ask
- How do you handle users removed at the IdP? SCIM or short sessions.
- How do you do multi-tenant SSO? Per-tenant config plus domain routing.
- Why use OIDC for new work? Simpler, JSON, better mobile support.

## How would you design a permission system: RBAC vs ABAC? {senior}

### Short answer
RBAC assigns permissions to roles and roles to users: simple, easy to audit. ABAC decides using attributes of the user, resource, and context, for example "a manager can approve expenses under 5,000 in their own department". Start with RBAC, and add attribute or ownership checks where roles are not enough.

### Deep dive
**RBAC:** tables `users`, `roles`, `permissions`, `user_roles`, `role_permissions`. Code checks permissions like `invoice:approve`, never role names. That way you can change which roles hold a permission without touching code.

**Limits of RBAC:** "role explosion". You end up with `editor-eu-team-a`. Also it cannot say "only their own documents".

**ABAC / policy-based:** a rule engine evaluates `allow if user.dept == resource.dept && amount < user.approvalLimit`. Tools: OPA (Rego), Cedar, Casbin. More flexible, harder to reason about and test.

**ReBAC** (relationship-based, as in Google Zanzibar, OpenFGA): "user can edit doc if they are an editor of the folder that contains it". Good for sharing models like Drive or GitHub.

Multi-tenant rule: roles are per tenant (`memberships(user, org, role)`), and every query is scoped by `orgId`.

```js
const can = (user, action, resource) => {
  if (!user.permissions.includes(action)) return false;
  if (resource.orgId !== user.orgId) return false;       // tenant isolation
  if (action === 'invoice:approve') return resource.amount <= user.approvalLimit; // attribute rule
  return true;
};
```

### Senior-level insight
- Centralize checks in one function or service and test it with a table of cases.
- Enforce tenant isolation at the data layer too (Postgres row-level security) as defense in depth.
- Log denied decisions. They reveal both bugs and attacks.
- Avoid putting full permission lists in the JWT. Keep roles or a version and look up the rest.

### Follow-ups interviewers ask
- How do you enforce this in Postgres? Row-level security policies.
- How do you test permissions? Matrix tests for each role against each action.
- When would you use OpenFGA or Cedar? Sharing graphs or many fine-grained rules.

## How should passwords be stored? Explain hashing, salt, pepper, bcrypt and argon2. {mid}

### Short answer
Never store plain or fast-hashed passwords. Use a slow, memory-hard password hash such as argon2id, or bcrypt, with a unique random salt per user. A pepper is an optional extra secret kept outside the database.

### Deep dive
**Why not SHA-256?** It is built to be fast. A GPU can try billions of guesses per second. Password hashing must be deliberately slow.

**Salt:** a random value per password, stored with the hash. It makes identical passwords produce different hashes and kills rainbow tables. It is not secret. bcrypt and argon2 generate and embed it for you in the output string.

**bcrypt:** cost factor (work factor) makes it slower, based on Blowfish. Limits: input is truncated at 72 bytes, and it is not memory-hard.

**argon2id:** winner of the Password Hashing Competition. You tune memory, iterations, and parallelism, which makes GPU or ASIC attacks expensive. OWASP recommends argon2id as the first choice, with bcrypt as an acceptable alternative.

**Pepper:** a secret key (kept in a secrets manager or HSM, not the DB) mixed in, for example by HMAC-ing the password before hashing. If only the DB leaks, the attacker still lacks the pepper. It is hard to rotate, so many teams skip it or support versioned peppers.

```js
import argon2 from 'argon2';
const hash = await argon2.hash(password, { type: argon2.argon2id });
const ok = await argon2.verify(hash, password);
```

### Senior-level insight
- Tune the cost so one hash takes roughly 100 to 500 ms on your server, and re-check yearly.
- Store the algorithm params in the hash string so you can upgrade: rehash on successful login when params are old.
- Hashing is CPU heavy: it can block under load. Argon2 and bcrypt libraries use the libuv thread pool, so large login spikes can starve other async work and enable DoS. Rate limit login.
- Check new passwords against breached lists and prefer length over complexity rules (NIST guidance).
- Compare in constant time, and use the same error for "no such user" and "wrong password".

### Follow-ups interviewers ask
- How do you migrate from MD5 or SHA-1 hashes? Wrap: argon2(oldHash), then rehash at login.
- How do you do password reset safely? Single-use, hashed, short-lived token.
- What about passkeys? See the MFA question.

## What are MFA, WebAuthn and passkeys, and why are passkeys more phishing resistant? {senior}

### Short answer
MFA requires two or more factors: something you know, have, or are. WebAuthn is the browser standard for logging in with public-key cryptography, and passkeys are WebAuthn credentials that can sync across devices. They resist phishing because the credential is bound to the real website's domain.

### Deep dive
**Factor strength (weak to strong):**
- SMS codes: can be hit by SIM swap and interception.
- TOTP apps (RFC 6238): 6-digit code from a shared secret and the time. Better, but a fake site can still relay the code in real time.
- Push approvals: vulnerable to "MFA fatigue" spam.
- WebAuthn / FIDO2: public-key based. Strongest.

**WebAuthn flow:**
1. Registration: the authenticator (phone, laptop, security key) creates a key pair for this site (`rpId`). The private key never leaves it. The server stores the public key and credential ID.
2. Login: the server sends a random **challenge**. The authenticator signs it, together with the origin. The server verifies the signature using the stored public key.

Because the signed data includes the origin, a phishing site on `evil.com` gets nothing usable for `bank.com`. There is no shared secret to steal from the server either; a DB leak exposes only public keys.

A **passkey** is a discoverable WebAuthn credential, usually synced by the platform (iCloud Keychain, Google Password Manager), so users log in with biometrics and no password.

### Senior-level insight
- Recovery is the hard part. A weak recovery flow (email only or SMS) undoes your strong login. Plan backup codes and multiple registered devices.
- Offer step-up auth: ask for MFA again for sensitive actions (change email, payout).
- Store the TOTP secret encrypted. Rate limit code attempts, and reject reuse of the same code window.
- Use a library such as SimpleWebAuthn instead of verifying attestation yourself.

### Follow-ups interviewers ask
- How do you roll out passkeys to existing users? Offer as an option, keep password fallback at first.
- What about account recovery? Backup codes and identity verification.
- Why is TOTP phishable? The code is not bound to origin.

## What are the biggest security risks for APIs (OWASP API Top 10), and how do you defend against SQL injection, SSRF and mass assignment? {senior}

### Short answer
The OWASP API Security Top 10 is led by broken object level authorization, broken authentication, and broken property level authorization (which includes mass assignment). Injection and SSRF follow. The defenses are consistent: strict authz on every object, parameterized queries, allow-listed input and outbound targets, and explicit response and request schemas.

### Deep dive
**BOLA / IDOR:** user changes `/orders/123` to `/orders/124`. Fix: check ownership on every object fetch. Random UUIDs help but are not a fix.

**SQL injection:** user input becomes part of the SQL text. Fix: parameterized queries.

```js
// Bad
db.query(`SELECT * FROM users WHERE email = '${email}'`);
// Good
db.query('SELECT * FROM users WHERE email = $1', [email]);
```
With Prisma, `$queryRaw` with the tagged template is safe; `$queryRawUnsafe` with string concatenation is not. Identifiers (column names, ORDER BY) cannot be parameterized, so use an allow-list.

**SSRF:** your server fetches a user-supplied URL (webhooks, image import) and the attacker points it at `http://169.254.169.254/` (cloud metadata) or internal services. Defenses: allow-list hosts, resolve DNS and block private/link-local IP ranges after resolution, disable redirects or re-check them, use IMDSv2, and run fetchers in an isolated network.

**Mass assignment:** `User.update(req.body)` lets a client send `{ "role": "admin" }`. Fix: pick allowed fields explicitly or validate with a schema (Zod) that strips unknown keys. Also filter responses so you do not leak internal fields.

Others: unrestricted resource consumption (limits, pagination caps), security misconfiguration (CORS `*` with credentials, verbose errors), improper inventory (old `/v1` endpoints left open), unsafe use of third-party APIs.

### Senior-level insight
- Put validation at the edge with schemas, and authorization in a shared layer.
- DNS rebinding can beat a naive SSRF check: validate the IP you actually connect to.
- Use a least-privilege DB user, so a SQL injection does less damage.
- Run dependency scanning and add security tests for BOLA to CI.

### Follow-ups interviewers ask
- How do you prevent CSRF? SameSite cookies and CSRF tokens.
- Why is CORS not an auth mechanism? It only restricts browsers.
- How would you test for IDOR? Two users, swap IDs.

## How do you implement rate limiting and brute-force protection? {senior}

### Short answer
Rate limit by a sensible key (IP, user, API key) using a shared store such as Redis, with an algorithm like token bucket or sliding window. For login, add per-account throttling, progressive delays, and optional CAPTCHA or MFA, while avoiding easy lockout abuse.

### Deep dive
**Algorithms:**
- **Fixed window:** count per minute. Simple, but allows bursts at window edges (2x).
- **Sliding window:** smoother and more accurate, a bit more memory.
- **Token bucket:** tokens refill at a steady rate; a burst is allowed up to bucket size. Good default for APIs.

In a multi-instance deployment, counters must be shared, so use Redis with an atomic Lua script or `INCR` + `EXPIRE`.

```js
async function limit(key, max, windowSec) {
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, windowSec);
  return n <= max; // else respond 429 with Retry-After
}
```
(In production, make INCR and EXPIRE atomic with a script, since a crash between them leaves a key with no TTL.)

**Login protection layers:**
1. Per-IP limit (stops simple floods).
2. Per-account limit (stops one account being targeted from many IPs). Needed because botnets rotate IPs.
3. Exponential backoff after failures.
4. Detect credential stuffing: many different accounts from one source, or a high failure ratio.
5. MFA, plus breached password checks.

### Senior-level insight
- Hard account lockout lets an attacker lock out real users (a DoS). Prefer soft throttling and step-up challenges.
- Behind a proxy or CDN, read the client IP from the trusted header only; otherwise `X-Forwarded-For` is spoofable.
- Rate limit expensive endpoints more tightly (search, password reset, OTP send, since SMS costs money).
- Return `429` and `Retry-After`. Limit at the edge (CDN/gateway) and again in the app.
- Hashing endpoints are CPU heavy, so limiting also protects capacity.

### Follow-ups interviewers ask
- How would you do this across regions? Local limits plus eventual sync, or accept approximate.
- Fixed vs sliding window? See above.
- How to protect OTP verification? Low attempt count per code.

## How do you manage secrets safely, and how do you secure calls between microservices? {staff}

### Short answer
Keep secrets out of code and images. Load them from a secrets manager (Vault, AWS Secrets Manager, cloud KMS) at runtime, rotate them, and give each service least privilege. For service-to-service calls, use mTLS or short-lived signed service tokens so that every service proves who it is, and never trust a call just because it comes from inside the network.

### Deep dive
**Secrets**
- Never commit them. Add secret scanning in CI and pre-commit hooks. If one leaks, rotate it immediately; deleting the commit is not enough.
- `.env` files are fine for local dev only. In production, inject via the platform (Kubernetes secrets with encryption at rest, or CSI driver from a vault).
- Prefer short-lived, dynamic credentials (Vault database credentials, cloud IAM roles) over long-lived static passwords.
- Rotate on a schedule and on staff changes. Design apps to reload secrets or hold two valid keys during rotation.
- Envelope encryption: data keys encrypted by a KMS master key, so the master key never leaves the KMS.

**Service-to-service**
- **mTLS:** both sides present certificates, so each side authenticates the other and traffic is encrypted. A service mesh (Istio, Linkerd) automates certificate issue and rotation (often via SPIFFE identities).
- **Service tokens:** a JWT issued through client credentials, with `aud` set to the target service and a short TTL. Good for authorizing which service can call which endpoint.
- **Propagating user identity:** pass the user's token or a signed internal claim along, so the downstream service can still run its own authz check. Do not just trust an `X-User-Id` header.

### Senior-level insight
- Zero trust: network location is not identity. Authenticate and authorize every internal call.
- Limit each service's permissions (a read-only service gets a read-only DB role).
- Log which service called what, with a trace ID.
- Env vars can leak through crash dumps, debug endpoints and child processes. Be careful what you print.

### Follow-ups interviewers ask
- How does a mesh rotate certs? Short-lived certs from an internal CA.
- mTLS vs JWT between services? mTLS proves the workload; JWT carries authorization claims. Often both.
- How would you rotate a database password with no downtime? Dual credentials.

## What should you put in an audit log, and how do you design it so it is trustworthy? {senior}

### Short answer
An audit log is an append-only record of who did what, to which resource, when, and from where, for security events and sensitive business actions. It must be hard to tamper with, kept separate from app logs, and free of secrets.

### Deep dive
**What to record:**
- Login success and failure, MFA changes, password resets, token refresh reuse.
- Permission and role changes, API key creation.
- Access to sensitive data and exports.
- Admin actions and any denied authorization.
- Create, update, delete on regulated entities, with before and after values where legal and safe.

**Fields:** `timestamp (UTC)`, `actorId`, `actorType` (user or service), `action`, `resourceType`, `resourceId`, `tenantId`, `result`, `ip`, `userAgent`, `requestId/traceId`, `reason`.

```json
{ "ts": "2026-03-01T10:15:00Z", "actor": "user:42", "action": "role.update",
  "resource": "user:77", "tenant": "acme", "result": "success",
  "ip": "203.0.113.5", "requestId": "a1b2c3", "change": {"role": ["viewer", "admin"]} }
```

**Making it trustworthy:**
- Append-only: the app's DB role has INSERT but not UPDATE or DELETE.
- Ship to a separate system (write-once storage, a SIEM) so a compromised app cannot erase its tracks.
- Optionally chain entries with hashes to detect tampering.
- Write the event in the same transaction as the change (or use an outbox) so you never have a change without a log.
- Retention rules follow compliance needs.

### Senior-level insight
- Never log passwords, tokens, full card numbers or secrets. Mask PII where possible.
- Audit logs are different from debug logs: stable schema, long retention, access controlled.
- Alert on patterns: many failures, role escalations, access from new geographies.
- Log injection: sanitize newlines in user-controlled values, or use structured JSON.
- Time sync matters for investigations, so use UTC and NTP.

### Follow-ups interviewers ask
- How do you guarantee the log is written? Same transaction or outbox pattern.
- How do you handle GDPR deletion vs audit retention? Pseudonymize actor IDs.
- How would you detect a token theft from logs? Refresh reuse events.
