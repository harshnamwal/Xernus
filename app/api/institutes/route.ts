import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ProcessTtlCache } from "@/lib/process-cache";
import { normalizeStateName } from "@/lib/categories";
import { institutesQuerySchema } from "@/lib/validation";
import { rateLimitRequest } from "@/lib/rate-limit";
import {
  jsonOk,
  jsonRateLimited,
  jsonValidationError,
  logApiAccess,
} from "@/lib/api-response";

export const dynamic = "force-dynamic";

type InstitutesPayload = {
  items: {
    id: string;
    name: string;
    shortName: string;
    type: string;
    state: string;
    city: string | null;
    website: string | null;
    programCount: number;
  }[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

const institutesCache = new ProcessTtlCache<InstitutesPayload>(200, 24 * 60 * 60 * 1000);

export async function GET(req: NextRequest) {
  const rl = await rateLimitRequest(req);
  if (!rl.allowed) {
    logApiAccess("/api/institutes", 429);
    return jsonRateLimited(rl.resetAtMs, rl.limit);
  }

  const sp = req.nextUrl.searchParams;
  const parsed = institutesQuerySchema.safeParse({
    type: sp.get("type") ?? undefined,
    state: sp.get("state") ?? undefined,
    q: sp.get("q") ?? undefined,
    page: sp.get("page") ?? 1,
    limit: sp.get("limit") ?? 50,
  });

  if (!parsed.success) {
    logApiAccess("/api/institutes", 400);
    return jsonValidationError(parsed.error);
  }

  const { type, state, q, page, limit } = parsed.data;
  const where: Prisma.InstituteWhereInput = {};
  if (type) {
    where.type = type;
  }
  if (state) {
    where.state = { equals: normalizeStateName(state), mode: "insensitive" };
  }
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { shortName: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
      { state: { contains: q, mode: "insensitive" } },
    ];
  }

  try {
    const cacheKey = `${type ?? ""}|${state ? normalizeStateName(state) : ""}|${(q ?? "").trim().toLowerCase()}|${page}|${limit}`;
    const payload = await institutesCache.getOrLoad(cacheKey, async () => {
      const [total, items] = await Promise.all([
        prisma.institute.count({ where }),
        prisma.institute.findMany({
          where,
          orderBy: [{ type: "asc" }, { name: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
          include: {
            _count: {
              select: { programs: true },
            },
          },
        }),
      ]);

      return {
        items: items.map((inst) => ({
          id: inst.id,
          name: inst.name,
          shortName: inst.shortName,
          type: inst.type,
          state: inst.state,
          city: inst.city,
          website: inst.website,
          programCount: inst._count.programs,
        })),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    });

    logApiAccess("/api/institutes", 200);
    return jsonOk(payload, {
      "X-RateLimit-Limit": String(rl.limit),
      "X-RateLimit-Remaining": String(rl.remaining),
    });
  } catch (err) {
    console.error("Error in GET /api/institutes:", err);
    logApiAccess("/api/institutes", 500);
    return NextResponse.json({ error: "Failed to load institutes" }, { status: 500 });
  }
}
