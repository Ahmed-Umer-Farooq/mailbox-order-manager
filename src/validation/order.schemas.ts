// src/validation/order.schemas.ts — order input (docs/API_ENDPOINTS.md §3 and §4).
import { z } from "zod";
import { OrderStatus, Provider } from "@/generated/prisma/enums";

// Same pattern as the database CHECK orders_domain_chk.
const DOMAIN_PATTERN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export const createOrderSchema = z.strictObject({
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .regex(DOMAIN_PATTERN, "Enter a domain like acme.com, without http:// or a path."),
  provider: z.enum(Provider),
  mailboxCount: z.number().int().min(1).max(50),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

// Any 8-4-4-4-12 UUID: what Postgres' uuid type stores.
export const idempotencyKeySchema = z.guid();

export const orderIdParams = z.object({ id: z.guid() });

export const listOrdersQuerySchema = z.object({
  status: z.enum(OrderStatus).optional(),
  provider: z.enum(Provider).optional(),
  // Read-only and lenient: anything that is not a positive integer is page 1.
  page: z.coerce.number().int().positive().catch(1),
});

export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
