"use client";

/**
 * 货物录入整卡（body.html:168-188）。
 * - 默认第一条货物对应旧版初始化时的 k()（按当前语言「货物N」）
 * - 单位 mm/cm 只影响尺寸类字段显示与录入，切换仅重建卡片（内部值恒 mm）
 * - 清空后不再自动补默认货物
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Layers, PanelLeftClose } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Splitter } from "@/components/ui/Splitter";
import { translate, useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { createGoods } from "@/lib/goods";
import { colorForGood } from "@/lib/colors";
import { dimToDisplay } from "@/lib/format";
import { recomputeTheoryNow, withInternalWrite } from "@/lib/goodsReducer";
import { clamp, listBounds, useLayoutStore } from "@/lib/layoutStore";
import { hasSavedWorkspaceDraft, withPersistenceMuted } from "@/lib/persistence";
import { GoodsCard } from "./GoodsCard";
import { GoodsToolbar } from "./GoodsToolbar";

/** 会话级初始化标记：清空后不再自动补默认货物 */
let defaultGoodSeeded = false;

function seedDefaultGood(): void {
  if (defaultGoodSeeded) return;
  defaultGoodSeeded = true;
  if (hasSavedWorkspaceDraft()) return;
  const store = useAppStore.getState();
  if (store.goods.length > 0) return;
  const id = store.nextGoodsId();
  const good = createGoods(id);
  good.name = translate(store.lang, "goods.defaultName", { id });
  withPersistenceMuted(() => withInternalWrite(() => store.addGoods(good)));
  recomputeTheoryNow();
}

export function GoodsPanel({ onCollapse }: { onCollapse: () => void }) {
  const { t } = useT();
  const unit = useAppStore((s) => s.unit);
  const setUnit = useAppStore((s) => s.setUnit);
  const goods = useAppStore((s) => s.goods);
  const selectedGoodId = useAppStore((s) => s.selectedGoodId);
  const setSelectedGoodId = useAppStore((s) => s.setSelectedGoodId);
  const isMobile = useAppStore((s) => s.isMobile);
  const listRatio = useLayoutStore((s) => s.listRatio);
  const leftCollapsed = useLayoutStore((s) => s.leftCollapsed);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const [{ bodyHeight, contentHeight }, setSizes] = useState({ bodyHeight: 784, contentHeight: 64 });
  const list = listBounds(bodyHeight, contentHeight);
  const listHeight = listRatio === null ? list.defaultValue : clamp(Math.round(listRatio * bodyHeight), list.min, list.max);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const rows = rowsRef.current;
    if (!body || !rows || isMobile) return;
    const measure = () => {
      if (document.documentElement.hasAttribute("data-resizing")) return;
      const bodyHeight = body.clientHeight;
      const contentHeight = rows.offsetHeight;
      if (bodyHeight) setSizes((prev) => prev.bodyHeight === bodyHeight && prev.contentHeight === contentHeight
        ? prev : { bodyHeight, contentHeight });
    };
    const observer = new ResizeObserver(measure);
    const resizeState = new MutationObserver(measure);
    resizeState.observe(document.documentElement, { attributes: true, attributeFilter: ["data-resizing"] });
    observer.observe(body);
    observer.observe(rows);
    return () => { observer.disconnect(); resizeState.disconnect(); };
  }, [isMobile]);

  useLayoutEffect(() => {
    bodyRef.current?.style.setProperty("--list-h", `${listHeight}px`);
  }, [listHeight]);

  useEffect(() => {
    // 等 ContainerLoaderApp 的 ?lang 同步完成后再创建默认货物，保证名称语言与旧版一致
    const timer = setTimeout(seedDefaultGood, 0);
    return () => clearTimeout(timer);
  }, []);

  const activeGood = goods.find((good) => good.id === selectedGoodId) ?? goods[0];
  const activeId = activeGood?.id;

  useEffect(() => {
    if (activeId === undefined) return;
    const panel = document.getElementById("goodsBody");
    const row = panel?.querySelector<HTMLElement>(`[data-good-row="${activeId}"]`);
    if (!panel || !row || !panel.clientHeight) return;
    const panelRect = panel.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < panelRect.top) panel.scrollTop += rowRect.top - panelRect.top;
    if (rowRect.bottom > panelRect.bottom) panel.scrollTop += rowRect.bottom - panelRect.bottom;
  }, [activeId, leftCollapsed]);

  return (
    <section className="goods-panel">
      <div className="goods-panel-head tool-card">
        <div className="cargo-entry-head">
          <Layers size={14} strokeWidth={1.75} aria-hidden="true" />
          <h2>{t("goods.listTitle", { n: goods.length.toLocaleString() })}</h2>
          <label className="cargo-unit-control" htmlFor="cargoUnit">
            <span>{t("goods.unitLabel")}</span>
            <SelectField
              id="cargoUnit"
              ariaLabel={t("goods.unitAria")}
              value={unit}
              variant="compact"
              onValueChange={(value) => setUnit(value === "cm" ? "cm" : "mm")}
              options={[{ value: "mm", label: "mm" }, { value: "cm", label: "cm" }]}
            />
          </label>
          {!isMobile ? <Button variant="ghost" size="xs" className="workspace-icon" data-left-collapse="" onClick={onCollapse}
            title={t("layout.leftCollapse")} aria-label={t("layout.leftCollapse")} aria-controls="leftCol" aria-expanded>
            <PanelLeftClose size={16} aria-hidden="true" />
          </Button> : null}
        </div>

        <GoodsToolbar />
      </div>

      <div className="goods-panel-body" ref={bodyRef}>
        <div id="goodsBody" className="sku-list">
          <div ref={rowsRef}>
            {goods.map((good) => (
              <button
                key={good.id}
                type="button"
                data-good-row={good.id}
                className="sku-row"
                aria-pressed={good.id === activeId}
                onClick={() => setSelectedGoodId(good.id)}
              >
                <span className="sku-color" style={{ backgroundColor: colorForGood(good.id) }} aria-hidden="true" />
                <span className="sku-row-body">
                  <span className="sku-row-title"><strong>{good.name}</strong><span>{good.qty ? t("goods.boxCount", { n: good.qty.toLocaleString() }) : t("common.auto")}</span></span>
                  <span className="sku-row-meta">
                    {good.l > 0 && good.w > 0 && good.h > 0 ? (
                      <span>{[good.l, good.w, good.h].map((value) => dimToDisplay(value, unit).toLocaleString()).join("×")} {unit}</span>
                    ) : (
                      <span className="sku-tag weight-incomplete">{t("goods.missingDims")}</span>
                    )}
                    {good.weight > 0 ? (
                      <span className="sku-meta-weight">· {good.weight.toLocaleString()} kg</span>
                    ) : (
                      <span className="sku-tag weight-incomplete">{t("goods.missingWeight")}</span>
                    )}
                    {good.isPallet ? <span className="sku-tag sku-tag-pallet">{t("goods.isPallet")}</span> : null}
                  </span>
                </span>
              </button>
            ))}
            {!goods.length ? <p className="goods-hint">{t("goods.hintText")}</p> : null}
          </div>
        </div>

        {activeGood ? (
          <>
            <Splitter className="splitter-list" orientation="horizontal" targetRef={bodyRef} cssVar="--list-h"
              value={listHeight} {...list} onCommit={(value) => useLayoutStore.setState({ listRatio: value === null ? null : value / bodyHeight })}
              ariaControls="goodsBody" ariaLabel={t("layout.listResize")} />
            <aside className="sku-inspector">
              <div className="sku-fields tool-card" key={`${activeGood.id}:${unit}`}>
                <GoodsCard id={activeGood.id} />
              </div>
            </aside>
          </>
        ) : null}
      </div>
    </section>
  );
}
