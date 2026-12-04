import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BucketBadge, QuotaBadge } from "./BucketBadge";
import { RankPredictorForm } from "./RankPredictorForm";
import { ResultsView } from "./ResultsView";
import type { Match } from "@/lib/eligibility";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/",
}));

const sampleMatches: Match[] = [
  {
    institute: {
      id: "nit-kurukshetra",
      name: "National Institute of Technology, Kurukshetra",
      shortName: "NIT Kurukshetra",
      type: "NIT",
      state: "Haryana",
      city: "Kurukshetra",
    },
    program: {
      id: "p1",
      name: "Computer Science and Engineering",
      branchCode: "CSE",
      degree: "BTECH",
      durationYears: 4,
    },
    quota: "HS",
    seatType: "OBC-NCL",
    gender: "GN",
    bucket: "LIKELY",
    openRank: 16000,
    closeRank: 20000,
    round: 1,
    year: 2025,
    source: { file: "r1.html", sha256: "abc", url: "https://josaa.nic.in" },
  },
  {
    institute: {
      id: "nit-trichy",
      name: "National Institute of Technology, Tiruchirappalli",
      shortName: "NIT Trichy",
      type: "NIT",
      state: "Tamil Nadu",
      city: "Tiruchirappalli",
    },
    program: {
      id: "p2",
      name: "Mechanical Engineering",
      branchCode: "ME",
      degree: "BTECH",
      durationYears: 4,
    },
    quota: "OS",
    seatType: "OBC-NCL",
    gender: "GN",
    bucket: "POSSIBLE",
    openRank: 12000,
    closeRank: 16500,
    round: 3,
    year: 2025,
    source: { file: "r3.html", sha256: "def", url: "https://josaa.nic.in" },
  },
];

describe("BucketBadge and QuotaBadge", () => {
  it("renders icon-plus-text labels for all buckets", () => {
    render(
      <div>
        <BucketBadge bucket="LIKELY" />
        <BucketBadge bucket="POSSIBLE" />
        <BucketBadge bucket="REACH" />
        <QuotaBadge quota="HS" />
        <QuotaBadge quota="OS" />
      </div>
    );
    expect(screen.getByText("Likely")).toBeInTheDocument();
    expect(screen.getByText("Possible")).toBeInTheDocument();
    expect(screen.getByText("Reach")).toBeInTheDocument();
    expect(screen.getByText("HS")).toBeInTheDocument();
    expect(screen.getByText("OS")).toBeInTheDocument();
  });
});

describe("RankPredictorForm", () => {
  it("updates rank label by exam, shows inline Zod error for invalid rank, and submits query params", async () => {
    const user = userEvent.setup();
    render(
      <RankPredictorForm availableYears={[2026, 2025]} availableRounds={[1, 2, 3, 4, 5, 6]} />
    );

    expect(screen.getByLabelText("CRL (JEE Main)")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /JEE Advanced/i }));
    expect(screen.getByLabelText("AIR (JEE Advanced)")).toBeInTheDocument();

    // Percentile explainer toggle
    await user.click(screen.getByRole("button", { name: /percentile/i }));
    expect(screen.getByText(/Official CRL Required/i)).toBeInTheDocument();

    // Submitting with empty/0 rank shows inline error
    await user.click(screen.getByRole("button", { name: /Find Eligible Colleges/i }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    // Enter valid rank and submit
    await user.click(screen.getByRole("radio", { name: /JEE Main/i }));
    const rankInput = screen.getByLabelText("CRL (JEE Main)");
    await user.clear(rankInput);
    await user.type(rankInput, "15000");
    await user.click(screen.getByRole("button", { name: /Find Eligible Colleges/i }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        expect.stringContaining("/results?exam=JEE_MAIN&rank=15000")
      );
    });
  });
});

describe("ResultsView filters and empty states", () => {
  it("filters by quota/search and displays empty state when nothing matches", async () => {
    const user = userEvent.setup();
    render(
      <ResultsView
        matches={sampleMatches}
        totalMatches={2}
        year={2025}
        round="ALL"
        lastUpdated="04 Dec 2026"
        inputSummary={{
          exam: "JEE_MAIN",
          rank: 15000,
          category: "OBC-NCL",
          pwd: false,
          gender: "MALE",
          domicileState: "Haryana",
        }}
      />
    );

    expect(screen.getAllByText("NIT Kurukshetra").length).toBeGreaterThan(0);
    expect(screen.getAllByText("NIT Trichy").length).toBeGreaterThan(0);

    // Filter to OS quota only
    await user.selectOptions(screen.getByLabelText("Filter by quota"), "OS");
    expect(screen.queryByText("NIT Kurukshetra")).not.toBeInTheDocument();
    expect(screen.getAllByText("NIT Trichy").length).toBeGreaterThan(0);

    // Filter search to non-matching text triggers empty state
    await user.type(screen.getByLabelText("Search institute or program"), "NONEXISTENT_COLLEGE");
    expect(
      screen.getByText(/No programs matched in the Likely band/i)
    ).toBeInTheDocument();
  });
});
