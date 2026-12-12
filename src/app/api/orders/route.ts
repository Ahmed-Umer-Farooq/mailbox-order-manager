// src/app/api/orders/route.ts — list orders (both roles) and create one (customer).
import { AppError } from "@/domain/errors";
import { handle } from "@/lib/http";
import { requireRole, requireUser } from "@/lib/session";
import { createOrder, listOrders } from "@/services/order.service";
import {
  createOrderSchema,
  idempotencyKeySchema,
  listOrdersQuerySchema,
} from "@/validation/order.schemas";

export const GET = handle(async (req) => {
  const actor = await requireUser(req);
  const query = listOrdersQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const page = await listOrders({ actor, query });
  return { status: 200, body: page };
});

export const POST = handle(async (req, ctx) => {
  const actor = await requireRole(req, "CUSTOMER");
  const key = idempotencyKeySchema.safeParse(req.headers.get("idempotency-key"));
  if (!key.success) {
    throw new AppError("IDEMPOTENCY_KEY_REQUIRED", "Send a UUID in the Idempotency-Key header.");
  }
  const body = createOrderSchema.parse(ctx.body);
  const { order, created } = await createOrder({ actor, idempotencyKey: key.data, body });
  return { status: created ? 201 : 200, body: order };
});
