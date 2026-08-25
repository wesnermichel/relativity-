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

/**
 * Solve M = E − e·sin(E) for the eccentric anomaly E (radians) by
 * Newton–Raphson. Converges in a handful of steps for planetary e (< 0.21),
 * and still behaves for comet-grade eccentricities thanks to the
 * e-dependent starting guess.
 */
export function solveKeplerEquation(M: number, e: number, tolRad = 1e-10, maxIterations = 20): number {
  // Start from M plus a first-order ellipticity nudge (classic Danby guess).
  let E = e < 0.8 ? M : Math.PI;
  for (let i = 0; i < maxIterations; i++) {
    // f(E) = E − e·sin(E) − M ; f′(E) = 1 − e·cos(E) ≥ 1 − e > 0
    const delta = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    E -= delta;
    if (Math.abs(delta) < tolRad) return E;
  }
  // Did not converge — caller gets NaN downstream and can fail loudly.
  return Number.NaN;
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
