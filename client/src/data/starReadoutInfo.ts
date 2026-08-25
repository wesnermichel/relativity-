/**
 * Readout model for one catalog row: everything the StarReadout card shows,
 * derived from raw catalog fields + the current simulation instant.
 *
 * NAMING COMPROMISE: HYG v3 ships HIP numbers, but our 7-float binary row
 * format (see build_catalog.py FIELDS) deliberately packs only astrometry —
 * no id field survived the trip. Until ids ship in a future catalog version,
 * unnamed stars get the placeholder "HIP <rowIndex>". The number is the ROW
 * index, not a real Hipparcos id; treat it as an opaque handle, nothing more.
 */
import { LY_PER_PC, emissionYear } from "../physics/stars";
import type { StarCatalog } from "./loadStarCatalog";

export interface StarReadout {
  label: string;
  mag: number;
  distLy: number;
  emissionYear: number;
  bv: number;
}

/** One decimal of light-year precision is plenty for a teaching readout. */
const ROUND_LY = 10;

export function describeStar(
  catalog: StarCatalog,
  index: number,
  now: number,
): StarReadout {
  return {
    label: catalog.names.get(index) ?? `HIP ${index}`,
    mag: catalog.mag[index],
    distLy: Math.round(catalog.distPc[index] * LY_PER_PC * ROUND_LY) / ROUND_LY,
    // Shared physics helper owns the light-time math AND its Date-range guard.
    emissionYear: emissionYear(now, catalog.distPc[index]),
    bv: catalog.bv[index],
  };
}
