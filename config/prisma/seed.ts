// config/prisma/seed.ts — 1 admin + 2 customers (FR-01). Safe to run more than once.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../../src/generated/prisma/client";
import { logger } from "../../src/lib/logger";

const BCRYPT_COST = 10;

const users = [
  { email: "admin@example.com", password: "Admin123!", role: "ADMIN" },
  { email: "alice@example.com", password: "Customer123!", role: "CUSTOMER" },
  { email: "bob@example.com", password: "Customer123!", role: "CUSTOMER" },
] as const;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL }),
});

async function main(): Promise<void> {
  for (const { email, password, role } of users) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, passwordHash, role },
      select: { id: true },
    });
    logger.info("seeded user", { email, role });
  }
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
