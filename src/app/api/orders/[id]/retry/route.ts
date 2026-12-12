// src/app/api/orders/[id]/retry/route.ts — admin retry of a failed order.
import { handle } from "@/lib/http";
import { requireRole } from "@/lib/session";
import { retryOrder } from "@/services/order.service";
import { orderIdParams } from "@/validation/order.schemas";

export const POST = handle(async (req, ctx) => {
  const actor = await requireRole(req, "ADMIN"); // before any lookup
  const { id } = orderIdParams.parse(await ctx.params);
  const order = await retryOrder({ actor, orderId: id });
  return { status: 200, body: order };
});
