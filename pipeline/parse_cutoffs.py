"""Extract cutoff rows from official JoSAA PDF and HTML files."""

from __future__ import annotations

import argparse
import csv
import json
import logging
import re
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import pdfplumber
from bs4 import BeautifulSoup, Tag

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("parse_cutoffs")

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_RAW_DIR = ROOT_DIR / "data" / "raw"
FALLBACK_MARKER = DATA_RAW_DIR / ".fallback_active"

EXPECTED_HEADER_TOKENS = (
    "institute",
    "program",
    "quota",
    "seat",
    "gender",
    "opening",
    "closing",
)

FOOTNOTE_PREFIXES = (
    "note:",
    "*",
    "†",
    "‡",
    "p indicates",
    "p* indicates",
    "opening and closing ranks",
    "joint seat allocation",
    "page ",
)


@dataclass
class RawCutoffRow:
    year: int
    round: int
    institute_group: str
    institute_name_raw: str
    program_name_raw: str
    degree: str
    duration_years: int | None
    quota_raw: str
    seat_type_raw: str
    gender_raw: str
    open_rank_raw: str
    close_rank_raw: str
    open_rank: int | None
    close_rank: int | None
    rank_basis: str
    source_file: str
    source_sha256: str
    source_url: str


def clean_cell_text(value: Any) -> str:
    if value is None:
        return ""
    text = str(value).replace("\xa0", " ").replace("\u200b", "")
    text = re.sub(r"\s+", " ", text).strip()
    return text


def strip_footnote_markers(text: str) -> str:
    cleaned = clean_cell_text(text)
    cleaned = re.sub(r"[†‡]+$", "", cleaned).strip()
    cleaned = re.sub(r"\s*\[\d+\]\s*$", "", cleaned).strip()
    return cleaned


def is_header_or_footnote_row(cells: list[str]) -> bool:
    joined = " ".join(c.lower() for c in cells if c).strip()
    if not joined:
        return True
    if any(joined.startswith(prefix) for prefix in FOOTNOTE_PREFIXES):
        return True
    if "institute" in joined and "opening rank" in joined and "closing rank" in joined:
        return True
    if all(tok in joined for tok in ("institute", "quota", "gender")):
        return True
    if re.match(r"^page\s+\d+\s+of\s+\d+$", joined):
        return True
    return False


def parse_rank_cell(raw_value: Any) -> tuple[int | None, str]:
    """Parse rank string preserving raw form; convert dashes/blanks to None."""
    raw_str = clean_cell_text(raw_value)
    if not raw_str or raw_str in {"-", "--", "---", "–", "—", "NA", "N/A", "null", "None"}:
        return None, raw_str

    # Strip commas and optional P / P* / * suffixes (Preparatory rank markers)
    normalized = raw_str.replace(",", "").strip()
    match = re.fullmatch(r"(\d+)\s*(?:[Pp]\*?|\*+)?", normalized)
    if not match:
        return None, raw_str

    rank_int = int(match.group(1))
    if rank_int <= 0:
        return None, raw_str
    return rank_int, raw_str


def infer_degree_and_duration(program_raw: str) -> tuple[str, int | None]:
    """Derive standardized degree enum and duration years from JoSAA program string."""
    lower = program_raw.lower()
    dur_match = re.search(r"\((\d+)\s*years?", lower)
    duration = int(dur_match.group(1)) if dur_match else None

    if "bachelor of architecture" in lower or "b.arch" in lower or "b. arch" in lower:
        return "BARCH", duration or 5
    if "bachelor of planning" in lower or "b.plan" in lower or "b. plan" in lower:
        return "BPLAN", duration or 4
    if "dual degree" in lower or "bachelor and master" in lower or ("mba" in lower and ("b.tech" in lower or "b. tech" in lower)):
        return "DUAL", duration or 5
    if "integrated" in lower and ("m.tech" in lower or "m. tech" in lower or "m.sc" in lower or "m. sc" in lower or "master" in lower):
        return "INTEGRATED_MTECH", duration or 5
    if "bachelor of technology" in lower or "b.tech" in lower or "b. tech" in lower or "b.e." in lower:
        return "BTECH", duration or 4
    if "bachelor of science" in lower or re.search(r"\bbs\b", lower):
        return "OTHER", duration or 4
    return "OTHER", duration


def infer_rank_basis(institute_group: str, institute_name: str) -> str:
    group_upper = institute_group.upper().strip()
    if group_upper == "IIT":
        return "JEE_ADV_AIR"
    if group_upper in {"NIT", "IIIT", "3IT", "GFTI", "CFI"}:
        return "JEE_MAIN_CRL"
    lower_name = institute_name.lower()
    if "indian institute of technology" in lower_name and "information technology" not in lower_name:
        return "JEE_ADV_AIR"
    return "JEE_MAIN_CRL"


def _cluster_words_to_rows(page: Any, y_tolerance: float = 3.5) -> list[list[str]]:
    """Fallback word-position clustering when pdfplumber extract_tables returns nothing."""
    words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
    if not words:
        return []

    # Group words into visual lines by vertical 'top' coordinate
    sorted_words = sorted(words, key=lambda w: (float(w["top"]), float(w["x0"])))
    lines: list[list[dict[str, Any]]] = []
    current_line: list[dict[str, Any]] = []
    current_top: float | None = None

    for w in sorted_words:
        w_top = float(w["top"])
        if current_top is None or abs(w_top - current_top) <= y_tolerance:
            current_line.append(w)
            if current_top is None:
                current_top = w_top
        else:
            lines.append(sorted(current_line, key=lambda item: float(item["x0"])))
            current_line = [w]
            current_top = w_top
    if current_line:
        lines.append(sorted(current_line, key=lambda item: float(item["x0"])))

    # Locate header line to learn exact 7 column x-boundaries if present
    header_specs: list[tuple[str, ...]] = [
        ("institute",),
        ("academic", "program"),
        ("quota",),
        ("seat",),
        ("gender",),
        ("opening",),
        ("closing",),
    ]
    col_starts: list[float] | None = None
    for line in lines:
        line_text = " ".join(str(w["text"]).lower() for w in line)
        if "institute" in line_text and "quota" in line_text and "opening" in line_text:
            found_starts: list[float] = []
            search_idx = 0
            for spec in header_specs:
                while search_idx < len(line):
                    w_txt = str(line[search_idx]["text"]).lower()
                    wx0 = float(line[search_idx]["x0"])
                    search_idx += 1
                    if w_txt.startswith(spec) and (not found_starts or wx0 > found_starts[-1] + 15.0):
                        found_starts.append(wx0)
                        break
            if len(found_starts) == 7:
                col_starts = found_starts
                break

    rows: list[list[str]] = []
    for line in lines:
        if col_starts and len(col_starts) == 7:
            buckets: list[list[str]] = [[] for _ in range(7)]
            for w in line:
                wx = float(w["x0"])
                col_idx = 0
                for idx in range(len(col_starts)):
                    if wx >= col_starts[idx] - 8.0:
                        col_idx = idx
                buckets[col_idx].append(str(w["text"]))
            cells = [" ".join(b).strip() for b in buckets]
        else:
            # Generic gap-based clustering when column header x-positions weren't matched
            cells = []
            buf: list[str] = []
            prev_x1: float | None = None
            for w in line:
                x0 = float(w["x0"])
                x1 = float(w["x1"])
                if prev_x1 is not None and (x0 - prev_x1) > 12.0:
                    cells.append(" ".join(buf).strip())
                    buf = [str(w["text"])]
                else:
                    buf.append(str(w["text"]))
                prev_x1 = x1
            if buf:
                cells.append(" ".join(buf).strip())

        if any(cells):
            rows.append(cells)
    return rows


def _map_7_columns(cells: list[str]) -> tuple[str, str, str, str, str, str, str] | None:
    cleaned = [strip_footnote_markers(c) for c in cells]
    if is_header_or_footnote_row(cleaned):
        return None
    non_empty = [c for c in cleaned if c]
    if len(non_empty) < 5:
        return None
    if len(cleaned) >= 7:
        return (
            cleaned[0],
            cleaned[1],
            cleaned[2],
            cleaned[3],
            cleaned[4],
            cleaned[5],
            cleaned[6],
        )
    return None


def parse_pdf_file(
    pdf_path: Path,
    year: int,
    rnd: int,
    institute_group: str,
    source_file: str,
    source_sha256: str,
    source_url: str,
) -> tuple[list[RawCutoffRow], list[int]]:
    """Parse a JoSAA cutoff PDF using pdfplumber tables with word-clustering fallback."""
    rows_out: list[RawCutoffRow] = []
    fallback_pages: list[int] = []

    with pdfplumber.open(pdf_path) as pdf:
        for page_idx, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables() or []
            extracted_raw_rows: list[list[str]] = []
            for tbl in tables:
                for raw_row in tbl:
                    extracted_raw_rows.append([clean_cell_text(c) for c in raw_row])

            valid_mapped = [m for r in extracted_raw_rows if (m := _map_7_columns(r)) is not None]
            if not valid_mapped:
                logger.warning(
                    "PDF %s page %d yielded no table rows; applying word-position clustering fallback.",
                    pdf_path.name,
                    page_idx,
                )
                fallback_pages.append(page_idx)
                clustered = _cluster_words_to_rows(page)
                valid_mapped = [m for r in clustered if (m := _map_7_columns(r)) is not None]

            for inst_raw, prog_raw, quota_raw, seat_raw, gender_raw, open_s, close_s in valid_mapped:
                if not inst_raw or not prog_raw or not quota_raw:
                    continue
                open_rank, open_raw = parse_rank_cell(open_s)
                close_rank, close_raw = parse_rank_cell(close_s)
                degree, duration = infer_degree_and_duration(prog_raw)
                rank_basis = infer_rank_basis(institute_group, inst_raw)
                rows_out.append(
                    RawCutoffRow(
                        year=year,
                        round=rnd,
                        institute_group=institute_group,
                        institute_name_raw=inst_raw,
                        program_name_raw=prog_raw,
                        degree=degree,
                        duration_years=duration,
                        quota_raw=quota_raw,
                        seat_type_raw=seat_raw,
                        gender_raw=gender_raw,
                        open_rank_raw=open_raw,
                        close_rank_raw=close_raw,
                        open_rank=open_rank,
                        close_rank=close_rank,
                        rank_basis=rank_basis,
                        source_file=source_file,
                        source_sha256=source_sha256,
                        source_url=source_url,
                    )
                )

    return rows_out, fallback_pages


def parse_html_file(
    html_path: Path,
    year: int,
    rnd: int,
    institute_group: str,
    source_file: str,
    source_sha256: str,
    source_url: str,
) -> list[RawCutoffRow]:
    """Parse an official JoSAA ASP.NET HTML OR-CR table."""
    soup = BeautifulSoup(html_path.read_bytes(), "lxml")
    target_table = soup.find("table", id=re.compile(r"GridView", re.I))
    if target_table is None:
        for tbl in soup.find_all("table"):
            hdr_text = tbl.get_text(" ", strip=True).lower()
            if "institute" in hdr_text and "opening rank" in hdr_text:
                target_table = tbl
                break
    if not isinstance(target_table, Tag):
        return []

    rows_out: list[RawCutoffRow] = []
    for tr in target_table.find_all("tr"):
        if not isinstance(tr, Tag) or tr.find("th"):
            continue
        tds = tr.find_all("td")
        if len(tds) < 7:
            continue
        cells = [strip_footnote_markers(td.get_text(" ", strip=True)) for td in tds[:7]]
        if is_header_or_footnote_row(cells):
            continue
        inst_raw, prog_raw, quota_raw, seat_raw, gender_raw, open_s, close_s = cells
        if not inst_raw or not prog_raw or not quota_raw or not seat_raw or not gender_raw:
            continue

        open_rank, open_raw = parse_rank_cell(open_s)
        close_rank, close_raw = parse_rank_cell(close_s)
        degree, duration = infer_degree_and_duration(prog_raw)
        rank_basis = infer_rank_basis(institute_group, inst_raw)

        rows_out.append(
            RawCutoffRow(
                year=year,
                round=rnd,
                institute_group=institute_group,
                institute_name_raw=inst_raw,
                program_name_raw=prog_raw,
                degree=degree,
                duration_years=duration,
                quota_raw=quota_raw,
                seat_type_raw=seat_raw,
                gender_raw=gender_raw,
                open_rank_raw=open_raw,
                close_rank_raw=close_raw,
                open_rank=open_rank,
                close_rank=close_rank,
                rank_basis=rank_basis,
                source_file=source_file,
                source_sha256=source_sha256,
                source_url=source_url,
            )
        )
    return rows_out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Parse staged JoSAA cutoff files.")
    parser.add_argument(
        "--sources-csv",
        type=Path,
        default=DATA_RAW_DIR / "sources_staged.csv",
    )
    parser.add_argument(
        "--out-csv",
        type=Path,
        default=DATA_RAW_DIR / "parsed_rows.csv",
    )
    args = parser.parse_args(argv)

    if FALLBACK_MARKER.exists():
        logger.info("Fallback mode active; skipping parse_cutoffs.")
        return 0

    if not args.sources_csv.exists():
        logger.error("Missing staged sources file: %s", args.sources_csv)
        return 1

    all_rows: list[RawCutoffRow] = []
    fallback_log: dict[str, list[int]] = {}

    with args.sources_csv.open("r", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for src in reader:
            src_path = ROOT_DIR / src["source_file"]
            year = int(src["year"])
            rnd = int(src["round"])
            group = src["institute_group"]
            sha = src["source_sha256"]
            url = src["source_url"]
            fmt = src.get("file_format", "").lower()

            if fmt == "pdf" or src_path.suffix.lower() == ".pdf":
                rows, fb_pages = parse_pdf_file(
                    src_path, year, rnd, group, src["source_file"], sha, url
                )
                if fb_pages:
                    fallback_log[src["source_file"]] = fb_pages
            else:
                rows = parse_html_file(
                    src_path, year, rnd, group, src["source_file"], sha, url
                )
            all_rows.extend(rows)
            logger.info("Parsed %s -> %d rows", src["source_file"], len(rows))

    fieldnames = [
        "year",
        "round",
        "institute_group",
        "institute_name_raw",
        "program_name_raw",
        "degree",
        "duration_years",
        "quota_raw",
        "seat_type_raw",
        "gender_raw",
        "open_rank_raw",
        "close_rank_raw",
        "open_rank",
        "close_rank",
        "rank_basis",
        "source_file",
        "source_sha256",
        "source_url",
    ]

    args.out_csv.parent.mkdir(parents=True, exist_ok=True)
    with args.out_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in all_rows:
            writer.writerow(asdict(row))

    (DATA_RAW_DIR / "parse_stats.json").write_text(
        json.dumps(
            {
                "total_rows": len(all_rows),
                "pdf_fallback_pages": fallback_log,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    logger.info("Wrote %d parsed rows to %s", len(all_rows), args.out_csv)
    return 0


if __name__ == "__main__":
    sys.exit(main())
