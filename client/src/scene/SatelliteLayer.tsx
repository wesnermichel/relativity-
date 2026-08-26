/**
 * the sky is now a live feed — but every dot confesses its delay;
 * rewind the clock and the constellation retraces history.
 *
 * CADENCE: SGP4 is analytic, not integrated — 207 two-sweep solves cost
 * well under a millisecond, yet doing them 60×/s would still be waste.
 * So this layer runs TWO clocks at once: a 5 Hz solve loop (accumulated
 * useFrame dt; each solve snapshots ALL satellites at simClock.get().t
 * into a prev/last ring pair) and a per-frame writer that lerps prev→last
 * IN-PLACE into the position attribute. Scrubbing needs zero special code:
 * every solve reads the clock, so rewound time yields rewound orbits.
 *
 * HONESTY MADE VISIBLE: element sets older than 7 days draw dimmed (#6b5a33
 * vs amber #ffb347) via a vertex color attribute — the sky itself admits
 * which dots run on stale data.
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { DOME_RADIUS } from "../data/domePositions";
import { isTleStale, parseTleAll, propagateEcliptic } from "../physics/satellites";
import type { TleSnapshot } from "../physics/satellites";
import { simClock } from "../state/simClock";

/** Wider than stars' 2.0: a LEO dot crosses the dome in minutes — grabbable beats pretty. */
const PICK_THRESHOLD = 3.0;
const HOVER_THROTTLE_MS = 80;
const SOLVE_INTERVAL_S = 0.2;

// Fresh elements glow amber; stale ones sink toward the background.
// Tuple types so the values can spread straight into BufferAttribute.setXYZ.
const COLOR_FRESH: readonly [number, number, number] = [1.0, 179 / 255, 71 / 255]; // #ffb347
const COLOR_STALE: readonly [number, number, number] = [107 / 255, 90 / 255, 51 / 255]; // #6b5a33

interface Props {
  catalog: TleSnapshot;
  visible: boolean;
  onHoverSat: (index: number | null) => void;
  onSelectSat: (index: number | null) => void;
}

export function SatelliteLayer({ catalog, visible, onHoverSat, onSelectSat }: Props) {
  const raycaster = useThree((s) => s.raycaster);

  // Parse ONCE per snapshot. Slot i of everything downstream stays pinned to
  // satellites[i], so hover/click indices flow to App with no translation.
  const handles = useMemo(() => parseTleAll(catalog.satellites), [catalog]);
  const count = handles.length;

  // Ring pair for interpolation + the GPU attributes they feed.
  const bufs = useMemo(
    () => ({ prev: new Float32Array(count * 3), last: new Float32Array(count * 3) }),
    [count],
  );
  const posAttr = useMemo(
    () => new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    [count],
  );
  const colAttr = useMemo(
    () => new THREE.BufferAttribute(new Float32Array(count * 3), 3),
    [count],
  );
  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", posAttr);
    geo.setAttribute("color", colAttr);
    return geo;
  }, [posAttr, colAttr]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    // Restore whatever WE displaced, not a hardcoded default: this layer
    // mounts beside SkyDome (threshold 2.0), and writing literal 1.0 on
    // cleanup would silently degrade star picking whenever satellites
    // toggle off. Each layer restores its own footprint.
    const prior = raycaster.params.Points.threshold;
    raycaster.params.Points.threshold = PICK_THRESHOLD;
    return () => {
      raycaster.params.Points.threshold = prior;
    };
  }, [raycaster]);

  // Spent on mount ⇒ the first frame solves before its first paint (R3F
  // runs useFrame callbacks ahead of gl.render).
  const acc = useRef(SOLVE_INTERVAL_S);
  // Until the first solve lands, `prev` is all zeros — lerping against it
  // would smear dots outward from the camera. Priming copies last→prev once,
  // making the factor f irrelevant until a real tail exists.
  const primed = useRef(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const lastDeadWarned = useRef(-1);

  useFrame((_, dt) => {
    if (!visibleRef.current) {
      acc.current = SOLVE_INTERVAL_S; // re-showing solves immediately
      return;
    }
    acc.current += dt;
    if (acc.current >= SOLVE_INTERVAL_S) {
      acc.current -= SOLVE_INTERVAL_S;
      // Ring rotation: the outgoing solve becomes the interpolation tail.
      const tail = bufs.prev;
      bufs.prev = bufs.last;
      bufs.last = tail;

      const t = simClock.get().t;
      let dead = 0;
      for (let i = 0; i < count; i++) {
        const j = 3 * i;
        const state = handles[i] && propagateEcliptic(handles[i]!, t);
        if (!state) {
          // Decayed/garbled elements park at exact nadir. NOTE: nadir CAN
          // enter the frustum (FOV extends past the pitch clamp) — so dead
          // verts also render black (additive = invisible) and pick handlers
          // filter null handles. Belt, suspenders, and honesty.
          bufs.last[j] = 0;
          bufs.last[j + 1] = 0;
          bufs.last[j + 2] = -DOME_RADIUS;
          colAttr.setXYZ(i, 0, 0, 0);
          dead++;
          continue;
        }
        bufs.last[j] = state.direction.x * DOME_RADIUS;
        bufs.last[j + 1] = state.direction.y * DOME_RADIUS;
        bufs.last[j + 2] = state.direction.z * DOME_RADIUS;
        colAttr.setXYZ(
          i,
          ...(isTleStale(catalog.satellites[i], t) ? COLOR_STALE : COLOR_FRESH),
        );
      }
      if (!primed.current) {
        bufs.prev.set(bufs.last);
        primed.current = true;
      }
      colAttr.needsUpdate = true;
      if (dead !== lastDeadWarned.current) {
        if (dead > 0) console.warn(`SatelliteLayer: ${dead} satellite(s) unsolvable — parked at nadir`);
        lastDeadWarned.current = dead;
      }
    }
    // EVERY frame: interpolate prev→last in place. One solve-interval of
    // motion is arcseconds on the dome — the lerp is free smoothness.
    const f = Math.min(acc.current / SOLVE_INTERVAL_S, 1);
    const arr = posAttr.array as Float32Array;
    for (let k = 0; k < arr.length; k++) {
      arr[k] = bufs.prev[k] + (bufs.last[k] - bufs.prev[k]) * f;
    }
    posAttr.needsUpdate = true;
  });

  const lastHoverMs = useRef(-Infinity);
  const handleMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const raw = e.intersections[0]?.index ?? null;
    // Dead slots park at nadir and can enter the frustum — never let them
    // read as contacts.
    const index = raw !== null && handles[raw] ? raw : null;
    // Null transitions bypass the throttle — clearing must never wait for
    // a window more pointer movement may never open (SkyDome's pattern).
    if (index !== null && performance.now() - lastHoverMs.current < HOVER_THROTTLE_MS) {
      return;
    }
    lastHoverMs.current = performance.now();
    onHoverSat(index);
  };

  return (
    <points
      geometry={geometry}
      visible={visible}
      onPointerMove={visible ? handleMove : undefined}
      onPointerOut={visible ? () => onHoverSat(null) : undefined}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        // Post-drag suppression (Phase 2 lesson): R3F fires onClick after
        // look-around drags too; delta is pointer travel in px since down.
        if (e.delta > 2) return;
        e.stopPropagation();
        const raw = e.intersections[0]?.index ?? null;
        onSelectSat(raw !== null && handles[raw] ? raw : null);
      }}
    >
      {/* Additive + no depthWrite: tiny fast dots stack into glow without
          occluding — or being occluded by — the stellar backdrop. */}
      <pointsMaterial size={3.5} sizeAttenuation={false} vertexColors blending={THREE.AdditiveBlending} depthWrite={false} />
    </points>
  );
}
