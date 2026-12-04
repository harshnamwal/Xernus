"""Normalize institute names, program names, seat types, quotas, and genders."""

from __future__ import annotations

import argparse
import csv
import hashlib
import logging
import re
import sys
from pathlib import Path
from typing import Any

import pandas as pd
import yaml
from bs4 import BeautifulSoup
from rapidfuzz import fuzz, process

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("normalize")

ROOT_DIR = Path(__file__).resolve().parent.parent
CONFIG_DIR = Path(__file__).resolve().parent / "config"
DATA_RAW_DIR = ROOT_DIR / "data" / "raw"
DATA_PROCESSED_DIR = ROOT_DIR / "data" / "processed"
FALLBACK_MARKER = DATA_RAW_DIR / ".fallback_active"

SEAT_TYPE_MAP: dict[str, str] = {
    "OPEN": "OPEN",
    "OPEN (PWD)": "OPEN-PwD",
    "OPEN-PWD": "OPEN-PwD",
    "EWS": "EWS",
    "EWS (PWD)": "EWS-PwD",
    "EWS-PWD": "EWS-PwD",
    "GEN-EWS": "EWS",
    "GEN-EWS (PWD)": "EWS-PwD",
    "OBC-NCL": "OBC-NCL",
    "OBC-NCL (PWD)": "OBC-NCL-PwD",
    "OBC-NCL-PWD": "OBC-NCL-PwD",
    "SC": "SC",
    "SC (PWD)": "SC-PwD",
    "SC-PWD": "SC-PwD",
    "ST": "ST",
    "ST (PWD)": "ST-PwD",
    "ST-PWD": "ST-PwD",
}

GENDER_MAP: dict[str, str] = {
    "GENDER-NEUTRAL": "GN",
    "GN": "GN",
    "FEMALE-ONLY (INCLUDING SUPERNUMERARY)": "F",
    "FEMALE-ONLY": "F",
    "F": "F",
}

STATE_CANONICAL_MAP: dict[str, str] = {
    "chhatisgarh": "Chhattisgarh",
    "gujrat": "Gujarat",
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "j&k": "Jammu and Kashmir",
    "jammu & kashmir": "Jammu and Kashmir",
    "jammu and kashmir": "Jammu and Kashmir",
    "new delhi": "Delhi",
    "nct of delhi": "Delhi",
    "delhi": "Delhi",
    "daman": "Dadra and Nagar Haveli and Daman and Diu",
    "diu": "Dadra and Nagar Haveli and Daman and Diu",
}

INDIAN_STATES = [
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhattisgarh",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
    "Andaman and Nicobar Islands",
    "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi",
    "Jammu and Kashmir",
    "Ladakh",
    "Lakshadweep",
    "Puducherry",
]


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "unknown"


def clean_key(value: str) -> str:
    return re.sub(r"\s+", " ", value.replace("\xa0", " ")).strip().lower()


def load_institute_config(
    config_path: Path,
) -> tuple[dict[str, dict[str, Any]], dict[str, str], list[str]]:
    data = yaml.safe_load(config_path.read_text(encoding="utf-8")) or {}
    by_canonical: dict[str, dict[str, Any]] = {}
    alias_lookup: dict[str, str] = {}
    search_pool: list[str] = []

    for entry in data.get("institutes", []):
        cname = str(entry["canonical_name"]).strip()
        by_canonical[cname] = entry
        alias_lookup[clean_key(cname)] = cname
        search_pool.append(cname)
        for alias in entry.get("aliases", []):
            alias_str = str(alias).strip()
            if alias_str:
                alias_lookup[clean_key(alias_str)] = cname
                search_pool.append(alias_str)

    return by_canonical, alias_lookup, search_pool


def load_program_config(
    config_path: Path,
) -> tuple[dict[str, dict[str, Any]], dict[str, str], list[str]]:
    data = yaml.safe_load(config_path.read_text(encoding="utf-8")) or {}
    by_canonical: dict[str, dict[str, Any]] = {}
    alias_lookup: dict[str, str] = {}
    search_pool: list[str] = []

    for entry in data.get("programs", []):
        cname = str(entry["canonical_name"]).strip()
        by_canonical[cname] = entry
        alias_lookup[clean_key(cname)] = cname
        search_pool.append(cname)
        for alias in entry.get("aliases", []):
            alias_str = str(alias).strip()
            if alias_str:
                alias_lookup[clean_key(alias_str)] = cname
                search_pool.append(alias_str)

    return by_canonical, alias_lookup, search_pool


def parse_participating_institutes_html(html_path: Path) -> dict[str, dict[str, str]]:
    """Extract address, state, and website metadata from official JoSAA directory."""
    if not html_path.exists():
        return {}
    soup = BeautifulSoup(html_path.read_bytes(), "lxml")
    metadata: dict[str, dict[str, str]] = {}
    for tr in soup.find_all("tr"):
        tds = tr.find_all("td")
        if len(tds) < 5:
            continue
        name_cell = re.sub(r"^\d+\s+", "", tds[2].get_text(" ", strip=True)).strip()
        addr_cell = tds[3].get_text(" ", strip=True)
        contact_cell = tds[4].get_text(" ", strip=True)

        website = ""
        web_match = re.search(r"Website:\s*(\S+)", contact_cell, re.I)
        if web_match:
            w = web_match.group(1).strip().rstrip(",;")
            if w and w not in {"-", "--", "NA"}:
                website = w if w.startswith("http") else f"https://{w}"

        state = ""
        addr_lower = addr_cell.lower()
        for alias, canon in STATE_CANONICAL_MAP.items():
            if alias in addr_lower:
                state = canon
                break
        if not state:
            for st in INDIAN_STATES:
                if st.lower() in addr_lower:
                    state = st
                    break

        metadata[clean_key(name_cell)] = {
            "website": website,
            "state": state,
            "address": addr_cell,
        }
    return metadata


def strip_program_duration_suffix(raw_program: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw_program).strip()
    cleaned = re.sub(r"\s*\(\d+\s*Years?,.*\)\s*$", "", cleaned, flags=re.I)
    return cleaned.strip()


def derive_branch_code(program_name: str) -> str:
    lower = program_name.lower()
    if "computer science" in lower and "artificial intelligence" in lower:
        return "CSAI"
    if "computer science" in lower and "data science" in lower:
        return "CSDS"
    if "computer science" in lower and "business" in lower:
        return "CSBS"
    if "computer science" in lower or "computer engineering" in lower:
        return "CSE"
    if "artificial intelligence" in lower or "machine learning" in lower:
        return "AI"
    if "data science" in lower:
        return "DS"
    if "information technology" in lower:
        return "IT"
    if "mathematics" in lower and "computing" in lower:
        return "MNC"
    if "electronics" in lower and ("communication" in lower or "vlsi" in lower or "telecommunication" in lower):
        return "ECE"
    if "electronics" in lower and "instrumentation" in lower:
        return "EIE"
    if "electrical" in lower:
        return "EE"
    if "production" in lower or "industrial engineering" in lower or "manufacturing" in lower:
        return "PIE"
    if "aerospace" in lower or "aeronautical" in lower:
        return "AE"
    if "mechanical" in lower:
        return "ME"
    if "civil" in lower:
        return "CE"
    if "chemical" in lower:
        return "CHE"
    if "metallurg" in lower or "materials" in lower:
        return "MT"
    if "biotech" in lower or "bio engineering" in lower or "biomedical" in lower or "bioscience" in lower:
        return "BT"
    if "engineering physics" in lower:
        return "EP"
    if "mining" in lower:
        return "MIN"
    if "architecture" in lower:
        return "ARCH"
    if "planning" in lower:
        return "PLAN"
    if "physics" in lower:
        return "PHYS"
    if "chemistry" in lower:
        return "CHEM"
    if "economics" in lower:
        return "ECON"
    if "food" in lower:
        return "FT"
    if "textile" in lower or "handloom" in lower or "carpet" in lower:
        return "TT"
    if "ocean" in lower or "naval" in lower:
        return "NA"
    if "energy" in lower:
        return "ENE"
    if "environment" in lower:
        return "ENV"

    # Build clean uppercase initials for novel/specialized branches
    stop = {"and", "of", "in", "for", "with", "the", "specialization", "engineering", "technology"}
    tokens = [t for t in re.findall(r"[A-Za-z]+", program_name) if t.lower() not in stop]
    if tokens:
        code = "".join(t[0].upper() for t in tokens[:4])
        if len(code) >= 2:
            return code
    return "OTHER"


def normalize_institute(
    raw_name: str,
    by_canonical: dict[str, dict[str, Any]],
    alias_lookup: dict[str, str],
    search_pool: list[str],
    fuzzy_cache: dict[str, tuple[str | None, float]],
) -> tuple[str | None, float]:
    key = clean_key(raw_name)
    if key in alias_lookup:
        return alias_lookup[key], 100.0
    if key in fuzzy_cache:
        return fuzzy_cache[key]

    match = process.extractOne(
        re.sub(r"\s+", " ", raw_name).strip(),
        search_pool,
        scorer=fuzz.token_set_ratio,
        score_cutoff=92,
    )
    if match:
        matched_str, score, _ = match
        canonical = alias_lookup.get(clean_key(matched_str))
        if canonical and canonical in by_canonical:
            # Verify token_sort_ratio guard for off-campus / city-named institutes
            sort_score = fuzz.token_sort_ratio(
                clean_key(raw_name), clean_key(canonical)
            )
            if sort_score >= 70 or score >= 96:
                fuzzy_cache[key] = (canonical, float(score))
                return canonical, float(score)

    fuzzy_cache[key] = (None, 0.0)
    return None, 0.0


def normalize_program(
    raw_program: str,
    by_canonical: dict[str, dict[str, Any]],
    alias_lookup: dict[str, str],
    search_pool: list[str],
    fuzzy_cache: dict[str, tuple[str, str]],
) -> tuple[str, str]:
    base_name = strip_program_duration_suffix(raw_program)
    key = clean_key(base_name)
    if key in alias_lookup:
        cname = alias_lookup[key]
        return cname, str(by_canonical[cname]["branch_code"])
    if key in fuzzy_cache:
        return fuzzy_cache[key]

    match = process.extractOne(
        base_name,
        search_pool,
        scorer=fuzz.token_set_ratio,
        score_cutoff=92,
    )
    if match:
        matched_str, score, _ = match
        matched_cname = alias_lookup.get(clean_key(matched_str))
        if matched_cname and matched_cname in by_canonical:
            # Guard against collapsing distinct specializations (e.g., CSE vs CSE Cyber Security)
            if (
                fuzz.token_sort_ratio(key, clean_key(matched_cname)) >= 95
                and fuzz.ratio(key, clean_key(matched_cname)) >= 92
            ):
                res = (matched_cname, str(by_canonical[matched_cname]["branch_code"]))
                fuzzy_cache[key] = res
                return res

    derived = derive_branch_code(base_name)
    res = (base_name, derived)
    fuzzy_cache[key] = res
    return res


def normalize_seat_type(raw_seat: str) -> str:
    key = clean_key(raw_seat).upper()
    return SEAT_TYPE_MAP.get(key, raw_seat.strip())


def normalize_gender(raw_gender: str) -> str:
    key = clean_key(raw_gender).upper()
    return GENDER_MAP.get(key, raw_gender.strip())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Normalize parsed JoSAA cutoff rows.")
    parser.add_argument(
        "--in-csv",
        type=Path,
        default=DATA_RAW_DIR / "parsed_rows.csv",
    )
    parser.add_argument(
        "--institutes-config",
        type=Path,
        default=CONFIG_DIR / "institute_aliases.yaml",
    )
    parser.add_argument(
        "--programs-config",
        type=Path,
        default=CONFIG_DIR / "program_aliases.yaml",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=DATA_RAW_DIR,
    )
    parser.add_argument(
        "--processed-dir",
        type=Path,
        default=DATA_PROCESSED_DIR,
    )
    args = parser.parse_args(argv)

    if FALLBACK_MARKER.exists():
        logger.info("Fallback mode active; skipping normalize.")
        return 0

    if not args.in_csv.exists():
        logger.error("Missing parsed rows file: %s", args.in_csv)
        return 1

    df = pd.read_csv(args.in_csv, dtype=str, keep_default_na=False)
    if df.empty:
        logger.error("Parsed rows CSV is empty.")
        return 1

    inst_by_canon, inst_alias_lookup, inst_pool = load_institute_config(args.institutes_config)
    prog_by_canon, prog_alias_lookup, prog_pool = load_program_config(args.programs_config)
    dir_meta = parse_participating_institutes_html(DATA_RAW_DIR / "participating_institutes.html")

    inst_fuzzy_cache: dict[str, tuple[str | None, float]] = {}
    prog_fuzzy_cache: dict[str, tuple[str, str]] = {}

    institutes_records: dict[str, dict[str, Any]] = {}
    programs_records: dict[str, dict[str, Any]] = {}
    cutoffs_rows: list[dict[str, Any]] = []
    unmapped_institutes: dict[str, int] = {}
    unmapped_row_count = 0

    for row in df.to_dict(orient="records"):
        raw_inst = str(row["institute_name_raw"])
        raw_prog = str(row["program_name_raw"])
        cname_inst, score = normalize_institute(
            raw_inst, inst_by_canon, inst_alias_lookup, inst_pool, inst_fuzzy_cache
        )
        if cname_inst is None:
            unmapped_row_count += 1
            unmapped_institutes[raw_inst] = unmapped_institutes.get(raw_inst, 0) + 1
            continue

        inst_cfg = inst_by_canon[cname_inst]
        inst_id = slugify(str(inst_cfg.get("short_name", cname_inst)))
        if inst_id not in institutes_records:
            meta = dir_meta.get(clean_key(cname_inst), {})
            institutes_records[inst_id] = {
                "institute_id": inst_id,
                "name": cname_inst,
                "short_name": inst_cfg.get("short_name", cname_inst),
                "type": inst_cfg["type"],
                "state": inst_cfg.get("state") or meta.get("state") or "Unknown",
                "city": inst_cfg.get("city", ""),
                "website": inst_cfg.get("website") or meta.get("website") or "",
            }

        cname_prog, branch_code = normalize_program(
            raw_prog, prog_by_canon, prog_alias_lookup, prog_pool, prog_fuzzy_cache
        )
        degree = str(row["degree"])
        duration_years = str(row["duration_years"]) if str(row["duration_years"]).strip() else ""
        prog_hash = hashlib.sha1(f"{cname_prog}|{degree}".encode()).hexdigest()[:8]
        prog_id = f"{inst_id}__{(branch_code or 'oth').lower()}__{prog_hash}"

        if prog_id not in programs_records:
            programs_records[prog_id] = {
                "program_id": prog_id,
                "institute_id": inst_id,
                "name": cname_prog,
                "branch_code": branch_code,
                "degree": degree,
                "duration_years": duration_years,
            }

        quota = str(row["quota_raw"]).strip().upper()
        seat_type = normalize_seat_type(str(row["seat_type_raw"]))
        gender = normalize_gender(str(row["gender_raw"]))

        # Enforce rank_basis from canonical institute type (Section 4.4)
        rank_basis = "JEE_ADV_AIR" if inst_cfg["type"] == "IIT" else "JEE_MAIN_CRL"

        open_val_str = str(row["open_rank"]).strip()
        close_val_str = str(row["close_rank"]).strip()
        open_raw_str = str(row["open_rank_raw"]).strip()
        close_raw_str = str(row["close_rank_raw"]).strip()

        # In IIT rows where opening rank is regular AIR and closing rank is Preparatory ('P'/'P*'),
        # both numbers come from disjoint rank scales and open > close numerically.
        # Preserve raw strings for audit and clear close_rank when mixed regular/Preparatory scales conflict.
        if (
            open_val_str
            and close_val_str
            and not re.search(r"[Pp]\*?$", open_raw_str)
            and re.search(r"[Pp]\*?$", close_raw_str)
            and int(float(open_val_str)) > int(float(close_val_str))
        ):
            close_val_str = ""

        cutoffs_rows.append(
            {
                "year": int(row["year"]),
                "round": int(row["round"]),
                "institute_id": inst_id,
                "institute_name_raw": raw_inst,
                "institute_type": inst_cfg["type"],
                "program_id": prog_id,
                "program_name_raw": raw_prog,
                "degree": degree,
                "quota": quota,
                "seat_type": seat_type,
                "gender": gender,
                "open_rank": open_val_str,
                "close_rank": close_val_str,
                "open_rank_raw": str(row["open_rank_raw"]),
                "close_rank_raw": str(row["close_rank_raw"]),
                "rank_basis": rank_basis,
                "source_file": str(row["source_file"]),
                "source_sha256": str(row["source_sha256"]),
            }
        )

    args.processed_dir.mkdir(parents=True, exist_ok=True)
    unmapped_csv = args.processed_dir / "unmapped_institutes.csv"
    with unmapped_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=["institute_name_raw", "row_count"])
        writer.writeheader()
        for name, cnt in sorted(unmapped_institutes.items(), key=lambda kv: -kv[1]):
            writer.writerow({"institute_name_raw": name, "row_count": cnt})

    total_rows = len(df)
    unmapped_ratio = unmapped_row_count / total_rows if total_rows else 0.0
    logger.info(
        "Normalized %d/%d rows (%d unmapped institutes, %.4f%%)",
        len(cutoffs_rows),
        total_rows,
        unmapped_row_count,
        unmapped_ratio * 100.0,
    )
    if unmapped_ratio > 0.01:
        logger.error(
            "Unmapped institutes exceeded 1%% threshold (%.2f%%). See %s",
            unmapped_ratio * 100.0,
            unmapped_csv,
        )
        return 1

    # Write to staging directory so validate.py runs before touching data/processed/
    args.out_dir.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(list(institutes_records.values())).to_csv(
        args.out_dir / "staged_institutes.csv", index=False
    )
    pd.DataFrame(list(programs_records.values())).to_csv(
        args.out_dir / "staged_programs.csv", index=False
    )
    pd.DataFrame(cutoffs_rows).to_csv(
        args.out_dir / "staged_cutoffs.csv", index=False
    )
    logger.info(
        "Staged %d institutes, %d programs, %d cutoffs.",
        len(institutes_records),
        len(programs_records),
        len(cutoffs_rows),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
