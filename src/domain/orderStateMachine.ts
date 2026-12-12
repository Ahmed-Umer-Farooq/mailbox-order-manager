// src/domain/orderStateMachine.ts — the only place that says which order status moves are allowed
// (docs/CODE_RULES.md §4). Pure: no I/O.
import { AppError } from "@/domain/errors";
import type { OrderStatus } from "@/generated/prisma/enums";

export const ORDER_TRANSITIONS = {
  PENDING: ["PROVISIONING"],
  PROVISIONING: ["ACTIVE", "FAILED"],
  ACTIVE: [],
  FAILED: ["PENDING"],
} as const satisfies Record<OrderStatus, readonly OrderStatus[]>;

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  const allowed: readonly OrderStatus[] = ORDER_TRANSITIONS[from];
  return allowed.includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (canTransition(from, to)) return;

  // Only an admin retry moves an order to PENDING, so that message names the action.
  const current = from.toLowerCase();
  const message =
    to === "PENDING"
      ? `This order is already ${current}, so it can't be retried.`
      : `This order is ${current}, so it can't move to ${to.toLowerCase()}.`;
  throw new AppError("INVALID_TRANSITION", message, { from, to });
}
