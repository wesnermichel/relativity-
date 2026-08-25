/**
 * Star-catalog mathematics — the sky-dome side of relativity.
 *
 * What you see tonight is each star as it was when its light left. But HYG
 * lists true astrometric positions at epoch J2000 — NOT the retarded
 * positions your eye receives. To draw "what you actually see", run each
 * star's clock backwards over its own light-time and slide it along its
 * proper motion. For Sirius that's 8.6 years of drift (barely visible);
 * for fast-movers like Barnard's Star or Arcturus scrubbed across centuries,
 * the whole constellation slowly comes alive.
 *
 * Catalog conventions (HYG v3):
 *   • ra/dec      — degrees, epoch J2000
 *   • dist        — parsecs
 *   • pmra        — proper motion in RA INCLUDING the cos(dec) factor, mas/yr
 *   • pmde        — proper motion in Dec, mas/yr
 */
import { DEG_TO_RAD, simSecondsToDate } from "./constants";
import type { AuVec3 } from "./types";

/** Earth's axial tilt (J2000 obliquity) — the angle between equator and ecliptic. */
export const OBLIQUITY_DEG = 23.43928;

/** IAU definition: exactly 648000/π AU… numerically ≈ 3.26156 ly. */
export const LY_PER_PC = 3.26156;

/** Seconds in one Julian year (the unit light-years are defined against). */
export const SECONDS_PER_JULIAN_YEAR = 365.25 * 86400;

/**
 * Hard ceiling imposed by JS `Date` (valid range ±8.64e15 ms ≈ ±273,785 yr):
 * the largest distance whose light-time can still map to a calendar year at
 * all — 8.64e15 ms ÷ 1000 ÷ seconds-per-year ÷ light-years-per-parsec ≈
 * 83,943 pc. Past this, no implementation could produce a year.
 */
export const MAX_REPRESENTABLE_DIST_PC =
  (8.64e15 / 1000) / SECONDS_PER_JULIAN_YEAR / LY_PER_PC;

/**
 * Deliberate NaN guard, a safety margin inside the hard ceiling above:
 * light-times beyond 8.0e15 ms ≈ 253,000 yr ≈ 77,700 pc return NaN instead
 * of a date that would silently go invalid ("light left NaN" on the dome).
 */
const MAX_LIGHT_TIME_MS = 8.0e15;

/**
 * Rotate a direction from the equatorial frame to the ecliptic frame.
 * Pure rotation about the x-axis (the vernal-equinox direction) by the obliquity.
 */
export function equatorialToEclipticUnit(raDeg: number, decDeg: number): AuVec3 {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const xEq = Math.cos(dec) * Math.cos(ra);
  const yEq = Math.cos(dec) * Math.sin(ra);
  const zEq = Math.sin(dec);

  const cosE = Math.cos(OBLIQUITY_DEG * DEG_TO_RAD);
  const sinE = Math.sin(OBLIQUITY_DEG * DEG_TO_RAD);
  return {
    x: xEq,
    y: yEq * cosE + zEq * sinE,
    z: -yEq * sinE + zEq * cosE,
  };
}

/** Light-time for a star at `distPc` parsecs, in seconds of simulation time. */
export function starLightTimeSeconds(distPc: number): number {
  return distPc * LY_PER_PC * SECONDS_PER_JULIAN_YEAR;
}

/**
 * Simulation instant whose received light from this star is arriving at `now`.
 * Guarded against the JS `Date` range: stars whose light has been traveling
 * longer than MAX_LIGHT_TIME_MS return NaN rather than a silently invalid
 * date. The guard lives here — every consumer of emission time hits the same
 * wall — so `emissionYear` inherits it for free.
 */
export function emissionSimSeconds(now: number, distPc: number): number {
  const lightTimeS = starLightTimeSeconds(distPc);
  if (lightTimeS * 1000 > MAX_LIGHT_TIME_MS) return NaN;
  return now - lightTimeS;
}

/** Calendar year (integer) in which the light we receive at `now` left the star. */
export function emissionYear(now: number, distPc: number): number {
  return simSecondsToDate(emissionSimSeconds(now, distPc)).getUTCFullYear();
}

/**
 * Shift J2000 coordinates by linear proper motion over `deltaYears`.
 * Positive deltaYears = forward in time. Small-angle model: exact enough for
 * every star in the catalog except within ~1° of the poles. Polaris sits
 * inside that guard zone (dec ≈ 89.35°, so cos δ < the 0.02 clamp below) and
 * its RA drift is underestimated ~43% over 500 yr — about 10″ of sky angle.
 * Invisible to the eye and negligible at dome scale.
 *
 * Dec is intentionally unclamped: centuries of high-dec pmDec can push |dec|
 * past 90°, where the direction mirrors back across the pole rather than
 * wrapping. Out of realistic scrub range; noted for honesty.
 */
export function applyProperMotion(
  raDeg: number,
  decDeg: number,
  pmRaMasYr: number,
  pmDecMasYr: number,
  deltaYears: number,
): [number, number] {
  const DEC_DEG_PER_MAS_YR = 1 / 3.6e6;
  const decShiftDeg = pmDecMasYr * DEC_DEG_PER_MAS_YR * deltaYears;
  const raShiftDeg = (pmRaMasYr * DEC_DEG_PER_MAS_YR * deltaYears) /
    Math.max(Math.cos(decDeg * DEG_TO_RAD), 0.02); // guard pole singularity
  let ra = (raDeg + raShiftDeg) % 360;
  if (ra < 0) ra += 360;
  return [ra, decDeg + decShiftDeg];
}

/** Piecewise-linear anchors: [B−V, R, G, B]. Hoisted to module scope so each
 *  `bvToRgb` call does zero array allocations (the dome calls it per star,
 *  per frame). Fit to blackbody colors of real spectral classes. */
const BV_STOPS: Array<[number, number, number, number]> = [
  [-0.33, 0.62, 0.70, 1.00],
  [0.0, 0.86, 0.89, 1.00],
  [0.3, 1.00, 0.96, 0.88],
  [0.65, 1.00, 0.88, 0.72],
  [1.0, 1.00, 0.76, 0.55],
  [1.5, 1.00, 0.60, 0.38],
  [2.0, 1.00, 0.47, 0.25],
];

/**
 * B−V color index → normalized RGB.
 * Piecewise-linear interpolation over BV_STOPS: O/B stars (B−V ≈ −0.33) are
 * blue-white, M red giants (≈ 2.0) are deep orange-red, Sun-like (≈ 0.65)
 * are warm white.
 */
export function bvToRgb(bv: number): [number, number, number] {
  const t = Math.min(Math.max(bv, BV_STOPS[0][0]), BV_STOPS[BV_STOPS.length - 1][0]);
  for (let i = 1; i < BV_STOPS.length; i++) {
    if (t <= BV_STOPS[i][0]) {
      const [b0, r0, g0, bl0] = BV_STOPS[i - 1];
      const [b1, r1, g1, bl1] = BV_STOPS[i];
      const f = (t - b0) / (b1 - b0);
      return [r0 + f * (r1 - r0), g0 + f * (g1 - g0), bl0 + f * (bl1 - bl0)];
    }
  }
  return [1, 1, 1];
}
