/** Shared domain types. Units live in the names — see constants.ts. */

/** Position/displacement vector in AU, heliocentric ecliptic frame. */
export interface AuVec3 {
  x: number;
  y: number;
  z: number;
}

/** Seconds since J2000.0. Just a number, but named for safety. */
export type SimSeconds = number;

/** Classical Keplerian elements (angles in degrees). */
export interface OrbitalElements {
  /** Semi-major axis (AU). */
  a: number;
  /** Eccentricity (dimensionless). */
  e: number;
  /** Inclination to the ecliptic (deg). */
  iDeg: number;
  /** Mean longitude (deg). */
  LDeg: number;
  /** Longitude of perihelion ϖ (deg). */
  periLongDeg: number;
  /** Longitude of ascending node Ω (deg). */
  nodeLongDeg: number;
}

/** Elements plus their linear rates per Julian century (JPL's model). */
export interface OrbitalElementsWithRates extends OrbitalElements {
  aDot: number;
  eDot: number;
  iDotDegPerCy: number;
  LDotDegPerCy: number;
  periLongDotDegPerCy: number;
  nodeLongDotDegPerCy: number;
}

/** Anything we can place in space at a given sim time. */
export interface CelestialBody {
  /** Display name, e.g. "Mars". */
  name: string;
  /** CSS/three.js hex color for rendering. */
  color: string;
  /** Radius to DRAW on screen (scene units = AU). Real planets would be invisible dots. */
  displayRadiusAu: number;
  /**
   * Heliocentric ecliptic position at simulation time t (AU).
   * For the Sun this is always the origin.
   */
  positionAt(t: SimSeconds): AuVec3;
  /**
   * JPL Keplerian elements driving positionAt. Bodies pinned to the frame
   * origin (the Sun) have none — and therefore get no orbit path drawn.
   */
  elements?: OrbitalElementsWithRates;
}
