/**
 * THE single rAF driver for the entire app.
 *
 * Lives inside the Canvas so R3F owns the loop: useFrame unsubscribes on
 * unmount, so StrictMode's double-mount cannot double-tick the clock (a
 * hand-rolled window rAF loop would run twice per frame in dev).
 * Everything else — scene positions, panels — reads simClock instead of
 * running loops of its own.
 */
import { useFrame } from "@react-three/fiber";
import { simClock } from "../state/simClock";

export function ClockDriver() {
  useFrame((_, deltaSeconds) => simClock.tick(deltaSeconds));
  return null;
}
