# 装柜计算器 Next.js 重构计划 v2 · 第二轮独立 QA 复核

> 复核对象：`docs/refactor-plan.md` v2（commit `0c59977`，2026-12-04）。
> 对照材料：`docs/qa-plan-report-architecture.md`（7 阻断/36 主要/13 次要）、`docs/qa-plan-report-feasibility.md`（技术实测）、`.scratch/app-scaffold/docs/contracts.md`、`.scratch/app-scaffold/src/lib/**` 冻结契约、`.reference/` 行为准绳。
> 复核方式：只读。未修改任何产品代码或计划文本；仅新建本报告。复核快照时间 **2026-12-04 10:12**（复核期间 W1/A1/A2 正在向脚手架写入 `packing/engine.ts|worker.ts|validate.ts|orientation.ts|theory.ts|pallet.ts|units.ts`、`i18n/modules/*`、`docs/i18n-scope.md` 等文件；本报告只对其中与计划/冻结契约直接冲突的点做抽查，不作为 W1 验收结论）。
> 结论：**原 7 项阻断均已在计划 v2 中闭环，0 项阻断未闭环**；但仍存在若干主要级契约/实现偏差与会话级不一致（尤其 `goods.ts` 归一化、`types.ts` 可空类型、`compute.ts` planIdx、导出计算中禁用、`README`/`lab.ts` 旧文案、W2 的 ui 组件所有权）。按“0 阻断”口径可放行 W2，但建议先修下列主要项并补齐 W1 退出物。

---

## 0. 复核清单与判定口径

- “已闭环”：第一轮缺陷点在实际计划条款/冻结契约中已有明确、可执行且与旧版准绳一致的修复，无明显反向冲突。
- “部分”：核心叙述已修，但仍有一处可直接导致实现/验收偏差的残留（列“仍未闭环”）。
- “新引入”：v2 或脚手架中新增的、第一轮报告未覆盖的矛盾；不改变原 7 阻断的结论，但需在 W5 前修正。
- 严重度沿用第一轮：阻断/主要/次要。本报告**未发现新的阻断级计划缺陷**；`goods.ts` 归一化等按“主要（高优）”处理，原因见 §3。

---

## 1. 逐项复核表（对应任务清单 1–8）

### 1.1 F-01 PDF：Canvas 手绘页 + 逐柜 3D 截图

| 复核点 | 结论 | 证据 |
| --- | --- | --- |
| §2/§3.1(11)/§5/§6 已改为 Canvas+3D 截图 | 已闭环 | 计划 §2:21「Canvas 手绘页面 + 逐柜 3D 截图 addImage」；§3.1(11):42「Canvas 1140×1662/页…逐柜 3D 截图贴页…A4（190×277mm）…固定文件名『装柜作业指引.pdf』…中文文案」；§5:139 `PDF（Canvas+3D 截图）→ exporters/pdf.ts（经 viewerCapture）`；§6.2:159 `registerViewerCapture({captureContainer})` |
| 删除 jspdf-autotable | 已闭环 | 计划 §4.1:60「不引入 `jspdf-autotable`」；`package.json` 无该依赖；`.scratch/app-scaffold/package.json` 仅 `jspdf@2.5.1` |
| captureContainer 接口与 preserveDrawingBuffer | 已闭环 | `src/lib/viewerCapture.ts:6-9` 定义 `captureContainer(index): string \| null` 与注册/获取；计划 §3.1(8):39 / §6.2:159 明确 `preserveDrawingBuffer:true`；旧版 `app.deobf.js:4683-4694,4730,4732` 对应 |
| 旧版 PDF 内容完整性 | 部分（次要） | 旧 PDF 还含「未装载清单」`app:4700-4709` 与「仓库作业说明」6 条 `app:4711-4729`；计划 §3.1(11):42 只列「标题/汇总/明细/告警」，QA 场景 8（§9.1:256）也未断言这两块。建议补入计划与 QA 断言 |

**结论：F-01 核心阻断已闭环。** 仅 PDF 版块清单有遗漏（次要），不会使“Canvas+3D 截图”路线回退。

### 1.2 F-02 `_plans` 语义、UI 文案、QA 场景拆分

| 复核点 | 结论 | 证据 |
| --- | --- | --- |
| `_plans` 语义 | 已闭环（核心） | 计划 §2:22「`_plans` 仅同规格非托盘货物的网格排布备选（≤3，点击触发 Worker 重算）」；§3.2:51「不实现『混装方案对比』」；旧 Worker `packUniformGrid` 条件 `worker.beauty.js:967-977`（同尺寸/同 allow*/weight/maxTopWeight/maxLayers/stackable/priority/group 且非 zonePacking） |
| QA 场景拆分 | 已闭环 | §9.1 场景 2:250「混装三 SKU…无 `_plans`——断言不出现方案行」；场景 3:251「单规格同尺寸多 SKU…`_plans` ≤3…点击方案行→Worker 重算→`_planSel`」 |
| UI 文案保留 | 部分（次要，见 §3） | 旧版标题 `results.planTitle` 仍为「混装方案对比（点击切换）」（`i18n/modules/results.ts:34-35`）；计划 §2「UI 文案保持原样」与「不实现混装方案」并存，且 `README.md:3`、`layout.tsx:6` 把「混装方案对比」写成功能卖点；建议在 §2/场景 3 明示“旧标题保留，仅同规格网格备选”，并修 README/metadata |
| 触发条件精度 | 部分（次要） | 计划只说「同规格非托盘」，未写 `!zonePacking` 与 11 字段全等（`worker:967-977`）；场景 3 只写“单规格同尺寸多 SKU（不同 name）”，未说明其余字段必须相同。建议在 §2/场景 3 补全等条件 |

**结论：F-02 核心阻断已闭环（不再要求混装方案、QA 已拆）。** 残留是文案与触发条件精度（次要）。

### 1.3 D-01 / D-02：单位契约与字段覆盖

| 复核点 | 结论 | 证据 |
| --- | --- | --- |
| 单位契约（D-01） | 已闭环（契约本体） | 计划 §4.3:114 明确：store 尺寸恒 mm；`Goods.weight/palletWeight/palletMaxLoad/maxTopWeight` kg；`ContainerSpec.maxLoad`、`PackedItem.weight/maxTopWeight`、`usedWeight/innerWeight/...` 克；`usedVol` mm³；`loadRate` 0..1；主线程构造 job 仅 `maxLoad` 做 kg→克。`types.ts:8-9,22,42,44,57,82,114,127,141,165,180,189,226` 与 `compute.ts:48,92` 一致 |
| 字段覆盖（D-02） | 已闭环（字段齐全） | `types.ts:12-72` 已含 `palletResolvedLayers/perPalletManual/palletLayerNote/allowSide/allowSideTop/allowSideW/allowStandL/stackable/lockedOrientation`；`PackedItem`（:117-159）已含旧 Worker `buildItems` 全部实际字段（含 `refId/colorKey/palletH/goodsH/faceLock/palletL/W/overhangL/W/maxTopWeight/maxLayers/allowedOrientations/baseStackable/sideTopDims/sideTop/loadAbove/stackDepth/_zone/_zoneIdx`） |
| 与旧 Worker 单位对照 | 已闭环（有 1 处摘要错误） | `worker.beauty.js:129-143,180,198,214-227,652-684` 与 types 一致；但计划 §2:24 仍写「ContainerSpec.maxLoad 及**所有 Worker 输入输出重量**为克」，与 §4.3/`compute.ts` 的「Goods.weight 为 kg、仅 maxLoad 转克」相反；详见 §3 新问题 N-01 |
| 类型精度 | 部分（主要，见 §3） | `types.ts:71,149` `lockedOrientation` 写成 `string`，实际 Worker 写入的是 `[L,W,H]` 数字数组（`worker.beauty.js:1571,224`；A1 已在 `orientation.ts:78` 用 `unknown` 绕开）；`types.ts:152` `sideTopDims` 未含 `null`（Worker `worker:226` 明确写 `null`）；`types.ts:192` `weightBalance` 未含 `null`（旧 Worker 无重量时返回 `null`，`worker:619-684`） |

**结论：D-01/D-02 阻断点已闭环（单位表/字段齐全）。** 但有 1 处计划摘要反向表述与 3 处可空/数组类型错误，需主线在 W2 使用前修 `types.ts`（只影响类型精度与 W1 的 cast，不代表阻断未闭环）。

### 1.4 R-01：主线程校验/重算模块与所有权

| 复核点 | 结论 | 证据 |
| --- | --- | --- |
| 模块落到 §4.2 | 已闭环 | §4.2:84-91 列出 `packing/validate.ts / orientation.ts / theory.ts / pallet.ts / worker.ts`，`lib/resultEdit.ts / manual.ts`；§4.2:96 `colors.ts` |
| §5 映射 | 已闭环 | §5:128-133：`te/ne/xe/be`→orientation；`q/U/G/V/Y/X/K/se/le/ae/Z`→validate；`T/R/H/bt/Lt/vt`→pallet；`Mt/St`→theory；旋转/删除→resultEdit |
| §8 所有权 | 已闭环（核心） | §8 W1 A1 拥有 engine/worker/validate/orientation/theory/pallet + tests；W2 C 拥有 `resultEdit.ts`；D 拥有 `lib/manual.ts`（contracts §3:41-47） |
| 手动校验与 3D 改箱复用 | 已闭环 | 计划 §6.1:150「主线程模块与 Worker 共用同一实现；validate.ts 的 K/se 用于 3D 旋转/删除」；contracts §3:47「`runManualCompute()`…复用 validate/orientation」；contracts §4:59 旋转/删除经 validate |
| 单一实现 | 部分（主要，见 §3） | 现场出现**三套并存**：`goods.ts:52-69 normalizeHandlingMarks`、`orientation.ts:40-60 applyHandlingMarks`、`validate.ts:567-603 validateGoodsInput`；`goods.ts` 版本与旧 S()/Worker 不一致（`allowSideW` 用 `allowSide` 而非 `allowSideTop`，且缺 `stackable`），违反 §6.1「共用同一实现」；`theory.ts:5,51,54` 还直接回写传入 good，违反 §4.2:89 “纯函数/不写 store”与 contracts §3:43 “回写由调用处处理” |

**结论：R-01 阻断已闭环（模块/映射/所有权已落地）。** 但“同一实现”未真正落实，且 `theory.ts` 有副作用；列为高优主要项（N-03/N-05）。

### 1.5 Q-01：parity 口径

| 复核点 | 结论 | 证据 |
| --- | --- | --- |
| timeBudgetMs=20000 | 已闭环 | §7.1:202-203；`constants.ts:16` `DEFAULT_TIME_BUDGET_MS=20000`；`compute.ts:93` 使用；旧 Worker `worker:1556` clamp `[100,25000]`；feasibility §2 实测同场景 40-50ms |
| 断言 `budgetExhausted===false` | 已闭环（结果场景） | §7.1:203；A1 `tests/packing/parity.test.ts:89-95` 对返回 result 的场景断言；错误场景在 :74-79 改为比较 `message/code`，实现比计划文字更严谨 |
| 固定场景 + fuzz | 已闭环（核心） | §7.1:202 ≥20 固定 + ≥60 种子；`parity.test.ts:87-108` 已实现固定与 60 fuzz；feasibility §2 已验证 oracle 确定性 |
| 与计划文字的偏差 | 部分（次要） | §7.1 写“每个场景断言 `budgetExhausted===false` / 深比较 result”，但场景清单含“不可装/超门”等必然走 `error` 的场景；A1 harness 已用错误分支处理，建议把计划改成“结果场景断言 !budgetExhausted；错误场景比较 message/code”，避免验收误读 |
| 忽略白名单 | 已闭环（保守） | §7.1:203 仅 `_tag` 等，A1 核对后不得扩大；`worker.beauty.js:447` `clearPackingInternals` 已删除 hash/points/pointSet/supportLinks，`finalize` 删除 `_tag`；A1 parity 注释选择不设白名单，可接受 |

**结论：Q-01 阻断已闭环。** 残留仅是 §7.1 的“所有场景”措辞（次要）。

### 1.6 A-01：AI 代理安全

| 复核点 | 结论 | 证据 |
| --- | --- | --- |
| dataURL 白名单 | 已闭环 | 计划 §6.3:166「仅接受 `data:image/(png\|jpeg\|webp);base64,`」；contracts §5:66 同 |
| 单图/总量上限 | 已闭环（有口径差） | 计划 §6.3:166「单图 ≤2MB、总量 ≤8MB」；contracts §5:66「单图 ≤2MB、每消息 ≤1 图、总 ≤4 图」；客户端 §6.3:165「1 图」；QA 场景 10:258「5 图→400」、验收 §10.7「4 图」 |
| 限流/Origin | 已闭环 | §6.3:166「同源 Origin（可配 `AI_ALLOWED_ORIGINS`）」「IP 10 次/分（可配）」；contracts §5:66「403/429」 |
| maxTokens/env-only 模型与 baseURL | 已闭环 | §6.3:166 `maxTokens?(≤4000)`、模型仅 env、上游仅 env `AI_BASE_URL`；contracts §5:65-67 |
| maxDuration / 错误码 | 已闭环 | §6.3:166 `maxDuration=300`、502/504；contracts §5:67-69 |
| 20MB→12MB 与 Vercel 4.5MB | 部分（次要） | 计划 §6.3:166 body ≤12MB；feasibility §4 实测 Node Route Handler 可收 20MB，但 Vercel 平台约 4.5MB；计划 §2:17/§11:293 只写“注明 4.5MB 限制”，未明确“12MB 仅自建 Node 生效、Vercel 上 >4.5MB 由平台先拒，应用 413 文案不可达”。QA §10.7「12MB body」也需标注仅 Node |
| 超时口径 | 部分（次要） | 计划 §6.3:166 `timeoutMs ≤240000`；contracts §5:67 上游超时取 `timeoutMs` 与 **180s** 较小者，A-02 “180/240 统一”未完全闭合；建议统一为 240s 或写明两层上限 |

**结论：A-01 阻断已闭环（匿名/URL SSRF/限流/白名单/maxDuration 均已收口）。** 图片数量、12MB/Vercel、180/240 为次要口径问题，需写入 README/验收限定。

### 1.7 主要项抽查（S-01/S-02、S-03、S-04、D-03/D-04、F-13/F-14、Q-05/Q-06/Q-07、A-03）

| 抽查项 | 结论 | 证据/说明 |
| --- | --- | --- |
| S-01 store 字段 | 已闭环 | `store.ts:59-117` 含 `hudCollapsed/manual/manualErrorKeys/progress/calcState/lastAuto/selection/focus/aiConfigured/aiModel/shade/activeContainer/detailCollapsed/mobilePanel/isMobile`；`helpOpen` 由 `HelpPop` 局部状态承担（`HelpPop.tsx:13`），可接受 |
| S-02 跨面板动作 | 已闭环（核心） | `setSelection/requestFocus/setActiveContainer`（`store.ts:104-112`）；`switchPlan` 按 contracts §4:57 由 `setPlanIdx+runAutoCompute` 组合，未做成 store 动作但不影响语义；旋转/删除归 `resultEdit`（contracts §3:46） |
| S-03 client 语义 | 已闭环（核心） | `client.ts:4-9` 回调 `kind=timeout/version/load/worker`；30s 看门狗 `constants.ts:14`；版本 ready 校验 `client.ts:55-59`；取消静默 terminate `client.ts:79-83`；compute 快照比较 `compute.ts:119-121`。**但** `client.ts:22-25` 未把版本令牌放进 Worker URL `?v=`，与计划 §3.1(6):37、§4.3:116、§6.1:152 不符（D-06 次要残留） |
| S-04 selectExportEnabled | 部分（主要） | `store.ts:213-217` 只判 `result && !(manual && manualErrorKeys.length)`，**未含 `!computing`**；`ActionBar.tsx:16,68-89` 仅按该 selector 禁用导出；旧版 `ge()`（`app.deobf.js:1105-1116`）计算中会禁用 `#btnXls/#btnPdf` 与左栏。计划 §3.1(6):37 也要求“计算期间禁用左栏与导出”。另外切换模式/清空货物/清空手动行时 store 各 setter 不重置 `manualErrorKeys`（`store.ts:145-167`），S-04 建议的“重置规则”未落成条款；QA 场景 6:254「清空后导出禁用」与 §3.1(5):36「清空只清货物…不禁导出（保真）」及 selector 语义冲突，必须在 QA 前明确“清空什么、期望禁用/启用” |
| D-03 PackingResult/unplaced/balance | 已闭环（核心） | `types.ts:161-238` 含 `weightBalance` 具名子字段、`orderComparison` 具名行、`UnplacedItem`（`name/count/reason` + Partial item）、`_plans/_planSel/manual`；`PackingResult.gap` 为必填但旧版手动结果（`app.deobf.js:1700-1710`）不回填 `gap`，D 实现时需补/或类型改为可选（次要） |
| D-04 协议 done/code/goods 回写 | 已闭环（核心） | `types.ts:240-251` 含 `phase:'done'`、`error.code`、`result.goods`；`compute.ts:123` `replaceGoodsList(resultGoods)`；`worker.ts:21-27`。**但** `compute.ts:92` 直接 `planIndex: store.planIdx`，没有在“开始计算”时归零（旧版 `btnCalc` click `app.deobf.js:4198-4203` 明确 `window.__clPlanIdx=0` 后才 `ye()`）；计划 §4.3:116 要求“点击开始计算归零”，属实现/契约不一致（主要） |
| F-13/F-14 i18n 矩阵 | 已闭环（矩阵） | 计划 §6.4:170-175 给出三语范围与中文-only 豁免清单（Worker 错误、手动校验、旋转/删除 alert、托盘 note、3D 浮层、PDF、反馈/AI、Z 校验、导入告警），`docs/i18n-scope.md` 已提供 288 key 统计；`<html lang>` 有意差异入 §6.6 |
| F-13/F-14 实现残留 | 部分（主要） | `i18n/modules/lab.ts:15-36` 仍保留旧版“暂不可用/功能升级维护中/AI 计算（暂不可用）”文案，直接违反 §3.1(13):44「无『暂不可用』」与 §6.3 AI 启用；`docs/i18n-scope.md` 把 `lab.badge/notice` 记为“三语完整”，未标注需删除。另 `README.md:9` 仍写 “jsPDF + AutoTable”，`README.md:3` 与 `layout.tsx:6` 仍写“混装方案对比” |
| Q-05 验收命令/边界 | 部分（次要） | §10.1:275 已含 `npm ci && lint && tsc --noEmit && test && build && start` + dev；§10.7:281 含 200 货物/12000 件/2000 手动箱/50 AI/20 PDF/4 图/4900/12MB；`?lang=xx` 在场景 11；**模板下载（24 列表头/三语表头/示例行/文件名）没有对应 QA 场景**（§9.1:249-262 未覆盖，场景 8 只测 Excel/PDF 导出） |
| Q-06 缺陷台账/复核 | 已闭环 | §8 W5:241-243：ID/严重度/file:line/复现/证据/状态；阻断/主要必修；每修阻断新增 parity/QA 场景；复核=原步骤+直接回归+引擎全量 parity+lint/tsc/test/build；最大 3 轮；通过后更新计划；缺台账文件路径，可在 W5 指定 `docs/qa-defects.md`（次要） |
| Q-07 QA 隔离 | 部分（主要） | §8 W4:237-239 已给 `.qa-legacy` 8788、dev 3101、start 3102、QA-2 `.qa-qa2` worktree、串行构建；但 QA-1 同一句既列 `next build && next start -p 3102` 又写“**不跑 next build**（由主线预构建或使用已构建产物）”，自相矛盾；若 QA-1 自行 build 会污染主工作树 `.next`，正是 Q-07 原问题。另 QA-2 §8.2 引用错误（v2 无 §8.2，应为 §9.2） |
| A-03 .env 忽略 | 已闭环 | 根 `.gitignore:10-12` 含 `.env/.env.local/.env.*.local` 与 `!.env.example`；脚手架 `.gitignore` 用 `.env*`；合并时需以脚手架版为准，否则 `.env.production` 等仍可能被跟踪（次要流程项） |

---

## 2. 仍未闭环清单（原缺陷/主要项残留）

> 说明：以下“严重度”按第一轮口径；**7 项原阻断本身均已在计划文本闭环**，本节列的是会影响 W2/W5 验收的残留。0 个“阻断”未闭环。

| ID | 严重度 | 未闭环点/证据 | 建议 |
| --- | --- | --- | --- |
| D-01-R | 主要 | 计划 §2:24 写“`ContainerSpec.maxLoad` 及**所有 Worker 输入输出重量**为克”，与 §4.3:114/`types.ts` 的“Goods.weight 为 kg、仅 maxLoad 转克”相反；若 W2 按 §2 在 job 构造时把 Goods.weight 转克，会与 Worker `buildItems` 的 `toGrams(n.weight)` 叠加导致 1000× 误差 | 改为“`spec.maxLoad`、`PackedItem/ContainerResult/weightBalance` 的重量为克；`Goods.weight/palletWeight/palletMaxLoad/maxTopWeight` 为 kg；job 仅 maxLoad 转克”，并在 §7.1 d 段单测锁定 |
| D-02-R | 主要 | `types.ts:71,149` `lockedOrientation` 类型为 `string`，实际是 `[L,W,H]` 数组（`worker:1571,224`）；`types.ts:152` `sideTopDims` 未含 `null`（`worker:226`）；`types.ts:192` `weightBalance` 未含 `null`（`worker:619-684`）；A1 已在 `orientation.ts:78`、`engine.ts:214` 用 `unknown/as` 绕开 | 主线修 `types.ts`：`lockedOrientation?: [number,number,number] \| null`、`sideTopDims?: [number,number,number][] \| null`、`weightBalance?: WeightBalance \| null`；同步 §4.3 摘要 |
| R-01-R | 主要 | “共用同一实现”未落实：`goods.ts:52-69 normalizeHandlingMarks` 与 `orientation.ts:40-60 applyHandlingMarks` 两套；`goods.ts:67` `allowSideW = … && !g.allowSide`（旧 S/Worker 是 `!allowSideTop`），且漏 `g.stackable = !g.doNotStack`；`theory.ts:126` 直接读 `good.allowSideW`（受上述错误影响）；`validate.ts:567-603 validateGoodsInput` 与 `goods.ts:130-157` 重复 | `goods.ts` 改为从 `orientation.ts` re-export/调用 `applyHandlingMarks`；补 `stackable`；删除重复 Z 或让一边 re-export；理论容量改为“纯函数 + caller 回写” |
| R-04-R | 主要 | `components/ui/PalletPlanSvg` 在计划 §4.2:82 是共享 UI，contracts §3:44 指定“由 B 在 ui/PalletPlanSvg 复用”，但计划 §8 W2 B 目录清单（:225）不含 `components/ui/*`；C 的 PickInfo 需要它；`components/ui/SectionCard` 计划 §4.2:82 有名但 W0/contracts 未交付；`components/lab/AiDocButton` 计划 §8 W2 B 直接 import（:229），但当前仓库不存在（W1 末 stub 未落） | 计划 §8 B 清单补 `components/ui/PalletPlanSvg`（或改为 A1/主线交付 React wrapper）；W0/W1 交付 `SectionCard`、`AiDocButton` stub；B 在 stub 落地后再合并 |
| F-05-R | 主要 | 计划 §5:135 仍把 `Mt` 放进 3D 行并加注“Mt 名此处指 3D 更新函数”；实际 `app.deobf.js:3414` 的 `Mt()` 就是**理论容量**（与 :131 `理论容量 Mt/St` 同一函数），3D 重建是 `ht()`；该注解与事实相反，会把理论容量误派给 C/viewer | 删除 §5 3D 行中的 `Mt`，3D 只留 `ht`；保留 §5:131 `Mt/St`→theory.ts；§3.1(2):33 正确 |
| S-04-R | 主要 | `store.ts:213-217` selector 未含 `computing`；`ActionBar.tsx:68-89` 计算中导出仍可用（旧版 `ge()` 禁用）；切模式/清空/清空手动行不重置 `manualErrorKeys`；QA 场景 6:254「清空后导出禁用」与 §3.1(5):36「清空不禁导出」冲突 | selector 改为 `result && !computing && !(manual && errors.length)`；在 `setMode/setGoods/replaceGoodsList/setManual` 或 W2 动作中明确重置；QA 场景 6 写明“清空手动行/清空货物”的分别期望 |
| Q-07-R | 主要 | §8 W4:237 “next build && next start -p 3102”与同句“不跑 next build（由主线预构建）”矛盾；QA-1 若自行 build 会写主工作树 `.next`，与 Q-07 隔离目标相反 | 改为“主线在 W3 产出构建；QA-1 只 `next start -p 3102`；QA-2 在 `.qa-qa2` 独立构建”；或明确 QA-1 也使用独立 worktree |
| Q-01-R | 次要 | §7.1:203 “每个场景断言 `budgetExhausted===false`、深比较 result”但场景含“不可装/超门”等 error 场景；A1 `parity.test.ts:74-79` 已正确处理 message/code，计划文字未同步 | 计划改为“结果场景断言 !budgetExhausted + 深比较；错误场景比较 error.message/code”；与 A1 harness 对齐 |
| F-01-R | 次要 | §3.1(11):42 PDF 版块未列“未装载清单”“仓库作业说明”（旧 `app:4700-4729`）；QA 场景 8:256 未断言 | 补入 §3.1(11) 与场景 8 |
| F-02-R | 次要 | §3.2:51 “不实现『混装方案对比』（旧版不存在）”与旧版 UI 标题 `results.planTitle`「混装方案对比（点击切换）」并存；`README.md:3`、`layout.tsx:6` 仍以“混装方案对比”为卖点 | 明示“旧标题保留，仅同规格网格备选”；README/metadata 改为“同规格排布方案”；或在 UI 改中性标题（放弃逐字保真则记入 §6.6） |
| F-03-R | 次要 | §6.5:188/191 写“任一标记变更…立即重算理论容量”“其他字段立即重算”，旧版 `app.deobf.js:428-433,481-483` 统一走 `St()` 350ms 防抖；§3.1(2):33 已写 350ms，互相矛盾；§6.5 还漏了数值字段 500ms 后也调 `Mt()`（`app:478`） | §6.5 改为“标记/其他字段经 St() 350ms；数值防抖后 H+朝向+Mt()”；与 §3.1(2) 一致 |
| Q-05-R | 次要 | 模板下载/24 列表头/三语表头/示例行/文件名没有 QA 场景（§9.1:249-262） | 在场景 4 或场景 8 增加模板 xlsx 下载与表头断言 |
| A-01-R | 次要 | 计划 §6.3:166 与 contracts §5:66 图片数量口径（1 图 vs 总 4 图）不一致；body 12MB 高于 Vercel 4.5MB；客户端 240s vs contracts 180s；`.env.example` 未列 `AI_ALLOWED_ORIGINS`/限流配置 | 统一为“每消息 1 图、总 4 图、单图 2MB、总 8MB”；README 写明 12MB 仅 Node；统一 180/240；补 `.env.example` |
| W2-R | 主要（流程） | W1 产物已在脚手架出现（engine/worker/validate/orientation/theory/pallet/units、i18n modules、i18n-scope），但 `AiDocButton` stub、`ui/PalletPlanSvg`、`ui/SectionCard` 仍缺；计划 §8 未写“W1 退出 → W2 开工”的门禁 | 在 §8 增加 W1 退出条件（parity 全绿、i18n-scope、stub/共享 UI 到位）后再放行 B/C/D；E 可先开工 |
| LEGACY-R | 次要（流程） | §2:23「删除全部遗留文件」与 §10.8:282「legacy 工作树删除」没有时机门禁；W4/W5 仍需 `.qa-legacy` 做旧版对照 | 写明“legacy/工作树删除仅在 W5 复核通过、QA-1 不再需要旧版对照后执行”，避免提前删除导致 W5 无法回归 |

---

## 3. v2 / 脚手架新引入问题

> 以下为第一轮报告未覆盖、由 v2 或 W0/W1 实现新增/暴露的矛盾。均不影响“原 7 阻断已闭环”的结论，但应在 W2 前修正或登记 W5 台账。

| ID | 严重度 | 问题/证据 | 建议 |
| --- | --- | --- | --- |
| N-01 | 主要 | 计划 §2:24 单位摘要反向（详见 D-01-R）；`types.ts:71,149,152,192` 可空/数组类型错误（详见 D-02-R） | 同 D-01-R/D-02-R |
| N-02 | 主要 | `README.md:9` 仍写 “jsPDF + AutoTable（PDF 导出）”，与 §2:21/§4.1:60 “不引入 autotable”和 `package.json` 不符；`README.md:3`、`layout.tsx:6` 仍把“混装方案对比”作为功能 | 改 README/metadata；在 W5 清理 grep 加 README/metadata 检查 |
| N-03 | 主要 | `i18n/modules/lab.ts:15-36` 保留“暂不可用/功能升级维护中/AI 计算（暂不可用）/AI 解读（暂不可用）”；`docs/i18n-scope.md` 把 `lab.badge/notice` 记为“三语完整”，与 §3.1(13):44、§6.3 AI 启用、QA 场景 10 冲突 | E 重写 lab 字典：删除 unavailable 文案，改为“未配置提示/读单/计算/解读”可用态；`i18n-scope.md` 同步 |
| N-04 | 主要 | `compute.ts:92` job `planIndex: store.planIdx`，无“开始计算归零”；旧版 `btnCalc` click `app.deobf.js:4198-4203` 明确先 `window.__clPlanIdx=0`；计划 §4.3:116 要求；`ActionBar.tsx:49-66` 点击直接 `runAutoCompute()` | 在 `ActionBar` 开始计算分支或 `runAutoCompute` 入口 `setPlanIdx(0)`；方案行仍 `setPlanIdx(i)+runAutoCompute()` |
| N-05 | 主要 | `theory.ts:5,51,54` 直接回写传入 `good.palletResolvedLayers/perPallet`，与 §4.2:89、contracts §3:43 “纯函数/调用处回写”冲突；B 若传 store 对象会绕过 zustand action；同时 `theory.ts:126` 受 `goods.ts` 的 `allowSideW` 错误影响 | `theoryCapacity` 返回 `palletPatch`，由 B 通过 `updateGoods` 回写；修 `goods.ts`；或明确允许副作用并在 contracts 改口（不建议） |
| N-06 | 主要 | `validate.ts:532` `container.weightBalance = computeWeightBalance(...) ?? undefined`，旧 Worker (`worker:652-684`) 在无重量时写 `null`；`parity.test.ts` 对 result 做 `toEqual`，若 fixture 出现全零单重可能因 null/undefined 差异失败（A1 尚未暴露） | 改为 `?? null` 并让 `types.ts` 允许 null；补一个零单重 parity 场景 |
| N-07 | 主要 | 冻结 `goods.ts:67` 的 `allowSideW` 用 `!allowSide`（旧 S/Worker 用 `!allowSideTop`），且 `normalizeHandlingMarks` 漏 `stackable`；`createGoods` 依赖它，B 的卡片/理论容量会偏离；A1 `orientation.ts:56` 的正确实现未被 goods.ts 复用 | 修 `goods.ts:67` 为 `!g.allowSideTop`，在 return 前加 `g.stackable = !g.doNotStack`；与 A1 统一 |
| N-08 | 主要 | W2 所有权：`components/ui/PalletPlanSvg`（contracts B）不在计划 §8 B 清单；`components/ui/SectionCard` 无人交付；`components/lab/AiDocButton` 计划 W1 末 stub 尚未存在，B 的 `GoodsToolbar` import 会编译失败；`packing/units.ts` 由 A1 新增但不在计划 §8 A1 清单 | 计划 §8 补 ui 所有权与 A1 units.ts；主线在放行 B 前提供 `AiDocButton` stub 与 `SectionCard` |
| N-09 | 次要 | `client.ts:22-25` Worker URL 未带 `?v=PACKING_WORKER_VERSION`，与 §3.1(6):37、§4.3:116、§6.1:152 “同时用于 URL `?v=`”不符；only ready 校验仍能捕获版本 | 在 `new URL("./worker.ts?v="+TOKEN, import.meta.url)` 或 `url.searchParams.set("v", TOKEN)` |
| N-10 | 次要 | `types.ts:296` `ContainerPreset.maxLoad` 无单位注释（旧 preset 为 kg，`goods.ts:4-9`），与 `ContainerSpec.maxLoad`（克）同名异单位；`store.ts:11` `cm` 也无单位注释 | 加 `/** kg */` 注释与单测 |
| N-11 | 次要 | `PackingResult.gap` 必填（`types.ts:223`）但旧手动结果 `app.deobf.js:1700-1710` 无 gap；D 的 `manual.ts` 需自行补值，类型未反映 | 改为 `gap?: number` 或 D 明确从 store.gap 填充（并写测试） |
| N-12 | 次要 | `UnplacedItem` 用 `Partial<PackedItem>`（`types.ts:197-201`），把 `weight/refId` 等旧版必有的字段弱化为可选；Excel/PDF 未装载用 `weight` 聚合（`app.deobf.js:4509-4525`） | 改为 `PackedItem & {reason:string}` 或至少 `weight:number; refId:number` 必填 |
| N-13 | 次要 | `createGoods` 硬编码中文名“货物{id}”（`goods.ts:17`），旧版 `k()` 按语言生成（`app.deobf.js:117-118`）；字典已有 `goods.defaultName`（`modules/goods.ts:56`）但未使用 | B 创建时用 `t("goods.defaultName",{id})` 覆盖，或给 `createGoods` 增加 lang 参数 |
| N-14 | 次要 | 计划 §4.2:92 写 `exporters/template.ts`，contracts §3:48 把模板归 B 的 `importers/template.ts`；§8 B 只列 `importers/*`、D 列 `exporters/*` | 统一模板归属（建议 B/importers），计划 §4.2 删除 exporters/template 或注明“可放 importers” |
| N-15 | 次要 | 计划 §8 W4:238 “静态检查+安全用例（§8.2）”引用不存在的章节（v2 的 QA-2 是 §9.2）；§4.2:82 `SectionCard` 未在 W0 交付（R-07 残留） | 改引用 §9.2；W0/W1 交付 SectionCard |
| N-16 | 次要 | `docs/refactor-plan.md` §2:17 / §11:293 未明确 12MB 仅 Node 部署生效；`README`/`.env.example` 未写 AI_ALLOWED_ORIGINS/限流配置；`npm install`（README）与验收 `npm ci` 不一致 | README 部署章节写清 Vercel 4.5MB/Node 12MB；补 env；README 改 `npm ci` |
| N-17 | 次要 | `docs/refactor-plan.md` §8 W4:237 的 `next build && next start` 与“不跑 build”自相矛盾（详见 Q-07-R）；W4 QA-1 “只读”与 `next build` 写 `.next` 的边界应说明 | 同 Q-07-R |
| N-18 | 次要 | A2 在 W1 已把 `modules/{setup,goods,viewer,results,manual,lab}.ts` 全部写出（`docs/i18n-scope.md` 统计 288 key），超出计划 §6.4 “A2 交付 common/errors/shell、W2 只追加自己命名空间”；其中 `lab.ts` 仍是旧不可用文案 | 明确 A2 只交付骨架/自己的 3 个命名空间；W2 各自命名空间由对应 agent 最终定稿；lab 由 E 重写 |
| N-19 | 次要 | `validate.ts`/`engine.ts` 为通过类型检查使用了多处 `as unknown as`（`engine.ts:214,1446`），根因是 N-01/N-07；`engine.ts` 与 `client.ts` 同名导出 `runPackingJob`（contracts §3:40 与 client），易误 import | 修 types/goods 后清理 cast；engine 函数可改名 `runPackingJobInWorker` 或仅在 worker 壳内使用 |

---

## 4. 放行建议

1. **结论：可以放行 W2（按“0 阻断未闭环”口径）。** 7 项原阻断的**阻断点**均已在 v2 计划/契约中闭环：F-01/F-02/D-01/D-02/R-01/Q-01/A-01。
2. **放行前必须由主线先修（不改变架构、均为小改）：**
   - `goods.ts:67` `allowSideW` 改 `!allowSideTop`，并补 `stackable`（N-07/R-01-R）；
   - `types.ts` 修正 `lockedOrientation`/`sideTopDims`/`weightBalance` 可空与数组类型（D-02-R/N-01）；
   - `compute.ts`/`ActionBar.tsx` 增加“开始计算归零 planIdx”与“computing 禁用导出”（N-04/S-04-R）；
   - `README.md`/`layout.tsx`/`lab.ts` 删除 AutoTable、混装方案卖点、“暂不可用”旧文案（N-02/N-03）。
3. **W2 分工前置：**
   - C/D/E 可立即并行（依赖的 validate/orientation 已出现在脚手架；C 的 viewer 不依赖 engine）；
   - B 在主线提供 `components/lab/AiDocButton` stub 与 `ui/PalletPlanSvg`/`SectionCard` 归属后开工；`GoodsToolbar` 的 import 目前会失败（N-08/W2-R）。
4. **W4/W5 前置：** W1 全量 parity 全绿；W4 的 QA-1 只 `next start` 使用主线预构建产物，QA-2 在 `.qa-qa2` 独立构建；legacy 删除放在 W5 复核通过之后。
5. 上述主要项全部纳入 W5 缺陷台账（`docs/qa-defects.md`），修复后按“原步骤 + 触及模块回归 + 全量 parity”复核。

---

## 5. 结论摘要

- 7 项原阻断：**全部闭环（0 阻断未闭环）**。
- 主要级残留 8 项（D-01 摘要、D-02 类型、R-01 双实现/theory 副作用、R-04 ui 所有权、F-05 §5 Mt、S-04 导出态、Q-07 build 矛盾、W2 前置）。
- 次要级残留/新问题若干（PDF 版块、文案、模板 QA、12MB/Vercel、`?v=`、types 精度等）。
- 建议：**放行 W2，但先打上述 4 组小补丁；B 等待 stub；W4 不要自行 build。**

---

## 附录 A：本报告关键证据索引

| 主题 | 证据 |
| --- | --- |
| PDF 旧实现 | `.reference/app.deobf.js:4531-4733`（Canvas 1140×1662、:4683-4694 3D 截图、:4730 addImage、:4732 文件名、:4700-4729 未装载/作业说明） |
| `_plans` 触发 | `.reference/worker.beauty.js:967-977`（全等条件）、`:1243-1445`（packUniformGrid） |
| 单位 | `.reference/worker.beauty.js:129-143,180,198,214-227,652-684`；`types.ts:8-9,42,57,82,114,127,141,165,180,189`；`compute.ts:48,92` |
| 主线程校验 | `.reference/app.deobf.js:493-1074,709-728`；`validate.ts:56-603`；`orientation.ts:40-60` |
| 版本/URL | `.reference/app.deobf.js:1101,1201-1203,1235-1242,4198-4203`；`client.ts:22-25`；`constants.ts:11` |
| 旧计算禁用/导出 | `.reference/app.deobf.js:1105-1116,1277-1278,1756-1757,3013-3019,4683-4694` |
| 计划关键行 | `docs/refactor-plan.md:21,22,24,33-46,84-91,102-121,135,150,159,166,202-203,225-229,237-239,241-243,249-262,275-282,293` |
| 契约 | `.scratch/app-scaffold/docs/contracts.md:19,30-34,36-50,54-59,65-70` |
| 冻结实现 | `.scratch/app-scaffold/src/lib/{goods.ts,store.ts,compute.ts,colors.ts,viewerCapture.ts}`、`src/lib/packing/{types.ts,constants.ts,client.ts}`、`src/components/app/ActionBar.tsx`、`src/lib/i18n/{dictionary.ts,useT.ts,modules/lab.ts,modules/results.ts}`、`README.md`、`src/app/layout.tsx` |
| W1 抽查 | `.scratch/app-scaffold/src/lib/packing/{orientation.ts,validate.ts,theory.ts,engine.ts,worker.ts}`、`tests/packing/parity.test.ts`、`docs/i18n-scope.md` |

## 附录 B：复核未覆盖/待 W1 验收

- A1 的 `engine.ts/worker.ts` 逐函数等价性、fuzz 结果、20s 预算下 `budgetExhausted` 的实测，属 W1 退出条件，不在本计划 QA 范围。
- W2 四个 agent 的实现、W3 组装、W4 浏览器取证，均未开始/未验证。
- 本报告对 W1 文件的抽查仅针对与计划/冻结契约直接冲突的 3 处（goods 归一化、theory 副作用、weightBalance null），不构成 W1 验收结论。
