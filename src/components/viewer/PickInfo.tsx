"use client";

import { PalletPlanSvg } from "@/components/ui/PalletPlanSvg";
import { palletLevelLayout, palletPlanText } from "@/lib/packing/pallet";
import { ResultEditError, deleteItem, rotateItem } from "@/lib/resultEdit";
import { useAppStore } from "@/lib/store";
import type { PackingResult } from "@/lib/packing/types";
import type { SelectionRef } from "@/lib/store";

/**
 * 3D 点选浮层（对应旧版 ot()，app.deobf.js:2173-2224）。
 *
 * 旧版浮层文案即中文-only（docs/i18n-scope.md §3.5），这里保留中文字面量；
 * 桌面定位沿用旧版：相对 #canvasWrap 左下角 12px（旧版对 canvas rect 计算后恒为此值）；
 * 移动端由 globals.css 的 html.m-ui .info-pop 覆盖为 fixed。
 */
export function PickInfo({
  result,
  activeContainer,
  selection,
}: {
  result: PackingResult;
  activeContainer: number;
  selection: SelectionRef | null;
}) {
  const setSelection = useAppStore((s) => s.setSelection);
  const setResult = useAppStore((s) => s.setResult);
  const goods = useAppStore((s) => s.goods);
  const computing = useAppStore((s) => s.computing);

  if (!selection || selection.containerIdx !== activeContainer) return null;
  const container = result.containers[selection.containerIdx];
  const item = container?.items[selection.itemIdx];
  if (!container || !item) return null;

  const good = goods.find((g) => g.id === item.refId) ?? null;
  const layout =
    item.isPallet && good && good.palletL && good.palletW && good.l && good.w
      ? palletLevelLayout(good.palletL, good.palletW, good.l, good.w, good.palletPerLayer)
      : null;
  const palletBlock =
    layout && layout.n && good ? (
      <>
        <div className="text-[11px] text-slate-200 mt-2 mb-1">
          <b>打托方案（俯视图）</b> · {palletPlanText(good)}
        </div>
        <div className="bg-white border border-amber-200 rounded p-1.5 inline-block">
          <PalletPlanSvg layout={layout} palletL={+good.palletL} palletW={+good.palletW} size={200} />
        </div>
        <div className="flex items-center gap-3 text-[10px] text-slate-400 mt-1">
          <span className="inline-flex items-center gap-1">
            <span
              className="inline-block w-2.5 h-2.5 rounded"
              style={{ background: "#fef3c7", border: "1px solid #d97706" }}
            />
            朝向A（{layout.oA[0]}×{layout.oA[1]}）
          </span>
          {layout.rB > 0 && layout.oB ? (
            <span className="inline-flex items-center gap-1">
              <span
                className="inline-block w-2.5 h-2.5 rounded"
                style={{ background: "#dbeafe", border: "1px solid #2563eb" }}
              />
              朝向B（{layout.oB[0]}×{layout.oB[1]}）
            </span>
          ) : null}
        </div>
      </>
    ) : null;

  const handleRotate = (): void => {
    if (!result || computing) return;
    if (item.allowRotate === false || item.faceLock) {
      alert("该货物的朝向或托盘进叉方向已锁定，不能旋转");
      return;
    }
    try {
      setResult(rotateItem(result, selection.containerIdx, selection.itemIdx));
    } catch (err) {
      if (err instanceof ResultEditError) {
        alert("旋转未生效：" + err.errors.join("；"));
      } else {
        throw err;
      }
    }
  };

  const handleDelete = (): void => {
    if (!result || computing) return;
    try {
      // 旧版先做 K 校验，校验通过后才 confirm（cancel 时丢弃新结果，无副作用）
      const next = deleteItem(result, selection.containerIdx, selection.itemIdx);
      if (!confirm("确认从装载方案中移除该箱子？它将进入未装载清单。")) return;
      setResult(next);
      setSelection(null);
    } catch (err) {
      if (err instanceof ResultEditError) {
        alert("删除未生效：" + err.errors.join("；"));
      } else {
        throw err;
      }
    }
  };

  return (
    <div id="pickInfo" className="info-pop" style={{ left: 12, bottom: 12 }}>
      <b>{item.name}</b>
      <br />
      尺寸 {item.L}×{item.W}×{item.H}mm · {item.isPallet ? "托盘" : "纸箱"}
      {item.sideTop ? " · 侧放(仅顶层)" : ""}
      <br />
      坐标 ({item.x.toFixed(0)},{item.y.toFixed(0)},{item.z.toFixed(0)})
      <br />
      数量 {item.count} · 分组 {item.group || "-"}
      {palletBlock}
      <div className="pop-btns mt-2">
        {item.allowRotate === false ? null : (
          <button id="popRotate" type="button" title="交换该箱的长/宽，90°旋转" onClick={handleRotate}>
            旋转90°
          </button>
        )}
        <button id="popDelete" type="button" className="del" title="从方案中删除该实例" onClick={handleDelete}>
          删除
        </button>
        <button id="popClose" type="button" className="x" onClick={() => setSelection(null)}>
          ×
        </button>
      </div>
    </div>
  );
}
