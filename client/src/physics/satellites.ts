/**
 * Satellite physics — SGP4-propagated movers for the God's Eye View dome.
 *
 * WHY SGP4 AND NOT OUR KEPLER SOLVER: the planet solver in kepler.ts integrates
 * JPL's secular-rate elements — fine for bodies whose only perturbation is the
 * Sun's gravity. Satellites are different animals: at LEO altitude atmospheric
 * drag bleeds energy every revolution (encoded in the TLE's B* ballistic
 * coefficient), and Earth's equatorial bulge (the J2 harmonic) torques each
 * orbit so the ascending node precesses and perigee wanders degrees per day.
 * A two-body ellipse drifts kilometers within hours; SGP4 — the actual model
 * NORAD maintains its 20,000-object catalog against — absorbs drag and J2
 * into closed-form rate terms. This is not a toy orbit fitter: it is the real
 * propagator for real human objects.
 *
 * FRAME DISCLOSURE (TEME ~= J2000-equatorial): TLE vectors come out of SGP4 in
 * TEME (true equator, mean equinox OF DATE). We treat them as J2000 equatorial
 * and apply the same obliquity rotation (epsilon = 23.43928 deg) that stars.ts
 * uses. Skipping precession since J2000 leaves TEME ~0.37 deg off today,
 * growing ~50 arcsec/yr with scrub distance — a few dome pixels of rigid,
 * systematic offset. Honesty note, then move on.
 *
 * THE INVERSION: this module runs the SAME retarded-position equation as
 * stars.ts, and the punchline is the ratio. Betelgeuse's dome image needs a
 * ~500-year lookback; the ISS overhead needs about TWENTY-THREE milliseconds.
 * Twelve orders of magnitude apart, yet both are just "solve one light-time
 * earlier" — same subtraction, same solver concept. The universe does not care
 * whether the emitter is a dying supergiant or a tin can doing 7.66 km/s.
 *
 * UNITS CONTRACT: propagation works in ECI km / km-s internally; directions
 * leave as unit vectors in the ecliptic frame (same frame as the star
 * catalog); times are SimSeconds since J2000.0 like everywhere else.
 */
import { twoline2satrec, propagate as sgp4Propagate } from "satellite.js";
import type {
  EciVec3,
  Kilometer,
  KilometerPerSecond,
  PositionAndVelocity,
  SatRec,
} from "satellite.js";
import { C_M_S, DEG_TO_RAD, J2000_MS, SECONDS_PER_DAY, simSecondsToDate } from "./constants";
import { OBLIQUITY_DEG } from "./stars";
import type { AuVec3, SimSeconds } from "./types";

/** A TLE record exactly as stored in client/public/catalog/tles.json. */
export interface SatelliteRecord {
  name: string;
  line1: string;
  line2: string;
  group: string;
}

/**
 * Handle around satellite.js' satrec, extended with the display metadata the
 * dome needs on every solve. parseTle stamps name/group ONTO the satrec so
 * propagateEcliptic can return complete states from just (handle, time) —
 * callers never have to keep a parallel record lookup alive.
 */
export interface SatrecHandle extends SatRec {
  name: string;
  group: string;
}

export interface SatelliteState {
  name: string;
  group: string;
  /** Unit direction FROM Earth center, ecliptic frame (same frame as stars). */
  direction: AuVec3;
  /** |r|/c at emission solve — seconds, typically 0.003-0.14. */
  dataAgeSeconds: number;
  /** Height above Earth's mean radius, km. */
  altitudeKm: number;
  /** Magnitude of the ECI velocity vector, km/s. */
  speedKmS: number;
}

/**
 * Earth mean spherical radius, km. Altitude here is |r| minus THIS — a
 * deliberate simplification: geodetic (oblate-Earth) altitude differs by up to
 * ~21 km across latitudes, noise at dome scale. Disclosed and ignored.
 */
const EARTH_MEAN_RADIUS_KM = 6371.0;

/** Meters per km — bridges our SI speed of light into ECI kilometer units. */
const METERS_PER_KM = 1000;

/** Element sets older than this are dishonest on screen (dimmed downstream). */
const TLE_STALENESS_SECONDS = 7 * SECONDS_PER_DAY;

// Obliquity trig hoisted to module scope: computed once, zero trig per call.
// Sharing OBLIQUITY_DEG with stars.ts is the POINT — one tilt angle, two
// catalogs, one sky.
const COS_EPSILON = Math.cos(OBLIQUITY_DEG * DEG_TO_RAD);
const SIN_EPSILON = Math.sin(OBLIQUITY_DEG * DEG_TO_RAD);

/** Parse a TLE pair into satellite.js' internal element-set record. */
export function parseTle(rec: SatelliteRecord): SatrecHandle {
  return Object.assign(twoline2satrec(rec.line1, rec.line2), {
    name: rec.name,
    group: rec.group,
  });
}

/** Shape of client/public/catalog/tles.json, as the pipeline writes it. */
export interface TleSnapshot {
  fetchedAt: string;
  sourceUrl: string;
  satellites: SatelliteRecord[];
}

/**
 * Batch parse for dome consumers. Slot i of the result ALWAYS corresponds to
 * satellites[i] — no compaction, no reordering — so scene hover/click indices
 * need no translation table anywhere downstream. A record that somehow
 * explodes twoline2satrec collapses to a null SLOT instead of poisoning the
 * whole batch; callers park null slots offstage (never solved, never shown).
 */
export function parseTleAll(
  records: readonly SatelliteRecord[],
): (SatrecHandle | null)[] {
  return records.map((rec) => {
    try {
      return parseTle(rec);
    } catch {
      return null;
    }
  });
}

/**
 * Rotate an equatorial-frame unit vector into the ecliptic frame — pure
 * rotation about the x-axis (the vernal-equinox direction) by epsilon, inline
 * scalars, no per-call trig. Algebraically identical to stars.ts'
 * equatorialToEclipticUnit at the same input direction — tested for agreement.
 */
export function rotateEquatorialToEcliptic(v: AuVec3): AuVec3 {
  return {
    x: v.x,
    y: v.y * COS_EPSILON + v.z * SIN_EPSILON,
    z: -v.y * SIN_EPSILON + v.z * COS_EPSILON,
  };
}

/**
 * TLE epoch from line1 columns 19-32: YYDDD.dddddd (2-digit year + fractional
 * day of year). Years 57-99 mean 1900s, else 2000s — the standard TLE pivot.
 */
export function tleEpochSeconds(rec: SatelliteRecord): SimSeconds {
  const yy = parseInt(rec.line1.slice(18, 20), 10);
  const year = yy < 57 ? 2000 + yy : 1900 + yy;
  const dayOfYear = parseFloat(rec.line1.slice(20, 32));
  const ms = Date.UTC(year, 0, 1) + (dayOfYear - 1) * SECONDS_PER_DAY * 1000;
  return (ms - J2000_MS) / 1000;
}

/** True when the element set is more than 7 days from `now` in EITHER direction. */
export function isTleStale(rec: SatelliteRecord, now: SimSeconds): boolean {
  return Math.abs(now - tleEpochSeconds(rec)) > TLE_STALENESS_SECONDS;
}

/**
 * One SGP4 solve guarded three ways: satellite.js signals failure either by
 * setting position/velocity to literal `false` (decay / SGP4 error codes) or —
 * for garbage elements — by letting NaN flow through the math untouched with
 * no error flag set. Both shapes, plus any surprise throw, collapse to null.
 * Never throws.
 */
function eciStateAt(
  handle: SatrecHandle,
  t: SimSeconds,
): [EciVec3<Kilometer>, EciVec3<KilometerPerSecond>] | null {
  try {
    const pv: PositionAndVelocity = sgp4Propagate(handle, simSecondsToDate(t));
    if (
      typeof pv.position === "boolean" ||
      typeof pv.velocity === "boolean" ||
      !Number.isFinite(pv.position.x + pv.position.y + pv.position.z) ||
      !Number.isFinite(pv.velocity.x + pv.velocity.y + pv.velocity.z)
    ) {
      return null;
    }
    return [pv.position, pv.velocity];
  } catch {
    return null;
  }
}

/** Light-time for a range given in km, returned in seconds. */
function lightTimeSeconds(rangeKm: number): number {
  return (rangeKm * METERS_PER_KM) / C_M_S;
}

/**
 * Propagate a satellite to `now` and report what an Earth observer actually
 * SEES: the state as it stood when its light (here: the signal-derived data)
 * left the object.
 *
 * TWO-SWEEP LIGHT-AGE — same emission-time solve as stars.ts, one extra
 * refinement sweep because satellites MOVE during their own light-time:
 *   d0 = |r(now)| / c          range measured now -> first guess of delay
 *   r1 = r(now - d0)           re-solve at the guessed emission instant
 *   age = |r1| / c             honest data age, reported to the readout
 * For the ISS the two sweeps differ by ~15 cm of along-track motion — below
 * any pixel — so a third sweep would be numerology, not physics.
 */
export function propagateEcliptic(
  handle: SatrecHandle,
  now: SimSeconds,
): SatelliteState | null {
  const nowState = eciStateAt(handle, now);
  if (!nowState) return null;
  const [r0] = nowState;

  // Sweep 1: delay from the present-day range...
  const d0 = lightTimeSeconds(Math.hypot(r0.x, r0.y, r0.z));
  // ...sweep 2: the state AT that emission instant drives everything reported.
  const emitState = eciStateAt(handle, now - d0);
  if (!emitState) return null;
  const [pos1, vel1] = emitState;

  const rangeKm = Math.hypot(pos1.x, pos1.y, pos1.z);
  const unit: AuVec3 = { x: pos1.x / rangeKm, y: pos1.y / rangeKm, z: pos1.z / rangeKm };

  return {
    name: handle.name,
    group: handle.group,
    direction: rotateEquatorialToEcliptic(unit),
    dataAgeSeconds: lightTimeSeconds(rangeKm),
    altitudeKm: rangeKm - EARTH_MEAN_RADIUS_KM,
    speedKmS: Math.hypot(vel1.x, vel1.y, vel1.z),
  };
}
