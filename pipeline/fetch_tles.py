#!/usr/bin/env python3
"""
CelesTrak TLE groups -> Relativity Atlas satellite snapshot JSON.

WHY A COMMITTED SNAPSHOT: unlike Phase 2's multi-MB star blob, ~250
three-line records weigh well under 100 KB, cheap enough to commit as an
offline fallback. Runtime refreshes keep it live; this file is the floor,
not the ceiling — the dome shows real satellites even with zero network.

TLE FORMAT: each record is three lines —

    ISS (ZARYA)
    1 25544U 98067A   24090.51782528  .00016717 ...   <- epoch in cols 19-32
    2 25544  51.6416 247.4627 0006703 130.5360 ...    <- orbital elements

We store name/line1/line2 VERBATIM and let satellite.js do column math at
runtime. Only the NORAD id (line 1, cols 3-7) is parsed here, for dedupe.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

# Group order IS dedupe priority: stations is the authoritative feed, and
# visual/gps-ops fill in around it. ISS rides in both stations and visual;
# first group fetched keeps its record.
GROUPS = ("stations", "visual", "gps-ops")
BASE_URL = "https://celestrak.org/NORAD/elements/gp.php"
URL_TEMPLATE = BASE_URL + "?GROUP={group}&FORMAT=tle"
MIN_SATELLITES = 150     # below this a CelesTrak answer looks truncated
DOWNLOAD_TIMEOUT_S = 60  # same courtesy timeout as the Phase 2 downloader
# Cache outside the repo (system temp): repeat runs stay polite to
# CelesTrak without adding untracked noise to git status.
CACHE_DIR = Path(tempfile.gettempdir()) / "relativity-atlas-tle-cache"


def norad_id(line1: str) -> int | None:
    """NORAD catalog number: line 1, columns 3-7 (index [2:7]), else None."""
    try:
        return int(line1[2:7])
    except ValueError:
        return None


def tle_epoch_utc(line1: str) -> datetime:
    """TLE epoch: line 1, columns 19-32 = YYDDD.dddddd, always UTC.

    Two-digit years pivot at 57 (57-99 -> 1900s, 00-56 -> 2000s) because
    the format predates Y2K anxiety but not Sputnik. DDD is 1-based day of
    year; the fraction is the part of that day already elapsed at epoch.
    """
    raw = line1[18:32]
    yy = int(raw[:2])
    year = 2000 + yy if yy < 57 else 1900 + yy
    jan1 = datetime(year, 1, 1, tzinfo=timezone.utc)
    return jan1 + timedelta(days=float(raw[2:]) - 1.0)


def _record_ok(line1: str, line2: str) -> bool:
    return norad_id(line1) is not None and line2.startswith("2 ")


def parse_group(text: str, group: str) -> tuple[list[dict], int]:
    """One group's TLE text -> (records, malformed_count).

    Walk expects name/line1/line2 triples. A '1 '-prefixed line always
    consumes its whole triple — valid or not — so one broken record counts
    exactly once and can never swallow its neighbor's name. Blank lines are
    whitespace, not data, and never inflate the skip count.
    """
    sats: list[dict] = []
    skipped = 0
    lines = text.splitlines()
    n = len(lines)
    i = 0
    while i < n:
        if i + 2 > n - 1:  # fewer than three lines left: dangling fragment
            if lines[i].strip():
                skipped += 1
            break
        l1 = lines[i + 1].strip()
        if l1.startswith("1 "):
            name = lines[i].strip()
            if not name:  # blank line where a name belongs — malformed block
                skipped += 1
                i += 3
                continue
            l2 = lines[i + 2].strip()
            if _record_ok(l1, l2):
                sats.append({
                    "name": name,
                    "line1": l1,
                    "line2": l2,
                    "group": group,
                })
            else:
                skipped += 1
            i += 3
            continue
        if lines[i].strip():  # orphan name / garbage between records
            skipped += 1
        i += 1
    return sats, skipped


def parse_all(groups: list[tuple[str, str]]) -> tuple[list[dict], int]:
    """[(text, group)] in priority order -> combined records + total skips."""
    sats: list[dict] = []
    skipped = 0
    for text, group in groups:
        parsed, bad = parse_group(text, group)
        sats.extend(parsed)
        skipped += bad
    return sats, skipped


def dedupe(sats: list[dict]) -> list[dict]:
    """Drop later NORAD-id repeats; first occurrence wins, order preserved."""
    seen: set[int] = set()
    unique: list[dict] = []
    for sat in sats:
        nid = norad_id(sat["line1"])
        if nid is None or nid in seen:
            continue
        seen.add(nid)
        unique.append(sat)
    return unique


def gate_ok(count: int) -> bool:
    """Validate-before-write (Phase 2 pattern): refuse to evict the
    committed offline fallback with a partial or truncated fetch."""
    return count >= MIN_SATELLITES


def build_snapshot(sats: list[dict], source_url: str,
                   fetched_at: datetime | None = None) -> dict:
    stamp = (fetched_at or datetime.now(timezone.utc))
    return {
        "fetchedAt": stamp.isoformat(timespec="seconds").replace("+00:00", "Z"),
        "sourceUrl": source_url,
        "satellites": sats,
    }


def write_snapshot(snapshot: dict, out: Path) -> None:
    """Atomic like Phase 2: write <out>.part then os.replace() — an
    interrupted run can never leave a half-written snapshot where the
    client fetches."""
    out.parent.mkdir(parents=True, exist_ok=True)
    part = out.with_name(out.name + ".part")
    try:
        with part.open("w", encoding="utf-8") as fh:
            json.dump(snapshot, fh)
            fh.write("\n")
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    os.replace(part, out)


def group_url(group: str) -> str:
    return URL_TEMPLATE.format(group=group)


def download(url: str, dest: Path, timeout: int = DOWNLOAD_TIMEOUT_S) -> None:
    print(f"downloading {url}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    part = dest.with_name(dest.name + ".part")
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp, part.open("wb") as fh:
            shutil.copyfileobj(resp, fh)
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    os.replace(part, dest)


def cached_text(group: str, redownload: bool = False) -> str:
    """Group TLE text from the temp cache; --redownload forces fresh fetch.

    The cache has NO TTL: a months-old cache file silently yields stale epochs.
    Warn when the cache is older than the 7-day TLE staleness horizon used
    downstream (isTleStale) — pass --redownload for fresh elements.
    """
    cache = CACHE_DIR / f"{group}.txt"
    if redownload and cache.exists():
        cache.unlink()
    if not cache.exists():
        download(group_url(group), cache)
    age_s = time.time() - cache.stat().st_mtime
    if age_s > 7 * 86400:
        print(f"WARNING: cached {group} TLEs are {age_s / 86400:.0f} days old — "
              f"pass --redownload for fresh epochs", file=sys.stderr)
    return cache.read_text(encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser(description="CelesTrak TLE snapshot builder")
    ap.add_argument("--out", type=Path,
                    default=Path(__file__).parents[1] / "client" / "public" / "catalog" / "tles.json")
    ap.add_argument("--redownload", action="store_true",
                    help="ignore cached TLE text and fetch fresh copies")
    ns = ap.parse_args()

    texts = [(cached_text(g, redownload=ns.redownload), g) for g in GROUPS]
    sats, skipped = parse_all(texts)
    unique = dedupe(sats)
    dupes = len(sats) - len(unique)

    # Gate BEFORE opening any output: on failure nothing is written and the
    # committed fallback snapshot stays intact for the client.
    if not gate_ok(len(unique)):
        print(f"ERROR: expected at least {MIN_SATELLITES} unique satellites, "
              f"got {len(unique)}", file=sys.stderr)
        return 1

    write_snapshot(build_snapshot(unique, BASE_URL), ns.out)
    for g in GROUPS:
        count = sum(1 for s in unique if s["group"] == g)
        print(f"{g}: {count} satellites")
    print(f"wrote {len(unique)} satellites ({dupes} duplicates dropped, "
          f"{skipped} malformed skipped) -> {ns.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
