"""Verify normalized CSV outputs and trigger idempotent Prisma database seeding."""

from __future__ import annotations

import argparse
import logging
import os
import shutil
import subprocess
import sys
from pathlib import Path

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("load")

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_PROCESSED_DIR = ROOT_DIR / "data" / "processed"


def resolve_pnpm() -> str:
    homebrew_pnpm = Path("/opt/homebrew/bin/pnpm")
    if homebrew_pnpm.exists():
        return str(homebrew_pnpm)
    found = shutil.which("pnpm")
    if found:
        return found
    raise RuntimeError("pnpm executable not found on PATH")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Load normalized CSVs into PostgreSQL via Prisma seed.")
    parser.add_argument(
        "--skip-seed",
        action="store_true",
        help="Verify processed CSV files without triggering Prisma seed.",
    )
    args = parser.parse_args(argv)

    required = ["institutes.csv", "programs.csv", "cutoffs.csv", "sources.csv"]
    for name in required:
        path = DATA_PROCESSED_DIR / name
        if not path.exists():
            logger.error("Required processed CSV missing: %s", path)
            return 1

    if args.skip_seed:
        logger.info("All processed CSVs verified (--skip-seed).")
        return 0

    pnpm_bin = resolve_pnpm()
    env = dict(os.environ)
    env["PATH"] = f"/opt/homebrew/bin:{env.get('PATH', '')}"

    logger.info("Running Prisma seed from %s...", DATA_PROCESSED_DIR)
    proc = subprocess.run(
        [pnpm_bin, "db:seed"],
        cwd=str(ROOT_DIR),
        env=env,
        check=False,
    )
    if proc.returncode != 0:
        logger.error("Prisma seed failed with exit code %d", proc.returncode)
        return proc.returncode

    logger.info("Database seeding completed successfully.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
