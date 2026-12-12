import { describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import { ORDER_TRANSITIONS, assertTransition, canTransition } from "@/domain/orderStateMachine";
import { OrderStatus } from "@/generated/prisma/enums";

// Every (from, to) pair is written out, so the expectation does not depend on the code under test.
const pairs: ReadonlyArray<readonly [from: OrderStatus, to: OrderStatus, allowed: boolean]> = [
  ["PENDING", "PENDING", false],
  ["PENDING", "PROVISIONING", true],
  ["PENDING", "ACTIVE", false],
  ["PENDING", "FAILED", false],
  ["PROVISIONING", "PENDING", false],
  ["PROVISIONING", "PROVISIONING", false],
  ["PROVISIONING", "ACTIVE", true],
  ["PROVISIONING", "FAILED", true],
  ["ACTIVE", "PENDING", false],
  ["ACTIVE", "PROVISIONING", false],
  ["ACTIVE", "ACTIVE", false],
  ["ACTIVE", "FAILED", false],
  ["FAILED", "PENDING", true],
  ["FAILED", "PROVISIONING", false],
  ["FAILED", "ACTIVE", false],
  ["FAILED", "FAILED", false],
];

const allowedPairs = pairs.filter(([, , allowed]) => allowed);
const rejectedPairs = pairs.filter(([, , allowed]) => !allowed);

function captureError(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("order state machine", () => {
  it("covers all 16 pairs: 4 allowed, 12 rejected", () => {
    const statuses = Object.values(OrderStatus);
    const expected = statuses.flatMap((from) => statuses.map((to) => `${from}>${to}`));

    expect(pairs.map(([from, to]) => `${from}>${to}`).sort()).toEqual(expected.sort());
    expect(allowedPairs).toHaveLength(4);
    expect(rejectedPairs).toHaveLength(12);
    expect(Object.values(ORDER_TRANSITIONS).flat()).toHaveLength(4);
  });

  it.each(pairs)("canTransition(%s, %s) is %s", (from, to, allowed) => {
    expect(canTransition(from, to)).toBe(allowed);
  });

  it.each(allowedPairs)("assertTransition(%s, %s) does not throw", (from, to) => {
    expect(() => assertTransition(from, to)).not.toThrow();
  });

  it.each(rejectedPairs)("assertTransition(%s, %s) throws INVALID_TRANSITION 409", (from, to) => {
    const error = captureError(() => assertTransition(from, to));

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: "INVALID_TRANSITION", status: 409 });
  });
});
