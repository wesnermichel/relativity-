/** Minimal 3-vector helpers. Kept hand-rolled so physics stays dependency-free. */
import type { AuVec3 } from "./types";

export function vecSub(a: AuVec3, b: AuVec3): AuVec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function vecLength(v: AuVec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

/** Euclidean distance between two points (AU). */
export function vecDistance(a: AuVec3, b: AuVec3): number {
  return vecLength(vecSub(a, b));
}
