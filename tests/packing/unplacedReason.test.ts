import { describe, expect, it } from "vitest";
import { runPackingJob } from "@/lib/packing/engine";
import { classifyUnplacedReason } from "@/lib/packing/unplacedReason";
import type { FleetOption } from "@/lib/packing/types";
import { containerSpec, makeGood, makeJob } from "./fixtures";

const option = (type: string, maxCount = 2, cost = 1): FleetOption => ({
  type,
  spec: containerSpec(type),
  maxCount,
  cost,
});

describe("structured unplaced reason diagnostics", () => {
  it("diagnoses cargo exceeding container interior dimensions", () => {
    const job = makeJob(
      [makeGood({ id: 1, name: "超长导轨", l: 13000, w: 2200, h: 2400, weight: 690, qty: 2 })],
      containerSpec("40HQ")
    );
    const result = runPackingJob({ ...job, fleet: [option("20GP", 2), option("40HQ", 2)] }).result;
    expect(result.unplaced.length).toBeGreaterThan(0);
    expect(result.unplaced[0].reasonCode).toBe("exceeds_dimensions");
    expect(result.unplaced[0].reason).toContain("13,000");
    expect(result.unplaced[0].reason).toContain("40HQ");
  });

  it("diagnoses cargo exceeding door dimensions while fitting interior", () => {
    const spec = { ...containerSpec("40HQ"), doorW: 1500, doorH: 1500 };
    const job = makeJob(
      [makeGood({ id: 1, name: "宽体机柜", l: 2000, w: 1800, h: 1800, weight: 500, qty: 1, thisWayUp: true, allowRotate: false })],
      spec
    );
    const result = runPackingJob({ ...job, fleet: [{ type: "40HQ", spec, maxCount: 1, cost: 1 }] }).result;
    expect(result.unplaced.length).toBe(1);
    expect(result.unplaced[0].reasonCode).toBe("exceeds_door");
    expect(result.unplaced[0].reason).toContain("1,500×1,500");
  });

  it("diagnoses cargo exceeding container payload limit", () => {
    const job = makeJob(
      [makeGood({ id: 1, name: "重型模具", l: 1000, w: 1000, h: 1000, weight: 35000, qty: 1 })],
      containerSpec("40HQ")
    );
    const result = runPackingJob({ ...job, fleet: [option("20GP", 2), option("40HQ", 2)] }).result;
    expect(result.unplaced.length).toBe(1);
    expect(result.unplaced[0].reasonCode).toBe("exceeds_weight");
    expect(result.unplaced[0].reason).toContain("35,000");
  });

  it("diagnoses fleet_limit when per-type stock is exhausted", () => {
    const job = makeJob(
      [makeGood({ id: 1, name: "大型箱", l: 6000, w: 2300, h: 2500, weight: 1000, qty: 4 })],
      containerSpec("40HQ")
    );
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 1)] }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced.length).toBeGreaterThan(0);
    expect(result.unplaced[0].reasonCode).toBe("fleet_limit");
    expect(result.unplaced[0].reason).toContain("40HQ×1");
  });

  it("diagnoses fleet_limit when fleetMaxTotal cap is reached", () => {
    const job = makeJob(
      [makeGood({ id: 1, name: "大型箱", l: 6000, w: 2300, h: 2500, weight: 1000, qty: 4 })],
      containerSpec("40HQ")
    );
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 5)], fleetMaxTotal: 1 }).result;
    expect(result.containers).toHaveLength(1);
    expect(result.unplaced.length).toBeGreaterThan(0);
    expect(result.unplaced[0].reasonCode).toBe("fleet_limit");
    expect(result.unplaced[0].reason).toContain("1");
  });

  it("diagnoses pallet_invalid when automatic pallet layout cannot be generated", () => {
    const job = makeJob(
      [makeGood({ id: 1, qty: "", isPallet: true, l: 400, w: 300, h: 250, palletL: 100, palletW: 100, palletPerLayer: 1 })],
      containerSpec("40HQ")
    );
    const result = runPackingJob({ ...job, fleet: [option("40HQ", 1)] }).result;
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].reasonCode).toBe("pallet_invalid");
  });

  it("supports English and Japanese diagnostic copy", () => {
    const job = makeJob(
      [makeGood({ id: 1, l: 13000, w: 2200, h: 2400, weight: 500, qty: 1 })],
      containerSpec("40HQ")
    );
    const enRes = runPackingJob({ ...job, lang: "en", fleet: [option("40HQ", 1)] }).result;
    const jaRes = runPackingJob({ ...job, lang: "ja", fleet: [option("40HQ", 1)] }).result;
    expect(enRes.unplaced[0].reasonCode).toBe("exceeds_dimensions");
    expect(enRes.unplaced[0].reason).toContain("exceeds usable interior");
    expect(jaRes.unplaced[0].reasonCode).toBe("exceeds_dimensions");
    expect(jaRes.unplaced[0].reason).toContain("最大有効内寸");
  });

  it("classifies legacy single-container reason strings accurately", () => {
    expect(classifyUnplacedReason({ reason: "单件重量超过柜型限重" })).toBe("exceeds_weight");
    expect(classifyUnplacedReason({ reason: "单件尺寸超过柜内可用空间" })).toBe("exceeds_dimensions");
    expect(classifyUnplacedReason({ reason: "单件可放入柜内，但无法通过当前柜门" })).toBe("exceeds_door");
    expect(classifyUnplacedReason({ reason: "限定单柜：当前方案容量不足" })).toBe("fleet_limit");
    expect(classifyUnplacedReason({ reason: "计算超时，未继续装载" })).toBe("timeout");
    expect(classifyUnplacedReason({ reason: "当前约束下无法生成安全放置位置" })).toBe("no_space");
  });
});
