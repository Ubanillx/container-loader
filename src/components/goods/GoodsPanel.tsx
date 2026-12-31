"use client";

/**
 * 货物录入整卡（body.html:168-188）。
 * - 默认第一条货物对应旧版初始化时的 k()（按当前语言「货物N」）
 * - 单位 mm/cm 只影响尺寸类字段显示与录入，切换仅重建卡片（内部值恒 mm）
 * - 清空后不再自动补默认货物
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Layers, PanelLeftClose } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";
import { Splitter } from "@/components/ui/Splitter";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import type { SkuDistribution } from "@/components/results/skuDistribution";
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

export function GoodsPanel({ onCollapse, distribution, onShowContainer, onShowUnplaced, stale }: {
  stale?: boolean;
  onCollapse: () => void;
  distribution: Map<number, SkuDistribution>;
  onShowContainer: (id: number, index: number) => void;
  onShowUnplaced: (id: number) => void;
}) {
  const { t, lang } = useT();
  const unit = useAppStore((s) => s.unit);
  const setUnit = useAppStore((s) => s.setUnit);
  const goods = useAppStore((s) => s.goods);
  const selectedGoodId = useAppStore((s) => s.selectedGoodId);
  const setSelectedGoodId = useAppStore((s) => s.setSelectedGoodId);
  const isMobile = useAppStore((s) => s.isMobile);
  const activeContainer = useAppStore((s) => s.activeContainer);
  const containerCount = useAppStore((s) => s.result?.containers.length ?? 0);
  const isOverview = useAppStore((s) => s.viewScope === "all" && (s.result?.containers.length ?? 0) > 1);
  const hasResult = useAppStore((s) => Boolean(s.result));
  const [filter, setFilter] = useState<"all" | "current">("all");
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

  const activeGood = selectedGoodId === null ? undefined : goods.find((good) => good.id === selectedGoodId) ?? goods[0];
  const activeId = activeGood?.id;
  const currentOnly = !stale && !isOverview && containerCount > 1 && filter === "current";
  const visibleGoods = currentOnly ? goods.filter((good) => distribution.get(good.id)?.containers.has(activeContainer)) : goods;

  useEffect(() => {
    if (activeId === undefined) return;
    const panel = document.getElementById("goodsBody");
    const row = panel?.querySelector<HTMLElement>(`[data-good-row="${activeId}"]`);
    if (!panel || !row || !panel.clientHeight) return;
    const panelRect = panel.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    if (rowRect.top < panelRect.top) panel.scrollTop += rowRect.top - panelRect.top;
    if (rowRect.bottom > panelRect.bottom) panel.scrollTop += rowRect.bottom - panelRect.bottom;
  }, [activeId, leftCollapsed, activeContainer, currentOnly]);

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
        {stale && <span className="source-stale" role="status">{t("setup.sourceStale")}</span>}
        {!stale && containerCount > 1 && !isOverview && <SegmentedControl value={filter} onValueChange={setFilter} listClassName="sku-filter"
          ariaLabel={t("goods.filterContainer")} items={[{ value: "all", label: t("goods.filterAll") }, { value: "current", label: t("goods.filterCurrent") }]} />}
      </div>

      <div className="goods-panel-body" ref={bodyRef}>
        <div id="goodsBody" className="sku-list">
          <div ref={rowsRef}>
            {visibleGoods.map((good) => {
              const sku = stale ? undefined : distribution.get(good.id);
              const countHere = sku?.containers.get(activeContainer);
              const positions = [...(sku?.containers ?? [])];
              const chipLabel = (index: number, count: number) => t("goods.containerChip", {
                n: (index + 1).toLocaleString(lang), count: count.toLocaleString(lang),
              });
              const quantity = !isOverview && countHere && sku && containerCount > 1
                ? t("goods.currentVsTotal", { current: countHere.toLocaleString(lang), total: (sku.loaded + sku.unplaced).toLocaleString(lang) })
                : isOverview && sku ? t("goods.boxCount", { n: (sku.loaded + sku.unplaced).toLocaleString(lang) })
                : good.qty ? t("goods.boxCount", { n: good.qty.toLocaleString(lang) }) : t("common.auto");
              return (
                <div className="sku-entry" data-good-row={good.id} data-selected={good.id === activeId}
                  data-outside={!stale && !isOverview && containerCount > 1 && !countHere} key={good.id}>
                  <button type="button" className="sku-row" aria-pressed={good.id === activeId} onClick={() => setSelectedGoodId(good.id)}>
                    <span className="sku-color" style={{ backgroundColor: colorForGood(good.id) }} aria-hidden="true" />
                    <span className="sku-row-body">
                      <span className="sku-row-title"><strong title={good.name}>{good.name}</strong><span>{quantity}</span></span>
                      <span className="sku-row-meta">
                        {good.group?.trim() && <span className="sku-tag max-w-full truncate" title={good.group}>{good.group}</span>}
                        {good.l > 0 && good.w > 0 && good.h > 0 ? (
                          <span>{[good.l, good.w, good.h].map((value) => dimToDisplay(value, unit).toLocaleString(lang)).join("×")} {unit}</span>
                        ) : (
                          <span className="sku-tag weight-incomplete">{t("goods.missingDims")}</span>
                        )}
                        {good.weight > 0 ? (
                          <span className="sku-meta-weight">· {good.weight.toLocaleString(lang)} kg</span>
                        ) : (
                          <span className="sku-tag weight-incomplete">{t("goods.missingWeight")}</span>
                        )}
                        {good.isPallet && <span className="sku-tag sku-tag-pallet">{t("goods.isPallet")}</span>}
                      </span>
                    </span>
                  </button>
                  {hasResult && (positions.length > 0 || Boolean(sku?.unplaced)) && <div className="sku-distribution">
                    {positions.slice(0, 2).map(([index, count]) => <button type="button" key={index} className="result-chip" aria-pressed={!isOverview && index === activeContainer}
                      onClick={(event) => { event.stopPropagation(); onShowContainer(good.id, index); }}>{chipLabel(index, count)}</button>)}
                    {positions.length > 2 && <Popover.Root>
                      <Popover.Trigger asChild><button type="button" className="result-chip" aria-label={t("goods.distributionLabel", { name: good.name })}
                        onClick={(event) => event.stopPropagation()}>{t("goods.moreContainers", { n: positions.length - 2 })}</button></Popover.Trigger>
                      <Popover.Portal><Popover.Content className="result-picker sku-picker" sideOffset={5} collisionPadding={8} align="start"
                        aria-label={t("goods.distributionLabel", { name: good.name })}>
                        <div className="result-picker-list">
                          {positions.map(([index, count]) => <Popover.Close asChild key={index}>
                            <button type="button" className="result-picker-option" aria-current={!isOverview && index === activeContainer || undefined}
                              onClick={(event) => { event.stopPropagation(); onShowContainer(good.id, index); }}>{chipLabel(index, count)}</button>
                          </Popover.Close>)}
                        </div>
                      </Popover.Content></Popover.Portal>
                    </Popover.Root>}
                    {sku && sku.unplaced > 0 && <button type="button" className="result-chip result-chip-danger"
                      onClick={(event) => { event.stopPropagation(); onShowUnplaced(good.id); }}>{t("goods.unplacedChip", { n: sku.unplaced.toLocaleString(lang) })}</button>}
                  </div>}
                </div>
              );
            })}
            {currentOnly && !visibleGoods.length && <p className="goods-hint">{t("goods.noCurrentCargo")}</p>}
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
