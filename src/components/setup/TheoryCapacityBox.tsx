"use client";

/**
 * 理论最大容量框（旧版 Mt，app.deobf.js:3414-3699）。
 *
 * - 取第一个 l/w/h > 0 的货物，单件口径；350ms 防抖
 * - 手动模式整卡隐藏（旧版 ke 切换 theoryBox 的 hidden）
 * - 托盘分支会回写 palletResolvedLayers/perPallet：对副本计算后经 updateGoods 落库
 * - 无解文案「当前柜型或柜门无法安全装入该尺寸的单件」
 */
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n/useT";
import { useAppStore } from "@/lib/store";
import { num } from "@/lib/format";
import { theoryCapacity } from "@/lib/packing/theory";
import type { TheoryCapacityResult } from "@/lib/packing/types";
import {
  hasPendingPalletPreview,
  isInternalWrite,
  recomputeTheoryNow,
  registerTheoryRecompute,
  scheduleTheoryRecompute,
  withInternalWrite,
} from "@/lib/goodsReducer";

type TheoryState =
  | { kind: "placeholder" }
  | { kind: "noDims" }
  | { kind: "tooBig" }
  | { kind: "error"; message: string }
  | { kind: "box"; total: number; perLayer: number; layers: number }
  | {
      kind: "pallet";
      total: number;
      perLayer: number;
      layers: number;
      boxEquiv: number;
      name: string;
      perPallet: number;
      perLayer0: number;
      boxLayers: number;
      palletH: number;
      boxH: number;
      totalH: number;
      singlePerLayer: number;
    };

export function TheoryCapacityBox() {
  const { t } = useT();
  const mode = useAppStore((s) => s.mode);
  const [state, setState] = useState<TheoryState>({ kind: "placeholder" });

  const compute = useCallback(() => {
    const store = useAppStore.getState();
    if (store.mode !== "auto") return;

    const good = store.goods.find((g) => +g.l > 0 && +g.w > 0 && +g.h > 0);
    if (!good) {
      setState({ kind: "noDims" });
      return;
    }

    const c = store.container;
    const container = {
      l: num(c.cl),
      w: num(c.cw),
      h: num(c.ch),
      doorW: num(c.cdw),
      doorH: num(c.cdh),
      uniformOrientation: c.uniformOrientation,
    };
    const gap = num(c.cgap);

    // theoryCapacity 会对传入 good 回写 palletResolvedLayers/perPallet（旧版副作用），先拷贝
    const copy = structuredClone(good);
    let result: TheoryCapacityResult | null = null;
    try {
      result = theoryCapacity(container, gap, copy);
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : String(error) });
      return;
    }

    if (
      good.isPallet &&
      (copy.palletResolvedLayers !== good.palletResolvedLayers || copy.perPallet !== good.perPallet)
    ) {
      withInternalWrite(() =>
        store.updateGoods(good.id, (g) => {
          g.palletResolvedLayers = copy.palletResolvedLayers;
          g.perPallet = copy.perPallet;
        })
      );
    }

    if (!result) {
      setState({ kind: "tooBig" });
      return;
    }

    if (result.unit === "托") {
      const palletH = Math.round(+copy.palletH || 150);
      const boxL = Math.round(+copy.l);
      const boxW = Math.round(+copy.w);
      const boxH = Math.round(+copy.h);
      const perPallet = Math.max(1, +copy.perPallet || 1);
      const palletL = Math.round(+copy.palletL || 1200);
      const palletW = Math.round(+copy.palletW || 1000);
      const singlePerLayer = Math.max(1, Math.floor(palletL / boxL) * Math.floor(palletW / boxW));
      setState({
        kind: "pallet",
        total: result.total,
        perLayer: result.perLayer,
        layers: result.layers,
        boxEquiv: result.boxEquiv,
        name: copy.name,
        perPallet,
        perLayer0: result.perLayer0,
        boxLayers: result.boxLayers,
        palletH,
        boxH,
        totalH: Math.round(result.palletHmm),
        singlePerLayer,
      });
      return;
    }

    setState({
      kind: "box",
      total: result.total,
      perLayer: result.perLayer,
      layers: result.layers,
    });
  }, []);

  // 理论容量 runner：卡片/柜型卡的调度器统一调用
  useEffect(() => {
    registerTheoryRecompute(compute);
    return () => registerTheoryRecompute(null);
  }, [compute]);

  // 其他来源的货物变化（如 AI 读单整体替换）也刷新；内部回写不触发，避免循环
  useEffect(() => {
    const unsubscribe = useAppStore.subscribe((state, prev) => {
      if (state.goods === prev.goods) return;
      if (isInternalWrite() || hasPendingPalletPreview()) return;
      scheduleTheoryRecompute();
    });
    return unsubscribe;
  }, []);

  // 挂载即算一次（旧版启动时 B(); Mt()）；切回自动模式时补算
  useEffect(() => {
    if (mode === "auto") recomputeTheoryNow();
  }, [mode]);

  if (mode === "manual") return null;

  return (
    <div className="theory-box mt-3" id="theoryBox">
      <span className="theory-ico">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m7.5 4.27 9 5.15" />
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      </span>
      <div>
        <div className="theory-label">{t("setup.theory")}</div>
        {state.kind === "placeholder" ? (
          <div className="theory-val">{t("setup.theoryPlaceholder")}</div>
        ) : state.kind === "noDims" ? (
          <div className="theory-val">{t("setup.theoryNoDims")}</div>
        ) : state.kind === "tooBig" ? (
          <div className="theory-val">{t("setup.theoryTooBig")}</div>
        ) : state.kind === "error" ? (
          <div className="theory-val">{state.message}</div>
        ) : state.kind === "pallet" ? (
          <div className="theory-val">
            {t("setup.theoryApproxPallets", {
              total: state.total,
              perLayer: state.perLayer,
              layers: state.layers,
              boxEquiv: state.boxEquiv,
            })}
            <br />
            <span className="text-slate-500">
              {t("setup.theoryPalletDetail", {
                name: state.name,
                perPallet: state.perPallet,
                perLayer0: state.perLayer0,
                singlePerLayer: state.singlePerLayer,
                boxLayers: state.boxLayers,
                palletH: state.palletH,
                boxH: state.boxH,
                totalH: state.totalH,
              })}
            </span>
          </div>
        ) : (
          <div className="theory-val">
            {t("setup.theoryApproxBoxes", {
              total: state.total,
              perLayer: state.perLayer,
              layers: state.layers,
            })}
          </div>
        )}
      </div>
    </div>
  );
}
