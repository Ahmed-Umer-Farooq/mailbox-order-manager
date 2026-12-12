import { NextRequest } from "next/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError } from "@/domain/errors";
import { handle, type HandlerResult } from "@/lib/http";

const ORIGIN = "http://localhost:3000";

beforeAll(() => {
  vi.stubEnv("DATABASE_URL", "postgresql://user:password@localhost:5433/unused");
  vi.stubEnv("SESSION_SECRET", "unit-test-secret-unit-test-secret");
  vi.stubEnv("APP_ORIGIN", ORIGIN);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const context = { params: Promise.resolve({}) };

function request(method: string, init: { origin?: string; body?: string } = {}): NextRequest {
  const headers = init.origin === undefined ? undefined : { origin: init.origin };
  return new NextRequest(`${ORIGIN}/api/test`, { method, headers, body: init.body });
}

function post(body?: string): NextRequest {
  return request("POST", { origin: ORIGIN, body });
}

function handlerSpy(result: HandlerResult = { status: 200, body: { ok: true } }) {
  return vi.fn(async () => result);
}

function throwing(error: unknown) {
  return handle(async () => {
    throw error;
  });
}

describe("handle", () => {
  it.each([
    ["missing", undefined],
    ["foreign", "https://evil.example"],
    ["prefixed", `${ORIGIN}.evil.example`],
    ["null", "null"],
  ])("rejects a POST with a %s Origin before the handler runs", async (_label, origin) => {
    const handler = handlerSpy();

    const response = await handle(handler)(request("POST", { origin }), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "FORBIDDEN" } });
    expect(handler).not.toHaveBeenCalled();
  });

  it("does not require an Origin on GET", async () => {
    const response = await handle(handlerSpy())(request("GET"), context);

    expect(response.status).toBe(200);
  });

  it("passes the parsed JSON body, or undefined for an empty one", async () => {
    const echo = handle(async (_req, ctx) => ({
      status: 200,
      body: { received: ctx.body ?? "nothing" },
    }));

    await expect((await echo(post('{"a":1}'), context)).json()).resolves.toEqual({
      received: { a: 1 },
    });
    await expect((await echo(post(), context)).json()).resolves.toEqual({ received: "nothing" });
  });

  it("answers invalid JSON with 422 and does not run the handler", async () => {
    const handler = handlerSpy();

    const response = await handle(handler)(post("{not json"), context);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(handler).not.toHaveBeenCalled();
  });

  it("maps a ZodError to 422 with field errors", async () => {
    const route = handle(async (_req, ctx) => ({
      status: 200,
      body: z.strictObject({ count: z.number() }).parse(ctx.body),
    }));

    const response = await route(post('{"count":"10"}'), context);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: "VALIDATION_ERROR",
        details: { fieldErrors: { count: [expect.any(String)] } },
      },
    });
  });

  it("maps an AppError to its status in the shared shape", async () => {
    const response = await throwing(new AppError("NOT_FOUND", "Order not found."))(post(), context);

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: { code: "NOT_FOUND", message: "Order not found.", details: {} },
    });
  });

  it("answers an unknown error with a generic 500 and logs the cause", async () => {
    const log = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const secret = 'relation "users" password_hash leaked';

    const response = await throwing(new Error(secret))(post(), context);

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: { code: "INTERNAL", message: "Something went wrong. Try again.", details: {} },
    });
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0]?.[0])).toContain("password_hash leaked");
  });

  it("sends no body and keeps headers when the result has none", async () => {
    const logout = handle(async () => ({ status: 204, headers: { "Set-Cookie": "session=" } }));

    const response = await logout(post(), context);

    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toBe("session=");
    await expect(response.text()).resolves.toBe("");
  });
});
