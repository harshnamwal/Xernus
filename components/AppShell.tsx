"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  BookOpen,
  Building2,
  Compass,
  ExternalLink,
  Home,
  Info,
  Moon,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ThemeProvider";
import { InstituteTypeBadge } from "@/components/BucketBadge";
import { cn } from "@/lib/utils";
import type { InstituteType } from "@/lib/categories";
import en from "@/messages/en.json";

export type NavInstitute = {
  id: string;
  name: string;
  shortName: string;
  type: InstituteType;
  state: string;
  city: string | null;
};

type AppShellProps = {
  children: React.ReactNode;
  pageTitle?: string;
  institutes?: NavInstitute[];
  typeCounts?: Record<InstituteType, number>;
  lastUpdatedLabel?: string;
};

export function AppShell({
  children,
  pageTitle = "Rank Predictor",
  institutes = [],
  typeCounts = { IIT: 23, NIT: 32, IIIT: 26, GFTI: 40 },
  lastUpdatedLabel,
}: AppShellProps) {
  const pathname = usePathname();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredInstitutes = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return institutes.slice(0, 12);
    return institutes
      .filter(
        (i) =>
          i.name.toLowerCase().includes(q) ||
          i.shortName.toLowerCase().includes(q) ||
          i.state.toLowerCase().includes(q) ||
          i.type.toLowerCase().includes(q) ||
          (i.city ?? "").toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [institutes, query]);

  const navLinks = [
    { href: "/", label: en.nav.home, icon: Home },
    { href: "/results", label: en.nav.results, icon: Compass },
    { href: "/about", label: en.nav.about, icon: BookOpen },
  ];

  const categoryRows: {
    type: InstituteType;
    label: string;
    colorClass: string;
  }[] = [
    { type: "IIT", label: "IITs (JEE Adv)", colorClass: "bg-[var(--blue)]" },
    { type: "NIT", label: "NITs & IIEST", colorClass: "bg-[var(--mint)]" },
    { type: "IIIT", label: "IIITs", colorClass: "bg-[var(--lavender)]" },
    { type: "GFTI", label: "GFTIs", colorClass: "bg-[var(--coral)]" },
  ];

  return (
    <div className="min-h-screen flex bg-[var(--paper)] text-[var(--ink)]">
      {/* Desktop Fixed Sidebar (Jellykit-inspired 248px Swiss-grid nav) */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:w-[248px] lg:shrink-0 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-[var(--paper-2)] border-r-2 border-[var(--ink)] z-30"
      >
        {/* Brand Header */}
        <div className="h-[56px] px-4 flex items-center justify-between border-b-2 border-[var(--ink)]">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-black uppercase tracking-tight text-base"
          >
            <span
              className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[5px] border-2 border-[var(--ink)] bg-[var(--surface)] shadow-[2px_2px_0_var(--shadow-color)]"
              aria-hidden="true"
            >
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--blue)]" />
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--coral)]" />
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--mint)]" />
              <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--yellow)]" />
            </span>
            <span>JOSAA FINDER</span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {/* Search Trigger */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="nb-press w-full h-10 px-3 bg-[var(--surface)] flex items-center justify-between text-xs font-semibold text-[var(--ink-2)] hover:bg-[var(--hover)] cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Search colleges</span>
            </span>
            <span className="flex items-center gap-0.5 shrink-0">
              <kbd className="nb-kbd">⌘</kbd>
              <kbd className="nb-kbd">K</kbd>
            </span>
          </button>

          {/* Main Nav */}
          <nav className="space-y-1.5" aria-label="Main sections">
            {navLinks.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-[6px] text-sm font-bold transition-colors border-2",
                    active
                      ? "bg-[var(--ink)] text-[var(--paper)] border-[var(--ink)] shadow-[2px_2px_0_var(--shadow-color)]"
                      : "border-transparent text-[var(--ink)] hover:bg-[var(--hover)]"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Institute Directory Quick Filter */}
          <div className="pt-2 border-t border-[var(--line-soft)]">
            <p className="px-2 pb-2 font-mono text-[10px] font-black uppercase tracking-[0.12em] text-[var(--ink-3)]">
              Participating Institutes
            </p>
            <div className="space-y-1">
              {categoryRows.map((cat) => (
                <button
                  key={cat.type}
                  type="button"
                  onClick={() => {
                    setQuery(cat.type);
                    setSearchOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-[6px] text-sm font-semibold hover:bg-[var(--hover)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "h-6 w-6 rounded-[5px] border-2 border-[var(--ink)] flex items-center justify-center text-[10px] font-black text-[#141413]",
                        cat.colorClass
                      )}
                      aria-hidden="true"
                    >
                      <Building2 className="h-3.5 w-3.5" />
                    </span>
                    <span>{cat.label}</span>
                  </span>
                  <span className="font-mono text-xs font-bold text-[var(--ink-3)] tabular-nums">
                    {typeCounts[cat.type] ?? 0}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Sidebar Footer CTA */}
        <div className="p-3 border-t-2 border-[var(--ink)] space-y-2 bg-[var(--paper-2)]">
          <a
            href="https://josaa.nic.in"
            target="_blank"
            rel="noopener noreferrer"
            className="nb-press flex items-center justify-between px-3 py-2 bg-[var(--yellow)] text-[#141413] text-xs font-black uppercase tracking-wide"
          >
            <span>Verify on josaa.nic.in</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
          {lastUpdatedLabel ? (
            <p className="px-1 font-mono text-[10px] text-[var(--ink-3)]">
              Snapshot: {lastUpdatedLabel}
            </p>
          ) : null}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[248px]">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-20 h-[56px] bg-[var(--paper)]/95 backdrop-blur-sm border-b-2 border-[var(--ink)] px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/"
              className="lg:hidden flex items-center gap-2 font-black uppercase text-sm tracking-tight shrink-0"
              aria-label="JoSAA Finder Home"
            >
              <span
                className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[4px] border-2 border-[var(--ink)] bg-[var(--surface)]"
                aria-hidden="true"
              >
                <span className="h-2 w-2 bg-[var(--blue)]" />
                <span className="h-2 w-2 bg-[var(--coral)]" />
                <span className="h-2 w-2 bg-[var(--mint)]" />
                <span className="h-2 w-2 bg-[var(--yellow)]" />
              </span>
              <span>JOSAA</span>
            </Link>
            <span className="hidden lg:inline-block font-mono text-xs font-black uppercase tracking-[0.12em] text-[var(--ink-2)] truncate">
              {pageTitle}
            </span>
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-[var(--ink-3)] pl-2 border-l border-[var(--line-mid)]">
              <kbd className="nb-kbd">⌘</kbd>
              <kbd className="nb-kbd">K</kbd>
              <span>jump to college</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <span className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border-2 border-[var(--ink)] bg-[var(--mint)] px-2 sm:px-2.5 font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-[#141413] shadow-[2px_2px_0_var(--shadow-color)]">
              <span
                className="h-2 w-2 rounded-full bg-[#141413]"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">OFFICIAL DATA</span>
              <span className="sm:hidden">OFFICIAL</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
              className="nb-press h-8 w-8 sm:h-9 sm:w-9 bg-[var(--surface)] flex items-center justify-center cursor-pointer"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <Link
              href="/about"
              aria-label="Methodology and Disclaimer"
              className="nb-press h-8 w-8 sm:h-9 sm:w-auto sm:px-3 bg-[var(--surface)] flex items-center justify-center gap-1.5 text-xs font-bold"
            >
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">About</span>
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 nb-grid-paper px-3 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          <div className="max-w-6xl mx-auto">{children}</div>
        </main>

        {/* Every-Page Disclaimer Footer */}
        <footer className="border-t-2 border-[var(--ink)] bg-[var(--paper-2)] px-4 sm:px-8 py-6 pb-24 lg:pb-8">
          <div className="max-w-6xl mx-auto space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="font-black uppercase tracking-tight text-lg">
                  JOSAA FINDER.
                </span>
                <span className="text-xs font-semibold text-[var(--ink-3)]">
                  Free · No Login · Zero Personal Data Stored
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold uppercase tracking-wider">
                <Link href="/" className="hover:underline">
                  Predictor
                </Link>
                <Link href="/results" className="hover:underline">
                  Results
                </Link>
                <Link href="/about" className="hover:underline">
                  Methodology
                </Link>
                <a
                  href="https://josaa.nic.in"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <span>josaa.nic.in</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div
              role="note"
              className="rounded-[6px] border-2 border-[var(--ink)] bg-[var(--surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink-2)] flex items-start gap-2"
            >
              <Sparkles className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{en.disclaimer.banner}</p>
            </div>
          </div>
        </footer>
      </div>

      {/* Mobile Fixed 5-Item Bottom Nav Bar (inspired by Jellykit mobile shell) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-[var(--paper-2)] border-t-2 border-[var(--ink)] px-2 flex items-center justify-around no-print"
      >
        <Link
          href="/"
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] font-bold",
            pathname === "/" ? "underline decoration-2 underline-offset-4" : "text-[var(--ink-2)]"
          )}
        >
          <Home className="h-4 w-4" aria-hidden="true" />
          <span>Home</span>
        </Link>
        <Link
          href="/results"
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] font-bold",
            pathname.startsWith("/results")
              ? "underline decoration-2 underline-offset-4"
              : "text-[var(--ink-2)]"
          )}
        >
          <Compass className="h-4 w-4" aria-hidden="true" />
          <span>Results</span>
        </Link>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search colleges"
          className="nb-press h-11 w-11 bg-[var(--yellow)] text-[#141413] flex items-center justify-center cursor-pointer"
        >
          <Search className="h-5 w-5" aria-hidden="true" />
        </button>
        <Link
          href="/about"
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] font-bold",
            pathname.startsWith("/about")
              ? "underline decoration-2 underline-offset-4"
              : "text-[var(--ink-2)]"
          )}
        >
          <BookOpen className="h-4 w-4" aria-hidden="true" />
          <span>About</span>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] font-bold text-[var(--ink-2)] cursor-pointer"
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Theme</span>
        </button>
      </nav>

      {/* Command Palette Search Modal (Jellykit ⌘K modal) */}
      <DialogPrimitive.Root open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
          <DialogPrimitive.Content
            aria-label="Search participating institutes"
            className="fixed left-1/2 top-[12%] z-50 w-[94vw] max-w-xl -translate-x-1/2 nb-card-lg bg-[var(--surface)] overflow-hidden"
          >
            <DialogPrimitive.Title className="sr-only">
              Search IIT, NIT, IIIT, and GFTI institutes
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">
              Filter and jump to any participating JoSAA college detail page.
            </DialogPrimitive.Description>
            <div className="flex items-center gap-2.5 px-4 py-3 border-b-2 border-[var(--ink)] bg-[var(--field)]">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-3)]" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search IIT, NIT, IIIT, GFTI by name, city, or state..."
                className="w-full bg-transparent text-sm font-semibold focus:outline-none placeholder:text-[var(--ink-3)]"
                autoFocus
              />
              <DialogPrimitive.Close
                aria-label="Close search"
                className="nb-kbd cursor-pointer px-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2 space-y-1">
              {filteredInstitutes.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--ink-3)]">
                  No matching institutes found.
                </p>
              ) : (
                filteredInstitutes.map((inst) => (
                  <Link
                    key={inst.id}
                    href={`/colleges/${inst.id}`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[6px] border-2 border-transparent hover:border-[var(--ink)] hover:bg-[var(--yellow)] hover:text-[#141413] transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <InstituteTypeBadge type={inst.type} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{inst.shortName}</p>
                        <p className="text-xs opacity-80 truncate">
                          {inst.name} · {inst.city ? `${inst.city}, ` : ""}
                          {inst.state}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold shrink-0">→</span>
                  </Link>
                ))
              )}
            </div>

            <div className="px-4 py-2 border-t-2 border-[var(--ink)] bg-[var(--paper-2)] flex items-center justify-between text-[11px] font-mono text-[var(--ink-3)]">
              <span>{institutes.length} participating institutes</span>
              <span>Click any college to view round-by-round cutoffs</span>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
