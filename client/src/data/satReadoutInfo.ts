/**
 * Readout model for one tracked satellite: everything the SatReadout card
 * shows, derived from a propagated SatelliteState.
 *
 * UNITS ARE THE STORY: star readouts speak in YEARS ("light left 2016"),
 * satellite readouts speak in MILLISECONDS. Identical retarded-light
 * physics, nine orders of magnitude apart — this formatter's whole job is
 * to make that contrast legible instead of rounding it into silence.
 */
import type { SatelliteState } from "../physics/satellites";

export interface SatReadoutInfo {
  label: string;
  group: string;
  /** Light-age, human-formatted: whole ms under 1 s, else seconds at 2dp. */
  dataAgeLabel: string;
  altitudeKm: number;
  speedKmS: number;
}

/**
 * Pure presentation math over whatever numbers propagation hands up.
 * Formatting lives HERE (not in the card) so tests can pin exact strings
 * and the unit-flip boundary stays in exactly one place.
 *
 * UNIT FLIP AT 100 MS: below a tenth of a second, milliseconds carry real
 * information ("4 ms" vs "84 ms" spans LEO to MEO); by GEO-range ages
 * (~0.14 s) two-decimal seconds read cleaner than triple-digit ms. The
 * task sheet's examples — "4 ms" and "0.14 s" — pin this boundary.
 */
export function describeSatellite(state: SatelliteState): SatReadoutInfo {
  const age = state.dataAgeSeconds;
  return {
    label: state.name,
    group: state.group,
    dataAgeLabel:
      age < 0.1 ? `${Math.round(age * 1000)} ms` : `${age.toFixed(2)} s`,
    altitudeKm: state.altitudeKm,
    speedKmS: state.speedKmS,
  };
}
