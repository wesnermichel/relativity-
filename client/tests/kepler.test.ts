import { describe, expect, it } from "vitest";
import { DEG_TO_RAD, DAYS_PER_JULIAN_CENTURY, SECONDS_PER_DAY } from "../src/physics/constants";
import { EARTH_ELEMENTS, MARS_ELEMENTS } from "../src/physics/bodies";
import { meanLongitudeToMeanAnomaly, positionFromElements, solveKeplerEquation } from "../src/physics/kepler";
import { vecLength } from "../src/physics/vector";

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
