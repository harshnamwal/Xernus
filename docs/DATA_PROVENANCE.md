# Data Provenance & Attribution

All cutoff records and participating institute metadata in JoSAA Finder originate directly from official portals operated by the **Joint Seat Allocation Authority (JoSAA)** and **NIC**.

## Official Sources Discovered

Discovery entrypoint: `https://josaa.nic.in/or-cr/` and `https://josaa.nic.in/participating-institutes/`

1. **Previous Years Opening & Closing Ranks Portal**:
   - `https://josaa.admissions.nic.in/applicant/seatmatrix/openingclosingrankarchieve.aspx`
   - Used for **2024** (Rounds 1–5) and **2025** (Rounds 1–6), split across institute groups (`IIT`, `NIT`, `3IT` → `IIIT`, `CFI` → `GFTI`).
2. **Current Year Opening & Closing Ranks Portal**:
   - `https://josaa.admissions.nic.in/Applicant/SeatAllotmentResult/currentorcr.aspx`
   - Used for **2026** (Rounds 1–5), split across institute groups (`IIT`, `NIT`, `3IT` → `IIIT`, `CFI` → `GFTI`).
3. **Participating Institutes Directory**:
   - `https://josaa.admissions.nic.in/applicant/seatmatrix/instituteview.aspx`
   - Used to verify official institute names, addresses, states, cities, and website links.

## Loaded Snapshot Summary

- **Snapshot Timestamp (UTC)**: `2026-12-04T06:58:54Z`
- **Source Files Indexed**: `64` official JoSAA files (`data/processed/sources.csv`, each tagged with `source_url`, `year`, `round`, `institute_group`, `source_file`, and `source_sha256`).
- **Institutes**: `138` (`23` IITs, `32` NITs/IIEST, `26` IIITs, `57` GFTIs) — `0` unmapped institutes (`0.00%`).
- **Programs**: `1,084` normalized academic programs with degree and branch codes.
- **Cutoff Rows**: `194,328` total rows:
  - **2024** (Rounds 1–5): `56,913` rows
  - **2025** (Rounds 1–6): `72,183` rows
  - **2026** (Rounds 1–5): `65,232` rows

## Fallback Policy

When `josaa.nic.in` or `josaa.admissions.nic.in` is unreachable during a pipeline run:
- `pipeline/fetch_josaa.py` detects the network failure, preserves the last committed `data/processed/` CSV snapshot without overwriting it, writes a `"FALLBACK_USED"` status report to `data/processed/last_run_report.json`, and allows seeding from the verified committed snapshot.
- During the initial live setup on `2026-12-04`, all 64 official JoSAA source files were fetched live with zero fallback required.

## Auditability

Every row in `data/processed/cutoffs.csv` and PostgreSQL `"Cutoff"` preserves its `source_file`, `source_sha256`, and `source_url`, as well as raw strings (`institute_name_raw`, `program_name_raw`, `open_rank_raw`, `close_rank_raw` in CSV) alongside normalized numeric bounds.
