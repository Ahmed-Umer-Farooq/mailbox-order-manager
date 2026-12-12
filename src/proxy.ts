// src/proxy.ts — implemented in Prompt 5, see CLAUDE.md / docs/CODE_RULES.md
import { NextResponse } from "next/server";

export function proxy(): NextResponse {
  // TODO(Prompt 5): redirect page requests without a session to /login.
  return NextResponse.next();
}
