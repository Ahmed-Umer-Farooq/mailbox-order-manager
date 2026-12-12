# Mailbox Order Manager

Internal tool: customers order pre-warmed Google/Microsoft mailboxes; a background worker provisions them through a mocked provider; admins see everything, filter, and retry failures. Test task with a 4-hour cap — build only what `docs/SRS.md` asks for.

## Read before every task
1. `docs/CODE_RULES.md` — how code must be written (layers, state machine, worker, errors, tests, git). Binding.
2. `docs/UI_UX.md` — before touching any page or component. Binding.
3. `docs/SRS.md` and `docs/SYSTEM_DESIGN.md` — what we build and how the parts connect.
4. `config/README.md` — database rules. The schema is final; the DB rejects writes that break its rules.

If a request conflicts with these docs, stop and say which rule conflicts. Do not work around a rule.

## Stack
Next.js (App Router) + TypeScript strict · PostgreSQL 16 (docker locally, Supabase live) · Prisma ORM 7 + `@prisma/adapter-pg` · zod · jose (session JWT) · bcryptjs · Vitest · Tailwind CSS · lucide-react icons.

## Commands
```bash
docker compose up -d                 # local Postgres (mailbox + mailbox_test)
npx prisma migrate deploy            # apply migrations
npx prisma generate                  # client -> src/generated/prisma
npx prisma db seed                   # 1 admin + 2 customers
npm run dev                          # web app on :3000
npm run worker                       # background worker (run 2 terminals to test concurrency)
npm run typecheck && npm run lint && npm test   # must all pass before a task is done
```

## Workflow for every task
1. Explore: read the files and docs the task touches. No code yet.
2. Plan: list files to change, the approach, and how you will verify. Wait for approval on anything non-trivial.
3. Code: smallest change that does the task. Follow CODE_RULES.md.
4. Verify: run typecheck, lint, tests. Paste the real output. Do not claim "done" without it.
5. Commit: one small Conventional Commit per finished step (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).

## Layout
```
src/app/          pages + api/**/route.ts (thin)      src/services/      business rules
src/proxy.ts      page gate only (redirect /login)    src/repositories/  only code that touches the DB
src/domain/       state machine, types, errors        src/providers/     MailboxProvider strategy + mocks
src/lib/          db, session, http helpers           src/worker/        poll loop entry
src/validation/   zod schemas                         src/components/    UI (see UI_UX.md)
config/           database (schema, migrations, SQL)  docs/              specs + rules
tests/unit · tests/integration
```

## Known traps
- `order_events.id` is BigInt → serialize as string in JSON.
- Idempotent create uses raw `INSERT … ON CONFLICT DO NOTHING` (Prisma `upsert` cannot do nested writes atomically).
- The worker claim is raw SQL with `FOR UPDATE SKIP LOCKED`; every later worker write must include `AND lock_token = $mine`.
- Supabase runtime URL is the transaction pooler (port 6543, `?pgbouncer=true`); migrations use `DIRECT_URL`.
