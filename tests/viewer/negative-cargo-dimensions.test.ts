import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoodsCard } from "@/components/goods/GoodsCard";
import { defaultContainer } from "@/lib/packing/job";
import { useAppStore } from "@/lib/store";
import { makeGood } from "../packing/fixtures";

vi.mock("@/lib/store", () => ({ useAppStore: vi.fn() }));
vi.mock("@/lib/layoutStore", () => ({ useLayoutStore: () => true }));

const original = { unit: "mm", lang: "zh-CN", container: defaultContainer, updateGoods: vi.fn(), removeGoods: vi.fn() };

describe("cutout fields", () => {
  afterEach(() => vi.clearAllMocks());

  it.each(["l2", "h2"] as const)("renders a negative %s in the danger state", (field) => {
    const good = makeGood({ shape: "l_shaped", l2: 100, h2: 100, [field]: -25 });
    vi.mocked(useAppStore).mockImplementation((selector) => selector({ ...original, goods: [good] } as never));
    const html = renderToStaticMarkup(createElement(GoodsCard, { id: good.id }));
    const input = new RegExp(`<input[^>]*data-f="${field}"[^>]*>`).exec(html)?.[0];
    expect(input).toContain('class="field-input-invalid"');
    expect(input).toContain('value="-25"');
    expect(input).toContain('aria-invalid="true"');
  });

  it("renders the shape parameter help trigger next to the shape selector", () => {
    const good = makeGood({ shape: "box" });
    vi.mocked(useAppStore).mockImplementation((selector) => selector({ ...original, goods: [good] } as never));
    const html = renderToStaticMarkup(createElement(GoodsCard, { id: good.id }));
    expect(html).toContain('sku-shape-help-btn');
    expect(html).toContain('aria-label="查看三种异形箱参数填法演示"');
  });
});

