/**
 * Each body's TRUE orbit — the closed ellipse it physically travels —
 * sampled from positionFromElements, the very same propagator that drives
 * the physics and the light-delay solver. Faint by design: scaffolding for
 * the eye, not scenery.
 */
import { useEffect, useMemo, useSyncExternalStore } from "react";
import * as THREE from "three";
import { SECONDS_PER_DAY } from "../physics/constants";
import { orbitalPeriodSeconds, positionFromElements } from "../physics/kepler";
import type { CelestialBody } from "../physics/types";
import { simClock } from "../state/simClock";

const SAMPLE_COUNT = 512;

export function OrbitPath({ body }: { body: CelestialBody }) {
  const elements = body.elements;

  // Day-granularity snapshot of the clock. Elements drift linearly over time
  // (perihelion precession, secular rates), so the drawn ellipse slowly walks
  // away from the propagator's actual osculating ellipse. The drift is
  // imperceptible hour-to-hour, but across century-scale scrubs it compounds —
  // so we subscribe at DAY resolution: `day` changes once per simulated day,
  // which retraces the ring at most once per sim-day instead of never
  // (identity-stable deps alone would freeze the epoch forever).
  const day = useSyncExternalStore(
    simClock.subscribe,
    () => Math.floor(simClock.get().t / SECONDS_PER_DAY),
  );

  const geometry = useMemo(() => {
    if (!elements) return null; // the Sun is pinned to the origin — no orbit to trace

    // Sample centered on the start of the current simulated day.
    const epoch = day * SECONDS_PER_DAY;
    // Sweep one full period CENTERED on the epoch, so the ring hugs "now".
    const period = orbitalPeriodSeconds(elements);
    const start = epoch - period / 2;

    const points: THREE.Vector3[] = [];
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const p = positionFromElements(elements, start + (i / SAMPLE_COUNT) * period);
      points.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    return new THREE.BufferGeometry().setFromPoints(points);
  }, [elements, day]);

  // Rebuilt rarely (elements identity is stable); still release the old GPU buffer.
  useEffect(() => {
    if (!geometry) return;
    return () => geometry.dispose();
  }, [geometry]);

  if (!geometry) return null;
  return (
    <lineLoop geometry={geometry}>
      <lineBasicMaterial color={body.color} transparent opacity={0.25} />
    </lineLoop>
  );
}
