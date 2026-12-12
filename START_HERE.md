# START HERE

## What is in this kit
```
CLAUDE.md                 auto-loaded by Claude Code every session (short; points to the docs)
START_HERE.md             this file (for you, Umer)
prisma.config.ts          Prisma 7 config -> config/prisma
docker-compose.yml        local Postgres 16 (+ mailbox_test database)
.env.example  .gitignore
docs/
  SRS.pdf / SRS.md                    what we build (requirements)
  SYSTEM_DESIGN.pdf / SYSTEM_DESIGN.md  how the parts connect
  CODE_RULES.md                       binding coding rules for Claude Code
  UI_UX.md                            binding design rules (60-30-10, type scale, icons, states)
  ARCHITECTURE.md                     required deliverable (pre-filled, keep it true)
  AI_WORKLOG.md                       required deliverable (fill as you go)
  brand/logo-mark.svg, logo-preview.html   logo with hover animation
config/
  README.md                           database guide + rules the DB enforces
  prisma/schema.prisma, migrations/   final schema (init + hardening)
  supabase_full_schema.sql            one-paste version (already applied to Supabase)
  verify.sql                          RLS/grants check
  docker/init-test-db.sql
  tests/db_break_tests.sh             76 SQL break-tests
```

## Setup (10 minutes)
1. Put these files in the root of your empty GitHub repo (keep the folder structure).
2. `cp .env.example .env` and fill `SESSION_SECRET`. For Supabase, set `DATABASE_URL` (pooler 6543 + `?pgbouncer=true`) and `DIRECT_URL` (5432).
3. First commit: `git add . && git commit -m "docs: requirements, design, rules and database schema"`.
4. Start your build timer. Open Claude Code in the repo: `claude`.
5. Give the prompts below **one at a time**. Use plan mode (Shift+Tab) for each. Read the plan, correct it, then approve. After each step check the pasted test output and that a commit was made.
6. Note every time Claude is wrong in `docs/AI_WORKLOG.md` right away (you need at least 2).

## Prompts (copy one at a time)

**Prompt 0 — connection check + skeleton only (no business logic)**
```
Read CLAUDE.md, docs/CODE_RULES.md and docs/UI_UX.md first, then continue with this task.

This is a setup-and-report step only. Do not implement auth, routes logic, the state machine, the worker, or any business rule yet — those are later prompts. If you are tempted to write logic beyond an empty function body or a one-line placeholder, stop and leave a TODO comment instead.

Task:
1. Database connection check (do this first, before scaffolding anything): run
   `npx prisma db execute --url="$DIRECT_URL" --file=config/verify.sql` (load DIRECT_URL from .env)
   and show the raw output. It must show 4 rows (users, orders, mailboxes, order_events) each with
   rls_on=true, anon_can_read=false, logged_in_can_read=false, and a second row with triggers=6,
   checks=13. If it fails or the numbers differ, STOP and report exactly what happened — do not
   continue to step 2 and do not change config/ or the database to make numbers match.
2. Initialize the app: Next.js App Router + TypeScript strict (+ noUncheckedIndexedAccess),
   Tailwind with the tokens from UI_UX.md §2–4, Inter + JetBrains Mono via next/font, ESLint,
   Vitest, tsx. Install: prisma@7, @prisma/client@7, @prisma/adapter-pg, pg, zod, jose, bcryptjs,
   lucide-react, server-only, dotenv. Run `npx prisma generate`.
3. Create the exact empty skeleton below — folders + files, each file containing only a one-line
   header comment (`// <path> — implemented in Prompt <n>, see CLAUDE.md / docs/CODE_RULES.md`)
   or, for a route handler, a stub that compiles (returns 501) so `npm run typecheck` and
   `npm run lint` pass on an empty project. No real logic, no fetch calls, no Prisma calls yet.

   Backend (layout matches CLAUDE.md "Layout" section exactly):
   src/app/api/auth/login/route.ts
   src/app/api/auth/logout/route.ts
   src/app/api/me/route.ts
   src/app/api/orders/route.ts
   src/app/api/orders/[id]/route.ts
   src/app/api/orders/[id]/retry/route.ts
   src/proxy.ts
   src/domain/ (errors.ts, orderStateMachine.ts)
   src/services/ (order.service.ts, auth.service.ts)
   src/repositories/ (order.repository.ts, user.repository.ts)
   src/providers/ (index.ts, google.provider.ts, microsoft.provider.ts, types.ts)
   src/worker/index.ts
   src/lib/ (env.ts, db.ts, logger.ts, http.ts, session.ts)
   src/validation/ (order.schemas.ts, auth.schemas.ts)
   config/prisma/seed.ts

   Frontend (pages from UI_UX.md §9, components from UI_UX.md §6):
   src/app/login/page.tsx
   src/app/orders/page.tsx
   src/app/orders/new/page.tsx
   src/app/orders/[id]/page.tsx
   src/app/admin/orders/page.tsx
   src/components/ui/ (button.tsx, card.tsx, status-badge.tsx, filter-chip.tsx, data-table.tsx,
     input.tsx, provider-choice.tsx, mailbox-count-stepper.tsx, audit-timeline.tsx, toast.tsx,
     pagination.tsx, logo.tsx — logo.tsx wraps docs/brand/logo-mark.svg as a component, don't
     redraw it)
   src/components/orders/ (order-table.tsx, order-form.tsx, admin-filters.tsx) — feature
     compositions that use the src/components/ui/ primitives; nothing else is allowed to
     duplicate what those primitives already do

4. Do NOT run the seed script and do NOT write to config/prisma/seed.ts beyond a stub — seeding
   real users is Prompt 1.

Verify with: npm run typecheck, npm run lint (both must pass with 0 errors on this empty
skeleton — a stub that doesn't typecheck is not done). Paste all output, including the
verify.sql output from step 1.

Report back in plain text, not just a commit message: (a) the verify.sql result, (b) the full
`tree src` of what you created, (c) typecheck/lint results, (d) anything that blocked you or
that you had to guess because a doc didn't cover it. I will review this report before giving
you the next prompt. One commit: "chore: project skeleton + verified database connection".
```

**Prompt 1 — lib files, errors, seed**
```
Read CLAUDE.md, docs/CODE_RULES.md and config/README.md first, then continue with this task.

Task: fill in the skeleton from Prompt 0 — no new folders, only the files already created there.
- package.json scripts: dev, build, start, worker (tsx src/worker/index.ts), typecheck, lint, test, db:migrate (prisma migrate deploy), db:seed.
- src/lib: env.ts (zod-validated env), db.ts (one PrismaClient with adapter-pg), logger.ts, http.ts (handle() as in CODE_RULES §3 and §9), session.ts (jose, cookie flags §10, requireUser/requireRole).
- src/domain/errors.ts (AppError + codes table §9).
- config/prisma/seed.ts: admin@example.com / Admin123!, alice@example.com and bob@example.com / Customer123! (bcrypt cost 10, emails lowercase).
Plan first and wait for my OK. Verify with: docker compose up -d, npx prisma migrate deploy, npx prisma generate, npx prisma db seed, npm run typecheck, npm run lint. Paste output. One commit.
```

**Prompt 2 — state machine (test first)**
```
Read docs/CODE_RULES.md first, then continue with this task.

Task: src/domain/orderStateMachine.ts exactly as CODE_RULES §4, and tests/unit/orderStateMachine.test.ts covering all 16 (from,to) pairs. Write the test first, run it and show it failing, then implement and show it passing. One commit.
```

**Prompt 3 — idempotent order creation**
```
Read docs/CODE_RULES.md and config/README.md first, then continue with this task.

Task: FR-03..FR-06, FR-08 for creation. src/validation/order.schemas.ts, src/repositories/order.repository.ts (raw INSERT ... ON CONFLICT DO NOTHING as CODE_RULES §5, mailboxes, creation event, one transaction), src/services/order.service.ts createOrder, route POST /api/orders (thin, CODE_RULES §3).
Integration test tests/integration/createOrder.test.ts against TEST_DATABASE_URL with the 4 cases in CODE_RULES §13 (including 10 parallel requests -> 1 order). Plan first. Verify with typecheck, lint, test. One commit.
```

**Prompt 4 — provider + worker**
```
Read docs/CODE_RULES.md (§6 and §7) and config/README.md first, then continue with this task.

Task: MailboxProvider strategy with Google/Microsoft mocks (injectable random + sleep, idempotent by mailboxId), getProvider(), ProvisioningService, worker loop src/worker/index.ts with the exact claim SQL, lock_token fencing on every write, lease renewal per mailbox, max attempts, graceful shutdown.
Prove it: seed, create 3 orders through the API, run two workers in parallel, show logs that each order was claimed by one worker only, and show final statuses + audit events from the DB. Plan first. One commit (or two: provider, worker).
```

**Prompt 5 — read APIs, auth, retry**
```
Read docs/CODE_RULES.md first, then continue with this task.

Task: POST /api/auth/login, POST /api/auth/logout, GET /api/orders (customer own / admin all, status+provider filters, page, 20 per page), GET /api/orders/:id (owner filter -> 404), POST /api/orders/:id/retry (admin, CODE_RULES §4 retry order). src/proxy.ts page gate. Origin check on POST.
Verify with curl for: login ok/bad, customer reading another customer's order -> 404, customer calling retry -> 403, retry on non-FAILED -> 409, double retry -> second 409. Plan first. One commit.
```

**Prompt 6 — UI shell and components**
```
Read docs/UI_UX.md (all of it) and docs/CODE_RULES.md §12 first, then continue with this task.

Task: app layout with the sticky header (UI_UX §8), <Logo /> from docs/brand/logo-mark.svg with the hover animation, and the shared components in src/components/ui: Button, Card, StatCard, StatusBadge, FilterChip, DataTable (+ mobile cards), Input, ProviderChoice, Stepper, Timeline, Toast, Pagination, PageHeader, EmptyState, ErrorAlert, Skeleton. Icons only from the UI_UX §5 map. Plan first. Run the UI checklist (UI_UX §13) and report each item. One commit.
```

**Prompt 7 — screens**
```
Read docs/UI_UX.md §9–§12 and docs/CODE_RULES.md §12 first, then continue with this task.

Task: build the 5 screens in UI_UX §9 using only the shared components: /login, /orders, /orders/new (Idempotency-Key per form mount), /orders/[id] (stat cards, mailboxes table, audit timeline, polling every 3 s while PENDING/PROVISIONING, admin Retry when FAILED), /admin/orders (filter chips, table, pagination, Retry on FAILED rows). All four states on every data view. Plan first. Walk through the UI checklist. One commit per screen.
```

**Prompt 8 — finish**
```
Read docs/CODE_RULES.md §16 first, then continue with this task.

Task: README.md (demo video link placeholder at the top; setup, migrations, seed, start app and worker, logins, tests, known limitations) that works on a clean clone in under 10 minutes; update docs/ARCHITECTURE.md paths to match the real files. Verify by following the README from a fresh clone in a temp folder and paste the output. One commit.
```

## If Claude Code goes off-track
- "Stop. Re-read docs/CODE_RULES.md §3 and tell me which rule this change breaks."
- "Show me the test output, not a summary."
- "That is not in docs/SRS.md. Remove it."
