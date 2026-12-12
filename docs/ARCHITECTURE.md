# ARCHITECTURE.md

> Required deliverable. Keep it true to the code: update "Lives in" paths when files are final, and delete anything not built.

## Overview
Next.js App Router app with a separate Node worker process, both using the same service and repository layers on PostgreSQL. Route handlers are thin; all rules live in services and the domain layer. See `docs/SYSTEM_DESIGN.md` for diagrams and flows.

## Design patterns

| Pattern | Lives in | Why I chose it | Alternative I rejected (and why) |
|---|---|---|---|
| State machine | `src/domain/orderStateMachine.ts` | Allowed moves are one table; every change is a conditional UPDATE plus an audit row in the same transaction, so invalid or racing transitions fail cleanly. Easy to unit-test all 16 pairs. | Status `if/else` in handlers — rules get duplicated and drift. |
| Strategy (provider abstraction) | `src/providers/MailboxProvider.ts`, `google.provider.ts`, `microsoft.provider.ts`, `index.ts` | Google and Microsoft share one interface; the worker doesn't know which one it calls; real APIs can replace the mocks without touching the worker. | `switch (provider)` inside the worker — every new provider edits worker code. |
| Service layer + Repository | `src/services/`, `src/repositories/` | Handlers only parse and respond; services hold rules and transactions; repositories are the only DB code. Rules are testable without HTTP. | Prisma calls in route handlers — business logic in handlers is a red flag in the task. |
| Queue + Worker (Postgres as queue) | `src/worker/index.ts`, claim SQL in `src/repositories/order.repository.ts` | `FOR UPDATE SKIP LOCKED` gives each worker a different order; lease + heartbeat recover crashed workers; `lock_token` fencing stops a slow, expired worker from writing. No extra infrastructure. | Redis + BullMQ — another service to run and keep consistent with the DB. |
| Idempotency key | `src/services/order.service.ts` + `UNIQUE(user_id, idempotency_key)` | The database guarantees one order per key even under concurrent requests (`INSERT … ON CONFLICT DO NOTHING`). | Check-then-insert in code — two requests can both pass the check. |

## Defence in depth (database)
The database also enforces the state machine, lease rules, mailbox rules and an append-only audit log (`config/prisma/migrations/*_db_hardening`). The app checks first for good error messages; the DB is the last line if code has a bug.

## Trade-offs / known limitations
- Polling (3 s) instead of websockets for live status.
- Mock providers keep their idempotency map in memory (per worker process).
- The full list of known limitations is in `docs/AI_WORKLOG.md`.
