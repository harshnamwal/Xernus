import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RankPredictorForm } from "@/components/RankPredictorForm";
import { ResultsView } from "@/components/ResultsView";
import { queryCutoffsForEligibility } from "@/lib/cutoff-query";
import { evaluateEligibility } from "@/lib/eligibility";
import { getShellMeta } from "@/lib/server-meta";
import { eligibleInputSchema, parseEligibleSearchParams } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Eligible JoSAA Colleges & Cutoffs",
  description:
    "Server-rendered JoSAA Opening & Closing Rank matches bucketed into Likely, Possible, and Reach.",
};

function toUrlSearchParams(
  raw: Record<string, string | string[] | undefined>
): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      for (const item of v) sp.append(k, item);
    } else {
      sp.set(k, v);
    }
  }
  return sp;
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const rawParams = await searchParams;
  const meta = await getShellMeta();
  const sp = toUrlSearchParams(rawParams);

  const hasQuery = sp.has("rank") || sp.has("exam");

  if (!hasQuery) {
    return (
      <AppShell
        pageTitle="Eligibility Results"
        institutes={meta.institutes}
        typeCounts={meta.typeCounts}
        lastUpdatedLabel={meta.lastUpdatedFormatted}
      >
        <div className="space-y-6">
          <div className="nb-card p-6 bg-[var(--surface)] space-y-2">
            <h1 className="text-xl font-black uppercase">Enter Your Rank to View Matches</h1>
            <p className="text-sm text-[var(--ink-2)]">
              Submit your JEE Main CRL or JEE Advanced AIR below to generate a shareable
              eligibility report across IITs, NITs, IIITs, and GFTIs.
            </p>
          </div>
          <RankPredictorForm
            availableYears={meta.years}
            availableRounds={meta.rounds}
          />
        </div>
      </AppShell>
    );
  }

  const rawInput = parseEligibleSearchParams(sp);
  const parsed = eligibleInputSchema.safeParse(rawInput);

  if (!parsed.success) {
    return (
      <AppShell
        pageTitle="Invalid Input"
        institutes={meta.institutes}
        typeCounts={meta.typeCounts}
        lastUpdatedLabel={meta.lastUpdatedFormatted}
      >
        <div className="space-y-6">
          <div
            role="alert"
            className="nb-card p-5 bg-[var(--reach-bg)] text-[var(--reach-fg)] space-y-3"
          >
            <div className="flex items-center gap-2 font-black uppercase text-sm">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Please check your search parameters</span>
            </div>
            <ul className="list-disc pl-5 text-xs font-semibold space-y-1">
              {parsed.error.issues.map((issue, idx) => (
                <li key={idx}>
                  {issue.path.join(".") || "input"}: {issue.message}
                </li>
              ))}
            </ul>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-black underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Rank Predictor</span>
            </Link>
          </div>
          <RankPredictorForm
            availableYears={meta.years}
            availableRounds={meta.rounds}
          />
        </div>
      </AppShell>
    );
  }

  const input = parsed.data;
  const dbRows = await queryCutoffsForEligibility(input);
  const allMatches = evaluateEligibility(input, dbRows);
  const topMatches = allMatches.slice(0, 1000);

  return (
    <AppShell
      pageTitle="Eligibility Results"
      institutes={meta.institutes}
      typeCounts={meta.typeCounts}
      lastUpdatedLabel={meta.lastUpdatedFormatted}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 no-print">
          <Link
            href="/"
            className="nb-press inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface)] text-xs font-black uppercase"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Modify Rank / Inputs</span>
          </Link>
        </div>

        <ResultsView
          matches={topMatches}
          totalMatches={allMatches.length}
          year={input.year}
          round={input.round}
          lastUpdated={meta.lastUpdatedFormatted}
          inputSummary={{
            exam: input.exam,
            rank: input.rank,
            category: input.category,
            pwd: input.pwd,
            gender: input.gender,
            domicileState: input.domicileState,
          }}
        />
      </div>
    </AppShell>
  );
}
