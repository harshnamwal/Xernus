# Engineering Assumptions & Decisions

Every autonomous engineering decision made during implementation is recorded below:

1. **Live JoSAA Source Format Discovery (`josaa.nic.in/or-cr/`)**:
   - Inspecting `https://josaa.nic.in/or-cr/` revealed that JoSAA currently publishes Opening & Closing Ranks through two official ASP.NET WebForms portals on `josaa.admissions.nic.in` (`currentorcr.aspx` for 2026 Rounds 1–5 and `openingclosingrankarchieve.aspx` for 2016–2025) alongside `instituteview.aspx` for participating institute addresses/websites, rather than static per-round PDFs.
   - Decision: `pipeline/fetch_josaa.py` scrapes `josaa.nic.in` dynamically to discover all `.pdf` links AND the official ASPX OR-CR endpoints, downloading separated files per `(year, round, institute_type)` (`IIT`, `NIT`, `3IT` -> `IIIT`, `CFI` -> `GFTI`). `pipeline/parse_cutoffs.py` implements full extraction for both PDFs (`pdfplumber` table extraction + word-position clustering fallback, tested with committed fixture PDFs) and official JoSAA HTML tables.

2. **Years Covered by Default Pipeline Run**:
   - Fetching all 11 historical years (2016–2026) on every setup run produces ~600,000+ rows and slows CI/local runs.
   - Decision: By default (`JOSAA_YEARS` unset), `fetch_josaa.py` fetches the latest 2 archive years plus the current year (`2024`, `2025`, `2026`), guaranteeing at least one full 6-round year (`2025`) plus consecutive years (`2024`, `2025`, `2026`) for year-over-year 20% row-count validation and multi-year cutoff charts. Setting `JOSAA_YEARS` overrides this cleanly.

3. **Additional Official JoSAA Quotas (`JK`, `LA`)**:
   - Live JoSAA data includes `AI`, `HS`, `OS`, `GO`, plus `JK` (Jammu & Kashmir) and `LA` (Ladakh) supernumerary quotas in NIT+ tables.
   - Decision: Added `JK` and `LA` to Prisma's `Quota` enum and `lib/eligibility.ts` (`JK` matches Jammu and Kashmir domicile; `LA` matches Ladakh domicile; `GO` matches Goa domicile) rather than dropping official rows.

4. **Seat Type Normalization**:
   - JoSAA prints PwD seat types with spaces and parentheses (e.g., `OPEN (PwD)`, `OBC-NCL (PwD)`).
   - Decision: `pipeline/normalize.py` normalizes them to canonical hyphenated tokens (`OPEN-PwD`, `EWS-PwD`, `OBC-NCL-PwD`, `SC-PwD`, `ST-PwD`) matching Sections 4.2 and 6.2.

5. **Sorting Direction for Closing Rank Selectivity (Section 6.7)**:
   - Section 6.7 specifies: `"then by close_rank descending (more selective first)"`. In JEE, smaller rank numbers (`closeRank = 68`) are more selective than larger rank numbers (`closeRank = 18000`).
   - Decision: Following the explicit parenthetical `(more selective first)`, `lib/eligibility.ts` sorts `closeRank` in ascending numerical order (Rank 68 before Rank 18,000), with `null` values sorted last.

6. **Reach Bucket Integer Arithmetic & `round = ALL` Fallback**:
   - To avoid IEEE-754 floating-point edge discrepancies in `rank <= close_rank * 1.05`, `classifyRank` evaluates `rank * 100 <= closeRank * 105`.
   - For `round = ALL`, `evaluateEligibility` picks the earliest round where the candidate is `LIKELY` or `POSSIBLE`; if the candidate never reaches `POSSIBLE` in any round for that tuple, it falls back to the earliest round where the candidate is in the `REACH` band.

7. **Local PostgreSQL 16 Execution Without Docker Daemon**:
   - On hosts without a Docker daemon running (including this build machine), `Makefile` `setup` automatically checks Docker Compose first and falls back seamlessly to local Homebrew PostgreSQL 16 (`pg_isready` + `psql` role/database creation), while `docker-compose.yml` and `Dockerfile` remain standard for container environments.

8. **Python 3.12 Virtual Environment & `pnpm` v12 Build Allowlist**:
   - `uv venv` explicitly pins Python 3.12 (`--python 3.12`) for binary wheel compatibility (`rapidfuzz`, `pandas`, `lxml`), and `pnpm-workspace.yaml` enables `allowBuilds` for `@prisma/client`, `@prisma/engines`, `esbuild`, `prisma`, `sharp`, and `unrs-resolver` so `make setup` runs non-interactively on clean clones.

9. **Mixed Regular + Preparatory (`P`) IIT Rank Scale Rows**:
   - Official JoSAA IIT cutoffs contain a small subset of rows (104 rows across 2024–2026) where the Opening Rank is from the regular category/PwD rank list and the Closing Rank carries a `P` suffix from the separate IIT Preparatory Course rank list (e.g. `open_rank = 1802`, `close_rank = 44P`).
   - Decision: When `open_rank` is a regular rank and `close_rank` is a Preparatory (`P`/`P*`) rank with `open_rank > close_rank`, `normalize.py` preserves `open_rank_raw` and `close_rank_raw` (`"44P"`) for auditability while clearing `close_rank` to null (`""`) so regular-list candidates are not matched against Preparatory list numbers and `validate.py` continues to enforce `open_rank <= close_rank` strictly without relaxation. Rows where both ranks are Preparatory (`50P`..`165P`) retain both numeric bounds.
