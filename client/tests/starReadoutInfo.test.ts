import { describe, expect, it } from "vitest";
import type { StarCatalog } from "../src/data/loadStarCatalog";
import { describeStar } from "../src/data/starReadoutInfo";
import { dateToSimSeconds } from "../src/physics/constants";
import { emissionYear } from "../src/physics/stars";

/**
 * Tiny fake catalog: dyadic-rational values only, so Float32 storage is
 * lossless and assertions can use strict equality. Row index IS the key
 * space (see loadStarCatalog) — row 0 deliberately has NO proper name to
 * exercise the HIP-placeholder fallback.
 */
const FAKE_CATALOG: StarCatalog = {
  count: 3,
  raDeg: Float32Array.of(10, 110, 210),
  decDeg: Float32Array.of(20, -30.5, 45.25),
  // Row 0 ≈ Sirius-like (3 pc ⇒ 9.78 ly), row 1 ≈ Betelgeuse-ish (8 pc).
  distPc: Float32Array.of(3, 8, 100),
  mag: Float32Array.of(-1.46, 0.5, 6),
  bv: Float32Array.of(0, 1.5, 0.65),
  pmRaMasYr: Float32Array.of(546, 27, 0),
  pmDecMasYr: Float32Array.of(-1223, 11, 0),
  names: new Map([
    [1, "Betelgeuse"],
    [2, "Alpha"],
  ]),
};

describe("describeStar", () => {
  const NOW = dateToSimSeconds(new Date(Date.UTC(2026, 0, 1)));

  it("uses the proper name when the catalog has one", () => {
    expect(describeStar(FAKE_CATALOG, 1, NOW).label).toBe("Betelgeuse");
    expect(describeStar(FAKE_CATALOG, 2, NOW).label).toBe("Alpha");
  });

  it("falls back to an HIP placeholder for unnamed rows", () => {
    expect(describeStar(FAKE_CATALOG, 0, NOW).label).toBe("HIP 0");
  });

  it("converts parsecs to light-years rounded to one decimal", () => {
    // 3 pc × 3.26156 = 9.78468 ly → 9.8 ; 8 pc × 3.26156 = 26.09248 ly → 26.1
    expect(describeStar(FAKE_CATALOG, 0, NOW).distLy).toBe(9.8);
    expect(describeStar(FAKE_CATALOG, 1, NOW).distLy).toBe(26.1);
  });

  it("derives emission year through the shared physics helper", () => {
    for (const i of [0, 1, 2]) {
      expect(describeStar(FAKE_CATALOG, i, NOW).emissionYear).toBe(
        emissionYear(NOW, FAKE_CATALOG.distPc[i]),
      );
    }
  });

  it("reports a concrete year: 3 pc seen in 2026 received light from 2016", () => {
    // Light-time = 3 × 3.26156 ≈ 9.78 Julian yr before 2026-01-01 → mid-2016.
    expect(describeStar(FAKE_CATALOG, 0, NOW).emissionYear).toBe(2016);
  });

  it("passes magnitude and color index straight from the catalog row", () => {
    const s = describeStar(FAKE_CATALOG, 1, NOW);
    expect(s.mag).toBe(0.5);
    expect(s.bv).toBe(1.5);
  });
});
