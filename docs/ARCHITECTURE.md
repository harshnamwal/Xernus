# Architecture

## System Overview

JoSAA Finder is split into two cleanly decoupled layers:

1. **Offline/Scheduled Python 3.12 Data Pipeline (`/pipeline`)**:
   - `fetch_josaa.py` scrapes `https://josaa.nic.in` and `/or-cr/` to discover live Opening & Closing Rank endpoints and Participating Institutes directory (`instituteview.aspx`), caching raw artifacts by SHA-256 under `data/raw/`.
   - `parse_cutoffs.py` parses both official PDFs (`pdfplumber` table extraction with automatic word-position clustering fallback) and JoSAA ASP.NET HTML tables (`BeautifulSoup` + `lxml`), preserving raw cell strings and mapping dashes/blanks to `null`.
   - `normalize.py` maps institutes and programs through `pipeline/config/institute_aliases.yaml` and `program_aliases.yaml` (exact match then `rapidfuzz` `token_set_ratio >= 92`), enforces canonical seat types and quotas, and writes staging CSVs under `data/raw/`.
   - `validate.py` validates every row via Pydantic v2 plus cross-round/YoY checks before atomically promoting snapshots into `data/processed/`.
   - `load.py` executes `prisma/seed.ts`, which idempotently upserts `Institute`, `Program`, `Cutoff`, and `DataRun` records in a single PostgreSQL transaction using parameterized `UNNEST` batches.

2. **Next.js App Router + PostgreSQL 16 Web Application**:
   - **Core Logic (`lib/eligibility.ts`)**: Pure, side-effect-free TypeScript module implementing exam/rank-basis filtering, category + `OPEN` fallback, strict PwD exclusivity, gender supernumerary matching, `AI`/`HS`/`OS`/`GO`/`JK`/`LA` quota separation, `LIKELY`/`POSSIBLE`/`REACH` bucketing, `round = ALL` round collapsing with trend tracking, and multi-key sorting.
   - **Validation & Rate Limiting (`lib/validation.ts`, `lib/rate-limit.ts`)**: Zod schemas shared by client forms, SSR pages, and REST endpoints; 60 req/min per IP token bucket (in-memory locally, Upstash Redis when configured).
   - **REST APIs (`/api/meta`, `/api/institutes`, `/api/eligible`, `/api/colleges/[id]`)**: JSON endpoints with `Cache-Control: public, max-age=300, stale-while-revalidate=3600`, parameterized Prisma queries, and zero PII logging.
   - **UI (`app/` & `components/`)**: Neo-Brutalist Swiss-grid layout with light/dark theme support, accessible React Hook Form + Zod predictor, TanStack Table + virtualized results view (`> 200` rows), mobile card collapse (`< 640px`), CSV export, print stylesheet, and Recharts round-by-round history charts on `/colleges/[id]`.
