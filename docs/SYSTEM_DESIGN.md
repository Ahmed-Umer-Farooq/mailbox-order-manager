# System Design — Mailbox Order Manager (v1.1)

Text version of `SYSTEM_DESIGN.pdf` for Claude Code. Database details: `config/README.md`. Coding rules: `CODE_RULES.md`.

## 1. Architecture — two paths

```
WEB PATH (synchronous)
Browser ──► proxy.ts ──► Route handler ──► Service layer ──► Repository ──► PostgreSQL
(pages)     (redirect    (session, zod,     (rules, state      (Prisma +       users, orders,
             to /login)   1 service call)    machine, tx)       1 raw SQL)      mailboxes, order_events

BACKGROUND PATH (asynchronous)
Worker process ──► ProvisioningService ──► Repository ──► PostgreSQL (orders table = job queue)
 (npm run worker)          │
                           └──► Provider (Strategy): GoogleMock / MicrosoftMock (2–4 s, ~20% fail)
```

Why two paths: the web request only saves the order and returns fast; slow provider calls happen later in the worker. Run two worker copies: they never take the same order.

## 2. Data model (summary — full rules in `config/README.md`)

- `users` (id, email UNIQUE, password_hash bcrypt, role CUSTOMER|ADMIN)
- `orders` (id, user_id FK, domain, provider, mailbox_count 1–50, status, idempotency_key, request_hash, attempts, lock_token, lease_until, last_error, timestamps) — `UNIQUE(user_id, idempotency_key)`
- `mailboxes` (id, order_id FK, position, address UNIQUE, status PENDING|ACTIVE|FAILED, error, timestamps) — `UNIQUE(order_id, position)`
- `order_events` (bigint id, order_id FK, from_status, to_status, actor_type CUSTOMER|ADMIN|WORKER, actor_id, actor_ref, reason, created_at) — append-only

Relations: users 1─N orders 1─N mailboxes; orders 1─N order_events. 3NF; one denormalization: `orders.status` kept as a column for fast filters (history lives in events).

## 3. API endpoints

| Method | Path | Who | What | Responses |
|---|---|---|---|---|
| POST | `/api/auth/login` | public | check email + bcrypt, set session cookie (HttpOnly, SameSite=Lax, Secure in prod, 8 h; JWT `{sub, role}`) | 200 · 401 (same message for wrong email or password) · 422 |
| POST | `/api/auth/logout` | any user | clear cookie | 204 |
| GET | `/api/orders?status=&provider=&page=` | both | customer: own only; admin: all; 20 per page; sort created_at desc, id desc | 200 `{items, page, pageSize, total}` · 401 · 422 |
| POST | `/api/orders` + header `Idempotency-Key` (UUID) | customer | body `{domain, provider, mailboxCount}`; create order + N mailboxes + creation event in one transaction | 201 new · 200 replay · 400 missing key · 403 admin · 409 key reused with other body · 422 |
| GET | `/api/orders/:id` | owner / admin | order + mailboxes + audit events | 200 · 404 (also when not yours) |
| POST | `/api/orders/:id/retry` | admin | FAILED → PENDING, failed mailboxes → PENDING, attempts = 0, event | 200 · 403 · 404 · 409 |

Every error: `{ "error": { "code", "message", "details" } }`. Unknown errors → 500 without stack trace. API without a session → 401 JSON (only pages redirect). Every POST checks `Origin`.

## 4. Flows

**A · Customer creates an order**
1. Form opens → makes an `Idempotency-Key` (UUID).
2. Submit → `POST /api/orders`; handler checks session, role = customer, zod.
3. Service normalizes body, computes `request_hash`, repository runs `INSERT … ON CONFLICT (user_id, idempotency_key) DO NOTHING RETURNING id` in a transaction.
4. New row → insert N mailboxes + event (null → PENDING) → 201. No row → load existing: same hash → 200 with it; different → 409.
5. Two requests at once: the unique index lets one win; the other gets no row and returns the winner.

**B · Worker provisions an order**
1. Every 2 s, one SQL statement claims the oldest PENDING order (or PROVISIONING with `lease_until < now()`) with `FOR UPDATE SKIP LOCKED LIMIT 1` → PROVISIONING, new `lock_token`, lease = now + 30 s, attempts + 1.
2. Same transaction: event PENDING → PROVISIONING (a re-claim has no status change, so no event).
3. attempts > 3 → FAILED "worker lease lost 3 times".
4. Provider chosen by `order.provider` (Strategy).
5. Each PENDING mailbox: call provider with `mailbox.id`, save result and renew the lease — all `WHERE lock_token = mine`. 0 rows → lease lost → stop.
6. Finish: ACTIVE if all mailboxes ACTIVE, else FAILED + `last_error` (required); event; clear token. The database enforces both.

**C · Admin retries**
1. Admin list filtered to FAILED; Retry shows only on FAILED rows.
2. `POST /api/orders/:id/retry` → role = admin, else 403.
3. State machine: FAILED → PENDING allowed? else 409.
4. Transaction: first `UPDATE orders … WHERE status = 'FAILED'` (0 rows → 409, another admin was first), then FAILED mailboxes → PENDING, then event (actor = admin). Order matters: the DB only lets a mailbox return to PENDING while its order is PENDING.
5. Worker picks it up again (flow B). ACTIVE mailboxes are never called again.

## 5. Design patterns

| Pattern | Lives in | Why | Rejected alternative |
|---|---|---|---|
| State machine | `src/domain/orderStateMachine.ts` | one table of allowed moves; `transition()` = conditional UPDATE (status = expected) + audit row; easy unit tests | if/else status checks spread in code |
| Strategy | `src/providers/` (`MailboxProvider`) | Google and Microsoft share one interface; real APIs can replace mocks | `switch(provider)` inside the worker |
| Service + Repository | `src/services/`, `src/repositories/` | thin route handlers; rules testable without HTTP; DB code in one place | Prisma calls inside route handlers |
| Queue + Worker | `src/worker/index.ts` + orders table | SKIP LOCKED claim, lease + heartbeat for crashes, lock_token fencing for slow workers; no new infrastructure | Redis + BullMQ (extra service to run) |
| Idempotency key | OrderService + UNIQUE index | the database guarantees one order per key, even under races | check-then-insert in code (race) |

## 6. Break tests (attack → fix)

| Attack | Would break | Fix |
|---|---|---|
| Two workers at once | same order twice | atomic claim with `FOR UPDATE SKIP LOCKED` |
| Worker slower than lease | 2nd worker re-claims a live order | heartbeat renews lease per mailbox + `lock_token` fencing; old writes match 0 rows |
| Crash after provider call, before save | mailbox created twice | `mailbox.id` is the provider idempotency key |
| Crash on every attempt | endless loop | attempts > 3 → FAILED with reason |
| Two admins retry together | double retry | conditional update; second gets 409 |
| Double click / same key other body | two orders / wrong order | `UNIQUE(user_id, idempotency_key)`; hash differs → 409 |
| Customer edits the URL id / calls retry | IDOR / acts as admin | owner filter in the query → 404; role check in handler → 403 |
| CSRF from another site | actions triggered | SameSite=Lax + Origin check |
| Bad input | bad rows | zod + DB CHECK constraints → 422 |
| Two orders, same domain | duplicate address | address includes 8 chars of order id; global UNIQUE |
| Guessing emails at login | user enumeration | same 401 message |

## 7. Folders and commands

```
src/app/ (pages + api) · src/proxy.ts · src/lib/ · src/domain/ · src/validation/
src/services/ · src/repositories/ · src/providers/ · src/worker/ · src/components/
config/ (database) · docs/ · tests/unit · tests/integration
```

```bash
docker compose up -d
cp .env.example .env && npm install
npx prisma migrate deploy && npx prisma db seed
npm run dev        # :3000
npm run worker     # run twice to test
npm test
```

Worker stop: on Ctrl+C / SIGTERM it stops claiming, finishes the current mailbox and exits; the rest is picked up when the lease ends.
