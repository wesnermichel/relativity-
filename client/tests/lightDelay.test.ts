import { describe, expect, it } from "vitest";
import { C_AU_S, ONE_AU_LIGHT_TIME_S } from "../src/physics/constants";
import { EARTH, MARS, SUN } from "../src/physics/bodies";
import { getObservedState } from "../src/physics/lightDelay";
import { vecDistance, vecLength } from "../src/physics/vector";
import type { AuVec3, CelestialBody, SimSeconds } from "../src/physics/types";

/** A body frozen in space — lets us test pure geometry without orbits. */
function staticBody(pos: AuVec3, name = "static"): CelestialBody {
  return { name, color: "#fff", displayRadiusAu: 0.1, positionAt: () => pos };
}

describe("getObservedState — geometry", () => {
  it("a star exactly 1 AU away is seen as it was 499.005 s ago", () => {
    // The canonical light-time. One AU of separation ⇒ 8m 19s of history.
    const now: SimSeconds = 500_000_000;
    const obs = getObservedState(staticBody({ x: 1, y: 0, z: 0 }), { x: 0, y: 0, z: 0 }, now);
    expect(obs.delaySeconds).toBeCloseTo(ONE_AU_LIGHT_TIME_S, 3);
  });

  it("observing the Sun from Earth: delay = Earth–Sun distance ÷ c", () => {
    const now: SimSeconds = 841_289_000; // June 2019-ish, arbitrary
    const earthNow = EARTH.positionAt(now);
    const obs = getObservedState(SUN, earthNow, now);
    expect(obs.delaySeconds).toBeCloseTo(vecLength(earthNow) / C_AU_S, 6);
  });
});

describe("getObservedState — fixed-point contract", () => {
  it.each([EARTH, MARS])("$name: emitted light's travel time matches the returned distance", (body) => {
    const now: SimSeconds = 700_000_000;
    const observer = EARTH.positionAt(now);
    const obs = getObservedState(body, observer, now);
    // Self-consistency: light leaving the body at emissionTime covers exactly
    // distance(observedPosition, observer) at speed c. Residual must be tiny.
    const impliedTravel = vecDistance(obs.observedPosition, observer) / C_AU_S;
    const statedTravel = now - obs.emissionTime;
    expect(statedTravel - impliedTravel).toBeLessThan(1e-6); // < 300 m of light-path error
  });
});

describe("getObservedState — motion during light travel", () => {
  it("a moving planet is NOT seen where it truly is right now", () => {
    const now: SimSeconds = 700_000_000;
    const observer = EARTH.positionAt(now);
    const obs = getObservedState(MARS, observer, now);
    const offset = vecDistance(obs.observedPosition, obs.truePosition);
    // Mars moves ~24 km/s; during minutes of light travel it drifts thousands of km.
    expect(offset).toBeGreaterThan(0);
  });

  it("a receding body is seen with a SHORTER light-time than its present distance implies (it was closer when the light left)", () => {
    // Synthetic body flying away from the observer at 1e-3 c along +x.
    const speed = 1e-3 * C_AU_S; // AU/s
    const basePos: AuVec3 = { x: 1, y: 0, z: 0 };
    const mover: CelestialBody = {
      name: "runner", color: "#fff", displayRadiusAu: 0.1,
      positionAt: (t) => ({ x: basePos.x + speed * t, y: 0, z: 0 }),
    };
    const now: SimSeconds = 1_000_000;
    const observer: AuVec3 = { x: 0, y: 0, z: 0 };
    const obs = getObservedState(mover, observer, now);
    const naiveDelay = vecLength(mover.positionAt(now)) / C_AU_S;
    // It was CLOSER when the light left ⇒ light-time is SHORTER than the
    // instantaneous distance suggests. (Flip the sign of speed to reverse.)
    expect(obs.delaySeconds).toBeLessThan(naiveDelay);
  });
});

describe("getObservedState — degenerate geometry", () => {
  it("observer exactly on the body: zero delay, observed == true, nothing NaN", () => {
    // Regression pin: zero light-path must not poison the fixed-point loop
    // (division by dist/c with dist = 0) nor emit NaN anywhere downstream.
    const now: SimSeconds = 900_000_000;
    const here = EARTH.positionAt(now);
    const obs = getObservedState(EARTH, here, now);
    expect(obs.delaySeconds).toBe(0); // exact: 0 / c rounds to exactly 0
    expect(obs.observedPosition).toEqual(obs.truePosition);
    const numbers = [
      obs.emissionTime, obs.delaySeconds,
      obs.observedPosition.x, obs.observedPosition.y, obs.observedPosition.z,
      obs.truePosition.x, obs.truePosition.y, obs.truePosition.z,
    ];
    for (const n of numbers) expect(Number.isFinite(n)).toBe(true);
  });
});
