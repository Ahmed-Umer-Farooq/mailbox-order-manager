// src/proxy.ts — page gate only (docs/CODE_RULES.md §10). NOT the security check: it only looks
// for the cookie; every route handler and page verifies the session itself.
import { NextResponse, type NextRequest } from "next/server";

// Same name as SESSION_COOKIE in lib/session, which is server-only and not imported here.
const SESSION_COOKIE = "session";

export function proxy(request: NextRequest): NextResponse {
  // There is no root page, so "/" goes to /login even with a cookie.
  if (request.nextUrl.pathname === "/" || !request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the API, /login, Next internals and files with an extension.
  matcher: ["/((?!api(?:/|$)|login(?:/|$)|_next/|.*\\..*).*)"],
};
