import { describe, expect, it } from "vitest";
import { DEG_TO_RAD, DAYS_PER_JULIAN_CENTURY, SECONDS_PER_DAY } from "../src/physics/constants";
import { EARTH_ELEMENTS, MARS_ELEMENTS } from "../src/physics/bodies";
import { meanLongitudeToMeanAnomaly, positionFromElements, solveKeplerEquation } from "../src/physics/kepler";
import { vecLength } from "../src/physics/vector";
import type { AuVec3, SimSeconds } from "../src/physics/types";

describe("solveKeplerEquation", () => {
  it("circular orbit: eccentric anomaly equals mean anomaly", () => {
    // With e = 0 the equation E - 0·sin(E) = M collapses to E = M.
    expect(solveKeplerEquation(1.234, 0)).toBeCloseTo(1.234, 12);
  });

  it("satisfies Kepler's equation for a very eccentric orbit", () => {
    const M = 3.0;
    const e = 0.9;
    const E = solveKeplerEquation(M, e);
    expect(E - e * Math.sin(E)).toBeCloseTo(M, 10);
  });
});

describe("solveKeplerEquation — domain & robustness", () => {
  it("throws RangeError outside the elliptic family (e < 0 or e >= 1)", () => {
    // M = E − e·sinE only describes the ELLIPTIC solution family, valid for
    // 0 ≤ e < 1. Hyperbolic orbits (e ≥ 1) need different machinery
    // (M = e·sinh H − H). Refuse loudly instead of returning plausible garbage.
    expect(() => solveKeplerEquation(1.0, 1.0)).toThrow(RangeError);
    expect(() => solveKeplerEquation(1.0, 1.2)).toThrow(RangeError);
    expect(() => solveKeplerEquation(0.5, -0.1)).toThrow(RangeError);
  });

  it("converges on a dense M grid even at extreme eccentricity e = 0.9", () => {
    // Regression: the π-start Newton guess diverges for many NEGATIVE M at
    // high e (and meanLongitudeToMeanAnomaly wraps M into (-180°, 180°],
    // so negative M is half of all production calls). Every root must exist
    // AND satisfy Kepler's equation.
    const e = 0.9;
    const samples = 1001;
    for (let k = 0; k < samples; k++) {
      const M = -2 * Math.PI + (k / (samples - 1)) * 4 * Math.PI;
      const E = solveKeplerEquation(M, e);
      expect(Number.isFinite(E), `E not finite at M=${M}`).toBe(true);
      expect(Math.abs(E - e * Math.sin(E) - M), `residual too big at M=${M}`).toBeLessThan(1e-9);
    }
  });

  it("positionFromElements throws RangeError for hyperbolic elements instead of leaking NaN", () => {
    // e ≥ 1 would fabricate NaN in sqrt(1 − e²) downstream — fail loudly first.
    const hyperbolic = { ...EARTH_ELEMENTS, e: 1.0000001, eDot: 0 };
    expect(() => positionFromElements(hyperbolic, 0)).toThrow(RangeError);
  });

  it("positionFromElements throws 'failed to converge' if a non-finite E ever escapes", () => {
    // Defense-in-depth: NaN elements poison M → non-finite E must never reach
    // the rotation matrices silently.
    const poisoned = { ...EARTH_ELEMENTS, LDeg: Number.NaN };
    expect(() => positionFromElements(poisoned, 0)).toThrow(RangeError);
    expect(() => positionFromElements(poisoned, 0)).toThrow(/failed to converge/);
  });
});

describe("handedness & direction of motion (golden)", () => {
  /** Heliocentric ecliptic longitude in [0, 360) — atan2(y, x) is what pins handedness. */
  function eclipticLongitudeDeg(p: AuVec3): number {
    const lonDeg = (Math.atan2(p.y, p.x) * 180) / Math.PI;
    return (lonDeg + 360) % 360;
  }

  it("Earth's heliocentric ecliptic longitude at J2000 is ≈ +100.38°", () => {
    // Golden value from J2000 geometry: Sun's geocentric longitude ≈ 280.46°,
    // so Earth sits ≈ 180° opposite ⇒ ~100.4°. A sign-flipped axis or swapped
    // atan2 argument would land near its mirror (259.6°) and fail here.
    const lon = eclipticLongitudeDeg(positionFromElements(EARTH_ELEMENTS, 0));
    expect(Math.abs(lon - 100.38)).toBeLessThan(0.05);
  });

  it("Earth's longitude INCREASES over a quarter year (prograde motion)", () => {
    // Prograde = counterclockwise seen from ecliptic north = longitude grows.
    // Pins that the rotation matrices preserve right-handed orientation.
    const quarterYearSec: SimSeconds = 0.25 * 365.25 * 86400;
    const lambdaNow = eclipticLongitudeDeg(positionFromElements(EARTH_ELEMENTS, 0));
    const lambdaQuarterLater = eclipticLongitudeDeg(positionFromElements(EARTH_ELEMENTS, quarterYearSec));
    expect(lambdaQuarterLater).toBeGreaterThan(lambdaNow);
  });
});

describe("meanLongitudeToMeanAnomaly", () => {
  it("wraps into (-180°, 180°]", () => {
    // 185 - 10 = 175 ok; 370 - 350 = 20 ok; -190 wraps to +170.
    expect(meanLongitudeToMeanAnomaly(160, 350)).toBeCloseTo(170, 8);
    expect(meanLongitudeToMeanAnomaly(185, 10)).toBeCloseTo(175, 8);
  });
});

describe("positionFromElements", () => {
  it("places Earth at ~0.9833 AU from the Sun at J2000 (near perihelion)", () => {
    const r = vecLength(positionFromElements(EARTH_ELEMENTS, 0));
    expect(r).toBeGreaterThan(0.9828);
    expect(r).toBeLessThan(0.9838);
  });

  it("keeps Mars between perihelion and aphelion at J2000", () => {
    const r = vecLength(positionFromElements(MARS_ELEMENTS, 0));
    expect(r).toBeGreaterThan(1.38); // perihelion q ≈ 1.381 AU
    expect(r).toBeLessThan(1.67);    // aphelion Q ≈ 1.666 AU
  });

  it("repeats after one orbital period (L advances 360°)", () => {
    const periodSec = (360 / MARS_ELEMENTS.LDotDegPerCy) * DAYS_PER_JULIAN_CENTURY * SECONDS_PER_DAY;
    const t = 800_000_000; // some arbitrary mid-life moment
    const p1 = positionFromElements(MARS_ELEMENTS, t);
    const p2 = positionFromElements(MARS_ELEMENTS, t + periodSec);
    const drift = vecLength({ x: p1.x - p2.x, y: p1.y - p2.y, z: p1.z - p2.z });
    expect(drift).toBeLessThan(0.01); // < 1% of orbit radius; rates are linear approximations
  });

  it("stays on the ecliptic plane for zero-inclination orbits", () => {
    const flat = { ...MARS_ELEMENTS, iDeg: 0, iDotDegPerCy: 0 };
    const p = positionFromElements(flat, 123_456_789);
    expect(p.z).toBeCloseTo(0, 9);
  });
});

describe("sanity of angle units", () => {
  it("DEG_TO_RAD is π/180", () => {
    expect(DEG_TO_RAD).toBeCloseTo(Math.PI / 180, 15);
  });
});
