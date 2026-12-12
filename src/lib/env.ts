// src/lib/env.ts — environment variables, validated with zod on first use.
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.url(),
  SESSION_SECRET: z.string().min(32),
  APP_ORIGIN: z.url(),
  WORKER_POLL_MS: z.coerce.number().int().positive().default(2000),
  // The database rejects a lease more than 5 minutes ahead.
  WORKER_LEASE_SECONDS: z.coerce.number().int().min(1).max(300).default(30),
  WORKER_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  MOCK_PROVIDER_MIN_MS: z.coerce.number().int().min(0).default(2000),
  MOCK_PROVIDER_MAX_MS: z.coerce.number().int().min(0).default(4000),
  MOCK_PROVIDER_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0.2),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  cached ??= envSchema.parse(process.env);
  return cached;
}
