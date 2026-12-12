# SRS — Mailbox Order Manager (v1.0)

Next.js (App Router, TypeScript) · PostgreSQL · Prisma · built with Claude Code. Same content as `SRS.pdf`.

## 1. Purpose and scope
An internal tool for a company that sells pre-warmed Google and Microsoft mailboxes. Customers order mailboxes for a domain; a background worker creates them through a provider; admins watch progress and retry failures. Goal: a small, correct and well-structured app, not a large one.

## 2. Users
- **Customer** — creates orders and sees only their own.
- **Admin** — sees all orders, filters them and retries failed ones.
- **Worker** — a system process (not a person) that provisions orders and is recorded as an actor in the audit log.

## 3. Functional requirements

| ID | Requirement | In simple words |
|---|---|---|
| FR-01 | Users log in with email and password. Users are seeded; no sign-up. | Ready-made accounts only; nobody can register. |
| FR-02 | Two roles: **customer** and **admin**. Every request checks role on the server. | Customer sees only his orders; admin sees everything. |
| FR-03 | Customer creates an order with domain, provider (`google` or `microsoft`) and mailbox count (1 to 50). | The main form of the app. |
| FR-04 | Order creation is idempotent: the client sends an `Idempotency-Key` (UUID); the same key from the same user returns the first order, not a new one. | Double click or network retry never makes two orders. |
| FR-05 | Same key with a different body returns **409 Conflict**. | A key cannot be reused for a different order. |
| FR-06 | On create, the system makes one mailbox row per count (e.g. `mbx1-7f3a9c21@acme.com`, unique), all PENDING. | Each mailbox is tracked on its own. |
| FR-07 | Order status follows the state machine (section 4). Any other move is rejected with **409**. | Status can only move in allowed steps. |
| FR-08 | Every status change writes an audit row (from, to, actor, reason, time), including creation (none to PENDING). | Full history of who changed what and when. |
| FR-09 | A separate worker process picks PENDING orders and provisions their mailboxes. | Work happens in the background, not in the web request. |
| FR-10 | Providers sit behind one interface; mock Google and mock Microsoft wait a few seconds per call and fail about 20% at random. | Swap fake for real provider later without touching other code. |
| FR-11 | If all mailboxes succeed the order becomes ACTIVE; if any fails it becomes FAILED with the error saved. | One bad mailbox marks the order as failed. |
| FR-12 | Admin can retry a FAILED order (FAILED to PENDING). Only failed mailboxes are processed again. | Retry does not redo mailboxes that already worked. |
| FR-13 | Customer screens: order list, create form, order detail with per-mailbox status and audit log. | Customer can follow each order. |
| FR-14 | Admin screen: all orders with status and provider filters, pagination and a Retry button. Admin can open any order detail to see mailboxes and the audit log. | Admin can find, inspect and fix failed orders. |
| FR-15 | All input is validated with zod. All errors use one JSON shape: `{ error: { code, message, details } }`. | Bad input is stopped early with clear messages. |

## 4. Order state machine

| From | To | Actor | When |
|---|---|---|---|
| PENDING | PROVISIONING | worker | Worker claims the order. |
| PROVISIONING | ACTIVE | worker | All mailboxes created. |
| PROVISIONING | FAILED | worker | At least one mailbox failed. |
| FAILED | PENDING | admin | Admin presses Retry. |

Every other move (e.g. ACTIVE → PENDING, PENDING → ACTIVE) is rejected. ACTIVE is final.

## 5. Non-functional requirements

| ID | Requirement | In simple words |
|---|---|---|
| NFR-01 | Two workers running at the same time never process the same order (atomic claim with `FOR UPDATE SKIP LOCKED`). | No double work, ever. |
| NFR-02 | A crashed worker does not leave an order stuck: the claim expires after a lease time; on re-claim, mailboxes already ACTIVE are skipped. | Stuck orders recover without doing work twice. |
| NFR-03 | Status change and its audit row are saved in one database transaction. | History and status can never disagree. |
| NFR-04 | Layered code: route handler to service to repository. No business logic in routes or components. | Each layer has one job; easy to test. |
| NFR-05 | Strict TypeScript, Prisma schema and migrations, seed script. | Type-safe and repeatable database setup. |
| NFR-06 | Passwords hashed (bcrypt); session in a signed, HTTP-only cookie; customers cannot read others' orders. | Basic security done right. |
| NFR-07 | Unit tests for the state machine; one integration test for idempotent order creation. | The most important rules are proven by tests. |
| NFR-08 | Clean clone runs in under 10 minutes: docker-compose Postgres, .env.example, README steps. | Reviewer can run it without help. |
| NFR-09 | Admin list stays fast with indexes on status, provider and created_at; pages of 20. | Lists load quickly as data grows. |
| NFR-10 | Claude Code CLI is the only AI coding tool. Small, meaningful commits (no single giant commit). | Clean history that shows step-by-step work. |

## 6. Deliverables

| ID | Deliverable | In simple words |
|---|---|---|
| D-01 | CLAUDE.md in repo root. | Rules Claude Code follows in this repo. |
| D-02 | docs/ARCHITECTURE.md: each design pattern used (state machine, Strategy, service + repository, queue + worker), where it lives, why it was chosen, one rejected alternative. | Explains the design choices. |
| D-03 | docs/AI_WORKLOG.md: planning approach, 3 to 5 key prompts, at least 2 times Claude Code was wrong and the fix, manual changes, time per phase and total. | Proof of how the AI was steered and reviewed. |
| D-04 | README: setup, migrations, seed, start app and worker, admin and customer logins, run tests, known limitations. | Works on a clean clone in under 10 minutes. |
| D-05 | 2 to 3 minute demo video linked at the top of the README: customer creates an order, one success and one failure, admin sees the audit log and retries, tests run. | Shows the whole flow working. |
| D-06 | GitHub repo shared with the reviewers. | How the work is submitted. |

## 7. Time limit and priority
Hard cap of 4 hours with Claude Code. Build in this order: (1) order creation and state machine, (2) provider abstraction and worker, (3) admin list with retry and audit log, (4) customer views, (5) tests. If time runs out, stop and list what is unfinished in the README.

## 8. Assumptions and out of scope
Users are seeded (1 admin, 2 customers). No real Google/Microsoft calls, no sign-up, no payments, no email sending. No order cancel or edit. The order table itself is the job queue, so no Redis or message broker is needed.
