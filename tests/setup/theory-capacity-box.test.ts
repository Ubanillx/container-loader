import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TheoryCapacityBox } from "@/components/setup/TheoryCapacityBox";
import { useAppStore } from "@/lib/store";

vi.mock("@/lib/store", () => ({ useAppStore: vi.fn() }));

type BoxState = Parameters<typeof TheoryCapacityBox>[0]["state"];

function render(state: BoxState, lang: "zh-CN" | "en" | "ja" = "zh-CN") {
  vi.mocked(useAppStore).mockImplementation((selector) => selector({ lang } as never));
  return renderToStaticMarkup(createElement(TheoryCapacityBox, { state }));
}

const box = { kind: "box", total: 138, perLayer: 42, layers: 5, layerCounts: [42, 24, 24, 24, 24] } as const satisfies BoxState;

describe("theory capacity card in-flight state", () => {
  it("says it is calculating instead of showing nothing on the first request", () => {
    expect(render({ kind: "calculating" })).toContain("计算中");
    expect(render({ kind: "calculating" }, "en")).toContain("Calculating");
    expect(render({ kind: "calculating" }, "ja")).toContain("計算中");
  });

  it("marks the previous number as out of date while a new request is in flight", () => {
    // The old value is still shown for layout stability, but it must not look current.
    const stale = render({ ...box, stale: true });
    expect(stale).toContain("138");
    expect(stale).toContain("重新计算中");
    expect(render({ ...box, stale: true }, "en")).toContain("recalculating");
  });

  it("shows no in-flight note once the answer arrives", () => {
    const fresh = render({ ...box });
    expect(fresh).toContain("138");
    expect(fresh).not.toContain("重新计算中");
    expect(fresh).not.toContain("计算中");
  });

  it("marks a stale pallet figure too", () => {
    const pallet = { kind: "pallet", total: 24, perLayer: 4, layers: 6, boxEquiv: 480, name: "P",
      perPallet: 20, perLayer0: 4, boxLayers: 6, palletH: 1500, boxH: 0, totalH: 1500, singlePerLayer: 4 } as const satisfies BoxState;
    expect(render({ ...pallet, stale: true })).toContain("重新计算中");
    expect(render({ ...pallet })).not.toContain("重新计算中");
  });
});
