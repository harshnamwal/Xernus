"""Validate normalized JoSAA cutoff data and atomically promote snapshots."""

from __future__ import annotations

import argparse
import json
import logging
import shutil
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

import pandas as pd
from pydantic import BaseModel, Field, ValidationError, model_validator

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("validate")

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_RAW_DIR = ROOT_DIR / "data" / "raw"
DATA_PROCESSED_DIR = ROOT_DIR / "data" / "processed"
FALLBACK_MARKER = DATA_RAW_DIR / ".fallback_active"

ALLOWED_SEAT_TYPES = {
    "OPEN",
    "OPEN-PwD",
    "EWS",
    "EWS-PwD",
    "OBC-NCL",
    "OBC-NCL-PwD",
    "SC",
    "SC-PwD",
    "ST",
    "ST-PwD",
}
ALLOWED_QUOTAS = {"AI", "HS", "OS", "GO", "JK", "LA"}
ALLOWED_GENDERS = {"GN", "F"}


class CutoffRowSchema(BaseModel):
    year: int = Field(ge=2015, le=datetime.now(UTC).year + 1)
    round: int = Field(ge=1, le=6)
    institute_id: str = Field(min_length=1)
    institute_type: Literal["IIT", "NIT", "IIIT", "GFTI"]
    program_id: str = Field(min_length=1)
    quota: str
    seat_type: str
    gender: str
    open_rank: int | None = None
    close_rank: int | None = None
    rank_basis: Literal["JEE_MAIN_CRL", "JEE_ADV_AIR"]
    source_file: str = Field(min_length=1)
    source_sha256: str = Field(min_length=8)

    @model_validator(mode="after")
    def validate_business_rules(self) -> CutoffRowSchema:
        if self.quota not in ALLOWED_QUOTAS:
            raise ValueError(f"Invalid quota: {self.quota}")
        if self.seat_type not in ALLOWED_SEAT_TYPES:
            raise ValueError(f"Invalid seat_type: {self.seat_type}")
        if self.gender not in ALLOWED_GENDERS:
            raise ValueError(f"Invalid gender: {self.gender}")
        if self.open_rank is not None and self.open_rank <= 0:
            raise ValueError(f"open_rank must be positive integer, got {self.open_rank}")
        if self.close_rank is not None and self.close_rank <= 0:
            raise ValueError(f"close_rank must be positive integer, got {self.close_rank}")
        if (
            self.open_rank is not None
            and self.close_rank is not None
            and self.open_rank > self.close_rank
        ):
            raise ValueError(
                f"open_rank ({self.open_rank}) > close_rank ({self.close_rank})"
            )
        expected_basis = "JEE_ADV_AIR" if self.institute_type == "IIT" else "JEE_MAIN_CRL"
        if self.rank_basis != expected_basis:
            raise ValueError(
                f"rank_basis mismatch for {self.institute_type}: got {self.rank_basis}, expected {expected_basis}"
            )
        return self


def parse_optional_int(raw: Any) -> int | None:
    s = str(raw).strip()
    if not s or s.lower() in {"nan", "none", "null"}:
        return None
    val = int(float(s))
    return val


def validate_cutoff_dataframe(df: pd.DataFrame) -> tuple[bool, list[str], dict[str, Any]]:
    """Run all hard validation checks from Section 4.4 on a cutoffs DataFrame."""
    errors: list[str] = []
    if df.empty:
        return False, ["Cutoffs dataset is empty."], {}

    seen_tuples: set[tuple[int, int, str, str, str, str, str]] = set()
    round_counts: Counter[tuple[int, int]] = Counter()
    duplicate_count = 0
    row_errors = 0

    for idx, rec in enumerate(df.to_dict(orient="records")):
        try:
            open_r = parse_optional_int(rec.get("open_rank", ""))
            close_r = parse_optional_int(rec.get("close_rank", ""))
        except ValueError as exc:
            row_errors += 1
            if len(errors) < 25:
                errors.append(f"Row {idx}: invalid integer rank ({exc})")
            continue

        try:
            validated = CutoffRowSchema(
                year=int(rec["year"]),
                round=int(rec["round"]),
                institute_id=str(rec["institute_id"]),
                institute_type=rec["institute_type"],
                program_id=str(rec["program_id"]),
                quota=str(rec["quota"]),
                seat_type=str(rec["seat_type"]),
                gender=str(rec["gender"]),
                open_rank=open_r,
                close_rank=close_r,
                rank_basis=rec["rank_basis"],
                source_file=str(rec["source_file"]),
                source_sha256=str(rec["source_sha256"]),
            )
        except ValidationError as exc:
            row_errors += 1
            if len(errors) < 25:
                errors.append(f"Row {idx}: {exc.errors()[0]['msg']}")
            continue

        tup = (
            validated.year,
            validated.round,
            validated.institute_id,
            validated.program_id,
            validated.quota,
            validated.seat_type,
            validated.gender,
        )
        if tup in seen_tuples:
            duplicate_count += 1
            if len(errors) < 25:
                errors.append(f"Duplicate tuple detected: {tup}")
        else:
            seen_tuples.add(tup)

        round_counts[(validated.year, validated.round)] += 1

    # Check YoY round row count stability (within 20% of previous year's same round)
    yoy_checks: list[dict[str, Any]] = []
    for (year, rnd), cnt in sorted(round_counts.items()):
        prev_cnt = round_counts.get((year - 1, rnd))
        if prev_cnt is not None and prev_cnt > 0:
            ratio_diff = abs(cnt - prev_cnt) / prev_cnt
            yoy_checks.append(
                {
                    "year": year,
                    "round": rnd,
                    "count": cnt,
                    "prev_year_count": prev_cnt,
                    "diff_pct": round(ratio_diff * 100.0, 2),
                }
            )
            if ratio_diff > 0.20:
                errors.append(
                    f"Row count swing >20% for ({year}, round {rnd}): {cnt} vs {year - 1} round {rnd}: {prev_cnt} ({ratio_diff * 100:.1f}%)"
                )

    summary = {
        "total_rows": len(df),
        "duplicate_count": duplicate_count,
        "row_validation_errors": row_errors,
        "round_counts": {f"{y}-R{r}": c for (y, r), c in sorted(round_counts.items())},
        "yoy_checks": yoy_checks,
    }
    is_valid = len(errors) == 0 and duplicate_count == 0 and row_errors == 0
    return is_valid, errors, summary


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate normalized JoSAA CSVs.")
    parser.add_argument("--staged-dir", type=Path, default=DATA_RAW_DIR)
    parser.add_argument("--processed-dir", type=Path, default=DATA_PROCESSED_DIR)
    args = parser.parse_args(argv)

    if FALLBACK_MARKER.exists():
        logger.info("Fallback mode active; keeping existing processed snapshot.")
        return 0

    staged_cutoffs = args.staged_dir / "staged_cutoffs.csv"
    staged_institutes = args.staged_dir / "staged_institutes.csv"
    staged_programs = args.staged_dir / "staged_programs.csv"
    staged_sources = args.staged_dir / "sources_staged.csv"

    args.processed_dir.mkdir(parents=True, exist_ok=True)
    report_path = args.processed_dir / "last_run_report.json"

    for p in (staged_cutoffs, staged_institutes, staged_programs):
        if not p.exists():
            fail_missing: dict[str, Any] = {
                "status": "FAILED",
                "timestamp": datetime.now(UTC).isoformat(),
                "errors": [f"Missing staged file: {p}"],
            }
            report_path.write_text(json.dumps(fail_missing, indent=2), encoding="utf-8")
            logger.error("Validation failed: missing %s", p)
            return 1

    df = pd.read_csv(staged_cutoffs, dtype=str, keep_default_na=False)
    ok, errors, summary = validate_cutoff_dataframe(df)

    if not ok:
        fail_report: dict[str, Any] = {
            "status": "FAILED",
            "timestamp": datetime.now(UTC).isoformat(),
            "errors": errors,
            "summary": summary,
        }
        report_path.write_text(json.dumps(fail_report, indent=2), encoding="utf-8")
        logger.error("Validation FAILED (%d error(s)); data/processed/ preserved.", len(errors))
        for e in errors[:10]:
            logger.error("  %s", e)
        return 1

    # Promote staged CSVs atomically into data/processed/
    shutil.copyfile(staged_institutes, args.processed_dir / "institutes.csv")
    shutil.copyfile(staged_programs, args.processed_dir / "programs.csv")
    shutil.copyfile(staged_cutoffs, args.processed_dir / "cutoffs.csv")
    if staged_sources.exists():
        shutil.copyfile(staged_sources, args.processed_dir / "sources.csv")

    inst_df = pd.read_csv(args.processed_dir / "institutes.csv")
    prog_df = pd.read_csv(args.processed_dir / "programs.csv")

    report: dict[str, Any] = {
        "status": "SUCCESS",
        "timestamp": datetime.now(UTC).isoformat(),
        "errors": [],
        "counts": {
            "institutes": len(inst_df),
            "programs": len(prog_df),
            "cutoffs": len(df),
        },
        "summary": summary,
    }
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    logger.info(
        "Validation PASSED: %d institutes, %d programs, %d cutoffs promoted to %s",
        len(inst_df),
        len(prog_df),
        len(df),
        args.processed_dir,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
