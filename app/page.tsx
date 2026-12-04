import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Clock, ShieldCheck, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RankPredictorForm } from "@/components/RankPredictorForm";
import { getShellMeta } from "@/lib/server-meta";
import en from "@/messages/en.json";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "JoSAA Finder — JEE Main & JEE Advanced College Cutoff Predictor",
  description:
    "Check which IIT, NIT, IIIT, and GFTI engineering programs match your JEE Main CRL or JEE Advanced AIR using official JoSAA Opening and Closing Rank data.",
};

export default async function HomePage() {
  const meta = await getShellMeta();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: en.brand.name,
        url: siteUrl,
        description: metadata.description,
      },
      {
        "@type": "Organization",
        name: en.brand.name,
        url: siteUrl,
      },
    ],
  };

  const totalInstitutes =
    meta.typeCounts.IIT +
    meta.typeCounts.NIT +
    meta.typeCounts.IIIT +
    meta.typeCounts.GFTI;

  return (
    <AppShell
      pageTitle="Rank Predictor"
      institutes={meta.institutes}
      typeCounts={meta.typeCounts}
      lastUpdatedLabel={meta.lastUpdatedFormatted}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div className="space-y-8">
        {/* Hero + Predictor Form Split (Jellykit neo-brutalist Swiss grid) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Hero Column */}
          <div className="xl:col-span-5 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-black uppercase tracking-[0.12em] text-[var(--ink-2)]">
                <span className="h-2 w-2 rounded-full bg-[var(--mint)] border border-[var(--ink)]" aria-hidden="true" />
                {en.hero.eyebrow}
              </span>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border-2 border-[var(--ink)] bg-[var(--yellow)] text-[#141413] font-mono text-[11px] font-black shadow-[2px_2px_0_var(--shadow-color)]">
                {meta.rowCount > 0
                  ? `${meta.rowCount.toLocaleString("en-IN")} OFFICIAL CUTOFFS`
                  : "OFFICIAL JOSAA DATA"}
              </span>
            </div>

            <h1 className="text-[40px] sm:text-[52px] font-black uppercase leading-[0.88] tracking-[-0.04em]">
              <span className="block">{en.hero.titlePrefix}</span>
              <span className="inline-block mt-2 px-2.5 py-1 bg-[var(--yellow)] text-[#141413] border-2 border-[var(--ink)] shadow-[4px_4px_0_var(--shadow-color)] -rotate-1">
                {en.hero.titleHighlight}
              </span>
            </h1>

            <p className="text-base font-medium leading-relaxed text-[var(--ink-2)]">
              {en.hero.subtitle}
            </p>

            {/* Trust Stats Row */}
            <div className="grid grid-cols-3 gap-2.5 font-mono">
              <div className="nb-card min-w-0 p-3 bg-[var(--surface)]">
                <div className="text-[10px] font-bold uppercase text-[var(--ink-3)]">
                  Institutes
                </div>
                <div className="text-base sm:text-lg font-black tabular-nums truncate">
                  {totalInstitutes || 121}
                </div>
              </div>
              <div className="nb-card min-w-0 p-3 bg-[var(--surface)]">
                <div className="text-[10px] font-bold uppercase text-[var(--ink-3)]">
                  Years
                </div>
                <div className="text-base sm:text-lg font-black tabular-nums truncate">
                  {meta.years.length > 1
                    ? `${Math.min(...meta.years)}–${String(Math.max(...meta.years)).slice(-2)}`
                    : meta.years.length === 1
                      ? String(meta.years[0])
                      : "2026"}
                </div>
              </div>
              <div className="nb-card min-w-0 p-3 bg-[var(--surface)]">
                <div className="text-[10px] font-bold uppercase text-[var(--ink-3)]">
                  Stored
                </div>
                <div className="text-base sm:text-lg font-black truncate">0 PII</div>
              </div>
            </div>

            <div className="nb-card p-4 bg-[var(--surface-2)] flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-black uppercase tracking-wider">
                  {en.brand.freeBadge}
                </p>
                <p className="text-xs font-medium text-[var(--ink-2)]">
                  {en.hero.trustNote}
                </p>
                <Link
                  href="/about"
                  className="inline-block text-xs font-black underline underline-offset-4 pt-1"
                >
                  Read eligibility methodology →
                </Link>
              </div>
            </div>
          </div>

          {/* Right Predictor Form Column */}
          <div className="xl:col-span-7">
            <RankPredictorForm
              availableYears={meta.years}
              availableRounds={meta.rounds}
            />
          </div>
        </div>

        {/* Plain-Language Explainer Section */}
        <section aria-labelledby="explainer-heading" className="space-y-4">
          <div className="flex items-center gap-4">
            <h2
              id="explainer-heading"
              className="text-lg font-black uppercase tracking-tight shrink-0"
            >
              {en.explainer.title}
            </h2>
            <div className="h-[2px] flex-1 bg-[var(--ink)]" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <article className="nb-card p-5 space-y-2">
              <div className="h-8 w-8 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--mint)] text-[#141413] flex items-center justify-center">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-sm font-black uppercase">{en.explainer.orTitle}</h3>
              <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                {en.explainer.orBody}
              </p>
            </article>

            <article className="nb-card p-5 space-y-2">
              <div className="h-8 w-8 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--yellow)] text-[#141413] flex items-center justify-center">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-sm font-black uppercase">{en.explainer.roundTitle}</h3>
              <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                {en.explainer.roundBody}
              </p>
            </article>

            <article className="nb-card p-5 space-y-2">
              <div className="h-8 w-8 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--coral)] text-[#141413] flex items-center justify-center">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
              </div>
              <h3 className="text-sm font-black uppercase">{en.explainer.estimateTitle}</h3>
              <p className="text-xs leading-relaxed text-[var(--ink-2)]">
                {en.explainer.estimateBody}
              </p>
            </article>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
