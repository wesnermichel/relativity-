# The Relativity Atlas — Phase 2 Design: Sky Dome

**Date:** 2026-08-25
**Status:** Approved

## Vision

Stand on Earth. Look up. Every point of light in the sky shows its own
different past — Sirius's image is 8.6 years old, Betelgeuse's roughly 550,
Vega's 25. Scrub time and each star renders where it *was* when its light
left, via retroactive proper motion. Hover any star: "the light you're seeing
left in YEAR X."

## Approved decisions

1. **Two switchable modes** — SOLAR SYSTEM ⟷ SKY DOME toggle; each mode does
   one thing vividly. No scale-compressed overlay.
2. **Proper motion included** — stars drawn at their catalog position shifted
   back over their own light-time (linear pm model, mas/yr).
3. **Hover/click readouts** — name (or HIP id), magnitude, distance ly,
   emission year of the received light.

## Data pipeline (`pipeline/`, Python stdlib only)

- Source: HYG v3 catalog CSV (~119k stars after filtering non-finite/non-positive distances).
- Output → `client/public/catalog/` (fetched at runtime, NEVER bundled):
  - `stars.bin` — row-order Float32 records ×7 fields: raDeg, decDeg, distPc,
    mag, bMinusV, pmRaMasYr (incl. cos δ convention), pmDecMasYr ≈ 3.2 MB
  - `named.json` — sparse {rowIndex → properName} (~300 entries)
  - `manifest.json` — counts, source URL, sha256 of source CSV
- Big artifacts gitignored; fresh clones run the pipeline once (documented).
- Round-trip asserts vs published values (Sirius, Betelgeuse, Vega).

## Physics additions (`client/src/physics/stars.ts`, Vitest)

- `equatorialToEclipticUnit(raDeg, decDeg)` — obliquity rotation ε=23.43928°;
  golden tests: vernal equinox → (1,0,0); June-solstice sun-direction → (0,1,0);
  NCP → (0, sin ε, cos ε).
- `starLightTimeSeconds(distPc)` = pc × 3.26156 ly × Julian-year-of-light.
- `emissionSimSeconds(now, distPc)` = now − light-time (the star-image age).
- `applyProperMotion(raDeg, decDeg, pmRa, pmDec, deltaYears)` — retroactive
  shift; sign pinned by test (star seen 100 yr later sits further along its pm vector).
- `bvToRgb(bv)` — B−V ∈ [−0.33, 2.0] → blue-white…red-orange, clamped.

## Rendering & UX

- `SkyDome.tsx`: one `THREE.Points` (single draw call, additive blending,
  depthWrite off), dome radius 1000 units, camera at center. Per-star color =
  bvToRgb × magnitude-derived brightness (10^(−0.4(mag−6.5)), clamped);
  sizeAttenuation off. Positions rebuilt on day-quantized epoch (same cadence
  as orbit rings). Milky Way band falls out of the data distribution for free.
- `DomeLookControls.tsx`: minimal drag yaw/pitch (OrbitControls' orbit model
  fights first-person look-around).
- `ModeToggle.tsx` top-center; dome mode hides solar markers/orbits/DelayPanel;
  ControlPanel persists (time scrubbing drives emission years); InfoCard legend
  swaps per mode.
- `CatalogLoader.tsx`: async fetch w/ progress flavor ("loading 120,000 years
  of history…").
- `StarReadout.tsx`: hover/click picking via Raycaster(points.threshold) →
  nearest-row lookup; readout card with name/HIP, mag, distance ly, emission year.

## Stretch (explicitly not built)

Betelgeuse supernova-status toggle; constellation lines; Gaia DR3 scale-up.

## Testing & verification

Pipeline round-trip asserts · Vitest coordinate/emission/pm/color tests ·
typecheck + build gates · human visual QA checklist (Milky Way visible,
Sirius ≈ 8.6 yr, scrubbing centuries visibly shifts high-pm stars like Arcturus).
