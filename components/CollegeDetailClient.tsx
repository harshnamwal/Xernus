"use client";

import * as React from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ExternalLink, Globe, MapPin } from "lucide-react";
import { InstituteTypeBadge, QuotaBadge } from "@/components/BucketBadge";
import { DEGREE_LABELS, type DegreeType, type InstituteType, type QuotaType } from "@/lib/categories";
import { formatRank, sanitizeExternalUrl } from "@/lib/utils";

type ProgramItem = {
  id: string;
  name: string;
  branchCode: string | null;
  degree: DegreeType;
  durationYears: number | null;
};

type CutoffItem = {
  id: string;
  year: number;
  round: number;
  programId: string;
  quota: QuotaType;
  seatType: string;
  gender: "GN" | "F";
  openRank: number | null;
  closeRank: number | null;
  rankBasis: "JEE_MAIN_CRL" | "JEE_ADV_AIR";
  sourceFile: string;
  sourceSha256: string;
  sourceUrl: string;
};

type CollegeDetailProps = {
  institute: {
    id: string;
    name: string;
    shortName: string;
    type: InstituteType;
    state: string;
    city: string | null;
    website: string | null;
  };
  programs: ProgramItem[];
  cutoffs: CutoffItem[];
};

const CHART_COLORS = ["#6b82e8", "#6bc798", "#dd7468", "#f2c14e", "#ac9ed9", "#5cbec7"];

export function CollegeDetailClient({
  institute,
  programs,
  cutoffs,
}: CollegeDetailProps) {
  const years = React.useMemo(
    () => Array.from(new Set(cutoffs.map((c) => c.year))).sort((a, b) => b - a),
    [cutoffs]
  );
  const quotas = React.useMemo(
    () => Array.from(new Set(cutoffs.map((c) => c.quota))).sort(),
    [cutoffs]
  );
  const seatTypes = React.useMemo(
    () => Array.from(new Set(cutoffs.map((c) => c.seatType))).sort(),
    [cutoffs]
  );

  const [selectedYear, setSelectedYear] = React.useState<number>(years[0] ?? 2025);
  const [selectedQuota, setSelectedQuota] = React.useState<string>(quotas[0] ?? "AI");
  const [selectedSeatType, setSelectedSeatType] = React.useState<string>(
    seatTypes.includes("OPEN") ? "OPEN" : (seatTypes[0] ?? "OPEN")
  );
  const [selectedProgramId, setSelectedProgramId] = React.useState<string>("ALL");

  const programMap = React.useMemo(() => {
    const m = new Map<string, ProgramItem>();
    for (const p of programs) m.set(p.id, p);
    return m;
  }, [programs]);

  const filteredCutoffs = React.useMemo(() => {
    return cutoffs.filter((c) => {
      if (c.year !== selectedYear) return false;
      if (c.quota !== selectedQuota) return false;
      if (c.seatType !== selectedSeatType) return false;
      if (selectedProgramId !== "ALL" && c.programId !== selectedProgramId) return false;
      return true;
    });
  }, [cutoffs, selectedYear, selectedQuota, selectedSeatType, selectedProgramId]);

  // Build Recharts data: round 1..6 on X-axis, closing ranks of top 5 programs (or selected program)
  const { chartData, chartSeries } = React.useMemo(() => {
    const gnRows = filteredCutoffs.filter((c) => c.gender === "GN" && c.closeRank !== null);
    const chosenPrograms =
      selectedProgramId !== "ALL"
        ? programs.filter((p) => p.id === selectedProgramId)
        : programs
            .filter((p) => gnRows.some((r) => r.programId === p.id))
            .slice(0, 5);

    const rounds = Array.from(new Set(gnRows.map((r) => r.round))).sort((a, b) => a - b);
    const data = rounds.map((rnd) => {
      const point: Record<string, string | number | null> = { round: `Round ${rnd}` };
      for (const prog of chosenPrograms) {
        const match = gnRows.find((r) => r.programId === prog.id && r.round === rnd);
        const key = prog.branchCode || prog.name.slice(0, 18);
        point[key] = match?.closeRank ?? null;
      }
      return point;
    });
    const series = chosenPrograms.map((p) => p.branchCode || p.name.slice(0, 18));
    return { chartData: data, chartSeries: series };
  }, [filteredCutoffs, programs, selectedProgramId]);

  const safeWebsite = sanitizeExternalUrl(institute.website);

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="nb-card-lg bg-[var(--surface)] overflow-hidden">
        <div className="nb-stripe-yellow px-5 py-4 border-b-2 border-[var(--ink)] flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <InstituteTypeBadge type={institute.type} />
              <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[#141413]">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {institute.city ? `${institute.city}, ` : ""}
                {institute.state}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#141413]">
              {institute.name}
            </h1>
          </div>

          {safeWebsite ? (
            <a
              href={safeWebsite}
              target="_blank"
              rel="noopener noreferrer"
              className="nb-press inline-flex items-center gap-1.5 px-3 py-2 bg-[var(--surface)] text-[var(--ink)] text-xs font-black uppercase"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Official Site</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        <div className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
          <div className="p-3 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--paper)]">
            <div className="text-[var(--ink-3)] uppercase">Programs</div>
            <div className="text-lg font-black tabular-nums">{programs.length}</div>
          </div>
          <div className="p-3 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--paper)]">
            <div className="text-[var(--ink-3)] uppercase">Years Covered</div>
            <div className="text-lg font-black tabular-nums">{years.join(", ") || "—"}</div>
          </div>
          <div className="p-3 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--paper)]">
            <div className="text-[var(--ink-3)] uppercase">Quotas</div>
            <div className="text-lg font-black">{quotas.join(", ") || "—"}</div>
          </div>
          <div className="p-3 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--paper)]">
            <div className="text-[var(--ink-3)] uppercase">Total Rows</div>
            <div className="text-lg font-black tabular-nums">{cutoffs.length.toLocaleString("en-IN")}</div>
          </div>
        </div>
      </div>

      {/* Filters for Chart and Table */}
      <div className="nb-card bg-[var(--surface)] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div>
          <label htmlFor="detail-year" className="block font-mono text-[11px] font-black uppercase mb-1">
            Year
          </label>
          <select
            id="detail-year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="nb-field h-9 w-full px-2.5 text-xs font-bold font-mono"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="detail-quota" className="block font-mono text-[11px] font-black uppercase mb-1">
            Quota
          </label>
          <select
            id="detail-quota"
            value={selectedQuota}
            onChange={(e) => setSelectedQuota(e.target.value)}
            className="nb-field h-9 w-full px-2.5 text-xs font-bold font-mono"
          >
            {quotas.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="detail-seat" className="block font-mono text-[11px] font-black uppercase mb-1">
            Seat Type
          </label>
          <select
            id="detail-seat"
            value={selectedSeatType}
            onChange={(e) => setSelectedSeatType(e.target.value)}
            className="nb-field h-9 w-full px-2.5 text-xs font-bold font-mono"
          >
            {seatTypes.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="detail-program" className="block font-mono text-[11px] font-black uppercase mb-1">
            Program
          </label>
          <select
            id="detail-program"
            value={selectedProgramId}
            onChange={(e) => setSelectedProgramId(e.target.value)}
            className="nb-field h-9 w-full px-2.5 text-xs font-bold"
          >
            <option value="ALL">All Programs ({programs.length})</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.branchCode ? `[${p.branchCode}] ` : ""}
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Cutoff History Chart */}
      <section aria-labelledby="chart-heading" className="nb-card bg-[var(--surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="chart-heading" className="text-base font-black uppercase tracking-tight">
            Closing Rank Trajectory ({selectedYear} · {selectedQuota} · {selectedSeatType} · GN)
          </h2>
          <span className="font-mono text-xs text-[var(--ink-3)]">
            Lower rank = higher selectivity
          </span>
        </div>

        {chartData.length > 0 && chartSeries.length > 0 ? (
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line-soft)" />
                <XAxis dataKey="round" stroke="var(--ink)" fontSize={12} />
                <YAxis stroke="var(--ink)" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    border: "2px solid var(--ink)",
                    borderRadius: "6px",
                    color: "var(--ink)",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                {chartSeries.map((seriesKey, idx) => (
                  <Line
                    key={seriesKey}
                    type="monotone"
                    dataKey={seriesKey}
                    stroke={CHART_COLORS[idx % CHART_COLORS.length]}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="py-8 text-center text-sm text-[var(--ink-3)]">
            No Gender-Neutral closing ranks found for {selectedYear} · {selectedQuota} · {selectedSeatType}.
          </p>
        )}
      </section>

      {/* Programs List */}
      <section aria-labelledby="programs-heading" className="nb-card bg-[var(--surface)] p-5 space-y-3">
        <h2 id="programs-heading" className="text-base font-black uppercase tracking-tight">
          Academic Programs Offered ({programs.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {programs.map((p) => (
            <div
              key={p.id}
              className="p-3 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--field)] flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{p.name}</p>
                <p className="font-mono text-xs text-[var(--ink-3)]">
                  {DEGREE_LABELS[p.degree]}
                  {p.durationYears ? ` · ${p.durationYears} Years` : ""}
                </p>
              </div>
              {p.branchCode ? (
                <span className="px-2 py-0.5 rounded-[4px] border-2 border-[var(--ink)] bg-[var(--yellow)] text-[#141413] font-mono text-xs font-black shrink-0">
                  {p.branchCode}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Raw Cutoff Table with Source Attribution */}
      <section aria-labelledby="raw-table-heading" className="nb-card bg-[var(--surface)] overflow-hidden">
        <div className="px-5 py-3.5 bg-[var(--surface-2)] border-b-2 border-[var(--ink)] flex flex-wrap items-center justify-between gap-2">
          <h2 id="raw-table-heading" className="text-base font-black uppercase tracking-tight">
            Official Cutoff Rows ({filteredCutoffs.length})
          </h2>
          <span className="font-mono text-xs text-[var(--ink-3)]">
            Attributed to official JoSAA sources
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-[var(--paper-2)] border-b-2 border-[var(--ink)] font-mono text-[11px] font-black uppercase">
              <tr>
                <th scope="col" className="px-3 py-2.5">Program</th>
                <th scope="col" className="px-3 py-2.5">Round</th>
                <th scope="col" className="px-3 py-2.5">Quota</th>
                <th scope="col" className="px-3 py-2.5">Seat Type</th>
                <th scope="col" className="px-3 py-2.5">Gender</th>
                <th scope="col" className="px-3 py-2.5">Open Rank</th>
                <th scope="col" className="px-3 py-2.5">Close Rank</th>
                <th scope="col" className="px-3 py-2.5">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line-soft)] text-sm">
              {filteredCutoffs.map((c) => {
                const prog = programMap.get(c.programId);
                const srcUrl = sanitizeExternalUrl(c.sourceUrl);
                return (
                  <tr key={c.id} className="hover:bg-[var(--hover)]">
                    <td className="px-3 py-2 font-semibold">{prog?.name ?? c.programId}</td>
                    <td className="px-3 py-2 font-mono text-xs font-bold">R{c.round}</td>
                    <td className="px-3 py-2"><QuotaBadge quota={c.quota} /></td>
                    <td className="px-3 py-2 font-mono text-xs font-bold">{c.seatType}</td>
                    <td className="px-3 py-2 font-mono text-xs">{c.gender}</td>
                    <td className="px-3 py-2 font-mono text-xs tabular-nums">{formatRank(c.openRank)}</td>
                    <td className="px-3 py-2 font-mono text-sm font-black tabular-nums">{formatRank(c.closeRank)}</td>
                    <td className="px-3 py-2 font-mono text-xs">
                      {srcUrl ? (
                        <a
                          href={srcUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 underline hover:opacity-80"
                          title={`SHA-256: ${c.sourceSha256}`}
                        >
                          <span>{c.sourceFile.split("/").pop()}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : (
                        <span>{c.sourceFile.split("/").pop()}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredCutoffs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-[var(--ink-3)]">
                    No cutoff rows match this Year / Quota / Seat Type selection.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
