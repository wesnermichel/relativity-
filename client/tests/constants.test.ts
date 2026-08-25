import { describe, expect, it } from "vitest";
import { C_AU_S, C_M_S, AU_M, ONE_AU_LIGHT_TIME_S, J2000_MS, dateToSimSeconds, simSecondsToDate } from "../src/physics/constants";

describe("constants", () => {
  it("speed of light is exactly 299,792,458 m/s", () => {
    expect(C_M_S).toBe(299792458);
  });

  it("light takes ~499.005 s to cross 1 AU", () => {
    // This single number is why the Sun looks 8.3 minutes old.
    expect(AU_M / C_M_S).toBeCloseTo(ONE_AU_LIGHT_TIME_S, 6);
    expect(ONE_AU_LIGHT_TIME_S).toBeGreaterThan(499.0);
    expect(ONE_AU_LIGHT_TIME_S).toBeLessThan(499.01);
  });

  it("c converts AU/s consistently with the SI value", () => {
    expect(C_AU_S).toBeCloseTo(C_M_S / AU_M, 12);
  });

  it("round-trips dates through sim seconds", () => {
    const d = new Date(Date.UTC(2026, 2, 14, 7, 30, 0));
    expect(simSecondsToDate(dateToSimSeconds(d)).getTime()).toBe(d.getTime());
  });

  it("anchors sim-time zero exactly at the J2000 epoch", () => {
    expect(dateToSimSeconds(new Date(J2000_MS))).toBe(0);
    expect(simSecondsToDate(0).getTime()).toBe(Date.UTC(2000, 0, 1, 12));
  });
});
