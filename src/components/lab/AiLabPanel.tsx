"use client";

import { Calculator, MessageSquare, Clock, Sparkles, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { stripLeadingEmoji } from "@/components/ui/uiText";

/**
 * AI 实验室卡（启用态）：AI 智能计算 / AI 方案解读。
 * 旧版逻辑见 app.deobf.js:4099-4190；卡片常态可见，无 labToggle / badge / 维护公告。
 * 两个入口都只在用户点击时请求，失败不影响本地计算、3D 与导出。
 */

import { useEffect, useState } from "react";
import { WorkspaceDialog } from "@/components/app/WorkspaceDialog";
import { useT } from "@/lib/i18n/useT";
import { count, gramsToKg, num } from "@/lib/format";
import { isValidGoodSize } from "@/lib/goods";
import type { UnplacedItem } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";
import { aiChat, fetchAiStatus } from "@/lib/ai/client";
import { buildAdvicePrompt, buildCalcPrompt } from "@/lib/ai/prompts";

interface RunStatus {
  tone: "loading" | "error";
  text: string;
}

const AI_TIMEOUT_MS = 240_000;

/** 未装载聚合（对应旧版 Be()：按 refId+reason 合并件数与重量）。 */
function aggregateUnplaced(unplaced: UnplacedItem[]) {
  const map = new Map<string, { name: string; reason: string; count: number; weight: number }>();
  for (const item of unplaced) {
    const key = (item.refId || item.name) + "|" + item.reason;
    let row = map.get(key);
    if (!row) {
      row = { name: item.name, reason: item.reason, count: 0, weight: 0 };
      map.set(key, row);
    }
    row.count += +item.count || 1;
    row.weight += +item.weight || 0;
  }
  return [...map.values()];
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

export function AiLabPanel() {
  const { t } = useT();
  const setAiStatus = useAppStore((s) => s.setAiStatus);

  const [calcBusy, setCalcBusy] = useState(false);
  const [adviceBusy, setAdviceBusy] = useState(false);
  const [calcStatus, setCalcStatus] = useState<RunStatus | null>(null);
  const [adviceStatus, setAdviceStatus] = useState<RunStatus | null>(null);
  const [calcResult, setCalcResult] = useState("");
  const [adviceResult, setAdviceResult] = useState("");

  // 挂载时探测一次配置；失败保持 null，点击时再重试。
  useEffect(() => {
    let alive = true;
    fetchAiStatus()
      .then((info) => {
        if (alive) setAiStatus(info.configured, info.model);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [setAiStatus]);

  /** false → 已弹出未配置提示；true/null → 可继续请求（null 且状态接口失败时放行）。 */
  const ensureConfigured = async (show: (text: string) => void): Promise<boolean> => {
    const { aiConfigured } = useAppStore.getState();
    if (aiConfigured === false) {
      show(t("lab.notConfigured"));
      return false;
    }
    if (aiConfigured === null) {
      try {
        const info = await fetchAiStatus();
        useAppStore.getState().setAiStatus(info.configured, info.model);
        if (!info.configured) {
          show(t("lab.notConfigured"));
          return false;
        }
      } catch {
        // 状态接口不可用时放行，由聊天接口返回具体错误。
      }
    }
    return true;
  };

  const handleCalc = async () => {
    if (calcBusy) return;

    const before = useAppStore.getState();
    const hasGoods = before.goods.some((g) => isValidGoodSize(g));
    if (!hasGoods) {
      alert(t("lab.enterCargoFirst"));
      return;
    }

    const configured = await ensureConfigured((text) => setCalcStatus({ tone: "error", text }));
    if (!configured) return;

    const state = useAppStore.getState();
    const goodsPayload = state.goods.filter(isValidGoodSize).map((g) => ({
      名称: g.name,
      长: num(g.l),
      宽: num(g.w),
      高: num(g.h),
      单重kg: Math.max(0, Number(g.weight) || 0),
      数量: count(g.qty),
      是否托盘: !!g.isPallet,
      向上: !!g.thisWayUp,
      禁止堆叠: !!g.doNotStack,
      禁止翻滚: !!g.doNotRoll,
      顶层可侧放: !!g.sideTopOnly && !g.doNotRoll,
    }));
    const c = state.container;
    const containerPayload = {
      柜型: c.ctype,
      内长mm: num(c.cl),
      内宽mm: num(c.cw),
      内高mm: num(c.ch),
      柜门宽mm: num(c.cdw),
      柜门高mm: num(c.cdh),
      最大承重kg: num(c.cm),
      箱间隙mm: num(c.cgap),
    };

    setCalcBusy(true);
    setCalcResult("");
    setCalcStatus({ tone: "loading", text: t("lab.calcStatus") });
    try {
      const text = await aiChat({
        messages: [
          {
            role: "user",
            content: buildCalcPrompt({ 集装箱: containerPayload, 货物清单: goodsPayload }),
          },
        ],
        temperature: 0.3,
        maxTokens: 1200,
        timeoutMs: AI_TIMEOUT_MS,
      });
      setCalcResult(text);
      setCalcStatus(null);
    } catch (error) {
      setCalcStatus({ tone: "error", text: errorMessage(error) });
    } finally {
      setCalcBusy(false);
    }
  };

  const handleAdvice = async () => {
    if (adviceBusy) return;

    if (!useAppStore.getState().result) {
      alert("请先点「开始计算」生成方案");
      return;
    }

    const configured = await ensureConfigured((text) => setAdviceStatus({ tone: "error", text }));
    if (!configured) return;

    const result = useAppStore.getState().result;
    if (!result) {
      alert("请先点「开始计算」生成方案");
      return;
    }

    const payload = {
      柜列表: result.containers.map((container) => ({
        柜号: container.index + 1,
        柜型: container.spec.name,
        内尺寸mm: [container.spec.l, container.spec.w, container.spec.h],
        限重kg: gramsToKg(container.spec.maxLoad),
        件数: container.items.length,
        体积装载率: (container.loadRate * 100).toFixed(1) + "%",
        已用载重kg: Math.round(gramsToKg(container.usedWeight)),
        告警: container.warnings,
      })),
      未装载: aggregateUnplaced(result.unplaced || []),
      总告警: result.warnings || [],
    };

    setAdviceBusy(true);
    setAdviceResult("");
    setAdviceStatus({ tone: "loading", text: t("lab.adviceStatus") });
    try {
      const text = await aiChat({
        messages: [{ role: "user", content: buildAdvicePrompt(payload) }],
        temperature: 0.4,
        maxTokens: 1000,
        timeoutMs: AI_TIMEOUT_MS,
      });
      setAdviceResult(text);
      setAdviceStatus(null);
    } catch (error) {
      setAdviceStatus({ tone: "error", text: `❌ ${errorMessage(error)}（不影响方案本身与导出）` });
    } finally {
      setAdviceBusy(false);
    }
  };

  return (
    <WorkspaceDialog icon={Sparkles} title={stripLeadingEmoji(t("lab.cardTitle"))}>
      <section className="tool-card">
      <Button
        type="button"
        id="btnAiCalc"
        size="xs"
        className="w-full"
        aria-busy={calcBusy}
        disabled={calcBusy}
        onClick={handleCalc}
      >
        <Calculator strokeWidth={1.75} size={13} aria-hidden="true" />
        {stripLeadingEmoji(t("lab.calcBtn"))}
      </Button>
      {calcStatus ? (
        <div
          id="aiCalcStatus"
          role="status"
          aria-live="polite"
          className={`ai-status${calcStatus.tone === "error" ? " err" : ""}`}
        >
          {calcStatus.tone === "loading" ? <span className="ai-spin" /> : null}
          {calcStatus.tone === "error" ? <CircleAlert strokeWidth={1.75} size={13} aria-hidden="true" /> : null}
          {stripLeadingEmoji(calcStatus.text)}
        </div>
      ) : null}
      {calcResult ? (
        <div id="aiCalc" className="ai-result whitespace-pre-wrap">
          {calcResult}
        </div>
      ) : null}

      <div className="h-2"></div>

      <Button
        type="button"
        id="btnAiAdvice"
        size="xs"
        className="w-full"
        aria-busy={adviceBusy}
        disabled={adviceBusy}
        onClick={handleAdvice}
      >
        <MessageSquare strokeWidth={1.75} size={13} aria-hidden="true" />
        {stripLeadingEmoji(t("lab.adviceBtn"))}
      </Button>
      {adviceStatus ? (
        <div
          id="aiAdviceStatus"
          role="status"
          aria-live="polite"
          className={`ai-status${adviceStatus.tone === "error" ? " err" : ""}`}
        >
          {adviceStatus.tone === "loading" ? <span className="ai-spin" /> : null}
          {adviceStatus.tone === "error" ? <CircleAlert strokeWidth={1.75} size={13} aria-hidden="true" /> : null}
          {stripLeadingEmoji(adviceStatus.text)}
        </div>
      ) : null}
      {adviceResult ? (
        <div id="aiAdvice" className="ai-result whitespace-pre-wrap">
          {adviceResult}
        </div>
      ) : null}

      <div className="ai-hint"><Clock strokeWidth={1.75} size={13} aria-hidden="true" /> <span>{stripLeadingEmoji(t("lab.hint"))}</span></div>
      </section>
    </WorkspaceDialog>
  );
}
