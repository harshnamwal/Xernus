import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { ProcessTtlCache } from "@/lib/process-cache";
import type { NavInstitute } from "@/components/AppShell";
import type { InstituteType } from "@/lib/categories";

export type ShellMeta = {
  years: number[];
  rounds: number[];
  lastUpdatedIso: string;
  lastUpdatedFormatted: string;
  rowCount: number;
  institutes: NavInstitute[];
  typeCounts: Record<InstituteType, number>;
};

const shellMetaCache = new ProcessTtlCache<ShellMeta>(1, 24 * 60 * 60 * 1000);

export async function getShellMeta(): Promise<ShellMeta> {
  return shellMetaCache.getOrLoad("shell-meta", loadShellMetaFromDb);
}

async function loadShellMetaFromDb(): Promise<ShellMeta> {
  try {
    const [yearRows, roundRows, rowCount, latestRun, institutes] =
      await Promise.all([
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
          select: { timestamp: true },
        }),
        prisma.institute.findMany({
          orderBy: [{ type: "asc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            shortName: true,
            type: true,
            state: true,
            city: true,
          },
        }),
      ]);

    const typeCounts: Record<InstituteType, number> = {
      IIT: 0,
      NIT: 0,
      IIIT: 0,
      GFTI: 0,
    };
    for (const inst of institutes) {
      typeCounts[inst.type] += 1;
    }

    let lastUpdatedIso = latestRun?.timestamp.toISOString() ?? "";
    if (!lastUpdatedIso) {
      const reportFile = path.join(
        process.cwd(),
        "data",
        "processed",
        "last_run_report.json"
      );
      if (fs.existsSync(reportFile)) {
        const parsed = JSON.parse(fs.readFileSync(reportFile, "utf-8")) as {
          timestamp?: string;
        };
        lastUpdatedIso = parsed.timestamp ?? new Date().toISOString();
      } else {
        lastUpdatedIso = new Date().toISOString();
      }
    }

    const formatted = new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(lastUpdatedIso));

    return {
      years: yearRows.map((y) => y.year),
      rounds: roundRows.map((r) => r.round),
      lastUpdatedIso,
      lastUpdatedFormatted: formatted,
      rowCount,
      institutes,
      typeCounts,
    };
  } catch {
    return {
      years: [2026, 2025, 2024],
      rounds: [1, 2, 3, 4, 5, 6],
      lastUpdatedIso: new Date().toISOString(),
      lastUpdatedFormatted: "Snapshot pending",
      rowCount: 0,
      institutes: [],
      typeCounts: { IIT: 0, NIT: 0, IIIT: 0, GFTI: 0 },
    };
  }
}
