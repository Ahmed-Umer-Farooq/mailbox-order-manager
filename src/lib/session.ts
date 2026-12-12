// src/lib/session.ts — signed session cookie (jose, HS256) and route guards (docs/CODE_RULES.md §10).
import "server-only";
import { SignJWT, jwtVerify } from "jose";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError } from "@/domain/errors";
import type { Role } from "@/generated/prisma/enums";
import { getEnv } from "@/lib/env";

export const SESSION_COOKIE = "session";
const SESSION_SECONDS = 8 * 60 * 60;

export interface SessionUser {
  id: string;
  role: Role;
}

const payloadSchema = z.object({ sub: z.uuid(), role: z.enum(["CUSTOMER", "ADMIN"]) });

function secretKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().SESSION_SECRET);
}

function serializeCookie(value: string, maxAgeSeconds: number): string {
  const secure = getEnv().NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

/** Returns the Set-Cookie header value for a new session. */
export async function createSessionCookie(user: SessionUser): Promise<string> {
  const token = await new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secretKey());
  return serializeCookie(token, SESSION_SECONDS);
}

export function clearSessionCookie(): string {
  return serializeCookie("", 0);
}

/** Null for a missing, expired, tampered or malformed token. */
export async function verifySessionToken(token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const key = secretKey();
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    const parsed = payloadSchema.safeParse(payload);
    return parsed.success ? { id: parsed.data.sub, role: parsed.data.role } : null;
  } catch {
    // jose throws for any invalid token; to the caller that means "not signed in".
    return null;
  }
}

export async function requireUser(req: NextRequest): Promise<SessionUser> {
  const user = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (!user) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
  return user;
}

export async function requireRole(req: NextRequest, role: Role): Promise<SessionUser> {
  const user = await requireUser(req);
  if (user.role !== role) throw new AppError("FORBIDDEN", "You don't have access to this.");
  return user;
}
