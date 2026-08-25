/**
 * Each body's TRUE orbit — the closed ellipse it physically travels —
 * sampled from positionFromElements, the very same propagator that drives
 * the physics and the light-delay solver. Faint by design: scaffolding for
 * the eye, not scenery.
 */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { SECONDS_PER_DAY } from "../physics/constants";
import { orbitalPeriodSeconds, positionFromElements } from "../physics/kepler";
import type { CelestialBody } from "../physics/types";
import { simClock } from "../state/simClock";

const SAMPLE_COUNT = 512;

export function OrbitPath({ body }: { body: CelestialBody }) {
  const elements = body.elements;

  const geometry = useMemo(() => {
    if (!elements) return null; // the Sun is pinned to the origin — no orbit to trace

    // Quantize the sampling epoch to whole days: JPL elements drift over
    // centuries, so retracing more often than daily buys nothing but churn.
    const epoch = Math.floor(simClock.get().t / SECONDS_PER_DAY) * SECONDS_PER_DAY;
    // Sweep one full period CENTERED on the epoch, so the ring hugs "now".
    const period = orbitalPeriodSeconds(elements);
    const start = epoch - period / 2;

    const points: THREE.Vector3[] = [];
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const p = positionFromElements(elements, start + (i / SAMPLE_COUNT) * period);
      points.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    return new THREE.BufferGeometry().setFromPoints(points);
  }, [elements]);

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
