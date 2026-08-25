#!/usr/bin/env python3
"""
HYG v3 CSV -> Relativity Atlas binary catalog.

WHY A BINARY BLOB: 120k star records as JSON would weigh ~15 MB and parse in
seconds; as packed Float32 it is 3.2 MB and becomes GPU-ready with one
Float32Array view. The browser fetches it straight into geometry.

Row order IS the index space: named.json keys and picking hit-indices both
refer to positions in this file. Never reorder without regenerating everything.
"""
import argparse
import csv
import hashlib
import json
import math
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
    print(f"downloading {url}")
    urllib.request.urlretrieve(url, dest)


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build(csv_path: Path, out_dir: Path, source_url: str) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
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

    bin_path = out_dir / "stars.bin"
    with bin_path.open("wb") as fh:
        for row in rows:
            fh.write(pack_row(row))

    manifest = {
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


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--url", default=HYG_URL)
    ap.add_argument("--csv", type=Path, default=Path(__file__).parent / "hyg_v3.csv")
    ap.add_argument("--out", type=Path, default=Path(__file__).parents[1] / "client" / "public" / "catalog")
    ns = ap.parse_args()
    if not ns.csv.exists():
        download_csv(ns.url, ns.csv)
    m = build(ns.csv, ns.out, ns.url)
    if m["starCount"] < 100_000:
        print(f"ERROR: expected >100k usable stars, got {m['starCount']}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
