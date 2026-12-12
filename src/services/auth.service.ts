// src/services/auth.service.ts — sign in and the current user (docs/CODE_RULES.md §10).
import "server-only";
import bcrypt from "bcryptjs";
import { AppError } from "@/domain/errors";
import type { UserDto } from "@/domain/types";
import { findUserById, findUserForLogin, type UserRecord } from "@/repositories/user.repository";
import type { LoginInput } from "@/validation/auth.schemas";

// bcrypt hash (cost 10, like the seed) of a discarded random value. An unknown email is compared
// against it, so it costs the same time as a wrong password.
const DUMMY_PASSWORD_HASH = "$2b$10$Yubi7rkxH6q6mYrnODnMy.fdlVMW9ILlMPB7oFRoF5CAH8p3PwSQi";

function toUserDto({ id, email, role }: UserRecord): UserDto {
  return { id, email, role };
}

export async function login({ email, password }: LoginInput): Promise<UserDto> {
  const user = await findUserForLogin(email);
  const passwordMatches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (!user || !passwordMatches) {
    throw new AppError("UNAUTHENTICATED", "Wrong email or password.");
  }
  return toUserDto(user);
}

export async function getUser(userId: string): Promise<UserDto> {
  const user = await findUserById(userId);
  if (!user) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
  return toUserDto(user);
}
