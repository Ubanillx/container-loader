import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Collapsible, Tabs } from "radix-ui";
import { DockHeader } from "@/components/results/DockHeader";
import { StrategyBox } from "@/components/results/StrategyBox";
import { translate } from "@/lib/i18n/translate";
import { useAppStore } from "@/lib/store";

vi.mock("@/lib/store", () => ({ useAppStore: vi.fn() }));
vi.mock("@/lib/compute", () => ({ runAutoCompute: vi.fn() }));

const counts = { summary: 0, guide: 0, detail: 146, unplaced: 0, warnings: 0, strategy: 1 };

function render(lang: "zh-CN" | "en" | "ja", guideWarned: boolean, guideCount = 0) {
  vi.mocked(useAppStore).mockImplementation((selector) => selector({
    lang, result: null, activeContainer: 0, viewScope: "single", detailCollapsed: false, setDetailCollapsed: vi.fn(),
  } as never));
  const metrics = { activeWeight: 0, activeWeightOutdated: false, activeMissingCount: 0, missingCount: 0,
    resultWeightOutdated: false, cgOffsetText: null } as never;
  return renderToStaticMarkup(createElement(Collapsible.Root, { open: true },
    createElement(Tabs.Root, { value: "summary" },
      createElement(DockHeader, { tab: "summary", collapsed: false, maximized: false, canExpand: false,
        counts: { ...counts, guide: guideCount }, metrics, guideWarned, onToggle: vi.fn(), onToggleMax: vi.fn() }))));
}

function guideTab(html: string) {
  const match = html.match(/<button[^>]*aria-label="([^"]*(?:装货说明书|Loading guide|積み付け手順)[^"]*)"[^>]*>([\s\S]*?)<\/button>/);
  if (!match) throw new Error("guide tab not rendered");
  return { label: match[1], badge: match[2].match(/dock-badge[^"]*">([^<]*)</)?.[1] ?? null,
    badgeClass: match[2].match(/dock-badge([^"]*)"/)?.[1] ?? null, alertIcon: /lucide-triangle-alert/.test(match[2]) };
}

describe("dock header loading-guide badge", () => {
  it("shows the step count for a guide the crew can follow", () => {
    const tab = guideTab(render("zh-CN", false, 5));
    expect(tab).toMatchObject({ label: "装货说明书 5", badge: "5", badgeClass: "", alertIcon: false });
  });

  it("shows the alert with zero executable steps for a blocked container", () => {
    for (const lang of ["zh-CN", "en", "ja"] as const) {
      const tab = guideTab(render(lang, true, 0));
      expect(tab.badge, lang).toBe("0");
      expect(tab.badgeClass, lang).toContain("dock-badge-warn");
      expect(tab.alertIcon, lang).toBe(true);
      expect(tab.label, lang).toMatch(/^(装货说明书|Loading guide|積み付け手順) 0$/);
    }
  });
});

it("flags the 146-box card and recommends only the verified 138-box card in all three languages", () => {
  const plans = [
    { desc: "146-layout", total: 146, loadRate: 0.9, loadable: false, recommended: false },
    { desc: "138-layout", total: 138, loadRate: 0.85, loadable: true, recommended: true },
    { desc: "132-layout", total: 132, loadRate: 0.8, loadable: true, recommended: false },
  ];
  for (const lang of ["zh-CN", "en", "ja"] as const) {
    vi.mocked(useAppStore).mockImplementation((selector) => selector({
      lang, mode: "auto", computing: false, goods: [{ qty: 146 }], fleet: [{ type: "40HQ", maxCount: null }],
      fleetMaxTotal: null, result: { _plans: plans, _planSel: 1 },
    } as never));
    const html = renderToStaticMarkup(createElement(StrategyBox, { orderTieSummary: null }));
    const [first, second, third] = html.match(/<button[^>]*class="plan-card"[\s\S]*?<\/button>/g) ?? [];
    const recommended = translate(lang, "results.planRecommended");
    const warning = translate(lang, "results.planAccessWarning");
    expect(first).toContain(warning);
    expect(first).not.toContain(recommended);
    expect(second).toContain(recommended);
    expect(second).toContain(translate(lang, "results.guide.allocation", { n: 2, last: 8 }));
    expect(second).toContain('aria-pressed="true"');
    expect(third).not.toContain(recommended);
  }
});
