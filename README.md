# Mailbox Order Manager

**Live app:** https://mailbox-order-manager-tan.vercel.app  
**Demo video:** https://drive.google.com/file/d/1iLzIhl8JqRpnToZfoUFIqtPiCy9Qsuid/view?usp=sharing

> **The live app has no background worker.** It shows the UI and lets you sign in and create orders, but those orders stay **Pending**. To watch an order go from Pending to Active or Failed, run the app locally (see [Setup](#setup)).
>
> **Why:** the worker is a long-running process, and Vercel only runs code while it handles a request. Running it in production needs an always-on host (usually paid) or a managed queue or worker service, which is out of scope for a free deployment of a take-home test. It is a hosting cost tradeoff, not a gap in the design.
>
> Two workers at once, crash recovery and retries were checked by hand during the build ([work log](docs/AI_WORKLOG.md)). The automated tests cover the state machine and idempotent order creation, and the database break tests cover concurrent claiming and lease fencing.

Customers order pre-warmed Google or Microsoft mailboxes. A background worker creates them through a mocked provider. Admins see every order, filter the list and retry failures.

Next.js (App Router) · TypeScript · PostgreSQL 16 · Prisma 7 · Tailwind · Vitest

## Demo accounts

Public seed accounts for reviewers, on the live app and on a local setup. They hold demo data only.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` | `Admin123!` |
| Customer | `alice@example.com` | `Customer123!` |
| Customer | `bob@example.com` | `Customer123!` |

## What you need
- Node.js 22.12 or newer
- Docker (Docker Desktop on Windows or macOS), running

## Setup

```bash
git clone https://github.com/Ahmed-Umer-Farooq/mailbox-order-manager.git
cd mailbox-order-manager
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
npm install
docker compose up -d --wait   # Postgres with databases "mailbox" and "mailbox_test"
npx prisma generate           # database client -> src/generated/prisma
npm run db:migrate            # apply the migrations
npm run db:seed               # 1 admin + 2 customers
```

`.env.example` works as it is for local use. For anything else, set your own `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### If port 5432 is already in use
This happens when PostgreSQL is installed on your machine. Create `docker-compose.override.yml` (git-ignored), then change `5432` to `5433` in the three database URLs in `.env`:

```yaml
services:
  db:
    ports: !override
      - "5433:5432"
```

## Run

Use two terminals:

```bash
npm run dev       # web app on http://localhost:3000
npm run worker    # creates the mailboxes; orders stay "Pending" without it
```

You can run `npm run worker` in several terminals. Each order is claimed by one worker only.

Each mailbox takes 2–4 seconds and fails about 20% of the time. To force an outcome, set the failure rate for one worker (`0` always succeeds, `1` always fails):

```bash
MOCK_PROVIDER_FAILURE_RATE=1 npm run worker                  # macOS / Linux
$env:MOCK_PROVIDER_FAILURE_RATE="1"; npm run worker          # Windows PowerShell
```

In PowerShell the value stays set in that terminal until you run `Remove-Item Env:MOCK_PROVIDER_FAILURE_RATE`.

## Tests

```bash
npm test                # unit + integration (needs the Docker database)
npm run typecheck
npm run lint
```

`npm test` **erases and rebuilds the database in `TEST_DATABASE_URL`** (`mailbox_test`). It refuses any host other than `localhost` or `127.0.0.1`. To keep the data and only apply new migrations, set `TEST_DB_SKIP_RESET=1`. You need that when an AI coding agent runs the tests, because Prisma blocks the reset for agents.

The database rules have their own 76 checks. They need `bash` and `psql`, and they recreate a database called `mom_test`:

```bash
PGPASSWORD=postgres PSQL_CMD="psql -h localhost -p 5432 -U postgres" bash config/tests/db_break_tests.sh
```

## How it works
- An order moves `PENDING → PROVISIONING → ACTIVE` or `FAILED`. A retry moves `FAILED → PENDING`. Every move is written to the audit log in the same transaction.
- Creating an order is idempotent: the same `Idempotency-Key` returns the same order.
- Workers claim orders with `FOR UPDATE SKIP LOCKED`. A lease lets another worker finish the order of a crashed one.
- A retry only processes the mailboxes that failed.

More detail: [architecture](docs/ARCHITECTURE.md) · [API](docs/API_ENDPOINTS.md) · [system design](docs/SYSTEM_DESIGN.md) · [database](config/README.md) · [AI work log](docs/AI_WORKLOG.md)

## Known limitations
- Live status uses polling every 3 seconds, on the order page and the admin list. The customer's list does not refresh on its own.
- The providers are mocks that remember successes in memory only. A real provider must enforce idempotency itself.
- Stopping a worker in the middle of an order counts as one attempt. After three such stops the order is marked Failed.
- There is no rate limiting and no way to revoke a session before it expires (8 hours).
- Look-alike Unicode domains are stored as typed.
- Order detail uses five text sizes, one more than the design rules allow.
- Between 768 and 1024 px wide, the admin table scrolls sideways.
- Stopping the worker with `SIGTERM` has not been tested on Windows.
