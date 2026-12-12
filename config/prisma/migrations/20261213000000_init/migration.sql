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
