// src/app/api/me/route.ts — the signed-in user.
import { handle } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { getUser } from "@/services/auth.service";

export const GET = handle(async (req) => {
  const session = await requireUser(req);
  const user = await getUser(session.id);
  return { status: 200, body: user };
});
