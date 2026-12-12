// src/lib/http.ts — every route handler goes through handle() (docs/CODE_RULES.md §3 and §9).
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, type ErrorCode } from "@/domain/errors";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export interface RouteContext {
  params: Promise<Record<string, string>>;
}

export interface HandlerContext extends RouteContext {
  /** Parsed JSON body; undefined for GET or an empty body. Validate it with zod. */
  body: unknown;
}

export interface HandlerResult {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

type Handler = (req: NextRequest, ctx: HandlerContext) => Promise<HandlerResult>;

const SAFE_METHODS = new Set(["GET", "HEAD"]);

async function readBody(req: NextRequest): Promise<unknown> {
  const text = await req.text();
  if (text === "") return undefined;
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_ERROR", "The request body is not valid JSON.");
  }
}

function errorResponse(
  code: ErrorCode,
  status: number,
  message: string,
  details: unknown,
): Response {
  return Response.json({ error: { code, message, details } }, { status });
}

function toErrorResponse(error: unknown, req: NextRequest): Response {
  if (error instanceof z.ZodError) {
    return errorResponse("VALIDATION_ERROR", 422, "Check the highlighted fields.", z.flattenError(error));
  }
  if (error instanceof AppError) {
    return errorResponse(error.code, error.status, error.message, error.details);
  }
  logger.error("unhandled error", {
    method: req.method,
    path: req.nextUrl.pathname,
    error: error instanceof Error ? (error.stack ?? error.message) : String(error),
  });
  return errorResponse("INTERNAL", 500, "Something went wrong. Try again.", {});
}

export function handle(handler: Handler): (req: NextRequest, ctx: RouteContext) => Promise<Response> {
  return async (req, ctx) => {
    try {
      const safe = SAFE_METHODS.has(req.method);
      if (!safe && req.headers.get("origin") !== getEnv().APP_ORIGIN) {
        throw new AppError("FORBIDDEN", "This request came from an untrusted origin.");
      }
      const body = safe ? undefined : await readBody(req);
      const result = await handler(req, { params: ctx.params, body });
      if (result.body === undefined) {
        return new Response(null, { status: result.status, headers: result.headers });
      }
      return Response.json(result.body, { status: result.status, headers: result.headers });
    } catch (error) {
      return toErrorResponse(error, req);
    }
  };
}
