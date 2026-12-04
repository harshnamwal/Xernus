import {
  CandidateCategory,
  CandidateGender,
  DegreeType,
  ExamType,
  GOA_QUOTA_DOMICILES,
  INSTITUTE_TYPE_ORDER,
  InstituteType,
  PRESTIGE_BRANCH_TIERS,
  QuotaType,
  RankBasis,
  RowGender,
  normalizeStateName,
} from "./categories";

export type EligibilityInput = {
  exam: ExamType;
  rank: number;
  category: CandidateCategory;
  pwd: boolean;
  gender: CandidateGender;
  domicileState: string;
  year: number;
  round: number | "ALL";
  instituteTypes: InstituteType[];
  branchCodes?: string[];
  degrees?: DegreeType[];
};

export type CutoffRow = {
  year: number;
  round: number;
  quota: QuotaType;
  seatType: string;
  gender: RowGender;
  openRank: number | null;
  closeRank: number | null;
  rankBasis: RankBasis;
  sourceFile: string;
  sourceSha256: string;
  sourceUrl: string;
  institute: {
    id: string;
    name: string;
    shortName: string;
    type: InstituteType;
    state: string;
    city: string | null;
  };
  program: {
    id: string;
    name: string;
    branchCode: string | null;
    degree: DegreeType;
    durationYears: number | null;
  };
};

export type BucketType = "LIKELY" | "POSSIBLE" | "REACH";

export type Match = {
  institute: {
    id: string;
    name: string;
    shortName: string;
    type: InstituteType;
    state: string;
    city: string | null;
  };
  program: {
    id: string;
    name: string;
    branchCode: string | null;
    degree: DegreeType;
    durationYears: number | null;
  };
  quota: QuotaType;
  seatType: string;
  gender: RowGender;
  bucket: BucketType;
  openRank: number | null;
  closeRank: number | null;
  round: number;
  year: number;
  trend?: { round: number; closeRank: number | null }[];
  source: {
    file: string;
    sha256: string;
    url: string;
  };
};

const BUCKET_ORDER: Record<BucketType, number> = {
  LIKELY: 0,
  POSSIBLE: 1,
  REACH: 2,
};

export function getEligibleSeatTypes(
  category: CandidateCategory,
  pwd: boolean
): string[] {
  if (category === "GEN") {
    return pwd ? ["OPEN-PwD"] : ["OPEN"];
  }
  return pwd ? [`${category}-PwD`, "OPEN-PwD"] : [category, "OPEN"];
}

export function getEligibleRowGenders(gender: CandidateGender): RowGender[] {
  return gender === "FEMALE" ? ["GN", "F"] : ["GN"];
}

export function matchesQuota(
  quota: QuotaType,
  domicileState: string,
  instituteState: string
): boolean {
  if (quota === "AI") return true;
  const normalizedDomicile = normalizeStateName(domicileState);
  const normalizedInstState = normalizeStateName(instituteState);
  if (quota === "HS") {
    return normalizedDomicile === normalizedInstState;
  }
  if (quota === "OS") {
    return normalizedDomicile !== normalizedInstState;
  }
  if (quota === "GO") {
    // GO (Goa quota as printed in JoSAA): applies to Goa domicile candidates.
    return GOA_QUOTA_DOMICILES.has(normalizedDomicile);
  }
  if (quota === "JK") {
    return normalizedDomicile === "Jammu and Kashmir";
  }
  if (quota === "LA") {
    return normalizedDomicile === "Ladakh";
  }
  return false;
}

export function classifyRank(
  rank: number,
  openRank: number | null,
  closeRank: number | null
): BucketType | null {
  if (closeRank === null || closeRank <= 0 || rank <= 0) {
    return null;
  }
  if (openRank !== null) {
    if (rank <= openRank) return "LIKELY";
    if (rank <= closeRank) return "POSSIBLE";
  } else if (rank <= closeRank) {
    return "POSSIBLE";
  }
  // Exact 1.05x check using integer multiplication to prevent IEEE-754 rounding issues.
  if (rank * 100 <= closeRank * 105) {
    return "REACH";
  }
  return null;
}

export function getProgramPrestigeTier(
  branchCode: string | null,
  programName: string
): number {
  if (branchCode) {
    const code = branchCode.toUpperCase();
    if (code in PRESTIGE_BRANCH_TIERS) {
      return PRESTIGE_BRANCH_TIERS[code] ?? 5;
    }
  }
  const lower = programName.toLowerCase();
  if (
    lower.includes("computer science") ||
    lower.includes("information technology") ||
    lower.includes("artificial intelligence") ||
    lower.includes("data science")
  ) {
    return 0;
  }
  if (lower.includes("electronics and communication")) return 1;
  if (lower.includes("electrical")) return 2;
  if (lower.includes("mechanical")) return 3;
  if (lower.includes("civil")) return 4;
  return 5;
}

function compareMatches(a: Match, b: Match): number {
  const bucketDiff = BUCKET_ORDER[a.bucket] - BUCKET_ORDER[b.bucket];
  if (bucketDiff !== 0) return bucketDiff;

  const typeDiff =
    INSTITUTE_TYPE_ORDER[a.institute.type] - INSTITUTE_TYPE_ORDER[b.institute.type];
  if (typeDiff !== 0) return typeDiff;

  const tierDiff =
    getProgramPrestigeTier(a.program.branchCode, a.program.name) -
    getProgramPrestigeTier(b.program.branchCode, b.program.name);
  if (tierDiff !== 0) return tierDiff;

  // More selective programs (lower numeric closing rank) appear first.
  const aClose = a.closeRank ?? Number.MAX_SAFE_INTEGER;
  const bClose = b.closeRank ?? Number.MAX_SAFE_INTEGER;
  if (aClose !== bClose) return aClose - bClose;

  const instDiff = a.institute.name.localeCompare(b.institute.name);
  if (instDiff !== 0) return instDiff;

  const progDiff = a.program.name.localeCompare(b.program.name);
  if (progDiff !== 0) return progDiff;

  return a.quota.localeCompare(b.quota);
}

function toMatch(
  row: CutoffRow,
  bucket: BucketType,
  trend?: { round: number; closeRank: number | null }[]
): Match {
  return {
    institute: row.institute,
    program: row.program,
    quota: row.quota,
    seatType: row.seatType,
    gender: row.gender,
    bucket,
    openRank: row.openRank,
    closeRank: row.closeRank,
    round: row.round,
    year: row.year,
    ...(trend ? { trend } : {}),
    source: {
      file: row.sourceFile,
      sha256: row.sourceSha256,
      url: row.sourceUrl,
    },
  };
}

/**
 * Evaluates candidate eligibility against normalized JoSAA cutoff rows.
 * Pure function with zero database or I/O side effects.
 */
export function evaluateEligibility(
  input: EligibilityInput,
  rows: CutoffRow[]
): Match[] {
  const expectedRankBasis: RankBasis =
    input.exam === "JEE_ADVANCED" ? "JEE_ADV_AIR" : "JEE_MAIN_CRL";
  const allowedSeatTypes = new Set(getEligibleSeatTypes(input.category, input.pwd));
  const allowedGenders = new Set(getEligibleRowGenders(input.gender));
  const allowedInstTypes = new Set(input.instituteTypes);
  const allowedBranchCodes =
    input.branchCodes && input.branchCodes.length > 0
      ? new Set(input.branchCodes.map((b) => b.trim().toUpperCase()))
      : null;
  const allowedDegrees =
    input.degrees && input.degrees.length > 0 ? new Set(input.degrees) : null;

  const filtered = rows.filter((row) => {
    if (row.year !== input.year) return false;
    if (row.rankBasis !== expectedRankBasis) return false;
    if (!allowedInstTypes.has(row.institute.type)) return false;
    if (!allowedSeatTypes.has(row.seatType)) return false;
    if (!allowedGenders.has(row.gender)) return false;
    if (!matchesQuota(row.quota, input.domicileState, row.institute.state)) {
      return false;
    }
    if (allowedDegrees && !allowedDegrees.has(row.program.degree)) return false;
    if (allowedBranchCodes) {
      const code = row.program.branchCode?.toUpperCase() ?? "";
      if (!allowedBranchCodes.has(code)) return false;
    }
    return true;
  });

  if (input.round !== "ALL") {
    const specificMatches: Match[] = [];
    for (const row of filtered) {
      if (row.round !== input.round) continue;
      const bucket = classifyRank(input.rank, row.openRank, row.closeRank);
      if (bucket) {
        specificMatches.push(toMatch(row, bucket));
      }
    }
    return specificMatches.sort(compareMatches);
  }

  // Collapse across rounds per unique allocation tuple, retaining round trend.
  const grouped = new Map<string, CutoffRow[]>();
  for (const row of filtered) {
    const key = [
      row.institute.id,
      row.program.id,
      row.quota,
      row.seatType,
      row.gender,
    ].join("|");
    const group = grouped.get(key);
    if (group) {
      group.push(row);
    } else {
      grouped.set(key, [row]);
    }
  }

  const collapsed: Match[] = [];
  for (const groupRows of grouped.values()) {
    groupRows.sort((a, b) => a.round - b.round);
    const trend = groupRows.map((r) => ({
      round: r.round,
      closeRank: r.closeRank,
    }));

    let chosenRow: CutoffRow | null = null;
    let chosenBucket: BucketType | null = null;

    // Prefer earliest round where candidate is at least POSSIBLE (LIKELY or POSSIBLE).
    for (const r of groupRows) {
      const b = classifyRank(input.rank, r.openRank, r.closeRank);
      if (b === "LIKELY" || b === "POSSIBLE") {
        chosenRow = r;
        chosenBucket = b;
        break;
      }
    }

    // If never LIKELY/POSSIBLE in any round, pick earliest round in REACH band.
    if (!chosenRow) {
      for (const r of groupRows) {
        const b = classifyRank(input.rank, r.openRank, r.closeRank);
        if (b === "REACH") {
          chosenRow = r;
          chosenBucket = b;
          break;
        }
      }
    }

    if (chosenRow && chosenBucket) {
      collapsed.push(toMatch(chosenRow, chosenBucket, trend));
    }
  }

  return collapsed.sort(compareMatches);
}
