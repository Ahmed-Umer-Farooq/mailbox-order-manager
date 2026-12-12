# AI_WORKLOG.md

> Required deliverable. Fill it in as you go, not at the end. Be honest — reviewers check this for real steering and review.

## Planning approach
- Planning (outside the 4-hour build clock): wrote the requirements (SRS), the system design, and the database schema with Claude (chat). Break-tested the design and the schema (76 SQL tests) before writing app code. Applied the schema to Supabase.
- Build: all code written with Claude Code CLI, following `CLAUDE.md`, `docs/CODE_RULES.md`, `docs/UI_UX.md`. Each step: explore → plan (approved by me) → code → verify (typecheck, lint, tests) → small commit.

## Key prompts (3–5)
1. _(paste prompt)_ — why it worked / what it produced
2.
3.

## Times Claude Code was wrong, and how I fixed it (at least 2)
| # | What Claude did | How I noticed | Fix |
|---|---|---|---|
| 1 | | | |
| 2 | | | |

## What I changed by hand
-

## Time per phase
| Phase | Time |
|---|---|
| Planning: SRS, system design, schema, break-tests (Claude chat) | _h _m (before the build clock) |
| Setup: Next.js, Prisma client, env, seed | |
| Order creation + state machine | |
| Provider + worker | |
| Admin list, retry, audit log | |
| Customer views | |
| Tests | |
| README, video | |
| **Build total (cap 4 h)** | |
