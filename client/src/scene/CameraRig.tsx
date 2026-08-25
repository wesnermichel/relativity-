/**
 * Anchors your GAZE — exactly once — then gets out of the way.
 *
 * WHY EARTH: you are standing there. Phase 1's whole argument is "what the
 * universe looks like FROM Earth", so the camera opens centered on home,
 * and every ghost drifting around it is measured from those eyes.
 *
 * WHY ONLY ONCE: the universe re-renders around you forever (planets crawl,
 * ghosts lag behind), but your gaze stays yours. Re-aiming every frame would
 * puppeteer the observer; after this single anchor, orbit/drag/zoom belong
 * entirely to the human.
 */
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type * as THREE from "three";
import { EARTH } from "../physics/bodies";
import { simClock } from "../state/simClock";

/** The camera sits above and behind the anchor point: target + this offset. */
const CAMERA_OFFSET = { x: 0, y: 6, z: 14 };

/** Give <OrbitControls> up to ~1 s to register before abandoning the anchor. */
const ANCHOR_RETRY_BUDGET_MS = 1000;

/** Only the OrbitControls surface we touch — avoids a three-stdlib type dep. */
interface ControlsLike {
  target: THREE.Vector3;
  update(): void;
}

export function CameraRig() {
  const getRootState = useThree((s) => s.get);

  // Empty deps BY DESIGN: anchor once, on mount. On first commit our child
  // <OrbitControls makeDefault> may not have registered itself yet — and we
  // can't know WHICH frame it lands on — so anchor() is idempotent and we
  // retry once per frame until it succeeds, giving up after ~1 s so a wedged
  // scene can never pin a rAF loop forever.
  useEffect(() => {
    const anchor = (): boolean => {
      const { controls, camera } = getRootState();
      // R3F types `controls` as EventDispatcher; narrow to what we actually need.
      const orbit = controls as unknown as ControlsLike | null;
      if (!orbit?.target) return false;

      // Where is home at the current universal instant? Earth's observed
      // position IS its true position (you can't lag behind yourself).
      const e = EARTH.positionAt(simClock.get().t);
      orbit.target.set(e.x, e.y, e.z);
      camera.position.set(e.x + CAMERA_OFFSET.x, e.y + CAMERA_OFFSET.y, e.z + CAMERA_OFFSET.z);
      orbit.update();
      return true;
    };

    if (anchor()) return;

    // Retry each frame until success, unmount, or the ~1 s budget runs out.
    const deadline = performance.now() + ANCHOR_RETRY_BUDGET_MS;
    let rafId = requestAnimationFrame(function retry(): void {
      if (anchor() || performance.now() > deadline) return;
      rafId = requestAnimationFrame(retry);
    });
    return () => cancelAnimationFrame(rafId);
  }, [getRootState]);

  return <OrbitControls makeDefault enableDamping />;
}
