#!/usr/bin/env bash
# Break-tests the schema on a real Postgres. Usage: bash config/tests/db_break_tests.sh  (needs a local Postgres; edit P= below)
set -u
P="${PSQL_CMD:-psql -h localhost -p 5432 -U postgres} -v ON_ERROR_STOP=1 -q -X"   # override: PSQL_CMD="psql -h host -p port -U user"
cd "$(dirname "$0")/../.."
$P -d postgres -c "DROP DATABASE IF EXISTS mom_test" -c "CREATE DATABASE mom_test"
D="$P -d mom_test"
# Fake Supabase roles with Supabase-like default grants, to prove the revoke works.
$D -c "DO \$\$BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END\$\$;" \
   -c "DO \$\$BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END\$\$;"
# Supabase-like default: every new table is granted to anon/authenticated
$D -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;"
$D -f config/supabase_full_schema.sql && echo "ONE-PASTE SQL APPLIED"
# Prisma creates its own table later (after the paste) -> must NOT be readable by anon
$D -c "CREATE TABLE _prisma_migrations (id varchar(36) PRIMARY KEY)"

pass=0; fail=0
expect_ok()   { if $D -c "$2" >/dev/null 2>&1; then echo "  PASS  $1"; pass=$((pass+1)); else echo "  FAIL  $1 (should succeed)"; $D -c "$2"; fail=$((fail+1)); fi; }
expect_fail() { if $D -c "$2" >/dev/null 2>&1; then echo "  FAIL  $1 (should be rejected)"; fail=$((fail+1)); else echo "  PASS  $1"; pass=$((pass+1)); fi; }

H=$(printf 'a%.0s' {1..64})
BC='$2b$10$abcdefghijklmnopqrstuuabcdefghijklmnopqrstuvwxyz01234'
$D -c "INSERT INTO users(id,email,password_hash,role) VALUES
 ('00000000-0000-0000-0000-00000000000a','admin@test.com','$BC','ADMIN'),
 ('00000000-0000-0000-0000-00000000000c','cust@test.com','$BC','CUSTOMER'),
 ('00000000-0000-0000-0000-00000000000d','cust2@test.com','$BC','CUSTOMER')"
C=00000000-0000-0000-0000-00000000000c
K=11111111-1111-1111-1111-111111111111

echo "== users"
expect_fail "uppercase email rejected"        "INSERT INTO users(email,password_hash) VALUES ('Bob@test.com','$BC')"
expect_fail "duplicate email rejected"        "INSERT INTO users(email,password_hash) VALUES ('cust@test.com','$BC')"
expect_fail "plain-text password rejected"    "INSERT INTO users(email,password_hash) VALUES ('x@test.com','secret123')"

echo "== orders: input rules"
expect_fail "mailbox_count 0 rejected"        "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','acme.com','google',0,gen_random_uuid(),'$H')"
expect_fail "mailbox_count 51 rejected"       "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','acme.com','google',51,gen_random_uuid(),'$H')"
expect_fail "uppercase domain rejected"       "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','ACME.com','google',1,gen_random_uuid(),'$H')"
expect_fail "invalid domain rejected"         "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','acme','google',1,gen_random_uuid(),'$H')"
expect_fail "unknown provider rejected"       "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','acme.com','yahoo',1,gen_random_uuid(),'$H')"
expect_fail "bad request_hash rejected"       "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','acme.com','google',1,gen_random_uuid(),'xyz')"
expect_fail "order for unknown user rejected" "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES (gen_random_uuid(),'acme.com','google',1,gen_random_uuid(),'$H')"

echo "== idempotency (INSERT ... ON CONFLICT DO NOTHING)"
UPSERT="INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','acme.com','google',2,'$K','$H') ON CONFLICT (user_id,idempotency_key) DO NOTHING RETURNING id"
R1=$($D -At -c "$UPSERT"); R2=$($D -At -c "$UPSERT")
if [ -n "$R1" ] && [ -z "$R2" ]; then echo "  PASS  first insert creates, repeat returns nothing (no 2nd order)"; pass=$((pass+1)); else echo "  FAIL  idempotent insert ($R1 / $R2)"; fail=$((fail+1)); fi
expect_ok   "same key, other customer is allowed" "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('00000000-0000-0000-0000-00000000000d','acme.com','google',1,'$K','$H')"
# 20 parallel requests with the same key -> exactly 1 order
K2=22222222-2222-2222-2222-222222222222
for i in $(seq 1 20); do $D -c "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','race.com','google',1,'$K2','$H') ON CONFLICT (user_id,idempotency_key) DO NOTHING" & done; wait
N=$($D -At -c "SELECT count(*) FROM orders WHERE idempotency_key='$K2'")
[ "$N" = "1" ] && { echo "  PASS  20 parallel same-key requests -> 1 order"; pass=$((pass+1)); } || { echo "  FAIL  parallel idempotency: $N orders"; fail=$((fail+1)); }

O=$R1
echo "== mailboxes"
expect_ok   "mailboxes created"                 "INSERT INTO mailboxes(order_id,position,address) VALUES ('$O',1,'mbx1-aaaaaaaa@acme.com'),('$O',2,'mbx2-aaaaaaaa@acme.com')"
expect_fail "duplicate address rejected"        "INSERT INTO mailboxes(order_id,position,address) VALUES ('$O',3,'mbx1-aaaaaaaa@acme.com')"
expect_fail "duplicate position rejected"       "INSERT INTO mailboxes(order_id,position,address) VALUES ('$O',1,'mbx9-aaaaaaaa@acme.com')"
expect_fail "error on non-FAILED mailbox rejected" "UPDATE mailboxes SET error='x' WHERE order_id='$O' AND position=1"

echo "== state machine guard"
expect_fail "PENDING -> ACTIVE rejected"        "UPDATE orders SET status='ACTIVE' WHERE id='$O'"
expect_fail "PROVISIONING without lease rejected" "UPDATE orders SET status='PROVISIONING' WHERE id='$O'"
expect_fail "lease on PENDING order rejected"   "UPDATE orders SET lock_token=gen_random_uuid() WHERE id='$O'"
expect_fail "changing domain after create rejected" "UPDATE orders SET domain='evil.com' WHERE id='$O'"

echo "== worker claim (SKIP LOCKED) with two workers at once"
for i in 1 2 3 4; do $D -c "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','w$i.com','microsoft',1,gen_random_uuid(),'$H')"; done
CLAIM="UPDATE orders SET status='PROVISIONING', lock_token=gen_random_uuid(), lease_until=now()+interval '30 seconds', attempts=attempts+1
 WHERE id = (SELECT id FROM orders WHERE status='PENDING' OR (status='PROVISIONING' AND lease_until < now())
             ORDER BY created_at, id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id"
# each worker holds its transaction open 1s so the other must skip
for w in A B C; do ( $D -At -c "BEGIN" -c "$CLAIM" -c "SELECT pg_sleep(1)" -c "COMMIT" > /tmp/claim_$w.txt ) & done; wait
U=$(cat /tmp/claim_*.txt | grep -E '^[0-9a-f-]{36}$' | sort | uniq | wc -l); T=$(cat /tmp/claim_*.txt | grep -cE '^[0-9a-f-]{36}$')
[ "$U" = "$T" ] && [ "$T" = "3" ] && { echo "  PASS  3 workers claimed 3 different orders"; pass=$((pass+1)); } || { echo "  FAIL  claims overlap: $T claims, $U unique"; fail=$((fail+1)); }

echo "== fencing token"
CO=$(head -1 /tmp/claim_A.txt | grep -E '^[0-9a-f-]{36}$')
OLD=$($D -At -c "SELECT lock_token FROM orders WHERE id='$CO'")
$D -c "UPDATE orders SET lease_until=now()-interval '1 second' WHERE id='$CO'"   # lease expires
NEW=$($D -At -c "$CLAIM")                                                          # worker B re-claims
ROWS=$($D -At -c "WITH u AS (UPDATE orders SET status='ACTIVE', lock_token=NULL, lease_until=NULL WHERE id='$CO' AND lock_token='$OLD' RETURNING 1) SELECT count(*) FROM u")
[ "$NEW" = "$CO" ] && [ "$ROWS" = "0" ] && { echo "  PASS  expired lease re-claimed; old worker's write matched 0 rows"; pass=$((pass+1)); } || { echo "  FAIL  fencing ($NEW vs $CO, rows=$ROWS)"; fail=$((fail+1)); }
expect_ok   "PROVISIONING -> FAILED with error"   "UPDATE orders SET status='FAILED', lock_token=NULL, lease_until=NULL, last_error='provider timeout' WHERE id='$CO'"
expect_fail "FAILED -> ACTIVE rejected"           "UPDATE orders SET status='ACTIVE', last_error=NULL WHERE id='$CO'"
RETRY="WITH u AS (UPDATE orders SET status='PENDING', attempts=0, last_error=NULL WHERE id='$CO' AND status='FAILED' RETURNING 1) SELECT count(*) FROM u"
A1=$($D -At -c "$RETRY"); A2=$($D -At -c "$RETRY")
[ "$A1" = "1" ] && [ "$A2" = "0" ] && { echo "  PASS  two admins retry: first wins, second gets 0 rows (409)"; pass=$((pass+1)); } || { echo "  FAIL  retry race $A1 $A2"; fail=$((fail+1)); }

echo "== audit log"
expect_ok   "worker event with actor_ref"          "INSERT INTO order_events(order_id,from_status,to_status,actor_type,actor_ref) VALUES ('$O','PENDING','PROVISIONING','WORKER','worker-1')"
expect_ok   "creation event (from null)"           "INSERT INTO order_events(order_id,from_status,to_status,actor_type,actor_id) VALUES ('$O',NULL,'PENDING','CUSTOMER','$C')"
expect_fail "worker event without worker id"       "INSERT INTO order_events(order_id,from_status,to_status,actor_type) VALUES ('$O','PENDING','PROVISIONING','WORKER')"
expect_fail "admin event without user id"          "INSERT INTO order_events(order_id,from_status,to_status,actor_type) VALUES ('$O','FAILED','PENDING','ADMIN')"
expect_fail "no-op event (A -> A) rejected"        "INSERT INTO order_events(order_id,from_status,to_status,actor_type,actor_id) VALUES ('$O','PENDING','PENDING','ADMIN','$C')"
expect_fail "UPDATE on audit log rejected"         "UPDATE order_events SET reason='edited'"
expect_fail "DELETE on audit log rejected"         "DELETE FROM order_events"
expect_fail "TRUNCATE on audit log rejected"       "TRUNCATE order_events"
expect_fail "deleting an order with history rejected" "DELETE FROM orders WHERE id='$O'"

echo "== updated_at trigger"
B=$($D -At -c "SELECT updated_at FROM orders WHERE id='$CO'"); sleep 0.05
$D -c "UPDATE orders SET attempts=attempts WHERE id='$CO'"; A=$($D -At -c "SELECT updated_at FROM orders WHERE id='$CO'")
[ "$A" != "$B" ] && { echo "  PASS  raw SQL update bumps updated_at"; pass=$((pass+1)); } || { echo "  FAIL  updated_at"; fail=$((fail+1)); }


echo "== loopholes found in break-testing (all must be rejected)"
O2=$($D -At -c "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','loop.com','google',2,gen_random_uuid(),'$H') RETURNING id")
$D -c "INSERT INTO mailboxes(order_id,position,address) VALUES ('$O2',1,'mbx1-l@loop.com'),('$O2',2,'mbx2-l@loop.com')"
expect_fail "3rd mailbox on an order of 2"            "INSERT INTO mailboxes(order_id,position,address) VALUES ('$O2',3,'mbx3-l@loop.com')"
expect_fail "mailbox on another domain"               "INSERT INTO mailboxes(order_id,position,address) VALUES ('$O2',2,'mbx2-l@evil.com')"
expect_fail "order owned by an ADMIN user"            "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('00000000-0000-0000-0000-00000000000a','a.com','google',1,gen_random_uuid(),'$H')"
expect_fail "order inserted already ACTIVE"           "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash,status) VALUES ('$C','b.com','google',1,gen_random_uuid(),'$H','ACTIVE')"
expect_fail "mailbox ACTIVE while order PENDING"      "UPDATE mailboxes SET status='ACTIVE' WHERE order_id='$O2' AND position=1"
expect_fail "illegal audit event ACTIVE -> PENDING"   "INSERT INTO order_events(order_id,from_status,to_status,actor_type,actor_id) VALUES ('$O2','ACTIVE','PENDING','ADMIN','00000000-0000-0000-0000-00000000000a')"
expect_fail "customer logged as admin retry"          "INSERT INTO order_events(order_id,from_status,to_status,actor_type,actor_id) VALUES ('$O2','FAILED','PENDING','ADMIN','$C')"
expect_fail "other customer logged as creator"        "INSERT INTO order_events(order_id,from_status,to_status,actor_type,actor_id) VALUES ('$O2',NULL,'PENDING','CUSTOMER','00000000-0000-0000-0000-00000000000d')"
expect_fail "lease 100 years ahead (stuck order)"     "UPDATE orders SET status='PROVISIONING', lock_token=gen_random_uuid(), lease_until=now()+interval '100 years' WHERE id='$O2'"
expect_fail "changing mailbox address later"          "UPDATE mailboxes SET address='hijack@loop.com' WHERE order_id='$O2' AND position=1"

echo "== full happy path + retry path (all must succeed in this order)"
T="WHERE id='$O2'"
expect_ok   "claim: PENDING -> PROVISIONING"          "UPDATE orders SET status='PROVISIONING', lock_token=gen_random_uuid(), lease_until=now()+interval '30 seconds', attempts=attempts+1 $T"
expect_ok   "mailbox 1 -> ACTIVE"                     "UPDATE mailboxes SET status='ACTIVE' WHERE order_id='$O2' AND position=1"
expect_ok   "mailbox 2 -> FAILED with error"          "UPDATE mailboxes SET status='FAILED', error='provider 503' WHERE order_id='$O2' AND position=2"
expect_fail "order ACTIVE while one mailbox FAILED"   "UPDATE orders SET status='ACTIVE', lock_token=NULL, lease_until=NULL $T"
expect_fail "order FAILED without a reason"           "UPDATE orders SET status='FAILED', lock_token=NULL, lease_until=NULL $T"
expect_ok   "order -> FAILED with reason"             "UPDATE orders SET status='FAILED', lock_token=NULL, lease_until=NULL, last_error='1 of 2 mailboxes failed' $T"
expect_fail "ACTIVE mailbox reset by retry"           "UPDATE mailboxes SET status='PENDING' WHERE order_id='$O2' AND position=1"
expect_ok   "admin retry: order FAILED -> PENDING"    "UPDATE orders SET status='PENDING', attempts=0, last_error=NULL $T AND status='FAILED'"
expect_ok   "retry: FAILED mailbox -> PENDING"        "UPDATE mailboxes SET status='PENDING', error=NULL WHERE order_id='$O2' AND status='FAILED'"
expect_ok   "re-claim"                                "UPDATE orders SET status='PROVISIONING', lock_token=gen_random_uuid(), lease_until=now()+interval '30 seconds', attempts=attempts+1 $T"
expect_ok   "mailbox 2 -> ACTIVE"                     "UPDATE mailboxes SET status='ACTIVE' WHERE order_id='$O2' AND position=2"
expect_ok   "order -> ACTIVE (all mailboxes ACTIVE)"  "UPDATE orders SET status='ACTIVE', lock_token=NULL, lease_until=NULL $T"
expect_fail "ACTIVE is final"                         "UPDATE orders SET status='PENDING' $T"

echo "== Supabase Data API roles (anon / authenticated)"
for r in anon authenticated; do
  expect_fail "$r cannot read users"   "SET ROLE $r; SELECT * FROM users"
  expect_fail "$r cannot read orders"  "SET ROLE $r; SELECT * FROM orders"
  expect_fail "$r cannot read _prisma_migrations (created later)" "SET ROLE $r; SELECT * FROM _prisma_migrations"
  expect_fail "$r cannot call guard function" "SET ROLE $r; SELECT public.set_updated_at()"
  expect_fail "$r cannot insert order" "SET ROLE $r; INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash) VALUES ('$C','a.com','google',1,gen_random_uuid(),'$H')"
done
RLS=$($D -At -c "SELECT count(*) FROM pg_class WHERE relname IN ('users','orders','mailboxes','order_events') AND relrowsecurity")
[ "$RLS" = "4" ] && { echo "  PASS  RLS enabled on all 4 app tables"; pass=$((pass+1)); } || { echo "  FAIL  RLS on $RLS tables"; fail=$((fail+1)); }

echo "== query plans use the indexes"
$D -c "INSERT INTO orders(user_id,domain,provider,mailbox_count,idempotency_key,request_hash,created_at)
       SELECT '$C','d'||g||'.com',(ARRAY['google','microsoft'])[1+g%2]::\"Provider\",1,gen_random_uuid(),'$H',now()-g*interval '1 minute' FROM generate_series(1,20000) g" -c "INSERT INTO mailboxes(order_id,position,address) SELECT id,1,'mbx1-'||left(id::text,8)||'@'||domain FROM orders WHERE status='PENDING' AND domain LIKE 'd%'" \
   -c "INSERT INTO order_events(order_id,to_status,actor_type,actor_id) SELECT id,'PENDING','CUSTOMER',user_id FROM orders WHERE domain LIKE 'd%'" -c "ANALYZE"
plan() { $D -At -c "EXPLAIN $2" | tr '\n' ' ' | grep -q "Index" && { echo "  PASS  $1"; pass=$((pass+1)); } || { echo "  FAIL  $1"; $D -c "EXPLAIN $2"; fail=$((fail+1)); }; }
plan "customer list uses index"  "SELECT * FROM orders WHERE user_id='$C' ORDER BY created_at DESC, id DESC LIMIT 20"
plan "admin status filter"       "SELECT * FROM orders WHERE status='FAILED' ORDER BY created_at DESC, id DESC LIMIT 20"
plan "admin provider filter"     "SELECT * FROM orders WHERE provider='microsoft' ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 40"
plan "admin no filter"           "SELECT * FROM orders ORDER BY created_at DESC, id DESC LIMIT 20"
plan "audit log of one order"    "SELECT * FROM order_events WHERE order_id='$O' ORDER BY id"
plan "mailboxes of one order"    "SELECT * FROM mailboxes WHERE order_id='$O' ORDER BY position"

echo; echo "RESULT: $pass passed, $fail failed"
