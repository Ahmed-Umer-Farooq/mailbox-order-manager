// src/components/orders/api.ts — browser-side calls to our API; turns every failure into one
// ApiError carrying the API's error.message (docs/CODE_RULES.md §12).
import type { ApiErrorBody } from "@/domain/types";

const LOGIN_PATH = "/api/auth/login";

export class ApiError extends Error {
  constructor(
    message: string,
    /** "NETWORK" when no API answer arrived. */
    readonly code: string,
    /** 0 when the server was not reached. */
    readonly status: number,
    /** First message per field, from a 422. */
    readonly fieldErrors: Partial<Record<string, string>> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function readFieldErrors(details: unknown): Partial<Record<string, string>> {
  if (typeof details !== "object" || details === null || !("fieldErrors" in details)) return {};
  const { fieldErrors } = details;
  if (typeof fieldErrors !== "object" || fieldErrors === null) return {};
  const result: Partial<Record<string, string>> = {};
  for (const [field, messages] of Object.entries(fieldErrors)) {
    const first: unknown = Array.isArray(messages) ? messages[0] : undefined;
    if (typeof first === "string") result[field] = first;
  }
  return result;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const { error } = (await response.json()) as ApiErrorBody;
    return new ApiError(error.message, error.code, response.status, readFieldErrors(error.details));
  } catch {
    // Not our error shape (for example a proxy error page).
    return new ApiError("Something went wrong. Try again.", "INTERNAL", response.status);
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store", ...init });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", "NETWORK", 0);
  }
  if (!response.ok) {
    // An expired session cannot be fixed by "Try again".
    if (response.status === 401 && path !== LOGIN_PATH) window.location.replace("/login");
    throw await toApiError(response);
  }
  return (await response.json()) as T;
}

export function toMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Try again.";
}
