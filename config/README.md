# config/ — Database

Everything about the database lives here. The schema is **final and tested** (76 break-tests pass on PostgreSQL 16).
Do not change it without a new migration (see `docs/CODE_RULES.md` §8).

```
config/
  prisma/
    schema.prisma                         Prisma models (Prisma ORM 7)
    migrations/
      20261213000000_init/                tables, enums, keys, indexes
      20261213000100_db_hardening/        CHECKs, guard triggers, append-only audit, RLS
      migration_lock.toml
    seed.ts                               (to be written: 1 admin + 2 customers, bcrypt)
  supabase_full_schema.sql                both migrations in ONE file for the Supabase SQL Editor
  verify.sql                              checks RLS + grants after applying (Supabase)
  docker/init-test-db.sql                 creates the mailbox_test database in docker
  tests/db_break_tests.sh                 76 SQL break-tests (needs psql + a Postgres)
```

## How to apply

| Where | Command |
|---|---|
| Local / reviewer (clean clone) | `docker compose up -d` then `npx prisma migrate deploy` |
| Test database | `DIRECT_URL=$TEST_DATABASE_URL npx prisma migrate deploy` |
| Supabase (already done) | Pasted `supabase_full_schema.sql`, then told Prisma: `npx prisma migrate resolve --applied 20261213000000_init` and `npx prisma migrate resolve --applied 20261213000100_db_hardening` |

## Tables

| Table | Workload | Key design choices |
|---|---|---|
| `users` | tiny, read-mostly | `UNIQUE(email)`, email lowercase, bcrypt hash only (CHECK) |
| `orders` | read-heavy lists + hot single-row worker writes; also the job queue | `UNIQUE(user_id, idempotency_key)`; 4 list indexes; `status` denormalized for filters; `lease_until` not indexed so heartbeats stay HOT updates |
| `mailboxes` | write-heavy (1 update per provider call) | `UNIQUE(address)`, `UNIQUE(order_id, position)`; `status` not indexed on purpose |
| `order_events` | insert-only audit log | `bigint` identity id (id order = time order); append-only by trigger |

Relations: `users 1─N orders`, `orders 1─N mailboxes`, `orders 1─N order_events`, `users 1─N order_events (actor)`. All FKs `ON DELETE RESTRICT` (history is never deleted).

## Indexes and the query each one serves

| Index | Query |
|---|---|
| `orders_user_id_idempotency_key_key` (unique) | idempotent create: `INSERT … ON CONFLICT (user_id, idempotency_key) DO NOTHING` |
| `orders_user_created_idx` | customer list: `WHERE user_id = $1 ORDER BY created_at DESC, id DESC` |
| `orders_status_created_idx` | admin status filter + worker claim (`status = 'PENDING'`) |
| `orders_provider_created_idx` | admin provider filter |
| `orders_created_idx` | admin list, no filter |
| `mailboxes_order_id_position_key` (unique) | mailboxes of one order, ordered by position |
| `mailboxes_address_key` (unique) | no duplicate mailbox address anywhere |
| `order_events_order_id_idx` | audit log of one order: `WHERE order_id = $1 ORDER BY id` |

## Rules the database enforces (the app must follow them, or the write fails)

1. New order: `status = PENDING`, `attempts = 0`, owner must be a CUSTOMER.
2. Order transitions only: `PENDING→PROVISIONING`, `PROVISIONING→ACTIVE|FAILED`, `FAILED→PENDING`. ACTIVE is final.
3. Lease fields (`lock_token`, `lease_until`) are set **only** while `PROVISIONING`; lease max 5 minutes ahead.
4. `FAILED` requires `last_error`; any other status requires `last_error = NULL`.
5. Order can become `ACTIVE` only when **all** its mailboxes are `ACTIVE`.
6. Order identity fields (user, key, hash, domain, provider, count, created_at) never change.
7. Mailboxes: created `PENDING` with a `PENDING` order; `position ≤ mailbox_count`; address on the order's domain.
8. Mailbox transitions: `PENDING→ACTIVE|FAILED` only while the order is `PROVISIONING`; `FAILED→PENDING` only while the order is `PENDING`. ACTIVE is final.
9. Mailbox `FAILED` requires `error`; otherwise `error = NULL`. Address/position/order never change.
10. Audit rows: only legal transitions by the right actor (`null→PENDING` CUSTOMER owner, worker moves by WORKER with `actor_ref`, `FAILED→PENDING` by an ADMIN user). No UPDATE / DELETE / TRUNCATE.
11. `updated_at` is set by triggers (also for raw SQL). `orders.updated_at` changes on every heartbeat → usable for ETag.

**Consequences for code order:**
- Admin retry: update the **order** to PENDING first, **then** FAILED mailboxes to PENDING, then insert the event — one transaction.
- Worker: process only **PENDING** mailboxes; finish with ACTIVE (all mailboxes ACTIVE) or FAILED (with `last_error`).
- Create: insert order → insert mailboxes → insert creation event — one transaction.

## Security
- RLS enabled on all tables with **no policies**, and all grants revoked from `anon` / `authenticated`, plus default privileges revoked for future tables. The Supabase Data API cannot read or write anything; only the server (Prisma, table owner) can.
- Trigger functions use `SET search_path = ''` and schema-qualified names.
