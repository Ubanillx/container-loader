# 装柜计算器 Next.js 重构计划 · 独立 QA 报告

> 审查对象：`docs/refactor-plan.md`（349 行，当前工作区未跟踪）
> 审查基线：git tag `baseline`（1863cfe，原始离线单文件版）
> 参考实现：`.reference/app.deobf.js`（4734 行）、`.reference/worker.beauty.js`（1935 行）、`.reference/body.html`（324 行）、`.reference/app.css`（894 行）、`.reference/i18n-static.js`（246 行）、`.reference/legacy.html`
> 审查方式：只读；未修改仓库内任何既有文件。本报告为新建文件。
> 结论摘要：**阻断 7 项、主要 36 项、次要 13 项**。计划在“目标架构/技术栈”层面方向正确，但存在 3 个会直接导致实现与旧版不等价的硬伤（PDF 导出、`_plans` 方案对比、单位契约），1 个整块未纳入架构的主线程算法（手动校验/3D 改箱/托盘预览/理论容量），以及 1 个无法执行的阻断级 parity 测试口径。按现状开工，W2/W4 会出现“各自按计划实现、合起来对不上旧版”的系统性返工。

---

## 0. 审查方法与证据说明

- 行号均指 `.reference/` 下文件（已反混淆/美化版本）；`.reference/` 被 `.gitignore` 忽略，但文件在当前工作区可读。
- 旧版行为以 `legacy.html` + `app.deobf.js` + `worker.beauty.js` 为唯一准绳；`body.html/app.css/i18n-static.js` 为拆分件。
- 计划行号指 `docs/refactor-plan.md` 当前版本。
- “用户可见”包括：DOM 文案、控件禁用/勾选态、浮层、3D 交互、导出文件、alert、页签/折叠、移动端行为。
- 本次未执行浏览器回归；本报告是计划审查，不替代 QA-1 的实测报告。

---

## 1. 缺陷总表

### 1.1 功能完整性（F）

| 编号 | 严重度 | 标题 | 证据 | 建议修复 |
| --- | --- | --- | --- | --- |
| F-01 | **阻断** | PDF 导出被描述成 jsPDF+autotable，实际是“Canvas 画页 → PNG → addImage”，且每柜嵌入 3D 截图 | 计划 §3.1:36 写“PDF（jsPDF + autotable，多页）”，§6.5:249 写“autotable 主题/列宽/分页（每 ~200 行 addPage）”；实际 `app.deobf.js:4531-4733` 全篇手绘 Canvas（1140×1662，`4533-4535`），`4683-4694` 逐柜 `ht(index)` 后 `drawImage(Ne.domElement,...)` 把 3D 画布贴进 PDF，`4730` `addImage(canvas.toDataURL('image/png'),'PNG',10,10,190,277)`，`4732` 固定文件名“装柜作业指引.pdf”；`legacy.html:69` 加载了 autotable，但 `app.deobf.js` 中没有任何 `autoTable` 调用 | 把 §3.1/§6.5 改为“Canvas 分页 + 3D 快照 + jsPDF.addImage”，删除 `jspdf-autotable` 依赖与“每 200 行”描述；给出 PDF 页数/页尺寸/中文字体/文件名/3D 截图规则；若决定改版式，必须删除“与旧版一致”的验收承诺并重写 QA-1 场景 6 |
| F-02 | **阻断** | “混装方案对比”描述不实；QA-1 场景 2 要求的功能在旧版不存在 | 计划 §3.1:32 写“混装方案对比（≤3 方案点击切换）”，§8.2:298 要求“三 SKU 混装 + 托盘货 → …混装方案切换”；实际 `_plans/_planSel` 只在 `worker.beauty.js:1243 packUniformGrid` 内产生（`1437-1442`），而该函数只在“全部为非托盘、同尺寸、同 allowRotate/allowSide/allowSideW/allowStandL/weight/maxTopWeight/maxLayers/stackable/priority/group/allowSideTop”时被调用（`913-940` 的选择条件 + `1284-1300` 的全等判断；**名称/refId 不在全等条件内，同尺寸同参数的多 SKU 仍可能触达**，但它是“同规格网格排布备选”，不是混装方案）；不同尺寸/参数的三 SKU 混装、含托盘、zonePacking 均不会出现方案对比。点击方案行会重新起 Worker 计算（`app.deobf.js:1877-1880`），不是前端切换 | 改称“同规格纸箱的网格排布方案（≤3，非混装）”；明确 `_plans` 缺失条件；QA 场景 2 拆成“混装→只验 orderComparison/柜页签”与“同规格→验方案切换”两个场景 |
| F-03 | 主要 | 货物卡片各字段的联动/禁用/勾选规则未描述，只写“运行限制联动” | `app.deobf.js:387-485` 是完整联动器：`doNotRoll` 勾选 → `allowRotate=false`、`orientation='auto'`（`400-403`）、`sideTopOnly=false`（`419-421`）；`thisWayUp` 取消 → 清 `doNotRoll/noSideLay/noStand`（`404-408`），勾选 → `noSideLay=noStand=true`（`409-412`）；`noSideLay && noStand` → `thisWayUp=true`（`413-415`）；`allowRotate` 勾选 → `doNotRoll=false`（`416-418`）；`sideTopOnly && !thisWayUp` → `noSideLay=false`（`425-427`）；任一标记变更 → `S()` 归一 + 整卡重渲染 `B()` + 理论容量 `St()`（`428-433`）；`isPallet` → 重算托盘 `R/H`（`434-438`）；数值字段按 cm/mm 规范化（`439-455`）；尺寸/重量/托盘字段 500ms 防抖后重算托盘预览与朝向下拉（`459-480`）；其余字段立即 `St()`（`481-483`）。UI 禁用/勾选态在 `158`（orientation select disabled）与 `199`（六个 checkbox 的 `mark-on/is-disabled/checked/disabled`） | 在计划中增加“货物卡片联动规则表”，并明确由 `goodsReducer`（或等价 model）集中实现，组件只负责展示；把上述每条规则写成可测条目（QA-1 场景 3 扩展） |
| F-04 | 主要 | 托盘规划预览、每托参数的语义与展示未描述 | `app.deobf.js:219-288`（`T` 层数安全上限）、`289-341`（`R` 每层/每托反算、`perPalletManual`、`palletLayerNote`）、`342-371`（`H` 卡片内预览：note 颜色、俯视 SVG、A/B 朝向图例）、`3185-3313`（`bt` 行排/田字/单朝向布局）、`3314-3379`（`Lt` SVG）、`3380-3413`（`vt` 文字：“每托 N 层 · 每层最多 M 个 · 末层 K 个 · 占用/超托 mm”）；`body.html:195` 有 `perPallet` 可改输入与 `pallet-plan` 容器 | 明确“每层数量/每托层数/每托总数”三者优先级与回写规则（`palletPerLayer` 会被 clamp、`perPalletManual>0` 时反算层数）、预览内容（note 文本/颜色、A/B 图例、末层、占用尺寸、超托）、无解文案；把 `bt/Lt/vt` 的归属写入目录（建议 `lib/pallet.ts` + `components/ui/PalletPlan.tsx`） |
| F-05 | 主要 | 理论容量框的真实语义、归属和副作用未写清，且 §5 把它错放进 3D 行 | `app.deobf.js:3414-3670` 是主线程独立算法（不是 Worker）：只取第一个 l/w/h>0 的货物（`3419-3426`），忽略数量/重量，纸箱走“整排 + 田字 + 顶部余量”递归（`3560-3670`），托盘走“托/柜层 × 柜层、整托高 = 托盘高 + 层数×箱高”（`3452-3532`），无解时给出“当前柜型或柜门无法安全装入该尺寸的单件”（`3693`），并会写回 `palletResolvedLayers/perPallet`（`3469`、`3472`）；350ms 防抖 `St()`（`3697-3699`）；依赖 `uniformOrientation`（`3437`）。计划 §5:192 说“迁移进 engine 导出函数”，但 §5:197 又把 `Mt` 列进 3D | 明确“理论容量 = 首个有效货物、单件口径、不参与数量/重量”，列出托盘公式与无解文案；改为 engine 的纯函数（不写回 store），或明确写回字段；把 `Mt` 从 3D 映射中移除，归入 `setup/TheoryCapacityBox` |
| F-06 | 主要 | 结果汇总/告警/柜页签/明细表的细节缺失 | `app.deobf.js:1883-1911`：8 个 stat tile、`已装单元` 与 `共 N 箱` note（`1901`）、货类判断（`1900`）、`sameSkuStackOnly` 提示（`1905-1907`）、每柜告警前缀“柜N:”（`1909`）、空告警文案（`1910`）；`1912-1935`：柜页签含 0 位装载率、`未装载 · N 件` 红色 chip；`1947-1978`：明细列仅“名称/规格(尺寸+坐标+侧放)/数量/分组/托盘”，**没有重量列**，但首行是“重量分布”行（里端/门端/左/右/最重半柜/纵向重心偏移，`1962-1975`），超 60% 行染 `bg-rose-50`；`1936-1946` 折叠文案与 `aria-expanded`；`1265` 结果 >20 行自动折叠；`3130-3142` 移动端点行切页签 | 把上述逐项写入 §3.1 第 6 条；明确“明细无重量列、重量分布是独立首行”；写明自动折叠阈值 20、折叠摘要文案、未装载 chip、告警前缀 |
| F-07 | 主要 | 3D 的 HUD/拾取浮层/已选箱操作/选择语义/视觉性能规则只写了标题 | HUD：`app.deobf.js:3025-3108`（柜型 badge、第 x/y 柜、装载率、方案 tag、SKU 色点/名称/数量/尺寸列表、折叠/展开、`is-collapsed`）；浮层：`2173-2224`（名称、尺寸、托盘/纸箱、侧放、坐标、数量、分组、托盘打托 SVG、旋转/删除/关闭按钮、桌面定位/移动 fixed）；旋转：`2097-2133`（`allowRotate===false` 或 `faceLock` 时 alert；K 重校验；清空 warnings；`se` 重算；`manualEdited`；清空 `orderComparison`、删 `_plans`）；删除：`2134-2172`（confirm 文案、推入 `unplaced` 原因“手动从装载方案移除”、`usedWeight/usedVol` 回写、`Te` 刷新）；点选：`3144-3183`（拖动 >10px 不选中、悬停 pointer、50ms 节流）；选中框 `2993-3007`；相机在每次 `ht` 重置（`3013-3019`）；阴影 >2500 箱关闭（`2501-2502`）；顶面名称只给未被覆盖的最高箱、最多 2500（`2886-2920`）；墙体随视角透明（`2206-2225`）；DOOR 牌 `2895-2925` | 把 HUD/浮层/旋转/删除/选择/相机重置/标签裁剪/墙体透明/性能阈值写成条目；QA-1 场景 2/7 需覆盖“旋转后方案对比消失、删除后进入未装载、相机回到默认” |
| F-08 | 主要 | 手动模式的关键行为缺失：自动校验防抖、托盘不支持、数量不一致告警、导入来源与确认、2000 上限、逐行错误、结果形状 | `app.deobf.js:1391-1397 Me()` 500ms 防抖自动 `$e()`；`1398-1768` 全量校验（含 `1480` “手动模式暂只支持散货”、`1603` 柜门、`1614-1648` 支撑/承重/层数/同类堆叠/禁散货上托、`1691-1694` 数量不一致告警、`1705 manual:true`、`1733-1740` 行错误 key 集合、`1756-1757` 有错时禁用导出）；`4192-4345` 工具条（`btnMAdd` 取第一个有效散货、`btnMGen` 2000 上限、`btnMImport` 只用 `window.__clLastAuto` 且非 manual、替换确认、跳过托盘 alert、`btnMClear` 清错误）；`body.html:191-212` | 把手动模式作为独立小节写全：客户端校验（非 Worker）、自动防抖、托盘限制、逐行错误结构、数量不一致、导入来源/确认/跳过、2000 上限、结果 `manual:true`、按钮/导出态 |
| F-09 | 主要 | 移动端页签/操作坞/模式切换的可见行为未写全，且 React 如何复刻 `m-ui/data-m-panel` 未定 | `app.deobf.js:1783-1808`（切手动时隐藏 packOrder/balance/uniformOrientation/zonePacking/noLooseOnPallet/theoryBox，按钮文案改“校验并预览”，状态文案改）；`1809-1815`（zoneOverlap 只在自动+勾选 zonePacking 时显示）；`3720-3792`（`Pt` 断点 1023.98、`Rt` 设 `documentElement.dataset.mPanel`、切页签、更新 detailHint、preview 时 resize 3D；`Ht` 加/删 `html.m-ui`、把 `#actionBar` 在 `#leftCol` 与 `#mActionDock` 之间搬移）；`1256-1292` 结果后自动切 preview/result；`app.css:626`（默认隐藏）、`631-684`（m-ui 布局/面板显隐）、`720-726`（工具栏 2 列）、`786-800`（底部操作坞）；`body.html:4-8,324` | 明确移动端用 `html.m-ui + data-m-panel` 还是条件渲染；操作坞是“搬移同一个 ActionBar”还是独立组件；列出模式切换隐藏项、自动切页签、detailHint/表格滑动提示、3D resize、FOUC 处理 |
| F-10 | 主要 | 帮助弹层只在 §5 映射出现，§3.1 功能清单没有；开合行为也未写 | `body.html:52-156` 有 4 个 `help-dot`（同类堆叠/分段装载/重叠长度/禁散货上托）；`app.deobf.js:1984-1996` 点击 toggle `.open`、点外部关闭、阻止冒泡；`app.css:121-127` hover/focus/`.open` 显示、264px 宽 | 在 §3.1 增加“帮助弹层”条目：4 个触发点、hover/focus/click 三态、点击外部关闭、SVG 原样、标题/描述/图示文字的 i18n id |
| F-11 | 主要 | 导入/模板/Excel 导出的列、别名、文件名、sheet 名、精度未列，无法验收 | 模板：`app.deobf.js:3832` 24 列（含 SideLayTopOnly），`3833-3836` 三语表头，`3837-3839` 示例行，`3839` 文件名；导入：`3842-3998` 多别名（`3873-3940` 含 L/W/H/長/幅/単重/パレット等），`3985-3990` 直接替换 `d`；导出：`4398-4529`，列含 `Stackable/Rotatable/SideLayTopOnly`（`4414-4425`）、汇总 `Status/RemainingLoad/VolumeM3`（`4473-4500`）、中文汇总独有“里端/门端/最重半柜/纵向重心偏移”（`4497-4500`）、sheet 名（`4504-4520`）、文件名（`4528`）、单重=总重/件数（`4414`）；未装载 4 列（`4509-4525`） | 把模板表头/别名/文件名、导出 sheet 名/列顺序/列名/精度/中文独有列写成表格；明确导入是“整体替换且无成功提示”；明确 CSV 只用于导入、模板只有 xlsx |
| F-12 | 主要 | 反馈表单的固定字段、邮箱回退、截断、成功清空、空内容校验未写全 | `app.deobf.js:4350-4396`：空内容 alert“请先填写需求或问题内容”（`4395`）；`4361` 拼接“联系方式/来源页面/提交时间”后 `slice(0,4900)`；`4364` 邮箱正则 `^[^ @]+@[^ @]+[.][^ @]+$` 且 ≤160；`4373` 非法邮箱发送字面量 `tool-feedback@neutemu.com`（参考材料中的掩码值，**不可照抄为真实邮箱**）；`4370` 固定 `name:"装柜计算器用户"`、`topic:"装柜计算器需求反馈"`、`company/website` 空；`4382-4384` 成功清空两个输入；`4378-4392` 失败透出上游 message | 明确字段/正则/回退值（改为空串或可配置默认，不复制掩码）、4900 截断、成功清空、空内容 alert、发送中禁用；QA 用 mock 上游断言请求体 |
| F-13 | 主要 | “i18n 全量三语”与旧版事实不符；`<html lang>` 原版从未设置，计划同步它会改变 en/ja 视觉 | `i18n-static.js:3-5` 只根据 URL 设 `TOOL_LANG`，`legacy.html:3` 固定 `lang="zh-CN"`，全文件无 `html.lang` 赋值；`app.deobf.js` 大量中文-only：Worker 错误（`worker.beauty.js:1557,1574,1590` 等）、手动校验（`1476-1656`）、旋转/删除 alert（`2101,2141`）、托盘 note/描述（`worker 34-97`、`app 3380-3413`）、浮层（`2182`）、PDF（`4679-4732`）、反馈/AI alert；CSS 桌面 `html[lang="en"] .adv-toggle::after`（`app.css:874-878`）与移动端固定中文（`750,756`）；计划 §3.1:38 写“全量”、§6.2:223 写“`<html lang>` 同步” | 给出一张“语言覆盖矩阵”：哪些旧版就是中文-only（保留/翻译需明示），哪些三语；若同步 `<html lang>`，说明它会启用 `app.css:874-878` 的英文/日文 `::after`，属于**有意的视觉变化**，必须写入验收与截图基线；同时移动端 `750/756` 仍是中文，需一并处理 |
| F-14 | 主要 | alert 校验文案清单缺失，且 §6.2 “语言随 lang”不成立 | 计划 §6.2:221 写“原生 alert() 校验提示按原样保留（语言随 lang）”；实际：`ye` 柜型校验三语（`1172`）、`Z` 货物校验仅中文（`709-728`）、手动校验仅中文（`1476-1656`）、旋转/删除仅中文（`2101,2141`）、AI/反馈仅中文（`4116,4153,4395`）、Worker 错误仅中文（`worker 1557,1574,1590,1640`） | 列出全部 alert 的位置/触发条件/语言，逐条决定保留或翻译；把“语言随 lang”改为“仅部分 alert 随 lang” |
| F-15 | 次要 | 长尾交互/状态未记录：CUSTOM 不重置、清空货物不清结果、托盘开关后朝向下拉残留、删除货物无确认、添加不滚动 | `app.deobf.js:3803-3815`（ctype 只填预设，CUSTOM 不清空）；`3817-3823`（`btnClear` 只清 `d`、重渲染、隐藏 HUD，不清 `c`、不禁导出）；`434-438`（isPallet 只 toggle class + R/H，不重渲染 orientation select，原版会残留）；`486-492`（删除货物无确认）；`3817`（btnAdd 后不滚动到新卡） | 决定“保真保留”还是“修复”；若保留，写入 QA 的已知差异；若修复，记录视觉/交互变化并更新基线 |
| F-16 | 主要 | “双击定位 3D”语义不实：没有相机聚焦，且每次选择都会重置相机 | `app.deobf.js:3110-3123 gt()` 调 `ht(u)`，而 `ht` 在 `3013-3019` 总是重设 `Ae.position/Fe.target`；`3124-3142` 双击/移动端单击只是 `gt`；`2173-2224` 只开浮层，不移动相机 | 把文案/剧情改为“选中并在明细中高亮、弹出信息卡”；若要真正“定位”，属于新增行为，需要改 `ht` 的相机策略并更新视觉基线 |

### 1.2 数据契约（D）

| 编号 | 严重度 | 标题 | 证据 | 建议修复 |
| --- | --- | --- | --- | --- |
| D-01 | **阻断** | 重量/尺寸的单位契约缺失且与计划注释相反：内部重量是“克”，尺寸入库即 mm | 计划 §4.3:116 写 `l/w/h` 是“录入单位（mm/cm 由 UI 换算，入 Worker 前统一 mm）”，暗示 store 可能存 cm；但 `app.deobf.js:439-455` 在输入时立即 `Math.round(value * (L==='cm'?10:1))` 写回 mm，`v()` 只负责显示时 `/10`（`56-70`）；`ContainerSpec.maxLoad` 由 `A()` 乘 1000 存“克”（`1160`、`375-380`），Worker `toGrams`/`finalizeContainer` 也用克（`worker 129-143,652-684`），汇总用 `usedWeight/(maxLoad*柜数)`（`1897`），导出再用 `F()/1000`（`4414`）。计划 §4.3 的 `Goods.weight` 写“kg”、`PackedItem.weight`/`usedWeight`/`maxLoad` 未注单位 | 在 types 中显式区分单位：`Goods.weightKg`、`Spec.maxLoadG`、`PackedItem.weightG`、`ContainerResult.usedWeightG`，或统一用 kg 但在 job 构建/结果归一化处一次性转换；`l/w/h` 明确“store 永远 mm，cm 只是显示单位”；为每个字段写单位注释并加单测（1000×800×600 cm/mm 双输入、单重 20kg、限重 28690kg） |
| D-02 | **阻断** | `Goods` 与 `PackedItem` 字段严重不全，按冻结契约无法驱动托盘/3D/明细/导出 | `Goods` 实际字段：`palletResolvedLayers`、`perPalletManual`、`palletLayerNote`、`allowSide`、`allowSideTop`、`allowSideW`、`allowStandL`、`stackable`、`lockedOrientation`（`app.deobf.js:117-152`、`81-116`；Worker `worker 145-233,550-605`）；`PackedItem` 实际字段：`refId`、`name`、`L/W/H`、`x/y/z`、`count`、`weight`（克）、`priority`、`group`、`isPallet`、`colorKey`、`palletH`、`goodsH`、`faceLock`、`palletL/W`、`overhangL/W`、`stackable`、`maxTopWeight`（克）、`maxLayers`、`allowRotate/allowSide/allowSideW/allowStandL`、`lockedOrientation`、`allowSideTop`、`sideTopDims`、`baseStackable`、`allowedOrientations`、`loadAbove`、`stackDepth`、`sideTop`、`_zone/_zoneIdx`（`worker 145-233,347-353,686-870,913-1240,1243-1445`）。计划 §4.3:147-148 只有 9 个字段 | 以 Worker 实际输出为准冻结 `PackedItem`；至少补 `refId/colorKey/palletH/goodsH/faceLock/palletL/W/overhangL/W/stackable/allowRotate/sideTop/sideTopDims/baseStackable/allowedOrientations/lockedOrientation/maxTopWeight/maxLayers/priority/group/loadAbove/stackDepth/_zone`；`Goods` 补 `palletResolvedLayers/perPalletManual/palletLayerNote/allowSide/allowSideTop/allowSideW/allowStandL/stackable`，并说明 `S()` 归一后的派生字段是“transient”还是持久 |
| D-03 | 主要 | `PackingResult`/`orderComparison`/`unplaced`/`manual`/`weightBalance` 子字段缺失 | `orderComparison` 实际项 `{order, containers, unplaced, loadRate, balance}`（`worker 1592-1602`，`app 1845-1858` 消费 `balance/unplaced/containers`）；`unplaced` 是**完整 item + reason**（`worker 1189-1200,1360-1378`），并含 `weight/refId/count`（`app 1825-1842` 按 `refId + reason` 聚合、导出用 `weight`）；手动结果含 `manual:true`（`app 1705`）；`weightBalance` 实际 `{lengthRatio,widthRatio,innerWeight,doorWeight,leftWeight,rightWeight,cg{x,y,z}}`（`worker 619-651`），明细/Excel/PDF 直接读这些子字段（`app 1962-1975,4497-4500`）；计划 §4.3:150 只写 `weightBalance?: {...}`，`unplaced` 只写 `{name,count,reason}` | 把 `PackingResult` 补全：`containers[].gap`、`manual?`、`orderComparison[]` 具名字段、`unplaced[]` 完整形状、`weightBalance` 具名子字段、`_plans[].desc` 的三语、`_planSel`；并说明 `unplaced` 可包含“被删除的已装 item”（带 x/y/z） |
| D-04 | 主要 | Worker 协议细节缺失：`done` 相位、error `code`、result 必须回写 goods、planIndex 语义 | `worker.beauty.js:1635` 结束前发 `phase:"done"`；`1922-1931` result 带 `goods`、error 带 `code`；`app.deobf.js:1260-1261` 用返回的 `goods` **替换** 主线程 `d`（托盘 clamp/自动数量/lockedOrientation 都在这里回写）；`1195` job 带 `planIndex`，Worker 写入 `window.__clPlanIdx`（`1563`），`packUniformGrid` 用它选方案（`1343,1442`）；计划 §4.3:157-161 只列 `ready/job/progress(auto/packing)/result/error` | 协议补 `phase:"done"`、`error.code`、`result.goods` 必须替换 store；写明 `planIndex` 的来源/复位（每次点“开始计算”归零，点方案行改为目标索引）；明确 `PackingJob.goods` 是深拷贝快照 |
| D-05 | 次要 | 类型过窄/缺字段：`priority`、`palletFace`、`perPalletManual`、导入的 orientation | 计划 `priority: 1/2/3`，但导入 `priority = xt(...) || 2`（`app 3941`）可产生 0/4/5，Worker 只做 `+priority 或 2` 与排序映射（`worker 951-953`）；`palletFace` 在计划有，但导入无该列（`3832` 24 列不含进叉方向）；`perPalletManual` 未在 `Goods`；导入 orientation 仅接受 `LWH` 三字母（`3927-3932`） | 把 `priority` 放宽为 `number`（或 import 时 clamp 到 1..3，需说明）；补 `perPalletManual`；明确导入不设置 `palletFace`（如需，新增列并扩展别名） |
| D-06 | 次要 | Worker 版本令牌/缓存参数与计划描述不一致的细节 | 旧版 `PACKING_WORKER_VERSION="cl-8e5896fa32"`（`worker 14`）同时用于 Worker URL `?v=`（`app 1101,1201-1203`）；计划 §4.3:165 只写“新常量如 cl-next-1，app 与 worker 共享”，未写 URL 缓存参数与“版本不匹配”时是 alert 还是 calcState | 明确 `PACKING_WORKER_VERSION` 同时用于 ready 校验和 Worker URL cache-bust；写明不匹配时的文案/状态位置（旧版 `app 1235-1237,1219-1227`） |

### 1.3 状态模型与 Worker client（S）

| 编号 | 严重度 | 标题 | 证据 | 建议修复 |
| --- | --- | --- | --- | --- |
| S-01 | 主要 | zustand store 字段不足以覆盖跨面板交互 | 计划 §4.4:170-181 缺：`hudCollapsed`（`app 3026-3108`）、`helpOpen`（`1984-1996`）、`manualErrors/manualRowKeys/manualCount`（`1733-1747`）、`calcState` 文案（`1213,1279-1285,1758`）、`job.progress{phase,completed,total}`（`1243-1246`）、`job.token/snapshot`（`1256`）、`ai.configured/model`（计划 §6.3 有接口但 store 无）、`exportEnabled`（`1277-1278,1756-1757`）、`threeVisible/emptyVisible`（`1273-1275,1748-1754`）、`selection` 的旋转/删除动作（`2097-2172`）、`lastAuto` 的 `manual` 标记（`4305`）、`shade` 已有、`advOpen` 已有 | 补齐上述字段；把 `calcState`/导出可用态做成 selector（`result && !manualErrors.length && !job.running`），不要散落在组件 |
| S-02 | 主要 | 跨面板动作语义未定义：3D 点选 ↔ 明细高亮 ↔ 手动模式 ↔ 页签 ↔ 方案切换 ↔ 导出 | 旧版是直接函数调用链：`gt()` → `ht()+He()+ot()`（`3110-3123`），明细双击 → `gt`（`3124-3129`），移动端单击 → 切页签 + 双 rAF `gt`（`3130-3142`），柜页签 → `Te()+He()+ht()`（`1920-1925`），方案行 → `ye()`（`1877-1880`），旋转/删除 → `ht()+He()+Pe()+Ie()+Te()`（`2120-2126,2152-2165`）。计划只有 `selectedItem/pickInfo/detailFocusRow`，没有 action 名称、调用顺序、是否重建 3D、是否清空方案对比 | 在 store 中定义动作：`selectItem(container,index)`、`clearSelection()`、`rotateSelected()`、`deleteSelected()`、`setActiveContainer(i)`、`switchPlan(i)`、`applyManualValidation()`；明确每个动作触发的渲染（3D 重建/明细/汇总/策略/页签）与是否清空 `orderComparison/_plans` |
| S-03 | 主要 | Worker client 契约缺“输入已变更不覆盖新输入”、取消/超时/版本的完整语义 | 计划 §8.0:273 只冻结 `runPackingJob(job,{onProgress,onResult,onError})=>{cancel}`；§6.1:215 只写取消=terminate、30s 看门狗、pagehide。旧版：job 携带 `goods` 深拷贝（`app 1188`），result 到达后 `JSON.stringify(d)!==JSON.stringify(job.goods)` 则**丢弃结果**并提示“货物输入已改变，请重新计算；新输入未被覆盖”（`1256-1259`）；cancel 是 `terminate` + 提示“已取消，保留此前的装载方案”（`1132-1147`）；30s 超时提示（`1214-1218`）；版本不匹配 alert/强制刷新（`1234-1242`）；失败保留旧方案并 alert（`1219-1227`）；`pagehide` 终止（`4345-4348`）；计算期间禁用左栏与导出（`1108-1116`） | 给 `runPackingJob` 增加 `onStale`/`onCancel` 或明确 `onResult` 前做快照比较；列出状态机（idle→ready→post→progress→result/error/timeout/cancel），每个状态的文案与控件禁用；把快照比较写入契约并加测试（计算中改货物/改方案索引） |
| S-04 | 主要 | 导出/计算按钮可用态与手动错误态的派生规则未写 | 自动：结果成功才启用 `btnXls/btnPdf`（`1277-1278`），计算中禁用（`1108-1116`）；手动：`rowErrors.length===0` 才启用（`1756-1757`），但切模式/清空货物/清空手动行时并不重置（`1783-1808,3817-3823,4340-4344`），存在旧结果残留 | 明确 `exportEnabled = result!=null && manualErrors.length===0 && !job.running`；补“切模式/清空货物/清空手动行/新计算开始时”的重置规则；QA 增加残留态用例 |
| S-05 | 次要 | 折叠/页签/模式状态未覆盖全部可见状态 | `advOpen`（`3793-3800`）、`detailCollapsed`（`1997-2001,1936-1946`）、`hudCollapsed`（`3026-3108`）、`mPanel`（`3736-3757`）分散；计划仅 `advOpen/detailCollapsed/mobilePanel` | 统一 `ui.collapsed: {adv,detail,hud,help}` 或分别列出；明确 HUD 折叠状态是否跨柜保留（旧版 `pt` 全局） |

### 1.4 QA 章程与验收（Q）

| 编号 | 严重度 | 标题 | 证据 | 建议修复 |
| --- | --- | --- | --- | --- |
| Q-01 | **阻断** | “测试中 timeBudgetMs 设为极大值”不可实现：Worker 强制 clamp 到 25s，且 `pack` 内还有独立 25s 硬截止 | 计划 §6.1:216、§10:341 写“测试与 QA 使用极大 timeBudgetMs”；`worker.beauty.js:1556` `timeBudgetMs = Math.max(100, Math.min(25e3, Number(...) || 2e4))`；`pack()` 在 `1191` 还有 `Date.now() - a > 25e3` 的逐柜硬截止；客户端 30s 看门狗（`app 1214`）也晚于它 | 删除“极大值”表述；parity 场景必须设计成**远低于 25s**（小规模、固定件数），并在测试里断言 `budgetExhausted===false`；大场景若要测，改为“结果集合一致”而非逐字段；把“100% parity”限定为可确定完成的场景 |
| Q-02 | 主要 | “与旧版一致”缺少取证方法：无 golden 结果、无截图阈值、无 Excel/PDF 比较口径 | 计划 §8.2:297-310 全是“逐字段一致/内容一致/截图一致/全覆盖抽查”，但未定义基准文件、视口/DPR/字体、像素阈值、Excel 解析方式、PDF 是图片还是文本、3D WebGL 容差；`§9:330` 只说“允许字体渲染级差异” | 增加 `docs/qa-scenarios.md`：每个场景 ID/步骤/预期/证据路径；固定视口 1440×900 与 375×812、DPR=1、同一 Chrome/字体；Excel 用 SheetJS 解析后深比较（sheet 名/列序/单元格值/格式）；PDF 逐页渲染 PNG 后像素 diff（PDF 本身是图片，无法文本比对）；WebGL 允许阈值或固定软件渲染；截图/导出文件放 `.qa-evidence/`（忽略） |
| Q-03 | 主要 | QA-1 场景存在不可执行/自相矛盾项 | 场景 2 要求“三 SKU 混装 … 混装方案切换”，但 `_plans` 仅同规格网格（见 F-02）；场景 6 要求 PDF “行列值/汇总”一致，但 PDF 是图片（见 F-01）；场景 10 写“mock 上游（或真实提交一次空内容）”，空内容会直接 alert 不发请求（`app 4395`）；场景 8 “主要文案全覆盖抽查”无清单；场景 11 PDF 读单需要文字版 PDF 夹具但未提供 | 按 F-01/F-02 重写场景 2/6；场景 10 改为“mock 上游 + 另测空内容 alert”；场景 8 给固定 key/截图清单；提供 `tests/fixtures` 下的 xlsx/csv/pdf/图片样例 |
| Q-04 | 主要 | QA-2 判据自相矛盾或不可判定：无未用库 vs 计划强制 autotable；无硬编码中文 vs 保真中文-only；CDN 允许清单未定义 | 计划 §8.2:316 要求“package.json 无冗余/无未用库”，但 §4.1:60/§3.1:36 要求 `jspdf-autotable`（旧版加载但从未使用，`app.deobf.js` 无 `autoTable`）；§8.2:319 要求“i18n 无硬编码中文残留（grep）”，但旧版 Worker/PDF/手动校验/浮层/反馈本身就是中文-only（见 F-13）；§8.2:315 要求“无 CDN 引用”，但反馈上游 `https://api.neutemu.com` 是服务端允许的，需区分客户端 bundle 与 server | 明确依赖白名单与例外；删除 autotable 或说明用途；把“中文残留”改为“新增 UI 无硬编码中文；旧版中文-only 清单在 `docs/i18n-scope.md` 中豁免”；CDN 检查只针对客户端 bundle/source，server 上游 URL 单独列出 |
| Q-05 | 主要 | 验收标准缺关键门槛：dev 模式、`npm start` 冒烟、清理验证方法、边界上限、语言回退、模板/文件名 | 计划 §9:327-332 只有 lint/tsc/test/build、QA 场景、parity、视觉、AI、无遗留；`§8.2:310` 的 dev 双模式未进 §9；`§8.2:315` 的 `.reference/.scratch` 不入库未进 §9；未测 `?lang=xx` 回退、200 货物/12000 件/2000 手动箱/50 AI/20 PDF 页/4 图/4900 反馈；未测导出文件名/模板表头 | 把 Q-05 建议的检查项并入 §9（见第 4 节清单）；每条给出命令或断言，不接受“抽查” |
| Q-06 | 主要 | 修复-复核循环不可操作：无缺陷台账、无退出判据、无全量回归、无争议裁决 | 计划 §8.2:323 只写“合并去重→按阻断>主要>次要修复→原章程范围复核（新 agent，仅复核原缺陷与直接回归）→记录后才删除 legacy”；未定义“直接回归”的范围、复核通过条件、最大轮次、谁合并/裁决、修复是否必须补 parity 用例、引擎改动后是否必须重跑全量 parity | 定义：缺陷 ID/状态/证据/复测步骤；复核通过 = 原缺陷全部关闭 + 触及模块无新增阻断/主要 + `npm test`/build 全绿 + 全量 parity（引擎有改动时）；争议由主线书面裁决并记入计划“决策变更”；每修一个阻断项必须新增/更新一个 parity 或 QA 场景 |
| Q-07 | 主要 | 两个 QA agent 并行无隔离：同 worktree/同一 `.next`/同端口/同 node_modules，构建与静态服务会互踩 | 计划 §8.1:288-289 写 W4 两 QA 并行；§8.2:298 用 chrome-devtools，`§8.2:320` 跑 `next build`/`npm start`；未写端口、构建目录、worktree 或串行规则；Next 默认 3000 端口、`.next` 共享 | 给 QA-1/QA-2 分配独立 worktree 或至少独立端口（`next dev -p 3101`/`next start -p 3102`）与串行构建；明确截图/导出证据目录；避免同时 `next build` |
| Q-08 | 次要 | QA-1 声明“只读”，但要求“独立补充 ≥5 个自拟场景”写测试；与只读冲突 | 计划 §8.1:288 “只读”，§8.2:297 “独立补充 ≥5 个自拟场景跑新旧 oracle 对照” | 允许 QA 在 `.scratch/qa1/` 写临时测试/夹具，或在 `tests/qa/` 预留 QA 可写目录；明确只读指“不修产品代码” |
| Q-09 | 次要 | 验收缺 dev/prod 双模式与构建产物检查的显式条款 | `§8.2:310` 有“两模式各验 1、6、11”，`§9:327` 没有；`§8.2:320` 有 worker 分割加载，`§9` 没有 | 在 §9 增加：`npm run dev` 与 `npm run build && npm start` 均跑核心场景；检查 `.next` 中 worker chunk 与 pdfjs worker 可加载；`npm ci` 干净安装 |

### 1.5 安全与清理（A）

| 编号 | 严重度 | 标题 | 证据 | 建议修复 |
| --- | --- | --- | --- | --- |
| A-01 | **阻断** | AI 代理是匿名开放代理：无鉴权/限流，且 `images` 接受任意字符串，可被用于刷额度与 SSRF（上游代取 URL） | 计划 §6.3:228-232 入参 `{messages, images?: string[]}`，服务端直接转 `image_url:{url:'data:...'}`，只限“20MB、4 张”，没有 auth/rate limit/origin 校验；§8.2:317 只写“SSRF 面（baseURL 仅 env）”，但真正的 SSRF 面是**客户端可控的 image URL**。旧版 `Ft()` 只发 base64（`app 3994-4000`）；新代理若接受 `http(s)://169.254...`，上游网关会代取 | 强制 `images` 必须是 `data:image/(png/jpeg/webp);base64,` 且解码后 ≤2MB/张；对 `/api/ai/chat` 加同源/Origin 校验、速率限制（IP+会话）、可选访问口令；限制 `max_tokens`/模型白名单；只允许 env 中的 base URL；QA 增加 URL 图片→400、5 图→400、20MB+→413、匿名高频→429 |
| A-02 | 主要 | AI 180s 超时与 Vercel 默认函数时长不兼容，“Vercel 兼容”未落地 | 计划 §2:17 写 Vercel 兼容；§6.3:230 服务端默认 180s 超时、客户端 240s；Vercel Hobby 默认函数 maxDuration 10s（可配到 60s），Pro 可到 300s；计划未写 `export const maxDuration`/runtime/流式或分片 | 在 route 写 `export const maxDuration = 300`（或按套餐），或把长任务改为异步/流式；把 180s 与 240s 统一；在 README 写部署限制；QA 用 mock 延迟验证 504/超时文案 |
| A-03 | 主要 | `.env` 没有被 `.gitignore` 忽略；新增 AI 密钥后存在误提交风险 | 当前 `.gitignore:1-7` 只有 `node_modules/.next/out/.scratch/.qa-legacy/.reference/*.log`，**没有 `.env*`**；计划 §4.1:104 新增 `.env.example`，§6.3 使用 `AI_API_KEY` | W0 立即加 `.env`、`.env.local`、`.env.*.local`（保留 `!.env.example`）；提交前 `git check-ignore` 验证；QA-2 检查 `git ls-files | grep env` |
| A-04 | 主要 | 反馈 key 的处理基本可接受，但“默认内置原 key + 无防滥用”仍需收口 | 原版把 publishable key 硬编码在客户端（`app 4365-4374`，具体值见 `.reference`，本报告不复制），计划 §2:19/§6.4:244 移到服务端 env 并默认内置。这是改进；但该 key 已存在于 git 历史（baseline），且新 `/api/feedback` 无 rate limit/captcha，可被匿名刷 contact 接口 | 明确该 key 是 publishable/仅 contact 权限；尽量轮换；在 route 加 IP/内容长度/频率限制与简单人机校验；日志脱敏；README 说明 key 已在历史中，不可视为秘密 |
| A-05 | 主要 | xlsx tarball 供应链处理不完整；`exceljs` 回退会破坏“逐字对齐” | 计划 §4.1:59 用 `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`，§10:339 安装失败回退 `exceljs`；§8.2:316 只要求“锁版本/lockfile 提交”。旧版内置 `xlsx 0.18.5`（`libs/xlsx.full.min.js` 版本串），升级本身可能改变 CSV 解析/日期/数字格式/`json_to_sheet` 输出；`exceljs` 的 API/输出格式不同，无法保证 Excel 导出/导入等价 | 锁定 tarball 的 `integrity`（lockfile 提交 + `npm ci`），在 README 写来源与校验；把 `exceljs` 回退改为“人工决策 + 重新 baseline + 重跑导出/导入 QA”，不要自动回退；为导入/导出各准备固定 fixture，比较解析结果与单元格 |
| A-06 | 主要 | 关键运行时依赖未锁版本，视觉/算法等价性不可复现 | 计划 §4.1:54-62 写 `next@latest`、`three`（无版本）、`xlsx 0.20.3`、`jspdf`/`jspdf-autotable`（无版本）、`pdfjs-dist`（无版本）、`zustand`（无版本）；旧版内置 `three r160`（`libs/three/three.module.js:6`）、`jsPDF 2.5.1`（`libs/jspdf.umd.min.js` 头）、`pdfjs 3.11.174`（`app 4035`）；Tailwind 从 v3 风格 CDN 迁 v4，`shadow-sm`/默认 border 色等类语义有变（`body.html:177,1918`） | 在 package.json 固定精确版本（three 建议 0.160.x 以保光照/材质一致；jspdf 2.5.x；pdfjs 与旧版同大版本或明确重测）；Tailwind v4 做类名兼容映射表（`shadow-sm→shadow-xs` 等）并截图对比；`next` 锁 minor/patch |
| A-07 | 主要 | 旧版拾取浮层对货物名/分组未转义，属于既有 XSS 面；React 自动转义会改变文本表现，需明确测试 | `app.deobf.js:2182` `innerHTML` 直接拼 `_0x45b60f.name` 与 `_0x45b60f.group`（`2183`），货物名可由用户输入/导入/AI 生成；其他位置多用 `Ee()` 转义（`1816-1824`） | 在 QA 中加入“名称含 `<img onerror>`、`A&B`、`"`、换行”的用例：3D 浮层/明细/HUD/Excel/PDF 应显示字面量且不执行；React 实现不要双重转义；把该差异写入安全说明 |
| A-08 | 次要 | 参考材料不入库，验收证据不可复现；计划/QA 报告本身也未跟踪 | `.gitignore:4-6` 忽略 `.scratch/.reference`；`git ls-files docs` 为空、`git status` 显示 `?? docs/`；`.reference/app.deobf.js` 与 `worker.beauty.js` 是本次所有行号证据的来源，但不在 baseline tag 中 | 若可公开，提交 `.reference` 或至少提交 `manifest.sha256` + 生成脚本；把 `docs/refactor-plan.md` 与 QA 报告纳入 git；在计划里写“证据材料版本/哈希” |
| A-09 | 次要 | 清理清单缺少“嵌入 hack/importmap/全局脚本”的精确验证点 | 计划 §2:21/§3.2:46 要删除嵌入父页面 hack、Tailwind CDN、importmap、混淆产物；实际 hack 在 `legacy.html:25-63`（`window.parent.document` 改样式、8 次定时器）、`app.css:27` `html.embedded`；脚本在 `legacy.html:65-75`；`app.deobf.js:1-4` 直接 import three addons | QA-2 增加 grep：`window.parent`、`flattenParentShell`、`html.embedded`、`importmap`、`libs/`、`container-loader`、`cdn.jsdelivr`、`unpkg`、`tailwind.js`；确认 Head 无内联 pre-paint 脚本（移动端 `m-ui` 改由 React 处理，见 R-09） |
| A-10 | 次要 | 反馈/AI 的失败路径与日志未定义 | 计划 §6.4:244 只写“上游 {success:true} → 成功；其余透出 message”；§6.3:231 只写 `{error}` 中文；旧版会 alert/状态文案（`app 4378-4392`、`4088-4096`）；未写服务端日志、超时、上游 5xx 分类 | 明确 400/413/429/502/504 与客户端文案；服务端记录 request id/耗时/上游状态，不记录 key/正文；QA 用 mock 返回 500/超时/非 JSON 验证 |

### 1.6 架构与并行所有权（R）

| 编号 | 严重度 | 标题 | 证据 | 建议修复 |
| --- | --- | --- | --- | --- |
| R-01 | **阻断** | 主线程的校验/重算算法整块未纳入目录、映射与所有权：手动模式、3D 旋转/删除、托盘预览、理论容量、朝向过滤都依赖它 | `app.deobf.js:493-1074`：`q/U/G/V/Y/X`（支撑面积≥0.8、中心支撑、同 SKU、禁散货上托、累计顶承重）、`ae`（SpatialHash）、`le`（重量分布）、`se`（重算+校验+告警）、`K`（整柜重校验）、`Z`（货物输入校验）；`1299-1341 xe`（按运输标志过滤朝向）、`1343-1353 be`（默认朝向）、`229-341 T/R`（托盘层数）、`3185-3413 bt/Lt/vt`（托盘布局/预览）、`810-899 ne`（指定朝向/统一朝向）、`743-808 te`（朝向枚举）；手动 `$e` 是客户端独立实现（`1398-1768`），3D 旋转/删除调用 `K+se`（`2103-2122,2140-2160`）。计划 §4.2 只有 `lib/packing/engine.ts`（worker 移植）、`lib/goods.ts`、`lib/format.ts`；§5 只映射 `k/S/applyHandlingMarks/theoryCapacity`；§8.1 无任何 agent 拥有这些函数 | 新增 `src/lib/packing/validate.ts`（或 engine 导出）：`validateGoodsInput`、`orientations/buildOrientationOptions`、`resolveOrientationLock`、`computeWeightBalance`、`revalidateContainer`、`palletResolveLayers`、`palletLevelLayout`；手动校验与 3D 改箱必须复用同一实现；为其补单测/parity；在 §5 增加映射行与所有权 |
| R-02 | 主要 | 目录/组件划分与耦合度不匹配：`Viewer3D` 把场景、HUD、浮层、拾取、纹理、PDF 截图全塞进一个文件；`PalletPlan/HUD/PickInfo` 未列 | 计划 §4.2:85 写“所有 three.js 逻辑封装于此组件（含建场景/拾取/清理）”；旧版 3D 代码 `app.deobf.js:2000-3183`（约 1180 行）加托盘 SVG/HUD 依赖（`3026-3108,2173-2224`）；PDF 还要用 `ht` + canvas 截图（`4683-4694`） | 拆为 `viewer/useViewerScene.ts`、`viewer/Hud.tsx`、`viewer/PickInfo.tsx`、`viewer/usePicking.ts`、`viewer/capture.ts`；`Viewer3D` 只做组装；把 `PalletPlanSvg` 放 `components/ui` 或 `lib/pallet`，供 GoodsCard 与 PickInfo 共用 |
| R-03 | 主要 | PDF 导出与 Viewer3D 存在反向依赖，`lib/exporters/pdf.ts` 无法独立实现 | 旧版 PDF 逐柜 `ht(i)` 并读 `Ne.domElement`（`app 4683-4694`），还依赖 `preserveDrawingBuffer:true`（`2367`）；计划 §4.2:93 把 PDF 放 `lib/exporters/pdf.ts`，§8.1:285 把 exporters 归 D、viewer 归 C，二者无接口 | 定义 `exporters/pdf.ts` 接收 `captureContainer(index): Promise<HTMLCanvasElement 或 string>` 回调，或改为在 Viewer3D 所在客户端组件中编排导出；在 §8.0 冻结该接口；`renderer` 必须保留 `preserveDrawingBuffer`；QA 验证多柜 PDF 页数与截图 |
| R-04 | 主要 | W2 目录交集为空，但共享纯逻辑/UI 的“所有权”缺失，B/C/D 必然复制或越界 | 共享点：托盘布局/SVG（B 的卡片 + C 的浮层）、`xe/be` 朝向（B 的卡片 + D 的手动表）、`K/se/le` 重算（C 的旋转删除 + D 的手动）、`ie/re` 配色（B 的卡片色点 + C 的 HUD/3D）、xlsx 读写（B 的导入 + D 的导出 + 主线模板）、i18n 字典（B/C/D/E 都要新增 key）、`AiDocButton`（E 的组件要放进 B 的 GoodsToolbar）。计划 §8.1:292 说“只写自己目录 + 共享 UI 由主线提供”，但上述共享逻辑不在 `ui/*` | 在 §8.1 增加“共享库所有权表”：`lib/pallet.ts`、`lib/packing/validate.ts`、`lib/colors.ts`、`lib/xlsx.ts`、`lib/goods.ts`、`lib/i18n` 由 W0/W1 或指定 agent 先交付；组件只 import `lib/` 与 `ui/`；`GoodsToolbar` 预留 slot 由 W3 插入 `AiDocButton` |
| R-05 | 主要 | `store.ts` 在 W0 冻结，但 §4.4 契约不足以支撑 W2/W3；“冻结后再补字段”会破坏并行 | 计划 §8.0:268-272 冻结 store 接口与 action 签名；§4.4 缺 S-01/S-02 所列字段/action；W2 B/C/D/E 都要读写这些状态；§8.1:292 又要求“契约变更先记录” | 把 store 冻结推迟到 W1 末（等 A1/A2 的 engine/字典接口明确），或在 W0 提供 `ui/job/manual/selection` 的扩展位；在 §8.0 列出所有 action 签名（不止 `runAutoCompute`） |
| R-06 | 主要 | i18n 字典的追加协议缺失：A2 W1 交付“全量”，W2/W3 仍会发现新 key（AI 新 UI、错误文案、导出/浮层） | 计划 §8.1:282 A2 在 W1 交付全量字典；W2 B/C/D/E 在 W2 并行，无法等 A2 返工；§8.1:292 禁止跨目录；§8.0 未冻结字典接口 | 约定 `lib/i18n/dictionary.ts` 按模块命名空间可追加、A2 交付所有已知 key + `t()` 缺失 key 的 dev 警告；W2 只允许追加自己命名空间的 key，冲突由主线合并；或每个模块自带 `messages.ts` 汇总 |
| R-07 | 次要 | `ui/*` 组件在 W0 交付物中未列，W2 依赖顺序有风险 | 计划 §8.1:280 W0 交付“page/layout 壳、worker client 接口、README/.env.example”，未提 `components/ui/*`；§8.1:292 说“共享 UI 由主线提供” | W0 明确交付 `ui/SectionCard.tsx`、`ui/HelpPop.tsx`（或至少接口），否则 B/C/D 无法开工 |
| R-08 | 次要 | React 与 CSS 的 DOM 契约未定：`html.m-ui`、`data-m-panel`、`html[lang]`、`is-open/open/is-collapsed/row-selected` 等由谁设置；SSR 首屏闪烁 | `legacy.html:8-14` 在 head 里 pre-paint 设 `m-ui/data-m-panel`；`app.deobf.js:3736-3784` 运行时切换；`app.css:631-684,750-756,874-878` 依赖这些选择器；计划 §6.2:220 只写“保留类名/变量/断点”，§6.2:224 写 `ResizeObserver` | 明确用 `useEffect` 设 `documentElement.classList/dataset` 并在 `layout` 里加 pre-hydration 脚本或 CSS media query 兜底；列出所有由 JS 切换的类名/属性；QA 在移动端首屏截图检查无桌面布局闪烁 |
| R-09 | 次要 | 3D 的程序化资源/性能规则未列，视觉保真工作量和 QA 判据被低估 | 木地板纹理/凹凸（`app 2626-2760`）、墙/门半透材质（`2691-2820`）、`RoomEnvironment`+PMREM（`2373-2386`）、阴影（`2390-2405`）、标签 CanvasTexture（`2278-2357`）、DOOR 牌（`2895-2925`）、>2500 关阴影（`2501`）、标签最多 2500（`2886`）；计划 §5:197 只写“3D（ht、Mt、Be、场景初始化、拾取、层排色）”且 `Mt/Be` 不是 3D | 把上述资源/性能规则写入 §6.2 或 3D 迁移清单；QA 视觉截图固定同一浏览器/GPU，并记录 WebGL renderer 信息；对 12000 件场景加性能上限 |
| R-10 | 次要 | Worker 移植的“零改动”与环境依赖冲突：Worker 内 `currentPalletSpec()` 读 `document`，`window.__clPlanIdx` 全局 | `worker.beauty.js:25-31` 默认参数调用 `document.getElementById`（Worker 无 document，当前只靠调用方总传 spec 才不触发）；`1343,1563` 用 `window.__clPlanIdx` | 机械移植时保留函数但把 DOM 默认参数移除/显式 `throw`，把 `planIndex` 改为 job 字段；在 parity 夹具里提供 `window/self` 垫片并断言无 DOM 访问 |

---

## 2. 功能清单完整性：§3.1 / §5 对照

### 2.1 对照结论

§3.1 的 14 条**标题级覆盖较好**（柜型/选项/货物/导入/自动/结果/3D/手动/导出/反馈/i18n/响应式/深色/AI 均在），但存在三类问题：

1. **描述不实**：PDF（F-01）、混装方案对比（F-02）、“双击定位”（F-16）、“i18n 全量”（F-13）、“alert 语言随 lang”（F-14）。
2. **用户可见交互只写名词、不写行为**：货物联动（F-03）、托盘预览（F-04）、理论容量（F-05）、结果区细节（F-06）、3D HUD/浮层/已选箱（F-07）、手动模式（F-08）、移动端（F-09）、帮助弹层（F-10）、导入/模板/Excel（F-11）、反馈（F-12）。
3. **§5 函数映射有错位**：`3D（ht、Mt、Be…）` 中 `Mt` 是理论容量（`app 3414`）、`Be` 是未装载聚合（`app 1825`），都不是 3D；`AI 区段 3938-4190` 实际从 4015 开始；`worker 1858 行` 实际 1935 行。

### 2.2 逐条差集（按 §3.1 条目）

| §3.1 条目 | 计划表述 | 旧版实际（证据） | 判定 |
| --- | --- | --- | --- |
| 1 柜型/理论容量 | “理论最大容量即时计算” | 首个有效货物、单件口径、纸箱递归/托盘公式、无解文案、350ms 防抖、写回托盘字段（`3414-3670,3697`） | 薄；且 §5 错放 3D |
| 2 高级选项 | 列了 6 项 | 默认值（balance 勾选、order=inside、其余不勾）、手动模式隐藏 5 项 + 理论框、zoneOverlap 仅自动+勾选显示（`body 43-51,74-104,105-136,137-156`；`app 1783-1815`） | 薄 |
| 3 货物录入 | 列了字段与“运行限制联动” | 联动矩阵/禁用态/500ms 防抖/`perPalletManual`/朝向过滤/`palletLayerNote`/AI 按钮（`app 158,197-199,387-485,1299-1353,342-371`） | 缺行为 |
| 4 导入/模板 | “表头中英日多别名、模板下载、清空” | 24 列模板、三语表头、样例行、文件名、全部别名、整体替换、无成功提示、CSV 只导入（`3817-3998`） | 缺细节 |
| 5 自动装载 | 进度/取消/30s/版本/4 顺序/≤3 方案/自动数量 | 单一自动项、前置 Z/柜型校验、进度 done、输入快照保护、控件禁用、移动端切页、planIndex 复位（`1144-1297,709-728,worker 1556,1574,1635`） | 缺行为 + 方案不实 |
| 6 结果 | 列了 8 项 | 共 N 箱 note、无重量列、重量分布首行、>20 自动折叠、未装载 chip、告警前缀、策略行字段（`1883-1978`） | 薄 |
| 7 3D | 列了线框/网格/托盘/配色/层排/浮层/删除旋转/HUD/Orbit | HUD 内容/折叠、浮层内容/约束、旋转条件、删除确认/未装载、相机重置、墙体透明、标签裁剪、>2500 关阴影、preserveDrawingBuffer（`2000-3183`） | 薄 |
| 8 手动 | 列了表格/添加/生成/导入/清空/校验/3D 联动 | 托盘不支持、500ms 自动校验、逐行错误、数量不一致、2000 上限、导入确认/跳过、`manual:true`、导出门控（`1355-1768,4192-4345`） | 缺行为 |
| 9 导出 | “Excel… + 汇总 + 未装载；PDF（jsPDF+autotable）” | Excel 3 sheet + 额外列 + 中文独有重量分布列 + 三语文件名；PDF Canvas 图 + 3D 截图 + 固定中文名（`4398-4733`） | **PDF 不实**；Excel 薄 |
| 10 反馈 | 状态/邮箱/来源/时间 | 固定 name/topic、非法邮箱回退字面量、4900 截断、成功清空、空内容 alert、发送中禁用（`4350-4396`） | 薄 |
| 11 i18n | “全量三语” | Worker/PDF/手动校验/浮层/反馈/AI 中文-only；`<html lang>` 从不设置（`i18n-static 3-5; legacy 3`） | **不实** |
| 12 响应式 | 三栏/页签/操作坞/手势提示 | 计算后自动切页签、操作坞搬移 actionBar、单击明细切 3D、detailHint/表格提示、3D resize、FOUC（`3720-3792,1256-1292,3130-3142; app.css 626-800`） | 薄 |
| 13 深色 | 跟随系统 + CSS 变量 + dark variant | 3D 在配色变化时重建 + 灯光/地面/材质变色（`2261-2271,2405`） | 缺 3D |
| 14 AI | 读单/计算/解读 | 原版被 `labToggle` 关闭、`cl_lab` 记忆、读单 1 图、`window.pdfjsLib` CDN worker、prompt/参数（`4002-4191`）；计划改为启用 | 基本齐，但需明确“原版不可用”的差异属于产品变更 |

---

## 3. 数据契约逐字段对照

### 3.1 `Goods`（计划 §4.3:114-130）

| 字段 | 计划 | 实际 | 结论 |
| --- | --- | --- | --- |
| `l/w/h/palletL/palletW/palletH` | 录入单位，入 Worker 前换算 mm | 输入即写回 mm（`app 439-455`），显示时 cm 再换算（`56-70`） | **计划注释错误** |
| `weight` | kg | Goods 是 kg；`PackedItem.weight` 是克（`worker 129-143,145-233,652-684`） | 未区分 |
| `qty` | `'' \| number`，0=自动 | Worker 要求 `Number.isSafeInteger`，且**只能一个**自动项（`worker 1574`） | 缺约束 |
| `palletPerLayer/palletLayers/perPallet` | 有 | `palletPerLayer` 会被 clamp；`perPalletManual` 控制“每托总数可改”；`palletResolvedLayers`/`palletLayerNote` 回写 | 缺 3 字段 |
| `palletFace` | 有 | 有；导入不设置（模板无列） | 基本 OK |
| `weight/palletWeight/palletMaxLoad` | 有 | 有；托盘件重 = `件数×单重克 + 托盘自重克`（`worker 180`） | 缺单位 |
| `allowRotate/thisWayUp/doNotStack/doNotRoll/noSideLay/noStand/sideTopOnly` | 有 | 有；`S()` 派生 `allowSide/allowSideTop/allowSideW/allowStandL/stackable`（`app 81-116`；`worker 16-23`） | 缺派生字段 |
| `priority/group/maxTopWeight/maxLayers` | 有 | 有；`priority` 可被导入为任意数字；`maxTopWeight` kg→克 | 类型过窄/单位 |
| `orientation` | 6+auto | 有；`doNotRoll` 强制 auto；导入 sanitize；`lockedOrientation` 由 Worker 写回 | 缺 `lockedOrientation` |
| `id/name/isPallet` | 有 | 有 | OK |

### 3.2 `PackedItem`（计划 §4.3:147-148）

实际字段（`worker 145-233,347-353,686-870,913-1240,1243-1445`；`app 1953-1955,2173-2224,2940-2980,4414-4425`）：

```
refId, name, L, W, H, x, y, z, count, weight(克), priority, group, isPallet,
colorKey, palletH, goodsH, faceLock, palletL, palletW, overhangL, overhangW,
stackable, maxTopWeight(克), maxLayers, allowRotate, allowSide, allowSideW,
allowStandL, allowSideTop, lockedOrientation, allowedOrientations, baseStackable,
sideTopDims, sideTop, loadAbove, stackDepth, _zone, _zoneIdx
```

计划缺 `refId/colorKey/palletH/goodsH/faceLock/palletL/palletW/overhang*/stackable/maxTopWeight/maxLayers/allow*/lockedOrientation/allowedOrientations/baseStackable/sideTopDims/loadAbove/stackDepth/_zone`，这些被 3D（`colorKey/palletH/goodsH`）、明细（`count/group/sideTop/isPallet`）、导出（`stackable/allowRotate/sideTop`、单重=`weight/count`）、浮层（`refId/allowRotate/faceLock`）直接读取。

### 3.3 `ContainerResult` / `PackingResult`

| 字段 | 计划 | 实际 | 结论 |
| --- | --- | --- | --- |
| `containers[].items/usedWeight/usedVol/loadRate/warnings/spec/index` | 有 | 有；`usedWeight` 克、`usedVol` mm³、`loadRate=usedVol/interiorVol` | 单位未注 |
| `containers[].gap/interiorVol/maxLoad` | 缺 | 有（`worker 652-684,913-1242`） | 缺 |
| `weightBalance` | `{...}` | `{lengthRatio,widthRatio,innerWeight,doorWeight,leftWeight,rightWeight,cg{x,y,z}}`（`worker 619-651`） | 缺子字段 |
| `unplaced` | `{name,count,reason}[]` | 完整 item + `reason`（含 `refId/weight/L/W/H`；删除操作推入的还带 x/y/z）（`worker 1189-1200,1360-1378`；`app 2145-2150`） | 形状错误 |
| `orderComparison` | `{...}[]` | `{order,containers,unplaced,loadRate,balance}[]`（`worker 1592-1602`） | 缺字段 |
| `_plans` | `{desc,total,loadRate}[]` | 同；`desc` 三语（`worker 1323,1437`） | OK，但仅单规格 |
| `_planSel` | 有 | 有（`worker 1442`） | OK |
| `wonOrder/autoFilled/budgetExhausted/rejectedOrders` | 有 | 有（`worker 1600-1633`） | OK |
| `manual` | 缺 | 手动结果 `manual:true`（`app 1705`），导入自动结果时用它排除（`4305`） | 缺 |
| `PackingResult.gap/interiorVol/maxLoad/spec` | 有 | 有 | OK |

### 3.4 Worker 协议

| 消息 | 计划 | 实际 | 结论 |
| --- | --- | --- | --- |
| ready | `{type,version}` | 有（`worker 1933-1935`） | OK |
| job | `PackingJob` | 含 `goods` 深拷贝、`spec`、`gap`、`order`、`sameSkuStackOnly`、`uniformOrientation`、`lang`、`planIndex`、`timeBudgetMs`（`app 1187-1197`） | OK，但需写快照语义 |
| progress | `auto 或 packing` | 还有 `done`（`worker 1635`） | 缺 done |
| result | `{goods,result}` | 有；`goods` 必须回写主线程（`app 1260`） | 计划未写回写 |
| error | `{message}` | 还有 `code`（`worker 1922-1931`） | 缺 code |

### 3.5 单位汇总（建议写入 types）

- `Goods.l/w/h/pallet*`：mm；`Goods.weight/palletWeight/palletMaxLoad/maxTopWeight`：kg；`Goods.maxLayers`：层。
- `ContainerSpec.maxLoad`：**克**（旧版 `A()`）；`l/w/h/door*`：mm。
- `PackedItem.weight/maxTopWeight/usedWeight`：**克**；`L/W/H/x/y/z/usedVol`：mm/mm³；`count`：件/托内箱数。
- `ContainerResult.loadRate`：0..1；`Summary 综合装载率` 用 `ΣusedVol/(interiorVol×柜数)`（`app 1896`）。
- 导出 `WeightKg`：`F(weight)/count`（件均，克→kg，3 位小数）（`app 4414`）；汇总 `O(usedWeight)`（0 位）（`app 4473`）。

---

## 4. QA 章程可测性审查

### 4.1 QA-1 功能等价

**可独立执行的部分**：引擎重跑 `npm test`、浏览器双端、导出、手动、i18n、移动端、反馈、AI、双模式——方向正确，chrome-devtools MCP 具备 `upload_file/evaluate_script/take_screenshot/resize_page/emulate/handle_dialog/list_network_requests/take_heapsnapshot`，工具面足够。

**不可执行/不客观的点**：

1. 场景 2 依赖不存在的“混装方案切换”（F-02）。**阻断**。
2. 场景 6 的 PDF “行列值”不可读（PDF 是图片，F-01）。**阻断**。
3. “逐字段一致”没有 golden：旧版结果应由脚本预先落盘（`tests/fixtures/expected/*.json`），QA 只做对比；否则“重跑一次旧版”受时间预算/机器影响（Q-01）。
4. 截图无固定视口/DPR/字体/阈值；3D WebGL 同机也可能有像素差；需要 `--force-device-scale-factor=1`、固定窗口、`emulate` 深色、禁用动画、等待 `requestAnimationFrame` 稳定、像素阈值（建议结构差异 0，颜色差 ≤2%）。
5. Excel 对比应“解析后比较”而非二进制；PDF 应“逐页渲染后像素 diff + 页数”；否则不可判定。
6. i18n “主要文案全覆盖”无清单；旧版本身中文-only 区域必须豁免（F-13）。
7. 场景 10 “真实提交一次空内容”与空内容 alert 矛盾（F-12）；应只用 mock。
8. 场景 11 需要固定 mock 网关契约（请求/响应样例）与文字版 PDF 夹具；计划未给。
9. QA-1 只读与“补充 ≥5 场景”冲突（Q-08）。
10. 双端对照需要旧版静态服务与新版 dev/prod 同时跑；计划未给端口/进程管理（Q-07）。

### 4.2 QA-2 架构与代码质量

**可独立执行的部分**：结构、清理、依赖、SSR、dispose、构建——方向正确。

**需要补充/修正**：

1. “无未用库”与 `jspdf-autotable` 冲突（Q-04）；先删依赖或说明用途。
2. “无硬编码中文残留”与保真冲突；改为“新增 UI 无硬编码；旧版中文-only 清单豁免”。
3. “无 CDN 引用”需区分客户端 bundle 与 server 上游；给出允许清单（`api.neutemu.com` 仅服务端）。
4. 安全：除“密钥不进 bundle”外，必须测 AI 路由的匿名调用/限流/URL 图片/超大 body/GET 405/上游 5xx；反馈路由的 Origin/频率/空内容。
5. 内存：明确方法（连续 10 次计算+切柜+旋转删除，`take_heapsnapshot` 对比、`renderer.info.memory`、监听器数量）；仅写“dispose”不可判定。
6. SSR：检查 `useSearchParams` 的 Suspense、`window/document` 无顶层访问、`html lang` effect 不导致 hydration mismatch。
7. 构建：`npm ci` 干净安装、`npm run lint`、`npx tsc --noEmit`、`npm test`、`npm run build`、`npm start` 冒烟；`next dev` 与 prod 各一轮；检查 worker/pdfjs worker chunk。
8. 清理：`git ls-files` 允许清单；`git grep -nE 'container-loader|serve\\.(ps1|py)|使用说明|libs/|importmap|cdn\\.jsdelivr|unpkg|tailwind\\.js|flattenParentShell|html\\.embedded|window\\.parent'`；`git check-ignore .reference .scratch`；`git cat-file -e baseline^{commit}`。
9. `.env` 忽略检查（A-03）与 `.env.example` 无真实密钥。
10. `?lang=xx` 回退、`html lang` 新行为、移动端首屏无 FOUC。
11. 边界：200 货物、12000 件、2000 手动箱、50 AI 种、20 PDF 页、4 图、4900 反馈、20MB 请求。
12. 转义：货物名含 HTML/引号/换行在 3D 浮层/明细/HUD/Excel/PDF 的字面量显示（A-07）。
13. 颜色：`ie(name)` vs `ie(id)` 的 HUD/3D 色点一致性——旧版可能不一致（`app 1075-1081` 与 `3046`），迁移需决定保真或修复并记录。
14. 导出文件名/模板表头/sheet 名逐字校验（F-11）。

### 4.3 验收标准漏洞

| §9 条目 | 漏洞 | 补充 |
| --- | --- | --- |
| 1 lint/tsc/test/build | 缺 `npm start` 冒烟、dev 模式、干净 `npm ci`、worker chunk | 加 4 条命令与产物检查 |
| 2 QA 场景全过 | 场景本身不可执行（Q-03） | 先修场景再验收 |
| 3 parity 100% | timeBudget 不可极大（Q-01）；忽略字段未列 | 限定小场景 + 断言非 budgetExhausted + 明确忽略 `_tag/hash/points/pointSet/supportLinks` 等 |
| 4 视觉一致 | 无阈值/视口/字体；`<html lang>` 会改变 en/ja（F-13） | 写协议 + 允许差异清单 + 基线截图 |
| 5 AI mock 可用 | mock 契约未定义；未配置降级 | 给 mock 脚本/响应样例；测未配置按钮提示 |
| 6 无遗留/CDN | 无验证方法；`.reference/.scratch` 未提；docs 未跟踪 | 给命令 + `git ls-files` 允许清单 + `git check-ignore` |

### 4.4 修复-复核循环

现状只有一句话，建议补：

- 缺陷台账：ID/严重度/文件:行/复现/证据/状态（open/fixed/verified/reopened）。
- 修复门禁：阻断/主要必须修；次要由主线书面裁定；每个阻断修复必须新增 parity 或 QA 场景。
- 复核范围：原缺陷 + 触及模块的直接回归 +（引擎改动时）全量 parity + `npm test/build`。
- 退出判据：原缺陷全部 verified；无新增阻断/主要；构建/测试全绿；计划“决策变更”已更新。
- 争议裁决：主线书面记录，QA 可保留意见；不得以“重跑通过”掩盖差异（需解释）。
- 最大轮次：建议 3 轮；超过则回到设计评审。
- 删除 legacy 的门禁：复核结论落盘 + `baseline` tag 可 `git cat-file -e` + `git worktree` 旧版仍可启动。

---

## 5. 安全与清理结论

| 问题 | 结论 | 依据 |
| --- | --- | --- |
| 反馈代理默认 publishable key | **可接受，但需收口**：旧版本就把 key 硬编码在客户端（`app 4365-4374`），移到服务端是改进；但 key 已在 git 历史，且新代理无频控，可被匿名刷 contact 接口 | A-04 |
| AI 代理 SSRF/大小限制 | **不足**：`images` 可传任意字符串，上游会代取 URL；无 auth/rate limit；20MB/4 图未定义单图上限；180s 与 Vercel 默认时长冲突；客户端 240s 与服务端 180s 不一致 | A-01/A-02 |
| xlsx tarball | **部分处理**：锁 0.20.3 + lockfile 方向正确；但 `exceljs` 自动回退会改变解析/导出，等于换实现；升级本身需重测 | A-05 |
| 清理 | **方向正确**：删 `legacy.html/worker/libs/serve/使用说明`、移除 `flattenParentShell`/importmap/Tailwind CDN；但 `.gitignore` 未忽略 `.env`，`.reference/.scratch`/计划/QA 报告未入库，证据不可复现 | A-03/A-08/A-09 |
| 密钥泄漏 | 计划要求客户端 bundle grep；需补 server 源码/日志/`.next` 全量 grep，且确认 `AI_API_KEY` 不出现在 RSC payload | A-01/A-04 |
| 供应链 | `next@latest`/`three`/`jspdf`/`pdfjs` 未锁版本，无法复现视觉/算法；`jspdf-autotable` 是未用依赖 | A-06/Q-04 |

---

## 6. 架构合理性与并行所有权

### 6.1 目录/组件评估

| 计划项 | 评估 | 建议 |
| --- | --- | --- |
| `packing/engine.ts` 单文件机械移植 | 方向对；但只覆盖 Worker，漏掉主线程 600+ 行校验/重算（R-01） | 拆 `engine.ts`（装箱）+ `validate.ts`（K/se/le/支持）+ `orientation.ts`（te/ne/xe）+ `pallet.ts`（T/bt/Lt/vt）+ `theory.ts`；全部可被 Worker 与主线程复用 |
| `GoodsCard/PalletSettings/HandlingMarks/OrientationSelect` | 拆分合理；但联动逻辑分散会重复 | 用 `goodsReducer` 集中状态迁移；`PalletSettings` 只渲染 `PalletPlanSvg`；`OrientationSelect` 调 `buildOrientationOptions` |
| `Viewer3D.tsx` 全包 | 过大（旧版 3D 约 1180 行 + HUD/浮层/预览/截图），且与 PDF 反向依赖 | 拆 `useViewerScene/usePicking/Hud/PickInfo/capture`；定义 `captureContainer` 接口给 PDF |
| `results/*` | 合理；但 `StrategyBox` 需精确字段/点击重算语义 | 明确 `orderComparison`/`_plans` 字段与点击行为 |
| `manual/ManualPanel` | 合理；但依赖 `validate.ts`/`orientation`/`lastAuto` | 把客户端校验抽到 `lib/packing/validate.ts`，组件只渲染 |
| `lib/i18n` | 合理；但“全量一次性交付”与 W2 并行冲突 | 按模块命名空间可追加 + 缺失 key 警告 |
| `store.ts` | 单 store 合理；但冻结过早/字段不足 | 见 R-05；先补 action 签名 |

### 6.2 W2 所有权冲突矩阵

目录层面 B/C/D/E **无交集**，因此“只写自己目录”可执行；真正的冲突在 `lib/` 与跨目录组件：

| 共享能力 | 使用方 | 计划归属 | 冲突 |
| --- | --- | --- | --- |
| 托盘层数/布局/SVG/描述 | B（卡片）、C（拾取浮层） | 无（`PalletSettings` 在 B，但 C 不能 import B） | C 需复制或越界 |
| 朝向枚举/过滤/默认 | B（卡片）、D（手动表） | 无（`engine` 只有 Worker 版） | 需 `lib/packing/orientation.ts` |
| 整柜重校验/重量分布 | C（旋转删除）、D（手动） | 无（`K/se/le` 未映射） | 需 `lib/packing/validate.ts` |
| SKU 颜色映射 | B（卡片色点）、C（3D/HUD） | 无 | 需 `lib/colors.ts`；否则 HUD 与 3D 颜色不一致 |
| xlsx 读写 | B（导入/模板）、D（导出） | `lib/importers/*` 与 `lib/exporters/*` 各自 | 需 `lib/xlsx.ts` 统一 |
| AI 读单按钮 | B（GoodsToolbar） | E（`lab/AiDocButton`） | 需 B 预留 slot 或 W3 组装；不能 B import E |
| i18n key | B/C/D/E | A2 全量 | W2 无法追加；需协议 |
| PDF 截图 | D（exporters） | C（Viewer3D） | 需 `captureContainer` 接口 |
| HUD/PickInfo | C | 未列（`viewer/*` 只写 Viewer3D） | 需加组件所有权 |

### 6.3 W0 冻结风险

- `types.ts/store.ts/format.ts/goods.ts/globals.css` 在 W0 冻结，但 §4.3/§4.4 明显不足以支撑 W2（D-02/S-01/S-02）。W2 只能“越界改契约”或“复制逻辑”，与 §8.1:292 冲突。
- 建议：W0 冻结“字段命名/单位/模块边界”，W1 末冻结 store action 签名；W2 允许在 `lib/` 指定共享模块追加（需主线合并）。

---

## 7. 阻断项汇总与放行条件

### 7.1 阻断清单（7）

| 编号 | 标题 | 一句话后果 |
| --- | --- | --- |
| F-01 | PDF = Canvas 图片页 + 3D 快照，不是 autotable | 按计划实现，PDF 版式/内容/文件名全错，QA 场景 6 不可通过 |
| F-02 | `_plans` 仅同规格网格备选，不是“混装方案” | 不同规格三 SKU/含托盘场景无方案可切；实现“混装方案”会破坏算法等价 |
| D-01 | 重量/尺寸单位契约缺失（克 vs kg；mm 入库） | 10×/1000× 错误，汇总/导出/限重全错 |
| D-02 | `Goods/PackedItem` 字段严重不全 | 3D/浮层/明细/导出/托盘无法按冻结契约实现 |
| R-01 | 主线程校验/重算 600+ 行未纳入架构 | 手动模式、3D 改箱、托盘预览、理论容量要么缺失要么复制漂移 |
| Q-01 | parity “极大 timeBudget”不可实现（25s clamp + 硬截止） | 阻断级等价性门槛无法稳定执行 |
| A-01 | AI 代理匿名开放 + 任意 image URL | 上线即可能被刷额度/SSRF；需鉴权/限流/URL 校验 |

### 7.2 放行条件（建议）

1. 上述 7 项在计划中修复并复审通过。
2. 主要项至少修复影响“等价性/安全/验收可执行性”的部分（建议全部）。
3. 重新生成 §4.3/§4.4 契约，补 `validate.ts/orientation.ts/pallet.ts/colors.ts/xlsx.ts` 的所有权。
4. 重写 QA-1 场景 2/6/10，补 golden/截图阈值/PDF 比较方法。
5. `.env` 忽略、AI/反馈鉴权限流、依赖锁版本落地。
6. 在全量 parity（小场景、非 budgetExhausted）与双模式构建通过后，才允许删除 legacy。

---

## 8. 建议补充的可执行检查项（可直接并入 §8.2/§9）

### 8.1 构建与清理

```bash
npm ci
npm run lint
npx tsc --noEmit
npm test
npm run build
npm start   # 冒烟：打开 /?lang=zh-CN 计算一次
git ls-files                       # 人工对照允许清单
git grep -nE 'container-loader|serve\.(ps1|py)|使用说明|libs/|importmap|cdn\.jsdelivr|unpkg|tailwind\.js|flattenParentShell|html\.embedded|window\.parent' -- ':!docs'
git check-ignore .reference .scratch
git cat-file -e baseline^{commit}
git ls-files | grep -E '^\.env' && exit 1 || true
```

### 8.2 引擎/契约

- `tests/packing/fixtures/*.json`：≥20 固定场景 + 60 fuzz（固定 seed）；每个场景 `timeBudgetMs=20000`，断言 `!budgetExhausted`；深比较 `result` 与 `result.goods`；忽略字段白名单 `_tag`（其他内部字段应在 result 中不存在）。
- 单位测试：`1000×800×600 cm` 与 `mm` 输入得到同一 job；`cm maxLoad=28.69` → `28690 kg` → 克；导出单重 `20.000`。
- 自动数量：两个 qty 空 → 报错“每次只能有一个…”；单件上限 12000。
- 手动：金额/尺寸/门/支撑/层数/同类/禁散货/逐行错误/数量不一致/导入确认/2000 上限。
- 3D 改箱：旋转后 `orderComparison` 清空、`_plans` 删除、未装载增加“手动从装载方案移除”、导出内容更新。
- 方案：单 SKU 出现 ≤3 行；点击行后 Worker 重算、`_planSel` 正确；混装/托盘无 `_plans`。
- 理论容量：首个有效货物、纸箱/托盘、无解文案、uniformOrientation 影响、不写回 store（或明确写回）。

### 8.3 浏览器（QA-1）

- 固定 `1440×900` 与 `375×812`、DPR=1、同一 Chrome；`emulate` 深色；`upload_file` 上传 xlsx/csv/pdf/png；`handle_dialog` 接受/取消 alert；`list_network_requests` 断言无 CDN。
- 场景增加：`?lang=en`/`ja`/`xx`、`html lang`、移动端首屏无 FOUC、计算中改货物/取消、重复点击“开始计算”、超时/版本不匹配（mock worker）、空结果（全未装载）、明细折叠残留、手动清空后导出禁用。
- 截图：桌面/移动/深色/三语各一组；与基线 diff；记录 WebGL renderer。

### 8.4 安全（QA-2）

- `grep -R 'AI_API_KEY\|pk_\|AI_BASE_URL' .next src`；确认只出现在服务端/构建外。
- `POST /api/ai/chat`：无 body、超大 body、5 图、`http://` 图、非 data URL、GET、上游 500/超时；预期 4xx/5xx 与中文错误；匿名频率 → 429（若加限流）。
- `POST /api/feedback`：空 text、超长、非法邮箱、mock 上游 success/failure；断言请求体字段与 4900 截断。
- 货物名 XSS/转义：`<img onerror=alert(1)>`、`A&B`、`"`、换行；在 3D 浮层/明细/HUD/Excel/PDF/AI 结果中显示字面量。
- `.env` 未被跟踪；`.env.example` 无真实密钥。

### 8.5 修复复核

- 缺陷台账字段：`ID/严重度/文件:行/复现/证据/状态/复核人`。
- 复核 agent 必须重跑：原缺陷步骤 + 触及模块回归 + `npm test`/`build`；引擎改动必须全量 parity。
- 退出：0 阻断、0 主要未关闭；所有关闭项有证据；计划决策变更已记录。

---

## 9. 结论

计划的**架构方向（App Router + TS + zustand + Worker 移植 + 双模式 QA）是合理的**，且 §3.1 标题级功能覆盖较全；但当前版本还不能作为多 agent 并行施工的冻结基线：

- 三处“按计划实现必然不等价”：PDF（F-01）、方案对比（F-02）、单位（D-01）；
- 两处“按计划实现做不出来”：字段契约（D-02）、主线程校验（R-01）；
- 一处“无法验收”：parity 时间口径（Q-01）；
- 一处“上线即风险”：AI 代理（A-01）。

建议主线先完成 §7.2 的 7 项阻断修复，并把 `validate/orientation/pallet/colors/xlsx` 等共享模块与 `store` action 补进 §4.2/§4.4/§8.1，再启动 W2。QA-1/QA-2 的章程在补上 golden/阈值/场景修正/并行隔离后可以独立执行。

---

## 附录 A：本报告引用的关键源码索引

| 主题 | 证据 |
| --- | --- |
| 柜型预设 | `app.deobf.js:8-41` |
| `v/M/$/S/k/E/B` 货物工厂/卡片 | `app.deobf.js:56-205` |
| 单位/数量/重量工具 `N/C/A/F/O` | `app.deobf.js:372-386` |
| 货物卡片联动 | `app.deobf.js:387-485` |
| 主线程支撑校验 `q/U/G/V/Y/X` | `app.deobf.js:503-617` |
| `K` 整柜校验 / `Z` 输入校验 | `app.deobf.js:632-728` |
| `te` 朝向枚举 / `ne` 锁定/统一朝向 | `app.deobf.js:743-899` |
| `ae` SpatialHash / `le` 重量分布 / `se` 重算 | `app.deobf.js:900-1074` |
| `ge/fe/ye` 计算编排 | `app.deobf.js:1105-1297` |
| 输入快照保护 | `app.deobf.js:1256-1259` |
| 手动 `Le/ve/Me/$e` | `app.deobf.js:1355-1768` |
| 结果 `Be/Ie/Pe/Te/He/Re` | `app.deobf.js:1825-1978` |
| 3D 旋转/删除/浮层 | `app.deobf.js:2097-2224` |
| 3D 场景/HUD/拾取 | `app.deobf.js:2358-3183` |
| 托盘 `bt/Lt/vt` | `app.deobf.js:3185-3413` |
| 理论容量 `Mt/St` | `app.deobf.js:3414-3699` |
| 移动端 `Pt/Rt/Ht` | `app.deobf.js:3720-3792` |
| 模板/导入 | `app.deobf.js:3817-3998` |
| AI | `app.deobf.js:4002-4191` |
| 手动工具条 | `app.deobf.js:4192-4345` |
| 反馈 | `app.deobf.js:4350-4396` |
| Excel 导出 | `app.deobf.js:4398-4529` |
| PDF 导出 | `app.deobf.js:4531-4733` |
| Worker 常量/版本 | `worker.beauty.js:7-14` |
| `applyHandlingMarks`/托盘/`buildItems` | `worker.beauty.js:16-233` |
| 支撑/校验/最终化 | `worker.beauty.js:241-708` |
| `pack/packUniformGrid` | `worker.beauty.js:913-1445` |
| `runPackingJob` | `worker.beauty.js:1546-1645` |
| `theoryCapacity/palletLevelLayout` | `worker.beauty.js:1647-1914` |
| Worker 协议 | `worker.beauty.js:1915-1935` |
| 移动端 CSS | `app.css:626-800` |
| 桌面 lang CSS | `app.css:874-878` |
| i18n-static（无 html lang） | `i18n-static.js:3-5,246` |
| 嵌入 hack | `legacy.html:3,8-63` |
| 脚本/importmap | `legacy.html:65-75` |
| `.gitignore` 无 `.env` | `.gitignore:1-7` |

## 附录 B：建议的“功能验收清单”最小集

1. 默认 40HQ + 单纸箱 1000×800×600、qty 空 → 自动数量、汇总 8 项、明细重量分布、告警。
2. 三 SKU 混装 → 四顺序对比、柜页签、未装载 chip、双击选中/浮层。
3. 单 SKU 同尺寸 → `_plans` ≤3、点击切换（Worker 重算）、`_planSel` 高亮。
4. 托盘 1200×1000×150、每层/每托/层数/进叉方向 → 卡片预览 SVG、理论容量、3D 托盘底座+货。
5. 运输标记全矩阵 → 禁用/勾选联动、朝向过滤、禁翻滚锁定。
6. 手动：托盘拒绝、越界/重叠/支撑/层数/同类/禁散货、逐行错误、数量不一致、导入自动结果（跳过托盘）、2000 上限。
7. 3D：旋转成功/失败 alert、删除 confirm+未装载、方案对比清空、相机重置、HUD 折叠、墙体透明、标签裁剪。
8. 导出：Excel 三 sheet/列/单重/汇总/未装载/文件名；PDF 页数/3D 截图/中文文案/文件名。
9. 反馈：mock success/failure、空内容 alert、非法邮箱回退、4900 截断、成功清空。
10. AI：未配置提示、mock 读单（txt/图片/pdf）、计算、解读、50 种上限、替换货物提示。
11. i18n：en/ja 全页、`<html lang>`、中文-only 豁免项、移动端/深色截图。
12. 移动端 375×812：三页签、操作坞、单击明细定位、首屏无 FOUC、3D resize。
13. 计算中：取消、30s 超时、版本不匹配、输入快照保护、按钮禁用/恢复。
14. 清理：无 legacy/CDN/importmap；`.env` 未跟踪；baseline 可回溯。
