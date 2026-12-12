-- =====================================================================
-- Mailbox Order Manager — complete database (schema + rules + RLS)
-- Paste once into Supabase > SQL Editor > Run. Runs as one transaction:
-- if any line fails, nothing is created.
-- Same content as prisma/migrations: *_init + *_db_hardening.
-- =====================================================================
BEGIN;

-- ============ PART 1: tables, enums, keys, indexes (Prisma init) ============
CREATE TYPE "Role" AS ENUM ('CUSTOMER', 'ADMIN');
CREATE TYPE "Provider" AS ENUM ('google', 'microsoft');
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'PROVISIONING', 'ACTIVE', 'FAILED');
CREATE TYPE "MailboxStatus" AS ENUM ('PENDING', 'ACTIVE', 'FAILED');
CREATE TYPE "ActorType" AS ENUM ('CUSTOMER', 'ADMIN', 'WORKER');

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "email" VARCHAR(254) NOT NULL,
  "password_hash" VARCHAR(100) NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'CUSTOMER',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "orders" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "domain" VARCHAR(253) NOT NULL,
  "provider" "Provider" NOT NULL,
  "mailbox_count" SMALLINT NOT NULL,
  "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
  "idempotency_key" UUID NOT NULL,
  "request_hash" CHAR(64) NOT NULL,
  "attempts" SMALLINT NOT NULL DEFAULT 0,
  "lock_token" UUID,
  "lease_until" TIMESTAMPTZ(3),
  "last_error" VARCHAR(1000),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "mailboxes" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "order_id" UUID NOT NULL,
  "position" SMALLINT NOT NULL,
  "address" VARCHAR(320) NOT NULL,
  "status" "MailboxStatus" NOT NULL DEFAULT 'PENDING',
  "error" VARCHAR(1000),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mailboxes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "order_events" (
  "id" BIGSERIAL NOT NULL,
  "order_id" UUID NOT NULL,
  "from_status" "OrderStatus",
  "to_status" "OrderStatus" NOT NULL,
  "actor_type" "ActorType" NOT NULL,
  "actor_id" UUID,
  "actor_ref" VARCHAR(64),
  "reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "orders_user_id_idempotency_key_key" ON "orders"("user_id", "idempotency_key");
CREATE INDEX "orders_user_created_idx" ON "orders"("user_id", "created_at" DESC, "id" DESC);
CREATE INDEX "orders_status_created_idx" ON "orders"("status", "created_at" DESC, "id" DESC);
CREATE INDEX "orders_provider_created_idx" ON "orders"("provider", "created_at" DESC, "id" DESC);
CREATE INDEX "orders_created_idx" ON "orders"("created_at" DESC, "id" DESC);
CREATE UNIQUE INDEX "mailboxes_address_key" ON "mailboxes"("address");
CREATE UNIQUE INDEX "mailboxes_order_id_position_key" ON "mailboxes"("order_id", "position");
CREATE INDEX "order_events_order_id_idx" ON "order_events"("order_id", "id");
CREATE INDEX "order_events_actor_id_idx" ON "order_events"("actor_id");
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mailboxes" ADD CONSTRAINT "mailboxes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============ PART 2: hardening (checks, guards, audit, RLS) ============
-- =====================================================================
-- Mailbox Order Manager — database hardening (runs after *_init)
-- Rules Prisma schema cannot express: CHECKs, cross-table guards,
-- append-only audit log, Supabase Data API lockdown.
-- All trigger functions use an empty search_path and schema-qualified
-- names, so they cannot be hijacked through search_path.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Row rules (CHECK)
-- ---------------------------------------------------------------------
ALTER TABLE public.users
  ADD CONSTRAINT users_email_chk         CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  ADD CONSTRAINT users_password_hash_chk CHECK (password_hash ~ '^\$2[aby]\$\d{2}\$.{53}$');   -- bcrypt only, never plain text

ALTER TABLE public.orders
  ADD CONSTRAINT orders_mailbox_count_chk CHECK (mailbox_count BETWEEN 1 AND 50),
  ADD CONSTRAINT orders_domain_chk CHECK (
        domain = lower(domain) AND char_length(domain) <= 253
        AND domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'),
  ADD CONSTRAINT orders_request_hash_chk CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT orders_attempts_chk     CHECK (attempts BETWEEN 0 AND 100),
  ADD CONSTRAINT orders_lease_chk CHECK (                       -- lease exists only while a worker owns the order
        (status =  'PROVISIONING' AND lock_token IS NOT NULL AND lease_until IS NOT NULL) OR
        (status <> 'PROVISIONING' AND lock_token IS NULL     AND lease_until IS NULL)),
  ADD CONSTRAINT orders_last_error_chk CHECK ((status = 'FAILED') = (last_error IS NOT NULL));  -- FAILED always says why

ALTER TABLE public.mailboxes
  ADD CONSTRAINT mailboxes_position_chk CHECK (position BETWEEN 1 AND 50),
  ADD CONSTRAINT mailboxes_address_chk  CHECK (address = lower(address) AND address ~ '^[^@\s]+@[^@\s]+$'),
  ADD CONSTRAINT mailboxes_error_chk    CHECK ((status = 'FAILED') = (error IS NOT NULL));

ALTER TABLE public.order_events
  ADD CONSTRAINT order_events_transition_chk CHECK (          -- only real, legal transitions, by the right actor
        (from_status IS NULL           AND to_status = 'PENDING'      AND actor_type = 'CUSTOMER') OR
        (from_status = 'PENDING'       AND to_status = 'PROVISIONING' AND actor_type = 'WORKER')   OR
        (from_status = 'PROVISIONING'  AND to_status IN ('ACTIVE','FAILED') AND actor_type = 'WORKER') OR
        (from_status = 'FAILED'        AND to_status = 'PENDING'      AND actor_type = 'ADMIN')),
  ADD CONSTRAINT order_events_actor_chk CHECK (
        (actor_type =  'WORKER' AND actor_ref IS NOT NULL AND actor_id IS NULL) OR
        (actor_type <> 'WORKER' AND actor_id  IS NOT NULL AND actor_ref IS NULL));

-- ---------------------------------------------------------------------
-- 2. updated_at kept by the database (also for raw SQL). orders.updated_at
--    changes on every heartbeat, so it can drive ETags later.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE TRIGGER orders_set_updated_at    BEFORE UPDATE ON public.orders    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER mailboxes_set_updated_at BEFORE UPDATE ON public.mailboxes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------
-- 3. orders guard: valid creation, state machine, immutability, lease limit,
--    and ACTIVE only when every mailbox is ACTIVE
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.orders_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'PENDING' OR NEW.attempts <> 0 THEN
      RAISE EXCEPTION 'new order must start as PENDING with 0 attempts' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.user_id AND u.role = 'CUSTOMER') THEN
      RAISE EXCEPTION 'only customers can own orders' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'PENDING'      AND NEW.status = 'PROVISIONING') OR
       (OLD.status = 'PROVISIONING' AND NEW.status IN ('ACTIVE','FAILED')) OR
       (OLD.status = 'FAILED'       AND NEW.status = 'PENDING')) THEN
    RAISE EXCEPTION 'invalid order transition % -> %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;

  IF (NEW.id, NEW.user_id, NEW.idempotency_key, NEW.request_hash, NEW.domain, NEW.provider, NEW.mailbox_count, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.user_id, OLD.idempotency_key, OLD.request_hash, OLD.domain, OLD.provider, OLD.mailbox_count, OLD.created_at) THEN
    RAISE EXCEPTION 'order % can only change status, lease and error fields', OLD.id USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.lease_until IS NOT NULL AND NEW.lease_until > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'lease too long (max 5 minutes)' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE' AND (
       (SELECT count(*) FROM public.mailboxes m WHERE m.order_id = NEW.id AND m.status = 'ACTIVE') <> NEW.mailbox_count) THEN
    RAISE EXCEPTION 'order % cannot be ACTIVE until all % mailboxes are ACTIVE', NEW.id, NEW.mailbox_count
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER orders_guard BEFORE INSERT OR UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_guard();

-- ---------------------------------------------------------------------
-- 4. mailboxes guard: belongs to its order, count limit, own domain,
--    legal status moves only while the order is in the matching state
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mailboxes_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE o record;
BEGIN
  SELECT status, mailbox_count, domain INTO o FROM public.orders WHERE id = NEW.order_id;

  IF TG_OP = 'INSERT' THEN
    IF o.status IS DISTINCT FROM 'PENDING' OR NEW.status <> 'PENDING' THEN
      RAISE EXCEPTION 'mailboxes are created PENDING, only with a PENDING order' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.position > o.mailbox_count THEN
      RAISE EXCEPTION 'order has only % mailboxes', o.mailbox_count USING ERRCODE = 'check_violation';
    END IF;
    IF split_part(NEW.address, '@', 2) <> o.domain THEN
      RAISE EXCEPTION 'mailbox must be on the order domain %', o.domain USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE
  IF (NEW.id, NEW.order_id, NEW.position, NEW.address, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.order_id, OLD.position, OLD.address, OLD.created_at) THEN
    RAISE EXCEPTION 'mailbox % can only change status and error', OLD.id USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'PENDING' AND NEW.status IN ('ACTIVE','FAILED') AND o.status = 'PROVISIONING') OR  -- worker result
       (OLD.status = 'FAILED'  AND NEW.status = 'PENDING'            AND o.status = 'PENDING')) THEN    -- admin retry
    RAISE EXCEPTION 'invalid mailbox transition % -> % (order is %)', OLD.status, NEW.status, o.status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER mailboxes_guard BEFORE INSERT OR UPDATE ON public.mailboxes
  FOR EACH ROW EXECUTE FUNCTION public.mailboxes_guard();

-- ---------------------------------------------------------------------
-- 5. audit log: append-only, and the named actor must really have that role
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.order_events_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'order_events is append-only' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.actor_type = 'ADMIN' AND NOT EXISTS (
       SELECT 1 FROM public.users u WHERE u.id = NEW.actor_id AND u.role = 'ADMIN') THEN
    RAISE EXCEPTION 'actor % is not an admin', NEW.actor_id USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.actor_type = 'CUSTOMER' AND NOT EXISTS (
       SELECT 1 FROM public.orders o WHERE o.id = NEW.order_id AND o.user_id = NEW.actor_id) THEN
    RAISE EXCEPTION 'actor % does not own order %', NEW.actor_id, NEW.order_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER order_events_guard BEFORE INSERT OR UPDATE OR DELETE ON public.order_events
  FOR EACH ROW EXECUTE FUNCTION public.order_events_guard();
CREATE TRIGGER order_events_no_truncate BEFORE TRUNCATE ON public.order_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.order_events_guard();

-- ---------------------------------------------------------------------
-- 6. Supabase Data API lockdown. Our server talks to Postgres directly
--    (Prisma, table owner). Browsers must never reach these tables
--    through the publishable/anon key: RLS on with NO policies, no grants.
-- ---------------------------------------------------------------------
ALTER TABLE public.users        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mailboxes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY';
  END IF;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN          -- these roles exist only on Supabase
      EXECUTE format('REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      -- tables created later (e.g. _prisma_migrations, future migrations) get no grants either
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.set_updated_at(), public.orders_guard(),
                           public.mailboxes_guard(), public.order_events_guard() FROM PUBLIC;

COMMIT;
