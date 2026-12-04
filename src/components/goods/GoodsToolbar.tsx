"use client";

/**
 * 货物工具栏（body.html:176-183）：添加 / 导入 Excel·CSV / 模板 / 清空 / AI 读单。
 *
 * 对照旧版：
 * - 添加：push(k())，不自动滚动；名称按当前语言「货物N」
 * - 导入：整体替换清单，无成功提示（失败静默，旧版无提示）
 * - 模板：24 列三语表头 xlsx（importers/template.ts）
 * - 清空：只清货物，无确认，不清结果、不禁导出
 */
import { useRef, type ChangeEvent } from "react";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { createGoods } from "@/lib/goods";
import { importGoodsFromFile } from "@/lib/importers/excel";
import { downloadTemplate } from "@/lib/importers/template";
import {
  recomputeTheoryNow,
  syncAllPalletGoods,
  withInternalWrite,
} from "@/lib/goodsReducer";
import { AiDocButton } from "@/components/lab/AiDocButton";

export function GoodsToolbar() {
  const { t, lang } = useT();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAdd = () => {
    const store = useAppStore.getState();
    const id = store.nextGoodsId();
    const good = createGoods(id);
    good.name = t("goods.defaultName", { id });
    withInternalWrite(() => store.addGoods(good));
    recomputeTheoryNow();
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // 旧版在监听末尾清空 input，保证同一文件可再次选择
    event.target.value = "";
    if (!file) return;
    try {
      const goods = await importGoodsFromFile(file, {
        nextId: () => useAppStore.getState().nextGoodsId(),
        defaultName: (id) => t("goods.defaultName", { id }),
      });
      if (goods.length > 0) {
        withInternalWrite(() => useAppStore.getState().replaceGoodsList(goods));
        syncAllPalletGoods();
        recomputeTheoryNow();
      }
    } catch {
      // 旧版导入失败无任何用户提示（docs/i18n-scope.md §3.9），保持静默
    }
  };

  const handleTemplate = () => {
    void downloadTemplate(lang);
  };

  const handleClear = () => {
    withInternalWrite(() => useAppStore.getState().replaceGoodsList([]));
    recomputeTheoryNow();
  };

  return (
    <div className="goods-toolbar flex flex-wrap items-center gap-1.5 mb-3">
      <button id="btnAdd" type="button" className="btn btn-primary btn-xs shadow-sm flex-1" onClick={handleAdd}>
        {t("common.add")}
      </button>
      <label className="btn btn-soft btn-xs cursor-pointer shrink-0" title={t("goods.importTitle")}>
        {t("goods.import")}
        <input
          id="fileIn"
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={handleImport}
        />
      </label>
      <button id="btnTpl" type="button" className="btn btn-soft btn-xs shrink-0" title={t("goods.templateTitle")} onClick={handleTemplate}>
        {t("common.template")}
      </button>
      <button id="btnClear" type="button" className="btn btn-soft btn-xs btn-clear shrink-0" title={t("goods.clearTitle")} onClick={handleClear}>
        {t("common.clear")}
      </button>
      <AiDocButton />
    </div>
  );
}
