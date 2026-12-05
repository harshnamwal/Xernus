import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export const CACHE_CONTROL_HEADER = "public, s-maxage=86400, stale-while-revalidate=604800";

export function jsonOk<T>(data: T, extraHeaders?: Record<string, string>) {
  return NextResponse.json(data, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": CACHE_CONTROL_HEADER,
      ...extraHeaders,
    },
  });
}

export function jsonValidationError(err: ZodError) {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!fieldErrors[key]) fieldErrors[key] = [];
    fieldErrors[key].push(issue.message);
  }
  return NextResponse.json(
    {
      error: "Invalid query parameters",
      fieldErrors,
    },
    {
      status: 400,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    }
  );
}

export function jsonRateLimited(resetAtMs: number, limit: number) {
  const retryAfterSec = Math.max(1, Math.ceil((resetAtMs - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: "Rate limit exceeded. Maximum 60 requests per minute per IP.",
    },
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(retryAfterSec),
        "X-RateLimit-Limit": String(limit),
        "X-RateLimit-Remaining": "0",
        "Cache-Control": "no-store",
      },
    }
  );
}

export function logApiAccess(pathname: string, status: number): void {
  // Privacy rule (Section 11): log only path and status, never rank, category, or domicile.
  if (process.env.NODE_ENV !== "test") {
    console.info(JSON.stringify({ path: pathname, status }));
  }
}
