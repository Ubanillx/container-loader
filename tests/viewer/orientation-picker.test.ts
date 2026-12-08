import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrientationPicker } from "@/components/goods/OrientationPicker";
import { ORIENTATION_CODES } from "@/lib/packing/orientation";
import { defaultContainer } from "@/lib/packing/job";
import type { CargoShape } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";
import { makeGood } from "../packing/fixtures";

vi.mock("@/lib/store", () => ({ useAppStore: vi.fn() }));

const render = (good: ReturnType<typeof makeGood>) => renderToStaticMarkup(createElement(OrientationPicker, { good }));

describe("orientation picker SSR", () => {
  beforeEach(() => {
    vi.mocked(useAppStore).mockImplementation((selector) => selector({ lang: "zh-CN", unit: "cm",
      container: { ...defaultContainer, cdw: 500, cdh: 700 }, updateGoods: vi.fn() } as never));
  });

  it.each<CargoShape>(["box", "triangle", "trapezoid", "l_shaped"])("renders all six %s thumbnails and orientation presets", (shape) => {
    const html = render(makeGood({ shape, l: 720, w: 670, h: 130, h2: shape === "triangle" ? 0 : 50, l2: 200, sideTopOnly: true }));
    expect([...html.matchAll(/data-orientation="(\w+)"/g)].map((match) => match[1])).toEqual(ORIENTATION_CODES);
    expect(html.match(/role="checkbox"/g)).toHaveLength(6);
    expect(html.match(new RegExp(`data-shape="${shape}"`, "g"))).toHaveLength(6);
    expect(html).toContain("72×67×13 cm");
    for (const label of ["全部", "仅平放", "仅正向", "顶层", "超门"]) expect(html).toContain(label);
    expect(html).not.toMatch(/NaN|Infinity/);
    if (shape === "box") expect(html.match(/orient-original-top/g)).toHaveLength(6);
  });

  it("renders the unlock action, six disabled cards and fallback dimensions", () => {
    const html = render(makeGood({ doNotRoll: true, l: 0, w: 0, h: 0 }));
    expect(html).toContain("已锁定");
    expect(html).toContain("禁翻滚已锁定 LWH");
    expect(html).toContain("解除锁定");
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(6);
    const presetsHtml = /class="orient-presets">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
    expect(presetsHtml.match(/<button[^>]*\bdisabled=""/g)).toHaveLength(3);
    expect(html).not.toMatch(/NaN|Infinity/);
    expect(render(makeGood({ isPallet: true }))).toBe("");
  });
});
