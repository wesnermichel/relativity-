import { describe, expect, it } from "vitest";
import { vecDistance, vecLength, vecSub } from "../src/physics/vector";

describe("vector helpers", () => {
  it("measures unit distance between adjacent axis points", () => {
    expect(vecDistance({ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })).toBe(1);
  });

  it("subtraction is antisymmetric: vecSub(a,b) = -vecSub(b,a)", () => {
    const a = { x: 3, y: -2, z: 5 };
    const b = { x: 1, y: 1, z: 1 };
    const ab = vecSub(a, b);
    const ba = vecSub(b, a);
    expect(ab.x).toBe(-ba.x);
    expect(ab.y).toBe(-ba.y);
    expect(ab.z).toBe(-ba.z);
  });

  it("computes the 3-4-5 hypotenuse", () => {
    expect(vecLength({ x: 3, y: 4, z: 0 })).toBe(5);
  });
});
