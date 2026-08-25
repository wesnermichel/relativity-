/**
 * Keplerian orbit propagation — JPL "Approximate Positions of the Major Planets".
 *
 * HOW AN ORBIT BECOMES A POSITION
 * -------------------------------
 * A Keplerian ellipse can be described by 6 numbers (elements). NASA/JPL
 * publishes each planet's elements at epoch J2000 plus how fast each element
 * drifts per century (orbits precess; nothing is fixed). From elements to a
 * 3D point takes four steps:
 *
 *   1. Advance the elements linearly to time t:      a(T), e(T), L(T)…
 *   2. Reduce to the mean anomaly:                   M = L − ϖ
 *      (where the planet WOULD be on a fictitious circular twin-orbit)
 *   3. Solve Kepler's transcendental equation for E: M = E − e·sin(E)
 *      (corrects the circle back into an ellipse; needs iteration because
 *       E appears both inside and outside the sine)
 *   4. Rotate the in-plane coords (x′, y′) up into the ecliptic frame by
 *      argument of perihelion ω, inclination i, node Ω.
 *
 * Validity: 1800 AD – 2050 AD. Beyond that, errors grow beyond the visual
 * accuracy this atlas cares about.
 */
import { DEG_TO_RAD, DAYS_PER_JULIAN_CENTURY, SECONDS_PER_DAY } from "./constants";
import type { AuVec3, OrbitalElementsWithRates, SimSeconds } from "./types";

const RAD_TO_DEG = 180 / Math.PI;

/** Centuries elapsed since J2000 — the independent variable JPL's rates use. */
export function simSecondsToJulianCenturies(t: SimSeconds): number {
  return t / (SECONDS_PER_DAY * DAYS_PER_JULIAN_CENTURY);
}

/** Time for one full revolution of these elements, in seconds. */
export function orbitalPeriodSeconds(el: OrbitalElementsWithRates): number {
  return Math.abs(360 / el.LDotDegPerCy) * DAYS_PER_JULIAN_CENTURY * SECONDS_PER_DAY;
}

/**
 * Solve M = E − e·sin(E) for the eccentric anomaly E (radians).
 *
 * Fast path: Newton–Raphson, which converges in a handful of steps for
 * planetary eccentricities (< ~0.5). For higher e the Newton iteration can
 * DIVERGE (the first step overshoots into the flat part of f and the
 * iterates oscillate away), so on non-convergence we fall back to
 * bisection: f(E) = E − e·sinE − M is strictly monotone
 * (f′ = 1 − e·cosE ≥ 1 − e > 0) and the root is provably bracketed on
 * [M − e, M + e], because f(M−e) = −e(1 + sin(M−e)) ≤ 0 and
 * f(M+e) = e(1 − sin(M+e)) ≥ 0. ~40 halvings shrink that bracket below
 * float64 resolution, so ANY elliptic orbit 0 ≤ e < 1 gets a correct root —
 * just slower than Newton.
 */
export function solveKeplerEquation(M: number, e: number, tolRad = 1e-10, maxIterations = 20): number {
  // Kepler's equation M = E − e·sinE only has the elliptic solution family
  // for 0 ≤ e < 1. Hyperbolic orbits (e ≥ 1) need different machinery
  // (M = e·sinh H − H) — refuse loudly rather than emit plausible nonsense.
  if (!(0 <= e && e < 1)) {
    throw new RangeError(
      `solveKeplerEquation requires 0 <= e < 1, got e=${e}: Kepler's equation `
      + `M = E − e·sinE only describes elliptic orbits; hyperbolic/parabolic `
      + `orbits (e >= 1) need different machinery.`,
    );
  }

  // Start from M plus a first-order ellipticity nudge (classic Danby guess).
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < maxIterations; i++) {
    // f(E) = E − e·sin(E) − M ; f′(E) = 1 − e·cos(E) ≥ 1 − e > 0
    const f = E - e * Math.sin(E) - M;
    if (Math.abs(f) < tolRad) return E;
    E -= f / (1 - e * Math.cos(E));
  }

  // Newton didn't converge — fall back to bisection on the provable bracket
  // above. Slower (~40 halvings to machine precision) but unconditionally
  // correct: monotone f means the sign change straddles exactly one root.
  let lo = M - e;
  let hi = M + e;
  let fLo = lo - e * Math.sin(lo) - M; // ≤ 0 always (see docstring)
  for (let i = 0; i < 60 && hi - lo > tolRad / 100; i++) {
    const mid = (lo + hi) / 2;
    const fMid = mid - e * Math.sin(mid) - M;
    if ((fMid < 0) === (fLo < 0)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

/** Wrap degrees into (−180, 180]. */
function wrapDegrees(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Mean longitude L minus longitude of perihelion ϖ, wrapped to (−180°, 180°]. */
export function meanLongitudeToMeanAnomaly(LDeg: number, periLongDeg: number): number {
  return wrapDegrees(LDeg - periLongDeg);
}

/**
 * Heliocentric ecliptic position (AU) of a body with the given elements at sim time t.
 * This is the TRUE geometric position — where the body physically is at instant t.
 * (Where you SEE it is lightDelay.ts's job.)
 */
export function positionFromElements(el: OrbitalElementsWithRates, t: SimSeconds): AuVec3 {
  const T = simSecondsToJulianCenturies(t);

  // Step 1 — advance elements linearly to T.
  const a = el.a + el.aDot * T;
  const e = el.e + el.eDot * T;
  const i = (el.iDeg + el.iDotDegPerCy * T) * DEG_TO_RAD;
  const L = el.LDeg + el.LDotDegPerCy * T;
  const periLong = el.periLongDeg + el.periLongDotDegPerCy * T;
  const node = (el.nodeLongDeg + el.nodeLongDotDegPerCy * T) * DEG_TO_RAD;
  // Argument of perihelion: angle from node to perihelion, measured in-orbit.
  const argPeri = (periLong - (el.nodeLongDeg + el.nodeLongDotDegPerCy * T)) * DEG_TO_RAD;

  // Step 2 — mean anomaly (radians).
  const M = meanLongitudeToMeanAnomaly(L, periLong) * DEG_TO_RAD;

  // Step 3 — Kepler's equation → eccentric anomaly.
  const E = solveKeplerEquation(M, e);
  // Belt-and-suspenders: a non-finite anomaly must NEVER flow into the
  // rotation matrices (and onward to lightDelay/rendering) as silent NaN.
  if (!Number.isFinite(E)) {
    throw new RangeError("Kepler solver failed to converge");
  }

  // In-plane coordinates relative to a focus (the Sun).
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);

  // Step 4 — rotate: perihelion → inclination → ascending node.
  const cw = Math.cos(argPeri), sw = Math.sin(argPeri);
  const cn = Math.cos(node), sn = Math.sin(node);
  const ci = Math.cos(i), si = Math.sin(i);

  return {
    x: (cw * cn - sw * sn * ci) * xp + (-sw * cn - cw * sn * ci) * yp,
    y: (cw * sn + sw * cn * ci) * xp + (-sw * sn + cw * cn * ci) * yp,
    z: sw * si * xp + cw * si * yp,
  };
}

/** Unused-but-exported helper kept for future phase (orbit drawing in deg). */
export const _radToDeg = RAD_TO_DEG;
