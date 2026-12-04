import { describe, expect, it } from "vitest";
import { getFleetDimensions, validateFleetConfig } from "../../src/lib/fleetConfig";
import type { FleetConfig } from "../../src/lib/store";

const custom: FleetConfig = {
  type: "CUSTOM-1",
  name: "Short dry container",
  maxCount: 2,
  dimensions: { l: 6000, w: 2300, h: 2400, maxLoad: 25000, doorW: 2250, doorH: 2300 },
};

describe("fleet form configuration", () => {
  it("uses preset dimensions for older workspace entries", () => {
    const option = { type: "40HQ", maxCount: 20 };
    expect(getFleetDimensions(option)?.maxLoad).toBe(28690);
    expect(validateFleetConfig([option], null, 0)).toBe(true);
  });

  it("supports a named custom specification and total container limit", () => {
    expect(getFleetDimensions(custom)?.l).toBe(6000);
    expect(validateFleetConfig([custom], 1, 0)).toBe(true);
    expect(validateFleetConfig([custom], null, 0)).toBe(true);
  });

  it("rejects missing, ambiguous and impossible specifications before compute", () => {
    expect(validateFleetConfig([], null, 0)).toBe(false);
    expect(validateFleetConfig([{ ...custom, dimensions: undefined }], null, 0)).toBe(false);
    expect(validateFleetConfig([custom, { ...custom, type: "CUSTOM-2" }], null, 0)).toBe(false);
    expect(validateFleetConfig([{ ...custom, dimensions: { ...custom.dimensions!, doorH: 2500 } }], null, 0)).toBe(false);
    expect(validateFleetConfig([{ ...custom, maxCount: 1.5 }], null, 0)).toBe(false);
    expect(validateFleetConfig([custom], 0, 0)).toBe(false);
    expect(validateFleetConfig([custom], null, 1200)).toBe(false);
  });
});
