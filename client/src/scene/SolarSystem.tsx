/**
 * Renders every body twice:
 *   • SOLID sphere at observedPosition — where its light originates (truth of sight)
 *   • GHOST wireframe at truePosition  — where it physically is now (truth of fact)
 * The gap between them is relativity made visible.
 *
 * Observed states live in a ref, not React state: they change at 60 Hz, and
 * re-reconciling the scene graph per frame would melt the frame budget.
 * Markers pull from the map imperatively inside their own useFrame.
 *
 * ONE-FRAME STALENESS INVARIANT: R3F runs subscribers in mount order —
 * children first — so markers' useFrame reads this Map BEFORE the parent's
 * useFrame below rewrites it each frame. Placements therefore lag exactly one
 * frame (~16 ms real ≈ minutes of sim time at 1 day/s; sub-pixel at AU scale).
 * Frame zero is covered by the useLayoutEffect pre-fill. If exactness ever
 * matters, sort the parent FIRST via useFrame(cb, -1): negative priority runs
 * earlier, while any positive priority switches R3F to manual rendering.
 */
import { useCallback, useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { SOLAR_SYSTEM_BODIES } from "../physics/bodies";
import { getObservedState, type ObservedState } from "../physics/lightDelay";
import type { CelestialBody } from "../physics/types";
import { simClock } from "../state/simClock";
import { BodyMarker } from "./BodyMarker";
import { OrbitPath } from "./OrbitPath";

interface Props {
  observer: CelestialBody;
}

export function SolarSystem({ observer }: Props) {
  const observedRef = useRef<Map<string, ObservedState>>(new Map());

  const computeObservedStates = useCallback(() => {
    const { t } = simClock.get(); // the one universal "now"
    const observerPos = observer.positionAt(t);
    for (const body of SOLAR_SYSTEM_BODIES) {
      observedRef.current.set(
        body.name,
        body === observer
          ? // You can never observe yourself with lag: your image IS you.
            {
              bodyName: body.name,
              emissionTime: t,
              observedPosition: observerPos,
              truePosition: observerPos,
              delaySeconds: 0,
            }
          : getObservedState(body, observerPos, t),
      );
    }
  }, [observer]);

  // Fill once before the first painted frame so markers never blink at the origin.
  useLayoutEffect(computeObservedStates, [computeObservedStates]);
  useFrame(computeObservedStates);

  return (
    <group>
      {/* Faint ellipses: each body's TRUE path, from the same propagator as the physics. */}
      {SOLAR_SYSTEM_BODIES.map((body) =>
        body.elements ? <OrbitPath key={`orbit-${body.name}`} body={body} /> : null,
      )}
      {SOLAR_SYSTEM_BODIES.map((body) => (
        <BodyMarker key={body.name} body={body} statesRef={observedRef} />
      ))}
    </group>
  );
}
