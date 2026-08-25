import { describe, expect, it } from "vitest";
import { dateToSimSeconds } from "../src/physics/constants";
import {
  applyProperMotion,
  bvToRgb,
  emissionSimSeconds,
  emissionYear,
  equatorialToEclipticUnit,
  LY_PER_PC,
  MAX_REPRESENTABLE_DIST_PC,
  SECONDS_PER_JULIAN_YEAR,
  starLightTimeSeconds,
} from "../src/physics/stars";

const EPSILON_OBLIQUITY_DEG = 23.43928;

// Distance whose light-time hits the deliberate-NaN guard (8.0e15 ms of travel).
const GUARD_DIST_PC =
  8.0e15 / 1000 / (LY_PER_PC * SECONDS_PER_JULIAN_YEAR);

describe("equatorialToEclipticUnit", () => {
  it("leaves the vernal equinox fixed", () => {
    const v = equatorialToEclipticUnit(0, 0);
    expect(v.x).toBeCloseTo(1, 12);
    expect(v.y).toBeCloseTo(0, 12);
    expect(v.z).toBeCloseTo(0, 12);
  });

  it("maps the June-solstice sun direction onto the +y ecliptic axis", () => {
    // Sun at RA 6h, Dec +ε lies ON the ecliptic at ecliptic longitude 90°.
    const v = equatorialToEclipticUnit(90, EPSILON_OBLIQUITY_DEG);
    expect(v.x).toBeCloseTo(0, 9);
    expect(v.y).toBeCloseTo(1, 9);
    expect(v.z).toBeCloseTo(0, 9);
  });

  it("sends the north celestial pole to ecliptic latitude +66.56°", () => {
    const v = equatorialToEclipticUnit(0, 90);
    const latRad = Math.asin(Math.min(1, Math.max(-1, v.z)));
    expect((latRad * 180) / Math.PI).toBeCloseTo(90 - EPSILON_OBLIQUITY_DEG, 6);
    expect(v.x).toBeCloseTo(0, 12);
  });
});

describe("light time & emission", () => {
  it("converts parsecs through light-years", () => {
    expect(LY_PER_PC).toBeCloseTo(3.26156, 5);
    // Sirius at 2.6377 pc ≈ 8.60 ly ⇒ light-time ≈ 8.60 Julian years.
    const s = starLightTimeSeconds(2.6377);
    expect(s / (365.25 * 86400)).toBeCloseTo(2.6377 * 3.26156, 3);
  });

  it("an image received now was emitted earlier by its own light-time", () => {
    const now = 800_000_000;
    const emitted = emissionSimSeconds(now, 2.6377);
    expect(now - emitted).toBeCloseTo(starLightTimeSeconds(2.6377), 4);
  });
});

describe("applyProperMotion", () => {
  it("shifts a star FORWARD along its motion for later epochs", () => {
    // Barnard's Star: huge proper motion ≈ (-797, +10300) mas/yr.
    const [raLater, decLater] = applyProperMotion(269.45, 4.69, -797, 10300, 100);
    expect(decLater).toBeGreaterThan(4.69); // moving north
    expect(raLater).toBeLessThan(269.45);   // μ_α·cosδ negative ⇒ RA decreases
  });

  it("is antisymmetric in time", () => {
    const [raP, decP] = applyProperMotion(200, 30, 500, -300, 50);
    const [raM, decM] = applyProperMotion(200, 30, 500, -300, -50);
    expect(2 * 200 - raP - raM).toBeCloseTo(0, 9);
    expect(2 * 30 - decP - decM).toBeCloseTo(0, 9);
  });

  it("moves about one arcminute per century for a typical 500 mas/yr star", () => {
    const [, decLater] = applyProperMotion(10, 20, 0, 600, 100);
    expect(((decLater - 20) * 3600)).toBeCloseTo(60, 4); // 600 mas × 100 yr = 60,000 mas = 60″
  });

  it("crossing the RA 360°/0° seam forward or backward yields identical unit vectors", () => {
    // dec = 0 keeps cos(dec) = 1, so pmRa 1800 mas/yr over exactly 1 yr is
    // exactly 0.0005° of RA: the two calls converge on RA ≈ 0 from opposite
    // sides of the seam. Equality must hold in unit-vector space, not angle
    // space — that is the contract dome rendering relies on.
    const DEC = 0;
    const [raFwd] = applyProperMotion(359.9995, DEC, 1800, 0, 1); // wraps past 360
    const [raBwd] = applyProperMotion(0.0005, DEC, -1800, 0, 1);  // retreats toward 360
    expect(raFwd).toBeGreaterThanOrEqual(0);
    expect(raFwd).toBeLessThan(360);
    expect(raBwd).toBeGreaterThanOrEqual(0);
    expect(raBwd).toBeLessThan(360);
    const vFwd = equatorialToEclipticUnit(raFwd, DEC);
    const vBwd = equatorialToEclipticUnit(raBwd, DEC);
    expect(vFwd.x).toBeCloseTo(vBwd.x, 9);
    expect(vFwd.y).toBeCloseTo(vBwd.y, 9);
    expect(vFwd.z).toBeCloseTo(vBwd.z, 9);
  });
});

describe("emissionYear", () => {
  const NOW_2026 = dateToSimSeconds(new Date(Date.UTC(2026, 0, 1)));

  it("gives a finite, sane year for a Sirius-like distance", () => {
    // Seen from 2026-01-01, Sirius (2.6377 pc ≈ 8.6 ly) shows a ~2017 image.
    const year = emissionYear(NOW_2026, 2.6377);
    expect(Number.isFinite(year)).toBe(true);
    expect(year).toBeGreaterThanOrEqual(2015);
    expect(year).toBeLessThanOrEqual(2020);
  });

  it("stays finite just inside the representable-distance limit", () => {
    const justInside = GUARD_DIST_PC * 0.999;
    expect(Number.isFinite(emissionSimSeconds(NOW_2026, justInside))).toBe(true);
    expect(Number.isFinite(emissionYear(NOW_2026, justInside))).toBe(true);
  });

  it("deliberately returns NaN beyond the guard instead of a bogus year", () => {
    // Old behavior: a finite-but-garbage year from an out-of-range Date.
    const justOutside = GUARD_DIST_PC * 1.05;
    expect(emissionSimSeconds(NOW_2026, justOutside)).toBeNaN();
    expect(emissionYear(NOW_2026, justOutside)).toBeNaN();
  });

  it("MAX_REPRESENTABLE_DIST_PC tracks the JS Date ceiling", () => {
    // ±8.64e15 ms ÷ ms-per-s ÷ s/yr ÷ ly/pc ≈ 83,943 pc.
    expect(MAX_REPRESENTABLE_DIST_PC).toBeCloseTo(83_943, -1);
  });
});

describe("bvToRgb", () => {
  it("renders hot blue-white stars bluish", () => {
    const [r, , b] = bvToRgb(-0.33);
    expect(b).toBeGreaterThan(r);
  });
  it("renders cool red giants reddish", () => {
    const [r, , b] = bvToRgb(2.0);
    expect(r).toBeGreaterThan(b);
  });
  it("keeps every channel inside [0,1]", () => {
    for (const bv of [-0.33, 0.0, 0.5, 1.0, 2.0]) {
      for (const c of bvToRgb(bv)) expect(c).toBeGreaterThanOrEqual(0), expect(c).toBeLessThanOrEqual(1);
    }
  });
});
