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
import { Fragment, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { CameraRig } from "./scene/CameraRig";
import { SolarSystem } from "./scene/SolarSystem";
import { SkyDome } from "./scene/SkyDome";
import { DomeLookControls } from "./scene/DomeLookControls";
import { ClockDriver } from "./scene/ClockDriver";
import { ControlPanel } from "./ui/ControlPanel";
import { DelayPanel } from "./ui/DelayPanel";
import { InfoCard } from "./ui/InfoCard";
import { ModeToggle, type ViewMode } from "./ui/ModeToggle";
import { CatalogGate } from "./ui/CatalogGate";
import { StarReadout } from "./ui/StarReadout";
import { describeStar } from "./data/starReadoutInfo";
import { EARTH } from "./physics/bodies";
import { simClock } from "./state/simClock";

/** The observer of Phase 1: you, standing conceptually on Earth. */
export const OBSERVER_BODY = EARTH;

/** Matches DelayPanel's readout cadence; only runs while dome UI is up. */
const READOUT_POLL_MS = 250;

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

export default function App() {
  const [mode, setMode] = useState<ViewMode>("solar");
  // Hover previews, click pins: two independent slots, pin wins on display.
  const [hoveredStar, setHoveredStar] = useState<number | null>(null);
  const [selectedStar, setSelectedStar] = useState<number | null>(null);
  const now = useSimSecondsWhileDome(mode === "dome");

  const handleMode = (next: ViewMode) => {
    setMode(next);
    // Star indices are row handles into the dome; stale ones must not leak
    // across mode switches into a freshly remounted scene.
    setHoveredStar(null);
    setSelectedStar(null);
  };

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
              {/* The Sun IS the light source: intensity tuned for AU-scale scene units. */}
              <pointLight position={[0, 0, 0]} intensity={4000} decay={2} />
              {/* ONE rAF driver for the whole app — mounted through EVERY mode. */}
              <ClockDriver />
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
                  <DomeLookControls />
                </Fragment>
              ) : null}
            </Canvas>
            <InfoCard mode={mode} />
            <ControlPanel />
            <DelayPanel observer={OBSERVER_BODY} visible={mode === "solar"} />
            <ModeToggle mode={mode} onMode={handleMode} />
            {mode === "dome" && <StarReadout star={readout} />}
          </>
          );
        }}
      </CatalogGate>
    </div>
  );
}
