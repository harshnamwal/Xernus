import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { parse } from "csv-parse/sync";
import { PrismaClient, Prisma } from "@prisma/client";

const prisma = new PrismaClient();

type InstituteCsvRow = {
  institute_id: string;
  name: string;
  short_name: string;
  type: "IIT" | "NIT" | "IIIT" | "GFTI";
  state: string;
  city: string;
  website: string;
};

type ProgramCsvRow = {
  program_id: string;
  institute_id: string;
  name: string;
  branch_code: string;
  degree: "BTECH" | "BARCH" | "BPLAN" | "DUAL" | "INTEGRATED_MTECH" | "OTHER";
  duration_years: string;
};

type CutoffCsvRow = {
  year: string;
  round: string;
  institute_id: string;
  program_id: string;
  quota: "AI" | "HS" | "OS" | "GO" | "JK" | "LA";
  seat_type: string;
  gender: "GN" | "F";
  open_rank: string;
  close_rank: string;
  rank_basis: "JEE_MAIN_CRL" | "JEE_ADV_AIR";
  source_file: string;
  source_sha256: string;
  source_url?: string;
};

type SourceCsvRow = {
  source_url: string;
  source_file: string;
  source_sha256: string;
};

function readCsv<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, "utf-8");
  return parse(raw, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as T[];
}

function getGitCommit(): string | null {
  try {
    return execSync("git rev-parse --short HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf-8")
      .trim();
  } catch {
    return null;
  }
}

function parseNullableInt(val: string): number | null {
  if (!val) return null;
  const parsed = Number.parseInt(val, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function main() {
  const rootDir = process.cwd();
  const processedDir = path.join(rootDir, "data", "processed");

  const institutesPath = path.join(processedDir, "institutes.csv");
  const programsPath = path.join(processedDir, "programs.csv");
  const cutoffsPath = path.join(processedDir, "cutoffs.csv");
  const sourcesPath = path.join(processedDir, "sources.csv");
  const reportPath = path.join(processedDir, "last_run_report.json");

  if (!fs.existsSync(institutesPath) || !fs.existsSync(programsPath) || !fs.existsSync(cutoffsPath)) {
    throw new Error(`Missing processed CSV files in ${processedDir}. Run the data pipeline first.`);
  }

  const institutes = readCsv<InstituteCsvRow>(institutesPath);
  const programs = readCsv<ProgramCsvRow>(programsPath);
  const cutoffs = readCsv<CutoffCsvRow>(cutoffsPath);
  const sources = fs.existsSync(sourcesPath) ? readCsv<SourceCsvRow>(sourcesPath) : [];
  const sourceUrlBySha = new Map<string, string>();
  for (const s of sources) {
    if (s.source_sha256 && s.source_url) {
      sourceUrlBySha.set(s.source_sha256, s.source_url);
    }
  }

  const reportJson = fs.existsSync(reportPath)
    ? JSON.parse(fs.readFileSync(reportPath, "utf-8"))
    : { status: "SEEDED_DIRECTLY" };

  const gitCommit = getGitCommit();

  await prisma.$transaction(
    async (tx) => {
      // 1. Upsert Institutes and map CSV institute_id -> persisted DB id
      const instIdMap = new Map<string, string>();
      for (const inst of institutes) {
        const upserted = await tx.institute.upsert({
          where: { name: inst.name },
          create: {
            id: inst.institute_id,
            name: inst.name,
            shortName: inst.short_name || inst.name,
            type: inst.type,
            state: inst.state,
            city: inst.city || null,
            website: inst.website || null,
          },
          update: {
            shortName: inst.short_name || inst.name,
            type: inst.type,
            state: inst.state,
            city: inst.city || null,
            website: inst.website || null,
          },
          select: { id: true },
        });
        instIdMap.set(inst.institute_id, upserted.id);
      }

      // 2. Upsert Programs in batches using UNNEST and map CSV program_id -> persisted DB id
      const progIdMap = new Map<string, string>();
      const PROG_CHUNK = 500;
      for (let i = 0; i < programs.length; i += PROG_CHUNK) {
        const chunk = programs.slice(i, i + PROG_CHUNK);
        const ids = chunk.map((p) => p.program_id);
        const instIds = chunk.map((p) => instIdMap.get(p.institute_id) ?? p.institute_id);
        const names = chunk.map((p) => p.name);
        const branchCodes = chunk.map((p) => (p.branch_code ? p.branch_code : null));
        const degrees = chunk.map((p) => p.degree);
        const durations = chunk.map((p) => parseNullableInt(p.duration_years));

        const rows = await tx.$queryRaw<{ id: string; instituteId: string; name: string; degree: string }[]>`
          INSERT INTO "Program" ("id", "instituteId", "name", "branchCode", "degree", "durationYears")
          SELECT
            u.id,
            u.inst_id,
            u.name,
            u.branch_code,
            u.degree::"Degree",
            u.duration_years
          FROM UNNEST(
            ${ids}::text[],
            ${instIds}::text[],
            ${names}::text[],
            ${branchCodes}::text[],
            ${degrees}::text[],
            ${durations}::int4[]
          ) AS u(id, inst_id, name, branch_code, degree, duration_years)
          ON CONFLICT ("instituteId", "name", "degree")
          DO UPDATE SET
            "branchCode" = EXCLUDED."branchCode",
            "durationYears" = EXCLUDED."durationYears"
          RETURNING "id", "instituteId", "name", "degree"::text
        `;

        const returnedByKey = new Map<string, string>();
        for (const r of rows) {
          returnedByKey.set(`${r.instituteId}|${r.name}|${r.degree}`, r.id);
        }
        for (const p of chunk) {
          const resolvedInst = instIdMap.get(p.institute_id) ?? p.institute_id;
          const dbId = returnedByKey.get(`${resolvedInst}|${p.name}|${p.degree}`);
          if (dbId) {
            progIdMap.set(p.program_id, dbId);
          }
        }
      }

      // 3. Upsert Cutoffs in chunks of 2500 inside the same atomic transaction
      const CUTOFF_CHUNK = 2500;
      for (let i = 0; i < cutoffs.length; i += CUTOFF_CHUNK) {
        const chunk = cutoffs.slice(i, i + CUTOFF_CHUNK);
        const ids: string[] = [];
        const years: number[] = [];
        const rounds: number[] = [];
        const instIds: string[] = [];
        const progIds: string[] = [];
        const quotas: string[] = [];
        const seatTypes: string[] = [];
        const genders: string[] = [];
        const openRanks: (number | null)[] = [];
        const closeRanks: (number | null)[] = [];
        const rankBases: string[] = [];
        const sourceFiles: string[] = [];
        const sourceShas: string[] = [];
        const sourceUrls: string[] = [];

        for (const c of chunk) {
          const instId = instIdMap.get(c.institute_id) ?? c.institute_id;
          const progId = progIdMap.get(c.program_id) ?? c.program_id;
          const deterministicId = `${c.year}_${c.round}_${progId}_${c.quota}_${c.seat_type}_${c.gender}`;
          ids.push(deterministicId);
          years.push(Number.parseInt(c.year, 10));
          rounds.push(Number.parseInt(c.round, 10));
          instIds.push(instId);
          progIds.push(progId);
          quotas.push(c.quota);
          seatTypes.push(c.seat_type);
          genders.push(c.gender);
          openRanks.push(parseNullableInt(c.open_rank));
          closeRanks.push(parseNullableInt(c.close_rank));
          rankBases.push(c.rank_basis);
          sourceFiles.push(c.source_file);
          sourceShas.push(c.source_sha256);
          sourceUrls.push(
            c.source_url || sourceUrlBySha.get(c.source_sha256) || "https://josaa.nic.in"
          );
        }

        await tx.$executeRaw`
          INSERT INTO "Cutoff" (
            "id", "year", "round", "instituteId", "programId",
            "quota", "seatType", "gender", "openRank", "closeRank",
            "rankBasis", "sourceFile", "sourceSha256", "sourceUrl"
          )
          SELECT
            u.id,
            u.year,
            u.round,
            u.inst_id,
            u.prog_id,
            u.quota::"Quota",
            u.seat_type,
            u.gender::"Gender",
            u.open_rank,
            u.close_rank,
            u.rank_basis::"RankBasis",
            u.source_file,
            u.source_sha256,
            u.source_url
          FROM UNNEST(
            ${ids}::text[],
            ${years}::int4[],
            ${rounds}::int4[],
            ${instIds}::text[],
            ${progIds}::text[],
            ${quotas}::text[],
            ${seatTypes}::text[],
            ${genders}::text[],
            ${openRanks}::int4[],
            ${closeRanks}::int4[],
            ${rankBases}::text[],
            ${sourceFiles}::text[],
            ${sourceShas}::text[],
            ${sourceUrls}::text[]
          ) AS u(
            id, year, round, inst_id, prog_id, quota, seat_type, gender,
            open_rank, close_rank, rank_basis, source_file, source_sha256, source_url
          )
          ON CONFLICT ("year", "round", "programId", "quota", "seatType", "gender")
          DO UPDATE SET
            "instituteId" = EXCLUDED."instituteId",
            "openRank" = EXCLUDED."openRank",
            "closeRank" = EXCLUDED."closeRank",
            "rankBasis" = EXCLUDED."rankBasis",
            "sourceFile" = EXCLUDED."sourceFile",
            "sourceSha256" = EXCLUDED."sourceSha256",
            "sourceUrl" = EXCLUDED."sourceUrl"
        `;
      }

      // 4. Record DataRun metadata
      await tx.dataRun.create({
        data: {
          gitCommit,
          status: String(reportJson.status ?? "SUCCESS"),
          rowCounts: {
            institutes: institutes.length,
            programs: programs.length,
            cutoffs: cutoffs.length,
          } as Prisma.InputJsonValue,
          reportJson: reportJson as Prisma.InputJsonValue,
        },
      });
    },
    {
      maxWait: 10_000,
      timeout: 180_000,
    }
  );

  console.log(
    `Seeded ${institutes.length} institutes, ${programs.length} programs, ${cutoffs.length} cutoffs.`
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
