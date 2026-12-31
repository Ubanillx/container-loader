"use client";

import { Eraser, FileDown, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FactoryDialog } from "./FactoryDialog";

/**
 * 货物工具栏（body.html:176-183）：添加 / 导入 Excel·CSV / 模板 / 清空。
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

export function GoodsToolbar() {
  const { t, lang } = useT();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAdd = () => {
    const store = useAppStore.getState();
    const id = store.nextGoodsId();
    const good = createGoods(id);
    good.name = t("goods.defaultName", { id });
    withInternalWrite(() => store.addGoods(good));
    store.setSelectedGoodId(id);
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
        withInternalWrite(() => {
          const store = useAppStore.getState();
          store.replaceGoodsList(goods);
          store.setSelectedGoodId(goods[0].id);
        });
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
    withInternalWrite(() => {
      const store = useAppStore.getState();
      store.replaceGoodsList([]);
      store.setSelectedGoodId(null);
    });
    recomputeTheoryNow();
  };

  return (
    <div className="goods-toolbar flex flex-wrap items-center gap-1.5 mb-3">
      <Button id="btnAdd" type="button" size="xs" className="btn-add-soft" onClick={handleAdd}>
        <Plus strokeWidth={1.9} size={13} aria-hidden="true" />
        {t("common.add").replace(/^＋\s*/, "")}
      </Button>
      <Button size="xs" variant="ghost" className="shrink-0" title={t("goods.importTitle")} onClick={() => fileInputRef.current?.click()}>
        <Upload strokeWidth={1.75} size={13} aria-hidden="true" />
        {t("goods.import")}
      </Button>
      <input
        id="fileIn"
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleImport}
      />
      <Button id="btnTpl" type="button" variant="ghost" size="xs" className="shrink-0" title={t("goods.templateTitle")} onClick={handleTemplate}>
        <FileDown strokeWidth={1.75} size={13} aria-hidden="true" />
        {t("common.template")}
      </Button>
      <FactoryDialog />
      <Button id="btnClear" type="button" variant="ghost" size="xs" className="btn-clear ml-auto shrink-0" title={t("goods.clearTitle")} onClick={handleClear}>
        <Eraser strokeWidth={1.75} size={13} aria-hidden="true" />
        {t("common.clear")}
      </Button>
    </div>
  );
}
