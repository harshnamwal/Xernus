"""Discover and download official JoSAA Opening and Closing Rank data."""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import logging
import os
import re
import sys
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("fetch_josaa")

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_RAW_DIR = ROOT_DIR / "data" / "raw"
DATA_PROCESSED_DIR = ROOT_DIR / "data" / "processed"
FALLBACK_MARKER = DATA_RAW_DIR / ".fallback_active"

USER_AGENT = "Mozilla/5.0 (compatible; JoSAA-Finder-Pipeline/1.0; +https://josaa.nic.in)"

# Map JoSAA ASP.NET ddlInstype option values to canonical InstituteType groups.
INST_TYPE_MAP: dict[str, str] = {
    "IIT": "IIT",
    "NIT": "NIT",
    "3IT": "IIIT",
    "CFI": "GFTI",
}


@dataclass
class SourceRecord:
    source_url: str
    year: int
    round: int
    institute_group: str
    source_file: str
    source_sha256: str
    fetched_at: str
    file_format: str


def sha256_bytes(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def extract_aspnet_hidden(soup: BeautifulSoup) -> dict[str, str]:
    hidden: dict[str, str] = {}
    for inp in soup.find_all("input"):
        name = inp.get("name")
        if not name:
            continue
        inp_type = str(inp.get("type", "")).lower()
        if inp_type == "hidden":
            hidden[str(name)] = str(inp.get("value", "") or "")
    return hidden


def find_select_name(soup: BeautifulSoup, fragment: str) -> str | None:
    for sel in soup.find_all("select"):
        name = sel.get("name")
        if name and fragment.lower() in str(name).lower():
            return str(name)
    return None


def get_select_options(soup: BeautifulSoup, fragment: str) -> list[tuple[str, str]]:
    for sel in soup.find_all("select"):
        name = str(sel.get("name", ""))
        if fragment.lower() in name.lower():
            opts: list[tuple[str, str]] = []
            for opt in sel.find_all("option"):
                val = str(opt.get("value", "")).strip()
                label = opt.get_text(" ", strip=True)
                if val and val != "0":
                    opts.append((val, label))
            return opts
    return []


def discover_portal_endpoints(
    session: requests.Session, base_url: str
) -> dict[str, Any]:
    """Scrape the JoSAA portal to discover OR-CR portals, institute list, and PDF links."""
    base_url = base_url.rstrip("/")
    discovered: dict[str, Any] = {
        "current_orcr_url": None,
        "archive_orcr_url": None,
        "institutes_url": None,
        "pdf_links": [],
    }

    candidate_pages = [
        f"{base_url}/",
        f"{base_url}/or-cr/",
        f"{base_url}/participating-institutes/",
        f"{base_url}/archive/",
    ]

    for page_url in candidate_pages:
        try:
            resp = session.get(page_url, timeout=25)
            resp.raise_for_status()
        except requests.RequestException as exc:
            logger.warning("Failed to inspect %s: %s", page_url, exc)
            continue

        soup = BeautifulSoup(resp.text, "lxml")
        for anchor in soup.find_all("a", href=True):
            href = urljoin(page_url, str(anchor["href"]).strip())
            text = anchor.get_text(" ", strip=True)
            combo = f"{href} {text}".lower()

            if "currentorcr.aspx" in href.lower():
                discovered["current_orcr_url"] = href
            elif "openingclosingrankarchieve.aspx" in href.lower():
                discovered["archive_orcr_url"] = href
            elif "instituteview.aspx" in href.lower():
                discovered["institutes_url"] = href
            elif href.lower().endswith(".pdf") and any(
                kw in combo for kw in ("opening", "closing", "or-cr", "orcr", "cutoff")
            ):
                # Avoid non-cutoff notices/forms if possible
                if not any(
                    skip in combo
                    for skip in ("percentile", "schedule", "business rule", "certificate", "form", "faq", "withdrawal", "csab", "helping")
                ):
                    discovered["pdf_links"].append({"url": href, "label": text})

    return discovered


def _post_aspnet(
    session: requests.Session,
    url: str,
    soup: BeautifulSoup,
    event_target: str,
    fields: dict[str, str],
) -> BeautifulSoup:
    payload = extract_aspnet_hidden(soup)
    payload["__EVENTTARGET"] = event_target
    payload["__EVENTARGUMENT"] = ""
    payload.update(fields)
    resp = session.post(
        url,
        data=payload,
        headers={"Referer": url},
        timeout=60,
    )
    resp.raise_for_status()
    return BeautifulSoup(resp.text, "lxml")


def _detect_current_year(soup: BeautifulSoup) -> int:
    text = soup.get_text(" ", strip=True)
    m = re.search(r"JoSAA\s+(20\d{2})|Opening\s+and\s+Closing\s+Ranks\s+(20\d{2})", text, re.I)
    if m:
        yr = m.group(1) or m.group(2)
        if yr:
            return int(yr)
    return datetime.now(UTC).year


def fetch_aspx_portal_cutoffs(
    session: requests.Session,
    portal_url: str,
    target_years: set[int] | None,
    is_archive: bool,
    refresh: bool,
) -> list[SourceRecord]:
    """Download official HTML OR-CR tables across years/rounds/institute types."""
    records: list[SourceRecord] = []
    resp = session.get(portal_url, timeout=30)
    resp.raise_for_status()
    initial_soup = BeautifulSoup(resp.text, "lxml")

    if is_archive:
        year_options = get_select_options(initial_soup, "ddlYear")
        years_to_fetch = [int(v) for v, _ in year_options if v.isdigit()]
        if target_years is not None:
            years_to_fetch = [y for y in years_to_fetch if y in target_years]
        else:
            # Default to latest 2 archive years to combine with current year (3 years total)
            years_to_fetch = sorted(years_to_fetch, reverse=True)[:2]
    else:
        current_year = _detect_current_year(initial_soup)
        if target_years is not None and current_year not in target_years:
            return records
        years_to_fetch = [current_year]

    logger.info(
        "Portal %s -> years=%s",
        portal_url,
        sorted(years_to_fetch),
    )

    for year in sorted(years_to_fetch):
        # Fresh GET per year to keep ASP.NET ViewState clean
        yr_resp = session.get(portal_url, timeout=30)
        yr_resp.raise_for_status()
        soup = BeautifulSoup(yr_resp.text, "lxml")
        fields: dict[str, str] = {}

        if is_archive:
            year_sel = find_select_name(soup, "ddlYear")
            if not year_sel:
                raise RuntimeError(f"Missing ddlYear on {portal_url}")
            fields[year_sel] = str(year)
            soup = _post_aspnet(session, portal_url, soup, year_sel, fields)

        round_opts = get_select_options(soup, "ddlroundno")
        round_nums = [int(v) for v, _ in round_opts if v.isdigit()]
        if not round_nums:
            logger.warning("No rounds discovered for year=%d on %s", year, portal_url)
            continue

        for rnd in sorted(round_nums):
            # Check if all 4 groups already cached on disk when not refreshing
            if not refresh:
                cached_for_round = []
                year_dir = DATA_RAW_DIR / str(year)
                if year_dir.exists():
                    for inst_code, inst_group in INST_TYPE_MAP.items():
                        matches = sorted(year_dir.glob(f"round_{rnd}_{inst_group}_*.html"))
                        if matches:
                            fpath = matches[-1]
                            digest = sha256_bytes(fpath.read_bytes())
                            cached_for_round.append(
                                SourceRecord(
                                    source_url=f"{portal_url}#year={year}&round={rnd}&type={inst_code}",
                                    year=year,
                                    round=rnd,
                                    institute_group=inst_group,
                                    source_file=str(fpath.relative_to(ROOT_DIR)),
                                    source_sha256=digest,
                                    fetched_at=datetime.now(UTC).isoformat(),
                                    file_format="html",
                                )
                            )
                if len(cached_for_round) == len(INST_TYPE_MAP):
                    logger.info("Using cached raw files for year=%d round=%d", year, rnd)
                    records.extend(cached_for_round)
                    continue

            # Start clean per round to avoid ViewState bloat
            r_resp = session.get(portal_url, timeout=30)
            r_resp.raise_for_status()
            r_soup = BeautifulSoup(r_resp.text, "lxml")
            r_fields: dict[str, str] = {}
            if is_archive:
                year_sel = find_select_name(r_soup, "ddlYear")
                if year_sel:
                    r_fields[year_sel] = str(year)
                    r_soup = _post_aspnet(session, portal_url, r_soup, year_sel, r_fields)

            round_sel = find_select_name(r_soup, "ddlroundno")
            if not round_sel:
                raise RuntimeError(f"Missing ddlroundno on {portal_url}")
            r_fields[round_sel] = str(rnd)
            r_soup = _post_aspnet(session, portal_url, r_soup, round_sel, r_fields)

            instype_opts = {v: lbl for v, lbl in get_select_options(r_soup, "ddlInstype")}

            for inst_code, inst_group in INST_TYPE_MAP.items():
                if inst_code not in instype_opts:
                    logger.warning(
                        "Institute type %s not present for year=%d round=%d",
                        inst_code,
                        year,
                        rnd,
                    )
                    continue

                t_fields = dict(r_fields)
                instype_sel = find_select_name(r_soup, "ddlInstype")
                if not instype_sel:
                    continue
                t_fields[instype_sel] = inst_code
                t_soup = _post_aspnet(session, portal_url, r_soup, instype_sel, t_fields)

                inst_sel = find_select_name(t_soup, "ddlInstitute")
                if inst_sel:
                    t_fields[inst_sel] = "ALL"
                    t_soup = _post_aspnet(session, portal_url, t_soup, inst_sel, t_fields)

                branch_sel = find_select_name(t_soup, "ddlBranch")
                if branch_sel:
                    t_fields[branch_sel] = "ALL"
                    t_soup = _post_aspnet(session, portal_url, t_soup, branch_sel, t_fields)

                seat_sel = find_select_name(t_soup, "ddlSeattype") or find_select_name(
                    t_soup, "ddlSeatType"
                )
                if seat_sel:
                    t_fields[seat_sel] = "ALL"

                submit_fields = dict(t_fields)
                submit_fields["ctl00$ContentPlaceHolder1$btnSubmit"] = "Submit"

                payload = extract_aspnet_hidden(t_soup)
                payload["__EVENTTARGET"] = ""
                payload["__EVENTARGUMENT"] = ""
                payload.update(submit_fields)

                sub_resp = session.post(
                    portal_url,
                    data=payload,
                    headers={"Referer": portal_url},
                    timeout=60,
                )
                sub_resp.raise_for_status()
                raw_bytes = sub_resp.content
                digest = sha256_bytes(raw_bytes)

                out_dir = DATA_RAW_DIR / str(year)
                out_dir.mkdir(parents=True, exist_ok=True)
                out_path = out_dir / f"round_{rnd}_{inst_group}_{digest[:12]}.html"
                out_path.write_bytes(raw_bytes)

                # Count rows quickly for logging
                sub_soup = BeautifulSoup(raw_bytes, "lxml")
                row_count = max(0, len(sub_soup.find_all("tr")) - 1)
                logger.info(
                    "Fetched year=%d round=%d group=%s rows=%d sha256=%s",
                    year,
                    rnd,
                    inst_group,
                    row_count,
                    digest[:12],
                )

                records.append(
                    SourceRecord(
                        source_url=f"{portal_url}#year={year}&round={rnd}&type={inst_code}",
                        year=year,
                        round=rnd,
                        institute_group=inst_group,
                        source_file=str(out_path.relative_to(ROOT_DIR)),
                        source_sha256=digest,
                        fetched_at=datetime.now(UTC).isoformat(),
                        file_format="html",
                    )
                )

    return records


def download_pdf_links(
    session: requests.Session, pdf_links: list[dict[str, str]]
) -> list[SourceRecord]:
    records: list[SourceRecord] = []
    for item in pdf_links:
        url = item["url"]
        label = item.get("label", "")
        year_match = re.search(r"(20\d{2})", f"{url} {label}")
        round_match = re.search(r"round[\s_-]*(\d)", f"{url} {label}", re.I)
        year = int(year_match.group(1)) if year_match else datetime.now(UTC).year
        rnd = int(round_match.group(1)) if round_match else 1

        resp = session.get(url, timeout=45)
        resp.raise_for_status()
        digest = sha256_bytes(resp.content)
        out_dir = DATA_RAW_DIR / str(year)
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / f"round_{rnd}_PDF_{digest[:12]}.pdf"
        out_path.write_bytes(resp.content)

        group = "IIT" if "iit" in f"{url} {label}".lower() else "ALL"
        records.append(
            SourceRecord(
                source_url=url,
                year=year,
                round=rnd,
                institute_group=group,
                source_file=str(out_path.relative_to(ROOT_DIR)),
                source_sha256=digest,
                fetched_at=datetime.now(UTC).isoformat(),
                file_format="pdf",
            )
        )
    return records


def fetch_institutes_metadata(session: requests.Session, institutes_url: str | None) -> None:
    if not institutes_url:
        return
    try:
        resp = session.get(institutes_url, timeout=30)
        resp.raise_for_status()
        DATA_RAW_DIR.mkdir(parents=True, exist_ok=True)
        (DATA_RAW_DIR / "participating_institutes.html").write_bytes(resp.content)
        logger.info("Saved participating institutes directory from %s", institutes_url)
    except requests.RequestException as exc:
        logger.warning("Could not fetch participating institutes directory: %s", exc)


def write_staged_sources(records: list[SourceRecord]) -> None:
    DATA_RAW_DIR.mkdir(parents=True, exist_ok=True)
    staged_csv = DATA_RAW_DIR / "sources_staged.csv"
    fieldnames = [
        "source_url",
        "year",
        "round",
        "institute_group",
        "source_file",
        "source_sha256",
        "fetched_at",
        "file_format",
    ]
    with staged_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for rec in records:
            writer.writerow(asdict(rec))
    (DATA_RAW_DIR / "manifest.json").write_text(
        json.dumps([asdict(r) for r in records], indent=2),
        encoding="utf-8",
    )


def handle_fallback(reason: str) -> int:
    committed_cutoffs = DATA_PROCESSED_DIR / "cutoffs.csv"
    committed_sources = DATA_PROCESSED_DIR / "sources.csv"
    if not (committed_cutoffs.exists() and committed_sources.exists()):
        logger.error(
            "JoSAA portal unreachable (%s) and no committed data/processed snapshot found.",
            reason,
        )
        return 1

    DATA_RAW_DIR.mkdir(parents=True, exist_ok=True)
    FALLBACK_MARKER.write_text(
        json.dumps({"reason": reason, "timestamp": datetime.now(UTC).isoformat()}),
        encoding="utf-8",
    )
    report = {
        "status": "FALLBACK_USED",
        "timestamp": datetime.now(UTC).isoformat(),
        "reason": reason,
        "snapshot_retained": True,
    }
    (DATA_PROCESSED_DIR / "last_run_report.json").write_text(
        json.dumps(report, indent=2),
        encoding="utf-8",
    )
    logger.warning(
        "Using committed data/processed/ snapshot due to network fallback: %s",
        reason,
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Fetch official JoSAA cutoff files.")
    parser.add_argument(
        "--base-url",
        default=os.environ.get("JOSAA_BASE_URL", "https://josaa.nic.in"),
    )
    parser.add_argument(
        "--years",
        default=os.environ.get("JOSAA_YEARS", ""),
        help="Comma-separated years (e.g. 2024,2025,2026). Default: latest 2 archive + current.",
    )
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="Force re-download even if cached files exist in data/raw/.",
    )
    args = parser.parse_args(argv)

    if FALLBACK_MARKER.exists():
        FALLBACK_MARKER.unlink()

    target_years: set[int] | None = None
    if args.years.strip():
        target_years = {int(y.strip()) for y in args.years.split(",") if y.strip()}

    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT})

    try:
        endpoints = discover_portal_endpoints(session, args.base_url)
        if not endpoints["current_orcr_url"] and not endpoints["archive_orcr_url"] and not endpoints["pdf_links"]:
            return handle_fallback(f"No OR-CR endpoints discovered at {args.base_url}")

        fetch_institutes_metadata(session, endpoints["institutes_url"])

        all_records: list[SourceRecord] = []
        if endpoints["pdf_links"]:
            all_records.extend(download_pdf_links(session, endpoints["pdf_links"]))

        if endpoints["archive_orcr_url"]:
            all_records.extend(
                fetch_aspx_portal_cutoffs(
                    session=session,
                    portal_url=str(endpoints["archive_orcr_url"]),
                    target_years=target_years,
                    is_archive=True,
                    refresh=args.refresh,
                )
            )

        if endpoints["current_orcr_url"]:
            all_records.extend(
                fetch_aspx_portal_cutoffs(
                    session=session,
                    portal_url=str(endpoints["current_orcr_url"]),
                    target_years=target_years,
                    is_archive=False,
                    refresh=args.refresh,
                )
            )

        if not all_records:
            return handle_fallback("Zero cutoff source records fetched from discovered endpoints")

        write_staged_sources(all_records)
        logger.info("Successfully staged %d source files.", len(all_records))
        return 0

    except requests.RequestException as exc:
        return handle_fallback(f"Network error contacting JoSAA: {exc}")
    except Exception as exc:
        return handle_fallback(f"Unexpected fetch error: {exc}")


if __name__ == "__main__":
    sys.exit(main())
