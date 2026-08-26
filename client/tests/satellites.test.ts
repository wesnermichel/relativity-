import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SECONDS_PER_DAY } from "../src/physics/constants";
import { equatorialToEclipticUnit } from "../src/physics/stars";
import type { AuVec3 } from "../src/physics/types";
import {
  isTleStale,
  parseTle,
  parseTleAll,
  propagateEcliptic,
  rotateEquatorialToEcliptic,
  tleEpochSeconds,
  type SatelliteRecord,
} from "../src/physics/satellites";

// Fixtures are REAL TLE lines from the committed CelesTrak snapshot — same
// bytes the dome will consume in production.
interface TleSnapshotJson {
  fetchedAt: string;
  sourceUrl: string;
  satellites: SatelliteRecord[];
}
const snapshot: TleSnapshotJson = JSON.parse(
  readFileSync(new URL("../public/catalog/tles.json", import.meta.url), "utf-8"),
);
const ISS = snapshot.satellites.find((s) => s.name === "ISS (ZARYA)");
const GPS = snapshot.satellites.find((s) => s.group === "gps-ops");
if (!ISS || !GPS) throw new Error("fixture missing: ISS or gps-ops entry");

/** Angle between two unit direction vectors, radians. */
function angleBetweenRad(a: AuVec3, b: AuVec3): number {
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
  return Math.acos(dot);
}

/** Julian date -> seconds since J2000.0 (same convention as constants.ts). */
function jdToSimSeconds(jd: number): number {
  return (jd - 2451545.0) * SECONDS_PER_DAY;
}

describe("propagateEcliptic", () => {
  it("returns a sane LEO state for ISS near its own epoch", () => {
    const t0 = tleEpochSeconds(ISS);
    const state = propagateEcliptic(parseTle(ISS), t0);
    expect(state).not.toBeNull();
    if (!state) throw new Error("unreachable");
    expect(state.name).toBe("ISS (ZARYA)");
    expect(state.group).toBe("stations");
    // Epoch-relative band: ISS reboosts shift altitude over the years, so pin
    // to LEO rather than today's exact number (survives future TLE refreshes).
    expect(state.altitudeKm).toBeGreaterThanOrEqual(350);
    expect(state.altitudeKm).toBeLessThanOrEqual(500);
    // ISS orbital speed ~7.66 km/s.
    expect(state.speedKmS).toBeGreaterThan(7.0);
    expect(state.speedKmS).toBeLessThan(7.8);
    // Direction must be a unit vector...
    const len = Math.hypot(state.direction.x, state.direction.y, state.direction.z);
    expect(len).toBeCloseTo(1, 12);
    // ...and its light-time must land in the documented LEO band.
    expect(state.dataAgeSeconds).toBeGreaterThanOrEqual(0.003);
    expect(state.dataAgeSeconds).toBeLessThanOrEqual(0.14);
  });

  it("nearly repeats its direction after one ISS period (~5560 s)", () => {
    const t0 = tleEpochSeconds(ISS);
    const a = propagateEcliptic(parseTle(ISS), t0);
    const b = propagateEcliptic(parseTle(ISS), t0 + 5560);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    if (!a || !b) throw new Error("unreachable");
    // Drag + secular drift make it slightly less than a perfect return,
    // but well inside half a degree of sky angle.
    expect(angleBetweenRad(a.direction, b.direction)).toBeLessThan(0.05);
  });

  it("reports larger data age for GEO-range GPS than for LEO ISS", () => {
    const t0 = tleEpochSeconds(ISS);
    const issState = propagateEcliptic(parseTle(ISS), t0);
    const gpsState = propagateEcliptic(parseTle(GPS), t0);
    expect(issState).not.toBeNull();
    expect(gpsState).not.toBeNull();
    if (!issState || !gpsState) throw new Error("unreachable");
    // Light-age grows monotonically with distance: ~22 ms vs ~88 ms here.
    expect(gpsState.dataAgeSeconds).toBeGreaterThan(issState.dataAgeSeconds);
  });
});

describe("frame alignment with the star catalog", () => {
  it("sends pure +z ECI (the north celestial pole) where stars.ts puts dec +90°", () => {
    // The satellite path rotates raw ECI unit vectors directly; stars.ts goes
    // through ra/dec trig. Both must agree EXACTLY at the pole — that shared
    // frame is what lets satellite dots and star dots live in one dome.
    const fromSatellites = rotateEquatorialToEcliptic({ x: 0, y: 0, z: 1 });
    const fromStars = equatorialToEclipticUnit(0, 90);
    expect(fromSatellites.x).toBeCloseTo(fromStars.x, 12);
    expect(fromSatellites.y).toBeCloseTo(fromStars.y, 12);
    expect(fromSatellites.z).toBeCloseTo(fromStars.z, 12);
  });
});

describe("garbage input never throws", () => {
  it("corrupted line2 propagates to null, not an exception", () => {
    const corrupted: SatelliteRecord = { ...ISS, line2: "2 XXXXX  garbage" };
    const handle = parseTle(corrupted);
    const t0 = tleEpochSeconds(ISS);
    expect(propagateEcliptic(handle, t0)).toBeNull();
    // Far from epoch too — garbage stays garbage across scrub ranges.
    expect(propagateEcliptic(handle, t0 + 30 * SECONDS_PER_DAY)).toBeNull();
  });
});

describe("tleEpochSeconds / isTleStale", () => {
  it("matches satellite.js' own epoch decode within 1 s", () => {
    for (const rec of [ISS, GPS]) {
      const handle = parseTle(rec);
      const mine = tleEpochSeconds(rec);
      const theirs = jdToSimSeconds(handle.jdsatepoch);
      expect(Math.abs(mine - theirs)).toBeLessThan(1);
    }
  });

  it("flags staleness strictly beyond ±7 days from epoch", () => {
    const e = tleEpochSeconds(ISS);
    const WEEK = 7 * SECONDS_PER_DAY;
    expect(isTleStale(ISS, e)).toBe(false);
    expect(isTleStale(ISS, e + WEEK)).toBe(false); // boundary itself is fresh
    expect(isTleStale(ISS, e + WEEK - 1)).toBe(false);
    expect(isTleStale(ISS, e + WEEK + 1)).toBe(true);
    // Staleness is symmetric: a future-dated element set is just as dishonest.
    expect(isTleStale(ISS, e - WEEK)).toBe(false);
    expect(isTleStale(ISS, e - WEEK - 1)).toBe(true);
  });
});

describe("parseTleAll (batch parse for the dome layer)", () => {
  it("keeps slot i aligned with satellites[i] — no translation tables downstream", () => {
    // The dome layer and the readout both index by catalog row; a batch parse
    // that reordered or compacted would silently swap two satellites' dots.
    const records = [ISS, GPS];
    const handles = parseTleAll(records);
    expect(handles.length).toBe(2);
    expect(handles[0]?.name).toBe("ISS (ZARYA)");
    expect(handles[1]?.group).toBe("gps-ops");
  });

  it("an empty snapshot maps to an empty handle list", () => {
    expect(parseTleAll([])).toHaveLength(0);
  });
});
