# JoSAA Finder

Find Indian government engineering colleges (IITs, NITs, IIITs, and GFTIs) you can target based on your JEE Main CRL or JEE Advanced AIR, category, gender, and home-state quota — powered by official JoSAA Opening and Closing Rank data.

- **Free & Private**: No login, no ads, and zero personal data stored.
- **Official Cutoffs**: Built directly from JoSAA Opening Rank (OR) and Closing Rank (CR) tables across rounds and years.
- **Smart Bucketing**: Groups matches into **Likely** (`rank ≤ OR`), **Possible** (`OR < rank ≤ CR`), and **Reach** (`CR < rank ≤ 1.05 × CR`) with Home State (`HS`), All India (`AI`), and Other State (`OS`) labels.

## Quick Start

Run the entire stack (dependencies, PostgreSQL 16, official JoSAA data pipeline, tests, and production build) with one command:

```bash
make all && pnpm start
```

Then open [http://localhost:3000](http://localhost:3000) in your browser. (For hot-reload development, run `make dev`.)

---

## For Maintainers: Refreshing Official JoSAA Data

To fetch the latest official JoSAA cutoffs, parse, normalize, validate, and re-seed PostgreSQL:

```bash
make data
```

Optional environment overrides:
- `JOSAA_YEARS="2024,2025,2026"` — control which counselling years are fetched.
- `pipeline/.venv/bin/python -m pipeline.fetch_josaa --refresh` — bypass local `data/raw/` cache.

If any validation rule in `pipeline/validate.py` fails, `data/processed/` is preserved untouched and a failure report is written to `data/processed/last_run_report.json`. Automated weekly/daily refreshes are configured in `.github/workflows/refresh-data.yml`.
