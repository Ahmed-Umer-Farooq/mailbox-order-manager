// src/app/api/orders/[id]/route.ts — one order: its owner or any admin.
import { handle } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { getOrder } from "@/services/order.service";
import { orderIdParams } from "@/validation/order.schemas";

export const GET = handle(async (req, ctx) => {
  const actor = await requireUser(req);
  const { id } = orderIdParams.parse(await ctx.params);
  const order = await getOrder({ actor, orderId: id });
  return { status: 200, body: order };
});
