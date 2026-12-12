# API Endpoints — Mailbox Order Manager

This is the single source of truth for every HTTP endpoint. It sits next to `docs/SRS.md`,
`docs/SYSTEM_DESIGN.md` and `docs/CODE_RULES.md` — build exactly this, nothing extra. Field
names match `config/prisma/schema.prisma` exactly (camelCase in JSON, `snake_case` in the
database). Error codes match `docs/CODE_RULES.md` §9 — do not invent new ones.

Contents: 0 If something here doesn't fit · 1 Conventions · 2 Auth · 3 Orders · 4 Admin action ·
5 Response DTOs (exact shape) · 6 Break-test (attack → result → fix) · 7 Explicitly out of scope

---

## 0. If something here doesn't fit

This doc was written from the SRS and system design before any real code existed. It is the
default — build to it unless testing shows a real reason not to (a UI need it didn't
anticipate, a validation rule that's too strict or too loose, a response shape that's awkward
to consume). You have permission to change it. Two rules when you do:

1. **Smallest change that fixes the real problem.** Don't redesign the endpoint; adjust the
   one field, status code, or rule that's actually wrong.
2. **Log it.** Add a row to the "Times Claude Code was wrong, and how I fixed it" table in
   `docs/AI_WORKLOG.md` — what this doc said, what you changed, and why testing showed it was
   needed. That table exists for exactly this; a deviation that isn't logged there is the one
   thing reviewers are told to check for.

Rules that are **not** "if it doesn't fit" — these come from the break-tested database schema
in `config/` and from `docs/CODE_RULES.md`, not from guesswork, so a change here means re-
running the 76 tests in `config/tests/`, not just editing a route handler: the state machine
transitions, the `UNIQUE(user_id, idempotency_key)` mechanism, ownership returning 404 instead
of 403, and the error code table.

---

## 1. Conventions (apply to every endpoint below)

- **Base path:** `/api`. All bodies and responses are `application/json`.
- **Auth:** session cookie only (`HttpOnly; SameSite=Lax; Secure` in prod), set by login. No
  `Authorization` header, no bearer tokens. A request with no/invalid/expired cookie gets
  **401** JSON — APIs never redirect; only page navigations do.
- **Role check happens before ownership check.** A customer calling an admin-only route gets
  **403** whether or not the resource exists. This is intentional — see §6.
- **Every non-`GET` request is checked against `Origin`.** `Origin` must equal `APP_ORIGIN`
  exactly, else **403 FORBIDDEN**. `SameSite=Lax` already stops the cookie riding along on a
  cross-site `POST`; the `Origin` check is defense in depth, not a fallback to rely on alone.
- **Request bodies are parsed with `zod().strict()`** (see `docs/CODE_RULES.md` §9) — an
  unknown key (`status`, `userId`, `id`, anything not in the schema) is a **422**, not silently
  dropped. This catches both bugs and mass-assignment attempts in one rule.
- **Error shape, every non-2xx:**
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "...", "details": {} } }
  ```
  Codes and HTTP statuses are the table in `docs/CODE_RULES.md` §9 — copied here for
  reference only:

  | code | HTTP | when |
  |---|---|---|
  | `VALIDATION_ERROR` | 422 | zod failed |
  | `IDEMPOTENCY_KEY_REQUIRED` | 400 | missing/invalid key on create |
  | `UNAUTHENTICATED` | 401 | no/invalid session, bad login |
  | `FORBIDDEN` | 403 | wrong role, bad `Origin` |
  | `NOT_FOUND` | 404 | missing **or not yours** |
  | `INVALID_TRANSITION` | 409 | state machine says no |
  | `CONFLICT` | 409 | conditional update hit 0 rows |
  | `IDEMPOTENCY_KEY_REUSED` | 409 | same key, different body |
  | `INTERNAL` | 500 | anything unexpected |

- **Dates** are ISO 8601 UTC strings (`"2026-12-13T09:14:02.531Z"`), produced by
  `Date#toISOString()`. Never send a raw `Date` object through `JSON.stringify` without this —
  Next.js route handlers do it automatically, but double-check in tests.
- **`order_events.id` is a Postgres `bigint`.** `JSON.stringify` throws on a raw `BigInt`.
  Every response that includes an event **must** map `id` to a `string` in the service layer
  before it reaches the route handler. This is not optional — it is the #1 way this API
  crashes with an unhandled 500 if skipped.
- **Responses are built from explicit DTOs, never a raw Prisma row.** `User.passwordHash`,
  `Order.lockToken`, `Order.requestHash` never appear in any response, ever — see §5 for the
  exact allow-listed shape of every object this API returns.
- **No pagination parameter controls page size.** Page size is fixed at 20 (`NFR-09`) and is
  not client-settable — a client-controlled `pageSize` is a cheap denial-of-service lever
  (`?pageSize=500000`), so it is not exposed as a parameter at all.
- **No endpoint accepts a client-chosen sort field.** Sort is always `created_at DESC, id DESC`
  (matches the DB indexes in `config/prisma/schema.prisma`). This avoids both a SQL-injection
  surface and an accidental full-table scan from sorting on a non-indexed column.

---

## 2. Auth

### `POST /api/auth/login`
Public (no session required).

**Body**
```json
{ "email": "customer@acme.com", "password": "plaintext-password" }
```
`email`: `z.string().trim().toLowerCase().email()`. `password`: `z.string().min(1).max(200)`.

**Success — 200**
```json
{ "id": "a1b2c3d4-...", "email": "customer@acme.com", "role": "CUSTOMER" }
```
Also sets the session cookie (JWT `{ sub: userId, role }`, HS256, 8 h expiry — see
`docs/CODE_RULES.md` §10). The cookie is the only place the token lives; it is never in the
JSON body.

**Errors**
| Status | Code | When |
|---|---|---|
| 401 | `UNAUTHENTICATED` | email not found **or** password wrong — same code, same message, same approximate response time (see §6, item 7) |
| 422 | `VALIDATION_ERROR` | malformed email, empty password |

### `POST /api/auth/logout`
Any authenticated user.

**Success — 204**, no body. Clears the session cookie (`Max-Age=0`). Idempotent — calling it
twice, or with no session, still returns 204.

### `GET /api/me`
Any authenticated user. **Not in the SRS's endpoint list** — added only because the header/nav
needs to know the logged-in user's email and role to render the right links, without the
client decoding the JWT itself. Keep it this small; do not add anything else to it.

**Success — 200**
```json
{ "id": "a1b2c3d4-...", "email": "customer@acme.com", "role": "CUSTOMER" }
```
**Errors:** 401 `UNAUTHENTICATED` if no valid session.

---

## 3. Orders

### `GET /api/orders`
Both roles. Customers see their own orders only; admins see all.

**Query params** (all optional)
| Param | Type | Notes |
|---|---|---|
| `status` | `PENDING \| PROVISIONING \| ACTIVE \| FAILED` | invalid value → 422, not silently ignored |
| `provider` | `google \| microsoft` | same |
| `page` | positive integer, default `1` | invalid/missing → treated as `1` (read-only endpoint, lenient); a page past the last one returns an empty `items` array with the correct `total`, not an error |

**Success — 200**
```json
{
  "items": [ /* Order summary DTO, §5.2 — no mailboxes, no events */ ],
  "page": 1,
  "pageSize": 20,
  "total": 47
}
```
Customers: `WHERE user_id = :me [AND status = ? ] [AND provider = ?]`. Admins: same without
the `user_id` filter. Both use `ORDER BY created_at DESC, id DESC` (matches
`orders_user_created_idx` / `orders_status_created_idx` / `orders_provider_created_idx` /
`orders_created_idx`).

**Errors:** 401 `UNAUTHENTICATED`; 422 `VALIDATION_ERROR` (bad `status`/`provider` value).

### `POST /api/orders`
Customer only (`403` for admin — admins don't place orders per the SRS).

**Headers:** `Idempotency-Key` — required, must parse as a valid UUID (any version Postgres's
`uuid` type accepts; v4 is simplest to generate client-side — `crypto.randomUUID()`). Modeled
on the IETF `Idempotency-Key` HTTP header draft: one key per request, client-generated,
string-valued. The database column is `@db.Uuid`, so a non-UUID value cannot be stored — reject
it in zod before it reaches the repository, not as a DB error.

**Scope of the key — read this before changing anything:** the uniqueness constraint is
`UNIQUE(user_id, idempotency_key)`, not `UNIQUE(idempotency_key)` alone. Two different
customers using the identical key string is normal and creates two independent orders, not a
conflict — proven by the "same key, other customer is allowed" test in
`config/tests/db_break_tests.sh`. Never add a global-uniqueness check on this column; it would
be a regression, not a fix.

**Body**
```json
{ "domain": "acme.com", "provider": "google", "mailboxCount": 5 }
```
- `domain` → `z.string().trim().toLowerCase().max(253)` + the same hostname regex as the DB
  `CHECK` (bare hostname only — no scheme, no path, no port: `https://acme.com/x` is rejected,
  not silently stripped down to `acme.com`).
- `provider` → `z.enum(["google", "microsoft"])`.
- `mailboxCount` → `z.number().int().min(1).max(50)` — rejects `0`, `51`, `1.5`, `"10"` (a
  string), and negative numbers.

**What happens — exact algorithm, matches `docs/CODE_RULES.md` §5 word for word; this is the
single source of truth, do not let it drift from that file:**
1. Normalize: `domain` → trim + lowercase (already done by zod, §1 doesn't repeat zod's own
   transform). `provider` and `mailboxCount` pass through as validated.
2. `requestHash = sha256(JSON.stringify({ domain, provider, mailboxCount })).hex` — **key
   order in that object is fixed as written**: `domain`, then `provider`, then `mailboxCount`.
   `JSON.stringify` serializes object keys in insertion order, so if two code paths ever build
   this object with keys in a different order, logically-identical requests get different
   hashes and idempotency silently breaks. There is exactly one place in the codebase that
   computes this hash (the order service); nowhere else re-derives it.
3. One `prisma.$transaction`, repository layer only:
   ```sql
   INSERT INTO orders (user_id, idempotency_key, request_hash, domain, provider, mailbox_count)
   VALUES ($1, $2, $3, $4, $5, $6)
   ON CONFLICT (user_id, idempotency_key) DO NOTHING
   RETURNING id
   ```
   - **Row returned** → new order. Insert N mailboxes (`position` 1..N, `address =
     "mbx{n}-{first 8 chars of order id}@{domain}"`) + the creation event (`fromStatus: null`,
     `toStatus: "PENDING"`, `actorType: "CUSTOMER"`) in the same transaction → **201**.
   - **No row returned** → `SELECT` the existing order by `(user_id, idempotency_key)`.
     - Found, `request_hash` matches → **200** with that order, unchanged (no new mailboxes,
       no new event — a replay is a read, not a write).
     - Found, `request_hash` differs → **409** `IDEMPOTENCY_KEY_REUSED`.
     - Not found at all (should be unreachable — `ON CONFLICT` only fires when a conflicting
       row exists) → `INTERNAL` 500, logged with the key and user id; this would mean the
       unique index itself is missing or broken, not a client error.
4. Never `prisma.order.upsert(...)` here, and never "check if it exists, then insert" as two
   separate statements — both reintroduce the exact race this pattern exists to close. Twenty
   parallel requests with one key is a real test in `config/tests/db_break_tests.sh`; it passes
   because step 3 is one atomic statement, not two.

**Success**
| Status | Meaning |
|---|---|
| 201 | new order created; body is the full Order detail DTO (§5.1) |
| 200 | replay of the same key + same body; body is the **existing** order, byte-for-byte what step 3 would have returned the first time — no new mailboxes, no new event, `updatedAt` unchanged |

**Errors**
| Status | Code | When |
|---|---|---|
| 400 | `IDEMPOTENCY_KEY_REQUIRED` | header missing |
| 422 | `VALIDATION_ERROR` | header present but not a valid UUID, or body fails zod |
| 403 | `FORBIDDEN` | caller is an admin, or bad `Origin` |
| 409 | `IDEMPOTENCY_KEY_REUSED` | same key, different `requestHash` |

### `GET /api/orders/:id`
Owner (customer) or any admin.

**Path param:** `id` — must parse as a UUID; a malformed value is a **422** (cheap client
error, reveals nothing about whether real orders exist — see §6, item 4).

**Success — 200**: full Order detail DTO (§5.1) — order fields, `mailboxes[]` ordered by
`position`, `events[]` ordered by `id` ascending (oldest first; chronological reading order).

**Errors**
| Status | Code | When |
|---|---|---|
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID |
| 404 | `NOT_FOUND` | order does not exist **or** exists but belongs to a different customer — identical response either way |

---

## 4. Admin action

### `POST /api/orders/:id/retry`
Admin only.

**Body:** none. **Path param:** `id`, same UUID rule as above.

**What happens:** `UPDATE orders SET status='PENDING', attempts=0 WHERE id=:id AND
status='FAILED'` (conditional update — 0 rows means someone else already moved it, or it was
never FAILED). On success: FAILED mailboxes → PENDING (ACTIVE ones are left alone — they are
never retried), then one audit event (`actorType: "ADMIN"`). Order of operations matters: the
DB trigger only allows a mailbox back to PENDING while its parent order is PENDING, so the
order row updates first, in the same transaction.

**Success — 200**: the updated Order detail DTO (§5.1), same shape as `GET /api/orders/:id`.

**Errors**
| Status | Code | When |
|---|---|---|
| 403 | `FORBIDDEN` | caller is a customer — checked **before** looking the order up, so this response is identical whether `:id` exists or not |
| 422 | `VALIDATION_ERROR` | `:id` is not a UUID |
| 404 | `NOT_FOUND` | no order with that id |
| 409 | `INVALID_TRANSITION` | order exists but is not FAILED (covers the race where it was already retried) |

---

## 5. Response DTOs (exact shape — the only fields that ever leave the server)

### 5.1 Order detail (`GET /api/orders/:id`, `POST /api/orders`, `POST /api/orders/:id/retry`)
```json
{
  "id": "a1b2c3d4-0000-0000-0000-000000000000",
  "domain": "acme.com",
  "provider": "google",
  "mailboxCount": 5,
  "status": "PROVISIONING",
  "attempts": 1,
  "lastError": null,
  "createdAt": "2026-12-13T09:00:00.000Z",
  "updatedAt": "2026-12-13T09:00:04.000Z",
  "mailboxes": [
    {
      "id": "b2c3d4e5-...",
      "position": 1,
      "address": "mbx1-7f3a9c21@acme.com",
      "status": "ACTIVE",
      "error": null,
      "createdAt": "2026-12-13T09:00:00.000Z",
      "updatedAt": "2026-12-13T09:00:03.000Z"
    }
  ],
  "events": [
    {
      "id": "1042",
      "fromStatus": null,
      "toStatus": "PENDING",
      "actorType": "CUSTOMER",
      "actor": "customer@acme.com",
      "reason": null,
      "createdAt": "2026-12-13T09:00:00.000Z"
    },
    {
      "id": "1043",
      "fromStatus": "PENDING",
      "toStatus": "PROVISIONING",
      "actorType": "WORKER",
      "actor": "worker-7f3a",
      "reason": null,
      "createdAt": "2026-12-13T09:00:01.000Z"
    }
  ]
}
```
Notes: **never** `userId`, `idempotencyKey`, `requestHash`, `lockToken`, `leaseUntil` — those
are server-internal. `event.id` is the stringified `bigint`. `event.actor` is the customer's or
admin's email for `actorType: "CUSTOMER" | "ADMIN"` (one join, via `OrderEvent.actor`), or the
raw `actorRef` string for `actorType: "WORKER"` (there is no `User` row for a worker).

### 5.2 Order summary (`GET /api/orders` list items)
Same as 5.1 minus `mailboxes` and `events` — a list screen does not need either; the detail
screen fetches them on demand.

### 5.3 User (`POST /api/auth/login`, `GET /api/me`)
```json
{ "id": "...", "email": "...", "role": "CUSTOMER" }
```
Never `passwordHash`.

---

## 6. Break-test — attack or edge case → what the endpoint does → why

This is the HTTP/API layer only. Cross-row and state-machine attacks (illegal transitions,
impersonating an admin in the audit log, lease tampering, etc.) are already covered — and
fixed at the database level with triggers — in `docs/SYSTEM_DESIGN.md` §"Break tests" and
proven by the 76 tests in `config/tests/`. Nothing below should be re-fixed in triggers; it
belongs in validation and route-handler logic instead.

| # | Attack / edge case | What would happen if unguarded | Fix |
|---|---|---|---|
| 1 | Customer sends `{ "domain": "acme.com", "status": "ACTIVE" }` on create | `status` silently ignored *or*, worse, a naive `prisma.order.create({ data: req.body })` sets it | zod `.strict()` rejects the unknown key with 422 before the service layer ever sees it |
| 2 | `mailboxCount: "10"` (string) or `1.5` or `0` or `51` | DB `CHECK` would catch `0`/`51`/non-positive, but a string or decimal might coerce unpredictably depending on the driver | zod `z.number().int().min(1).max(50)` rejects all four at the edge, before any query runs |
| 3 | `domain: "https://evil.com/steal?x=1"` | if naively stored as given, `address` generation and the DB `CHECK` (hostname-only regex) would reject it anyway, but only after a wasted DB round trip, and the error would look like a generic constraint violation | zod validates the same hostname-only regex as the DB `CHECK` at the edge, so the error is a clean 422 with a field name, not a DB error leaking through |
| 4 | Customer requests `GET /api/orders/<someone-else's-id>` | if the query were `WHERE id = :id` only, this would leak the order's existence (404 vs "403 not yours" tells an attacker which ids are real) | query is always `WHERE id = :id AND user_id = :me` for customers; 0 rows → 404, identical to a truly nonexistent id |
| 5 | Customer calls `POST /api/orders/:id/retry` with someone else's (or a random) id | if role were checked after the lookup, a customer could learn "order exists but isn't FAILED" vs "doesn't exist" from the error | role check (`requireRole("ADMIN")`) runs first, before any DB read — every customer gets the same 403 regardless of `:id` |
| 6 | Same `Idempotency-Key`, 20 parallel requests (double-click, flaky network retry) | without the DB unique constraint, this creates 20 orders | unique index on `(user_id, idempotency_key)` + `INSERT ... ON CONFLICT DO NOTHING RETURNING id` means exactly one request gets a new row; the other 19 fall through to "load the existing row by key" — proven under real concurrency in `config/tests/` |
| 7 | Login timing/response difference reveals whether an email exists | returning early on "email not found" (skipping `bcrypt.compare`) makes that response measurably faster than "password wrong" — a user-enumeration oracle | always run `bcrypt.compare` against *some* hash — a fixed dummy hash when the email isn't found — so a wrong email and a wrong password take the same code path and roughly the same time, and always return the identical 401 body |
| 8 | `page=-1`, `page=0`, `page=abc`, `page` omitted | a naive `OFFSET (page-1)*20` with `page=0` becomes `OFFSET -20`, which Postgres rejects with a raw DB error (500, and the error could leak query shape) | zod coerces and clamps: anything that isn't a positive integer is treated as `page=1`, server-side, before it reaches a query |
| 9 | `pageSize=100000` | if ever exposed as a parameter, one request could force a 100k-row scan/transfer | not exposed as a parameter at all — fixed at 20 (see §1) |
| 10 | Client passes `sort=lastError` or `sort=domain` | opens a SQL-injection-adjacent surface (dynamic `ORDER BY` built from a client string) and bypasses the indexes that exist | no sort parameter exists; sort is hardcoded `created_at DESC, id DESC` everywhere |
| 11 | A route handler does `res.json(prismaOrderRow)` directly (easy mistake once mailboxes/events need joining) | leaks `idempotencyKey`, `requestHash`, `lockToken`, and — if the `user` relation is naively included — `passwordHash` | every response is built from the explicit DTO shapes in §5; never spread a raw Prisma model into a response. Add a lint rule or code-review check for `res.json(` followed directly by a Prisma result variable |
| 12 | Response includes `order_events.id` without conversion | `JSON.stringify` throws a `TypeError` on a raw `BigInt`, which becomes an unhandled 500 with no useful error message | service layer maps `id: event.id.toString()` before the DTO leaves the service — see §1 |
| 13 | `Idempotency-Key` sent on `GET /api/orders`, `GET /api/orders/:id`, or the retry endpoint | if the framework wired idempotency-key handling globally by accident, a stray header could change read/retry behavior unexpectedly | the header is read and enforced **only** inside `POST /api/orders`; every other route ignores it completely — no shared middleware reads it |
| 14 | Cross-site form `POST` to `/api/orders` from another site, browser auto-attaches the cookie | `SameSite=Lax` already blocks the cookie on a cross-site `POST` in every modern browser, but older/misconfigured clients are not guaranteed | explicit `Origin` header check on every non-GET request is the real enforcement; `SameSite=Lax` is the first line, not the only one |
| 15 | Admin retries the same FAILED order twice at once (two admin tabs) | without a conditional update, both requests would "succeed," double-logging the retry event and possibly resetting `attempts` twice | `UPDATE ... WHERE status = 'FAILED'` — only the first request's `UPDATE` affects a row; the second gets 0 rows affected → 409 `CONFLICT`, not a silent double-apply |

---

## 7. Explicitly out of scope (do not build these — SRS/`docs/CODE_RULES.md` §2 scope rule)

- Rate limiting / `RateLimit-*` or `Retry-After` headers — no NFR asks for it; adding it now is
  scope creep for a timed test. If graders ask "what would you add with more time," point here.
- Session revocation list / "log out everywhere" — out of scope; `SESSION_SECRET` rotation is
  the only revocation mechanism, and that's acceptable for this test.
- `PATCH`/`PUT` on an order (editing domain, provider, or mailbox count after creation) — not
  in the SRS; orders are create-then-state-machine only.
- Any endpoint for sign-up, password reset, or email sending — FR-01 says users are seeded.
- IDN/punycode normalization of `domain` — accepted limitation; a look-alike Unicode domain is
  stored as typed. Flag it as a known limitation in `docs/AI_WORKLOG.md` if it comes up; do not
  spend build time on it.
