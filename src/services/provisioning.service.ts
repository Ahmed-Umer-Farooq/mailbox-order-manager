// src/services/provisioning.service.ts — what the worker does with one order
// (docs/CODE_RULES.md §6).
import "server-only";
import { assertTransition } from "@/domain/orderStateMachine";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getProvider } from "@/providers";
import {
  claimNextOrder,
  countMailboxes,
  finishOrder,
  listPendingMailboxes,
  saveMailboxResult,
  type ClaimedOrder,
} from "@/repositories/order.repository";

export type ProcessResult = "idle" | "processed" | "lease-lost" | "stopped";

type Outcome = { status: "ACTIVE" } | { status: "FAILED"; lastError: string };

function reportLostLease(orderId: string, workerId: string): "lease-lost" {
  logger.warn("lease lost, order left to its new owner", { orderId, workerId });
  return "lease-lost";
}

async function finish(
  order: ClaimedOrder,
  workerId: string,
  outcome: Outcome,
): Promise<"processed" | "lease-lost"> {
  assertTransition("PROVISIONING", outcome.status);
  const finished = await finishOrder({
    orderId: order.id,
    lockToken: order.lockToken,
    workerId,
    outcome,
  });
  if (!finished) return reportLostLease(order.id, workerId);

  logger.info("order finished", { orderId: order.id, workerId, status: outcome.status });
  return "processed";
}

/** Claims the oldest waiting order, if any, and provisions its PENDING mailboxes. */
export async function processNextOrder({
  workerId,
  shouldStop,
}: {
  workerId: string;
  shouldStop?: () => boolean;
}): Promise<ProcessResult> {
  const { WORKER_LEASE_SECONDS: leaseSeconds, WORKER_MAX_ATTEMPTS: maxAttempts } = getEnv();

  const order = await claimNextOrder({ leaseSeconds, workerId });
  if (!order) return "idle";
  logger.info("order claimed", { orderId: order.id, workerId, attempts: order.attempts });

  if (order.attempts > maxAttempts) {
    // Every earlier claim ended without a result.
    const lastError = `worker lease lost ${order.attempts - 1} times`;
    return finish(order, workerId, { status: "FAILED", lastError });
  }

  const provider = getProvider(order.provider);
  for (const mailbox of await listPendingMailboxes(order.id)) {
    // The order keeps its lease; another worker re-claims it when the lease expires.
    if (shouldStop?.()) return "stopped";

    const result = await provider.createMailbox({
      mailboxId: mailbox.id,
      address: mailbox.address,
    });
    const saved = await saveMailboxResult({
      orderId: order.id,
      mailboxId: mailbox.id,
      lockToken: order.lockToken,
      leaseSeconds,
      result,
    });
    if (!saved) return reportLostLease(order.id, workerId);
  }

  const { total, active, failed } = await countMailboxes(order.id);
  return finish(
    order,
    workerId,
    active === total
      ? { status: "ACTIVE" }
      : { status: "FAILED", lastError: `${failed} of ${total} mailboxes failed` },
  );
}
