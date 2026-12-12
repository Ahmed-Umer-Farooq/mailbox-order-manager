// src/validation/auth.schemas.ts — login body (docs/API_ENDPOINTS.md §2).
import { z } from "zod";

export const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;
