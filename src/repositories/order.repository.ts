// src/repositories/order.repository.ts — orders, mailboxes and audit events
// (docs/CODE_RULES.md §4, §5, §6, §8). Every multi-step write is one transaction.
import "server-only";
import { z } from "zod";
import { AppError } from "@/domain/errors";
import { Prisma } from "@/generated/prisma/client";
import type { ActorType, MailboxStatus, OrderStatus, Provider } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";

export interface OrderSummaryRecord {
  id: string;
  domain: string;
  provider: Provider;
  mailboxCount: number;
  activeMailboxCount: number;
  status: OrderStatus;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
  customerEmail: string;
}

export interface MailboxRecord {
  id: string;
  position: number;
  address: string;
  status: MailboxStatus;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderEventRecord {
  id: bigint;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: ActorType;
  actorEmail: string | null;
  actorRef: string | null;
  reason: string | null;
  createdAt: Date;
}

export type OrderDetailRecord = OrderSummaryRecord & {
  mailboxes: MailboxRecord[];
  events: OrderEventRecord[];
};

export interface ClaimedOrder {
  id: string;
  previousStatus: OrderStatus;
  provider: Provider;
  domain: string;
  lockToken: string;
  attempts: number;
}

export type CreateOrderResult =
  | { kind: "created"; orderId: string }
  | { kind: "existing"; orderId: string; requestHash: string };

const MAILBOX_ERROR_LENGTH = 1000;
const ORDER_ERROR_LENGTH = 1000;
const EVENT_REASON_LENGTH = 500;

// SQLSTATEs raised by our constraints and guard triggers.
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";

const driverErrorMeta = z.object({
  driverAdapterError: z.object({
    cause: z.object({ originalCode: z.string(), originalMessage: z.string() }),
  }),
});

/** A rule the database enforces becomes CONFLICT; its message is logged, never returned. */
function mapDatabaseError(error: unknown): unknown {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return error;
  const meta = driverErrorMeta.safeParse(error.meta);
  const cause = meta.success ? meta.data.driverAdapterError.cause : undefined;
  const rejected =
    error.code === "P2002" ||
    cause?.originalCode === CHECK_VIOLATION ||
    cause?.originalCode === UNIQUE_VIOLATION;
  if (!rejected) return error;
  logger.error("database rejected a write", {
    code: cause?.originalCode ?? error.code,
    detail: cause?.originalMessage ?? error.message,
  });
  return new AppError("CONFLICT", "The order changed while saving. Reload and try again.");
}

async function writeTransaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  try {
    return await prisma.$transaction(work);
  } catch (error) {
    throw mapDatabaseError(error);
  }
}

const summarySelect = {
  id: true,
  domain: true,
  provider: true,
  mailboxCount: true,
  status: true,
  attempts: true,
  lastError: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { email: true } },
} satisfies Prisma.OrderSelect;

export async function createOrderIdempotent(input: {
  userId: string;
  idempotencyKey: string;
  requestHash: string;
  domain: string;
  provider: Provider;
  mailboxCount: number;
  buildAddress: (orderId: string, position: number) => string;
}): Promise<CreateOrderResult> {
  const { userId, idempotencyKey, requestHash, domain, provider, mailboxCount } = input;

  return writeTransaction(async (tx): Promise<CreateOrderResult> => {
    const inserted = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO orders (user_id, idempotency_key, request_hash, domain, provider, mailbox_count)
      VALUES (${userId}::uuid, ${idempotencyKey}::uuid, ${requestHash}, ${domain},
              ${provider}::"Provider", ${mailboxCount})
      ON CONFLICT (user_id, idempotency_key) DO NOTHING
      RETURNING id`;
    const orderId = inserted[0]?.id;

    if (orderId === undefined) {
      const existing = await tx.order.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select: { id: true, requestHash: true },
      });
      if (!existing) {
        logger.error("idempotency conflict without a stored order", { userId, idempotencyKey });
        throw new AppError("INTERNAL", "Something went wrong. Try again.");
      }
      return { kind: "existing", orderId: existing.id, requestHash: existing.requestHash };
    }

    await tx.mailbox.createMany({
      data: Array.from({ length: mailboxCount }, (_, index) => ({
        orderId,
        position: index + 1,
        address: input.buildAddress(orderId, index + 1),
      })),
    });
    await tx.orderEvent.create({
      data: { orderId, toStatus: "PENDING", actorType: "CUSTOMER", actorId: userId },
      select: { id: true },
    });
    return { kind: "created", orderId };
  });
}

export async function findOrderDetail(input: {
  orderId: string;
  userId?: string;
}): Promise<OrderDetailRecord | null> {
  const order = await prisma.order.findFirst({
    where: { id: input.orderId, userId: input.userId },
    select: {
      ...summarySelect,
      mailboxes: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          position: true,
          address: true,
          status: true,
          error: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      events: {
        orderBy: { id: "asc" },
        select: {
          id: true,
          fromStatus: true,
          toStatus: true,
          actorType: true,
          actorRef: true,
          reason: true,
          createdAt: true,
          actor: { select: { email: true } },
        },
      },
    },
  });
  if (!order) return null;

  const { user, events, ...rest } = order;
  return {
    ...rest,
    customerEmail: user.email,
    activeMailboxCount: rest.mailboxes.filter((mailbox) => mailbox.status === "ACTIVE").length,
    events: events.map(({ actor, ...event }) => ({ ...event, actorEmail: actor?.email ?? null })),
  };
}

export async function listOrders(input: {
  userId?: string;
  status?: OrderStatus;
  provider?: Provider;
  page: number;
  pageSize: number;
}): Promise<{ rows: OrderSummaryRecord[]; total: number }> {
  const where = { userId: input.userId, status: input.status, provider: input.provider };
  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      select: {
        ...summarySelect,
        _count: { select: { mailboxes: { where: { status: "ACTIVE" } } } },
      },
    }),
    prisma.order.count({ where }),
  ]);
  const rows = orders.map(({ user, _count, ...order }) => ({
    ...order,
    customerEmail: user.email,
    activeMailboxCount: _count.mailboxes,
  }));
  return { rows, total };
}

/** false when the order was not FAILED any more (conditional update matched 0 rows). */
export async function retryFailedOrder(input: {
  orderId: string;
  adminId: string;
}): Promise<boolean> {
  const { orderId, adminId } = input;

  return writeTransaction(async (tx) => {
    // The order moves first: the database only lets a mailbox back to PENDING under a PENDING order.
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: "FAILED" },
      data: { status: "PENDING", attempts: 0, lastError: null },
    });
    if (count === 0) return false;

    await tx.mailbox.updateMany({
      where: { orderId, status: "FAILED" },
      data: { status: "PENDING", error: null },
    });
    await tx.orderEvent.create({
      data: {
        orderId,
        fromStatus: "FAILED",
        toStatus: "PENDING",
        actorType: "ADMIN",
        actorId: adminId,
      },
      select: { id: true },
    });
    return true;
  });
}

/** Claims the oldest order that is PENDING or whose lease expired. null when there is none. */
export async function claimNextOrder(input: {
  leaseSeconds: number;
  workerId: string;
}): Promise<ClaimedOrder | null> {
  return writeTransaction(async (tx) => {
    // MATERIALIZED keeps the locking LIMIT 1 subquery from being re-run by the join.
    const claimed = await tx.$queryRaw<ClaimedOrder[]>`
      WITH candidate AS MATERIALIZED (
        SELECT id, status AS previous_status FROM orders
        WHERE status = 'PENDING' OR (status = 'PROVISIONING' AND lease_until < now())
        ORDER BY created_at, id
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      UPDATE orders o
      SET status = 'PROVISIONING', lock_token = gen_random_uuid(),
          lease_until = now() + make_interval(secs => ${input.leaseSeconds}::double precision),
          attempts = o.attempts + 1
      FROM candidate
      WHERE o.id = candidate.id
      RETURNING o.id, candidate.previous_status AS "previousStatus", o.provider, o.domain,
                o.lock_token AS "lockToken", o.attempts`;
    const order = claimed[0];
    if (!order) return null;

    if (order.previousStatus === "PENDING") {
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          fromStatus: "PENDING",
          toStatus: "PROVISIONING",
          actorType: "WORKER",
          actorRef: input.workerId,
        },
        select: { id: true },
      });
    }
    return order;
  });
}

export async function listPendingMailboxes(
  orderId: string,
): Promise<{ id: string; address: string }[]> {
  return prisma.mailbox.findMany({
    where: { orderId, status: "PENDING" },
    orderBy: { position: "asc" },
    select: { id: true, address: true },
  });
}

export async function countMailboxes(
  orderId: string,
): Promise<{ total: number; active: number; failed: number; pending: number }> {
  const groups = await prisma.mailbox.groupBy({
    by: ["status"],
    where: { orderId },
    _count: { _all: true },
  });
  const countOf = (status: MailboxStatus): number =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  const active = countOf("ACTIVE");
  const failed = countOf("FAILED");
  const pending = countOf("PENDING");
  return { total: active + failed + pending, active, failed, pending };
}

/** false when the lease was lost; nothing is written then. */
export async function saveMailboxResult(input: {
  orderId: string;
  mailboxId: string;
  lockToken: string;
  leaseSeconds: number;
  result: { ok: true } | { ok: false; error: string };
}): Promise<boolean> {
  const { orderId, mailboxId, lockToken, leaseSeconds, result } = input;

  return writeTransaction(async (tx) => {
    // Renewing first locks the order row, so no one can re-claim it before this commits.
    // Raw SQL because the lease must use the database clock.
    const renewed = await tx.$executeRaw`
      UPDATE orders
      SET lease_until = now() + make_interval(secs => ${leaseSeconds}::double precision)
      WHERE id = ${orderId}::uuid AND lock_token = ${lockToken}::uuid`;
    if (renewed === 0) return false;

    const { count } = await tx.mailbox.updateMany({
      where: { id: mailboxId, orderId, status: "PENDING", order: { lockToken } },
      data: result.ok
        ? { status: "ACTIVE", error: null }
        : { status: "FAILED", error: result.error.slice(0, MAILBOX_ERROR_LENGTH) },
    });
    if (count === 0) {
      // We still own the order, so this is not a lost lease: roll back and report it.
      throw new AppError("CONFLICT", "The mailbox is no longer pending.");
    }
    return true;
  });
}

/** false when the lease was lost; nothing is written then. */
export async function finishOrder(input: {
  orderId: string;
  lockToken: string;
  workerId: string;
  outcome: { status: "ACTIVE" } | { status: "FAILED"; lastError: string };
}): Promise<boolean> {
  const { orderId, lockToken, workerId, outcome } = input;
  const lastError =
    outcome.status === "FAILED" ? outcome.lastError.slice(0, ORDER_ERROR_LENGTH) : null;

  return writeTransaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, lockToken, status: "PROVISIONING" },
      data: { status: outcome.status, lastError, lockToken: null, leaseUntil: null },
    });
    if (count === 0) return false;

    await tx.orderEvent.create({
      data: {
        orderId,
        fromStatus: "PROVISIONING",
        toStatus: outcome.status,
        actorType: "WORKER",
        actorRef: workerId,
        reason: lastError?.slice(0, EVENT_REASON_LENGTH) ?? null,
      },
      select: { id: true },
    });
    return true;
  });
}
