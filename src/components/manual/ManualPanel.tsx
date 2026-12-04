"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/useT";
import {
  getManualValidationSnapshot,
  hideManualValidation,
  orientationFromItem,
  scheduleManualCompute,
  subscribeManualValidation,
} from "@/lib/manual";
import { buildOrientationOptions, defaultOrientation } from "@/lib/packing/orientation";
import type { ManualBox } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";

/** 手动摆放面板（原 Le/ve + 工具条事件，app.deobf.js:1355-1390,4192-4345） */
export function ManualPanel() {
  const { t, lang } = useT();
  const goods = useAppStore((s) => s.goods);
  const manual = useAppStore((s) => s.manual);
  const manualErrorKeys = useAppStore((s) => s.manualErrorKeys);
  const setManual = useAppStore((s) => s.setManual);
  const setManualErrorKeys = useAppStore((s) => s.setManualErrorKeys);
  const validation = useSyncExternalStore(
    subscribeManualValidation,
    getManualValidationSnapshot,
    getManualValidationSnapshot
  );

  // 旧版切换到手动模式时：若已有行，500ms 后自动校验一次
  useEffect(() => {
    if (useAppStore.getState().manual.length) scheduleManualCompute();
  }, []);

  // 旧版 Le() 在重绘时会修复不符合当前运输标志的朝向
  useEffect(() => {
    let changed = false;
    const next = manual.map((row) => {
      const good = goods.find((g) => g.id === row.goodId);
      if (!good) return row;
      const options = buildOrientationOptions(good, lang);
      if (options.some((option) => option.value === row.orient)) return row;
      const orient = defaultOrientation(good, lang);
      if (orient === row.orient) return row;
      changed = true;
      return { ...row, orient };
    });
    if (changed) setManual(next);
  }, [goods, manual, lang, setManual]);

  const patchRow = (key: number, patch: Partial<ManualBox>) => {
    setManual(manual.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const handleAdd = () => {
    const first = goods.find(
      (good) => !good.isPallet && +good.l > 0 && +good.w > 0 && +good.h > 0
    );
    if (!first) {
      alert(t("errors.addCargoFirst"));
      return;
    }
    const key = useAppStore.getState().nextManualId();
    setManual([
      ...manual,
      {
        key,
        goodId: first.id,
        x: "",
        y: "",
        z: "",
        orient: defaultOrientation(first, lang),
      },
    ]);
  };

  const handleGenerate = () => {
    const rows: ManualBox[] = [];
    let nextKey = useAppStore.getState().manualSeq;
    for (const good of goods) {
      if (good.isPallet) continue;
      const qty = Math.max(0, Math.floor(Number(good.qty) || 0));
      if (qty > 0 && +good.l > 0 && +good.w > 0 && +good.h > 0) {
        for (let i = 0; i < qty; i++) {
          rows.push({
            key: ++nextKey,
            goodId: good.id,
            x: "",
            y: "",
            z: "",
            orient: defaultOrientation(good, lang),
          });
        }
      }
    }
    if (!rows.length) {
      alert(t("errors.noQtyCargo"));
      return;
    }
    if (manual.length + rows.length > 2000) {
      alert(t("errors.tooManyBoxes"));
      return;
    }
    setManual(manual.concat(rows));
    scheduleManualCompute();
  };

  const handleImport = () => {
    const lastAuto = useAppStore.getState().lastAuto;
    const source = lastAuto && !lastAuto.manual ? lastAuto.containers?.[0] : null;
    if (!source || !source.items.length) {
      alert(t("errors.autoResultMissing"));
      return;
    }
    if (manual.length && !confirm(t("errors.replaceManualRows"))) {
      return;
    }
    const rows: ManualBox[] = [];
    let nextKey = useAppStore.getState().manualSeq;
    let skipped = 0;
    for (const item of source.items) {
      const good = goods.find((g) => g.id === item.refId);
      if (good && !good.isPallet) {
        rows.push({
          key: ++nextKey,
          goodId: good.id,
          x: String(Math.round(item.x)),
          y: String(Math.round(item.y)),
          z: String(Math.round(item.z)),
          orient: orientationFromItem(good, item),
        });
      } else {
        skipped += item.count || 1;
      }
    }
    setManual(rows);
    scheduleManualCompute();
    if (skipped) {
      alert(t("errors.skippedPallets", { count: skipped }));
    }
  };

  const handleClear = () => {
    // 保真：清空手动行不重置旧结果，也不解除导出（结果由 store 决定）
    setManual([]);
    setManualErrorKeys([]);
    hideManualValidation();
  };

  return (
    <section id="manualSection" className="tool-card">
      <div className="sec-head mb-3">
        <span className="sec-num">3</span>
        <h2 id="manualTitle">{t("manual.title")}</h2>
        <span id="manualHint" className="sec-hint hidden xl:inline">
          {t("manual.hint")}
        </span>
      </div>
      <p id="coordHint" className="coord-hint">
        {t("manual.coordHint")}
      </p>
      <div className="manual-toolbar flex items-center gap-1.5 mb-2">
        <button id="btnMAdd" type="button" className="btn btn-primary btn-xs" onClick={handleAdd}>
          {t("manual.addBox")}
        </button>
        <button id="btnMGen" type="button" className="btn btn-soft btn-xs" onClick={handleGenerate}>
          {t("manual.genByQty")}
        </button>
        <button
          id="btnMImport"
          type="button"
          className="btn btn-soft btn-xs"
          onClick={handleImport}
        >
          {t("manual.importAuto")}
        </button>
        <button
          id="btnMClear"
          type="button"
          className="btn btn-soft btn-xs btn-clear"
          onClick={handleClear}
        >
          {t("common.clear")}
        </button>
        <span id="manualCount" className="manual-count">
          {t("manual.count", { n: manual.length })}
        </span>
      </div>
      <div className="manual-table-wrap nice-scroll">
        <table className="manual-table" id="manualTable">
          <thead id="manualHead">
            <tr>
              <th>{t("manual.colIndex")}</th>
              <th>{t("manual.colCargo")}</th>
              <th>{t("manual.colX")}</th>
              <th>{t("manual.colY")}</th>
              <th>{t("manual.colZ")}</th>
              <th>{t("manual.orientation")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="manualBody">
            {manual.length ? (
              manual.map((row, idx) => {
                const good = goods.find((g) => g.id === row.goodId);
                const options = good ? buildOrientationOptions(good, lang) : [];
                return (
                  <tr
                    key={row.key}
                    data-key={row.key}
                    className={manualErrorKeys.includes(row.key) ? "manual-row-err" : ""}
                  >
                    <td className="m-idx">{idx + 1}</td>
                    <td>
                      <select
                        data-f="goodId"
                        aria-label={t("manual.colCargo")}
                        value={row.goodId}
                        onChange={(e) => {
                          const goodId = Number(e.target.value);
                          const nextGood = goods.find((g) => g.id === goodId);
                          patchRow(row.key, {
                            goodId,
                            orient: nextGood ? defaultOrientation(nextGood, lang) : row.orient,
                          });
                          scheduleManualCompute();
                        }}
                      >
                        {goods
                          .filter((g) => !g.isPallet)
                          .map((g) => {
                            const dims =
                              +g.l > 0 && +g.w > 0 && +g.h > 0
                                ? ` ${g.l}×${g.w}×${g.h}`
                                : "";
                            return (
                              <option key={g.id} value={g.id}>
                                {g.name}
                                {dims}
                              </option>
                            );
                          })}
                      </select>
                    </td>
                    {(["x", "y", "z"] as const).map((field) => (
                      <td key={field}>
                        <input
                          data-f={field}
                          type="number"
                          min={0}
                          step={1}
                          aria-label={field.toUpperCase()}
                          value={row[field]}
                          onChange={(e) => {
                            patchRow(row.key, { [field]: e.target.value });
                            scheduleManualCompute();
                          }}
                        />
                      </td>
                    ))}
                    <td>
                      <select
                        data-f="orient"
                        aria-label={t("manual.orientation")}
                        value={row.orient}
                        onChange={(e) => {
                          patchRow(row.key, { orient: e.target.value });
                          scheduleManualCompute();
                        }}
                      >
                        {options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="m-del"
                        data-del={row.key}
                        title={t("common.delete")}
                        onClick={() => {
                          setManual(manual.filter((item) => item.key !== row.key));
                          scheduleManualCompute();
                        }}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={7} className="m-empty">
                  {t("manual.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div
        id="manualErrors"
        className={`manual-errors${validation.visible ? "" : " hidden"}`}
      >
        {validation.visible
          ? validation.errors.length
            ? validation.errors.map((error, idx) => (
                <div key={idx} className="err-item">
                  <b>{t("manual.row", { row: error.row })}</b>
                  {error.name ? ` · ${error.name}` : ""}：{error.message}
                </div>
              ))
            : <div className="ok-item">{t("manual.validationOk", { n: validation.okCount })}</div>
          : null}
      </div>
    </section>
  );
}
