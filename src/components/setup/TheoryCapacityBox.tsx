"use client";

import { Collapsible } from "radix-ui";

import { Box } from "lucide-react";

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
import { kgToGrams, num } from "@/lib/format";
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

export function useTheoryCapacityState() {
  const mode = useAppStore((s) => s.mode);
  const [state, setState] = useState<TheoryState>({ kind: "placeholder" });

  const compute = useCallback(() => {
    const store = useAppStore.getState();
    if (store.mode !== "auto" || store.fleet.length !== 1) return;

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
      topGap: c.topGap,
      strictStackLayers: c.strictStackLayers,
      doorW: num(c.cdw),
      doorH: num(c.cdh),
      uniformOrientation: c.uniformOrientation,
      maxLoad: kgToGrams(c.cm),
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
      !store.fleetEnabled && good.isPallet &&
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

  // 其他来源的货物变化（如 MCP 导入单据）也刷新；内部回写不触发，避免循环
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

  return mode === "manual" ? null : state;
}

export function TheoryCapacityBox({ state }: { state: TheoryState | null }) {
  const { t } = useT();
  if (!state) return null;

  return (
    <div className="theory-box mt-3" id="theoryBox">
      <span className="theory-ico">
        <Box strokeWidth={1.75} size={16} aria-hidden="true" />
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
            {t("setup.capacityPallets", { n: state.total.toLocaleString(), boxes: state.boxEquiv.toLocaleString() })}
            <Collapsible.Root className="theory-details">
              <Collapsible.Trigger>{t("setup.capacityDetails")}</Collapsible.Trigger>
              <Collapsible.Content className="theory-breakdown" forceMount>{t("setup.capacityBreakdown", { perLayer: state.perLayer.toLocaleString(), layers: state.layers.toLocaleString(), perPallet: state.perPallet.toLocaleString() })}</Collapsible.Content>
            </Collapsible.Root>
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
