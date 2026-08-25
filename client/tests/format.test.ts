import { describe, expect, it } from "vitest";
import { formatLightTime, formatUtc } from "../src/physics/format";

describe("formatLightTime", () => {
  it("formats seconds under two minutes", () => {
    expect(formatLightTime(42)).toBe("42 s");
  });
  it("formats minutes", () => {
    expect(formatLightTime(75)).toBe("1 min 15 s");
  });
  it("formats hours (Neptune-class delays)", () => {
    expect(formatLightTime(15180)).toBe("4 h 13 min");
  });
  it("formats days (interstellar-class delays)", () => {
    expect(formatLightTime(5 * 86400 + 3600)).toBe("5 d 1 h");
  });

  it("rounds once to whole seconds before splitting units (no carry overflow)", () => {
    expect(formatLightTime(59.5)).toBe("1 min 0 s");
    expect(formatLightTime(59.9)).toBe("1 min 0 s");
    expect(formatLightTime(60)).toBe("1 min 0 s");
    expect(formatLightTime(119.9)).toBe("2 min 0 s");
    expect(formatLightTime(7199.5)).toBe("2 h 0 min");
    expect(formatLightTime(7200)).toBe("2 h 0 min");
    expect(formatLightTime(172799.9)).toBe("2 d 0 h");
    expect(formatLightTime(172800)).toBe("2 d 0 h");
  });
});

describe("formatUtc", () => {
  it("renders ISO-like UTC strings", () => {
    expect(formatUtc(new Date(Date.UTC(2026, 2, 14, 7, 5, 3)))).toBe("2026-03-14 07:05:03 UTC");
  });
});
