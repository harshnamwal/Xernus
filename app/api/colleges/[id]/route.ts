import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { collegeDetailQuerySchema } from "@/lib/validation";
import { rateLimitRequest } from "@/lib/rate-limit";
import {
  jsonOk,
  jsonRateLimited,
  jsonValidationError,
  logApiAccess,
} from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const rl = await rateLimitRequest(req);
  if (!rl.allowed) {
    logApiAccess("/api/colleges/[id]", 429);
    return jsonRateLimited(rl.resetAtMs, rl.limit);
  }

  const { id } = await context.params;
  const sp = req.nextUrl.searchParams;
  const parsed = collegeDetailQuerySchema.safeParse({
    year: sp.get("year") ?? undefined,
    round: sp.get("round") ?? undefined,
  });

  if (!parsed.success) {
    logApiAccess(`/api/colleges/${id}`, 400);
    return jsonValidationError(parsed.error);
  }

  try {
    const institute = await prisma.institute.findUnique({
      where: { id },
      include: {
        programs: {
          orderBy: [{ degree: "asc" }, { name: "asc" }],
        },
      },
    });

    if (!institute) {
      logApiAccess(`/api/colleges/${id}`, 404);
      return NextResponse.json({ error: "Institute not found" }, { status: 404 });
    }

    const cutoffs = await prisma.cutoff.findMany({
      where: {
        instituteId: id,
        ...(parsed.data.year ? { year: parsed.data.year } : {}),
        ...(parsed.data.round ? { round: parsed.data.round } : {}),
      },
      orderBy: [
        { year: "desc" },
        { round: "asc" },
        { quota: "asc" },
        { seatType: "asc" },
        { gender: "asc" },
      ],
      select: {
        id: true,
        year: true,
        round: true,
        programId: true,
        quota: true,
        seatType: true,
        gender: true,
        openRank: true,
        closeRank: true,
        rankBasis: true,
        sourceFile: true,
        sourceSha256: true,
        sourceUrl: true,
      },
    });

    logApiAccess(`/api/colleges/${id}`, 200);
    return jsonOk(
      {
        institute: {
          id: institute.id,
          name: institute.name,
          shortName: institute.shortName,
          type: institute.type,
          state: institute.state,
          city: institute.city,
          website: institute.website,
        },
        programs: institute.programs,
        cutoffs,
      },
      {
        "X-RateLimit-Limit": String(rl.limit),
        "X-RateLimit-Remaining": String(rl.remaining),
      }
    );
  } catch (err) {
    console.error("Error in GET /api/colleges/[id]:", err);
    logApiAccess(`/api/colleges/${id}`, 500);
    return NextResponse.json({ error: "Failed to load college details" }, { status: 500 });
  }
}
