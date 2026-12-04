import { performance } from "node:perf_hooks";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3000";
const QUERIES = [
  "/api/eligible?exam=JEE_MAIN&rank=15000&category=OBC-NCL&pwd=false&gender=MALE&domicileState=Haryana&year=2025&round=ALL",
  "/api/eligible?exam=JEE_MAIN&rank=8500&category=GEN&pwd=false&gender=FEMALE&domicileState=Maharashtra&year=2025&round=ALL",
  "/api/eligible?exam=JEE_MAIN&rank=42000&category=SC&pwd=false&gender=MALE&domicileState=Tamil+Nadu&year=2025&round=6",
  "/api/eligible?exam=JEE_ADVANCED&rank=3200&category=GEN&pwd=false&gender=MALE&domicileState=Delhi&year=2025&round=ALL",
  "/api/eligible?exam=JEE_MAIN&rank=18000&category=EWS&pwd=false&gender=FEMALE&domicileState=Uttar+Pradesh&year=2026&round=ALL",
];

async function run() {
  // Warm up connection pool & query cache with 3 warm requests
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`${BASE_URL}${QUERIES[i % QUERIES.length]}`);
    if (!res.ok) throw new Error(`Warmup failed: ${res.status}`);
    await res.json();
  }

  const timings = [];
  const iterations = 40;
  for (let i = 0; i < iterations; i++) {
    const q = QUERIES[i % QUERIES.length];
    const t0 = performance.now();
    const res = await fetch(`${BASE_URL}${q}`);
    const body = await res.json();
    const elapsed = performance.now() - t0;
    if (!res.ok || !Array.isArray(body.matches)) {
      throw new Error(`Request failed on ${q}: status=${res.status}`);
    }
    timings.push(elapsed);
  }

  timings.sort((a, b) => a - b);
  const p50 = timings[Math.floor(timings.length * 0.5)];
  const p95 = timings[Math.floor(timings.length * 0.95) - 1];
  const max = timings[timings.length - 1];

  console.log(
    JSON.stringify({
      samples: iterations,
      p50Ms: Number(p50.toFixed(2)),
      p95Ms: Number(p95.toFixed(2)),
      maxMs: Number(max.toFixed(2)),
    })
  );

  if (p95 >= 300) {
    console.error(`FAIL: p95 latency ${p95.toFixed(2)}ms exceeds 300ms threshold`);
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
