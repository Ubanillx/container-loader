"use client";

/**
 * 货物录入整卡（body.html:168-188）。
 * - 默认第一条货物对应旧版初始化时的 k()（按当前语言「货物N」）
 * - 单位 mm/cm 只影响尺寸类字段显示与录入，切换仅重建卡片（内部值恒 mm）
 * - 清空后不再自动补默认货物
 */
import { useEffect } from "react";
import { translate, useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { createGoods } from "@/lib/goods";
import { recomputeTheoryNow, withInternalWrite } from "@/lib/goodsReducer";
import { GoodsCard } from "./GoodsCard";
import { GoodsToolbar } from "./GoodsToolbar";

/** 会话级初始化标记：清空后不再自动补默认货物 */
let defaultGoodSeeded = false;

function seedDefaultGood(): void {
  if (defaultGoodSeeded) return;
  defaultGoodSeeded = true;
  const store = useAppStore.getState();
  if (store.goods.length > 0) return;
  const id = store.nextGoodsId();
  const good = createGoods(id);
  good.name = translate(store.lang, "goods.defaultName", { id });
  withInternalWrite(() => store.addGoods(good));
  recomputeTheoryNow();
}

export function GoodsPanel() {
  const { t } = useT();
  const unit = useAppStore((s) => s.unit);
  const setUnit = useAppStore((s) => s.setUnit);
  const goods = useAppStore((s) => s.goods);
  const singleContainer = useAppStore((s) => s.container.singleContainer);
  const patchContainer = useAppStore((s) => s.patchContainer);

  useEffect(() => {
    // 等 ContainerLoaderApp 的 ?lang 同步完成后再创建默认货物，保证名称语言与旧版一致
    const timer = setTimeout(seedDefaultGood, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <section className="tool-card">
      <div className="sec-head cargo-entry-head mb-3">
        <span className="sec-num">2</span>
        <h2>{t("goods.title")}</h2>
        <span className="sec-hint hidden xl:inline">{t("goods.hint")}</span>
        <label className="cargo-unit-control" htmlFor="cargoUnit">
          <span>{t("goods.unitLabel")}</span>
          <select
            id="cargoUnit"
            aria-label={t("goods.unitAria")}
            value={unit}
            onChange={(e) => setUnit(e.target.value === "cm" ? "cm" : "mm")}
          >
            <option value="mm">mm</option>
            <option value="cm">cm</option>
          </select>
        </label>
      </div>

      <GoodsToolbar />

      <label className="lab-row mb-3">
        <input
          id="singleContainer"
          type="checkbox"
          checked={singleContainer}
          onChange={(e) => patchContainer({ singleContainer: e.target.checked })}
        />
        <span>{t("goods.singleContainer")}</span>
      </label>

      <div id="goodsBody" className="space-y-3">
        {goods.map((good) => (
          <GoodsCard key={`${good.id}:${unit}`} id={good.id} />
        ))}
      </div>

      <p className="goods-hint">{t("goods.hintText")}</p>
    </section>
  );
}
