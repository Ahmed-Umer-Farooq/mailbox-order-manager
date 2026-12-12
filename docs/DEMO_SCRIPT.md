# Demo video script (2–3 minutes)

Covers D-05: a customer creates an order, one success and one failure, the admin reads the audit log and retries, and the tests run.

## Before you press record
1. Record while `.env` still points at local Docker, before switching to Supabase.
2. Docker running: `docker compose up -d --wait`.
3. Optional, for empty lists on screen. This **erases whichever database `.env` points at**, so check that it is local Docker and not Supabase: `npx prisma migrate reset --force`, then `npm run db:seed`.
4. Terminal 1: `npm run dev`.
5. Terminal 2 (PowerShell): `$env:MOCK_PROVIDER_FAILURE_RATE="0"; npm run worker`. Run only this one worker.
6. Browser window A: signed out, on http://localhost:3000. Window B (private window): signed in as `admin@example.com` / `Admin123!`.
7. Terminal 3: ready in the project folder.

To change the failure rate, stop the worker with Ctrl+C (answer `Y`), then start it with the new value.

## Script

| Time | Show | Say |
|---|---|---|
| 0:00 | Login page | "This is an internal tool for ordering pre-warmed mailboxes. Customers order, a background worker creates them, admins watch and retry." |
| 0:10 | Window A: sign in as `alice@example.com` / `Customer123!`, Create order, domain `acme.com`, Google, 3 mailboxes | "The request only saves the order. Each form has an idempotency key, so a double click can't create two." |
| 0:30 | Order page going Pending → Provisioning → Active | "The worker claims it and creates the mailboxes one by one. The page updates itself." |
| 0:50 | Terminal 2: restart with `$env:MOCK_PROVIDER_FAILURE_RATE="1"; npm run worker` | "The provider is a mock that fails at random. I'm forcing a failure." |
| 1:00 | Window A: create a second order, `globex.com`, Microsoft, 3 mailboxes; wait for Failed | "The order is marked failed, with the reason and the error on each mailbox." |
| 1:25 | Window B: All orders, click the Failed filter, open the order, scroll to the audit log | "The admin sees every customer's orders. The audit log shows who changed what, and when." |
| 1:45 | Terminal 2: restart with `$env:MOCK_PROVIDER_FAILURE_RATE="0"; npm run worker` | "Now the provider recovers." |
| 1:55 | Window B: click Retry; wait for Active; show the audit log | "Retry puts only the failed mailboxes back in the queue. The log now shows the admin's retry and the worker finishing it." |
| 2:20 | Terminal 3: `npm test` | "The tests cover every state transition and idempotent creation, including ten parallel requests that produce one order." |
| 2:40 | Test summary on screen | "Two workers can run at once without taking the same order. Details are in the README." |

`npm test` erases only the local `mailbox_test` database.

## If something goes wrong
- **Order stays Pending:** the worker isn't running.
- **A retried order picks up before you expect:** that is normal, the worker polls every 2 seconds.
- **Orders from earlier testing clutter the list:** do step 3 above.
