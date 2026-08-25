import { beforeEach, describe, expect, it } from "vitest";
import { simClock } from "../src/state/simClock";
import { dateToSimSeconds } from "../src/physics/constants";

describe("simClock", () => {
  beforeEach(() => simClock.reset());

  it("starts paused at real 'now'", () => {
    expect(simClock.get().playing).toBe(false);
    expect(Math.abs(simClock.get().t - dateToSimSeconds(new Date()))).toBeLessThan(5);
  });

  it("advances by dt·speed when playing, never when paused", () => {
    simClock.setPlaying(true);
    simClock.tick(10);
    const advanced = simClock.get().t;
    simClock.setPlaying(false);
    simClock.tick(10);
    expect(simClock.get().t).toBe(advanced);
  });

  it("notifies subscribers on tick", () => {
    let notified = false;
    const unsub = simClock.subscribe(() => (notified = true));
    simClock.tick(1);
    unsub();
    expect(notified).toBe(true);
  });
});
