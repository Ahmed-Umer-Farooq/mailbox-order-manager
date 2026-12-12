// tests/integration/createOrder.test.ts — idempotent order creation against the real test
// database (docs/CODE_RULES.md §13). No mocks. The database keeps old rows (order_events cannot
// be deleted), so every test creates its own customer and idempotency key.
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import type { SessionUser } from "@/lib/session";
import { createOrder } from "@/services/order.service";
import type { CreateOrderInput } from "@/validation/order.schemas";

// The test's own client: it creates customers and reads back what was stored.
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: getEnv().DATABASE_URL }) });

const body: CreateOrderInput = { domain: "acme.com", provider: "google", mailboxCount: 3 };

afterAll(async () => {
  await db.$disconnect();
});

async function newCustomer(): Promise<SessionUser> {
  return db.user.create({
    data: {
      email: `it-${randomUUID()}@example.com`,
      // The database only accepts bcrypt hashes. Nobody logs in as these users.
      passwordHash: await bcrypt.hash(randomUUID(), 4),
      role: "CUSTOMER",
    },
    select: { id: true, role: true },
  });
}

/** Everything stored for one customer. */
async function storedOrders(userId: string) {
  return db.order.findMany({
    where: { userId },
    select: {
      id: true,
      domain: true,
      provider: true,
      mailboxCount: true,
      status: true,
      mailboxes: {
        orderBy: { position: "asc" },
        select: { position: true, address: true, status: true },
      },
      events: {
        select: { fromStatus: true, toStatus: true, actorType: true, actorId: true },
      },
    },
  });
}

describe("createOrder", () => {
  it("creates one order with N pending mailboxes and one creation event", async () => {
    const actor = await newCustomer();

    const { order, created } = await createOrder({ actor, idempotencyKey: randomUUID(), body });

    expect(created).toBe(true);
    const prefix = order.id.slice(0, 8);
    expect(await storedOrders(actor.id)).toEqual([
      {
        id: order.id,
        ...body,
        status: "PENDING",
        mailboxes: [1, 2, 3].map((position) => ({
          position,
          address: `mbx${position}-${prefix}@acme.com`,
          status: "PENDING",
        })),
        events: [
          { fromStatus: null, toStatus: "PENDING", actorType: "CUSTOMER", actorId: actor.id },
        ],
      },
    ]);
  });

  it("returns the same order for the same key and body, without writing again", async () => {
    const actor = await newCustomer();
    const idempotencyKey = randomUUID();

    const first = await createOrder({ actor, idempotencyKey, body });
    const replay = await createOrder({ actor, idempotencyKey, body });

    expect(replay.created).toBe(false);
    expect(replay.order).toEqual(first.order);
    const orders = await storedOrders(actor.id);
    expect(orders).toHaveLength(1);
    expect(orders[0]?.mailboxes).toHaveLength(body.mailboxCount);
    expect(orders[0]?.events).toHaveLength(1);
  });

  it("rejects the same key with a different body as 409 IDEMPOTENCY_KEY_REUSED", async () => {
    const actor = await newCustomer();
    const idempotencyKey = randomUUID();
    const first = await createOrder({ actor, idempotencyKey, body });

    const reuse = createOrder({ actor, idempotencyKey, body: { ...body, mailboxCount: 4 } });

    await expect(reuse).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED", status: 409 });
    const orders = await storedOrders(actor.id);
    expect(orders.map((order) => order.id)).toEqual([first.order.id]);
    expect(orders[0]?.mailboxes).toHaveLength(body.mailboxCount);
    expect(orders[0]?.events).toHaveLength(1);
  });

  it("creates exactly one order for 10 parallel requests with one key", async () => {
    const actor = await newCustomer();
    const idempotencyKey = randomUUID();

    const results = await Promise.all(
      Array.from({ length: 10 }, () => createOrder({ actor, idempotencyKey, body })),
    );

    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.order.id)).size).toBe(1);
    const orders = await storedOrders(actor.id);
    expect(orders).toHaveLength(1);
    expect(orders[0]?.mailboxes).toHaveLength(body.mailboxCount);
    expect(orders[0]?.events).toHaveLength(1);
  });
});
