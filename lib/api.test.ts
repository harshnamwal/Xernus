import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { checkInMemoryRateLimit, resetInMemoryRateLimiter } from "./rate-limit";

const mockFindManyCutoff = vi.fn();
const mockCountCutoff = vi.fn();
const mockQueryRaw = vi.fn();
const mockFindFirstDataRun = vi.fn();
const mockFindManyInstitute = vi.fn();
const mockCountInstitute = vi.fn();
const mockFindUniqueInstitute = vi.fn();
const mockFindManyProgram = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    cutoff: {
      findMany: mockFindManyCutoff,
      count: mockCountCutoff,
    },
    dataRun: {
      findFirst: mockFindFirstDataRun,
    },
    institute: {
      findMany: mockFindManyInstitute,
      count: mockCountInstitute,
      findUnique: mockFindUniqueInstitute,
    },
    program: {
      findMany: mockFindManyProgram,
    },
  },
}));

describe("API routes validation, headers, pagination, and rate limiting", () => {
  beforeEach(() => {
    resetInMemoryRateLimiter();
    vi.clearAllMocks();
  });

  it("GET /api/meta returns years, rounds, timestamp, and cache headers", async () => {
    mockFindManyCutoff
      .mockResolvedValueOnce([{ year: 2026 }, { year: 2025 }])
      .mockResolvedValueOnce([{ round: 1 }, { round: 2 }, { round: 6 }]);
    mockCountCutoff.mockResolvedValueOnce(120000);
    mockFindFirstDataRun.mockResolvedValueOnce({
      id: "run_1",
      timestamp: new Date("2026-12-04T00:00:00.000Z"),
    });

    const { GET } = await import("@/app/api/meta/route");
    const req = new NextRequest("http://localhost:3000/api/meta");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=86400, stale-while-revalidate=604800"
    );
    const body = await res.json();
    expect(body).toEqual({
      years: [2026, 2025],
      rounds: [1, 2, 6],
      lastUpdated: "2026-12-04T00:00:00.000Z",
      dataRunId: "run_1",
      rowCount: 120000,
    });
  });

  it("GET /api/eligible rejects invalid rank/domicile/exam with 400 field errors", async () => {
    const { GET } = await import("@/app/api/eligible/route");
    const req = new NextRequest(
      "http://localhost:3000/api/eligible?exam=INVALID&rank=0&category=GEN&gender=MALE&domicileState=Mars&year=2025"
    );
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.fieldErrors).toHaveProperty("exam");
    expect(body.fieldErrors).toHaveProperty("rank");
    expect(body.fieldErrors).toHaveProperty("domicileState");
  });

  it("GET /api/eligible returns paginated matches and counts with Cache-Control", async () => {
    mockFindManyInstitute.mockResolvedValueOnce([
      {
        id: "nit-trichy",
        name: "National Institute of Technology, Tiruchirappalli",
        shortName: "NIT Trichy",
        type: "NIT",
        state: "Tamil Nadu",
        city: "Tiruchirappalli",
      },
      {
        id: "nit-warangal",
        name: "National Institute of Technology, Warangal",
        shortName: "NIT Warangal",
        type: "NIT",
        state: "Telangana",
        city: "Warangal",
      },
    ]);
    mockFindManyProgram.mockResolvedValueOnce([
      {
        id: "p1",
        instituteId: "nit-trichy",
        name: "Computer Science and Engineering",
        branchCode: "CSE",
        degree: "BTECH",
        durationYears: 4,
      },
      {
        id: "p2",
        instituteId: "nit-warangal",
        name: "Mechanical Engineering",
        branchCode: "ME",
        degree: "BTECH",
        durationYears: 4,
      },
    ]);
    mockQueryRaw.mockResolvedValueOnce([
      {
        instituteId: "nit-trichy",
        programId: "p1",
        quota: "OS",
        seatType: "OBC-NCL",
        gender: "GN",
        rounds: [1],
        opens: [10000],
        closes: [18000],
        sfiles: ["r1.html"],
        sshas: ["sha1"],
        surls: ["https://josaa.nic.in"],
      },
      {
        instituteId: "nit-warangal",
        programId: "p2",
        quota: "OS",
        seatType: "OBC-NCL",
        gender: "GN",
        rounds: [1],
        opens: [16000],
        closes: [24000],
        sfiles: ["r1.html"],
        sshas: ["sha1"],
        surls: ["https://josaa.nic.in"],
      },
    ]);

    const { GET } = await import("@/app/api/eligible/route");
    const req = new NextRequest(
      "http://localhost:3000/api/eligible?exam=JEE_MAIN&rank=15000&category=OBC-NCL&gender=MALE&domicileState=Haryana&year=2025&round=ALL&limit=1&page=1"
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "public, s-maxage=86400, stale-while-revalidate=604800"
    );
    const body = await res.json();
    expect(body.counts).toEqual({ LIKELY: 1, POSSIBLE: 1, REACH: 0 });
    expect(body.matches).toHaveLength(1);
    expect(body.totalMatches).toBe(2);
    expect(body.hasMore).toBe(true);
  });

  it("GET /api/institutes paginates and validates type filter", async () => {
    mockCountInstitute.mockResolvedValueOnce(1);
    mockFindManyInstitute.mockResolvedValueOnce([
      {
        id: "nit-kurukshetra",
        name: "National Institute of Technology, Kurukshetra",
        shortName: "NIT Kurukshetra",
        type: "NIT",
        state: "Haryana",
        city: "Kurukshetra",
        website: "https://www.nitkkr.ac.in",
        _count: { programs: 10 },
      },
    ]);

    const { GET } = await import("@/app/api/institutes/route");
    const badReq = new NextRequest("http://localhost:3000/api/institutes?type=BAD");
    expect((await GET(badReq)).status).toBe(400);

    const req = new NextRequest("http://localhost:3000/api/institutes?type=NIT&state=Haryana");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items[0].shortName).toBe("NIT Kurukshetra");
  });

  it("enforces 60 requests per minute token bucket rate limit", async () => {
    for (let i = 0; i < 60; i++) {
      const ok = checkInMemoryRateLimit("10.0.0.5", 100_000);
      expect(ok.allowed).toBe(true);
    }
    const blocked = checkInMemoryRateLimit("10.0.0.5", 100_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);

    // After 60s window passes, tokens refill
    const refilled = checkInMemoryRateLimit("10.0.0.5", 160_000);
    expect(refilled.allowed).toBe(true);
  });
});
