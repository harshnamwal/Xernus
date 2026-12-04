import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  evaluateEligibility,
  getEligibleRowGenders,
  getEligibleSeatTypes,
  type CutoffRow,
} from "@/lib/eligibility";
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

  const expectedRankBasis =
    input.exam === "JEE_ADVANCED" ? "JEE_ADV_AIR" : "JEE_MAIN_CRL";
  const allowedSeatTypes = getEligibleSeatTypes(input.category, input.pwd);
  const allowedGenders = getEligibleRowGenders(input.gender);
  // Pre-filter closing rank by exact integer floor of rank / 1.05 to keep Postgres fast
  const minCloseRank = Math.floor((input.rank * 100) / 105);

  const programFilter: Prisma.ProgramWhereInput | undefined =
    input.degrees || input.branchCodes
      ? {
          ...(input.degrees ? { degree: { in: input.degrees } } : {}),
          ...(input.branchCodes
            ? {
                branchCode: {
                  in: input.branchCodes.map((b) => b.toUpperCase()),
                  mode: "insensitive",
                },
              }
            : {}),
        }
      : undefined;

  const baseWhere: Prisma.CutoffWhereInput = {
    year: input.year,
    rankBasis: expectedRankBasis,
    seatType: { in: allowedSeatTypes },
    gender: { in: allowedGenders },
    institute: {
      type: { in: input.instituteTypes },
    },
    ...(programFilter ? { program: programFilter } : {}),
  };

  try {
    let dbRows: CutoffRow[] = [];

    if (input.round !== "ALL") {
      const rows = await prisma.cutoff.findMany({
        where: {
          ...baseWhere,
          round: input.round,
          closeRank: { gte: minCloseRank },
        },
        select: {
          year: true,
          round: true,
          quota: true,
          seatType: true,
          gender: true,
          openRank: true,
          closeRank: true,
          rankBasis: true,
          sourceFile: true,
          sourceSha256: true,
          sourceUrl: true,
          institute: {
            select: {
              id: true,
              name: true,
              shortName: true,
              type: true,
              state: true,
              city: true,
            },
          },
          program: {
            select: {
              id: true,
              name: true,
              branchCode: true,
              degree: true,
              durationYears: true,
            },
          },
        },
      });
      dbRows = rows;
    } else {
      // First locate qualifying programIds with closeRank >= minCloseRank in ANY round,
      // then pull all rounds for those programs so the full round trend is accurate.
      const qualifyingProgs = await prisma.cutoff.findMany({
        where: {
          ...baseWhere,
          closeRank: { gte: minCloseRank },
        },
        select: { programId: true },
        distinct: ["programId"],
      });

      const qualifyingIds = qualifyingProgs.map((p) => p.programId);
      if (qualifyingIds.length > 0) {
        dbRows = await prisma.cutoff.findMany({
          where: {
            ...baseWhere,
            programId: { in: qualifyingIds },
          },
          select: {
            year: true,
            round: true,
            quota: true,
            seatType: true,
            gender: true,
            openRank: true,
            closeRank: true,
            rankBasis: true,
            sourceFile: true,
            sourceSha256: true,
            sourceUrl: true,
            institute: {
              select: {
                id: true,
                name: true,
                shortName: true,
                type: true,
                state: true,
                city: true,
              },
            },
            program: {
              select: {
                id: true,
                name: true,
                branchCode: true,
                degree: true,
                durationYears: true,
              },
            },
          },
        });
      }
    }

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
