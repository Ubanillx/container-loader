import { describe, expect, it } from "vitest";
import { containerSourceSignature, getFleetDimensionErrors, getFleetDimensions, requiresFleetPacking, restoreFleetConfig, validateFleetConfig } from "../../src/lib/fleetConfig";
import { useAppStore, type FleetConfig } from "../../src/lib/store";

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

  it("migrates a measured legacy single cabinet and remembers the disabled fleet", () => {
    const container = { ...useAppStore.getInitialState().container, cl: 12042, cdw: 2312, singleContainer: true };
    const migrated = restoreFleetConfig(container, { fleetEnabled: false, fleet: [custom], fleetMaxTotal: 9 });
    expect(migrated).toMatchObject({ fleetEnabled: false, fleetMaxTotal: 1, inactiveFleet: [custom], fleet: [
      { type: "40HQ", maxCount: null, dimensions: { l: 12042, doorW: 2312 } },
    ] });
    const mixed = restoreFleetConfig(container, { fleetEnabled: true, fleet: [custom], fleetMaxTotal: 3 });
    expect(mixed).toEqual({ fleetEnabled: true, fleetMaxTotal: 3, inactiveFleet: [], fleet: [custom] });
  });

  it("preserves a unified empty selection and separates a one-container cap from stock", () => {
    const { container, fleet } = useAppStore.getInitialState();
    expect(restoreFleetConfig(container, { fleet: [], inactiveFleet: fleet, fleetMaxTotal: 1 })).toEqual({
      fleet: [], inactiveFleet: fleet, fleetMaxTotal: 1, fleetEnabled: true,
    });
    expect(requiresFleetPacking(fleet, null)).toBe(false);
    expect(requiresFleetPacking(fleet, 1)).toBe(false);
    expect(requiresFleetPacking(fleet, 2)).toBe(true);
    expect(requiresFleetPacking([...fleet, custom], 1)).toBe(true);
    expect(requiresFleetPacking([{ ...fleet[0], maxCount: 2 }], null)).toBe(true);
    expect(requiresFleetPacking([{ ...custom, maxCount: null }], null)).toBe(true);
    expect(validateFleetConfig([...fleet, custom], 1, 0)).toBe(true);
  });

  it("marks exact invalid dimensions and tracks source edits without tracking disclosure state", () => {
    const initial = useAppStore.getInitialState();
    const signature = containerSourceSignature(initial);
    expect(containerSourceSignature({ ...initial, container: { ...initial.container, advOpen: true } })).toBe(signature);
    expect(containerSourceSignature({ ...initial, fleetMaxTotal: 1 })).not.toBe(signature);
    expect(containerSourceSignature({ ...initial, fleet: [{ ...initial.fleet[0], maxCount: 4 }] })).not.toBe(signature);
    expect(getFleetDimensionErrors({ ...custom.dimensions!, doorW: 2390, doorH: 0 })).toEqual({ doorW: "doorLimit", doorH: "positive" });
  });

  it("resets desktop top clearance when the target mode's cabinet is too short", () => {
    const initial = useAppStore.getInitialState();
    const { container } = initial;
    const short = { ...custom, type: "Short", dimensions: { ...custom.dimensions!, h: 400, doorH: 400 } };
    try {
      useAppStore.setState({ mode: "auto", container: { ...container, topGap: 399.6 }, manualSource: short });
      useAppStore.getState().setMode("manual");
      expect(useAppStore.getState()).toMatchObject({ mode: "manual", container: { ch: 400, topGap: 0 } });
      useAppStore.setState({ fleet: [custom, short], container: { ...container, topGap: 399.6 } });
      useAppStore.getState().setMode("auto");
      expect(useAppStore.getState()).toMatchObject({ mode: "auto", container: { ch: custom.dimensions!.h, topGap: 0 } });
    } finally { useAppStore.setState(initial); }
  });
});
