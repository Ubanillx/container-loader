import { orientations } from "./orientation";
import { usableHeight } from "./units";
import { canEnter } from "./tiltLoading";
import type { FleetOption, Goods, Lang, PackedItem, UnplacedReasonCode } from "./types";
import { isWedgeItem } from "./wedge";

export interface UnplacedDiagnosis {
  reasonCode: UnplacedReasonCode;
  reason: string;
}

function fmtNum(value: number, lang: Lang): string {
  return Math.round(value).toLocaleString(lang === "en" ? "en-US" : lang === "ja" ? "ja-JP" : "zh-CN");
}

function fmtKg(grams: number, lang: Lang): string {
  const kg = grams / 1000;
  return Number.isInteger(kg)
    ? kg.toLocaleString(lang === "en" ? "en-US" : lang === "ja" ? "ja-JP" : "zh-CN")
    : kg.toLocaleString(lang === "en" ? "en-US" : lang === "ja" ? "ja-JP" : "zh-CN", { maximumFractionDigits: 1 });
}

function fmtDims(l: number, w: number, h: number, lang: Lang): string {
  return `${fmtNum(l, lang)}×${fmtNum(w, lang)}×${fmtNum(h, lang)} mm`;
}

export function diagnoseFleetUnplaced(input: {
  item: PackedItem | null;
  good: Goods;
  options: FleetOption[];
  counts: number[];
  fleetMaxTotal?: number;
  assigned?: boolean;
  gap: number;
  exhausted: boolean;
  lang: Lang;
}): UnplacedDiagnosis {
  const { item, good, options, counts, fleetMaxTotal, gap, exhausted, lang } = input;
  const activeOptions = options
    .map((option, idx) => ({ option, idx }))
    .filter(({ option }) => option.maxCount > 0);

  if (!item) {
    if (good.isPallet) {
      return {
        reasonCode: "pallet_invalid",
        reason:
          lang === "en"
            ? "Pallet layout cannot be generated with the current dimensions."
            : lang === "ja"
              ? "現在の寸法ではパレット配置を生成できません。"
              : "当前托盘尺寸与箱规无法生成有效托盘排布。",
      };
    }
    return {
      reasonCode: "no_space",
      reason:
        lang === "en"
          ? "No valid container or loading position found."
          : lang === "ja"
            ? "利用可能なコンテナまたは積載位置が見つかりません。"
            : "未找到可用货柜或装载位置",
    };
  }

  if (!activeOptions.length) {
    return {
      reasonCode: "fleet_limit",
      reason:
        lang === "en"
          ? "No available container stock configured."
          : lang === "ja"
            ? "利用可能なコンテナ在庫がありません。"
            : "未配置可用货柜库存。",
    };
  }

  const unitWeight = Number(item.weight) || 0;
  const orientList = (isWedgeItem(item) && item.allowedOrientations) || orientations(item);
  const gapSpan = Math.max(0, Number(gap) || 0) * 2;

  const evals = activeOptions.map(({ option, idx }) => {
    const spec = option.spec;
    const usableL = Math.max(0, spec.l - gapSpan);
    const usableW = Math.max(0, spec.w - gapSpan);
    const usableH = Math.max(0, usableHeight(spec));
    const doorW = spec.doorW || spec.w;
    const doorH = spec.doorH || spec.h;
    const weightOk = unitWeight <= spec.maxLoad + 0.01;
    const interiorFits = orientList.filter(
      (o) => o[0] <= usableL + 0.01 && o[1] <= usableW + 0.01 && o[2] <= usableH + 0.01
    );
    const doorFits = interiorFits.filter((o) => canEnter(spec, ...o, item.isPallet));
    return {
      option,
      idx,
      usableL,
      usableW,
      usableH,
      doorW,
      doorH,
      weightOk,
      interiorOk: interiorFits.length > 0,
      doorOk: doorFits.length > 0,
    };
  });

  // 1. Unit weight exceeds payload of every available container type
  if (evals.every((e) => !e.weightOk)) {
    const maxPayload = Math.max(...evals.map((e) => e.option.spec.maxLoad));
    const itemKg = fmtKg(unitWeight, lang);
    const limitKg = fmtKg(maxPayload, lang);
    return {
      reasonCode: "exceeds_weight",
      reason:
        lang === "en"
          ? `Unit weight ${itemKg} kg exceeds max container payload ${limitKg} kg.`
          : lang === "ja"
            ? `単体重量 ${itemKg} kg が最大積載上限 ${limitKg} kg を超えています。`
            : `单件重量 ${itemKg} kg 超过可用柜型最高限重 ${limitKg} kg`,
    };
  }

  // 2. Unit dimensions exceed interior of every weight-compatible container type
  const weightCompatible = evals.filter((e) => e.weightOk);
  if (weightCompatible.every((e) => !e.interiorOk)) {
    const largest = weightCompatible.reduce((best, cur) =>
      cur.usableL * cur.usableW * cur.usableH > best.usableL * best.usableW * best.usableH ? cur : best
    );
    const itemDim = fmtDims(item.L, item.W, item.H, lang);
    const maxDim = fmtDims(largest.usableL, largest.usableW, largest.usableH, lang);
    return {
      reasonCode: "exceeds_dimensions",
      reason:
        lang === "en"
          ? `Unit ${itemDim} exceeds usable interior ${maxDim} (${largest.option.spec.name}).`
          : lang === "ja"
            ? `貨物 ${itemDim} が最大有効内寸 ${maxDim}（${largest.option.spec.name}）を超えています。`
            : `单件尺寸 ${itemDim} 超出最大可用内尺寸 ${maxDim}（${largest.option.spec.name}）`,
    };
  }

  // 3. Fits interior of at least one container, but cannot pass through its door
  const interiorCompatible = weightCompatible.filter((e) => e.interiorOk);
  if (interiorCompatible.every((e) => !e.doorOk)) {
    const widestDoor = interiorCompatible.reduce((best, cur) =>
      cur.doorW * cur.doorH > best.doorW * best.doorH ? cur : best
    );
    const doorText = `${fmtNum(widestDoor.doorW, lang)}×${fmtNum(widestDoor.doorH, lang)} mm`;
    return {
      reasonCode: "exceeds_door",
      reason:
        lang === "en"
          ? `Fits interior but cannot pass through door opening ${doorText} (${widestDoor.option.spec.name}).`
          : lang === "ja"
            ? `庫内には収まりますが、ドア開口 ${doorText}（${widestDoor.option.spec.name}）を通過できません。`
            : `可放入柜内，但无法通过最大柜门 ${doorText}（${widestDoor.option.spec.name}）`,
    };
  }

  // 4. Physically feasible, check total fleet cap or per-type inventory exhaustion
  const feasible = interiorCompatible.filter((e) => e.doorOk);
  const totalOpened = counts.reduce((sum, n) => sum + (n || 0), 0);
  if (!input.assigned && fleetMaxTotal !== undefined && fleetMaxTotal > 0 && totalOpened >= fleetMaxTotal) {
    const cap = fmtNum(fleetMaxTotal, lang);
    return {
      reasonCode: "fleet_limit",
      reason:
        lang === "en"
          ? `Reached max container limit (${cap}); remaining cargo could not fit.`
          : lang === "ja"
            ? `最大コンテナ数（${cap} 本）に達したため残りを積載できません。`
            : `已达本票最多开柜上限（${cap} 柜），剩余货物无法装入`,
    };
  }

  const allFeasibleExhausted = feasible.every((e) => (counts[e.idx] ?? 0) >= e.option.maxCount);
  if (!input.assigned && allFeasibleExhausted) {
    const summary = feasible.map((e) => `${e.option.spec.name}×${e.option.maxCount}`).join(" / ");
    return {
      reasonCode: "fleet_limit",
      reason:
        lang === "en"
          ? `Compatible container stock exhausted (${summary}).`
          : lang === "ja"
            ? `適合するコンテナ在庫を使い切りました（${summary}）。`
            : `适配柜型库存已用完（${summary}）`,
    };
  }

  // 5. Search time budget reached
  if (exhausted) {
    return {
      reasonCode: "timeout",
      reason:
        lang === "en"
          ? "Search reached its time limit before placing remaining units."
          : lang === "ja"
            ? "検索時間の上限に達したため残りの配置を中断しました。"
            : "柜队搜索已达时间上限，剩余货物未继续排布",
    };
  }

  // 6. Constraints or remaining space could not accommodate remaining units
  return {
    reasonCode: "no_space",
    reason:
      lang === "en"
        ? "Could not find a valid placement under current stacking, orientation, or weight-balance constraints."
        : lang === "ja"
          ? "現在の段積み・向き・重心条件では安全な配置位置が見つかりませんでした。"
          : "当前堆叠、朝向或空间约束下未能生成可用装载位置",
  };
}

/** 将历史/单柜引擎的纯文本未装原因归类为结构化诊断码（零破坏 legacy parity） */
export function classifyUnplacedReason(item: { reasonCode?: UnplacedReasonCode; reason?: string }): UnplacedReasonCode {
  if (item.reasonCode) return item.reasonCode;
  const text = (item.reason || "").toLowerCase();
  if (text.includes("限重") || text.includes("payload") || text.includes("weight") || text.includes("重量")) {
    return "exceeds_weight";
  }
  if (text.includes("柜门") || text.includes("door") || text.includes("ドア")) {
    return "exceeds_door";
  }
  if (text.includes("柜内可用空间") || text.includes("内尺寸") || text.includes("interior") || text.includes("内寸")) {
    return "exceeds_dimensions";
  }
  if (text.includes("限定单柜") || text.includes("开柜上限") || text.includes("库存") || text.includes("limit") || text.includes("stock")) {
    return "fleet_limit";
  }
  if (text.includes("托盘") || text.includes("pallet") || text.includes("パレット")) {
    return "pallet_invalid";
  }
  if (text.includes("超时") || text.includes("timeout") || text.includes("time limit") || text.includes("時間")) {
    return "timeout";
  }
  return "no_space";
}
