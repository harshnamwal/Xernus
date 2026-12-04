import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { getShellMeta } from "@/lib/server-meta";
import en from "@/messages/en.json";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About & Methodology",
  description:
    "How JoSAA Finder sources official Opening & Closing Rank data, evaluates eligibility rules, and explains known counselling limitations.",
};

export default async function AboutPage() {
  const meta = await getShellMeta();

  return (
    <AppShell
      pageTitle="Methodology & About"
      institutes={meta.institutes}
      typeCounts={meta.typeCounts}
      lastUpdatedLabel={meta.lastUpdatedFormatted}
    >
      <div className="space-y-6">
        <Link
          href="/"
          className="nb-press inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface)] text-xs font-black uppercase"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Rank Predictor</span>
        </Link>

        <div className="nb-card-lg bg-[var(--surface)] overflow-hidden">
          <div className="nb-stripe-yellow px-6 py-5 border-b-2 border-[var(--ink)]">
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#141413]">
              {en.about.title}
            </h1>
            <p className="mt-1 text-sm font-semibold text-[#141413]">
              {en.about.subtitle}
            </p>
          </div>

          <div className="p-6 space-y-6 text-sm leading-relaxed text-[var(--ink-2)]">
            <section className="space-y-2">
              <h2 className="text-base font-black uppercase text-[var(--ink)]">
                1. Official Data Source & Provenance
              </h2>
              <p>
                All Opening Rank (OR) and Closing Rank (CR) cutoffs are ingested directly from
                the official{" "}
                <a
                  href="https://josaa.nic.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold underline inline-flex items-center gap-1 text-[var(--ink)]"
                >
                  <span>Joint Seat Allocation Authority (JoSAA)</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>{" "}
                portal across published years and rounds (Rounds 1–6). Every row retains its
                source file name, SHA-256 digest, and official URL. Latest snapshot loaded:{" "}
                <span className="font-mono font-bold text-[var(--ink)]">
                  {meta.lastUpdatedFormatted}
                </span>{" "}
                ({meta.rowCount.toLocaleString("en-IN")} cutoff rows).
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-black uppercase text-[var(--ink)]">
                2. Eligibility Matching Rules
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong>Exam & Rank Basis:</strong> JEE Main Common Rank List (CRL) matches
                  NIT, IIIT, and GFTI programs. JEE Advanced All India Rank (AIR) matches IIT
                  programs.
                </li>
                <li>
                  <strong>Seat-Type Matching:</strong> Candidates in EWS, OBC-NCL, SC, or ST are
                  evaluated against their category seats as well as OPEN seats. PwD candidates
                  are matched strictly against corresponding <code>-PwD</code> seat types.
                </li>
                <li>
                  <strong>Gender Pool:</strong> Female candidates match both Gender-Neutral (
                  <code>GN</code>) and Female-only supernumerary (<code>F</code>) seats. Male and
                  Other candidates match <code>GN</code> seats only.
                </li>
                <li>
                  <strong>Home State vs. Other State Quota:</strong> <code>HS</code> applies when
                  your domicile state matches the institute&apos;s state; <code>OS</code> applies
                  when they differ; <code>AI</code> applies to all candidates. Where both{" "}
                  <code>HS</code> and <code>AI</code> exist for a program, both are displayed
                  separately without merging.
                </li>
                <li>
                  <strong>Bucketing:</strong>{" "}
                  <span className="font-bold text-[var(--ink)]">Likely</span> (rank ≤ Opening
                  Rank), <span className="font-bold text-[var(--ink)]">Possible</span> (Opening
                  Rank &lt; rank ≤ Closing Rank), and{" "}
                  <span className="font-bold text-[var(--ink)]">Reach</span> (Closing Rank &lt;
                  rank ≤ 1.05 × Closing Rank).
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-black uppercase text-[var(--ink)]">
                3. Known Limitations
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Past Opening and Closing Ranks do not guarantee future admission; seat
                  matrices, institute participation, new branches, and applicant demand change
                  every year.
                </li>
                <li>
                  Note on Category Ranks vs CRL: JoSAA publishes OPEN cutoffs on CRL/AIR and
                  reserved-category cutoffs (OBC-NCL, EWS, SC, ST, PwD) on Category Rank lists.
                </li>
                <li>
                  CSAB Special Rounds for vacant NIT+ seats after JoSAA Round 6 are separate from
                  JoSAA main rounds.
                </li>
                <li>
                  No user rank, category, gender, or domicile state is persisted or logged on our
                  servers.
                </li>
              </ul>
            </section>

            <div
              role="note"
              className="rounded-[8px] border-2 border-[var(--ink)] bg-[var(--reach-bg)] text-[var(--reach-fg)] p-4 flex items-start gap-3"
            >
              <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-black uppercase text-xs tracking-wider">
                  Official Non-Affiliation Disclaimer
                </p>
                <p className="text-xs font-semibold">
                  {en.disclaimer.banner} This independent student tool is not affiliated with
                  JoSAA, CSAB, NTA, NIC, or any participating IIT, NIT, IIIT, or GFTI.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
