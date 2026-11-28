---
id: software-design
title: OOP, SOLID, Patterns & Architecture
group: Design & Practice
icon: 📐
summary: OOP, composition, SOLID with code, everyday design patterns, clean code, architecture styles, DDD, testing, code review, tech debt, API design, 12-factor, and designing for failure.
---

## What are the four pillars of OOP, and how do you see them in real code? {mid}

### Short answer
The four pillars are encapsulation, abstraction, inheritance and polymorphism. Encapsulation hides state behind a small interface, abstraction exposes only what the caller needs, inheritance reuses behavior from a parent type, and polymorphism lets different types be used through the same interface.

### Deep dive
Use a payment example, not animals.

```ts
interface PaymentGateway {              // abstraction
  charge(amountCents: number): Promise<string>;
}
class StripeGateway implements PaymentGateway {
  #apiKey: string;                      // encapsulation: private field
  constructor(key: string) { this.#apiKey = key; }
  async charge(amountCents: number) { /* call Stripe */ return 'ch_1'; }
}
class FakeGateway implements PaymentGateway {
  async charge() { return 'fake'; }
}
async function checkout(g: PaymentGateway) { // polymorphism
  return g.charge(1000);
}
```

- **Encapsulation**: the class protects its invariants (a `balance` cannot go negative because only `withdraw()` changes it). The point is not "make fields private", it is to keep rules in one place.
- **Abstraction**: `checkout` does not know or care how charging works. This is what lets you swap Stripe for a fake in tests.
- **Polymorphism**: the same call behaves differently by type. In TypeScript it works with interfaces and structural typing; in Go with implicit interfaces; in Rust with traits.
- **Inheritance**: a subclass reuses and extends a parent. It is the most overused pillar (see next question).

JavaScript is prototype-based; `class` is syntax over prototypes. Go and Rust have no class inheritance at all, and still do OOP-style design with interfaces/traits and composition.

### Senior-level insight
- A common mid-level answer lists the four words. A senior answer explains why they exist: managing change and dependencies.
- Encapsulation is broken by getters/setters for everything (an "anemic" object). Put behavior next to the data it changes.
- Polymorphism is better than long `if (type === ...)` chains, but do not build interface hierarchies before you have two real implementations.

### Follow-ups interviewers ask
- Abstraction vs encapsulation? One is about what you show, the other about protecting how it works inside.
- Is JS really OOP? Yes, with prototypes and closures; see the composition question.
- What is the downside of too much abstraction? Indirection and harder reading.

## When should you prefer composition over inheritance? {mid}

### Short answer
Prefer composition by default: build objects from smaller parts that you hold and delegate to ("has-a"). Use inheritance only for a true "is-a" relationship where the child can replace the parent everywhere. Inheritance creates tight coupling that is hard to change.

### Deep dive
**Problems with inheritance**:
- **Fragile base class**: a change in the parent silently breaks children.
- **Tight coupling** to the parent's internals and a fixed hierarchy. You cannot change the parent at runtime.
- **Class explosion**: `Bird`, `FlyingBird`, `SwimmingBird`, `FlyingSwimmingBird`...
- Breaks Liskov easily (the `Square extends Rectangle` problem).

**Composition**: combine small behaviors.

```ts
interface Logger { log(m: string): void }
interface Mailer { send(to: string, body: string): Promise<void> }

class SignupService {
  constructor(private mailer: Mailer, private logger: Logger) {}
  async signup(email: string) {
    this.logger.log(`signup ${email}`);
    await this.mailer.send(email, 'Welcome');
  }
}
```

Here you can swap the mailer or logger without touching `SignupService`, and test it with fakes. The "has-a" parts are injected.

**Where inheritance is fine**: a stable framework extension point (`extends Error`, React class components historically), or a template method in a small, closed hierarchy you control.

**Modern forms of composition**: React hooks and component composition (instead of class mixins), higher-order functions, Go struct embedding and interfaces, Rust traits plus generics. In React, passing `children` or render props beats a `BaseComponent` hierarchy.

### Senior-level insight
- "Favor composition over inheritance" comes from the Gang of Four book; the reason is flexibility and lower coupling, not that inheritance is evil.
- Test: can you say "X is a Y" in every context and honor Y's contract? If not, compose.
- Inheritance for code reuse only (without is-a) is the red flag.

### Follow-ups interviewers ask
- How does Go do this? Struct embedding and small interfaces.
- What is a mixin and why is it risky? Multiple inheritance of behavior with name clashes.
- Is delegation hard? Wrapper boilerplate is the cost, which is usually cheaper than a rigid hierarchy.

## Explain the first three SOLID principles (SRP, OCP, LSP) with a violation and a fix for each. {senior}

### Short answer
SRP: a class should have one reason to change. OCP: add new behavior by adding code, not by editing tested code. LSP: a subtype must be usable anywhere its base type is, without surprising the caller.

### Deep dive
**SRP violation**: one class does validation, DB access and emailing.

```ts
// Bad: three reasons to change (rules, storage, email provider)
class UserService {
  register(u: User) { /* validate */ /* db.insert */ /* smtp.send */ }
}
// Better: split by reason to change
class UserValidator { validate(u: User) {} }
class UserRepository { save(u: User) {} }
class WelcomeMailer { send(u: User) {} }
class RegisterUser { // orchestrates
  constructor(private v: UserValidator, private r: UserRepository, private m: WelcomeMailer) {}
  async run(u: User) { this.v.validate(u); await this.r.save(u); await this.m.send(u); }
}
```
"Responsibility" means a reason to change tied to one actor or concern, not "one method".

**OCP violation**: a `switch` on type that you edit for each new case.

```ts
// Bad: every new discount edits this function
function price(type: string, base: number) {
  if (type === 'vip') return base * 0.8;
  if (type === 'staff') return base * 0.5;
  return base;
}
// Better: strategies are added, not edited
type Discount = (base: number) => number;
const discounts: Record<string, Discount> = { vip: b => b * 0.8, staff: b => b * 0.5 };
const price2 = (type: string, base: number) => (discounts[type] ?? (b => b))(base);
```

**LSP violation**: `ReadOnlyFile extends File` and `write()` throws. Code that accepts a `File` and calls `write()` breaks. Fix: separate `Readable` and `Writable` interfaces. Rules: a subtype must not strengthen preconditions, must not weaken postconditions, and must not throw unexpected errors.

### Senior-level insight
- SRP is about cohesion and change, not size. Over-splitting into dozens of tiny classes is its own problem.
- OCP is not "never edit code". Apply it at the points where variation actually happens, after you have seen the second or third case.
- An `instanceof` check or a "not supported" exception in a subclass is the LSP alarm.

### Follow-ups interviewers ask
- How do you spot an SRP violation? Many unrelated imports, and PRs from different teams touch the same file.
- How do patterns relate to OCP? Strategy, decorator and plugins are OCP tools.
- Square and Rectangle example? Setting width changes height, so a Square breaks a Rectangle's contract.

## Explain Interface Segregation and Dependency Inversion, and how dependency injection relates. {senior}

### Short answer
ISP: do not force clients to depend on methods they do not use, so prefer several small interfaces. DIP: high-level policy code should depend on abstractions, not on concrete low-level details. Dependency injection is the technique of passing those dependencies in from outside.

### Deep dive
**ISP violation**: a fat interface.

```ts
// Bad: a read-only report job must implement everything
interface Storage { read(k: string): Buffer; write(k: string, d: Buffer): void; delete(k: string): void }
// Better
interface Reader { read(k: string): Buffer }
interface Writer { write(k: string, d: Buffer): void }
function buildReport(src: Reader) { /* only needs read */ }
```
Smaller interfaces are easier to fake in tests. Go's idiom: "the bigger the interface, the weaker the abstraction", and interfaces are defined by the consumer.

**DIP violation**: business logic creates its own infrastructure.

```ts
// Bad: tied to Postgres, hard to test
class OrderService {
  private db = new PgClient();
  place(o: Order) { return this.db.query('INSERT ...'); }
}
// Better: depend on an abstraction, owned by the business layer
interface OrderRepo { save(o: Order): Promise<void> }
class OrderService2 {
  constructor(private repo: OrderRepo) {}
  place(o: Order) { return this.repo.save(o); }
}
```
The arrow of source code dependency now points toward the business logic, even though at runtime it calls the database.

**Dependency injection** is how you supply the object: constructor injection (best default), setter or parameter injection. A **composition root** (the `main` file) wires everything. You can do this by hand or with a container (NestJS, InversifyJS, Spring). Plain functions work too: pass `repo` as an argument.

### Senior-level insight
- DIP is the principle, DI is a technique, and an IoC container is a tool. People mix them up in interviews.
- Do not inject everything. Pure utility functions and stable libraries (like `Math`) do not need abstraction.
- Overusing containers hides the dependency graph; constructor injection by hand stays readable in small apps.

### Follow-ups interviewers ask
- Service locator vs DI? Locator hides dependencies; DI makes them explicit.
- What about circular dependencies? Usually a design smell; extract a third module.
- How does DIP help testing? You pass in a fake repo, with no database.

## Which design patterns do you actually use day to day: factory, strategy and observer? {mid}

### Short answer
Factory creates objects without the caller knowing the concrete class. Strategy swaps an algorithm behind a common interface. Observer lets objects subscribe to events from a subject so the subject does not know its listeners. All three show up constantly in Node and TypeScript code.

### Deep dive
**Factory**: hides construction logic and chooses the implementation.

```ts
function createStorage(env: string): Storage {
  switch (env) {
    case 'prod': return new S3Storage();
    case 'test': return new MemoryStorage();
    default: return new DiskStorage();
  }
}
```
Use when creation is complex or depends on config. A plain function is often enough; you do not need a `FactoryFactory`.

**Strategy**: choose behavior at runtime. Payment methods, retry policies, sorting, pricing rules, auth methods (Passport "strategies").

```ts
type Retry = (attempt: number) => number; // delay ms
const fixed: Retry = () => 1000;
const exponential: Retry = (n) => Math.min(2 ** n * 100, 30000);
```
In JS and Go a function is often the strategy; no class needed.

**Observer / pub-sub**: `EventEmitter`, DOM events, Redux subscriptions, RxJS, Redis pub/sub, RabbitMQ topics (the distributed version).

```ts
import { EventEmitter } from 'node:events';
const bus = new EventEmitter();
bus.on('order.placed', (o) => sendEmail(o));
bus.on('order.placed', (o) => updateStock(o));
bus.emit('order.placed', order);
```
The order code does not know about email or stock.

### Senior-level insight
- Patterns are a shared vocabulary, not a goal. Use them when a force exists (a real variation point), not "to be clean".
- Observer pitfalls: memory leaks from listeners never removed, unclear execution order, errors in one listener affecting others, and hidden flow that is hard to debug. In-process emitters are not durable; use a queue when you need delivery guarantees.
- Factory + strategy + DI together replace most `if/else` on type.

### Follow-ups interviewers ask
- Strategy vs state? State changes by itself as the object moves between states; strategy is chosen by the client.
- Pull vs push observers? Push sends data in the event, pull lets listeners fetch.
- When is an event emitter the wrong tool? Cross-service communication needing durability.

## How do adapter, decorator, singleton and repository work, and what is wrong with singletons? {senior}

### Short answer
Adapter converts one interface into another that the caller expects. Decorator wraps an object to add behavior while keeping the same interface. Repository hides data storage behind a collection-like interface. Singleton ensures one instance, but it is global state in disguise, which makes testing and reasoning hard.

### Deep dive
**Adapter**: wrap a third-party API so your code depends on your interface.

```ts
interface Mailer { send(to: string, body: string): Promise<void> }
class SendGridAdapter implements Mailer {
  constructor(private client: SendGridClient) {}
  send(to: string, body: string) {
    return this.client.request({ personalizations: [{ to: [{ email: to }] }], content: body });
  }
}
```
Switching vendors changes one class. This is also the "port and adapter" idea.

**Decorator**: same interface, added behavior: logging, caching, retries, metrics.

```ts
class CachedUserRepo implements UserRepo {
  constructor(private inner: UserRepo, private cache: Map<string, User>) {}
  async find(id: string) {
    return this.cache.get(id) ?? this.inner.find(id).then(u => (this.cache.set(id, u), u));
  }
}
```
Express middleware is the same chain idea. TypeScript/Python decorators are a related language feature.

**Repository**: `UserRepo.find(id)`, `save(user)`. The domain code does not see SQL or Prisma, and tests use an in-memory version. Caveat: with Prisma you may not need a thin wrapper over a rich ORM; use it when it keeps domain code clean or queries complex.

**Singleton**: one instance, global access point.

**Problems**: hidden dependencies (any code can reach it), hard to replace in tests, shared mutable state and ordering problems, and trouble with concurrency and multiple processes ("singleton" only means one per process, not per system). In Node, a module-level instance is a "singleton" by module caching, which is fine for stateless or config-like objects (a DB pool). The fix is to create it once at the composition root and inject it.

### Senior-level insight
- Wrapping a library with an adapter is worth it for volatile or external dependencies, not for everything.
- Decorators that change semantics (a cache that returns stale data) must be explicit.
- Ask: "is this object truly unique, or do I just want one?" The latter is a DI job.

### Follow-ups interviewers ask
- Adapter vs facade vs proxy? Adapter changes an interface, facade simplifies many, proxy controls access.
- Repository vs DAO? Repository speaks domain language; DAO is closer to the tables.
- How do you test code using a singleton? Hard; this is the reason to inject.

## What makes code clean, and how do you refactor safely? {mid}

### Short answer
Clean code is code that is easy to read, change and test: clear names, small focused functions, no duplication of knowledge, and simple control flow. Refactoring is improving the structure without changing behavior, done in small steps with tests as a safety net.

### Deep dive
**Habits that matter most**:
- **Names** that say intent (`isEligibleForRefund`, not `flag2`). Good names remove the need for comments.
- **Small functions** at one level of abstraction; fewer than ~3 parameters (use an options object otherwise).
- **Early returns** instead of deep nesting (guard clauses).
- **No magic numbers**; use named constants.
- **Comments explain why**, not what.
- **DRY about knowledge**, not text. Two similar-looking blocks that change for different reasons should stay separate. A wrong abstraction costs more than duplication.
- Prefer **pure functions** and immutable data where possible; isolate side effects.

```ts
// Before
function f(u) { if (u) { if (u.active) { if (u.age >= 18) { return true; } } } return false; }
// After
const canPurchase = (u?: User) => !!u && u.active && u.age >= 18;
```

**Safe refactoring loop**:
1. Make sure tests cover the behavior (write characterization tests for legacy code).
2. Make one small change: rename, extract function, inline, move, replace conditional with polymorphism.
3. Run tests. Commit. Repeat.
4. Keep refactoring commits separate from feature commits so review is easy.

**Code smells** to watch: long function, big class, duplicated code, long parameter list, feature envy (a method uses another class's data more than its own), shotgun surgery (one change touches many files), primitive obsession.

### Senior-level insight
- Refactor when you touch the code (the "boy scout rule"), and tie larger refactors to business value. A "big rewrite" rarely finishes.
- Readability is for the next reader, often you in 6 months. Optimise for reading, not for writing.
- Use tooling: ESLint, Prettier, TypeScript strict mode, and complexity metrics, but do not chase metrics.
- Strangler pattern for big changes: route traffic slowly to new code.

### Follow-ups interviewers ask
- How do you refactor with no tests? Add characterization tests first, or use automated IDE refactors.
- When is duplication OK? Before you know the real abstraction (rule of three).
- How do you convince the team to refactor? Show cost: bugs, slow features.

## How do layered, hexagonal and clean architecture differ, and when would you use each? {senior}

### Short answer
Layered architecture stacks presentation, business and data layers with dependencies pointing down. Hexagonal (ports and adapters) and clean architecture invert that: the business core is in the center with no dependency on frameworks or databases, and all I/O is plugged in through interfaces. Use layered for simple CRUD apps and hexagonal/clean when business rules are complex or you need strong testability.

### Deep dive
**Layered** (controller, service, repository): easy to learn and fine for most apps. Risk: the business layer becomes tied to the DB model and ORM, and "service" classes turn into big procedural scripts.

**Hexagonal (Alistair Cockburn)**: the application core exposes **ports** (interfaces). **Driving** adapters call the app (HTTP controller, CLI, a queue consumer). **Driven** adapters are called by the app (Postgres repo, email sender, Stripe client). The core never imports Express or Prisma.

**Clean architecture (Robert Martin)**: concentric circles: entities, use cases, interface adapters, frameworks. The **dependency rule**: source code dependencies point only inward.

```text
src/
  domain/        entities, value objects, domain rules (no imports from outside)
  application/   use cases + port interfaces (OrderRepo, PaymentGateway)
  adapters/      http/ (Express), db/ (Prisma), mq/ (RabbitMQ)
  main.ts        composition root wires adapters into use cases
```

**What you gain**: you can test use cases in memory with fakes, swap Postgres or a payment vendor, and keep rules independent from framework upgrades (Express to Fastify, Next route handlers).

**What it costs**: more files, mapping between models (DTO, domain, DB row), and a learning curve. For a small CRUD service it is overkill.

### Senior-level insight
- They are the same core idea with different diagrams: protect the domain from details by inverting dependencies.
- A pragmatic compromise: feature-based folders, domain logic in plain functions or classes, and thin adapters, without a ceremony of 5 layers.
- Do not let ORM entities leak into HTTP responses; shape the output.
- Choose by the complexity of the domain, not by fashion.

### Follow-ups interviewers ask
- Where do transactions live? Typically in the use case or a unit-of-work port.
- Where does validation go? Input shape in the adapter; business rules in the domain.
- How do you map between models without too much boilerplate? Map only at boundaries that really differ.

## Modular monolith or microservices: how do you decide? {staff}

### Short answer
Start with a modular monolith unless you have a clear reason not to. It gives clear boundaries with simple deployment, transactions and debugging. Move a module to a separate service only when it needs independent scaling, release cadence, technology or team ownership that justify the distributed-system cost.

### Deep dive
**Modular monolith**: one deployable, but code is split into modules with explicit public APIs and no reaching into each other's tables. Enforce boundaries with folder rules, lint (`eslint-plugin-boundaries`, dependency-cruiser), or separate packages.

**Microservices** give you: independent deploy and scaling, fault isolation, team autonomy, and a freedom to choose different tech. **They cost**: network failure and latency, distributed transactions (sagas, eventual consistency), data duplication, harder debugging (needs tracing), versioned contracts, more DevOps (CI/CD, service discovery, observability), and a higher fixed cost per service.

| | Modular monolith | Microservices |
|---|---|---|
| Deploy | one unit | many |
| Consistency | ACID transactions | eventual, sagas |
| Ops cost | low | high |
| Team scaling | up to a point | better |

**When to split**: a module has very different scale (an image processor), a different failure profile, a different release speed, or a team boundary (Conway's law). Boundaries should follow business domains (bounded contexts), not technical layers.

**Warning sign**: a "distributed monolith": services that must deploy together, share one database, or call each other synchronously in long chains. You get all the costs and none of the benefits.

**Migration path**: define module boundaries first, communicate through interfaces or events, separate the data per module, then extract with the strangler pattern.

### Senior-level insight
- The hard part is not the code split, it is the **data** split and the contracts.
- If you cannot build a well-structured monolith, microservices will not save you.
- Team size is a real factor: a team of 5 running 15 services is a warning sign.
- Prefer async events (RabbitMQ) for cross-module reactions, sync calls only for queries that need an immediate answer, with timeouts and circuit breakers.

### Follow-ups interviewers ask
- How do you handle a transaction across two services? Saga with compensations or outbox pattern.
- How do you stop modules from coupling in a monolith? Lint boundaries and separate schemas.
- What is Conway's law? System design mirrors the communication structure of the organization.

## What are the core ideas of Domain-Driven Design? {senior}

### Short answer
DDD is about modeling software around the business domain, using the same language as domain experts. Key ideas: ubiquitous language, bounded contexts, and tactical building blocks like entities, value objects and aggregates that protect business rules.

### Deep dive
**Strategic design**:
- **Ubiquitous language**: developers and experts use the same terms, in conversation and in code (`Order.cancel()`, not `updateStatus(5)`).
- **Bounded context**: a boundary where a model and its terms have one clear meaning. "Customer" in Billing and in Support are different models. Contexts talk through explicit contracts (an anti-corruption layer translates).
- **Context map**: how contexts relate (upstream/downstream, shared kernel).

**Tactical design**:
- **Entity**: has identity that persists over time (`Order` with an id).
- **Value object**: no identity, compared by value, immutable (`Money(100, 'USD')`, `Email`).
- **Aggregate**: a cluster of objects treated as one unit with a **root**. The root enforces invariants and is the only entry point. Keep aggregates small and reference other aggregates by id. One transaction changes one aggregate.
- **Domain events**: facts that happened (`OrderPlaced`), used to trigger work in other parts.
- **Repository** loads and saves aggregates. **Domain service** holds logic that does not belong to one entity.

```ts
class Money {
  constructor(readonly amount: number, readonly currency: string) {
    if (amount < 0) throw new Error('negative');
  }
  add(o: Money) { return new Money(this.amount + o.amount, this.currency); }
}
```

### Senior-level insight
- DDD pays off for complex domains with many rules. For simple CRUD it is overhead.
- Strategic design (language and boundaries) gives most of the value and maps directly to microservice boundaries.
- Common mistakes: huge aggregates that cause lock contention, an anemic model where all logic sits in services, and using DDD vocabulary without talking to domain experts.
- Cross-aggregate consistency is eventual: use events and the outbox pattern.

### Follow-ups interviewers ask
- Why keep aggregates small? Less contention and simpler transactions.
- Entity vs value object? Identity vs value equality.
- What is an anti-corruption layer? A translator that stops foreign models from leaking into yours.

## What is your testing strategy: the test pyramid, mocks vs fakes, TDD, and handling flaky tests? {senior}

### Short answer
Many fast unit tests, fewer integration tests, and a small number of end-to-end tests (the pyramid). Test behavior, not implementation. Prefer fakes over heavy mocking, use TDD where it helps design, and treat flaky tests as bugs to fix or delete.

### Deep dive
**Levels**:
- **Unit**: one function or class, no I/O, runs in milliseconds. Great for business rules.
- **Integration**: real components together (service plus real PostgreSQL in Docker via Testcontainers, a real Redis). Catches SQL, serialization and config errors that mocks hide.
- **E2E**: full system through the UI or public API (Playwright). Slow and brittle, so cover only critical user journeys.
- Some teams prefer a "testing trophy": more integration tests, since they give the best confidence per cost, especially for API services.

**Test doubles**:
- **Stub**: returns canned answers.
- **Mock**: also verifies calls (`expect(mailer.send).toHaveBeenCalledWith(...)`).
- **Fake**: a working lightweight implementation (in-memory repository).
- **Spy**: records calls.

Over-mocking couples tests to implementation: a refactor breaks tests though behavior is the same. Fakes make tests read like the real flow. Mock only at boundaries you do not own.

**TDD**: red (failing test), green (smallest code to pass), refactor. It pushes you to small testable designs and gives fast feedback. It works well for logic-heavy code, less well for exploratory UI work.

**Flaky tests** come from: shared state or test order, real time (`Date.now`, sleeps), randomness, network, async races, and shared DB data. Fixes: isolate data per test, inject a clock, wait on conditions not fixed timeouts, and control seeds. Quarantine a flaky test quickly and fix it, because the team will start to ignore red builds.

### Senior-level insight
- Coverage percentage measures what ran, not what is verified. Aim at risk, not a number.
- Contract tests (Pact) protect service-to-service APIs without full E2E.
- Tests are a design feedback tool: if something is hard to test, the design has too many dependencies.

### Follow-ups interviewers ask
- How do you test code with a database? Real DB in a container, transaction rollback or truncate per test.
- How do you test time? Inject a clock or use fake timers.
- What do you do with a 40-minute test suite? Parallelize, split, run only affected tests, and fix slow tests.

## How do you run effective code reviews and manage technical debt? {senior}

### Short answer
Good code review focuses on correctness, design, risk and readability, kept small and kind, with automation handling style. Technical debt is a deliberate or accidental shortcut that has a cost over time. You manage it by making it visible, ranking it by business impact, and paying it down continuously.

### Deep dive
**As a reviewer**:
- Check in this order: does it solve the right problem, is it correct (edge cases, errors, concurrency), is it safe (auth, input validation, migrations), is it tested, is it readable and maintainable.
- Leave style to linters and formatters so humans discuss design.
- Be specific and kind: ask questions, explain why, mark optional suggestions ("nit:"). Critique the code, not the person.
- Respond quickly (within a day); slow review blocks the team.

**As an author**:
- Keep PRs small (a few hundred lines) with a clear description: what, why, how tested, risks.
- Review your own diff first. Add screenshots or logs for UI and behavior changes.
- Separate refactoring from feature changes.

**Technical debt**:
- **Deliberate** (ship now, fix later, with a ticket) vs **accidental** (we did not know better) vs **bit rot** (the world changed).
- Interest is paid as slower features, more bugs and harder onboarding.
- Ways to manage: record it in the backlog with the impact; reserve a capacity share (for example 10-20% per sprint); fix it near the code you are already changing; use metrics like lead time, change failure rate and incident count to show the cost; and make big paydowns incremental (strangler pattern, feature flags).
- Prioritize debt in areas that change often or cause incidents; ignore debt in code nobody touches.

### Senior-level insight
- Debt is a tool: taking it knowingly for a deadline is fine if you write it down and plan repayment.
- Speak in business terms to stakeholders: "this slows each feature by 2 days" works better than "the code is ugly".
- Reviews are also about spreading knowledge and standards, not only catching bugs.

### Follow-ups interviewers ask
- How do you handle a strong disagreement in review? Discuss live, refer to team guidelines, decide and record.
- How big should a PR be? Small enough to review in about 30 minutes.
- How do you stop debt from growing? Definition of done, tests, ADRs, and boundaries.

## How do you design APIs and contracts so you can change them without breaking clients? {staff}

### Short answer
Treat an API as a long-lived contract. Make additive, backward-compatible changes by default, version only for breaking changes, validate input at the boundary, and use a deprecation process with a clear timeline. Consumers you do not control will depend on every detail you expose.

### Deep dive
**Design principles**:
- Model resources and clear names; use correct HTTP methods and status codes; consistent error format (`{ code, message, details }`).
- Make `POST` safe to retry with an **idempotency key**. Paginate lists (cursor-based for large or changing data).
- Be strict in what you send, tolerant in what you read: clients should ignore unknown fields.
- Define the contract in a schema: OpenAPI, GraphQL schema, Protobuf, or Zod types shared by server and client.

**Backward compatible (safe) changes**: add an optional field, add a new endpoint, add a new enum value (only if clients handle unknown values), relax validation.

**Breaking changes**: remove or rename a field, change a type or meaning, make an optional field required, tighten validation, change error codes, change defaults.

**Evolution strategies**:
- **Expand and contract** (parallel change): add the new field, migrate clients, then remove the old one.
- **Versioning**: URL (`/v2/orders`), header, or per-field evolution in GraphQL. Fewer versions is better; each one has a maintenance cost.
- **Deprecation**: `Deprecation`/`Sunset` headers, docs, usage metrics per client, and contact owners before removal.
- **Protobuf rules**: never reuse field numbers; add new fields only.
- **Database changes** must follow the same idea: a migration that drops a column breaks old app instances during a rolling deploy. Use expand/contract there too.

**Contract testing** (Pact, schema diff checks in CI such as OpenAPI diff) catches breaks before release.

### Senior-level insight
- Anything observable becomes part of the contract (field order, error text, timing). Hyrum's law.
- Publish events with the same care: consumers in other teams you cannot see.
- Mobile apps and third parties may stay on old versions for years; plan for it.
- Prefer a long deprecation window with measured usage over a calendar date guess.

### Follow-ups interviewers ask
- REST vs GraphQL vs gRPC for compatibility? Each has tools; Protobuf and GraphQL support additive evolution well.
- How do you version an event schema? Add fields, keep a schema registry, support old versions for consumers.
- How do you roll out a DB column rename safely? Expand, backfill, dual-write, switch reads, contract.

## What is the 12-factor app, and how do you design for observability and failure? {staff}

### Short answer
The 12-factor app is a set of rules for building cloud-friendly services: config in the environment, stateless processes, disposable instances, logs as streams, and so on. Designing for observability and failure means you assume dependencies will fail, so you add timeouts, retries, circuit breakers and graceful degradation, and you emit logs, metrics and traces to understand the system.

### Deep dive
**Most useful 12-factor rules**:
- **Config in env vars**, not in code; the same build runs in every environment.
- **Stateless processes**: session and cache data go to Redis or the DB, so any instance can serve any request and you can scale horizontally.
- **Backing services as attached resources** (DB, queue) located by URL.
- **Disposable**: fast start and **graceful shutdown** on `SIGTERM`.
- **Logs to stdout** as an event stream; the platform collects them.
- **Dev/prod parity**, **one codebase**, explicit **dependencies**, strict **build/release/run** split, admin tasks as one-off processes.

**Designing for failure**:
- **Timeouts** on every network call (no timeout means a hung thread or socket forever).
- **Retries** only for idempotent operations, with exponential backoff plus jitter and a retry budget. Retry storms can take down a recovering service.
- **Circuit breaker**: stop calling a failing dependency for a while and fail fast.
- **Bulkheads**: separate pools so one slow dependency does not use all resources.
- **Graceful degradation**: serve cached or partial data. **Rate limiting** and **load shedding** protect you.
- **Idempotency** and the **outbox pattern** for reliable messaging; dead-letter queues in RabbitMQ.
- **Health checks**: liveness (restart me) vs readiness (send me traffic).

```ts
async function withRetry<T>(fn: () => Promise<T>, tries = 3) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= tries - 1) throw e;
      await new Promise(r => setTimeout(r, 2 ** i * 100 + Math.random() * 100));
    }
  }
}
```

**Observability**: three signals. **Logs** (structured JSON with a request id), **metrics** (rate, errors, duration: RED; or utilization, saturation, errors: USE), **traces** (OpenTelemetry follows a request across services via a propagated trace id). Define **SLIs/SLOs** and alert on symptoms users feel, not every CPU spike.

### Senior-level insight
- Monitoring tells you something is wrong; observability lets you ask why, including questions you did not plan for.
- Test failure on purpose: chaos tests, game days, kill a dependency in staging.
- Do not log secrets or PII; watch metric label cardinality (a user id as a label can blow up your metrics store).
- Every incident should produce a blameless postmortem and a concrete fix.

### Follow-ups interviewers ask
- Liveness vs readiness probe? Restart the container vs stop routing traffic to it.
- What is a retry storm and how do you avoid it? Backoff, jitter, budgets, and circuit breakers.
- How do you trace a request through RabbitMQ? Put the trace context in message headers.
