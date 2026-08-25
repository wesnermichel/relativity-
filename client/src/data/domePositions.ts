/**
 * Dome geometry kernel — pure math, no three.js, no allocations.
 *
 * Each point is drawn where the star was when ITS light left — the sky you
 * see is a mosaic of different centuries. Sirius shows 2017; Betelgeuse,
 * the late 1400s; and scrubbing time makes fast-movers visibly crawl while
 * distant giants hold nearly still.
 *
 * WHY THIS DUPLICATES physics/stars.ts: this runs for all ~119k stars every
 * simulated day. The reference helpers (`applyProperMotion`,
 * `equatorialToEclipticUnit`) allocate a tuple + object PER STAR — thousands
 * of short-lived objects per rebuild — so the hot loop inlines their exact
 * arithmetic into scalars writing straight into the output buffer.
 * tests/domePositions.test.ts pins the copy to the originals star-for-star;
 * if you change either side, change both and keep that test green.
 */
import { DEG_TO_RAD } from "../physics/constants";
import { SECONDS_PER_JULIAN_YEAR, emissionSimSeconds } from "../physics/stars";
import type { SimSeconds } from "../physics/types";
import type { StarCatalog } from "./loadStarCatalog";

/** Dome radius in scene units. The camera lives at its center (dome mode). */
export const DOME_RADIUS = 1000;

const MAS_YR_TO_DEG = 1 / 3.6e6;
const OBLIQUITY_RAD = 23.43928 * DEG_TO_RAD;
const COS_EPS = Math.cos(OBLIQUITY_RAD);
const SIN_EPS = Math.sin(OBLIQUITY_RAD);

/**
 * Positions (xyz triplets) for every star at the instant `now`, each placed
 * on the dome sphere at its EMISSION-epoch direction:
 *   1. run the star's clock back over its own light-time,
 *   2. shift J2000 coordinates along linear proper motion to that epoch,
 *   3. rotate equatorial → ecliptic, scale by DOME_RADIUS.
 *
 * BEYOND-THE-GUARD DISTANCES: emissionSimSeconds returns NaN for light-times
 * past JS Date's range (~77,700 pc), but HYG v3 carries ~10k rows out to
 * 100,000 pc — and one NaN vertex would NaN three.js' boundingSphere and
 * frustum-cull the ENTIRE cloud. For those rows we drop the lookback term
 * entirely (the ∞-distance limit): they are drawn at catalog coordinates
 * propagated forward to `now`. Their true image age exceeds any calendar we
 * can express, and multiplying their noisy catalog proper motion by hundreds
 * of millennia of invented lookback would smear them across the sky anyway.
 */
export function computeDomePositions(
  catalog: StarCatalog,
  now: SimSeconds,
): Float32Array {
  const { count, raDeg, decDeg, distPc, pmRaMasYr, pmDecMasYr } = catalog;
  const out = new Float32Array(count * 3);
  const nowYears = now / SECONDS_PER_JULIAN_YEAR;

  for (let i = 0; i < count; i++) {
    const emissionS = emissionSimSeconds(now, distPc[i]);
    const deltaYears = Number.isFinite(emissionS)
      ? emissionS / SECONDS_PER_JULIAN_YEAR
      : nowYears;

    // applyProperMotion, inlined (degrees):
    const decShiftDeg = pmDecMasYr[i] * MAS_YR_TO_DEG * deltaYears;
    const decRad = decDeg[i] * DEG_TO_RAD;
    const raShiftDeg =
      (pmRaMasYr[i] * MAS_YR_TO_DEG * deltaYears) /
      Math.max(Math.cos(decRad), 0.02); // guard pole singularity
    let ra = (raDeg[i] + raShiftDeg) % 360;
    if (ra < 0) ra += 360;
    const cosDec = Math.cos(decRad + decShiftDeg * DEG_TO_RAD);
    const sinDec = Math.sin(decRad + decShiftDeg * DEG_TO_RAD);

    // equatorialToEclipticUnit, inlined:
    const xEq = cosDec * Math.cos(ra * DEG_TO_RAD);
    const yEq = cosDec * Math.sin(ra * DEG_TO_RAD);
    const zEq = sinDec;
    out[3 * i] = xEq * DOME_RADIUS;
    out[3 * i + 1] = (yEq * COS_EPS + zEq * SIN_EPS) * DOME_RADIUS;
    out[3 * i + 2] = (-yEq * SIN_EPS + zEq * COS_EPS) * DOME_RADIUS;
  }
  return out;
}
