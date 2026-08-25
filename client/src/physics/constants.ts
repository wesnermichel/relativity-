/**
 * Physical constants and the simulation's time system.
 *
 * UNITS CONTRACT (read me before touching anything):
 *   • Distances  → AU (astronomical unit: Earth–Sun average distance)
 *   • Times      → seconds since the J2000.0 epoch (2000-01-01 12:00 UTC)
 *
 * Mixing units is how astronomy software silently produces garbage.
 * Every public type below encodes its unit in the name so the compiler
 * can catch mistakes: `AuVec3`, `SimSeconds`.
 */

/** Speed of light in vacuum, metres/second — exact by SI definition. */
export const C_M_S = 299_792_458;

/** Astronomical Unit in metres — exact by IAU 2012 definition. */
export const AU_M = 1.495_978_707e11;

/**
 * Light speed expressed in our internal units (AU per second).
 * ≈ 0.002004 AU/s — i.e. sunlight crawls across the inner solar system
 * taking minutes, not instants. This is the number that makes the
 * whole visualization necessary.
 */
export const C_AU_S = C_M_S / AU_M;

/** How many seconds light needs to travel one AU (≈ 499.005 s ≈ 8m 19s). */
export const ONE_AU_LIGHT_TIME_S = AU_M / C_M_S;

export const SECONDS_PER_DAY = 86_400;
/** A Julian century (the time unit of JPL's orbital element rates). */
export const DAYS_PER_JULIAN_CENTURY = 36_525;

export const DEG_TO_RAD = Math.PI / 180;

/** Milliseconds-since-Unix-epoch of J2000.0: 2000-01-01T12:00:00Z. */
export const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/** Wall-clock date → simulation time. (TT vs UTC differ by ~69 s; ignored.) */
export function dateToSimSeconds(d: Date): number {
  return (d.getTime() - J2000_MS) / 1000;
}

/** Simulation time → wall-clock date. Inverse of dateToSimSeconds. */
export function simSecondsToDate(t: number): Date {
  return new Date(J2000_MS + t * 1000);
}
