// src/app/api/auth/login/route.ts — public: check the credentials and set the session cookie.
import { handle } from "@/lib/http";
import { createSessionCookie } from "@/lib/session";
import { login } from "@/services/auth.service";
import { loginSchema } from "@/validation/auth.schemas";

export const POST = handle(async (_req, ctx) => {
  const user = await login(loginSchema.parse(ctx.body));
  const cookie = await createSessionCookie({ id: user.id, role: user.role });
  return { status: 200, body: user, headers: { "Set-Cookie": cookie } };
});
