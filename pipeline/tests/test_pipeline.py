"""Unit tests for JoSAA pipeline parsing, normalization, and validation."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import landscape, letter
from reportlab.pdfgen import canvas
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle

PIPELINE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PIPELINE_DIR.parent))

from pipeline.normalize import (  # noqa: E402
    CONFIG_DIR,
    load_institute_config,
    load_program_config,
    normalize_gender,
    normalize_institute,
    normalize_program,
    normalize_seat_type,
)
from pipeline.parse_cutoffs import (  # noqa: E402
    parse_pdf_file,
    parse_rank_cell,
)
from pipeline.validate import main as validate_main  # noqa: E402
from pipeline.validate import validate_cutoff_dataframe  # noqa: E402

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures"


def ensure_fixture_pdfs() -> tuple[Path, Path]:
    """Generate deterministic fixture PDFs if not already present under tests/fixtures."""
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    table_pdf = FIXTURES_DIR / "sample_table_cutoffs.pdf"
    borderless_pdf = FIXTURES_DIR / "sample_borderless_fallback.pdf"

    if not table_pdf.exists():
        doc = SimpleDocTemplate(str(table_pdf), pagesize=landscape(letter))
        data = [
            [
                "Institute",
                "Academic Program Name",
                "Quota",
                "Seat Type",
                "Gender",
                "Opening Rank",
                "Closing Rank",
            ],
            [
                "IIT Bombay",
                "Computer Science and Engineering (4 Years, Bachelor of Technology)",
                "AI",
                "OPEN",
                "Gender-Neutral",
                "1",
                "68",
            ],
            [
                "IIT Bombay",
                "Electrical Engineering (4 Years, Bachelor of Technology)",
                "AI",
                "OPEN (PwD)",
                "Gender-Neutral",
                "50P",
                "165P*",
            ],
            [
                "NIT Kurukshetra",
                "Computer Science and Engineering (4 Years, Bachelor of Technology)",
                "HS",
                "OBC-NCL",
                "Female-only (including Supernumerary)",
                "12,345",
                "15,678",
            ],
            [
                "NIT Kurukshetra",
                "Civil Engineering (4 Years, Bachelor of Technology)",
                "OS",
                "SC",
                "Gender-Neutral",
                "-",
                "4,500",
            ],
            [
                "Note: * P indicates Preparatory Course rank",
                "",
                "",
                "",
                "",
                "",
                "",
            ],
        ]
        table = Table(data, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.black),
                    ("FONTSIZE", (0, 0), (-1, -1), 7),
                ]
            )
        )
        doc.build([table])

    if not borderless_pdf.exists():
        c = canvas.Canvas(str(borderless_pdf), pagesize=landscape(letter))
        c.setFont("Helvetica-Bold", 9)
        y = 540
        headers = [
            (20, "Institute"),
            (220, "Academic Program Name"),
            (460, "Quota"),
            (510, "Seat Type"),
            (580, "Gender"),
            (660, "Opening"),
            (725, "Closing"),
        ]
        for x, text in headers:
            c.drawString(x, y, text)

        c.setFont("Helvetica", 8)
        rows = [
            ("IIT Madras", "Computer Science and Engineering (4 Years, B.Tech)", "AI", "OPEN", "Gender-Neutral", "90", "159"),
            ("NIT Trichy", "Mechanical Engineering (4 Years, B.Tech)", "OS", "EWS", "Gender-Neutral", "--", "2800"),
        ]
        for idx, r in enumerate(rows, start=1):
            ry = y - idx * 24
            for (x, _), val in zip(headers, r, strict=True):
                c.drawString(x, ry, val)
        c.drawString(20, 420, "Page 1 of 1")
        c.save()

    return table_pdf, borderless_pdf


def test_parse_rank_cell_handles_p_commas_and_nulls() -> None:
    assert parse_rank_cell("15,432") == (15432, "15,432")
    assert parse_rank_cell("50P") == (50, "50P")
    assert parse_rank_cell("165P*") == (165, "165P*")
    assert parse_rank_cell("-") == (None, "-")
    assert parse_rank_cell("--") == (None, "--")
    assert parse_rank_cell("") == (None, "")
    assert parse_rank_cell("0") == (None, "0")


def test_pdf_table_extraction_and_footnote_stripping() -> None:
    table_pdf, _ = ensure_fixture_pdfs()
    rows, fallback_pages = parse_pdf_file(
        table_pdf,
        year=2025,
        rnd=1,
        institute_group="ALL",
        source_file="fixture.pdf",
        source_sha256="abc12345",
        source_url="https://josaa.nic.in",
    )
    assert fallback_pages == []
    assert len(rows) == 4
    assert rows[0].open_rank == 1
    assert rows[0].close_rank == 68
    assert rows[1].open_rank == 50
    assert rows[1].close_rank == 165
    assert rows[1].open_rank_raw == "50P"
    assert rows[1].close_rank_raw == "165P*"
    assert rows[2].open_rank == 12345
    assert rows[2].close_rank == 15678
    assert rows[3].open_rank is None  # Dash must stay None, never 0
    assert rows[3].close_rank == 4500


def test_pdf_borderless_triggers_word_clustering_fallback() -> None:
    _, borderless_pdf = ensure_fixture_pdfs()
    rows, fallback_pages = parse_pdf_file(
        borderless_pdf,
        year=2025,
        rnd=2,
        institute_group="ALL",
        source_file="borderless.pdf",
        source_sha256="def67890",
        source_url="https://josaa.nic.in",
    )
    assert fallback_pages == [1]
    assert len(rows) == 2
    assert rows[0].institute_name_raw == "IIT Madras"
    assert rows[0].open_rank == 90
    assert rows[0].close_rank == 159
    assert rows[1].open_rank is None
    assert rows[1].close_rank == 2800


def test_alias_normalization_and_fuzzy_threshold() -> None:
    inst_cfg, inst_aliases, inst_pool = load_institute_config(
        CONFIG_DIR / "institute_aliases.yaml"
    )
    prog_cfg, prog_aliases, prog_pool = load_program_config(
        CONFIG_DIR / "program_aliases.yaml"
    )
    cache: dict[str, tuple[str | None, float]] = {}

    canon, score = normalize_institute(
        "Indian Institute  of Technology Bombay", inst_cfg, inst_aliases, inst_pool, cache
    )
    assert canon == "Indian Institute of Technology Bombay"
    assert score >= 92.0

    canon_nit, _ = normalize_institute(
        "NIT Kurukshetra", inst_cfg, inst_aliases, inst_pool, cache
    )
    assert canon_nit == "National Institute of Technology, Kurukshetra"

    unknown, _ = normalize_institute(
        "Completely Fictional College of Mars", inst_cfg, inst_aliases, inst_pool, cache
    )
    assert unknown is None

    pcache: dict[str, tuple[str, str]] = {}
    prog, branch = normalize_program(
        "Computer Science and Engineering (4 Years, Bachelor of Technology)",
        prog_cfg,
        prog_aliases,
        prog_pool,
        pcache,
    )
    assert prog == "Computer Science and Engineering"
    assert branch == "CSE"

    assert normalize_seat_type("OPEN (PwD)") == "OPEN-PwD"
    assert normalize_seat_type("OBC-NCL (PwD)") == "OBC-NCL-PwD"
    assert normalize_gender("Female-only (including Supernumerary)") == "F"
    assert normalize_gender("Gender-Neutral") == "GN"


def test_normalize_clears_mixed_regular_open_and_preparatory_close(tmp_path: Path) -> None:
    from pipeline.normalize import main as normalize_main

    in_csv = tmp_path / "parsed.csv"
    pd.DataFrame(
        [
            {
                "year": 2024,
                "round": 2,
                "institute_group": "IIT",
                "institute_name_raw": "IIT Kanpur",
                "program_name_raw": "Mechanical Engineering (4 Years, Bachelor of Technology)",
                "degree": "BTECH",
                "duration_years": "4",
                "quota_raw": "AI",
                "seat_type_raw": "OPEN (PwD)",
                "gender_raw": "Gender-Neutral",
                "open_rank_raw": "186",
                "close_rank_raw": "34P",
                "open_rank": "186",
                "close_rank": "34",
                "rank_basis": "JEE_ADV_AIR",
                "source_file": "r2.html",
                "source_sha256": "abc12345",
                "source_url": "https://josaa.nic.in",
            },
            {
                "year": 2024,
                "round": 2,
                "institute_group": "IIT",
                "institute_name_raw": "IIT Bombay",
                "program_name_raw": "Mechanical Engineering (4 Years, Bachelor of Technology)",
                "degree": "BTECH",
                "duration_years": "4",
                "quota_raw": "AI",
                "seat_type_raw": "OPEN (PwD)",
                "gender_raw": "Gender-Neutral",
                "open_rank_raw": "50P",
                "close_rank_raw": "165P",
                "open_rank": "50",
                "close_rank": "165",
                "rank_basis": "JEE_ADV_AIR",
                "source_file": "r2.html",
                "source_sha256": "abc12345",
                "source_url": "https://josaa.nic.in",
            },
        ]
    ).to_csv(in_csv, index=False)

    assert (
        normalize_main(
            [
                "--in-csv",
                str(in_csv),
                "--out-dir",
                str(tmp_path),
                "--processed-dir",
                str(tmp_path),
            ]
        )
        == 0
    )
    staged = pd.read_csv(tmp_path / "staged_cutoffs.csv", dtype=str, keep_default_na=False)
    assert staged.loc[0, "open_rank"] == "186"
    assert staged.loc[0, "close_rank"] == ""
    assert staged.loc[0, "close_rank_raw"] == "34P"
    assert staged.loc[1, "open_rank"] == "50"
    assert staged.loc[1, "close_rank"] == "165"


def _base_valid_rows() -> list[dict[str, str | int]]:
    return [
        {
            "year": 2024,
            "round": 1,
            "institute_id": "nit-kurukshetra",
            "institute_type": "NIT",
            "program_id": "nit-kurukshetra__cse__btech",
            "quota": "HS",
            "seat_type": "OPEN",
            "gender": "GN",
            "open_rank": 5000,
            "close_rank": 9000,
            "rank_basis": "JEE_MAIN_CRL",
            "source_file": "r1.html",
            "source_sha256": "12345678abcdef",
        },
        {
            "year": 2024,
            "round": 1,
            "institute_id": "nit-kurukshetra",
            "institute_type": "NIT",
            "program_id": "nit-kurukshetra__ece__btech",
            "quota": "HS",
            "seat_type": "OPEN",
            "gender": "GN",
            "open_rank": 8000,
            "close_rank": 14000,
            "rank_basis": "JEE_MAIN_CRL",
            "source_file": "r1.html",
            "source_sha256": "12345678abcdef",
        },
        {
            "year": 2025,
            "round": 1,
            "institute_id": "iit-bombay",
            "institute_type": "IIT",
            "program_id": "iit-bombay__cse__btech",
            "quota": "AI",
            "seat_type": "OPEN",
            "gender": "GN",
            "open_rank": 1,
            "close_rank": 68,
            "rank_basis": "JEE_ADV_AIR",
            "source_file": "r1.html",
            "source_sha256": "12345678abcdef",
        },
        {
            "year": 2025,
            "round": 1,
            "institute_id": "nit-kurukshetra",
            "institute_type": "NIT",
            "program_id": "nit-kurukshetra__cse__btech",
            "quota": "HS",
            "seat_type": "OPEN",
            "gender": "GN",
            "open_rank": 5100,
            "close_rank": 9200,
            "rank_basis": "JEE_MAIN_CRL",
            "source_file": "r1.html",
            "source_sha256": "12345678abcdef",
        },
    ]


def test_validation_hard_checks_each_have_failing_case() -> None:
    valid_df = pd.DataFrame(_base_valid_rows())
    ok, errors, _ = validate_cutoff_dataframe(valid_df)
    assert ok, f"Expected valid baseline, got {errors}"

    # 1. open_rank > close_rank
    bad_order = pd.DataFrame(_base_valid_rows())
    bad_order.loc[0, "open_rank"] = 10000
    bad_order.loc[0, "close_rank"] = 9000
    ok, errors, _ = validate_cutoff_dataframe(bad_order)
    assert not ok
    assert any("open_rank" in e for e in errors)

    # 2. Non-positive rank (0)
    bad_zero = pd.DataFrame(_base_valid_rows())
    bad_zero.loc[0, "open_rank"] = 0
    ok, errors, _ = validate_cutoff_dataframe(bad_zero)
    assert not ok

    # 3. Round out of 1..6 and year out of range
    bad_round = pd.DataFrame(_base_valid_rows())
    bad_round.loc[0, "round"] = 7
    ok, _, _ = validate_cutoff_dataframe(bad_round)
    assert not ok

    bad_year = pd.DataFrame(_base_valid_rows())
    bad_year.loc[0, "year"] = 2012
    ok, _, _ = validate_cutoff_dataframe(bad_year)
    assert not ok

    # 4. Duplicate tuple
    rows_dup = _base_valid_rows()
    rows_dup.append(dict(rows_dup[0]))
    ok, errors, _ = validate_cutoff_dataframe(pd.DataFrame(rows_dup))
    assert not ok
    assert any("Duplicate tuple" in e for e in errors)

    # 5. YoY row count swing > 20%
    rows_yoy = _base_valid_rows()
    # Add 4 more rows in 2024 round 1 so 2024 R1 has 6 rows while 2025 R1 has 2 rows (-66%)
    for i in range(4):
        r = dict(rows_yoy[0])
        r["program_id"] = f"nit-kurukshetra__extra{i}__btech"
        rows_yoy.append(r)
    ok, errors, _ = validate_cutoff_dataframe(pd.DataFrame(rows_yoy))
    assert not ok
    assert any("20%" in e for e in errors)

    # 6. Rank basis mismatch (IIT with JEE_MAIN_CRL)
    bad_basis = pd.DataFrame(_base_valid_rows())
    bad_basis.loc[2, "rank_basis"] = "JEE_MAIN_CRL"
    ok, errors, _ = validate_cutoff_dataframe(bad_basis)
    assert not ok
    assert any("rank_basis mismatch" in e for e in errors)


def test_validation_failure_preserves_existing_processed_snapshot(tmp_path: Path) -> None:
    staged = tmp_path / "staged"
    processed = tmp_path / "processed"
    staged.mkdir()
    processed.mkdir()

    # Existing good snapshot
    good_csv = processed / "cutoffs.csv"
    good_csv.write_text("year,round\n2025,1\n", encoding="utf-8")

    # Failing staged cutoffs
    bad_df = pd.DataFrame(_base_valid_rows())
    bad_df.loc[0, "open_rank"] = 99999
    bad_df.loc[0, "close_rank"] = 100
    bad_df.to_csv(staged / "staged_cutoffs.csv", index=False)
    pd.DataFrame([{"institute_id": "iit-bombay"}]).to_csv(staged / "staged_institutes.csv", index=False)
    pd.DataFrame([{"program_id": "p1"}]).to_csv(staged / "staged_programs.csv", index=False)

    exit_code = validate_main(["--staged-dir", str(staged), "--processed-dir", str(processed)])
    assert exit_code == 1
    assert good_csv.read_text(encoding="utf-8") == "year,round\n2025,1\n"
    report = json.loads((processed / "last_run_report.json").read_text(encoding="utf-8"))
    assert report["status"] == "FAILED"
