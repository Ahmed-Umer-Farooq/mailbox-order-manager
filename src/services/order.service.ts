// src/services/order.service.ts — create, list, read and retry orders: business rules,
// permissions and the DTOs that leave the server (docs/API_ENDPOINTS.md §3–§5).
import "server-only";
import { createHash } from "node:crypto";
import { AppError } from "@/domain/errors";
import { assertTransition } from "@/domain/orderStateMachine";
import type {
  MailboxDto,
  OrderDetailDto,
  OrderEventDto,
  OrderPageDto,
  OrderSummaryDto,
} from "@/domain/types";
import type { Role } from "@/generated/prisma/enums";
import type { SessionUser } from "@/lib/session";
import {
  createOrderIdempotent,
  findOrderDetail,
  listOrders as findOrderPage,
  retryFailedOrder,
  type MailboxRecord,
  type OrderDetailRecord,
  type OrderEventRecord,
  type OrderSummaryRecord,
} from "@/repositories/order.repository";
import type { CreateOrderInput, ListOrdersQuery } from "@/validation/order.schemas";

const PAGE_SIZE = 20;

/** The only place that computes request_hash. The key order is part of the value. */
function computeRequestHash({ domain, provider, mailboxCount }: CreateOrderInput): string {
  return createHash("sha256")
    .update(JSON.stringify({ domain, provider, mailboxCount }))
    .digest("hex");
}

function assertRole(actor: SessionUser, role: Role): void {
  if (actor.role !== role) throw new AppError("FORBIDDEN", "You don't have access to this.");
}

/** Customers only ever query their own orders; admins query all of them. */
function ownerFilter(actor: SessionUser): string | undefined {
  return actor.role === "ADMIN" ? undefined : actor.id;
}

function toSummaryDto(order: OrderSummaryRecord, viewer: SessionUser): OrderSummaryDto {
  return {
    id: order.id,
    domain: order.domain,
    provider: order.provider,
    mailboxCount: order.mailboxCount,
    activeMailboxCount: order.activeMailboxCount,
    status: order.status,
    attempts: order.attempts,
    lastError: order.lastError,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    ...(viewer.role === "ADMIN" ? { customerEmail: order.customerEmail } : {}),
  };
}

function toMailboxDto(mailbox: MailboxRecord): MailboxDto {
  return {
    id: mailbox.id,
    position: mailbox.position,
    address: mailbox.address,
    status: mailbox.status,
    error: mailbox.error,
    createdAt: mailbox.createdAt.toISOString(),
    updatedAt: mailbox.updatedAt.toISOString(),
  };
}

function toEventDto(event: OrderEventRecord, viewer: SessionUser): OrderEventDto {
  // A worker id contains the server's host name, so only admins see it.
  const workerRef = viewer.role === "ADMIN" ? event.actorRef : "";
  const actor = event.actorType === "WORKER" ? workerRef : event.actorEmail;
  return {
    id: event.id.toString(),
    fromStatus: event.fromStatus,
    toStatus: event.toStatus,
    actorType: event.actorType,
    // The database requires the matching actor column, so the fallback is for the type only.
    actor: actor ?? "unknown",
    reason: event.reason,
    createdAt: event.createdAt.toISOString(),
  };
}

function toDetailDto(order: OrderDetailRecord, viewer: SessionUser): OrderDetailDto {
  return {
    ...toSummaryDto(order, viewer),
    mailboxes: order.mailboxes.map(toMailboxDto),
    events: order.events.map((event) => toEventDto(event, viewer)),
  };
}

/** NOT_FOUND both for a missing order and for one that belongs to someone else. */
async function loadOrder(actor: SessionUser, orderId: string): Promise<OrderDetailRecord> {
  const order = await findOrderDetail({ orderId, userId: ownerFilter(actor) });
  if (!order) throw new AppError("NOT_FOUND", "Order not found.");
  return order;
}

export async function createOrder({
  actor,
  idempotencyKey,
  body,
}: {
  actor: SessionUser;
  idempotencyKey: string;
  body: CreateOrderInput;
}): Promise<{ order: OrderDetailDto; created: boolean }> {
  assertRole(actor, "CUSTOMER");
  const requestHash = computeRequestHash(body);

  const result = await createOrderIdempotent({
    userId: actor.id,
    idempotencyKey,
    requestHash,
    domain: body.domain,
    provider: body.provider,
    mailboxCount: body.mailboxCount,
    buildAddress: (orderId, position) => `mbx${position}-${orderId.slice(0, 8)}@${body.domain}`,
  });
  if (result.kind === "existing" && result.requestHash !== requestHash) {
    throw new AppError(
      "IDEMPOTENCY_KEY_REUSED",
      "This Idempotency-Key was already used for a different order.",
    );
  }

  const order = await loadOrder(actor, result.orderId);
  return { order: toDetailDto(order, actor), created: result.kind === "created" };
}

export async function listOrders({
  actor,
  query,
}: {
  actor: SessionUser;
  query: ListOrdersQuery;
}): Promise<OrderPageDto> {
  const { rows, total } = await findOrderPage({
    userId: ownerFilter(actor),
    status: query.status,
    provider: query.provider,
    page: query.page,
    pageSize: PAGE_SIZE,
  });
  return {
    items: rows.map((row) => toSummaryDto(row, actor)),
    page: query.page,
    pageSize: PAGE_SIZE,
    total,
  };
}

export async function getOrder({
  actor,
  orderId,
}: {
  actor: SessionUser;
  orderId: string;
}): Promise<OrderDetailDto> {
  return toDetailDto(await loadOrder(actor, orderId), actor);
}

export async function retryOrder({
  actor,
  orderId,
}: {
  actor: SessionUser;
  orderId: string;
}): Promise<OrderDetailDto> {
  assertRole(actor, "ADMIN");
  const order = await loadOrder(actor, orderId);
  assertTransition(order.status, "PENDING");

  const retried = await retryFailedOrder({ orderId, adminId: actor.id });
  if (!retried) {
    throw new AppError("CONFLICT", "The order was already retried. Reload and check its status.");
  }
  return getOrder({ actor, orderId });
}
