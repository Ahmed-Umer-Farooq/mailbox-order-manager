import { SignJWT } from "jose";
import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  clearSessionCookie,
  createSessionCookie,
  requireRole,
  requireUser,
  verifySessionToken,
  type SessionUser,
} from "@/lib/session";

const SECRET = "unit-test-secret-unit-test-secret";
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;
const customer: SessionUser = { id: "3f0c1c2e-8f4a-4a53-9a4e-2b9b6a1d7c10", role: "CUSTOMER" };

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://user:password@localhost:5433/unused");
  vi.stubEnv("SESSION_SECRET", SECRET);
  vi.stubEnv("APP_ORIGIN", "http://localhost:3000");
});

afterEach(() => {
  vi.useRealTimers();
});

async function issueToken(user: SessionUser = customer): Promise<string> {
  const cookie = await createSessionCookie(user);
  return cookie.slice("session=".length, cookie.indexOf(";"));
}

function sign(claims: Record<string, unknown>, secret = SECRET, alg = "HS256"): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg })
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode(secret));
}

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");

function requestWith(token: string): NextRequest {
  return new NextRequest("http://localhost:3000/api/me", {
    headers: { cookie: `session=${token}` },
  });
}

describe("session token", () => {
  it("round-trips the user and sets a locked-down cookie", async () => {
    const cookie = await createSessionCookie(customer);

    expect(cookie).toMatch(/; Path=\/; HttpOnly; SameSite=Lax; Max-Age=28800$/);
    await expect(verifySessionToken(await issueToken())).resolves.toEqual(customer);
    expect(clearSessionCookie()).toMatch(/^session=; .*Max-Age=0$/);
  });

  it("rejects a payload changed to ADMIN under the old signature", async () => {
    const [header, payload = "", signature] = (await issueToken()).split(".");
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString());
    const forged = encode({ ...(claims as object), role: "ADMIN" });

    await expect(verifySessionToken(`${header}.${forged}.${signature}`)).resolves.toBeNull();
  });

  it("rejects an unsigned token, another secret and another algorithm", async () => {
    const claims = { sub: customer.id, role: "ADMIN" };
    const unsigned = `${encode({ alg: "none" })}.${encode(claims)}.`;

    await expect(verifySessionToken(unsigned)).resolves.toBeNull();
    await expect(verifySessionToken(await sign(claims, "x".repeat(32)))).resolves.toBeNull();
    await expect(
      verifySessionToken(await sign(claims, SECRET.repeat(2), "HS512")),
    ).resolves.toBeNull();
    await expect(verifySessionToken(await sign(claims, SECRET, "HS384"))).resolves.toBeNull();
  });

  it.each([
    { role: "ADMIN" },
    { sub: "not-a-uuid", role: "ADMIN" },
    { sub: customer.id },
    { sub: customer.id, role: "ROOT" },
  ])("rejects a correctly signed token with the payload %j", async (claims) => {
    await expect(verifySessionToken(await sign(claims))).resolves.toBeNull();
  });

  it.each([undefined, "", "garbage", "a.b.c"])("rejects the token %j", async (token) => {
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });

  it("expires after 8 hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T09:00:00.000Z"));
    const token = await issueToken();

    vi.advanceTimersByTime(EIGHT_HOURS_MS - 1000);
    await expect(verifySessionToken(token)).resolves.toEqual(customer);

    vi.advanceTimersByTime(1000);
    await expect(verifySessionToken(token)).resolves.toBeNull();
  });
});

describe("route guards", () => {
  it("throws UNAUTHENTICATED without a valid cookie", async () => {
    await expect(requireUser(requestWith("garbage"))).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      status: 401,
    });
  });

  it("throws FORBIDDEN for the wrong role", async () => {
    const req = requestWith(await issueToken());

    await expect(requireRole(req, "ADMIN")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
    await expect(requireRole(req, "CUSTOMER")).resolves.toEqual(customer);
  });
});
