-- Run in Supabase SQL Editor (or psql) after the schema is applied.
-- Expected: 4 rows, each: rls_on = true, anon_can_read = false, logged_in_can_read = false
select c.relname as table_name,
       c.relrowsecurity as rls_on,
       has_table_privilege('anon', c.oid, 'select')          as anon_can_read,
       has_table_privilege('authenticated', c.oid, 'select') as logged_in_can_read
from pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('users','orders','mailboxes','order_events')
order by 1;

-- Expected: triggers = 6, checks = 13
select
  (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where c.relnamespace = 'public'::regnamespace and not t.tgisinternal) as triggers,
  (select count(*) from pg_constraint
     where connamespace = 'public'::regnamespace and contype = 'c')       as checks;
