/**
 * First-person drag-look for inside the dome.
 *
 * WHY NOT OrbitControls: OrbitControls orbits a TARGET — the camera circles
 * a point it always faces, and zoom dollies you toward it. Inside a sky
 * sphere there is no target to orbit and nowhere to dolly: you pivot IN
 * PLACE, and zooming would shatter the illusion that stars live at
 * infinity. Two angles (yaw/pitch) are the entire control space, so that is
 * all this implements — pointer drag rotates the gaze, nothing else moves.
 *
 * WORLD-UP CHOICE: the dome lives in the ecliptic frame, so ecliptic north
 * (+Z) is the natural zenith — it keeps Phase 1's planetary orbits level on
 * the horizon and puts the galactic band in a dramatic overhead arc.
 *
 * The grab-the-sky convention: dragging right sweeps the heavens rightward
 * past you (view turns left), like spinning a celestial sphere by hand.
 */
import { useEffect } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { equatorialToEclipticUnit } from "../physics/stars";

const PITCH_LIMIT_RAD = 85 * (Math.PI / 180);
/** Radians of view per screen pixel of drag. ~0.14°/px: one full-width drag ≈ 25°. */
const RADIANS_PER_PIXEL = 0.0025;

/** Opening frame: the galactic center (RA≈266.4°, Dec≈−28.9°) — the densest,
 *  most photogenic patch of the Milky Way — in the dome's ecliptic frame. */
const INITIAL_DIRECTION = equatorialToEclipticUnit(266.4, -28.9);

export function DomeLookControls() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    // Stand at the exact center of the dome, ecliptic-north up.
    camera.position.set(0, 0, 0);
    camera.up.set(0, 0, 1);

    // Canonical gaze state: azimuth ψ in the xy-plane, elevation θ above it.
    // The forward vector is f = (cosθcosψ, cosθsinψ, sinθ); lookAt handles
    // the orthonormal basis (and any roll) from f + up for us.
    const dir = INITIAL_DIRECTION;
    const gaze = { yaw: Math.atan2(dir.y, dir.x), pitch: Math.asin(dir.z) };
    const aim = new THREE.Vector3();
    const apply = (): void => {
      const c = Math.cos(gaze.pitch);
      aim.set(c * Math.cos(gaze.yaw), c * Math.sin(gaze.yaw), Math.sin(gaze.pitch));
      camera.lookAt(aim);
    };
    apply();

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    const el = gl.domElement;
    const onDown = (e: PointerEvent): void => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      el.setPointerCapture(e.pointerId); // drags survive leaving the canvas
    };
    const onMove = (e: PointerEvent): void => {
      if (!dragging) return;
      gaze.yaw += (e.clientX - lastX) * RADIANS_PER_PIXEL;
      gaze.pitch = THREE.MathUtils.clamp(
        gaze.pitch + (e.clientY - lastY) * RADIANS_PER_PIXEL,
        -PITCH_LIMIT_RAD,
        PITCH_LIMIT_RAD,
      );
      lastX = e.clientX;
      lastY = e.clientY;
      apply();
    };
    const onUp = (e: PointerEvent): void => {
      dragging = false;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    const onWheel = (e: WheelEvent): void => e.preventDefault(); // no zoom in a dome

    const prevTouchAction = el.style.touchAction;
    el.style.touchAction = "none"; // let touch drags rotate instead of scroll
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      el.style.touchAction = prevTouchAction;
      // The Canvas (and its camera) survives mode flips — restore the Y-up
      // convention CameraRig/solar mode expects, or the next solar frame
      // renders rolled 90° around the view axis.
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, -1);
    };
  }, [camera, gl]);

  return null;
}
