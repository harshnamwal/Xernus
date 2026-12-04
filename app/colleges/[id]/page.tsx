import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CollegeDetailClient } from "@/components/CollegeDetailClient";
import { prisma } from "@/lib/db";
import { getShellMeta } from "@/lib/server-meta";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const inst = await prisma.institute.findUnique({
    where: { id },
    select: { name: true, shortName: true, type: true, state: true },
  });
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
  const [meta, institute] = await Promise.all([
    getShellMeta(),
    prisma.institute.findUnique({
      where: { id },
      include: {
        programs: {
          orderBy: [{ degree: "asc" }, { name: "asc" }],
        },
      },
    }),
  ]);

  if (!institute) {
    notFound();
  }

  const cutoffs = await prisma.cutoff.findMany({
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
  });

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
