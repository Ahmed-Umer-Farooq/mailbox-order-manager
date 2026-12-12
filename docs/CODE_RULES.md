# CODE_RULES.md — how code is written in this repo

Read this file at the start of every task. These rules are specific on purpose: each one prevents a real bug, a review red flag, or a database rejection. When a rule and a request conflict, stop and name the rule.

Contents: 1 Workflow · 2 Scope · 3 Layers · 4 Domain & state machine · 5 Idempotent create · 6 Worker · 7 Provider · 8 Database & Prisma · 9 Validation & errors · 10 Auth & security · 11 TypeScript · 12 Next.js & UI code · 13 Testing · 14 Git · 15 Never do · 16 Definition of done

---

## 1. Workflow (every task)

1. **Explore** — read the docs and files the task touches. State what you found in 3–6 lines.
2. **Plan** — list: files to create/change, approach, risks, and the exact commands that will prove it works. For anything beyond a one-file change, wait for approval.
3. **Code** — the smallest change that completes the plan. No drive-by refactors.
4. **Verify** — run `npm run typecheck`, `npm run lint`, `npm test` (and the app/worker if behaviour changed). Paste the real output. "Should work" is not evidence.
5. **Commit** — one Conventional Commit for this step only.

If verification fails: read the error, fix the cause, re-run. Never delete, skip (`.skip`, `.only`), or weaken a test to make it pass. If stuck after 2 attempts, stop and report what you tried.

## 2. Scope

- Build only what `docs/SRS.md` lists (FR-01…FR-15, NFR-01…NFR-10). No sign-up, cancel, edit, payments, emails, dark-mode toggle, or extra pages.
- Priority if time runs short: (1) order creation + state machine, (2) provider + worker, (3) admin list + retry + audit log, (4) customer views, (5) tests.
- New npm dependency = ask first, and say why the standard library or an existing dependency is not enough.

## 3. Layers — the most important rule

```
route.ts / page.tsx  →  service  →  repository  →  Postgres
worker/index.ts      →  service  →  repository + provider
```

| Layer | Folder | May do | Must not do |
|---|---|---|---|
| Route handler | `src/app/api/**/route.ts` | read session, parse body/query with zod, call **one** service function, map result/`AppError` to JSON | business rules, `if (status === …)`, Prisma calls, try/catch that hides errors |
| Page / component | `src/app/**/page.tsx`, `src/components/` | render; Server Components may call **read** service functions; Client Components call the API | Prisma calls, status rules, permission rules |
| Service | `src/services/*.service.ts` | business rules, permissions, transactions, call repositories and the state machine | read `Request`/`cookies()`, return `Response`, import from `src/app` |
| Repository | `src/repositories/*.repository.ts` | the **only** place that imports the Prisma client; queries and raw SQL | business decisions, throwing HTTP errors |
| Domain | `src/domain/` | pure functions and types (state machine, `AppError`) | I/O of any kind |

Import direction is one-way: `app → services → repositories → lib/db`. A lower layer never imports a higher one. Every file under `services/`, `repositories/`, `lib/db.ts`, `lib/session.ts` starts with `import "server-only";`.

Route handler shape (copy this):

```ts
// src/app/api/orders/[id]/retry/route.ts
import { requireRole } from "@/lib/session";
import { handle } from "@/lib/http";
import { orderIdParams } from "@/validation/order.schemas";
import { retryOrder } from "@/services/order.service";

export const POST = handle(async (req, ctx) => {
  const user = await requireRole(req, "ADMIN");          // 401 / 403
  const { id } = orderIdParams.parse(await ctx.params); // 422 on bad input
  const order = await retryOrder({ orderId: id, actor: user });
  return { status: 200, body: order };
});
```

`handle()` (in `src/lib/http.ts`) does: Origin check for non-GET, JSON parsing, zod → 422, `AppError` → its status, anything else → 500 with a generic message and a server-side log. Every route uses it.

## 4. Domain & state machine

- One file owns the rules: `src/domain/orderStateMachine.ts`.

```ts
export const ORDER_TRANSITIONS = {
  PENDING: ["PROVISIONING"],
  PROVISIONING: ["ACTIVE", "FAILED"],
  ACTIVE: [],
  FAILED: ["PENDING"],
} as const satisfies Record<OrderStatus, readonly OrderStatus[]>;

export function canTransition(from: OrderStatus, to: OrderStatus): boolean
export function assertTransition(from: OrderStatus, to: OrderStatus): void // throws AppError("INVALID_TRANSITION", 409)
```

- Nothing else in the codebase compares statuses to decide if a move is allowed. Services call `assertTransition` and then the repository's conditional update.
- Every status change is a **conditional update in the same transaction as its audit row**:

```sql
UPDATE orders SET status = $to, ... WHERE id = $id AND status = $from
```
  0 rows updated → someone else changed it first → throw `AppError("CONFLICT", 409)`. Then insert the `order_events` row in the same transaction.
- Actor of each event: creation → `CUSTOMER` (actor_id = owner); worker moves → `WORKER` (actor_ref = worker id); retry → `ADMIN` (actor_id = admin). The database rejects anything else.
- Admin retry order inside one transaction: (1) order `FAILED → PENDING` with `attempts = 0`, `last_error = NULL`; (2) that order's `FAILED` mailboxes → `PENDING`, `error = NULL`; (3) insert event. The DB rejects step 2 before step 1.

## 5. Idempotent order creation

- Client generates one UUID when the form mounts and sends it as the `Idempotency-Key` header on submit (and on any retry of the same submit). New form = new key.
- Missing or non-UUID key → `400 IDEMPOTENCY_KEY_REQUIRED`.
- Normalize the body first (trim, lowercase domain), then `request_hash = sha256(JSON.stringify({ domain, provider, mailboxCount }))` hex.
- Repository, inside one `prisma.$transaction`:

```sql
INSERT INTO orders (user_id, idempotency_key, request_hash, domain, provider, mailbox_count)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (user_id, idempotency_key) DO NOTHING
RETURNING id
```
  - Row returned → new order: insert N mailboxes (`position` 1..N, address `mbx{n}-{first 8 chars of order id}@{domain}`), insert creation event, return **201**.
  - No row → `SELECT` the existing order by `(user_id, idempotency_key)`. Same `request_hash` → return it with **200**. Different hash → **409 IDEMPOTENCY_KEY_REUSED**.
- Do not use Prisma `upsert` here, and do not do check-then-insert.

## 6. Worker

Entry: `src/worker/index.ts`, run with `npm run worker` (`tsx`). Worker id = `${hostname}-${pid}-${random4}`, logged on start.

Loop every `WORKER_POLL_MS`:

1. **Claim** (one raw SQL statement, nothing else):
```sql
UPDATE orders
SET status = 'PROVISIONING', lock_token = gen_random_uuid(),
    lease_until = now() + make_interval(secs => $lease), attempts = attempts + 1
WHERE id = (
  SELECT id FROM orders
  WHERE status = 'PENDING' OR (status = 'PROVISIONING' AND lease_until < now())
  ORDER BY created_at, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1)
RETURNING id, status, provider, domain, lock_token, attempts
```
   Never split this into SELECT then UPDATE.
2. If it was `PENDING` before the claim, insert event `PENDING → PROVISIONING` (WORKER). A re-claimed PROVISIONING order gets no status event (no status change).
3. If `attempts > WORKER_MAX_ATTEMPTS` → finish as `FAILED` with `last_error = 'worker lease lost N times'`.
4. For each mailbox with status **PENDING** (ordered by position): call `provider.createMailbox({ mailboxId, address })`, then in one transaction: update the mailbox (ACTIVE, or FAILED + error) **and** renew the lease — both guarded by `EXISTS (… WHERE id = $order AND lock_token = $mine)` / `AND lock_token = $mine`. 0 rows → lease lost → log and stop processing this order immediately.
5. Finish (guarded by `lock_token = $mine`): all mailboxes ACTIVE → `ACTIVE`; otherwise `FAILED` with `last_error = "{k} of {n} mailboxes failed"`; clear `lock_token`/`lease_until`; insert event; same transaction.
6. On `SIGINT`/`SIGTERM`: stop claiming, finish the current mailbox, exit. Unfinished orders are re-claimed after the lease.

The worker never calls the HTTP API and never imports from `src/app`.

## 7. Provider (Strategy)

```ts
// src/providers/MailboxProvider.ts
export interface MailboxProvider {
  readonly name: Provider; // "google" | "microsoft"
  createMailbox(input: { mailboxId: string; address: string }): Promise<{ ok: true } | { ok: false; error: string }>;
}
```
- `GoogleMockProvider`, `MicrosoftMockProvider`: wait a random `MOCK_PROVIDER_MIN_MS..MAX_MS`, fail with probability `MOCK_PROVIDER_FAILURE_RATE`.
- Idempotent by `mailboxId`: keep a `Map<mailboxId, result>`; a repeat call returns the first result.
- `getProvider(name)` in `src/providers/index.ts` is the only place that picks an implementation. No `switch (provider)` anywhere else.
- Randomness and sleep are injectable (constructor params) so tests are deterministic.

## 8. Database & Prisma

- Schema and migrations live in `config/prisma/`. They are final. Never edit an applied migration. A change needs a new migration plus an update to `config/README.md` — ask first.
- Prisma client: `src/lib/db.ts`, one instance using `@prisma/adapter-pg` with `DATABASE_URL`; cache on `globalThis` in dev.
- Raw SQL only through tagged templates: `` prisma.$queryRaw`… ${value} …` `` / `$executeRaw`. Never `$queryRawUnsafe` or string concatenation.
- Always `select` explicit columns. `password_hash` is selected only in `AuthService.login`.
- Multi-step writes use `prisma.$transaction(async (tx) => { … })` and pass `tx` into repository functions.
- Map database errors in the repository: unique violation (`P2002` / `23505`) → domain meaning; `23514` check_violation from our triggers → `AppError("CONFLICT", 409)` with the DB message logged, not returned.
- Pagination: `page` ≥ 1, `pageSize` fixed 20, `ORDER BY created_at DESC, id DESC`, return `{ items, page, pageSize, total }`.

## 9. Validation & errors

- All input (body, query, params, headers we read) is parsed with zod schemas from `src/validation/`. Never read `req.json()` fields without a schema.
- Order schema: `domain` → trim, lowercase, ≤ 253, hostname regex (same as the DB CHECK); `provider` → `z.enum(["google","microsoft"])`; `mailboxCount` → `z.number().int().min(1).max(50)` (reject `"10"`, `1.5`).
- One error shape for every non-2xx response:
```json
{ "error": { "code": "INVALID_TRANSITION", "message": "Order is ACTIVE and cannot be retried.", "details": {} } }
```

| code | HTTP | when |
|---|---|---|
| `VALIDATION_ERROR` | 422 | zod failed (`details` = field errors) |
| `IDEMPOTENCY_KEY_REQUIRED` | 400 | missing/invalid key on create |
| `UNAUTHENTICATED` | 401 | no/invalid session, bad login (same message for wrong email or password) |
| `FORBIDDEN` | 403 | wrong role, bad Origin |
| `NOT_FOUND` | 404 | missing **or not yours** |
| `INVALID_TRANSITION` | 409 | state machine says no |
| `CONFLICT` | 409 | conditional update hit 0 rows / DB rule rejected |
| `IDEMPOTENCY_KEY_REUSED` | 409 | same key, different body |
| `INTERNAL` | 500 | anything unexpected — generic message, details logged server-side only |

- `AppError` (in `src/domain/errors.ts`) carries `code`, `status`, `message`, optional `details`. Services throw it; only `handle()` turns it into a response.
- Never swallow errors (`catch {}`), never return `200` with an error inside, never send stack traces or SQL to the client.

## 10. Auth & security

- Login: `bcryptjs.compare` (cost 10 in seed). Session = JWT signed with `jose` (HS256, `SESSION_SECRET`), payload `{ sub: userId, role }`, 8 h expiry.
- Cookie: `HttpOnly; Secure` (prod); `SameSite=Lax; Path=/`.
- `src/proxy.ts` only redirects page requests without a session to `/login`. It is not the security check.
- Every route handler calls `requireUser` or `requireRole`. API calls without a session get `401` JSON (no redirect).
- Ownership is part of the query: customers read with `WHERE id = $id AND user_id = $me`; not found → `404`. Admins read any order.
- Non-GET requests: `Origin` header must equal `APP_ORIGIN`, else `403`.
- Secrets only from `process.env`, validated at startup with zod in `src/lib/env.ts`. Never log secrets, tokens, or password hashes.

## 11. TypeScript

- `strict: true`, plus `noUncheckedIndexedAccess`. No `any`, no `as unknown as`, no `@ts-ignore`/`@ts-expect-error`, no non-null `!` except right after a check that proves it.
- Exported functions have explicit parameter and return types. Prefer object parameters for 3+ args.
- Use Prisma-generated enums/types (`OrderStatus`, `Provider`) — never re-declare status strings.
- Results that can fail in expected ways use discriminated unions (`{ ok: true; … } | { ok: false; error }`); unexpected failures throw.
- `BigInt` (`order_events.id`) → convert to `string` in the service before returning.
- Names: files `kebab-case` for components (`order-status-badge.tsx`), `camelCase.service.ts` / `camelCase.repository.ts`; functions are verbs (`createOrder`, `claimNextOrder`); no abbreviations.
- No dead code, commented-out code, or `console.log` left behind (use `src/lib/logger.ts`).

## 12. Next.js & UI code

- Server Components by default; `"use client"` only for interactive parts (forms, filters, polling).
- UI follows `docs/UI_UX.md` exactly: tokens, type scale, one `<h1>` per page, icon map, states. No inline hex colors, no ad-hoc font sizes.
- Data mutations from the browser go through `fetch` to our API routes; show the API's `error.message` to the user.
- Order detail polls every 3 s while status is `PENDING` or `PROVISIONING`, and stops when it becomes `ACTIVE` or `FAILED`.
- Disable a submit button while its request is in flight (the idempotency key still protects double sends).

## 13. Testing (Vitest)

- `tests/unit/orderStateMachine.test.ts`: table-driven over **all 16** (from, to) pairs — 4 allowed, 12 rejected.
- `tests/integration/createOrder.test.ts`: against the real `TEST_DATABASE_URL`. Before the suite, reset it with `DIRECT_URL=$TEST_DATABASE_URL npx prisma migrate reset --force` (a Vitest `globalSetup`); `order_events` cannot be truncated or deleted by design, so never clean up with DELETE. Each test uses its own new customer and idempotency keys. Cases: creates order + N mailboxes + 1 event; same key + same body → same order id, still 1 order; same key + different body → 409; 10 parallel requests with one key → exactly 1 order.
- Optional if time allows: worker claim with two concurrent claims → different orders; provider mock is deterministic in tests.
- Do not mock the database in integration tests. Do not test private helpers; test behaviour.
- A test must fail before the fix and pass after (show both when fixing a bug).

## 14. Git

- Conventional Commits: `feat: add order state machine`, `fix: guard worker writes with lock token`, `test: …`, `docs: …`, `chore: …`.
- One logical step per commit, each one builds and passes tests. Never one giant commit.
- Never commit `.env`, secrets, `node_modules`, `src/generated`.

## 15. Never do

- Put business logic in route handlers or components.
- Call Prisma outside `src/repositories/` (worker included).
- Change status with an unconditional `UPDATE … WHERE id = $id`.
- Process a mailbox that is not `PENDING`, or write as a worker without `lock_token = $mine`.
- Return 403 for another customer's order (it is 404).
- Invent requirements, fields, endpoints, or pages that are not in the SRS.
- Claim success without pasted command output.
- Fix a failing test by editing the test's expectation unless the expectation is proven wrong.

## 16. Definition of done (per task)

- [ ] Matches the SRS requirement(s) named in the task
- [ ] Layers respected (§3); no Prisma outside repositories
- [ ] Inputs validated with zod; errors use the shared shape
- [ ] `npm run typecheck`, `npm run lint`, `npm test` pass — output pasted
- [ ] UI (if any) checked against `docs/UI_UX.md` checklist
- [ ] One Conventional Commit
- [ ] Anything Claude got wrong in this task noted for `docs/AI_WORKLOG.md`
