import { describe, expect, it } from "vitest";
import {
  applyProperMotion,
  bvToRgb,
  emissionSimSeconds,
  equatorialToEclipticUnit,
  LY_PER_PC,
  starLightTimeSeconds,
} from "../src/physics/stars";

const EPSILON_OBLIQUITY_DEG = 23.43928;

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
