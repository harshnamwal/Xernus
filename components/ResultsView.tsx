"use client";

import * as React from "react";
import Link from "next/link";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertTriangle,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  Printer,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  BucketBadge,
  InstituteTypeBadge,
  QuotaBadge,
} from "@/components/BucketBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DEGREE_LABELS, type DegreeType } from "@/lib/categories";
import type { BucketType, Match } from "@/lib/eligibility";
import { cn, formatRank } from "@/lib/utils";
import en from "@/messages/en.json";

type ResultsViewProps = {
  matches: Match[];
  totalMatches: number;
  year: number;
  round: number | "ALL";
  lastUpdated: string;
  inputSummary: {
    exam: string;
    rank: number;
    category: string;
    pwd: boolean;
    gender: string;
    domicileState: string;
  };
};

function sanitizeCsvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? "" : String(val);
  // Neutralize spreadsheet formula prefixes (=, +, -, @)
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportMatchesToCsv(matches: Match[], year: number, round: number | "ALL"): void {
  const headers = [
    "Bucket",
    "Institute",
    "Institute Type",
    "State",
    "City",
    "Program",
    "Branch Code",
    "Degree",
    "Quota",
    "Seat Type",
    "Gender",
    "Opening Rank",
    "Closing Rank",
    "Round",
    "Year",
    "Source File",
    "Source SHA256",
  ];
  const rows = matches.map((m) =>
    [
      m.bucket,
      m.institute.name,
      m.institute.type,
      m.institute.state,
      m.institute.city ?? "",
      m.program.name,
      m.program.branchCode ?? "",
      m.program.degree,
      m.quota,
      m.seatType,
      m.gender,
      m.openRank ?? "",
      m.closeRank ?? "",
      m.round,
      m.year,
      m.source.file,
      m.source.sha256,
    ]
      .map(sanitizeCsvCell)
      .join(",")
  );
  const csv = [headers.map(sanitizeCsvCell).join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `josaa-eligible-${year}-r${round}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function BucketSectionTable({
  bucket,
  rows,
  defaultOpen,
}: {
  bucket: BucketType;
  rows: Match[];
  defaultOpen: boolean;
}) {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  const columns = React.useMemo<ColumnDef<Match>[]>(
    () => [
      {
        id: "institute",
        accessorFn: (r) => r.institute.shortName,
        header: "Institute",
        cell: ({ row }) => {
          const inst = row.original.institute;
          return (
            <div className="min-w-[135px] max-w-[175px]">
              <Link
                href={`/colleges/${inst.id}`}
                className="font-bold text-xs sm:text-sm leading-snug hover:underline decoration-2 underline-offset-2 block"
              >
                {inst.shortName}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-[var(--ink-3)]">
                <InstituteTypeBadge type={inst.type} />
                <span className="truncate max-w-[95px]">{inst.state}</span>
              </div>
            </div>
          );
        },
      },
      {
        id: "program",
        accessorFn: (r) => r.program.name,
        header: "Program",
        cell: ({ row }) => {
          const p = row.original.program;
          return (
            <div className="min-w-[150px] max-w-[215px]">
              <div className="font-semibold text-xs sm:text-sm leading-snug">{p.name}</div>
              <div className="mt-0.5 font-mono text-[10px] text-[var(--ink-3)]">
                {p.branchCode ? `${p.branchCode} · ` : ""}
                {DEGREE_LABELS[p.degree]}
                {p.durationYears ? ` (${p.durationYears}y)` : ""}
              </div>
            </div>
          );
        },
      },
      {
        id: "quota",
        accessorKey: "quota",
        header: "Quota",
        cell: ({ row }) => <QuotaBadge quota={row.original.quota} />,
      },
      {
        id: "seatType",
        accessorKey: "seatType",
        header: "Seat",
        cell: ({ row }) => (
          <span className="font-mono text-[11px] font-bold whitespace-nowrap">
            {row.original.seatType}
          </span>
        ),
      },
      {
        id: "gender",
        accessorKey: "gender",
        header: "Sex",
        cell: ({ row }) => (
          <span className="font-mono text-[11px] font-bold">{row.original.gender}</span>
        ),
      },
      {
        id: "openRank",
        accessorFn: (r) => r.openRank ?? Number.MAX_SAFE_INTEGER,
        header: "Open",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-bold tabular-nums whitespace-nowrap">
            {formatRank(row.original.openRank)}
          </span>
        ),
      },
      {
        id: "closeRank",
        accessorFn: (r) => r.closeRank ?? Number.MAX_SAFE_INTEGER,
        header: "Close",
        cell: ({ row }) => (
          <span className="font-mono text-xs sm:text-sm font-black tabular-nums whitespace-nowrap">
            {formatRank(row.original.closeRank)}
          </span>
        ),
      },
      {
        id: "round",
        accessorKey: "round",
        header: "Round",
        cell: ({ row }) => (
          <div className="font-mono text-[11px] max-w-[92px]">
            <span className="font-bold">R{row.original.round}</span>
            {row.original.trend && row.original.trend.length > 1 ? (
              <div className="text-[10px] text-[var(--ink-3)] leading-tight">
                {row.original.trend
                  .map((t) => `R${t.round}:${t.closeRank ?? "—"}`)
                  .slice(0, 2)
                  .join(" ")}
                {row.original.trend.length > 2 ? "…" : ""}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: "bucket",
        accessorKey: "bucket",
        header: "Bucket",
        cell: ({ row }) => <BucketBadge bucket={row.original.bucket} />,
      },
    ],
    []
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const tableRows = table.getRowModel().rows;
  const shouldVirtualize = tableRows.length > 200;

  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 68,
    overscan: 12,
    enabled: shouldVirtualize,
  });

  const meta = en.buckets[bucket];

  return (
    <section
      aria-labelledby={`bucket-heading-${bucket}`}
      className="nb-card bg-[var(--surface)] overflow-hidden"
    >
      <button
        type="button"
        id={`bucket-heading-${bucket}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
        className="w-full px-4 sm:px-5 py-3.5 bg-[var(--surface-2)] border-b-2 border-[var(--ink)] flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="flex items-center gap-3">
          {isOpen ? (
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <BucketBadge bucket={bucket} />
          <span className="font-mono text-sm font-black tabular-nums">
            {rows.length} {rows.length === 1 ? "option" : "options"}
          </span>
        </div>
        <span className="text-xs font-semibold text-[var(--ink-2)]">
          {meta.description}
        </span>
      </button>

      {isOpen ? (
        <div>
          {bucket === "REACH" && rows.length > 0 ? (
            <div
              role="note"
              className="px-4 sm:px-5 py-2.5 bg-[var(--reach-bg)] text-[var(--reach-fg)] border-b-2 border-[var(--ink)] text-xs font-bold flex items-center gap-2"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Caution: Closing ranks rise in later rounds and can move in either
                direction year to year. Keep safer options higher on your JoSAA preference list.
              </span>
            </div>
          ) : null}

          {rows.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm font-semibold text-[var(--ink-3)]">
              No programs matched in the {meta.label} band for your current filters.
            </p>
          ) : (
            <>
              {/* Desktop / Tablet Table (hidden below 640px) */}
              <div
                ref={scrollContainerRef}
                className={cn(
                  "hidden sm:block overflow-x-auto",
                  shouldVirtualize && "max-h-[560px] overflow-y-auto"
                )}
              >
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 bg-[var(--paper-2)] border-b-2 border-[var(--ink)]">
                    {table.getHeaderGroups().map((hg) => (
                      <tr key={hg.id}>
                        {hg.headers.map((header) => (
                          <th
                            key={header.id}
                            scope="col"
                            className="px-2 py-2 font-mono text-[10px] font-black uppercase tracking-wider text-[var(--ink)] whitespace-nowrap"
                          >
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                            >
                              <span>
                                {flexRender(
                                  header.column.columnDef.header,
                                  header.getContext()
                                )}
                              </span>
                              <ArrowUpDown className="h-3 w-3 opacity-60" aria-hidden="true" />
                            </button>
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-[var(--line-soft)]">
                    {shouldVirtualize ? (
                      <>
                        {rowVirtualizer.getVirtualItems().length > 0 &&
                        rowVirtualizer.getVirtualItems()[0]!.start > 0 ? (
                          <tr
                            aria-hidden="true"
                            style={{ height: `${rowVirtualizer.getVirtualItems()[0]!.start}px` }}
                          >
                            <td colSpan={columns.length} />
                          </tr>
                        ) : null}
                        {rowVirtualizer.getVirtualItems().map((vRow) => {
                          const row = tableRows[vRow.index]!;
                          return (
                            <tr
                              key={row.id}
                              className="hover:bg-[var(--hover)] transition-colors"
                            >
                              {row.getVisibleCells().map((cell) => (
                                <td key={cell.id} className="px-2 py-2 align-top text-xs sm:text-sm">
                                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                        {rowVirtualizer.getVirtualItems().length > 0 ? (
                          <tr
                            aria-hidden="true"
                            style={{
                              height: `${
                                rowVirtualizer.getTotalSize() -
                                rowVirtualizer.getVirtualItems()[
                                  rowVirtualizer.getVirtualItems().length - 1
                                ]!.end
                              }px`,
                            }}
                          >
                            <td colSpan={columns.length} />
                          </tr>
                        ) : null}
                      </>
                    ) : (
                      tableRows.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-[var(--hover)] transition-colors"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-2 py-2 align-top text-xs sm:text-sm">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards (< 640px) */}
              <div className="sm:hidden p-3 space-y-3" data-testid={`mobile-cards-${bucket}`}>
                {tableRows.slice(0, 150).map((row) => {
                  const m = row.original;
                  return (
                    <article
                      key={row.id}
                      className="rounded-[8px] border-2 border-[var(--ink)] bg-[var(--field)] p-3.5 shadow-[3px_3px_0_var(--shadow-color)] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/colleges/${m.institute.id}`}
                            className="text-sm font-black hover:underline block"
                          >
                            {m.institute.shortName}
                          </Link>
                          <p className="text-xs text-[var(--ink-3)]">
                            {m.institute.state}
                          </p>
                        </div>
                        <BucketBadge bucket={m.bucket} />
                      </div>
                      <p className="text-sm font-bold leading-snug">{m.program.name}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <InstituteTypeBadge type={m.institute.type} />
                        <QuotaBadge quota={m.quota} />
                        <span className="inline-flex items-center px-2 py-0.5 rounded-[4px] border border-[var(--ink)] font-mono text-[11px] font-bold">
                          {m.seatType} · {m.gender}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--line-soft)] font-mono text-xs">
                        <div>
                          <div className="text-[10px] text-[var(--ink-3)] uppercase">Open</div>
                          <div className="font-bold tabular-nums">{formatRank(m.openRank)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--ink-3)] uppercase">Close</div>
                          <div className="font-black tabular-nums">{formatRank(m.closeRank)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--ink-3)] uppercase">Round</div>
                          <div className="font-bold">R{m.round}</div>
                        </div>
                      </div>
                    </article>
                  );
                })}
                {tableRows.length > 150 ? (
                  <p className="text-center font-mono text-xs text-[var(--ink-3)] py-2">
                    Showing first 150 cards on mobile. Narrow filters or export CSV for all{" "}
                    {tableRows.length} rows.
                  </p>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}

export function ResultsView({
  matches,
  totalMatches,
  year,
  round,
  lastUpdated,
  inputSummary,
}: ResultsViewProps) {
  const [searchText, setSearchText] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("ALL");
  const [stateFilter, setStateFilter] = React.useState("ALL");
  const [quotaFilter, setQuotaFilter] = React.useState("ALL");
  const [degreeFilter, setDegreeFilter] = React.useState("ALL");
  const [branchFilter, setBranchFilter] = React.useState("ALL");

  const availableStates = React.useMemo(
    () => Array.from(new Set(matches.map((m) => m.institute.state))).sort(),
    [matches]
  );
  const availableQuotas = React.useMemo(
    () => Array.from(new Set(matches.map((m) => m.quota))).sort(),
    [matches]
  );
  const availableDegrees = React.useMemo(
    () => Array.from(new Set(matches.map((m) => m.program.degree))).sort(),
    [matches]
  );
  const availableBranches = React.useMemo(
    () =>
      Array.from(
        new Set(matches.map((m) => m.program.branchCode).filter((b): b is string => Boolean(b)))
      ).sort(),
    [matches]
  );

  const filtered = React.useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return matches.filter((m) => {
      if (typeFilter !== "ALL" && m.institute.type !== typeFilter) return false;
      if (stateFilter !== "ALL" && m.institute.state !== stateFilter) return false;
      if (quotaFilter !== "ALL" && m.quota !== quotaFilter) return false;
      if (degreeFilter !== "ALL" && m.program.degree !== degreeFilter) return false;
      if (branchFilter !== "ALL" && m.program.branchCode !== branchFilter) return false;
      if (q) {
        const hay = `${m.institute.name} ${m.institute.shortName} ${m.institute.state} ${m.program.name} ${m.program.branchCode ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, searchText, typeFilter, stateFilter, quotaFilter, degreeFilter, branchFilter]);

  const byBucket = React.useMemo(() => {
    const grouped: Record<BucketType, Match[]> = {
      LIKELY: [],
      POSSIBLE: [],
      REACH: [],
    };
    for (const m of filtered) {
      grouped[m.bucket].push(m);
    }
    return grouped;
  }, [filtered]);

  const resetFilters = () => {
    setSearchText("");
    setTypeFilter("ALL");
    setStateFilter("ALL");
    setQuotaFilter("ALL");
    setDegreeFilter("ALL");
    setBranchFilter("ALL");
  };

  return (
    <div className="space-y-6">
      {/* Summary Header Card */}
      <div className="nb-card-lg bg-[var(--surface)] overflow-hidden">
        <div className="nb-stripe-yellow px-5 py-3.5 border-b-2 border-[var(--ink)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-[11px] font-black uppercase tracking-wider text-[#141413]">
              JoSAA {year} · {round === "ALL" ? "All Rounds (Earliest Eligible)" : `Round ${round}`}
            </p>
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#141413]">
              Eligible College & Program Matches
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => exportMatchesToCsv(filtered, year, round)}
              disabled={filtered.length === 0}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print View</span>
            </Button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold">
              <span className="px-2.5 py-1 rounded-[4px] border-2 border-[var(--ink)] bg-[var(--paper)]">
                {inputSummary.exam === "JEE_ADVANCED" ? "JEE Advanced AIR" : "JEE Main CRL"}:{" "}
                {formatRank(inputSummary.rank)}
              </span>
              <span className="px-2.5 py-1 rounded-[4px] border-2 border-[var(--ink)] bg-[var(--paper)]">
                {inputSummary.category}
                {inputSummary.pwd ? "-PwD" : ""}
              </span>
              <span className="px-2.5 py-1 rounded-[4px] border-2 border-[var(--ink)] bg-[var(--paper)]">
                {inputSummary.gender}
              </span>
              <span className="px-2.5 py-1 rounded-[4px] border-2 border-[var(--ink)] bg-[var(--paper)]">
                Domicile: {inputSummary.domicileState}
              </span>
            </div>

            <span className="font-mono text-xs text-[var(--ink-3)]">
              Data last updated: {lastUpdated}
            </span>
          </div>

          <div
            role="note"
            className="rounded-[6px] border border-[var(--line-mid)] bg-[var(--surface-2)] px-3 py-2 text-xs font-semibold text-[var(--ink-2)]"
          >
            {en.disclaimer.banner}
          </div>

          {totalMatches > matches.length ? (
            <p className="font-mono text-xs font-bold text-[var(--ink-2)]">
              Showing top {matches.length} of {totalMatches} matching options (ordered by bucket and selectivity).
            </p>
          ) : null}
        </div>
      </div>

      {/* Client-side Filter Bar */}
      <div className="nb-card bg-[var(--surface)] p-4 space-y-3 no-print">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Filter Results ({filtered.length} shown)</span>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-xs font-bold hover:underline cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Clear filters</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search
              className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Search institute or program"
              placeholder="Search institute, branch, state..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="pl-8 h-9 text-xs"
            />
          </div>

          <select
            aria-label="Filter by institute type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="nb-field h-9 px-2.5 text-xs font-bold"
          >
            <option value="ALL">All Types</option>
            <option value="IIT">IIT</option>
            <option value="NIT">NIT</option>
            <option value="IIIT">IIIT</option>
            <option value="GFTI">GFTI</option>
          </select>

          <select
            aria-label="Filter by institute state"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="nb-field h-9 px-2.5 text-xs font-bold"
          >
            <option value="ALL">All States</option>
            {availableStates.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by quota"
            value={quotaFilter}
            onChange={(e) => setQuotaFilter(e.target.value)}
            className="nb-field h-9 px-2.5 text-xs font-bold"
          >
            <option value="ALL">All Quotas</option>
            {availableQuotas.map((q) => (
              <option key={q} value={q}>
                {q}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by branch code"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="nb-field h-9 px-2.5 text-xs font-bold"
          >
            <option value="ALL">All Branches</option>
            {availableBranches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        {availableDegrees.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="font-mono text-[11px] font-bold text-[var(--ink-3)] mr-1">
              Degree:
            </span>
            <button
              type="button"
              onClick={() => setDegreeFilter("ALL")}
              className={cn(
                "px-2 py-0.5 rounded-[4px] border border-[var(--ink)] text-[11px] font-bold cursor-pointer",
                degreeFilter === "ALL" ? "bg-[var(--ink)] text-[var(--paper)]" : "bg-[var(--field)]"
              )}
            >
              All
            </button>
            {availableDegrees.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDegreeFilter(d)}
                className={cn(
                  "px-2 py-0.5 rounded-[4px] border border-[var(--ink)] text-[11px] font-bold cursor-pointer",
                  degreeFilter === d ? "bg-[var(--yellow)] text-[#141413]" : "bg-[var(--field)]"
                )}
              >
                {DEGREE_LABELS[d as DegreeType] ?? d}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Three Collapsible Bucket Sections */}
      <div className="space-y-5">
        <BucketSectionTable bucket="LIKELY" rows={byBucket.LIKELY} defaultOpen={true} />
        <BucketSectionTable bucket="POSSIBLE" rows={byBucket.POSSIBLE} defaultOpen={true} />
        <BucketSectionTable bucket="REACH" rows={byBucket.REACH} defaultOpen={true} />
      </div>
    </div>
  );
}
