import { describe, expect, it } from "vitest";
import {
  classifyRank,
  evaluateEligibility,
  getEligibleRowGenders,
  getEligibleSeatTypes,
  getProgramPrestigeTier,
  matchesQuota,
  type CutoffRow,
  type EligibilityInput,
} from "./eligibility";

function makeRow(overrides: Partial<CutoffRow> = {}): CutoffRow {
  return {
    year: 2025,
    round: 1,
    quota: "OS",
    seatType: "OPEN",
    gender: "GN",
    openRank: 1000,
    closeRank: 2000,
    rankBasis: "JEE_MAIN_CRL",
    sourceFile: "round_1_NIT.html",
    sourceSha256: "abc123",
    sourceUrl: "https://josaa.nic.in",
    institute: {
      id: "nit-trichy",
      name: "National Institute of Technology, Tiruchirappalli",
      shortName: "NIT Trichy",
      type: "NIT",
      state: "Tamil Nadu",
      city: "Tiruchirappalli",
    },
    program: {
      id: "nit-trichy__cse__btech",
      name: "Computer Science and Engineering",
      branchCode: "CSE",
      degree: "BTECH",
      durationYears: 4,
    },
    ...overrides,
  };
}

function makeInput(overrides: Partial<EligibilityInput> = {}): EligibilityInput {
  return {
    exam: "JEE_MAIN",
    rank: 1500,
    category: "GEN",
    pwd: false,
    gender: "MALE",
    domicileState: "Haryana",
    year: 2025,
    round: 1,
    instituteTypes: ["IIT", "NIT", "IIIT", "GFTI"],
    ...overrides,
  };
}

describe("classifyRank boundary values", () => {
  it("classifies exact boundary ranks accurately", () => {
    expect(classifyRank(1000, 1000, 2000)).toBe("LIKELY"); // rank == open
    expect(classifyRank(999, 1000, 2000)).toBe("LIKELY");
    expect(classifyRank(1001, 1000, 2000)).toBe("POSSIBLE"); // open < rank <= close
    expect(classifyRank(2000, 1000, 2000)).toBe("POSSIBLE"); // rank == close
    expect(classifyRank(2001, 1000, 2000)).toBe("REACH"); // one above close
    expect(classifyRank(2100, 1000, 2000)).toBe("REACH"); // exact 1.05x limit
    expect(classifyRank(2101, 1000, 2000)).toBeNull(); // one above reach limit
  });

  it("handles null openRank by skipping LIKELY band", () => {
    expect(classifyRank(500, null, 2000)).toBe("POSSIBLE");
    expect(classifyRank(2000, null, 2000)).toBe("POSSIBLE");
    expect(classifyRank(2050, null, 2000)).toBe("REACH");
    expect(classifyRank(2101, null, 2000)).toBeNull();
  });

  it("excludes rows with null or non-positive ranks", () => {
    expect(classifyRank(100, 50, null)).toBeNull();
    expect(classifyRank(100, 50, 0)).toBeNull();
    expect(classifyRank(0, 50, 100)).toBeNull();
  });
});

describe("getEligibleSeatTypes", () => {
  it("matches GEN only to OPEN or OPEN-PwD", () => {
    expect(getEligibleSeatTypes("GEN", false)).toEqual(["OPEN"]);
    expect(getEligibleSeatTypes("GEN", true)).toEqual(["OPEN-PwD"]);
  });

  it("matches reserved categories to own category plus OPEN and handles PwD exclusivity", () => {
    expect(getEligibleSeatTypes("EWS", false)).toEqual(["EWS", "OPEN"]);
    expect(getEligibleSeatTypes("EWS", true)).toEqual(["EWS-PwD", "OPEN-PwD"]);
    expect(getEligibleSeatTypes("OBC-NCL", false)).toEqual(["OBC-NCL", "OPEN"]);
    expect(getEligibleSeatTypes("OBC-NCL", true)).toEqual(["OBC-NCL-PwD", "OPEN-PwD"]);
    expect(getEligibleSeatTypes("SC", false)).toEqual(["SC", "OPEN"]);
    expect(getEligibleSeatTypes("SC", true)).toEqual(["SC-PwD", "OPEN-PwD"]);
    expect(getEligibleSeatTypes("ST", false)).toEqual(["ST", "OPEN"]);
    expect(getEligibleSeatTypes("ST", true)).toEqual(["ST-PwD", "OPEN-PwD"]);
  });
});

describe("getEligibleRowGenders", () => {
  it("allows female candidates into both GN and F rows, others only GN", () => {
    expect(getEligibleRowGenders("FEMALE")).toEqual(["GN", "F"]);
    expect(getEligibleRowGenders("MALE")).toEqual(["GN"]);
    expect(getEligibleRowGenders("OTHER")).toEqual(["GN"]);
  });
});

describe("matchesQuota", () => {
  it("enforces AI, HS, OS, GO, JK, LA rules", () => {
    expect(matchesQuota("AI", "Haryana", "Maharashtra")).toBe(true);
    expect(matchesQuota("HS", "Haryana", "Haryana")).toBe(true);
    expect(matchesQuota("HS", "Haryana", "Tamil Nadu")).toBe(false);
    expect(matchesQuota("HS", "NCT of Delhi", "Delhi")).toBe(true);
    expect(matchesQuota("OS", "Haryana", "Tamil Nadu")).toBe(true);
    expect(matchesQuota("OS", "Haryana", "Haryana")).toBe(false);
    expect(matchesQuota("GO", "Goa", "Goa")).toBe(true);
    expect(matchesQuota("GO", "Haryana", "Goa")).toBe(false);
    expect(matchesQuota("JK", "Jammu and Kashmir", "Jammu and Kashmir")).toBe(true);
    expect(matchesQuota("JK", "Haryana", "Jammu and Kashmir")).toBe(false);
    expect(matchesQuota("LA", "Ladakh", "Jammu and Kashmir")).toBe(true);
    expect(matchesQuota("LA", "Haryana", "Jammu and Kashmir")).toBe(false);
    expect(matchesQuota("AI" as never, "Haryana", "Haryana")).toBe(true);
    expect(matchesQuota("INVALID" as never, "Haryana", "Haryana")).toBe(false);
  });
});

describe("getProgramPrestigeTier", () => {
  it("tiers branch codes and falls back to program names when branchCode is null", () => {
    expect(getProgramPrestigeTier("CSE", "Anything")).toBe(0);
    expect(getProgramPrestigeTier("ECE", "Anything")).toBe(1);
    expect(getProgramPrestigeTier("EE", "Anything")).toBe(2);
    expect(getProgramPrestigeTier("ME", "Anything")).toBe(3);
    expect(getProgramPrestigeTier("CE", "Anything")).toBe(4);
    expect(getProgramPrestigeTier("BT", "Biotechnology")).toBe(5);

    expect(getProgramPrestigeTier(null, "Computer Science and Engineering")).toBe(0);
    expect(getProgramPrestigeTier(null, "Information Technology")).toBe(0);
    expect(getProgramPrestigeTier(null, "Artificial Intelligence")).toBe(0);
    expect(getProgramPrestigeTier(null, "Data Science")).toBe(0);
    expect(getProgramPrestigeTier(null, "Electronics and Communication Engineering")).toBe(1);
    expect(getProgramPrestigeTier(null, "Electrical Engineering")).toBe(2);
    expect(getProgramPrestigeTier(null, "Mechanical Engineering")).toBe(3);
    expect(getProgramPrestigeTier(null, "Civil Engineering")).toBe(4);
    expect(getProgramPrestigeTier(null, "Metallurgical Engineering")).toBe(5);
    expect(getProgramPrestigeTier("UNKNOWN_CODE", "Metallurgical Engineering")).toBe(5);
  });
});

describe("evaluateEligibility", () => {
  it("filters by exam/rankBasis, year, instituteTypes, category, pwd, gender, quota, degree, branch", () => {
    const nitKkr = {
      id: "nit-kurukshetra",
      name: "National Institute of Technology, Kurukshetra",
      shortName: "NIT Kurukshetra",
      type: "NIT" as const,
      state: "Haryana",
      city: "Kurukshetra",
    };
    const iitB = {
      id: "iit-bombay",
      name: "Indian Institute of Technology Bombay",
      shortName: "IIT Bombay",
      type: "IIT" as const,
      state: "Maharashtra",
      city: "Mumbai",
    };

    const rows: CutoffRow[] = [
      // Matches Haryana HS + OBC-NCL
      makeRow({ institute: nitKkr, quota: "HS", seatType: "OBC-NCL", openRank: 10000, closeRank: 16000 }),
      // Matches Haryana HS + OPEN fallback
      makeRow({ institute: nitKkr, quota: "HS", seatType: "OPEN", openRank: 8000, closeRank: 15000 }),
      // Matches OS for non-Haryana NIT
      makeRow({ quota: "OS", seatType: "OBC-NCL", openRank: 12000, closeRank: 18000 }),
      // Should NOT match: HS for non-Haryana NIT
      makeRow({ quota: "HS", seatType: "OBC-NCL", openRank: 12000, closeRank: 25000 }),
      // Should NOT match: PwD row for non-PwD candidate
      makeRow({ quota: "OS", seatType: "OBC-NCL-PwD", openRank: 100, closeRank: 20000 }),
      // Should NOT match: Female row for Male candidate
      makeRow({ quota: "OS", seatType: "OBC-NCL", gender: "F", openRank: 12000, closeRank: 22000 }),
      // Should NOT match: JEE Advanced IIT row for JEE_MAIN candidate
      makeRow({ institute: iitB, quota: "AI", rankBasis: "JEE_ADV_AIR", seatType: "OBC-NCL", openRank: 1000, closeRank: 20000 }),
      // Should NOT match: different year
      makeRow({ year: 2024, quota: "OS", seatType: "OBC-NCL", openRank: 12000, closeRank: 20000 }),
    ];

    const matches = evaluateEligibility(
      makeInput({
        exam: "JEE_MAIN",
        rank: 15000,
        category: "OBC-NCL",
        pwd: false,
        gender: "MALE",
        domicileState: "Haryana",
        year: 2025,
        round: 1,
      }),
      rows
    );

    expect(matches).toHaveLength(3);
    expect(matches.every((m) => m.gender === "GN")).toBe(true);
    expect(matches.some((m) => m.quota === "HS" && m.seatType === "OPEN")).toBe(true);
    expect(matches.some((m) => m.quota === "HS" && m.seatType === "OBC-NCL")).toBe(true);
    expect(matches.some((m) => m.quota === "OS" && m.institute.state === "Tamil Nadu")).toBe(true);
  });

  it("shows both HS and AI rows separately when both match without merging", () => {
    const gfti = {
      id: "pec-chandigarh",
      name: "Punjab Engineering College, Chandigarh",
      shortName: "PEC Chandigarh",
      type: "GFTI" as const,
      state: "Chandigarh",
      city: "Chandigarh",
    };
    const rows = [
      makeRow({ institute: gfti, quota: "HS", seatType: "OPEN", openRank: 8000, closeRank: 16000 }),
      makeRow({ institute: gfti, quota: "AI", seatType: "OPEN", openRank: 5000, closeRank: 14000 }),
    ];
    const matches = evaluateEligibility(
      makeInput({ domicileState: "Chandigarh", rank: 10000, round: 1 }),
      rows
    );
    expect(matches).toHaveLength(2);
    expect(matches.map((m) => m.quota).sort()).toEqual(["AI", "HS"]);
  });

  it("handles PwD exclusivity and female supernumerary rows", () => {
    const rows = [
      makeRow({ quota: "AI", seatType: "OPEN", gender: "GN", openRank: 10, closeRank: 500 }),
      makeRow({ quota: "AI", seatType: "OPEN-PwD", gender: "GN", openRank: 10, closeRank: 500 }),
      makeRow({ quota: "AI", seatType: "EWS-PwD", gender: "F", openRank: 10, closeRank: 500 }),
    ];
    const matches = evaluateEligibility(
      makeInput({ category: "EWS", pwd: true, gender: "FEMALE", rank: 100, round: 1 }),
      rows
    );
    expect(matches).toHaveLength(2);
    expect(matches.map((m) => m.seatType).sort()).toEqual(["EWS-PwD", "OPEN-PwD"]);
  });

  it("handles round=ALL by picking earliest >= POSSIBLE round (or earliest REACH) and recording trend", () => {
    const rows = [
      makeRow({ round: 1, quota: "OS", openRank: 1000, closeRank: 1200 }), // excluded at 1500
      makeRow({ round: 2, quota: "OS", openRank: 1100, closeRank: 1450 }), // REACH (1500 <= 1522.5)
      makeRow({ round: 3, quota: "OS", openRank: 1200, closeRank: 1600 }), // POSSIBLE (chosen!)
      makeRow({ round: 4, quota: "OS", openRank: 1550, closeRank: 1800 }), // LIKELY
      // Second program only reaches REACH in round 6
      makeRow({
        round: 1,
        quota: "OS",
        program: { id: "p2", name: "Mechanical Engineering", branchCode: "ME", degree: "BTECH", durationYears: 4 },
        openRank: 1000,
        closeRank: 1200,
      }),
      makeRow({
        round: 6,
        quota: "OS",
        program: { id: "p2", name: "Mechanical Engineering", branchCode: "ME", degree: "BTECH", durationYears: 4 },
        openRank: 1200,
        closeRank: 1450,
      }),
    ];

    const matches = evaluateEligibility(makeInput({ rank: 1500, round: "ALL" }), rows);
    expect(matches).toHaveLength(2);
    expect(matches[0]?.bucket).toBe("POSSIBLE");
    expect(matches[0]?.round).toBe(3);
    expect(matches[0]?.trend).toEqual([
      { round: 1, closeRank: 1200 },
      { round: 2, closeRank: 1450 },
      { round: 3, closeRank: 1600 },
      { round: 4, closeRank: 1800 },
    ]);

    expect(matches[1]?.bucket).toBe("REACH");
    expect(matches[1]?.round).toBe(6);
  });

  it("sorts by bucket, institute type, prestige tier, closeRank selectivity, and name, and supports degree/branch filters", () => {
    const rows = [
      makeRow({
        institute: { id: "nit-b", name: "NIT B", shortName: "NIT B", type: "NIT", state: "Kerala", city: null },
        program: { id: "p-me", name: "Mechanical Engineering", branchCode: "ME", degree: "BTECH", durationYears: 4 },
        openRank: 2000,
        closeRank: 3000,
      }),
      makeRow({
        institute: { id: "nit-a", name: "NIT A", shortName: "NIT A", type: "NIT", state: "Kerala", city: null },
        program: { id: "p-cse-2", name: "Computer Science and Engineering", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        openRank: 1000,
        closeRank: 2500,
      }),
      makeRow({
        institute: { id: "nit-c", name: "NIT C", shortName: "NIT C", type: "NIT", state: "Kerala", city: null },
        program: { id: "p-cse-1", name: "Computer Science and Engineering", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        openRank: 500,
        closeRank: 1500,
      }),
      makeRow({
        institute: { id: "iiit-a", name: "IIIT A", shortName: "IIIT A", type: "IIIT", state: "Kerala", city: null },
        program: { id: "p-cse-iiit", name: "Computer Science and Engineering", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        openRank: 1200,
        closeRank: 2000,
      }),
      makeRow({
        institute: { id: "nit-arch", name: "NIT Arch", shortName: "NIT Arch", type: "NIT", state: "Kerala", city: null },
        program: { id: "p-arch", name: "Architecture", branchCode: "ARCH", degree: "BARCH", durationYears: 5 },
        openRank: 1200,
        closeRank: 2000,
      }),
    ];

    const matches = evaluateEligibility(
      makeInput({ rank: 1400, round: 1, degrees: ["BTECH"] }),
      rows
    );
    expect(matches.map((m) => m.program.id)).toEqual([
      "p-me", // LIKELY (rank 1400 <= openRank 2000)
      "p-cse-1", // POSSIBLE, NIT, CSE, closeRank 1500
      "p-cse-2", // POSSIBLE, NIT, CSE, closeRank 2500
      "p-cse-iiit", // POSSIBLE, IIIT, CSE
    ]);

    const cseOnly = evaluateEligibility(
      makeInput({ rank: 1400, round: 1, branchCodes: ["cse"], instituteTypes: ["NIT"] }),
      [
        ...rows,
        makeRow({
          round: 2, // Should be skipped when round === 1
          institute: { id: "nit-c", name: "NIT C", shortName: "NIT C", type: "NIT", state: "Kerala", city: null },
          program: { id: "p-cse-r2", name: "Computer Science and Engineering", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        }),
        makeRow({
          round: 1,
          institute: { id: "nit-c", name: "NIT C", shortName: "NIT C", type: "NIT", state: "Kerala", city: null },
          program: { id: "p-null-branch", name: "Unknown", branchCode: null, degree: "BTECH", durationYears: 4 },
        }),
      ]
    );
    expect(cseOnly).toHaveLength(2);

    // Tie-breaker sorting: same bucket, type, tier, closeRank -> sort by institute name, program name, quota
    const tied = evaluateEligibility(
      makeInput({ rank: 1500, round: 1, domicileState: "Kerala" }),
      [
        makeRow({
          quota: "HS",
          openRank: 1000,
          closeRank: 2000,
          institute: { id: "nit-b", name: "NIT Beta", shortName: "NIT B", type: "NIT", state: "Kerala", city: null },
          program: { id: "p1", name: "Computer Science", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        }),
        makeRow({
          quota: "AI",
          openRank: 1000,
          closeRank: 2000,
          institute: { id: "nit-a", name: "NIT Alpha", shortName: "NIT A", type: "NIT", state: "Kerala", city: null },
          program: { id: "p2", name: "Information Technology", branchCode: "IT", degree: "BTECH", durationYears: 4 },
        }),
        makeRow({
          quota: "HS",
          openRank: 1000,
          closeRank: 2000,
          institute: { id: "nit-a", name: "NIT Alpha", shortName: "NIT A", type: "NIT", state: "Kerala", city: null },
          program: { id: "p1", name: "Computer Science", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        }),
        makeRow({
          quota: "AI",
          openRank: 1000,
          closeRank: 2000,
          institute: { id: "nit-a", name: "NIT Alpha", shortName: "NIT A", type: "NIT", state: "Kerala", city: null },
          program: { id: "p1", name: "Computer Science", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
        }),
      ]
    );
    expect(tied.map((t) => `${t.institute.name}|${t.program.name}|${t.quota}`)).toEqual([
      "NIT Alpha|Computer Science|AI",
      "NIT Alpha|Computer Science|HS",
      "NIT Alpha|Information Technology|AI",
      "NIT Beta|Computer Science|HS",
    ]);

    const advMatches = evaluateEligibility(
      makeInput({ exam: "JEE_ADVANCED", rank: 50, round: 1 }),
      [
        makeRow({
          rankBasis: "JEE_ADV_AIR",
          quota: "AI",
          institute: { id: "iit-b", name: "IIT Bombay", shortName: "IIT Bombay", type: "IIT", state: "Maharashtra", city: "Mumbai" },
          openRank: 1,
          closeRank: 68,
        }),
      ]
    );
    expect(advMatches).toHaveLength(1);
    expect(advMatches[0]?.bucket).toBe("POSSIBLE");

    // Prestige tier ordering within same bucket and institute type (CSE before ECE before ME)
    const tierOrder = evaluateEligibility(
      makeInput({ rank: 1500, round: 1, instituteTypes: ["NIT"] }),
      [
        makeRow({
          program: { id: "p-ee", name: "Electrical Engineering", branchCode: "EE", degree: "BTECH", durationYears: 4 },
          openRank: 500,
          closeRank: 2000,
        }),
        makeRow({
          program: { id: "p-cse", name: "Computer Science and Engineering", branchCode: "CSE", degree: "BTECH", durationYears: 4 },
          openRank: 500,
          closeRank: 3000,
        }),
        makeRow({
          program: { id: "p-ece", name: "Electronics and Communication Engineering", branchCode: "ECE", degree: "BTECH", durationYears: 4 },
          openRank: 500,
          closeRank: 2500,
        }),
      ]
    );
    expect(tierOrder.map((m) => m.program.branchCode)).toEqual(["CSE", "ECE", "EE"]);
  });
});
