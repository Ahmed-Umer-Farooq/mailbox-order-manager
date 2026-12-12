// src/app/api/auth/logout/route.ts — clears the cookie; 204 with or without a session.
import { handle } from "@/lib/http";
import { clearSessionCookie } from "@/lib/session";

export const POST = handle(async () => ({
  status: 204,
  headers: { "Set-Cookie": clearSessionCookie() },
}));
