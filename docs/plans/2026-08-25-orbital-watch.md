# ORBITAL WATCH Implementation Plan — Phase 2.5

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Live SGP4-propagated satellites moving through the Sky Dome with true information-age readouts, plus a relativistic intel HUD and NVG/FLIR/CRT sensor looks.

**Architecture:** New dependency `satellite.js` (MIT) for SGP4. TLE snapshot JSON committed via Python pipeline; runtime live-refresh with fallback. New pure physics module `client/src/physics/satellites.ts` (TDD). Dome overlay component solves at 5 Hz + interpolates per frame. Single custom ShaderPass composer for sensor looks (three built-ins only).

**Tech Stack:** satellite.js ^5 · three/examples EffectComposer+ShaderPass · existing simClock/picking/UI infra.

**Conventions:** unchanged — teaching comments required, units in names, TDD, commit per task.

---

### Task 1: Branch + docs

Controller does: commit design doc + this plan on main, branch `orbital-watch`.

---

### Task 2: TLE pipeline (Python)

**Files:** Create `pipeline/fetch_tles.py`, `pipeline/test_fetch_tles.py`; Modify `.gitignore` nothing new; Output `client/public/catalog/tles.json` (**committed**, ~60 KB).

**Step 1 (test first, stdlib unittest):** golden ISS TLE trio parse → name "ISS (ZARYA)", noradId from L1 cols 3-7, epoch parsed from L1 cols 19-32 (YYDDD.dddddd); multi-group input → array order preserved; malformed entry skipped with count.
**Step 2:** Implement `fetch_tles.py`:
- GROUPS = {"stations": "stations", "visual": "visual", "gps-ops": "gps-ops"}
- URL template `https://celestrak.org/NORAD/elements/gp.php?GROUP={g}&FORMAT=tle`
- Parse 3-line records → `{"name","line1","line2","group"}` list; dedupe by NORAD id (stations ∩ visual overlap e.g. ISS — first group wins)
- Write JSON: `{"fetchedAt": <ISO UTC>, "sourceUrl": base, "satellites": [...]}` — atomic .part→replace like Phase 2
- CLI: `--out` default client/public/catalog/tles.json, `--redownload`
- Gate: ≥ 150 satellites else exit 1 before writing
**Step 3:** Run tests green; run pipeline; verify tles.json exists, count 180–260, contains ISS (ZARYA) & HST.
**Step 4:** Commit "feat(pipeline): CelesTrak TLE snapshot builder"

---

### Task 3: Satellite physics module (TDD)

**Files:** Create `client/src/physics/satellites.ts`; Test `client/tests/satellites.test.ts`; Modify root/client package deps: add `satellite.js@^5`.

**Contracts:**
```ts
export interface SatelliteRecord { name: string; line1: string; line2: string; group: string }
export interface SatelliteState {
  name: string; group: string;
  /** Unit direction FROM Earth center, ecliptic frame (same frame as stars). */
  direction: AuVec3;
  /** |r|/c at emission solve — seconds, typically 0.003–0.14. */
  dataAgeSeconds: number;
  altitudeKm: number;
  speedKmS: number;
}
export function parseTle(rec): SatrecHandle            // wraps satellite.js twoline2satrec
export function propagateEcliptic(handle, now: SimSeconds): SatelliteState | null  // null if SGP4 decays/errors or NaN
export function tleEpochSeconds(rec): SimSeconds       // from line1
export function isTleStale(rec, now): boolean          // |now − epoch| > 7 days
```
- propagateEcliptic: TWO-sweep light-age (d₀=|r(now)|/c; r₁=r(now−d₀); age=|r₁|/c); unit(ECI) → obliquity rotate (ε=23.43928°, inline scalars OK here — called ≤250×/solve, allocation acceptable BUT keep it modest: reuse plain object literals).
- Teaching comments: why SGP4 ≠ Kepler (drag, J2 perturbations — real propagator for real objects); TEME≈ECI simplification disclosed; the delicious inversion — stars need 500-year lookback, ISS needs 4 milliseconds, SAME equation.

**Tests:** golden ISS TLE → period sanity: state(t) ≈ state(t + 5560 s) direction within ~0.05 rad; altitude 400–430 km; GEO sat (from gps-ops fixture) age > LEO age; NCP-direction transform equivalence vs equatorialToEclipticUnit(0°,90°); decayed satrec → null not throw; stale detection boundary ±7 d.

Commit: "feat: SGP4 satellite physics — propagation, light-age, staleness"

---

### Task 4: Dome overlay + readouts

**Files:** Create `client/src/scene/SatelliteLayer.tsx`, `client/src/data/satReadoutInfo.ts`; Test `client/tests/satReadoutInfo.test.ts`; Modify `SkyDome.tsx` (render layer when enabled + pick routing), App wiring minimal.

**SatelliteLayer spec:**
- Props {catalog: TleSnapshot, visible: boolean}.
- Solve loop: setInterval-equivalent via accumulating useFrame dt → recompute all states every 0.2 s into a ref; EVERY frame interpolate positions between last two solves (lerp factor dt/0.2) writing IN-PLACE into position Float32Array attribute + needsUpdate (≤250 sats).
- Points material: color #ffb347 amber, size 3.5, sizeAttenuation false, additive blending, depthWrite false.
- Picking: same raycaster threshold pattern as stars; hover/click callbacks prop-drilled like SkyDome (`onHoverSat/onSelectSat`).
- Stale sats (isTleStale vs simClock t) render dimmer (separate dimmed color attr) — honesty made visible.
- Scrubbing: everything derives from simClock.get().t — rewind works automatically.

**satReadoutInfo.ts:** `describeSatellite(state)` → {label, group, dataAgeLabel ("84 ms" / "0.14 s"), altitudeKm, speedKmS} — ms precision under 1 s. Tests with fabricated states.

**UI wiring:** layer-toggle chip row (top-right, dome mode only): `SATELLITES [on/off]`. Readout card: reuse StarReadout card style — second card variant showing DATA AGE banner + alt/velocity lines.

Commit: "feat: live satellites in the dome — 5 Hz SGP4 solves, interpolated, pickable"

---

### Task 5: Intel HUD

**Files:** Create `client/src/ui/HudBar.tsx`; Modify App (dome mode renders HudBar).

Spec: fixed top bar, monospace, dark translucent: left `ORBITAL WATCH // RELATIVISTIC INTEL`, center sim UTC stamp (existing clock), right chip: `TLE LIVE (<age>)` or `TLE SNAPSHOT (<date>)` + `TLE STALE` warning when applicable. Props-driven, dumb component + tiny hook reading catalog meta + clock. No tests beyond typecheck (pure presentation).

Commit: "feat: orbital watch HUD bar with TLE freshness chip"

---

### Task 6: Sensor looks (post-processing)

**Files:** Create `client/src/scene/SensorPasses.tsx`; Modify App (wrap Canvas children scene render), keybind handler.

Spec:
- Import {EffectComposer} from "three/examples/jsm/postprocessing/EffectComposer.js", {RenderPass}, {ShaderPass} — bundled with three, NO new dep.
- ONE ShaderPass with fragment shader uniform `uMode` (0 normal,1 nvg,2 flir,3 crt):
  - NVG: luminance → green channel boost + animated noise grain + vignette
  - FLIR: luminance → ironbow gradient map + contrast curve
  - CRT: scanlines sin(y·density) + slight RGB shift + flicker
  - All include uTime uniform for animation.
- R3F integration: `<SensorPasses mode time/>` uses useFrame((state)=>composer.render(), priority=1) taking over render loop; RenderPass(scene,camera) from useThree; composer.setSize on viewport resize; dispose on unmount. Mode/time as refs NOT props-renders (update uniforms imperatively).
- Keybinds: window keydown 1–4 sets mode; HUD-less too (works solar mode).
- Comment header: these are COSMETIC — physics stays exact underneath; even our fantasy sensors don't change what light tells us.

Verify: build clean; manual QA later. Commit: "feat: sensor looks — single-pass NVG/FLIR/CRT post-processing"

---

### Task 7: Docs + verification

- README: Orbital Watch section (satellites in dome, HUD, keys 1–4, TLE freshness honesty), pipeline step `python3 pipeline/fetch_tles.py`.
- Full gates: vitest (~157+new), typecheck, build, server health.
- Final review subagent → merge flow per user.
