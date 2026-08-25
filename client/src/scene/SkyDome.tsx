/**
 * The sky dome: ~119k points, ONE draw call, each drawn where its star was
 * when ITS light left.
 *
 * Geometrically we render DIRECTIONS, not distances: stars are effectively
 * at infinity (the nearest parallax shifts them under an arcsecond — far
 * below a pixel), so distance information is discarded and every star lands
 * on a shared sphere. Standing on Earth means the camera lives at the
 * center of that sphere; looking around sweeps your gaze across the inside
 * of the celestial shell like the inside of a planetarium.
 *
 * REBUILD CADENCE follows OrbitPath's day-snapshot pattern: proper motion +
 * light-time shift the sky imperceptibly hour-to-hour but visibly across
 * centuries, so positions recompute once per SIMULATED day (a measured
 * ~15 ms per 119k-star rebuild) instead of per frame or never.
 */
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import type { StarCatalog } from "../data/loadStarCatalog";
import { computeDomePositions } from "../data/domePositions";
import { SECONDS_PER_DAY } from "../physics/constants";
import { bvToRgb } from "../physics/stars";
import { simClock } from "../state/simClock";

/** Raycast reach in dome units — widens the pick needle for point clouds. */
const PICK_THRESHOLD = 2.0;
/** Minimum spacing between hover callbacks; keeps readout churn civil. */
const HOVER_THROTTLE_MS = 80;

interface Props {
  catalog: StarCatalog;
  onHoverStar: (index: number | null) => void;
  onSelectStar: (index: number) => void;
}

export function SkyDome({ catalog, onHoverStar, onSelectStar }: Props) {
  const raycaster = useThree((s) => s.raycaster);

  // Day-granularity clock snapshot: identity-stable between sim-days, so
  // React skips work until a day actually ticks past (see OrbitPath).
  const day = useSyncExternalStore(
    simClock.subscribe,
    () => Math.floor(simClock.get().t / SECONDS_PER_DAY),
  );

  // Star colors NEVER change — build once per catalog.
  const colors = useMemo(() => {
    const arr = new Float32Array(catalog.count * 3);
    for (let i = 0; i < catalog.count; i++) {
      // Apparent magnitude → brightness, Vega-zero ≈ naked-eye limit 6.5ᵐ:
      // five magnitudes fainter = 100× dimmer, clamped so faint stars stay visible.
      const brightness = Math.min(
        Math.max(Math.pow(10, -0.4 * (catalog.mag[i] - 6.5)), 0.04),
        1.0,
      );
      const [r, g, b] = bvToRgb(catalog.bv[i]);
      arr[3 * i] = r * brightness;
      arr[3 * i + 1] = g * brightness;
      arr[3 * i + 2] = b * brightness;
    }
    return arr;
  }, [catalog]);

  const positions = useMemo(
    () => computeDomePositions(catalog, day * SECONDS_PER_DAY),
    [catalog, day],
  );

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [positions, colors]);

  // Release the old GPU buffers whenever a sim-day swap retires a geometry.
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Points.raycast reads Raycaster.params.Points.threshold AT intersect time.
  // Dome mode mounts exactly one pickable object (this cloud) exclusively
  // beside SolarSystem's subtree; restoring the default on unmount keeps the
  // shared raycaster pristine for whatever mounts next.
  useEffect(() => {
    raycaster.params.Points.threshold = PICK_THRESHOLD;
    return () => {
      raycaster.params.Points.threshold = 1.0;
    };
  }, [raycaster]);

  const lastHoverMs = useRef(-Infinity);
  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const index = e.intersections[0]?.index ?? null;
    // Null transitions bypass the throttle — clearing must never get stuck
    // waiting for a window that more pointer movement may never open.
    if (
      index !== null &&
      performance.now() - lastHoverMs.current < HOVER_THROTTLE_MS
    ) {
      return;
    }
    lastHoverMs.current = performance.now();
    onHoverStar(index);
  };

  return (
    <points
      geometry={geometry}
      onPointerMove={handleMove}
      onPointerOut={() => onHoverStar(null)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        // R3F v9 fires onClick after drags too; delta (pointer travel in px
        // since pointerdown) tells a look-around from a pick.
        if (e.delta > 2) return;
        e.stopPropagation();
        const index = e.intersections[0]?.index;
        if (index !== undefined) onSelectStar(index);
      }}
    >
      {/* Additive blending stacks overlapping starlight into glow; no depth
          writes — the dome IS the backdrop, nothing can hide behind it. */}
      <pointsMaterial
        size={1.6}
        sizeAttenuation={false}
        vertexColors
        transparent
        opacity={0.95}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
}
