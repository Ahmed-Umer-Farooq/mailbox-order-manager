// src/validation/auth.schemas.ts — login body (docs/API_ENDPOINTS.md §2).
import { z } from "zod";

export const loginSchema = z.strictObject({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Email is too long.")
    .pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password.").max(200, "Password is too long."),
});

export type LoginInput = z.infer<typeof loginSchema>;
