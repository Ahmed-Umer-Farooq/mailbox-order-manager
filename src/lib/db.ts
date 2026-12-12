// src/lib/db.ts — the single PrismaClient (adapter-pg). Imported by repositories only.
import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";

const globalForPrisma = globalThis as typeof globalThis & { prisma?: PrismaClient };

function createClient(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: getEnv().DATABASE_URL }) });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createClient();

// Keep one client across hot reloads in development.
if (getEnv().NODE_ENV !== "production") globalForPrisma.prisma = prisma;
