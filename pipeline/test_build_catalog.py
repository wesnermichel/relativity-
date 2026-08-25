"""Round-trip checks against published HYG v3 values + binary format contract."""
import struct
import unittest
from pathlib import Path

from build_catalog import FIELDS, record_size_bytes, parse_row, Row


class TestParse(unittest.TestCase):
    def test_sirius_row(self):
        # Published HYG v3 values for Sirius (HIP 32349).
        # NOTE: the real HYG v3/v4 CSV header uses "pmdec" (not "pmde"),
        # stores RA in decimal HOURS (converted to degrees by parse_row),
        # and lists pmra as -546.01 mas/yr (SIMBAD convention).
        r = parse_row({"ra": "6.75248098", "dec": "-16.71611595", "dist": "2.63772787",
                       "mag": "-1.46", "ci": "0.00", "pmra": "-546.01", "pmdec": "-1223.08",
                       "hip": "32349", "proper": "Sirius"})
        self.assertAlmostEqual(r.raDeg, 101.2872147)
        self.assertAlmostEqual(r.decDeg, -16.71611595)
        self.assertAlmostEqual(r.distPc, 2.63772787)
        self.assertAlmostEqual(r.mag, -1.46)
        self.assertAlmostEqual(r.bv, 0.00)
        self.assertAlmostEqual(r.pmRaMasYr, -546.01)
        self.assertAlmostEqual(r.pmDecMasYr, -1223.08)
        self.assertEqual(r.proper, "Sirius")

    def test_ra_hours_become_degrees(self):
        # Betelgeuse: HYG lists RA 5.919529 h; J2000 RA = 88.792935 deg.
        r = parse_row({"ra": "5.919529", "dec": "7.407063", "dist": "152.67",
                       "mag": "0.45", "ci": "1.78", "pmra": "27.33", "pmdec": "10.86",
                       "hip": "", "proper": ""})
        self.assertAlmostEqual(r.raDeg, 88.792935)

    def test_missing_ci_defaults_neutral(self):
        r = parse_row({"ra": "10", "dec": "20", "dist": "30", "mag": "4",
                       "ci": "", "pmra": "1", "pmdec": "2", "hip": "9", "proper": ""})
        self.assertEqual(r.bv, 0.5)

    def test_invalid_distance_is_none(self):
        r = parse_row({"ra": "10", "dec": "20", "dist": "-3", "mag": "4",
                       "ci": "0.5", "pmra": "", "pmdec": "", "hip": "9", "proper": ""})
        self.assertIsNone(r)  # filtered out downstream


class TestBinaryFormat(unittest.TestCase):
    def test_record_layout_is_seven_float32_little_endian(self):
        self.assertEqual(record_size_bytes(), 7 * 4)
        fields = ",".join(FIELDS)
        self.assertEqual(fields, "raDeg,decDeg,distPc,mag,bv,pmRaMasYr,pmDecMasYr")

    def test_pack_roundtrip(self):
        import build_catalog as bc
        r = Row(1.5, -2.5, 3.5, 4.5, 0.25, 6.5, -7.5, "X")
        blob = bc.pack_row(r)
        vals = struct.unpack("<7f", blob)
        self.assertEqual(len(blob), record_size_bytes())
        self.assertAlmostEqual(vals[0], 1.5); self.assertAlmostEqual(vals[5], 6.5)
