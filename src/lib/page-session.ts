// src/lib/page-session.ts — server-side session for pages. Route handlers use lib/session instead.
import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { SESSION_COOKIE, verifySessionToken, type SessionUser } from "@/lib/session";

export async function getPageSession(): Promise<SessionUser | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export function homePathFor(role: Role): string {
  return role === "ADMIN" ? "/admin/orders" : "/orders";
}

/** Redirects to /login without a session, or to the user's home when the role is wrong. */
export async function requirePageUser(role?: Role): Promise<SessionUser> {
  const user = await getPageSession();
  if (!user) redirect("/login");
  if (role && user.role !== role) redirect(homePathFor(user.role));
  return user;
}
