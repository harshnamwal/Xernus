import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { queryCutoffsForEligibility } from "@/lib/cutoff-query";
import { evaluateEligibility } from "@/lib/eligibility";
import {
  eligiblePaginationSchema,
  parseEligibleSearchParams,
  eligibleInputSchema,
} from "@/lib/validation";
import { rateLimitRequest } from "@/lib/rate-limit";
import {
  jsonOk,
  jsonRateLimited,
  jsonValidationError,
  logApiAccess,
} from "@/lib/api-response";
import en from "@/messages/en.json";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rl = await rateLimitRequest(req);
  if (!rl.allowed) {
    logApiAccess("/api/eligible", 429);
    return jsonRateLimited(rl.resetAtMs, rl.limit);
  }

  const sp = req.nextUrl.searchParams;
  const rawInput = parseEligibleSearchParams(sp);
  const parsedInput = eligibleInputSchema.safeParse(rawInput);

  if (!parsedInput.success) {
    logApiAccess("/api/eligible", 400);
    return jsonValidationError(parsedInput.error);
  }

  const parsedPage = eligiblePaginationSchema.safeParse({
    page: sp.get("page") ?? 1,
    limit: sp.get("limit") ?? 1000,
  });
  if (!parsedPage.success) {
    logApiAccess("/api/eligible", 400);
    return jsonValidationError(parsedPage.error);
  }

  const input = parsedInput.data;
  const { page, limit } = parsedPage.data;

  try {
    const dbRows = await queryCutoffsForEligibility(input);
    const allMatches = evaluateEligibility(input, dbRows);

    const counts = {
      LIKELY: 0,
      POSSIBLE: 0,
      REACH: 0,
    };
    for (const m of allMatches) {
      counts[m.bucket] += 1;
    }

    const startIdx = (page - 1) * limit;
    const pagedMatches = allMatches.slice(startIdx, startIdx + limit);

    logApiAccess("/api/eligible", 200);
    return jsonOk(
      {
        inputEcho: input,
        counts,
        matches: pagedMatches,
        totalMatches: allMatches.length,
        page,
        limit,
        hasMore: startIdx + pagedMatches.length < allMatches.length,
        disclaimer: en.disclaimer.banner,
      },
      {
        "X-RateLimit-Limit": String(rl.limit),
        "X-RateLimit-Remaining": String(rl.remaining),
      }
    );
  } catch (err) {
    console.error("Error in GET /api/eligible:", err);
    logApiAccess("/api/eligible", 500);
    return NextResponse.json({ error: "Failed to evaluate eligibility" }, { status: 500 });
  }
}
