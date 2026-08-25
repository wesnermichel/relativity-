#!/usr/bin/env python3
"""
HYG v3 CSV -> Relativity Atlas binary catalog.

WHY A BINARY BLOB: 120k star records as JSON would weigh ~15 MB and parse in
seconds; as packed Float32 it is 3.2 MB and becomes GPU-ready with one
Float32Array view. The browser fetches it straight into geometry.

Row order IS the index space: named.json keys and picking hit-indices both
refer to positions in this file. Never reorder without regenerating everything.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import shutil
import struct
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

# astronexus removed v3 from main (now hyg/CURRENT/hygdata_v41.csv, which
# renames columns); this SHA-pinned raw URL serves the original v3 CSV
# immutably. Verified working 2026-08-25.
HYG_URL = ("https://raw.githubusercontent.com/astronexus/HYG-Database/"
           "e50f1d0cc96a296a347fa6b9a1aff430479305c4/hyg/v3/hyg.csv")
FIELDS = ("raDeg", "decDeg", "distPc", "mag", "bv", "pmRaMasYr", "pmDecMasYr")
ROW_FMT = "<7f"


@dataclass
class Row:
    raDeg: float
    decDeg: float
    distPc: float
    mag: float
    bv: float
    pmRaMasYr: float
    pmDecMasYr: float
    proper: str = ""


def record_size_bytes() -> int:
    return struct.calcsize(ROW_FMT)


def _f(value, default=0.0):
    try:
        v = float(value)
        return v if math.isfinite(v) else default
    except (TypeError, ValueError):
        return default


def parse_row(raw: dict) -> Row | None:
    """One CSV row -> Row, or None if the star is unusable."""
    dist = _f(raw.get("dist"), float("nan"))
    ra = _f(raw.get("ra"), float("nan"))
    dec = _f(raw.get("dec"), float("nan"))
    if not (math.isfinite(dist) and dist > 0 and math.isfinite(ra) and math.isfinite(dec)):
        return None
    ci_raw = (raw.get("ci") or "").strip()
    bv = _f(ci_raw, 0.5) if ci_raw else 0.5  # neutral orange-ish default when unmeasured
    bv = min(max(bv, -0.33), 2.0)
    return Row(
        # HYG v3/v4 stores RA in decimal HOURS; everything downstream speaks degrees.
        raDeg=(ra * 15.0) % 360.0,
        decDeg=min(max(dec, -90.0), 90.0),
        distPc=dist,
        mag=_f(raw.get("mag"), 7.0),
        bv=bv,
        pmRaMasYr=_f(raw.get("pmra"), 0.0),
        pmDecMasYr=_f(raw.get("pmdec"), 0.0),  # HYG v3/v4 header spells it "pmdec"
        proper=(raw.get("proper") or "").strip(),
    )


def pack_row(row: Row) -> bytes:
    return struct.pack(ROW_FMT, row.raDeg, row.decDeg, row.distPc, row.mag,
                       row.bv, row.pmRaMasYr, row.pmDecMasYr)


def download_csv(url: str, dest: Path) -> None:
    # Write to <dest>.part then os.replace(): an interrupted download can
    # never leave a truncated file at the final path wedging the pipeline.
    print(f"downloading {url}")
    part = dest.with_name(dest.name + ".part")
    try:
        with urllib.request.urlopen(url, timeout=60) as resp, part.open("wb") as fh:
            shutil.copyfileobj(resp, fh)
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    os.replace(part, dest)


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def parse_catalog(csv_path: Path) -> tuple[list[Row], dict[str, str], int]:
    """Whole CSV -> (rows, named, skipped), entirely in memory."""
    rows: list[Row] = []
    named: dict[str, str] = {}
    skipped = 0
    with csv_path.open(newline="", encoding="utf-8-sig") as fh:
        for raw in csv.DictReader(fh):
            row = parse_row(raw)
            if row is None:
                skipped += 1
                continue
            idx = len(rows)
            if row.proper:
                named[str(idx)] = row.proper
            rows.append(row)
    return rows, named, skipped


def write_artifacts(csv_path: Path, out_dir: Path, source_url: str,
                    rows: list[Row], named: dict[str, str], skipped: int) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    bin_path = out_dir / "stars.bin"
    with bin_path.open("wb") as fh:
        for row in rows:
            fh.write(pack_row(row))

    manifest = {
        "version": 1,
        "starCount": len(rows),
        "skippedRows": skipped,
        "namedCount": len(named),
        "fields": list(FIELDS),
        "sourceUrl": source_url,
        "sourceSha256": sha256_of(csv_path),
        "recordSizeBytes": record_size_bytes(),
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))
    (out_dir / "named.json").write_text(json.dumps(named))
    print(f"wrote {len(rows)} stars ({skipped} skipped, {len(named)} named) -> {out_dir}")
    return manifest


def build(csv_path: Path, out_dir: Path, source_url: str) -> dict:
    """Parse + write in one shot. No size gate; callers enforce their own."""
    rows, named, skipped = parse_catalog(csv_path)
    return write_artifacts(csv_path, out_dir, source_url, rows, named, skipped)


MIN_USABLE_STARS = 100_000


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default=HYG_URL)
    ap.add_argument("--csv", type=Path, default=Path(__file__).parent / "hyg_v3.csv")
    ap.add_argument("--out", type=Path, default=Path(__file__).parents[1] / "client" / "public" / "catalog")
    ap.add_argument("--redownload", action="store_true",
                    help="delete the cached CSV and fetch a fresh copy")
    ns = ap.parse_args()
    if ns.redownload and ns.csv.exists():
        print(f"deleting cached {ns.csv}")
        ns.csv.unlink()
    if not ns.csv.exists():
        download_csv(ns.url, ns.csv)

    # Validate BEFORE opening any output file: on gate failure nothing is
    # written and no plausible-garbage catalog can be served.
    rows, named, skipped = parse_catalog(ns.csv)
    if len(rows) < MIN_USABLE_STARS:
        print(f"ERROR: expected at least 100k usable stars, got {len(rows)}",
              file=sys.stderr)
        return 1
    write_artifacts(ns.csv, ns.out, ns.url, rows, named, skipped)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
