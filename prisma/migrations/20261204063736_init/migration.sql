-- CreateEnum
CREATE TYPE "InstituteType" AS ENUM ('IIT', 'NIT', 'IIIT', 'GFTI');

-- CreateEnum
CREATE TYPE "Quota" AS ENUM ('AI', 'HS', 'OS', 'GO', 'JK', 'LA');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('GN', 'F');

-- CreateEnum
CREATE TYPE "RankBasis" AS ENUM ('JEE_MAIN_CRL', 'JEE_ADV_AIR');

-- CreateEnum
CREATE TYPE "Degree" AS ENUM ('BTECH', 'BARCH', 'BPLAN', 'DUAL', 'INTEGRATED_MTECH', 'OTHER');

-- CreateTable
CREATE TABLE "Institute" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "type" "InstituteType" NOT NULL,
    "state" TEXT NOT NULL,
    "city" TEXT,
    "website" TEXT,

    CONSTRAINT "Institute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Program" (
    "id" TEXT NOT NULL,
    "instituteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "branchCode" TEXT,
    "degree" "Degree" NOT NULL,
    "durationYears" INTEGER,

    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cutoff" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "round" INTEGER NOT NULL,
    "instituteId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "quota" "Quota" NOT NULL,
    "seatType" TEXT NOT NULL,
    "gender" "Gender" NOT NULL,
    "openRank" INTEGER,
    "closeRank" INTEGER,
    "rankBasis" "RankBasis" NOT NULL,
    "sourceFile" TEXT NOT NULL,
    "sourceSha256" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "Cutoff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataRun" (
    "id" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gitCommit" TEXT,
    "rowCounts" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "reportJson" JSONB NOT NULL,

    CONSTRAINT "DataRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Institute_name_key" ON "Institute"("name");

-- CreateIndex
CREATE INDEX "Institute_type_state_idx" ON "Institute"("type", "state");

-- CreateIndex
CREATE UNIQUE INDEX "Program_instituteId_name_degree_key" ON "Program"("instituteId", "name", "degree");

-- CreateIndex
CREATE INDEX "Cutoff_year_round_rankBasis_seatType_quota_idx" ON "Cutoff"("year", "round", "rankBasis", "seatType", "quota");

-- CreateIndex
CREATE INDEX "Cutoff_instituteId_year_round_idx" ON "Cutoff"("instituteId", "year", "round");

-- CreateIndex
CREATE UNIQUE INDEX "Cutoff_year_round_programId_quota_seatType_gender_key" ON "Cutoff"("year", "round", "programId", "quota", "seatType", "gender");

-- CreateIndex
CREATE INDEX "DataRun_timestamp_idx" ON "DataRun"("timestamp" DESC);

-- AddForeignKey
ALTER TABLE "Program" ADD CONSTRAINT "Program_instituteId_fkey" FOREIGN KEY ("instituteId") REFERENCES "Institute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cutoff" ADD CONSTRAINT "Cutoff_instituteId_fkey" FOREIGN KEY ("instituteId") REFERENCES "Institute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cutoff" ADD CONSTRAINT "Cutoff_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
