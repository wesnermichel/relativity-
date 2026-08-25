/**
 * Catalog of solar-system bodies using JPL's Keplerian approximate elements
 * (E.M. Standish, "Keplerian Elements for Approximate Positions of the Major
 * Planets", valid 1800–2050). Values are element @ J2000 + rate per century.
 *
 * Frame: heliocentric ecliptic J2000. The Sun sits at the origin — in this
 * frame it cannot move, which conveniently makes ITS light-delay trivially
 * |observer|/c.
 */
import { DEG_TO_RAD } from "./constants";
import { positionFromElements } from "./kepler";
import type { AuVec3, CelestialBody, OrbitalElementsWithRates, SimSeconds } from "./types";

export const EARTH_ELEMENTS: OrbitalElementsWithRates = {
  a: 1.00000261, aDot: 0.00000562,
  e: 0.01671123, eDot: -0.00004392,
  iDeg: -0.00001531, iDotDegPerCy: -0.01294668,
  LDeg: 100.46457166, LDotDegPerCy: 35999.37244981,
  periLongDeg: 102.93768193, periLongDotDegPerCy: 0.32327364,
  nodeLongDeg: 0.0, nodeLongDotDegPerCy: 0.0,
};

export const MARS_ELEMENTS: OrbitalElementsWithRates = {
  a: 1.52371034, aDot: 0.00001847,
  e: 0.0933941, eDot: 0.00007882,
  iDeg: 1.84969142, iDotDegPerCy: -0.00813131,
  LDeg: -4.55343205, LDotDegPerCy: 19140.30268499,
  periLongDeg: -23.94362959, periLongDotDegPerCy: 0.44441088,
  nodeLongDeg: 49.55953891, nodeLongDotDegPerCy: -0.29257343,
};

const MERCURY_ELEMENTS: OrbitalElementsWithRates = {
  a: 0.38709927, aDot: 0.00000037,
  e: 0.20563593, eDot: 0.00001906,
  iDeg: 7.00497902, iDotDegPerCy: -0.00594749,
  LDeg: 252.2503235, LDotDegPerCy: 149472.67411175,
  periLongDeg: 77.45779628, periLongDotDegPerCy: 0.16047689,
  nodeLongDeg: 48.33076593, nodeLongDotDegPerCy: -0.12534081,
};

const VENUS_ELEMENTS: OrbitalElementsWithRates = {
  a: 0.72333566, aDot: 0.0000039,
  e: 0.00677672, eDot: -0.00004107,
  iDeg: 3.39467605, iDotDegPerCy: -0.0007889,
  LDeg: 181.9790995, LDotDegPerCy: 58517.81538729,
  periLongDeg: 131.60246718, periLongDotDegPerCy: 0.00268329,
  nodeLongDeg: 76.67984255, nodeLongDotDegPerCy: -0.27769418,
};

const JUPITER_ELEMENTS: OrbitalElementsWithRates = {
  a: 5.202887, aDot: -0.00011607,
  e: 0.04838624, eDot: -0.00013253,
  iDeg: 1.30439695, iDotDegPerCy: -0.00183714,
  LDeg: 34.39644051, LDotDegPerCy: 3034.74612775,
  periLongDeg: 14.72847983, periLongDotDegPerCy: 0.21252668,
  nodeLongDeg: 100.47390909, nodeLongDotDegPerCy: 0.20469106,
};

const SATURN_ELEMENTS: OrbitalElementsWithRates = {
  a: 9.53667594, aDot: -0.0012506,
  e: 0.05386179, eDot: -0.00050991,
  iDeg: 2.48599187, iDotDegPerCy: 0.00193609,
  LDeg: 49.95424423, LDotDegPerCy: 1222.49362201,
  periLongDeg: 92.59887831, periLongDotDegPerCy: -0.41897216,
  nodeLongDeg: 113.66242448, nodeLongDotDegPerCy: -0.28867794,
};

const URANUS_ELEMENTS: OrbitalElementsWithRates = {
  a: 19.18916464, aDot: -0.00196176,
  e: 0.04725744, eDot: -0.00004397,
  iDeg: 0.77263783, iDotDegPerCy: -0.00242939,
  LDeg: 313.23810451, LDotDegPerCy: 428.48202785,
  periLongDeg: 170.9542763, periLongDotDegPerCy: 0.40805281,
  nodeLongDeg: 74.01692503, nodeLongDotDegPerCy: 0.04240589,
};

const NEPTUNE_ELEMENTS: OrbitalElementsWithRates = {
  a: 30.06992276, aDot: 0.00026291,
  e: 0.00859048, eDot: 0.00005105,
  iDeg: 1.77004347, iDotDegPerCy: 0.00035372,
  LDeg: -55.12002969, LDotDegPerCy: 218.45945325,
  periLongDeg: 44.96476227, periLongDotDegPerCy: -0.32241464,
  nodeLongDeg: 131.78422574, nodeLongDotDegPerCy: -0.00508664,
};

function planet(name: string, color: string, displayRadiusAu: number, elements: OrbitalElementsWithRates): CelestialBody {
  return {
    name,
    color,
    displayRadiusAu,
    elements,
    positionAt: (t: SimSeconds): AuVec3 => positionFromElements(elements, t),
  };
}

/** The Sun: pinned to the frame origin. */
export const SUN: CelestialBody = {
  name: "Sun",
  color: "#ffd27d",
  displayRadiusAu: 0.15,
  positionAt: () => ({ x: 0, y: 0, z: 0 }),
};

export const EARTH: CelestialBody = planet("Earth", "#5b8dd9", 0.045, EARTH_ELEMENTS);
export const MARS: CelestialBody = planet("Mars", "#d1683f", 0.036, MARS_ELEMENTS);

/** All rendered bodies (Phase 1: Sun + inner planets + gas giants). */
export const SOLAR_SYSTEM_BODIES: readonly CelestialBody[] = [
  SUN,
  planet("Mercury", "#b5a7a7", 0.02, MERCURY_ELEMENTS),
  planet("Venus", "#e6c98f", 0.04, VENUS_ELEMENTS),
  EARTH,
  MARS,
  planet("Jupiter", "#d8b48f", 0.09, JUPITER_ELEMENTS),
  planet("Saturn", "#e3cf9e", 0.08, SATURN_ELEMENTS),
  planet("Uranus", "#9fd6dc", 0.06, URANUS_ELEMENTS),
  planet("Neptune", "#6081e0", 0.06, NEPTUNE_ELEMENTS),
];

export const DEG = DEG_TO_RAD;
