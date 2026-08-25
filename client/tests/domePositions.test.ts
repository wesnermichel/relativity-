import { describe, expect, it } from "vitest";
import type { StarCatalog } from "../src/data/loadStarCatalog";
import { DOME_RADIUS, computeDomePositions } from "../src/data/domePositions";
import {
  SECONDS_PER_JULIAN_YEAR,
  applyProperMotion,
  emissionSimSeconds,
  equatorialToEclipticUnit,
} from "../src/physics/stars";

/** Field-major catalog fixture from plain rows (defaults mirror the pipeline). */
function makeCatalog(
  rows: Array<{
    raDeg: number;
    decDeg: number;
    distPc: number;
    mag?: number;
    bv?: number;
    pmRaMasYr?: number;
    pmDecMasYr?: number;
  }>,
): StarCatalog {
  const n = rows.length;
  const cat: StarCatalog = {
    count: n,
    raDeg: new Float32Array(n),
    decDeg: new Float32Array(n),
    distPc: new Float32Array(n),
    mag: new Float32Array(n),
    bv: new Float32Array(n),
    pmRaMasYr: new Float32Array(n),
    pmDecMasYr: new Float32Array(n),
    names: new Map(),
  };
  rows.forEach((r, i) => {
    cat.raDeg[i] = r.raDeg;
    cat.decDeg[i] = r.decDeg;
    cat.distPc[i] = r.distPc;
    cat.mag[i] = r.mag ?? 6.5;
    cat.bv[i] = r.bv ?? 0.5;
    cat.pmRaMasYr[i] = r.pmRaMasYr ?? 0;
    cat.pmDecMasYr[i] = r.pmDecMasYr ?? 0;
  });
  return cat;
}

describe("computeDomePositions", () => {
  it("places every star exactly on the dome sphere", () => {
    // Poles, equator, seam — directions must stay unit before scaling.
    const cat = makeCatalog([
      { raDeg: 0, decDeg: 0, distPc: 1 },
      { raDeg: 359.99, decDeg: 89.9, distPc: 10 },
      { raDeg: 200, decDeg: -89.9, distPc: 100 },
      { raDeg: 269.45, decDeg: 4.69, distPc: 1.8, pmRaMasYr: -797, pmDecMasYr: 10300 },
    ]);
    const pos = computeDomePositions(cat, 800_000_000);
    expect(pos.length).toBe(cat.count * 3);
    for (let i = 0; i < cat.count; i++) {
      const len = Math.hypot(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
      expect(len).toBeCloseTo(DOME_RADIUS, 2);
    }
    expect(DOME_RADIUS).toBe(1000);
  });

  it("renders a different sky at two epochs", () => {
    const cat = makeCatalog([
      { raDeg: 269.45, decDeg: 4.69, distPc: 1.8, pmRaMasYr: -797, pmDecMasYr: 10300 },
      { raDeg: 101.287, decDeg: -16.716, distPc: 2.6377, pmRaMasYr: 546.01, pmDecMasYr: -1223.08 },
    ]);
    const atJ2000 = computeDomePositions(cat, 0);
    const millenniumLater = computeDomePositions(cat, 1000 * SECONDS_PER_JULIAN_YEAR);
    expect(atJ2000).not.toEqual(millenniumLater);
  });

  it("moves a Barnard-like fast-mover farther than a Sirius-like drifter", () => {
    const cat = makeCatalog([
      { raDeg: 269.45, decDeg: 4.69, distPc: 1.8, pmRaMasYr: -797, pmDecMasYr: 10300 },
      { raDeg: 101.287, decDeg: -16.716, distPc: 2.6377, pmRaMasYr: 546.01, pmDecMasYr: -1223.08 },
    ]);
    const a = computeDomePositions(cat, 0);
    const b = computeDomePositions(cat, 1000 * SECONDS_PER_JULIAN_YEAR);
    const shift = (row: number): number =>
      Math.hypot(b[3 * row] - a[3 * row], b[3 * row + 1] - a[3 * row + 1], b[3 * row + 2] - a[3 * row + 2]);
    // Total pm 10,330 vs 1,339 mas/yr — the gap must survive rendering units.
    expect(shift(0)).toBeGreaterThan(shift(1) * 3);
  });

  // Grid pin for the inline kernel vs the physics-layer reference: one
  // near-equator row can't catch pole-clamp or RA-wrap drift. dec ±89.5
  // forces the Math.max(cos δ, 0.02) clamp branch; RA 0.0005 / 359.9995
  // under both pm signs forces both `% 360` wrap branches. 0.001 pc keeps
  // light-time short so the synthetic pm below moves stars whole degrees.
  const GRID_DEC_DEG = [-89.5, -45, 0, 45, 89.5];
  const GRID_RA_DEG = [0.0005, 90, 179.9995, 359.9995];
  const PM_SIGN_COMBOS: Array<[number, number]> = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const NOW = 800_000_000;
  const DIST_PC = 0.001;
  const DELTA_YEARS = emissionSimSeconds(NOW, DIST_PC) / SECONDS_PER_JULIAN_YEAR;
  /** mas/yr shifting a star ~3° over DELTA_YEARS (seam-test arithmetic). */
  const GRID_PM_MAS_YR = (3 * 3.6e6) / DELTA_YEARS;

  it.each(
    GRID_DEC_DEG.flatMap((decDeg) =>
      GRID_RA_DEG.flatMap((raDeg) =>
        PM_SIGN_COMBOS.map(([sRa, sDec]) => ({
          decDeg,
          raDeg,
          sign: `(${sRa > 0 ? "+" : "-"},${sDec > 0 ? "+" : "-"})`,
          pmRaMasYr: sRa * GRID_PM_MAS_YR,
          pmDecMasYr: sDec * GRID_PM_MAS_YR,
        })),
      ),
    ),
  )(
    "matches the reference tuple math: dec=$decDeg ra=$raDeg pm=$sign",
    ({ decDeg, raDeg, pmRaMasYr, pmDecMasYr }) => {
      const cat = makeCatalog([
        { raDeg, decDeg, distPc: DIST_PC, pmRaMasYr, pmDecMasYr },
      ]);
      const pos = computeDomePositions(cat, NOW);
      // Feed the reference the catalog's Float32-rounded inputs — comparing
      // against raw closure literals would measure storage rounding, not
      // kernel drift.
      const deltaYears =
        emissionSimSeconds(NOW, cat.distPc[0]) / SECONDS_PER_JULIAN_YEAR;
      const [ra, dec] = applyProperMotion(
        cat.raDeg[0],
        cat.decDeg[0],
        cat.pmRaMasYr[0],
        cat.pmDecMasYr[0],
        deltaYears,
      );
      const v = equatorialToEclipticUnit(ra, dec);
      const ref = [v.x * DOME_RADIUS, v.y * DOME_RADIUS, v.z * DOME_RADIUS];
      // Vertex buffers store Float32 (~3e-5 rounding at r=1000), so 1e-4
      // scene units is tight but quantization-proof.
      for (let k = 0; k < 3; k++) {
        expect(Math.abs(pos[k] - ref[k])).toBeLessThan(1e-4);
      }
    },
  );

  it("crosses the RA seam continuously in direction space", () => {
    // Rows converge on RA 0°/360° from both sides; their rendered points
    // must agree (angle-space wrapping differences must never bend the sky).
    const now = 800_000_000;
    const DIST_PC = 0.001;
    const deltaYears = emissionSimSeconds(now, DIST_PC) / SECONDS_PER_JULIAN_YEAR;
    const masToCrossDeg = (deg: number): number => (deg * 3.6e6) / deltaYears;
    const cat = makeCatalog([
      // +shift wraps DOWN through 360 → 0; −shift lands on 0 unwrapped.
      { raDeg: 359.9995, decDeg: 0, distPc: DIST_PC, pmRaMasYr: masToCrossDeg(0.0005) },
      { raDeg: 0.0005, decDeg: 0, distPc: DIST_PC, pmRaMasYr: -masToCrossDeg(0.0005) },
      // −shift wraps UP through 0 → 360; matches an unmoved twin.
      { raDeg: 0.0002, decDeg: 0, distPc: DIST_PC, pmRaMasYr: -masToCrossDeg(0.0004) },
      { raDeg: 359.9998, decDeg: 0, distPc: DIST_PC, pmRaMasYr: 0 },
    ]);
    const pos = computeDomePositions(cat, now);
    for (let k = 0; k < 3; k++) {
      expect(pos[k]).toBeCloseTo(pos[3 + k], 3);       // 360→0 meets 0
      expect(pos[6 + k]).toBeCloseTo(pos[9 + k], 3);   // 0→360 meets 359.9998
    }
  });

  it("stays NaN-free across the full pipeline value ranges", () => {
    // HYG v3 reaches 100,000 pc — well past the ~77,700 pc Date-range guard
    // in emissionSimSeconds. Every distance the pipeline can emit must land
    // on the dome as a finite point, never NaN.
    const cat = makeCatalog([
      { raDeg: 0, decDeg: -89.9, distPc: 0.1, pmRaMasYr: 9999, pmDecMasYr: -9999 },
      { raDeg: 359.99, decDeg: 89.9, distPc: 2.6377, pmRaMasYr: -797, pmDecMasYr: 10300 },
      { raDeg: 266.4, decDeg: -28.9, distPc: 77_724 }, // just inside the guard
      { raDeg: 90, decDeg: 45, distPc: 77_726 },       // just outside it
      { raDeg: 180, decDeg: -45, distPc: 100_000 },    // HYG maximum
      { raDeg: 270, decDeg: 0, distPc: 50_000, pmRaMasYr: 917, pmDecMasYr: -917 },
    ]);
    const pos = computeDomePositions(cat, 800_000_000);
    for (let i = 0; i < pos.length; i++) {
      expect(Number.isFinite(pos[i])).toBe(true);
    }
  });
});
