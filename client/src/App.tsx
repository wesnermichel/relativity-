/**
 * App shell: one Canvas, one rAF driver, two worlds.
 *
 * CONTROL-SYSTEM INVARIANT: <CameraRig/> (solar orbit camera) and
 * <DomeLookControls/> (first-person dome look) BOTH seize the camera, so
 * they must NEVER be mounted together. The mode branch below is mutually
 * exclusive by construction; the dome branch also carries a key so every
 * re-entry remounts it fresh and DomeLookControls re-seizes the camera from
 * a clean slate.
 *
 * CatalogGate sits OUTSIDE the Canvas (DOM can't live in the three.js
 * reconciler) and hands its catalog down through children-as-function at a
 * stable tree position — so this component's Canvas, and the single
 * ClockDriver rAF loop inside it, survive loading→ready and every mode flip
 * without remounting.
 */
import { Fragment, useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { CameraRig } from "./scene/CameraRig";
import { SolarSystem } from "./scene/SolarSystem";
import { SkyDome } from "./scene/SkyDome";
import { SatelliteLayer } from "./scene/SatelliteLayer";
import { DomeLookControls } from "./scene/DomeLookControls";
import { ClockDriver } from "./scene/ClockDriver";
import { SensorPasses, SENSOR_MODE_LABELS } from "./scene/SensorPasses";
import { ControlPanel } from "./ui/ControlPanel";
import { DelayPanel } from "./ui/DelayPanel";
import { InfoCard } from "./ui/InfoCard";
import { ModeToggle, type ViewMode } from "./ui/ModeToggle";
import { CatalogGate } from "./ui/CatalogGate";
import { StarReadout } from "./ui/StarReadout";
import { SatReadout } from "./ui/SatReadout";
import { SatelliteToggle } from "./ui/SatelliteToggle";
import { HudBar } from "./ui/HudBar";
import { describeStar } from "./data/starReadoutInfo";
import { describeSatellite } from "./data/satReadoutInfo";
import {
  isTleStale,
  parseTleAll,
  propagateEcliptic,
  type TleSnapshot,
} from "./physics/satellites";
import { EARTH } from "./physics/bodies";
import { simClock } from "./state/simClock";

/** The observer of Phase 1: you, standing conceptually on Earth. */
export const OBSERVER_BODY = EARTH;

/** Matches DelayPanel's readout cadence; only runs while dome UI is up. */
const READOUT_POLL_MS = 250;

/**
 * How long a TLE capture may claim "LIVE" on the HUD. Everything served
 * comes from the committed snapshot file, so this is a TRUST label, not a
 * transport label: inside the window someone ran the pipeline today and the
 * elements are as good as live; past it the chip prints the capture date
 * and lets you judge the age yourself.
 */
const TLE_FRESH_WINDOW_MS = 24 * 60 * 60 * 1000;

/** e.code of keys 1–4 → sensor modes 0..3 (see SensorPasses). */
const SENSOR_KEY_CODES = ["Digit1", "Digit2", "Digit3", "Digit4"];

/**
 * Polled sim-time snapshot for emission-year readouts (NOT a subscription —
 * see ControlPanel/DelayPanel). Scrubbing across centuries must drag the
 * "light left YEAR" line along with the sky, so the year recomputes at 4 Hz
 * while dome mode is active and costs nothing otherwise.
 */
function useSimSecondsWhileDome(active: boolean): number {
  const [t, setT] = useState(() => simClock.get().t);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setT(simClock.get().t), READOUT_POLL_MS);
    return () => clearInterval(id);
  }, [active]);
  return t;
}

/**
 * TLE snapshot loader — deliberately NOT a CatalogGate: the snapshot is
 * COMMITTED (~60 KB static JSON served from public/), so failure ≈ never,
 * and when it does fail the honest UX is silence — satellites absent, a
 * console.warn, the dome otherwise untouched. A retry-gate would hand a
 * non-critical asset veto power over the whole sky.
 */
function useTleCatalog(): TleSnapshot | null {
  const [tles, setTles] = useState<TleSnapshot | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/catalog/tles.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<TleSnapshot>;
      })
      .then((snap) => {
        if (!cancelled) setTles(snap);
      })
      .catch((err: unknown) => {
        console.warn("TLE snapshot unavailable — satellites absent:", err);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return tles;
}

export default function App() {
  const [mode, setMode] = useState<ViewMode>("solar");
  // Hover previews, click pins: two independent slots, pin wins on display.
  const [hoveredStar, setHoveredStar] = useState<number | null>(null);
  const [selectedStar, setSelectedStar] = useState<number | null>(null);
  // The satellite twin, parallel to the stars': same hover/pin discipline.
  const tles = useTleCatalog();
  const [hoveredSat, setHoveredSat] = useState<number | null>(null);
  const [selectedSat, setSelectedSat] = useState<number | null>(null);
  const [satEnabled, setSatEnabled] = useState(true);
  // Cosmetic sensor look (0 NORMAL). Keybinds 1–4 work in BOTH modes — the
  // pass rides over the solar system too. Physics untouched underneath.
  const [sensorMode, setSensorMode] = useState(0);
  const now = useSimSecondsWhileDome(mode === "dome");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Don't hijack digits typed into inputs (datetime-local scrubbing).
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      const idx = SENSOR_KEY_CODES.indexOf(e.code);
      if (idx >= 0) setSensorMode(idx);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleMode = (next: ViewMode) => {
    setMode(next);
    // Row indices are handles into their own catalogs; stale ones must not
    // leak across mode switches into a freshly remounted scene.
    setHoveredStar(null);
    setSelectedStar(null);
    setHoveredSat(null);
    setSelectedSat(null);
  };

  const satIndex = selectedSat ?? hoveredSat;
  // Same pure batch parse the layer runs — slot i IS satellites[i].
  const satHandles = useMemo(
    () => (tles ? parseTleAll(tles.satellites) : null),
    [tles],
  );
  /**
   * Live contact card: ONE fresh SGP4 solve per poll tick for just the
   * tracked satellite. The layer's 5 Hz ring buffer stays internal — React
   * pays four solves a second here instead of re-rendering for each solve.
   */
  const satContact = useMemo(() => {
    if (!tles || !satHandles || satIndex === null || satIndex >= satHandles.length) return null;
    const handle = satHandles[satIndex];
    if (!handle) return null;
    const state = propagateEcliptic(handle, now);
    if (!state) return null;
    return { ...describeSatellite(state), stale: isTleStale(tles.satellites[satIndex], now) };
  }, [tles, satHandles, satIndex, now]);

  /**
   * HUD trust label for the TLE catalog — see TLE_FRESH_WINDOW_MS. Parsed
   * (never string-sliced) so any ISO variant survives; unparseable dates
   * degrade to SNAPSHOT without a date rather than inventing one. Derived
   * from polled `now`, not a mount-time capture: a session crossing the 24 h
   * boundary must watch its LIVE chip expire — honesty is the HUD's job.
   */
  const tleFreshness = useMemo<{ source: "live" | "snapshot"; fetchedAt?: string }>(() => {
    if (!tles?.fetchedAt) return { source: "snapshot" };
    const ms = Date.parse(tles.fetchedAt);
    if (!Number.isFinite(ms)) return { source: "snapshot" };
    // Future-dated fetchedAt is nonsense; only trust timestamps in the past.
    const age = Date.now() - ms;
    const fresh = age >= 0 && age < TLE_FRESH_WINDOW_MS;
    return { source: fresh ? "live" : "snapshot", fetchedAt: tles.fetchedAt };
  }, [tles, now]);

  /**
   * Stale census at the polled instant, over the same records the layer
   * draws (isTleStale = epoch > 7 days from sim time either direction).
   * Derived in render from `now`, so it rides the 250 ms poll and costs
   * nothing while paused; ~200 cheap column reads at 4 Hz is noise.
   */
  const staleTleCount = useMemo(() => {
    if (!tles) return 0;
    let n = 0;
    for (const rec of tles.satellites) if (isTleStale(rec, now)) n++;
    return n;
  }, [tles, now]);

  // Pin wins: click pins the card, hover merely previews until then.
  // (Computed inside the gate callback below — catalog is only in scope there.)
  const readoutIndex = selectedStar ?? hoveredStar;

  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      {/* Gate renders children(catalog) FIRST, always, so the subtree below
          keeps one stable position across loading → ready. */}
      <CatalogGate active={mode === "dome"}>
        {(catalog) => {
          const readout =
            catalog !== null &&
            readoutIndex !== null &&
            readoutIndex < catalog.count
              ? describeStar(catalog, readoutIndex, now)
              : null;
          return (
          <>
            <Canvas camera={{ position: [0, 10, 18], fov: 45 }} gl={{ antialias: true }}>
              <color attach="background" args={["#020208"]} />
              <ambientLight intensity={0.25} />
              {/* The Sun IS the light source. Physical falloff (decay 2) in AU
                  units: intensity ≈ 2.5 gives Earth ~2.5 (slightly hot, reads
                  well), Mercury a blown-white 16 (true — it IS blasted), and
                  Neptune a honest near-black 0.003 (planets carry a little
                  self-glow below so the outer system never vanishes). */}
              <pointLight position={[0, 0, 0]} intensity={2.5} decay={2} />
              {/* ONE rAF driver for the whole app — mounted through EVERY mode. */}
              <ClockDriver />
              {/* Cosmetic sensor looks — owns rendering at priority 1, BOTH modes. */}
              <SensorPasses mode={sensorMode} />
              {mode === "solar" ? (
                <>
                  {/* Anchors the gaze on Earth once, then hands the camera to the user. */}
                  <CameraRig />
                  <SolarSystem observer={OBSERVER_BODY} />
                </>
              ) : catalog !== null ? (
                <Fragment key="sky-dome">
                  <SkyDome
                    catalog={catalog}
                    onHoverStar={setHoveredStar}
                    onSelectStar={setSelectedStar}
                  />
                  {/* Snapshot-gated: fetch failure leaves stars alone. */}
                  {tles && (
                    <SatelliteLayer
                      catalog={tles}
                      visible={satEnabled}
                      onHoverSat={setHoveredSat}
                      onSelectSat={setSelectedSat}
                    />
                  )}
                  <DomeLookControls />
                </Fragment>
              ) : null}
            </Canvas>
            <InfoCard mode={mode} />
            <ControlPanel />
            <DelayPanel observer={OBSERVER_BODY} visible={mode === "solar"} />
            <ModeToggle mode={mode} onMode={handleMode} />
            {mode === "dome" && (
              <HudBar
                t={now}
                sensorLabel={SENSOR_MODE_LABELS[sensorMode]}
                tleSource={tleFreshness.source}
                tleFetchedAt={tleFreshness.fetchedAt}
                staleCount={staleTleCount}
              />
            )}
            {mode === "dome" && (
              <>
                {/* One contact at a time: a live satellite outranks the
                    ancient stars, so the star card steps aside. */}
                <StarReadout star={satContact ? null : readout} />
                <SatReadout contact={satContact} />
                <SatelliteToggle
                  enabled={satEnabled}
                  onToggle={() => {
                    setSatEnabled((v) => !v);
                    // A vanished dot must not leave its readout behind.
                    setHoveredSat(null);
                    setSelectedSat(null);
                  }}
                />
              </>
            )}
          </>
          );
        }}
      </CatalogGate>
    </div>
  );
}
