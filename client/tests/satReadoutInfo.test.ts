import { describe, expect, it } from "vitest";
import { describeSatellite } from "../src/data/satReadoutInfo";
import type { SatelliteState } from "../src/physics/satellites";

/**
 * Fabricated states — no SGP4 involved. The readout formatter must be pure
 * presentation math over whatever numbers propagation hands it, so the
 * fixtures pin EXACT strings: unit ambiguity (4 vs 0.004) is the bug class
 * this module exists to prevent.
 */
function fakeState(dataAgeSeconds: number): SatelliteState {
  return {
    name: "ISS (ZARYA)",
    group: "stations",
    direction: { x: 0, y: 0, z: 1 },
    dataAgeSeconds,
    altitudeKm: 417.5,
    speedKmS: 7.66,
  };
}

describe("describeSatellite", () => {
  it("reads an ISS-like age in whole milliseconds", () => {
    // Light left the ISS ~4 ms ago — saying "0.00 s" would be a lie by rounding.
    expect(describeSatellite(fakeState(0.004)).dataAgeLabel).toBe("4 ms");
  });

  it("reads a GEO-range age in seconds with two decimals", () => {
    // GPS-class range ≈ 0.14 s: milliseconds would read "140 ms" — legal but
    // the spec pins seconds at this magnitude, and 2dp keeps it honest.
    expect(describeSatellite(fakeState(0.14)).dataAgeLabel).toBe("0.14 s");
  });

  it("flips units exactly at the 100 ms boundary", () => {
    // The spec's own examples ("4 ms" vs "0.14 s") put the flip below a
    // tenth of a second — ms carry signal down there, seconds read cleaner
    // once triple-digit milliseconds would be needed.
    expect(describeSatellite(fakeState(0.0999)).dataAgeLabel).toBe("100 ms");
    expect(describeSatellite(fakeState(0.1)).dataAgeLabel).toBe("0.10 s");
    expect(describeSatellite(fakeState(1)).dataAgeLabel).toBe("1.00 s");
  });

  it("keeps trailing zeros so precision is visible, not implied", () => {
    expect(describeSatellite(fakeState(0.04)).dataAgeLabel).toBe("40 ms");
    expect(describeSatellite(fakeState(2.5)).dataAgeLabel).toBe("2.50 s");
  });

  it("carries identity through untouched", () => {
    const info = describeSatellite(fakeState(0.023));
    expect(info.label).toBe("ISS (ZARYA)");
    expect(info.group).toBe("stations");
  });

  it("carries altitude and speed through untouched (UI formats, model reports)", () => {
    const info = describeSatellite(fakeState(0.023));
    expect(info.altitudeKm).toBe(417.5);
    expect(info.speedKmS).toBe(7.66);
  });
});
