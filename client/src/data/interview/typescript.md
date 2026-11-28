---
id: typescript
title: TypeScript
group: Languages
icon: 🔷
summary: Structural typing, any/unknown/never, generics, narrowing, unions, utility and advanced types, variance, strict mode, zod, React/Express typing and compiler performance.
---

## What does structural typing mean in TypeScript, and how is it different from nominal typing? {mid}

### Short answer
In TypeScript, two types are compatible if their **shape** matches, not if they have the same name or declaration. If an object has all the required properties with compatible types, it can be used where that type is expected. Java and C# are nominal: the declared name or inheritance must match.

### Deep dive
```ts
interface Point { x: number; y: number }
class Vec { constructor(public x: number, public y: number) {} }

const p: Point = new Vec(1, 2); // OK, same shape
```

This fits JavaScript well, where code relies on duck typing. It makes mocks easy and lets libraries work without sharing base classes.

The surprise is **excess property checks**: a fresh object literal assigned directly to a type is checked for unknown keys, but a variable is not.

```ts
const a: Point = { x: 1, y: 2, z: 3 };   // Error: z not in Point
const tmp = { x: 1, y: 2, z: 3 };
const b: Point = tmp;                     // OK
```

The downside is that two different concepts with the same shape are interchangeable: `UserId` and `OrderId` both as `string` can be mixed by mistake. To get nominal-like safety, use **branded types**:

```ts
type UserId = string & { readonly __brand: "UserId" };
const asUserId = (s: string) => s as UserId;
function getUser(id: UserId) {}
getUser("abc");            // Error
getUser(asUserId("abc"));  // OK
```

The brand exists only at compile time; there is no runtime cost. Classes with `private` or `#private` members are effectively nominal, because only the declaring class can satisfy that private member.

### Senior-level insight
- Structural typing means a function accepting `{ id: string }` accepts any larger object. This is good for flexibility but can leak extra data (for example, passing a full DB row to something that serializes it).
- Brand IDs and money amounts in domain code where mix-ups are expensive.
- Types are erased at runtime, so you cannot do `instanceof` on interfaces.

### Follow-ups interviewers ask
- How do you create a nominal type in TS? Branding or private members.
- Why does an object variable skip excess property checks?
- Does `readonly` affect assignability? Not for properties; a `readonly` property is assignable to a mutable one.

## What is the difference between any, unknown and never? {mid}

### Short answer
`any` turns off type checking: you can do anything with it, and it spreads silently. `unknown` is the safe top type: anything can be assigned to it, but you must narrow it before you use it. `never` is the empty type: no value can have it. It is used for functions that never return and for exhaustive checks.

### Deep dive
```ts
let a: any = "x";
a.foo.bar();           // compiles, crashes at runtime

let u: unknown = JSON.parse(input);
u.name;                // Error
if (typeof u === "object" && u !== null && "name" in u) {
  console.log((u as { name: unknown }).name);
}
```

Use `unknown` for data from outside: `JSON.parse`, `catch (e)` (with `useUnknownInCatchVariables`, which `strict` enables), network responses, and `postMessage`. Better still, validate with a runtime schema.

`never` appears in three ways: functions that throw or loop forever (`function fail(): never`), the result of impossible narrowing, and empty unions (for example `string & number`). The exhaustiveness trick:

```ts
type Shape = { kind: "circle"; r: number } | { kind: "square"; s: number };
function area(s: Shape): number {
  switch (s.kind) {
    case "circle": return Math.PI * s.r ** 2;
    case "square": return s.s ** 2;
    default: {
      const _x: never = s; // compile error if a new kind is added and not handled
      return _x;
    }
  }
}
```

Type hierarchy: `unknown` is the top, `never` is the bottom, and `any` behaves as both (it breaks the system).

### Senior-level insight
- `any` is contagious: one `any` return type can make a whole chain untyped. Turn on `noImplicitAny`, and use ESLint rules like `no-explicit-any` and `no-unsafe-*`.
- When you must escape, prefer `unknown` plus a type guard over `as any`.
- `as` assertions are not checks. They lie to the compiler without any runtime effect.

### Follow-ups interviewers ask
- How do you do an exhaustive switch? See discriminated unions question.
- What does `catch (e)` type as in strict mode?
- Is `Object` or `{}` the same as `unknown`? No; they exclude `null` and `undefined`.

## How do generics and constraints work, and when should you not use them? {mid}

### Short answer
Generics let a function or type work with many types while keeping the relationship between them, such as "the output type matches the input type". A constraint (`T extends X`) limits what `T` can be, so you can safely use members of `X`. If the type parameter appears only once, you probably do not need a generic.

### Deep dive
```ts
function first<T>(arr: T[]): T | undefined { return arr[0]; }

function getProp<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}
getProp({ id: 1, name: "a" }, "name"); // string
getProp({ id: 1 }, "nope");            // Error
```

Useful features:
- **Default type parameters**: `interface Result<T, E = Error>`.
- **Inference**: TS infers `T` from arguments; you rarely write `<string>` by hand.
- **`const` type parameters** (TS 5.0): `function f<const T>(x: T)` keeps literal types.
- **Constraints with shapes**: `T extends { id: string }` lets you read `t.id`.

Generic classes and interfaces work the same way: `class Repo<T extends { id: string }> { ... }`.

A common mistake is a type parameter used only once:

```ts
function log<T extends string>(x: T): void {}  // T adds nothing
function log2(x: string): void {}              // same, simpler
```

Rule of thumb: a type parameter should relate at least two places (input to output, or two inputs). Otherwise use the concrete type.

Another trap: inside a generic function the type is unknown to the compiler, so `return {} as T` or `x.toString()` mostly needs the constraint to be valid.

### Senior-level insight
- Prefer fewer type parameters and clear names (`TItem`, `TKey`) in complex signatures.
- Overloads can be clearer than a heavy conditional return type for public APIs.
- Watch out for inference falling to the constraint (or `unknown`) when it has no good candidate: add a second parameter or use `NoInfer<T>` (TS 5.4+) to control which position drives inference.

### Follow-ups interviewers ask
- What does `keyof T` give you? The union of key names of `T`.
- How do you constrain a generic to a function type?
- What is the difference between `T extends U` in a constraint and in a conditional type?

## How does type narrowing work, and how do you write custom type guards? {mid}

### Short answer
Narrowing is how TypeScript refines a broad type to a more specific one inside a code branch, based on checks like `typeof`, `instanceof`, `in`, equality and truthiness. When built-in checks are not enough, you write a type predicate function (`x is Foo`) or an assertion function (`asserts x is Foo`).

### Deep dive
```ts
function len(x: string | string[] | null) {
  if (x === null) return 0;          // null removed
  if (typeof x === "string") return x.length;
  return x.length;                   // string[]
}

type Fish = { swim(): void };
type Bird = { fly(): void };
function move(a: Fish | Bird) {
  if ("swim" in a) a.swim(); else a.fly();
}
```

Custom guard:

```ts
interface User { id: string; name: string }
function isUser(v: unknown): v is User {
  return typeof v === "object" && v !== null
    && typeof (v as any).id === "string"
    && typeof (v as any).name === "string";
}

function assertDefined<T>(v: T | undefined): asserts v is T {
  if (v === undefined) throw new Error("missing");
}
```

Narrowing uses control flow analysis. It resets when the compiler cannot be sure: after a function call that might change a mutable variable, in callbacks, or on mutable properties. TS 5.5 adds inferred type predicates for simple filter callbacks, such as `arr.filter(x => x !== undefined)` narrowing the result type.

The danger: a type predicate is a **promise you make**. TS does not check that your function body matches the claim. A wrong guard gives false safety.

### Senior-level insight
- For external data, do not hand-write guards for big shapes; use a schema library (zod) that derives both the validator and the type.
- Return `v is User` only if the function returns true exactly when `v` is a `User`. If false means "not sure", the predicate is wrong.
- Prefer narrowing with a discriminant field over many `in` checks.

### Follow-ups interviewers ask
- Why does narrowing sometimes not work inside a callback?
- What is the difference between a type predicate and an assertion function?
- How do you narrow `Object.keys` results? Keys are `string[]`, so you need a cast or helper.

## What are discriminated unions, and why are they better than optional fields? {mid}

### Short answer
A discriminated union is a union of object types that share a literal-typed field (the discriminant, such as `kind` or `status`). Checking that field narrows the whole object to one variant. It models "one of several states" so impossible combinations cannot be represented.

### Deep dive
Bad design with optionals:

```ts
type State = { loading: boolean; data?: User; error?: string };
// allows loading=true with data AND error at the same time
```

Better:

```ts
type State =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: User }
  | { status: "error"; error: string };

function render(s: State) {
  switch (s.status) {
    case "success": return s.data.name;   // data exists here
    case "error":   return s.error;
    case "idle":
    case "loading": return null;
  }
}
```

Benefits: no non-null assertions (`!`), the compiler checks each branch, and adding a new variant produces errors in every place that forgot to handle it (with the `never` exhaustiveness check or the return-type check above). This is the same idea as sum types or algebraic data types in Rust (`enum`) and Go-style result types.

Common uses: Redux actions, API results (`{ ok: true, value } | { ok: false, error }`), reducers with `useReducer`, WebSocket message types, and parsed AST nodes.

The discriminant must be a literal type (string, number, boolean, `null`, `undefined`) and a common property name. With `strict`, TS narrows also by truthiness on `ok: true | false`.

### Senior-level insight
- Make impossible states unrepresentable: model state first, then write the UI. This removes whole classes of bugs.
- Use a `Result<T, E>` union for expected failures and exceptions for unexpected ones.
- Do not discriminate by `instanceof` for data that crosses JSON boundaries; class identity is lost after serialization.

### Follow-ups interviewers ask
- How do you enforce exhaustiveness? See any/unknown/never question.
- How would you type a reducer's actions?
- What is a tagged union in JSON APIs and how do you validate it? See zod question.

## What is the difference between `type` and `interface`, and when do you use each? {mid}

### Short answer
Both describe object shapes and are mostly interchangeable. `interface` supports declaration merging and `extends`, and gives clearer error messages in some cases. `type` can name anything: unions, tuples, primitives, mapped and conditional types. A common rule: use `interface` for public object shapes that may be extended, `type` for everything else; most important is to be consistent.

### Deep dive
```ts
interface A { x: number }
interface A { y: number }          // merges: A has x and y

type B = { x: number };
type B = { y: number };            // Error: duplicate identifier

type ID = string | number;         // only type alias can do this
type Pair = [string, number];
type Keys = keyof User;
```

Extending: `interface C extends A { z: number }` vs `type C = A & { z: number }`. With interfaces, conflicting property types are reported as an error at the declaration. With intersections, conflicts may produce `never` for that property and you find out later.

Performance: the compiler caches interface relationships by name, while intersections are re-computed in some cases, so deep `&` chains on large types can be slower. This is a small effect in normal code.

Classes can `implements` both an interface and an object type alias (if it is statically known). Mapped types only work with `type`.

Index signatures: an interface type is not implicitly assignable to `Record<string, unknown>`, but a type alias is. This is a classic surprise when passing an interface object to a function expecting an index signature.

### Senior-level insight
- For library authors, interface merging is a feature (plugins extend `Request` in Express). For app code, merging is mostly accidental, so `type` is safe.
- Do not spend interview time on this debate. Say the real differences (merging, unions, mapped types) and state your team's convention.
- Pick one and enforce it with ESLint (`consistent-type-definitions`).

### Follow-ups interviewers ask
- What is declaration merging used for? See declaration merging question.
- Why is an interface not assignable to `Record<string, unknown>`?
- How do `extends` and `&` differ on conflicts?

## Which built-in utility types do you use, and how would you implement a few of them? {mid}

### Short answer
Utility types transform existing types: `Partial`, `Required`, `Readonly`, `Pick`, `Omit`, `Record`, `Exclude`, `Extract`, `NonNullable`, `ReturnType`, `Parameters`, `Awaited`. They are built from mapped and conditional types, so knowing how to write them shows you understand the type system.

### Deep dive
```ts
interface User { id: string; name: string; email?: string }

type Draft = Partial<User>;                 // all optional
type Public = Omit<User, "email">;          // remove keys
type Idx = Record<string, User>;            // dictionary
type Fn = (a: number) => Promise<string>;
type R = ReturnType<Fn>;                    // Promise<string>
type V = Awaited<ReturnType<Fn>>;           // string
```

Implementations:

```ts
type MyPartial<T> = { [K in keyof T]?: T[K] };
type MyPick<T, K extends keyof T> = { [P in K]: T[P] };
type MyOmit<T, K extends keyof any> = Pick<T, Exclude<keyof T, K>>;
type MyExclude<T, U> = T extends U ? never : T;
type MyReturnType<F> = F extends (...a: any[]) => infer R ? R : never;
```

`Exclude` is a **distributive** conditional type: with a union on the left it is applied to each member, which is why `Exclude<"a" | "b", "a">` gives `"b"`.

Practical uses: `Partial<T>` for patch/update payloads, `Pick` for DTOs, `Record<Status, string>` to force a full lookup table (the compiler complains if a status is missing), `Readonly` for config, `NonNullable` after filtering.

### Senior-level insight
- `Omit` on a union type collapses it, because `keyof (A | B)` is only the shared keys. Use a distributive version for unions.
- `Partial<T>` is shallow. For nested updates write a `DeepPartial` and be careful with arrays and functions.
- Derive types from one source of truth (`typeof config`, `z.infer`, `ReturnType`) instead of duplicating them.

### Follow-ups interviewers ask
- What does distributive mean in conditional types? See advanced types question.
- How do you make a `DeepReadonly`?
- What is the difference between `Record<string, T>` and an index signature?

## Explain mapped types, conditional types, template literal types and `infer`. {senior}

### Short answer
Mapped types build a new object type by looping over keys (`[K in keyof T]`). Conditional types choose a type with `A extends B ? X : Y`. Template literal types build string types from other string types. `infer` lets a conditional type capture part of a matched type into a new variable. Together they let you derive types instead of writing them by hand.

### Deep dive
```ts
// mapped with key remapping (as) and modifiers
type Getters<T> = {
  [K in keyof T as `get${Capitalize<string & K>}`]: () => T[K];
};
type G = Getters<{ name: string; age: number }>;
// { getName: () => string; getAge: () => number }

type Mutable<T> = { -readonly [K in keyof T]-?: T[K] };

// conditional + infer
type ElementOf<T> = T extends (infer U)[] ? U : never;
type UnwrapPromise<T> = T extends Promise<infer U> ? UnwrapPromise<U> : T;

// template literal
type Event = "click" | "focus";
type Handler = `on${Capitalize<Event>}`; // "onClick" | "onFocus"

type Route = "/users/:id";
type Params<S> = S extends `${string}:${infer P}/${infer Rest}`
  ? P | Params<`/${Rest}`>
  : S extends `${string}:${infer P}` ? P : never;
type P1 = Params<Route>; // "id"
```

Points to remember:
- Conditional types are **distributive** over naked type parameters. Wrap in a tuple (`[T] extends [U]`) to turn that off.
- `infer` only works inside the `extends` clause of a conditional type.
- Recursion is allowed but limited in depth (about 1000 for tail-recursive conditional types, much less otherwise). Complex types hurt compile times and error readability.
- Template literal types on unions multiply: two unions of size 100 produce 10,000 strings, which the checker may reject.

### Senior-level insight
- Advanced types are for library code and shared contracts. In app code, simple explicit types are easier for the team to read and debug.
- Always add type tests (for example with `expectTypeOf` in Vitest, or `tsd`) for clever types, so they do not break silently.
- Look at the type of the final result when debugging: hover, or use a helper `type Expand<T> = { [K in keyof T]: T[K] }` to flatten.

### Follow-ups interviewers ask
- What does distributive mean and how do you stop it?
- How would you type `Object.fromEntries` results or a path string like `"a.b.c"`?
- When do these types slow down the compiler? See performance question.

## What is variance in TypeScript, and why are function parameters tricky? {staff}

### Short answer
Variance describes how subtyping of type arguments affects subtyping of the generic type. Covariant: `Dog` is a `Animal`, so `Box<Dog>` is a `Box<Animal>`. Contravariant: it flips, as with function parameters. Invariant: neither direction works. TypeScript is intentionally a bit unsound in some places, such as method parameters and arrays, to stay practical.

### Deep dive
- **Covariant** positions: return types, readonly properties. `() => Dog` is assignable to `() => Animal`.
- **Contravariant** positions: function parameters (under `strictFunctionTypes`). `(a: Animal) => void` is assignable to `(d: Dog) => void`, because a function that accepts any Animal can safely handle a Dog.
- **Invariant**: mutable read/write positions should be invariant, but TS treats object properties and arrays as covariant, which is unsound:

```ts
class Animal { name = "" }
class Dog extends Animal { bark() {} }

const dogs: Dog[] = [new Dog()];
const animals: Animal[] = dogs;   // allowed (unsound)
animals.push(new Animal());       // now dogs contains a non-Dog
```

`strictFunctionTypes` (part of `strict`) makes function-type **properties** contravariant in parameters. But **method** syntax stays bivariant on purpose, so that `Array<Dog>` can be assigned to `Array<Animal>`:

```ts
interface A { handle: (x: Dog) => void }   // checked strictly
interface B { handle(x: Dog): void }       // bivariant, looser
```

Since TS 4.7 you can annotate type parameters with `in` and `out`: `interface Producer<out T>`, `interface Consumer<in T>`. These document intent, check it, and can speed up the checker, since it can skip structural comparison.

### Senior-level insight
- Practical rule: data you only read behaves covariantly, handlers/callbacks you only call with values behave contravariantly. A type used in both ways is invariant.
- This matters for event emitters, React props with callbacks (`onChange`), and repository interfaces.
- Prefer `ReadonlyArray<T>` in function parameters: it is safely covariant and tells callers you will not mutate.

### Follow-ups interviewers ask
- Why does `strictFunctionTypes` not apply to method shorthand?
- What does `out T` do?
- Why is `readonly string[]` safer as an argument type?

## What is declaration merging and where is it used in real projects? {senior}

### Short answer
Declaration merging is when TypeScript combines multiple declarations with the same name into one definition. Interfaces merge their members; namespaces merge with classes, functions and enums; and `declare module` can add types to an existing library. The most common real use is augmenting third-party types, like adding `user` to Express's `Request`.

### Deep dive
```ts
interface Box { width: number }
interface Box { height: number }
const b: Box = { width: 1, height: 2 }; // merged
```

Module augmentation for Express:

```ts
// types/express.d.ts
import "express";
declare module "express-serve-static-core" {
  interface Request {
    user?: { id: string; role: "admin" | "user" };
  }
}
```

After this, `req.user` is typed in every handler. The file must be included by `tsconfig` (`include`/`typeRoots`) and must be a module (have an import or export), or it becomes a global declaration and does not augment.

Global augmentation: `declare global { interface Window { analytics: Analytics } }` inside a module.

Rules: merged interface members that are not functions must have identical types; function members become overloads, where later declarations get higher priority. Type aliases and `class`-to-`class` do not merge. Enums merge with other enums of the same name.

Risks: augmentation is global and invisible at the use site. Two libraries adding the same property with different types cause errors that are hard to trace.

### Senior-level insight
- Marking `user` optional (`user?`) is honest: middleware may not have run. Use a guard or a typed handler wrapper for authenticated routes to avoid `!` everywhere.
- Keep augmentations in one `types/` folder, and name the files clearly.
- When you see "property does not exist on type Request", the fix is augmentation, not `(req as any)`.

### Follow-ups interviewers ask
- Why does my `.d.ts` augmentation not work? Check the file is a module and included in `tsconfig`.
- Can type aliases be merged? No.
- How do you type `process.env`? Augment `NodeJS.ProcessEnv`, or better, parse env with zod.

## Should you use enums or union types? {mid}

### Short answer
In most code, string literal unions are simpler: they have no runtime output, work well with JSON, and are easy to extend. Enums create a real runtime object, which is useful when you need to iterate values or reference them by name at runtime. Numeric enums have known loose spots, so avoid them or use `const` objects.

### Deep dive
```ts
type Role = "admin" | "user" | "guest";

enum Status { Active = "ACTIVE", Banned = "BANNED" }

const ROLES = ["admin", "user", "guest"] as const;
type Role2 = typeof ROLES[number];         // union derived from array, plus runtime values

const Status2 = { Active: "ACTIVE", Banned: "BANNED" } as const;
type Status2 = typeof Status2[keyof typeof Status2];
```

Enum details:
- Regular enums generate JavaScript code (an object, with reverse mapping for numeric ones).
- `const enum` is inlined at compile time, but it causes problems with `isolatedModules` and Babel/esbuild per-file transpilers, and in published libraries. Avoid it.
- Numeric enums accept any number in older versions (`let s: Num = 42` compiled), a known soundness hole; newer versions are stricter but string unions are still safer.
- Enums are nominal-ish: a string literal `"ACTIVE"` is not assignable to `Status`, which annoys API code.
- The `erasableSyntaxOnly` option (TS 5.8) and Node's built-in TypeScript stripping do not support enums, because they need code generation.

The `as const` pattern gives the best of both: a runtime object plus a union type, with no special syntax.

### Senior-level insight
- In a Prisma or zod stack you already get string unions, which keeps the whole stack consistent.
- Use a `Record<Role, ...>` lookup to force handling of every member.
- If a team uses enums, string enums only, never `const enum` in shared packages.

### Follow-ups interviewers ask
- Why do enums break with `isolatedModules`?
- How do you iterate over all values of a union?
- What does `as const` do?

## Which strict tsconfig flags matter most, and what do they catch? {senior}

### Short answer
`"strict": true` turns on a group of checks. The big ones are `strictNullChecks`, `noImplicitAny`, `strictFunctionTypes` and `useUnknownInCatchVariables`. Beyond `strict`, I add `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride` and `noFallthroughCasesInSwitch`. Strictness is cheap at the start of a project and costly to add later.

### Deep dive
- `strictNullChecks`: `null` and `undefined` are separate types. This removes the "billion dollar mistake" class of errors at compile time.
- `noImplicitAny`: forces you to type parameters, so inference gaps do not silently become `any`.
- `strictPropertyInitialization`: class fields must be set in the constructor.
- `noUncheckedIndexedAccess` (not in `strict`): `arr[i]` and `obj[key]` become `T | undefined`, which matches reality.
- `exactOptionalPropertyTypes`: `{ a?: string }` does not accept an explicit `undefined`.
- `noImplicitReturns`, `noUnusedLocals`: tidy-up checks, often better in ESLint.

Module-related flags matter for tooling:
- `isolatedModules`: ensures each file can be transpiled alone (required for esbuild, SWC, Babel).
- `verbatimModuleSyntax`: keeps `import type` explicit.
- `moduleResolution`: `bundler` for Vite/Next apps, `nodenext` for Node ESM.
- `skipLibCheck`: skips checking `.d.ts` files; a large speed gain with low risk.

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "isolatedModules": true,
    "skipLibCheck": true
  }
}
```

### Senior-level insight
- To migrate a large JS or loose TS codebase, enable flags one at a time, or use per-folder `tsconfig` files extending a base, and ratchet up with a CI check that counts errors.
- `strict` can include new flags in future TS versions, so upgrades may surface new errors. Pin the TS version and upgrade on purpose.
- `tsc` type-checks; most build tools only strip types. Run `tsc --noEmit` in CI.

### Follow-ups interviewers ask
- Why does `noUncheckedIndexedAccess` annoy people and why use it anyway?
- How do you adopt strict mode in a big existing codebase?
- What is the difference between `target` and `lib`?

## Why do you need runtime validation like zod if you already have TypeScript types? {senior}

### Short answer
TypeScript types exist only at compile time and are erased. They cannot check data that comes from outside the program: HTTP bodies, query strings, env variables, database JSON, third-party APIs. A runtime validator like zod checks the real value, and also infers the TypeScript type from the same schema, so the type and validation cannot drift apart.

### Deep dive
`const user = (await res.json()) as User` is not safe. It tells the compiler to trust you; if the API changes, you get `undefined` errors deep in your code.

```ts
import { z } from "zod";

const User = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  age: z.number().int().min(0).optional(),
  role: z.enum(["admin", "user"]),
});
type User = z.infer<typeof User>;

const result = User.safeParse(await res.json());
if (!result.success) {
  return reply.status(400).json({ errors: result.error.flatten() });
}
const user: User = result.data; // now truly typed
```

Where to validate: at **every trust boundary**. Request bodies and params in Express/Next route handlers, env vars on startup (fail fast), webhook payloads, LLM structured output, and `localStorage` reads. Inside the program, trust the types.

Zod also transforms (`z.coerce.number()` for query strings, defaults, trimming) and strips unknown keys by default, which helps against mass assignment. Alternatives: Valibot (smaller bundle), ArkType, and TypeBox (JSON Schema based, fast with Fastify).

Trade-offs: validation costs CPU on hot paths; schemas add bundle size on the client; and `z.infer` types are inferred from the schema, so very large schemas can slow the checker.

### Senior-level insight
- One schema shared between client and server (a monorepo package) gives end-to-end safety.
- Distinguish **input** and **output** types when you use transforms (`z.input` vs `z.output`).
- Validation answers "is it well-formed?"; it does not replace authorization or business rules.

### Follow-ups interviewers ask
- How do you validate with Prisma types? Use a schema at the edge; Prisma types cover the DB side.
- What does `safeParse` give vs `parse`?
- How do you validate LLM JSON output?

## How do you type React components and hooks, and Express handlers? {senior}

### Short answer
For React, type props with an explicit interface/type, let `useState` infer where it can, and give generics when the initial value is empty or `null`. For hooks, type inputs and outputs and use tuples with `as const`. For Express, type `Request` generics (params, response body, request body, query) and use module augmentation for custom fields.

### Deep dive
React:

```tsx
type ButtonProps = {
  variant?: "primary" | "ghost";
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
} & React.ComponentPropsWithoutRef<"button">;

function Button({ variant = "primary", ...rest }: ButtonProps) {
  return <button data-variant={variant} {...rest} />;
}

const [user, setUser] = useState<User | null>(null);
const ref = useRef<HTMLInputElement>(null);

function useToggle(initial = false) {
  const [on, set] = useState(initial);
  return [on, () => set(v => !v)] as const; // tuple, not (boolean | fn)[]
}
```

Generic components: `function List<T>({ items, render }: { items: T[]; render: (i: T) => ReactNode })`. Use `children: React.ReactNode`. Prefer plain function components over `React.FC` (it adds little now, and older versions added implicit children).

Express:

```ts
import { Request, Response, NextFunction } from "express";

type Params = { id: string };
type Body = { name: string };
type Query = { verbose?: string };

app.post("/users/:id", (req: Request<Params, User, Body, Query>, res: Response<User>) => {
  res.json({ id: req.params.id, name: req.body.name });
});

const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);
```

### Senior-level insight
- Express types are a promise, not a guarantee: `req.body` typed as `Body` is not validated. Validate with zod first, then use the parsed value.
- Extend native element props (`ComponentPropsWithoutRef`) so wrapper components accept `className`, `aria-*` and so on.
- Use discriminated union props for components with variants that need different required props.

### Follow-ups interviewers ask
- How do you type a polymorphic `as` prop?
- How do you type a context with a non-null default?
- How do you type custom `req.user`? See declaration merging question.

## How do you build type-safe API contracts between frontend and backend? {staff}

### Short answer
The goal is one source of truth for request and response shapes, checked at compile time on both sides and validated at runtime at the boundary. Options: shared zod schemas in a monorepo package, tRPC (types flow from the server router to the client without codegen), or generating types and clients from an OpenAPI/GraphQL schema.

### Deep dive
**Shared schema package.** Define zod schemas in `packages/contracts`. The server validates input and the client uses `z.infer` types and optionally parses responses. Simple and flexible; you write the fetch layer yourself.

**tRPC.** The client imports only the *type* of the server router (`typeof appRouter`), so there is no code generation and refactors show up as compile errors. Works well when both sides are TypeScript in one repo. Weakness: tight coupling, and it is not a public REST API for other consumers.

**OpenAPI.** Write the spec first (or generate it from zod/decorators) and generate the client and types (`openapi-typescript`, `orval`). Best for public APIs and multi-language clients. Needs a codegen step in CI.

**GraphQL codegen.** Types from the schema and operations; strong for field-level typing.

```ts
// contracts
export const CreateUser = z.object({ email: z.string().email() });
export type CreateUser = z.infer<typeof CreateUser>;
export type UserDto = { id: string; email: string };

// client
async function createUser(body: CreateUser): Promise<UserDto> {
  const r = await fetch("/api/users", { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
```

Dates are a common trap: `Date` becomes a string in JSON, so the DTO type must say `string` (or use `z.coerce.date()` on parse). Also never expose Prisma model types directly as API types; map to DTOs so DB changes do not leak.

### Senior-level insight
- Contract tests and versioning matter: types do not protect deployed clients from an old server (mobile apps especially). Add fields as optional, and avoid breaking changes.
- Compile-time safety across a network is only as good as deployment order; use backward-compatible changes.
- Choose by consumers: internal TS-only -> tRPC or shared zod; public or polyglot -> OpenAPI.

### Follow-ups interviewers ask
- How do you handle errors in typed contracts? Use a union of success and error shapes.
- How do you version an API without breaking old clients?
- Why not return Prisma types directly?

## Why can the TypeScript compiler be slow, and how do you improve its performance? {staff}

### Short answer
Type checking cost grows with project size and type complexity. Common causes are large unions and intersections, deep conditional or recursive types, heavy inference in generic libraries, and too many files in one project. Fix it by measuring first, simplifying types, using project references and incremental builds, and skipping library checks.

### Deep dive
Measure:
- `tsc --extendedDiagnostics` shows time for parse, bind, check, and memory.
- `tsc --generateTrace out/` creates a trace you open in Chrome tracing or Perfetto, to find the files and types that cost the most.

Typical fixes:
- `skipLibCheck: true` and a tight `include`/`exclude` (do not accidentally include `node_modules`, build output or test fixtures).
- `incremental: true` (with `.tsbuildinfo`) and **project references** (`composite: true`) so unchanged packages are not rechecked in a monorepo.
- Prefer `interface extends` over big `&` intersections; the compiler caches interface relationships.
- Give explicit return types on exported functions, so the checker does not infer huge types and declaration emit stays fast.
- Avoid enormous unions (thousands of members) and template literal types that expand to many strings.
- Limit recursive conditional types; use tail-recursive forms where possible.
- Be careful with libraries whose types are heavy (some ORM or schema libraries with deep inference). Split schemas, or annotate intermediate types.

Separate **type checking** from **transpiling**: use esbuild, SWC or Vite for fast builds and dev servers (they only strip types), and run `tsc --noEmit` in a separate CI step or editor process. Faster options exist: the TypeScript team has been working on a native compiler port (Go) for much faster checks; check its current status before relying on it.

### Senior-level insight
- Editor lag is often one slow type, not the whole project. Use the trace to find it rather than guessing.
- `isolatedModules` and explicit type annotations help parallel and fast tooling.
- Do not use `any` as a "performance fix" for a complicated type; simplify the design instead.

### Follow-ups interviewers ask
- What are project references and when do you use them?
- How do you find the slowest type in a project?
- Why separate `tsc` checking from bundling?
