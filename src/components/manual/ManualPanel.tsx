"use client";

import { CircleCheck, Eraser, FileDown, ListOrdered, Plus, Trash2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/SelectField";

import { useEffect, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/useT";
import {
  getManualValidationSnapshot,
  hideManualValidation,
  orientationFromItem,
  scheduleManualCompute,
  shouldValidateManualOnMount,
  subscribeManualValidation,
} from "@/lib/manual";
import { buildOrientationOptions, defaultOrientation } from "@/lib/packing/orientation";
import type { ManualBox } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";
import { CONTAINER_TYPES } from "@/lib/goods";
import { gramsToKg } from "@/lib/format";
import { sheetMembership, sheetSettings } from "@/lib/packing/slipSheets";
import { canPairWedge, isWedgeGood, isWedgeItem, wedgeH2 } from "@/lib/packing/wedge";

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
  const hasWedges = goods.some((good) => !good.isPallet && isWedgeGood(good));

  // 旧版切换到手动模式时：若已有行，500ms 后自动校验一次
  useEffect(() => {
    if (shouldValidateManualOnMount(useAppStore.getState())) scheduleManualCompute();
  }, []);

  // 旧版 Le() 在重绘时会修复不符合当前运输标志的朝向
  useEffect(() => {
    // Remote drafts and validation results retain the exact poses submitted for review.
    if (useAppStore.getState().manualValidation !== undefined) return;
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
    if (changed) {
      setManual(next);
      scheduleManualCompute();
    }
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
    const owners = sheetMembership(source.slipSheets);
    for (const [index, item] of source.items.entries()) {
      const sheet = owners.get(index);
      const good = goods.find((g) => g.id === item.refId);
      if (good && !good.isPallet) {
        const wedge = isWedgeItem(item);
        rows.push({
          key: ++nextKey,
          goodId: good.id,
          x: String(wedge ? item.x : Math.round(item.x)),
          ...(sheet && { slipSheet: sheetSettings(sheet) }),
          y: String(wedge ? item.y : Math.round(item.y)),
          z: String(wedge ? item.z : Math.round(item.z)),
          orient: orientationFromItem(good, item),
          ...(wedge ? { wedgeFlip: item.wedgeFlip, wedgeSlopeReversed: item.wedgeSlopeReversed, wedgeHeightReversed: item.wedgeHeightReversed } : {}),
        });
      } else {
        skipped += item.count || 1;
      }
    }
    if (lastAuto?.fleetPlan) {
      const { spec } = source;
      useAppStore.getState().patchContainer({
        ctype: Object.hasOwn(CONTAINER_TYPES, spec.name) ? spec.name : "CUSTOM",
        cl: spec.l, cw: spec.w, ch: spec.h, cm: gramsToKg(spec.maxLoad),
        cdw: spec.doorW, cdh: spec.doorH, cgap: source.gap ?? lastAuto.gap ?? 0,
      });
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
        <Button id="btnMAdd" type="button" variant="primary" size="xs" onClick={handleAdd}>
          <Plus strokeWidth={1.75} size={13} aria-hidden="true" />
          {t("manual.addBox").replace(/^＋\s*/, "")}
        </Button>
        <Button id="btnMGen" type="button" size="xs" onClick={handleGenerate}>
          <ListOrdered strokeWidth={1.75} size={13} aria-hidden="true" />
          {t("manual.genByQty")}
        </Button>
        <Button
          id="btnMImport"
          type="button"
          size="xs"
          onClick={handleImport}
        >
          <FileDown strokeWidth={1.75} size={13} aria-hidden="true" />
          {t("manual.importAuto")}
        </Button>
        <Button
          id="btnMClear"
          type="button"
          size="xs"
          className="btn-clear"
          onClick={handleClear}
        >
          <Eraser strokeWidth={1.75} size={13} aria-hidden="true" />
          {t("common.clear")}
        </Button>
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
              {hasWedges && <th>{t(goods.some((g) => g.shape === "l_shaped") ? "manual.profileFace" : "manual.wedgeFace")}</th>}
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
                      <SelectField
                        dataF="goodId"
                        ariaLabel={t("manual.colCargo")}
                        variant="compact"
                        value={String(row.goodId)}
                        onValueChange={(value) => {
                          const goodId = Number(value);
                          const nextGood = goods.find((g) => g.id === goodId);
                          patchRow(row.key, {
                            goodId,
                            ...(goodId !== row.goodId && { slipSheet: undefined }),
                            orient: nextGood ? defaultOrientation(nextGood, lang) : row.orient,
                            ...(row.wedgeFlip || row.wedgeSlopeReversed || row.wedgeHeightReversed ?
                              { wedgeFlip: false, wedgeSlopeReversed: false, wedgeHeightReversed: false } : {}),
                          });
                          scheduleManualCompute();
                        }}
                        options={goods
                          .filter((g) => !g.isPallet)
                          .map((g) => {
                            const dims =
                              +g.l > 0 && +g.w > 0 && +g.h > 0
                                ? ` ${g.l}${g.shape === "l_shaped" ? `/${g.l2 ?? "?"}` : ""}×${g.w}×${g.h}${isWedgeGood(g) ? `/${wedgeH2(g)}` : ""}`
                                : "";
                            return { value: String(g.id), label: `${g.name}${dims}` };
                          })}
                      />
                    </td>
                    {(["x", "y", "z"] as const).map((field) => (
                      <td key={field}>
                        <input
                          data-f={field}
                          type="number"
                          min={0}
                          step={good && isWedgeGood(good) ? "any" : 1}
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
                      <SelectField
                        dataF="orient"
                        ariaLabel={t("manual.orientation")}
                        variant="compact"
                        value={row.orient}
                        onValueChange={(orient) => {
                          patchRow(row.key, { orient, ...(good && isWedgeGood(good) ? { wedgeSlopeReversed: false, wedgeHeightReversed: false } : {}) });
                          scheduleManualCompute();
                        }}
                        options={options}
                      />
                    </td>
                    {hasWedges && <td>{good && isWedgeGood(good) && <SelectField
                      dataF="wedgeFlip" ariaLabel={t(good.shape === "l_shaped" ? "manual.lShapeFace" : "manual.wedgeFace")} variant="compact"
                      value={row.wedgeFlip ? "flip" : "base"}
                      onValueChange={(value) => { patchRow(row.key, { wedgeFlip: value === "flip" }); scheduleManualCompute(); }}
                      options={[{ value: "base", label: t("goods.wedgeBase") },
                        ...(canPairWedge(good) ? [{ value: "flip", label: t("goods.wedgeFlip") }] : [])]} />}</td>}
                    <td>
                      <Button
                        type="button"
                        className="m-del"
                        variant="ghost"
                        size="xs"
                        aria-label={t("common.delete")}
                        data-del={row.key}
                        title={t("common.delete")}
                        onClick={() => {
                          setManual(manual.filter((item) => item.key !== row.key));
                          scheduleManualCompute();
                        }}
                      >
                        <Trash2 strokeWidth={1.75} size={12} aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={hasWedges ? 8 : 7} className="m-empty">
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
                  <CircleAlert strokeWidth={1.75} size={13} aria-hidden="true" />
                  <span>
                    <b>{t("manual.row", { row: error.row })}</b>
                    {error.name ? ` · ${error.name}` : ""}：{error.message}
                  </span>
                </div>
              ))
            : (
                <div className="ok-item">
                  <CircleCheck strokeWidth={1.75} size={13} aria-hidden="true" />
                  <span>{t("manual.validationOk", { n: validation.okCount })}</span>
                </div>
              )
          : null}
      </div>
    </section>
  );
}
