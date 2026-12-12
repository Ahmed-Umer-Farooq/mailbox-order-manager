# AI_WORKLOG.md

> Required deliverable. Fill it in as you go, not at the end. Be honest — reviewers check this for real steering and review.

## Planning approach
- Planning (outside the 4-hour build clock): wrote the requirements (SRS), the system design, and the database schema with Claude (chat). Break-tested the design and the schema (76 SQL tests) before writing app code. Applied the schema to Supabase.
- Build: all code written with Claude Code, following `CLAUDE.md`, `docs/CODE_RULES.md`, `docs/UI_UX.md`. Connection check and skeleton first, then library files and seed, then three waves of parallel subagents (builders first, testing agents on the finished code). Each wave ended with typecheck, lint and one commit.
- Deviation from CODE_RULES §14: one commit per wave instead of one per step, requested to move faster.

## Key prompts (3–5)
1. **"Setup-and-report step only… run verify.sql first; if it fails, STOP."** It stopped on a command that does not exist in Prisma 7, instead of scaffolding on an unverified database.
2. **"Use the file name MailboxProvider.ts… as CODE_RULES §7 specifies."** Approval with one correction and the extra stub files that later prompts needed.
3. **"Safety check: if env.ts, errors.ts or seed.ts is still a placeholder, STOP."** It caught that Prompt 1 had not been run, before any subagent started.
4. **"3 waves of 5 agents… every agent owns a strictly separate list of files."** Parallel build without two agents editing one file at the same time.
5. **"Point DATABASE_URL and DIRECT_URL at local Docker… only stop if something is destructive or irreversible."** Kept all testing off the live Supabase database.

## Times Claude Code was wrong, and how I fixed it (at least 2)
| # | What Claude did | How it was noticed | Fix |
|---|---|---|---|
| 1 | Put the raw status word in the retry error: "Order is PENDING and cannot be retried." | UI testing agent, in the browser (Wave 3) | Plain sentence in `orderStateMachine.ts` |
| 2 | `DataTable` wrapped every cell, so "Google Workspace" and email addresses broke mid-word | UI testing agent screenshots | `Column.wrap`, used only for domain, customer, address and error |
| 3 | Audit log showed the worker id, including this computer's host name, to customers | UI testing agent | The service returns an empty worker id to customers |
| 4 | Old "Provisioning" entries in the audit log spun forever on finished orders | UI testing agent | `StatusBadge static` in the timeline |
| 5 | A fix for the list date tooltip (`z-10`) left a dead spot in the clickable row | UI testing agent | The whole row handles clicks; the tooltip still works |
| 6 | Committed `AGENTS.md`, a file `next dev` generates with instructions for AI agents, via `git add -A` | Commit output warnings | Deleted it and set `agentRules` / `agentUpgrade` to false |
| 7 | Screens left keyboard focus on `<body>` after paging and after Retry | UI testing agent, keyboard walk-through | Keep rows mounted while loading; move focus after Retry |

## Where the docs were wrong, and what was built instead
| Doc says | Problem | Built |
|---|---|---|
| Prompt 0: `prisma db execute --url` shows rows | No `--url` in Prisma 7, and it never prints rows | Checked with `psql` |
| CODE_RULES §6 claim SQL | `RETURNING status` is the status after the update | CTE that also returns the previous status |
| CODE_RULES §7: a repeat call returns the first result | A cached failure would make admin retry fail forever in that process | Only successes are cached |
| API_ENDPOINTS §3: non-UUID key is 422; CODE_RULES §5: 400 | Contradiction | 400 `IDEMPOTENCY_KEY_REQUIRED` |
| API_ENDPOINTS §4 and §6: lost retry race | `INVALID_TRANSITION` in one, `CONFLICT` in the other | Not FAILED: `INVALID_TRANSITION`; lost race: `CONFLICT` |
| API_ENDPOINTS §5 order shape | Screens need the active mailbox count and customer email | Added `activeMailboxCount`, and `customerEmail` for admins |
| CODE_RULES §13: test setup resets the database | Prisma blocks `migrate reset` for AI agents | `TEST_DB_SKIP_RESET=1` applies migrations without deleting |
| CODE_RULES §5: new form, new key | After `IDEMPOTENCY_KEY_REUSED` the form would be stuck | The form tells the user an order exists, then makes a new key |
| UI_UX §3: at most 4 text sizes | §6 and §9 need 5 on order detail | Followed §6 and §9 |

## Known limitations
- A graceful worker stop keeps the lease, so each re-claim counts as an attempt. Three restarts during one order mark it FAILED.
- The mock providers remember successes in memory only. A real provider must enforce idempotency itself.
- The customer order list does not refresh on its own; the order detail page does.
- A session cookie for a deleted user still passes the page guard until it expires.
- SIGTERM shutdown could not be tested on Windows.
- Deliberate: order detail uses 5 text sizes, not the 4 of UI_UX §3, because the content required by §6 and §9 needs them.
- Deliberate: the admin table scrolls sideways between 768 and 1024 px; UI_UX only requires stacked cards under 768 px.

## What I changed by hand
I did not hand-edit any source file during the 4-hour build. That was a deliberate choice, not an omission: I exercised control through the specification, not through patches after the fact.

Before any app code existed, I wrote `docs/CODE_RULES.md`, `docs/UI_UX.md` and `docs/API_ENDPOINTS.md` (with Claude in chat). They are binding, and the build prompts told Claude Code to read them first. They fixed the important things in advance: SQL patterns for idempotent create and the worker claim, key function shapes, error codes and design tokens.

The specification narrowed what Claude Code could improvise; it did not remove the need for checking. The mistakes and the gaps in my docs are listed in the two tables above. Testing agents and the verification steps found them, and Claude Code fixed them.

Decisions I made myself during the build:
- **Parallel build plan:** three waves of agents, each owning a separate list of files, with testing agents and a check after every wave.
- **Database:** develop against local Docker Postgres and switch to Supabase only at the end, so testing never touched the live database.
- **Reset before recording:** I approved erasing the local database after being told exactly what it would destroy.

## Time per phase
Taken from commit times on 13 Dec 2026. Parts of each wave ran in parallel, so phases are grouped by wave.

| Phase | Time |
|---|---|
| Planning: SRS, system design, schema, break-tests (Claude chat) | _h _m (before the build clock) |
| Connection check and skeleton (committed 01:18) | _(start time not recorded)_ |
| Env, session, errors, seed (01:18–01:30) | 12 min |
| State machine, repositories, provider, UI components, test harness (01:30–01:38) | 8 min |
| Services, API, worker, integration tests (01:38–01:49) | 11 min |
| Screens, worker proof, UI fixes (01:49–02:06) | 17 min |
| Final verification (from 02:06) | about 10 min |
| README (checked on a fresh clone) and demo script | about 5 min; video not recorded yet |
| **Build total (cap 4 h)** | about 1 h, plus the skeleton session |
