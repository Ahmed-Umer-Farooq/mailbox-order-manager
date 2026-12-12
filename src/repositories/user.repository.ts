// src/repositories/user.repository.ts — user reads (docs/CODE_RULES.md §8 and §10).
import "server-only";
import type { Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db";

export interface UserRecord {
  id: string;
  email: string;
  role: Role;
}

export interface UserLoginRecord extends UserRecord {
  passwordHash: string;
}

/** The only query that reads password_hash. Only AuthService.login may call it. */
export async function findUserForLogin(email: string): Promise<UserLoginRecord | null> {
  return prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, passwordHash: true },
  });
}

export async function findUserById(id: string): Promise<UserRecord | null> {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true },
  });
}
