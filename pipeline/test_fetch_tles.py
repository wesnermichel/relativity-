"""Contract checks for the CelesTrak TLE snapshot builder.

Everything here runs offline: these are pure-function tests over golden
and fabricated TLE text. The network is only touched by the real pipeline
run (`python3 pipeline/fetch_tles.py`), never by the test suite.
"""
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from fetch_tles import (
    MIN_SATELLITES,
    dedupe,
    gate_ok,
    norad_id,
    parse_all,
    parse_group,
    tle_epoch_utc,
    write_snapshot,
)

# Golden ISS (ZARYA) element set — the canonical example TLE. Column
# positions matter more than freshness: NORAD id lives in L1 cols 3-7
# (index 2:7) and the epoch in L1 cols 19-32 (index 18:32).
GOLDEN_ISS_TEXT = (
    "ISS (ZARYA)\n"
    "1 25544U 98067A   24090.51782528  .00016717  00000+0  30777-3 0  9993\n"
    "2 25544  51.6416 247.4627 0006703 130.5360 326.0358 15.49512719450283\n"
)


def trio(name: str, norad: int) -> str:
    """Fabricate one well-formed 3-line record with a real NORAD id."""
    nid = f"{norad:05d}"
    return (
        f"{name}\n"
        f"1 {nid}U 98067A   24090.51782528  .00016717  00000+0  30777-3 0  9990\n"
        f"2 {nid}  51.6416 247.4627 0006703 130.5360 326.0358 15.49512719450280\n"
    )


def rec(name: str, norad: int, group: str) -> dict:
    nid = f"{norad:05d}"
    return {
        "name": name,
        "line1": f"1 {nid}U 98067A   24090.51782528  .00016717  00000+0  30777-3 0  9990",
        "line2": f"2 {nid}  51.6416 247.4627 0006703 130.5360 326.0358 15.49512719450280",
        "group": group,
    }


class TestGoldenIss(unittest.TestCase):
    def test_parses_name_norad_and_epoch_column_positions(self):
        sats, skipped = parse_group(GOLDEN_ISS_TEXT, "stations")
        self.assertEqual(skipped, 0)
        self.assertEqual(len(sats), 1)
        sat = sats[0]
        self.assertEqual(sat["name"], "ISS (ZARYA)")
        self.assertEqual(sat["group"], "stations")
        # L1 cols 3-7 (index 2:7): the NORAD catalog number.
        self.assertEqual(norad_id(sat["line1"]), 25544)
        self.assertTrue(sat["line1"].startswith("1 "))
        self.assertTrue(sat["line2"].startswith("2 "))
        # L1 cols 19-32 (index 18:32) = YYDDD.dddddd -> 2024-03-30 is DOY 90;
        # 0.51782528 of a day = 12h 25m 40.104192s UTC.
        expected = datetime(2024, 3, 30, 12, 25, 40, 104192, tzinfo=timezone.utc)
        self.assertEqual(tle_epoch_utc(sat["line1"]), expected)

    def test_two_digit_year_pivots_to_twentieth_century(self):
        # Pre-2007 TLE epochs carry YY=98 etc.; 57..99 -> 1900s, 00..56 -> 2000s.
        line1 = "1 25544U 98067A   98256.51782528  .00016717  00000+0  30777-3 0  9993"
        self.assertEqual(
            tle_epoch_utc(line1),
            datetime(1998, 9, 13, 12, 25, 40, 104192, tzinfo=timezone.utc),
        )

    def test_unparsable_norad_id_returns_none(self):
        self.assertIsNone(norad_id("1 XXXXXU 98067A   24090.51782528"))


class TestMalformedSkip(unittest.TestCase):
    def test_malformed_entries_are_skipped_and_counted(self):
        text = (
            trio("HST", 20580)
            + "BROKEN SAT\n"
            + "1 XXXXXU 98067A   24090.51782528  .00016717  00000+0  30777-3 0  9993\n"
            + "2 XXXXX  51.6416 247.4627 0006703 130.5360 326.0358 15.49512719450283\n"
            + "ORPHAN NAME\n"  # dangling name with no element set behind it
            + trio("ISS (ZARYA)", 25544)
        )
        sats, skipped = parse_group(text, "visual")
        self.assertEqual([s["name"] for s in sats], ["HST", "ISS (ZARYA)"])
        self.assertEqual([s["group"] for s in sats], ["visual", "visual"])
        self.assertEqual(skipped, 2)

    def test_blank_lines_are_not_counted_as_malformed(self):
        text = "\n" + trio("HST", 20580) + "\n\n"
        sats, skipped = parse_group(text, "visual")
        self.assertEqual(len(sats), 1)
        self.assertEqual(skipped, 0)

    def test_trailing_fragment_counts_once(self):
        text = trio("HST", 20580) + "DANGLING\n1 25544U 98067A"
        sats, skipped = parse_group(text, "visual")
        self.assertEqual(len(sats), 1)
        self.assertEqual(skipped, 1)


class TestOrderPreservation(unittest.TestCase):
    def test_multi_group_input_preserves_group_order(self):
        # Groups arrive in priority order: stations, visual, gps-ops. The
        # combined array must keep that order so downstream consumers see a
        # stable index space across regenerations.
        texts = [
            (trio("ISS (ZARYA)", 25544) + trio("CSS (TIANHE)", 48274), "stations"),
            (trio("HST", 20580), "visual"),
            (trio("GPS BIIR-2  (PRN 13)", 24876), "gps-ops"),
        ]
        sats, skipped = parse_all(texts)
        unique = dedupe(sats)
        self.assertEqual(skipped, 0)
        self.assertEqual([norad_id(s["line1"]) for s in unique],
                         [25544, 48274, 20580, 24876])
        self.assertEqual([s["group"] for s in unique],
                         ["stations", "stations", "visual", "gps-ops"])

    def test_cross_group_duplicate_keeps_first_group_record(self):
        # ISS appears in both stations and visual feeds; stations is fetched
        # first, so its copy must win and visual's must be dropped.
        texts = [
            (trio("ISS (ZARYA)", 25544), "stations"),
            (trio("HST", 20580) + trio("ISS (ZARYA)", 25544), "visual"),
        ]
        sats, _ = parse_all(texts)
        unique = dedupe(sats)
        self.assertEqual(len(unique), 2)
        iss = next(s for s in unique if norad_id(s["line1"]) == 25544)
        self.assertEqual(iss["group"], "stations")


class TestDedupe(unittest.TestCase):
    def test_first_occurrence_wins_and_order_is_stable(self):
        sats = [
            rec("ISS (visual copy)", 25544, "visual"),
            rec("HST", 20580, "visual"),
            rec("ISS (stations copy)", 25544, "stations"),
        ]
        unique = dedupe(sats)
        self.assertEqual([s["name"] for s in unique],
                         ["ISS (visual copy)", "HST"])

    def test_empty_input_yields_empty_output(self):
        self.assertEqual(dedupe([]), [])


class TestGate(unittest.TestCase):
    def test_gate_boundary_at_minimum(self):
        self.assertFalse(gate_ok(MIN_SATELLITES - 1))
        self.assertTrue(gate_ok(MIN_SATELLITES))


class TestSnapshotWriting(unittest.TestCase):
    def test_write_snapshot_shape_and_atomic_no_part_leftover(self):
        snapshot = {
            "fetchedAt": "2026-08-25T00:00:00Z",
            "sourceUrl": "https://celestrak.org/NORAD/elements/gp.php",
            "satellites": [rec("HST", 20580, "visual")],
        }
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "nested" / "tles.json"
            write_snapshot(snapshot, out)
            self.assertFalse((Path(td) / "nested" / "tles.json.part").exists())
            data = json.loads(out.read_text(encoding="utf-8"))
        self.assertEqual(data["fetchedAt"], "2026-08-25T00:00:00Z")
        self.assertIn("sourceUrl", data)
        self.assertEqual(len(data["satellites"]), 1)
        self.assertEqual(set(data["satellites"][0]), {"name", "line1", "line2", "group"})


if __name__ == "__main__":
    unittest.main()
