import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CollegeDetailClient } from "@/components/CollegeDetailClient";
import { prisma } from "@/lib/db";
import { ProcessTtlCache } from "@/lib/process-cache";
import { getShellMeta } from "@/lib/server-meta";

export const revalidate = 86400;

async function fetchCollegeRecord(id: string) {
  const [institute, cutoffs] = await Promise.all([
    prisma.institute.findUnique({
      where: { id },
      include: {
        programs: {
          orderBy: [{ degree: "asc" }, { name: "asc" }],
        },
      },
    }),
    prisma.cutoff.findMany({
      where: { instituteId: id },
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
    }),
  ]);
  return { institute, cutoffs };
}

type CollegeDetailRecord = Awaited<ReturnType<typeof fetchCollegeRecord>>;
const collegeDetailCache = new ProcessTtlCache<CollegeDetailRecord>(150, 24 * 60 * 60 * 1000);

async function getCollegeDetailCached(id: string): Promise<CollegeDetailRecord> {
  return collegeDetailCache.getOrLoad(id, () => fetchCollegeRecord(id));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { institute: inst } = await getCollegeDetailCached(id);
  if (!inst) {
    return { title: "Institute Not Found" };
  }
  return {
    title: `${inst.shortName} Cutoffs & Programs`,
    description: `Official JoSAA Opening and Closing Ranks across rounds and years for ${inst.name} (${inst.type}, ${inst.state}).`,
  };
}

export default async function CollegeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [meta, { institute, cutoffs }] = await Promise.all([
    getShellMeta(),
    getCollegeDetailCached(id),
  ]);

  if (!institute) {
    notFound();
  }

  return (
    <AppShell
      pageTitle={institute.shortName}
      institutes={meta.institutes}
      typeCounts={meta.typeCounts}
      lastUpdatedLabel={meta.lastUpdatedFormatted}
    >
      <div className="space-y-4">
        <Link
          href="/"
          className="nb-press inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface)] text-xs font-black uppercase no-print"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Rank Predictor</span>
        </Link>

        <CollegeDetailClient
          institute={{
            id: institute.id,
            name: institute.name,
            shortName: institute.shortName,
            type: institute.type,
            state: institute.state,
            city: institute.city,
            website: institute.website,
          }}
          programs={institute.programs}
          cutoffs={cutoffs}
        />
      </div>
    </AppShell>
  );
}
