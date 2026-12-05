import fs from "node:fs";
import path from "node:path";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ProcessTtlCache } from "@/lib/process-cache";
import { rateLimitRequest } from "@/lib/rate-limit";
import { jsonOk, jsonRateLimited, logApiAccess } from "@/lib/api-response";

export const dynamic = "force-dynamic";

type MetaPayload = {
  years: number[];
  rounds: number[];
  lastUpdated: string;
  dataRunId: string;
  rowCount: number;
};

const metaCache = new ProcessTtlCache<MetaPayload>(1, 24 * 60 * 60 * 1000);

export async function GET(req: NextRequest) {
  const rl = await rateLimitRequest(req);
  if (!rl.allowed) {
    logApiAccess("/api/meta", 429);
    return jsonRateLimited(rl.resetAtMs, rl.limit);
  }

  try {
    const payload = await metaCache.getOrLoad("meta", async () => {
      const [yearRows, roundRows, rowCount, latestRun] = await Promise.all([
        prisma.cutoff.findMany({
          select: { year: true },
          distinct: ["year"],
          orderBy: { year: "desc" },
        }),
        prisma.cutoff.findMany({
          select: { round: true },
          distinct: ["round"],
          orderBy: { round: "asc" },
        }),
        prisma.cutoff.count(),
        prisma.dataRun.findFirst({
          orderBy: { timestamp: "desc" },
          select: { id: true, timestamp: true },
        }),
      ]);

      let lastUpdated = latestRun?.timestamp.toISOString() ?? "";
      if (!lastUpdated) {
        const reportFile = path.join(process.cwd(), "data", "processed", "last_run_report.json");
        if (fs.existsSync(reportFile)) {
          const parsed = JSON.parse(fs.readFileSync(reportFile, "utf-8")) as { timestamp?: string };
          lastUpdated = parsed.timestamp ?? new Date().toISOString();
        } else {
          lastUpdated = new Date().toISOString();
        }
      }

      return {
        years: yearRows.map((r) => r.year),
        rounds: roundRows.map((r) => r.round),
        lastUpdated,
        dataRunId: latestRun?.id ?? "snapshot",
        rowCount,
      };
    });

    logApiAccess("/api/meta", 200);
    return jsonOk(payload, {
      "X-RateLimit-Limit": String(rl.limit),
      "X-RateLimit-Remaining": String(rl.remaining),
    });
  } catch (err) {
    console.error("Error in GET /api/meta:", err);
    logApiAccess("/api/meta", 500);
    return NextResponse.json({ error: "Failed to load metadata" }, { status: 500 });
  }
}
