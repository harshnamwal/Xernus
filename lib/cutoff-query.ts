import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  GOA_QUOTA_DOMICILES,
  type DegreeType,
  type InstituteType,
  type QuotaType,
  type RankBasis,
  type RowGender,
  normalizeStateName,
} from "@/lib/categories";
import {
  getEligibleRowGenders,
  getEligibleSeatTypes,
  type CutoffRow,
  type EligibilityInput,
} from "@/lib/eligibility";
import { ProcessTtlCache } from "@/lib/process-cache";

type CachedInstitute = CutoffRow["institute"];
type CachedProgram = CutoffRow["program"] & { instituteId?: string };

interface ReferenceCache {
  expiresAtMs: number;
  institutes: CachedInstitute[];
  programs: CachedProgram[];
  instById: Map<string, CachedInstitute>;
  progById: Map<string, CachedProgram>;
}

const REF_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const cutoffQueryCache = new ProcessTtlCache<CutoffRow[]>(250, REF_CACHE_TTL_MS);
let referenceCache: ReferenceCache | null = null;
let inflightRefLoad: Promise<ReferenceCache> | null = null;

/** Clear the in-memory Institute/Program and cutoff query caches (intended for tests or manual reloads). */
export function resetReferenceCacheForTests(): void {
  referenceCache = null;
  inflightRefLoad = null;
  cutoffQueryCache.clear();
}

async function getReferenceMaps(): Promise<ReferenceCache> {
  const bypassCache = process.env.NODE_ENV === "test";
  const now = Date.now();
  if (!bypassCache && referenceCache && referenceCache.expiresAtMs > now) {
    return referenceCache;
  }
  if (!bypassCache && inflightRefLoad) {
    return inflightRefLoad;
  }

  const loader = (async (): Promise<ReferenceCache> => {
    const [institutes, programs] = await Promise.all([
      prisma.institute.findMany({
        select: {
          id: true,
          name: true,
          shortName: true,
          type: true,
          state: true,
          city: true,
        },
      }),
      prisma.program.findMany({
        select: {
          id: true,
          instituteId: true,
          name: true,
          branchCode: true,
          degree: true,
          durationYears: true,
        },
      }),
    ]);

    const instById = new Map<string, CachedInstitute>();
    for (const inst of institutes) {
      instById.set(inst.id, inst);
    }

    const progById = new Map<string, CachedProgram>();
    for (const prog of programs) {
      progById.set(prog.id, prog);
    }

    const cache: ReferenceCache = {
      expiresAtMs: Date.now() + REF_CACHE_TTL_MS,
      institutes,
      programs,
      instById,
      progById,
    };
    if (!bypassCache) {
      referenceCache = cache;
    }
    return cache;
  })();

  if (!bypassCache) {
    inflightRefLoad = loader;
  }
  try {
    return await loader;
  } finally {
    if (!bypassCache) {
      inflightRefLoad = null;
    }
  }
}

interface RawSingleRoundRow {
  instituteId: string;
  programId: string;
  quota: string;
  seatType: string;
  gender: string;
  round: number;
  openRank: number | null;
  closeRank: number | null;
  sourceFile: string;
  sourceSha256: string;
  sourceUrl: string;
}

interface RawGroupedRoundRow {
  instituteId: string;
  programId: string;
  quota: string;
  seatType: string;
  gender: string;
  rounds: number[];
  opens: (number | null)[];
  closes: (number | null)[];
  sfiles: string[];
  sshas: string[];
  surls: string[];
}

function buildCutoffCacheKey(input: EligibilityInput, normalizedDomicile: string): string {
  const types = [...input.instituteTypes].sort().join(",");
  const branches = input.branchCodes
    ? [...input.branchCodes].map((b) => b.trim().toUpperCase()).sort().join(",")
    : "";
  const degrees = input.degrees ? [...input.degrees].sort().join(",") : "";
  return [
    input.exam,
    input.rank,
    input.category,
    input.pwd ? "1" : "0",
    input.gender,
    normalizedDomicile,
    input.year,
    input.round,
    types,
    branches,
    degrees,
  ].join("|");
}

/**
 * Fetches pre-filtered candidate cutoff rows for `evaluateEligibility`.
 * Shared by both `/api/eligible` and the SSR `/results` page to keep query plans identical and fast.
 */
export async function queryCutoffsForEligibility(
  input: EligibilityInput
): Promise<CutoffRow[]> {
  const normalizedDomicile = normalizeStateName(input.domicileState);
  const cacheKey = buildCutoffCacheKey(input, normalizedDomicile);
  return cutoffQueryCache.getOrLoad(cacheKey, () =>
    queryCutoffsFromDb(input, normalizedDomicile)
  );
}

async function queryCutoffsFromDb(
  input: EligibilityInput,
  normalizedDomicile: string
): Promise<CutoffRow[]> {
  const refs = await getReferenceMaps();

  const allowedInstTypes = new Set<InstituteType>(input.instituteTypes);

  const typeInstIds: string[] = [];
  const hsInstIds: string[] = [];
  const osInstIds: string[] = [];

  for (const inst of refs.institutes) {
    if (!allowedInstTypes.has(inst.type)) continue;
    typeInstIds.push(inst.id);
    if (normalizeStateName(inst.state) === normalizedDomicile) {
      hsInstIds.push(inst.id);
    } else {
      osInstIds.push(inst.id);
    }
  }

  if (typeInstIds.length === 0) {
    return [];
  }

  const aiOrSpecialQuotas: QuotaType[] = ["AI"];
  if (GOA_QUOTA_DOMICILES.has(normalizedDomicile)) {
    aiOrSpecialQuotas.push("GO");
  }
  if (normalizedDomicile === "Jammu and Kashmir") {
    aiOrSpecialQuotas.push("JK");
  }
  if (normalizedDomicile === "Ladakh") {
    aiOrSpecialQuotas.push("LA");
  }

  const quotaClauses: Prisma.Sql[] = [
    Prisma.sql`c.quota = ANY(${aiOrSpecialQuotas}::"Quota"[])`,
  ];
  if (hsInstIds.length > 0) {
    quotaClauses.push(
      Prisma.sql`(c.quota = 'HS'::"Quota" AND c."instituteId" = ANY(${hsInstIds}::text[]))`
    );
  }
  if (osInstIds.length > 0) {
    quotaClauses.push(
      Prisma.sql`(c.quota = 'OS'::"Quota" AND c."instituteId" = ANY(${osInstIds}::text[]))`
    );
  }
  const quotaCondition = Prisma.sql`(${Prisma.join(quotaClauses, " OR ")})`;

  let filterProgramIds: string[] | null = null;
  if (input.degrees || input.branchCodes) {
    const allowedDegrees = input.degrees ? new Set<DegreeType>(input.degrees) : null;
    const allowedBranches = input.branchCodes
      ? new Set(input.branchCodes.map((b) => b.trim().toUpperCase()))
      : null;

    filterProgramIds = [];
    for (const prog of refs.programs) {
      if (allowedDegrees && !allowedDegrees.has(prog.degree)) continue;
      if (allowedBranches) {
        const code = prog.branchCode?.toUpperCase() ?? "";
        if (!allowedBranches.has(code)) continue;
      }
      filterProgramIds.push(prog.id);
    }
    if (filterProgramIds.length === 0) {
      return [];
    }
  }

  const programFilterClause = filterProgramIds
    ? Prisma.sql`AND c."programId" = ANY(${filterProgramIds}::text[])`
    : Prisma.empty;

  const expectedRankBasis: RankBasis =
    input.exam === "JEE_ADVANCED" ? "JEE_ADV_AIR" : "JEE_MAIN_CRL";
  const allowedSeatTypes = getEligibleSeatTypes(input.category, input.pwd);
  const allowedGenders = getEligibleRowGenders(input.gender);
  const minCloseRank = Math.floor((input.rank * 100) / 105);

  if (input.round !== "ALL") {
    const rawRows = await prisma.$queryRaw<RawSingleRoundRow[]>`
      SELECT
        c."instituteId",
        c."programId",
        c.quota::text AS quota,
        c."seatType",
        c.gender::text AS gender,
        c.round,
        c."openRank",
        c."closeRank",
        c."sourceFile",
        c."sourceSha256",
        c."sourceUrl"
      FROM "Cutoff" c
      WHERE c.year = ${input.year}
        AND c.round = ${input.round}
        AND c."rankBasis" = ${expectedRankBasis}::"RankBasis"
        AND c."seatType" = ANY(${allowedSeatTypes}::text[])
        AND c.gender = ANY(${allowedGenders}::"Gender"[])
        AND c."closeRank" >= ${minCloseRank}
        AND c."instituteId" = ANY(${typeInstIds}::text[])
        AND ${quotaCondition}
        ${programFilterClause}
    `;

    const hydrated: CutoffRow[] = [];
    for (const row of rawRows) {
      const institute = refs.instById.get(row.instituteId);
      const program = refs.progById.get(row.programId);
      if (!institute || !program) continue;
      hydrated.push({
        year: input.year,
        round: row.round,
        quota: row.quota as QuotaType,
        seatType: row.seatType,
        gender: row.gender as RowGender,
        openRank: row.openRank,
        closeRank: row.closeRank,
        rankBasis: expectedRankBasis,
        sourceFile: row.sourceFile,
        sourceSha256: row.sourceSha256,
        sourceUrl: row.sourceUrl,
        institute,
        program: {
          id: program.id,
          name: program.name,
          branchCode: program.branchCode,
          degree: program.degree,
          durationYears: program.durationYears,
        },
      });
    }
    return hydrated;
  }

  const groupedRows = await prisma.$queryRaw<RawGroupedRoundRow[]>`
    WITH qualifying AS (
      SELECT DISTINCT
        c."instituteId",
        c."programId",
        c.quota,
        c."seatType",
        c.gender
      FROM "Cutoff" c
      WHERE c.year = ${input.year}
        AND c."rankBasis" = ${expectedRankBasis}::"RankBasis"
        AND c."seatType" = ANY(${allowedSeatTypes}::text[])
        AND c.gender = ANY(${allowedGenders}::"Gender"[])
        AND c."closeRank" >= ${minCloseRank}
        AND c."instituteId" = ANY(${typeInstIds}::text[])
        AND ${quotaCondition}
        ${programFilterClause}
    )
    SELECT
      q."instituteId",
      q."programId",
      q.quota::text AS quota,
      q."seatType",
      q.gender::text AS gender,
      array_agg(c.round ORDER BY c.round) AS rounds,
      array_agg(c."openRank" ORDER BY c.round) AS opens,
      array_agg(c."closeRank" ORDER BY c.round) AS closes,
      array_agg(c."sourceFile" ORDER BY c.round) AS sfiles,
      array_agg(c."sourceSha256" ORDER BY c.round) AS sshas,
      array_agg(c."sourceUrl" ORDER BY c.round) AS surls
    FROM qualifying q
    JOIN "Cutoff" c
      ON c.year = ${input.year}
     AND c."programId" = q."programId"
     AND c.quota = q.quota
     AND c."seatType" = q."seatType"
     AND c.gender = q.gender
    GROUP BY q."instituteId", q."programId", q.quota, q."seatType", q.gender
  `;

  const expanded: CutoffRow[] = [];
  for (const grp of groupedRows) {
    const institute = refs.instById.get(grp.instituteId);
    const program = refs.progById.get(grp.programId);
    if (!institute || !program) continue;

    const progRef: CutoffRow["program"] = {
      id: program.id,
      name: program.name,
      branchCode: program.branchCode,
      degree: program.degree,
      durationYears: program.durationYears,
    };

    for (let i = 0; i < grp.rounds.length; i++) {
      const round = grp.rounds[i];
      if (round === undefined) continue;
      expanded.push({
        year: input.year,
        round,
        quota: grp.quota as QuotaType,
        seatType: grp.seatType,
        gender: grp.gender as RowGender,
        openRank: grp.opens[i] ?? null,
        closeRank: grp.closes[i] ?? null,
        rankBasis: expectedRankBasis,
        sourceFile: grp.sfiles[i] ?? "",
        sourceSha256: grp.sshas[i] ?? "",
        sourceUrl: grp.surls[i] ?? "",
        institute,
        program: progRef,
      });
    }
  }
  return expanded;
}
