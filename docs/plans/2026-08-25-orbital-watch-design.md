# ORBITAL WATCH — Phase 2.5 Design (God's Eye View remix)

**Date:** 2026-08-25
**Status:** Approved
**Provenance:** Remix of bilawalsidhu/gods-eye-view (MIT) — aesthetic grammar only;
our spin stays on relativity & time.

## Thesis

GEV shows a world that pretends everything is "now". ORBITAL WATCH keeps the
cockpit grammar (HUD, contact cards, sensor looks) but tells the physical truth:
**every contact wears its true information age.** The slider teaches: surveillance
range and time-travel range are the same dial — ISS images are ~4 ms old,
GPS ~70 ms, and the same interface that shows Betelgeuse's 500-year-old light.

## Approved scope

1. **Live satellites in the Sky Dome** (dome overlay, approved): CelesTrak TLE
   groups (stations, visual, gps-ops — ~210 sats, keyless) propagated via
   `satellite.js` (MIT) SGP4. Amber points moving across the star field,
   pickable like stars. Sim-clock scrubbing propagates them forward/backward.
2. **Relativistic Intel HUD**: top command bar (dome mode) — mission stamp,
   sim UTC, TLE-freshness chip; contact cards get classification-banner style
   `DATA AGE: 84 ms`.
3. **Sensor looks** (both modes): single GLSL post-pass with modes — Normal /
   NVG (green phosphor + grain) / FLIR (thermal palette) / CRT (scanlines) —
   keys 1–4 + HUD buttons. three.js built-in EffectComposer, zero new deps
   beyond satellite.js.

## Data strategy (local-first)

- `pipeline/fetch_tles.py`: downloads the three CelesTrak groups, parses to
  JSON snapshot `{name, line1, line2}` array + `{fetchedAt, sourceUrl}` →
  `client/public/catalog/tles.json` (**committed** — ~60 KB, offline fallback).
- Runtime: try live refresh (2 s timeout) → else bundled snapshot; HUD chip
  shows which + how old. On-theme: even our ephemeris data confesses its age.
- TLE staleness guard: |sim time − TLE epoch| > 7 days → "TLE STALE" badge,
  propagation continues (SGP4 tolerates it short-term).

## Physics

- satellite.js twoline2satrec + propagate(Date) → TEME/ECI km vector.
- Direction = unit(ECI) treated as equatorial frame → obliquity rotation
  (ε = 23.43928°, same as stars) → ecliptic unit → × DOME_RADIUS(1000).
- Light age: iterative-lite (2 sweeps): d₀ = |r(now)|/c → r₁ = r(now−d₀) →
  age = |r₁|/c. LEO ≈ 0.004 s … GEO ≈ 0.14 s.
- Motion smoothing: solve at 5 Hz, interpolate positions between solves
  (pattern borrowed from GEV's "one interval behind" trick). In-place
  Float32 attribute update (unlike stars, sats move every frame).

## Out of scope (v1)

Voice agent · orbit rings/trails · ground tracks · cockpit view ·
Earth-orbit inset zoom level · MongoDB.

## Testing

TLE parse goldens (ISS) · NCP-transform equivalence with star math ·
ISS period sanity (~92.9 min) · GEO-age > LEO-age · readout formatting ·
pipeline round-trip. Shaders verified via build + human QA checklist.
