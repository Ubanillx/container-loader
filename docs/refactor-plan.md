# 装柜计算器 · Next.js 标准架构重构计划（v2）

> v2 修订：并入两份独立计划 QA 报告（`docs/qa-plan-report-architecture.md` 7 阻断/36 主要/13 次要；`docs/qa-plan-report-feasibility.md` 技术验证结论）。
> 基线：git tag `baseline`；参考材料：`.reference/`（将随仓库提交作为迁移证据）。
> 状态：**全部波次完成**。W4 两个独立 QA 通过（QA-1 功能等价 14/14；QA-2 1 阻断已修复并复核关闭、次要 10/10 关闭）；W5 修复与复核完成；UI 按用户要求改为圆角矩形设计系统（去多层嵌套圆角）。

## 1. 背景与目标

当前项目是「集装箱装柜计算器」便携离线版：`container-loader.html`（483KB：39KB CSS + 23KB 标记 + 17KB 静态 i18n + 389KB 混淆主逻辑）+ `container-loader-worker.js`（43KB Worker）+ `libs/`（three r160、xlsx 0.18.5、jsPDF 2.5.1、pdf.js 3.11.174、tailwind CDN）+ 启动脚本。

目标：重构为标准 Next.js（App Router + TS strict + Tailwind v4），依赖全部 npm 化并锁版本；功能、算法、视觉与交互以旧版为唯一准绳（差异项见 §6.6）；完善并启用 AI 实验室；删除全部遗留文件。

## 2. 已确认决策

| 决策 | 结论 |
| --- | --- |
| 部署形态 | 标准 Node 部署（next build/start，Vercel 兼容；注明 Vercel 4.5MB 请求体限制与 `maxDuration`） |
| AI 实验室 | 启用：服务端代理 → OpenAI 兼容网关；`AI_BASE_URL/AI_API_KEY/AI_MODEL/AI_VISION_MODEL` 环境变量；未配置时明确降级提示；代理带同源校验/限流/体积上限/dataURL 白名单 |
| 反馈接口 | 服务端代理 `/api/feedback` → `https://api.neutemu.com/store/contact`；key 仅服务端（默认内置原 publishable key，README 注明其已在历史中非秘密）；限流 + Origin 校验；非法邮箱回退改为**空串**（不复制掩码占位） |
| 语言 | 保留 `?lang=zh-CN|en|ja`（默认 zh-CN）；`<html lang>` 同步为实际语言（有意改进：激活旧 CSS 的 en/ja 高级设置折叠文案；QA 基线记录该差异） |
| PDF 导出 | **忠实旧版：Canvas 手绘页面 + 逐柜 3D 截图 addImage（jsPDF 2.5.1）**；不引入 autotable |
| 方案对比 | 忠实旧版语义：`_plans` 仅**同规格非托盘货物**的网格排布备选（≤3，点击触发 Worker 重算）；UI 文案保持原样；不实现「混装方案」 |
| 遗留清理 | 删除 html/worker/libs/serve 脚本/使用说明；移除嵌入父页面 hack、CDN、importmap、混淆产物；`.env*` 必须被忽略 |
| 单位契约 | store 中货物尺寸恒 mm（cm 仅显示换算）；`Goods.weight/palletWeight/palletMaxLoad/maxTopWeight` 为 **kg**；`ContainerSpec.maxLoad`、`PackedItem/ContainerResult/weightBalance` 的重量为**克**（job 构造时仅 maxLoad kg→克）；详见 §4.3 单位表 |
| 已知缺陷修复（有意差异） | ① 3D 颜色与卡片色点统一用 good.id；② 货物名/分组在浮层等处由 React 自动转义（旧版 innerHTML 未转义）；③ `<html lang>` 同步；④ 导出按钮在手动错误态禁用逻辑修复（旧版存在残留态）。以上均入 QA 基线差异清单 |
| 依赖锁版 | next 16.5.0 / react 19.3.1 / three 0.160.1（=旧 r160）/ jspdf 2.5.1 / pdfjs-dist 3.11.174 / xlsx 0.20.3（SheetJS 官方 tarball）/ zustand 5.1.0 / tailwindcss 4.3.3 / vitest 5.1.2 |

## 3. 范围

### 3.1 迁移功能（含用户可见行为细节）

1. **柜型配置**：20GP/40GP/40HQ/45HQ/CUSTOM 预设（`i`，app.deobf.js:8-41）；内尺寸/承重/水平间隙/柜门尺寸；切 CUSTOM 不清空原值（保真）；理论容量框（见 3）。
2. **理论最大容量**（`Mt/St`，app:3414-3699）：取**第一个**l/w/h>0 的货物、单件口径（忽略数量/重量）；纸箱=整排+田字+顶部递归；托盘=托/柜层×柜层、整托高=托盘高+层数×箱高；无解文案「当前柜型或柜门无法安全装入该尺寸的单件」；350ms 防抖；会回写 `palletResolvedLayers/perPallet`（保留此副作用）；受 `uniformOrientation` 影响；手动模式下隐藏（`ke`，app:1783-1808）。
3. **高级选项**：平衡端部货重（默认勾选）、摆放顺序（默认 inside）、仅同类堆叠、统一朝向、分段装载+重叠长度（重叠输入仅「自动模式+勾选分段」时显示，`We`，app:1809-1815）、禁止散货上托；手动模式下隐藏以上 5 项+理论框；帮助弹层 4 处（同类堆叠/分段装载/重叠长度/禁散货上托，body.html:52-156；hover/focus/click 三态、点外关闭，app.css:121-127）。
4. **货物录入**：多规格卡片（name/l/w/h/qty(空或0=自动，仅允许一个)/weight/maxTopWeight/maxLayers/priority/group/朝向锁定）；单位 mm/cm 仅影响尺寸显示与录入（输入即换算回 mm，app:56-70,439-455）；托盘参数组（palletL/W/H、每层数量(会 clamp 回写)、每托层数、每托总数(可改=perPalletManual 反算层数)、托盘承重/自重、进叉方向）；托盘规划预览（`T/R/H/bt/Lt/vt`，app:211-371,3185-3413：note 文本与颜色、俯视 SVG、A/B 朝向图例、末层、占用/超托）；运输标志 7 项（向上/禁堆叠/禁翻滚/禁侧放/禁竖放/顶层可侧放/允许旋转）与**联动规则表**（app:387-485，见 §6.5）；标记变更立即重算理论容量；尺寸/重量/托盘字段 500ms 防抖后重算托盘预览与朝向下拉；单元格朝向选项按运输标志过滤（`xe/be`，app:1299-1353）；删除货物无确认（保真）；添加不自动滚动（保真）。
5. **导入/模板/清空**：模板 xlsx 24 列（含 SideLayTopOnly）三语表头+示例行（app:3832-3839）；导入 xlsx/csv 多别名映射（app:3842-3998，**整体替换**货物清单、无成功提示、CSV 仅导入）；清空只清货物不清结果/不禁导出（保真，F-15）。
6. **自动装载**（`ye`，app:1144-1297）：前置校验（柜型参数 alert 三语 / `Z` 货物校验中文 / Worker 支持检测）；进度（auto→估算 / packing x/y / done）；取消=terminate+「已取消保留此前方案」；30s 看门狗（仅状态文案）；结果到达后**快照比对**（货物已改则「货物输入已改变，请重新计算；新输入未被覆盖」）；计算期间禁用左栏与导出（`ge`）；版本令牌用于 ready 握手校验，不匹配 alert+强制刷新提示（打包产物按内容 hash 命名，无需 URL `?v=` 参数）；4 种顺序比较、单一自动项、自动数量（单柜估算）、移动端结果后自动切页。
7. **结果区**：汇总 8 个 stat tile（柜数/已装单元(含共N箱 note)/总重/综合装载率/剩余载重/重量利用率/货类判断/未装载）+ `sameSkuStackOnly` 提示行 + 每柜告警「柜N: 」前缀 + 空告警文案（app:1883-1911）；顺序对比行（采用徽章/柜数/装载率/最重半柜/未装）+ `_plans` 方案行（推荐/当前徽章、点击重算）（app:1843-1881）；柜页签（含 0 位装载率）+「未装载 · N 件」红 chip（app:1912-1935）；明细表（列：名称/规格(尺寸+坐标+侧放)/数量/分组/托盘——**无重量列**；首行重量分布（里端/门端/左/右/最重半柜/纵向重心偏移，>60% 染红）；未装载清单行；>20 行自动折叠+折叠摘要文案+aria-expanded；双击行为见 3D）（app:1936-1978）。
8. **3D 预览**（app:2000-3183）：柜体线框+1m 网格+柜门端标牌、木地板纹理/凹凸、墙板半透明（视角自适应）、RoomEnvironment+PMREM、阴影（>2500 箱关闭）、托盘底座、按 SKU 配色+层排交替色（shadeToggle）、顶面名称标签（仅未被遮挡最高箱，≤2500）、HUD（柜型/第x/y柜/装载率/方案 tag/SKU 色点与数量列表/折叠态）、拾取（拖动>10px 不选中、悬停 pointer、50ms 节流；浮层含名称/尺寸/坐标/数量/分组/托盘打托小图/旋转/删除/关闭；桌面浮层跟随、移动 fixed）、选中框、旋转（`allowRotate===false||faceLock` 时 alert；成功后整柜重校验、清空 orderComparison/删除 _plans、重算汇总）、删除（confirm；推入 unplaced 原因「手动从装载方案移除」；回写 usedWeight/usedVol）、相机在每次重建时回默认位（保真）、`preserveDrawingBuffer:true`（PDF 截图依赖）、OrbitControls 交互与触屏手势。
9. **手动摆放**（`Le/ve/Me/$e`，app:1355-1768,4192-4345）：逐箱表格（货物/XYZ/朝向/删除）；添加（取第一个有效散货）；按数量生成（≤2000）；从自动结果导入（仅 `lastAuto` 且非 manual；替换确认；跳过托盘 alert）；清空；500ms 防抖自动校验；校验项（托盘不支持「手动模式暂只支持散货」/越界/重叠/支撑≥0.8+中心支撑/顶承重/层数/同类堆叠/禁散货上托/数量不一致告警）；逐行错误列表与行高亮；错误时禁用导出；结果为 `manual:true` 并渲染 3D；校验通过提示「校验通过：共 N 件…」。
10. **导出 Excel**（app:4398-4529）：三 sheet（明细/汇总/未装载），列含 Stackable/Rotatable/SideLayTopOnly，单重=总重(克)/件数→kg 3 位小数，汇总含 Status/RemainingLoad/VolumeM3 与中文独有里端/门端/最重半柜/纵向重心偏移；sheet 名/文件名/列序按旧版逐字。
11. **导出 PDF**（app:4531-4733）：Canvas 1140×1662/页手绘表格（标题/汇总/明细/告警），**逐柜 3D 截图贴页**（`captureContainer(i)` 渲染→drawImage；截图期间 `qe=-1` 取消选中高亮，导出后恢复 u/qe）；A4（190×277mm 页面贴图）、固定文件名「装柜作业指引.pdf」、中文文案（旧版即中文，不随 lang）。
12. **反馈**：空内容 alert「请先填写需求或问题内容」（中文）；字段 name「装柜计算器用户」/topic「装柜计算器需求反馈」/company/website 空；文本拼接联系方式+来源页面+提交时间后 `slice(0,4900)`；邮箱正则 `^[^ @]+@[^ @]+[.][^ @]+$` 且 ≤160，非法→空串；发送中禁用；成功清空+「✅ 已提交成功，感谢反馈！」；失败透出上游 message。
13. **AI 实验室（启用）**：见 §6.3。UI=读单按钮（货物工具栏）+ AI 计算 + 方案解读卡片（常态可见、无 cl_lab 开关、无「暂不可用」）。
14. **i18n**：zh-CN/en/ja 按 §6.4 覆盖矩阵（旧版即中文-only 的部分保留中文并列入豁免清单）；`<html lang>` 同步（有意差异）；`?lang=xx` 回退 zh-CN。
15. **响应式/移动端**：`<1024px` 启用 `html.m-ui + data-m-panel`（CSS 驱动，React 只设根元素属性，layout 内联防 FOUC 内联脚本）；页签（设置/3D/结果）；操作栏在 `#leftCol` 与 `#mActionDock` 间**条件挂载**（同一组件）；计算完成自动切「3D 预览」（无柜则「结果」）；detailHint 文案随端切换；移动端单击明细行=定位（切页签+双 rAF 选箱）；3D resize 于页签切换后触发；桌面恢复三栏时删除 data-m-panel。
16. **深色模式**：跟随系统；CSS 变量 + 3D 随配色重建（灯光/地面/材质变色，app:2261-2271,2405）。

### 3.2 明确不做

- 不做 `file://` 直开/免安装形态；不做嵌入父页面样式抹平（flattenParentShell 移除）；不做账号/持久化/多用户；不引入 UI 组件库；不实现「混装方案对比」（旧版不存在）；不升级 jsPDF 3.x（后续独立任务）；不做 exceljs 自动回退。

## 4. 目标架构

### 4.1 技术栈（全部精确锁版）

- `next@16.5.0`、`react@19.3.1`、`react-dom@19.3.1`、TypeScript strict、ESLint（next flat config）、Tailwind `4.3.3`
- `three@0.160.1`（r160，含 examples/jsm addons）、`jspdf@2.5.1`、`pdfjs-dist@3.11.174`、`xlsx@0.20.3`（`https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`，lockfile 含 integrity）、`zustand@5.1.0`
- dev：`vitest@5.1.2`、`@types/three@0.160.0`、`@types/node@^24`
- **不引入** `jspdf-autotable`（旧版加载但零调用）

### 4.2 目录结构

```
src/
  app/
    layout.tsx        # 内联 pre-hydration 脚本（m-ui/data-m-panel，防 FOUC）
    page.tsx          # Suspense + <ContainerLoaderApp/>
    globals.css       # 旧 CSS 全量 + tailwind 入口 + standalone 背景
    api/ai/chat/route.ts     # OpenAI 兼容代理（限流/校验/maxDuration）
    api/ai/status/route.ts   # {configured, model, visionModel}
    api/feedback/route.ts    # 反馈代理（限流/Origin/截断）
  components/
    app/              # ContainerLoaderApp / MobileTabs / MobileActionDock / ActionBar / EmptyHint
    setup/            # ContainerSetupCard / AdvancedOptions / TheoryCapacityBox
    goods/            # GoodsPanel / GoodsCard / PalletSettings / HandlingMarks / OrientationSelect / GoodsToolbar
    viewer/           # Viewer3D(组装) / useViewerScene / usePicking / Hud / PickInfo / capture
    results/          # SummaryArea / StrategyBox / WarningsBox / ContainerTabs / DetailTable
    manual/           # ManualPanel
    lab/              # AiLabPanel / AiDocButton
    feedback/         # FeedbackCard
    ui/               # HelpPop / SectionCard / PalletPlanSvg（共享）
  lib/
    packing/          # 引擎全家桶（见下）
      types.ts constants.ts client.ts
      engine.ts       # runPackingJob/pack/packBrick/packUniformGrid/finalizeContainer/buildItems（Worker 移植，逻辑零改动）
      validate.ts     # q/U/G/V/Y/X 支撑校验、K 整柜重校验、se 重算、le 重量分布、ae SpatialHash、validateGoodsInput(Z)
      orientation.ts  # te/ne/xe/be/resolveOrientationLock（朝向枚举/过滤/默认/锁定）
      theory.ts       # theoryCapacity（Mt 算法，纯函数，不写 store）
      pallet.ts       # T/R 层数、bt/Lt/vt 托盘布局/描述（供卡片预览与浮层共用）
      worker.ts       # 协议壳（ready/job/progress/result/error）
    exporters/ excel.ts pdf.ts
    importers/ excel.ts template.ts
    ai/ prompts.ts readDocument.ts client.ts
    i18n/ dictionary.ts useT.ts modules/*.ts   # 按模块命名空间追加
    colors.ts format.ts goods.ts goodsReducer.ts store.ts compute.ts manual.ts resultEdit.ts viewerCapture.ts
tests/packing/ parity.test.ts fixtures/*
docs/ contracts.md qa-*.md refactor-plan.md
.reference/           # 迁移证据（反混淆主逻辑/美化 Worker/拆分 CSS/标记/i18n/原件）
```

### 4.3 数据契约（已冻结于 `src/lib/packing/types.ts`，勿改；单位见下表）

```ts
// 关键点摘要（完整定义见 types.ts）
interface Goods { id; name; l,w,h:mm; weight:kg; qty:number|''; isPallet; pallet*:mm/kg; palletPerLayer; palletLayers; palletResolvedLayers; perPallet; perPalletManual; palletFace; allowRotate/thisWayUp/doNotStack/doNotRoll/noSideLay/noStand/sideTopOnly; priority:number; group; maxTopWeight:kg; maxLayers; orientation; palletLayerNote?; allowSide/allowSideTop/allowSideW/allowStandL/stackable/lockedOrientation? }
interface ContainerSpec { name; l,w,h,doorW,doorH:mm; maxLoad:克; sameSkuStackOnly?; uniformOrientation?; zonePacking?; zoneOverlap?:mm; noLooseOnPallet?; singleContainer?; balanceLength? }
interface PackingJob { goods:深拷贝快照; spec; gap:mm; order; sameSkuStackOnly; uniformOrientation; lang; planIndex; timeBudgetMs }
interface PackedItem { refId; name; L,W,H,x,y,z:mm; count; weight:克; priority; group; isPallet; colorKey; palletH;goodsH; faceLock; palletL/W; overhangL/W; stackable; maxTopWeight:克; maxLayers; allowRotate/allowSide/allowSideW/allowStandL/allowSideTop; lockedOrientation; allowedOrientations; baseStackable; sideTopDims; sideTop; loadAbove; stackDepth; _zone; _zoneIdx }
interface ContainerResult { index; items; usedWeight:克; usedVol:mm³; loadRate:0..1; warnings; spec; gap; interiorVol; maxLoad:克; weightBalance?{lengthRatio,widthRatio,innerWeight克,doorWeight克,leftWeight克,rightWeight克,cg{x,y,z}} }
interface PackingResult { containers; unplaced:(item+reason)[]; warnings; spec; gap; interiorVol; maxLoad:克; orderComparison?{order,containers,unplaced,loadRate,balance}[]; wonOrder?; autoFilled?{name,qty}; budgetExhausted?; rejectedOrders?; _plans?{desc,total,loadRate}[]; _planSel?; manual? }
```

**单位契约（写入类型注释 + 单测）**：store 尺寸恒 mm；`Goods.weight/palletWeight/palletMaxLoad/maxTopWeight` kg；`ContainerSpec.maxLoad`、`PackedItem.weight/maxTopWeight`、`usedWeight/innerWeight/...` 为克；`usedVol` mm³；`loadRate` 0..1。主线程构造 job 时仅 `maxLoad` 做 kg→克。

**Worker 协议**：`ready{version}`（仅握手校验；缓存失效由打包内容 hash 承担）→ job → `progress{phase: auto|packing|done}` ×N → `result{goods,result}`（goods 必须回写 store）或 `error{message,code}`。`planIndex`：点击「开始计算」归零；点击方案行改为目标索引后重算。快照语义：`PackingJob.goods` 为深拷贝，结果返回后与当前 goods JSON 比较，不一致丢弃结果并提示。

### 4.4 状态模型（zustand，`src/lib/store.ts` 已冻结，仅主线可增）

已含：`lang/unit/container/goods/mode/manual/manualErrorKeys/result/lastAuto/planIdx/computing/calcState/progress/activeContainer/detailCollapsed/shade/hudCollapsed/mobilePanel/isMobile/selection/focus/aiConfigured/aiModel` 与对应 setter、`selectExportEnabled` 派生（`result!=null && !(mode==='manual' && manualErrorKeys.length)`）。
跨面板动作约定：`setSelection`（3D 点选↔明细高亮）、`requestFocus`（明细双击→3D）、`setActiveContainer`（页签→3D/明细）、`switchPlan(i)`＝`setPlanIdx(i)`+`runAutoCompute()`、旋转/删除在 `lib/resultEdit.ts` 产出新 result 后经 `setResult` 落库并清空 `orderComparison/_plans`。计算编排在 `lib/compute.ts`（原 `ye`）。

## 5. 功能迁移映射（修正版权威）

| 功能 | 参考源（.reference/） | 目标 |
| --- | --- | --- |
| 默认货物/联动/归一 `k/S/input` | app:117-152, 387-485 | `goods.ts`+`goodsReducer.ts` |
| 朝向 `te/ne/xe/be/resolveOrientationLock` | app:743-899,1299-1353；worker:458-605 | `packing/orientation.ts` |
| 支撑/重校验/重量分布 `q/U/G/V/Y/X/K/se/le/ae/Z` | app:493-1074,709-728 | `packing/validate.ts` |
| 托盘层数/布局/预览 `T/R/H/bt/Lt/vt` | app:211-371,3185-3413 | `packing/pallet.ts` + `ui/PalletPlanSvg` |
| 理论容量 `Mt/St` | app:3414-3699 | `packing/theory.ts`（对传入 good 副本回写 palletResolvedLayers/perPallet，调用方传副本并落库——faithful 旧版副作用）+ `setup/TheoryCapacityBox` |
| 计算编排 `ye/ge/fe` | app:1105-1297 | `compute.ts` + `packing/client.ts` |
| 手动 `Le/ve/Me/$e` | app:1355-1768,4192-4345 | `manual.ts` + `manual/ManualPanel` |
| 结果 `Be/Ie/Pe/Te/He/Re`（Be=未装载聚合，非 3D） | app:1825-1978 | `results/*` |
| 3D `ht`（重建渲染）+ 拾取/HUD/浮层 | app:2000-3183,2097-2224 | `viewer/*` |
| 旋转/删除已选箱 | app:2097-2172 | `resultEdit.ts` + viewer UI |
| 模板/导入 | app:3832-3998 | `importers/*` + `goods/GoodsToolbar` |
| Excel 导出 | app:4398-4529 | `exporters/excel.ts` |
| PDF（Canvas+3D 截图） | app:4531-4733 | `exporters/pdf.ts`（经 `viewerCapture`） |
| 反馈 | app:4350-4396 | `feedback/*` + `api/feedback` |
| AI | app:4002-4191 | `lab/*` + `lib/ai/*` + `api/ai/*` |
| 移动端 `Pt/Rt/Ht` | app:3720-3792 + app.css:626-800 | `app/*` + layout 内联脚本 |
| 静态三语 | i18n-static.js | `i18n/modules/shell.ts`（A2 提取） |

## 6. 关键实现要点

### 6.1 引擎移植与等价性

- `worker.beauty.js` 机械移植：逻辑零改动，加类型；函数名保留；**移除 `currentPalletSpec()` 对 document 的默认取值**（改为必传参数或抛错）；`window.__clPlanIdx` 改为 job.planIndex 显式传递（Worker 协议壳中注入；`packUniformGrid` 读同名字段）。
- 主线程模块（validate/orientation/pallet/theory）与 Worker 共用同一实现；`validate.ts` 的 K/se 用于 3D 旋转/删除后重校验（旧版行为：旋转后重算该柜、可产生告警、清空方案对比）。
- Worker 打包：`new Worker(new URL('./worker.ts', import.meta.url), {type:'module'})`（dev/prod 双模式已验证；保留 public 回退预案，仅框架失效时启用）。
- 版本令牌：`PACKING_WORKER_VERSION（旧 cl-8e5896fa32 / 新 cl-next-1）` 用于 ready 握手校验（打包 hash 承担缓存失效，不使用 URL `?v=`）。

### 6.2 渲染与交互

- CSS 全量移植（globals.css），保留类名/变量/断点；Tailwind v4 只负责既有 utility；`space-y-*` 等需字面量出现在源码。
- 通知类交互（alert/confirm）保真；alert 语言按 §6.4 矩阵。
- `?lang=` 经 Suspense 包裹的 `useSearchParams`；`html.lang`/`document.title` effect 同步。
- 3D：three r160；renderer `preserveDrawingBuffer:true`；`registerViewerCapture({captureContainer})`（PDF 用）；全资源 dispose + 监听清理；相机重建回默认位（保真）；浮层文本经 React 转义（有意修复，勿双重转义）。
- 颜色：统一 `colorForGood(good.id)`（有意修复旧版 id/name 不一致）。
- 移动端：CSS 驱动 `html.m-ui[data-m-panel]`；React 只写 `documentElement` 属性；layout 内联防 FOUC；ActionBar 同一组件按端条件挂载；页签切换后触发 resize。

### 6.3 AI 实验室（完善启用）

- 客户端：`AiDocButton`（工具栏）→ pdf（pdfjs 3.11.174 提取前 20 页、≤24000 字符）；txt/csv/md 直读 ≤24000；png/jpg/webp → **客户端压缩（≤2048px，JPEG q0.85，单图 ≤2MB，1 图）** → dataURL；prompt 原样（app:4027），temperature 0.1/expected JSON 数组解析 `/\x5B[\s\S]*\]/`，≤50 行导入并**替换**清单，提示核对；AI 计算/解读 payload 与 prompt 原样（app:4134,4177），temperature 0.3/0.4。
- 代理 `/api/ai/chat`：入参 `{messages, temperature?, maxTokens?(≤4000), timeoutMs?(≤240000)}`；**images 仅接受 `data:image/(png|jpeg|webp);base64,`，每条消息 1 图、总共 ≤4 图，单图解 base64 后 ≤2MB、总 ≤8MB**；body `content-length` 预检 + 读取时字节上限（≤12MB，超限 413；12MB 仅自建 Node 生效，Vercel 平台约 4.5MB 由平台先拒）；上游超时统一 **240s**（服务端 AbortSignal，route `maxDuration=300`）；同源校验基于请求 Host（含 X-Forwarded-Host/Proto；`next start` 下 `nextUrl.origin` 恒为 localhost 不可用）或 `AI_ALLOWED_ORIGINS` 白名单；进程内固定窗口限流（IP 10 次/分，`AI_RATE_LIMIT_PER_MIN` 可配）；模型仅取 env（`AI_MODEL`/图片用 `AI_VISION_MODEL`）；上游仅 env `AI_BASE_URL`；`export const maxDuration = 300`；超时/上游 5xx → 502/504 中文错误；不记录正文/密钥。
- `/api/ai/status`：`{configured, model, visionModel}`（不含密钥）；未配置时 UI 明确提示「AI 服务未配置…」，按钮可用但点击提示。
- 旧版「1 图、250 字符?」等细节以 app:4009-4099 与 4134/4177 为准；AI 输出中文（prompt 固定中文，不改）。

### 6.4 i18n 与语言覆盖矩阵

- 字典按模块命名空间：`i18n/modules/{common,shell,setup,goods,viewer,results,manual,lab,errors}.ts`，`dictionary.ts` 聚合；A2 交付 common/errors/shell（含全部静态文案提取），W2 agent 仅追加自己命名空间；dev 下缺失 key console.warn。
- **三语**：静态标记文案、卡片/表单标签、结果区、导出 Excel 文案、页签、按钮、tooltip、帮助弹层、移动端。
- **旧版中文-only（保留中文，QA 豁免清单 `docs/i18n-scope.md`）**：Worker 错误、手动校验、旋转/删除 alert、托盘 note、3D 浮层、PDF 全部文案、反馈/AI 提示、`Z` 校验、导入告警。
- `html[lang=en|ja]` 触发的 CSS（adv-toggle ::after）随 `<html lang>` 同步生效——有意差异，入基线。

### 6.5 货物卡片联动规则表（goodsReducer，单测覆盖）

| 操作 | 效果（app:387-485） |
| --- | --- |
| doNotRoll 勾选 | allowRotate=false；orientation='auto'；sideTopOnly=false |
| thisWayUp 取消 | doNotRoll=false；noSideLay=false；noStand=false |
| thisWayUp 勾选 | noSideLay=true；noStand=true |
| noSideLay 且 noStand 均勾 | thisWayUp=true |
| allowRotate 勾选 | doNotRoll=false |
| noSideLay 勾选 | sideTopOnly=false |
| sideTopOnly 勾选且 !thisWayUp | noSideLay=false |
| 任一标记变更 | S() 归一 + 整卡重渲染 + `St()`（350ms 防抖重算理论容量，app:428-433） |
| isPallet 切换 | 重算 R/H（托盘预览）；**不重渲染朝向下拉（保真旧版残留）** |
| 尺寸/重量/托盘字段 | 500ms 防抖后：托盘预览(R/H) + 朝向下拉 + 理论容量（app:459-480） |
| 其他字段 | `St()`（350ms 防抖重算理论容量，app:481-483） |

### 6.6 有意差异清单（QA 基线）

1. `<html lang>` 同步（激活 en/ja CSS 文案）；2. 3D/HUD 配色统一 good.id；3. 浮层/明细等文本自动转义（XSS 修复）；4. 手动错误态导出禁用一致性修复；5. jsPDF/jsPDF 输出结构可能因环境差异（内容以渲染像素比较）；6. `space-y-*` 等由 Tailwind v4 生成（间距值一致）；7. 模板 xlsx 示例行：旧版源码嵌套数组缺陷只写入名称（仅 A2），新端按 24 列完整写入（QA1B-O-01，旧版缺陷修复）；8. UI 圆角矩形设计系统（v3 提交 d6b5e98）：卡片 10px/控件 6px/标签 4px，去除卡片内多层嵌套圆角，改以间隔+底色+分割线区分（用户要求，2026-12-04）。

## 7. 测试与等价性

### 7.1 引擎 parity（阻断级）

- harness：`tests/packing/`；oracle=`tests/legacy-worker/` 旧 Worker（自 baseline 复制，worker_threads 垫片已验证）；新引擎直接 import。
- 场景：≥20 固定（柜型×4 顺序、混装、托盘、6 朝向、标记矩阵、maxLayers/maxTopWeight、zonePacking±overlap、sameSkuStackOnly、uniformOrientation、单柜、autoQty、超门、超重、不可装、`_plans` 触发/不触发）+ ≥60 种子 fuzz。
- 口径：**`timeBudgetMs=20000`**（与线上一致；实测同场景 ~40-50ms，远低预算）。**结果场景**断言 `budgetExhausted===false` 且深比较 `result`+`result.goods`；**错误场景**（不可装/超门/超重等）比较 `error.message`/`error.code`。忽略白名单由 A1 核对后固定（旧 Worker finalize 已删除 hash/points/pointSet/supportLinks/_tag，预期无需白名单），不得扩大。
- 单位单测：cm/mm 双输入、maxLoad kg→克、导出单重 3 位小数、自动数量唯一性、单件 12000 上限。

### 7.2 浏览器与导出（QA-1 取证口径）

- 固定：Chrome 同一版本、视口 1440×900 与 375×812、DPR=1、深色 emulate、等待 rAF 稳定；截图证据 `.qa-evidence/`（忽略入库）；WebGL 允许颜色差 ≤2% 像素、结构 0 差异；记录 renderer 信息。
- Excel：SheetJS 解析后比较 sheet 名/列序/单元格值/数字格式；PDF：栅格化逐页比较（PDF 内容为图片）+ 页数 + 文件名。
- AI：本地 mock 网关（提供请求/响应样例脚本），断言请求 messages 结构（openai 格式、image_url dataURL）、超时、未配置降级。

## 8. 多 Agent 编排（文件所有权，W2 无目录交集）

### W0（主线，已完成）

脚手架（Next 16.5/Tailwind4/锁版依赖）、types/store/client/format/goods/compute/colors/viewerCapture、globals.css、layout/page、app 壳（ContainerLoaderApp/MobileTabs/ActionBar/…）、HelpPop、字典骨架、docs/contracts.md、README/.env.example、.gitignore（.env*/.qa-evidence）。

### W1（并行）

- A1（引擎）：`packing/engine.ts|worker.ts|validate.ts|orientation.ts|theory.ts|pallet.ts`、`tests/packing/**`（含 legacy-worker 夹具）、parity 全部通过（含 d 段单测）。
- A2（i18n）：`i18n/modules/{common,shell,errors}.ts`、dictionary 聚合完善、`docs/i18n-scope.md`（中文-only 豁免清单）、`?lang` 行为验证。

### W2（并行，目录互斥）

- B（设置/货物）：`components/setup/*`、`components/goods/*`、`goodsReducer.ts`、`importers/*`、`i18n/modules/{setup,goods}.ts`。
- C（3D）：`components/viewer/*`、`resultEdit.ts`、`i18n/modules/viewer.ts`；实现 `registerViewerCapture`。
- D（结果/手动/导出/反馈）：`components/results/*|manual/*|feedback/*`、`lib/manual.ts`、`exporters/*`、`api/feedback`、`i18n/modules/{results,manual}.ts`。
- E（AI）：`components/lab/*`、`lib/ai/*`、`api/ai/*`、`i18n/modules/lab.ts`。
- 共享库（validate/orientation/pallet/theory/colors/xlsx/format/goods/store/compute/viewerCapture）由 A1/主线交付，W2 只读 import；`GoodsToolbar` 由 B 预留 `<AiDocButton/>` 挂载点，E 的组件在 W3 由主线接线的办法改为：B 直接 import `@/components/lab/AiDocButton`（E 提供，W2 并行时该文件先行占位 stub，E 完成后自然生效——占位由主线在 W1 末提供）。

**W1 退出条件（放行 W2 的门禁）**：A1 parity 全绿（固定+fuzz，错误场景比对 message/code）；A2 字典三模块交付 + i18n-scope.md；主线完成放行补丁（goods 归一化公式、types 可空、planIdx 归零、computing 禁用导出、README/metadata、AiDocButton stub、PalletPlanSvg/SectionCard 归属）后 B/C/D 开工；E 可在 stub 就绪后先行。

### W3（主线）

组装 page/联调、PDF capture 接线、移动端、构建、浏览器烟雾。

### W4（并行 QA，隔离运行）

- QA-1（功能等价）：只读产品代码（可在 `.scratch/qa1/` 写临时脚本/夹具）；旧版 `.qa-legacy/` 静态服务端口 8788；新版 `next dev -p 3101`（独立启动）与 `next start -p 3102` 使用 W3 预构建产物；**QA-1 不运行 next build**；浏览器双端取证落 `.qa-evidence/`。
- QA-2（架构/质量）：独立 worktree `.qa-qa2/`（git worktree + 本机 node_modules 复用或 `npm ci`）；在自身 worktree 内独立构建（不与 QA-1 共享 `.next`）；静态检查+安全用例（§9.2）。
- 证据目录 `.qa-evidence/`；报告 `docs/qa-functional-report.md`、`docs/qa-architecture-report.md`。

### W5（修复-复核）

缺陷台账 `docs/qa-defects.md`（ID/严重度/file:line/复现/证据/状态 open/fixed/verified/reopened）；阻断/主要必修，次要由主线裁定；每修一个阻断必须新增 parity 或 QA 场景；复核=原缺陷步骤+触及模块直接回归+（引擎改动）全量 parity+lint/tsc/test/build；最大 3 轮；通过后记录结论、更新计划「决策变更」，方可宣告完成。

## 9. QA 章程（可执行版）

### 9.1 QA-1 功能等价场景（旧/新对照，全部取证）

1. 默认 40HQ + 1000×800×600 qty 空：自动数量估算→汇总 8 项/明细重量分布/告警与旧版一致（golden JSON 预落盘于 tests/fixtures/golden/，由主线在 W3 生成并随仓库提交）。
2. 混装三 SKU：orderComparison 4 行「采用」标记、柜页签、未装载 chip、双击/单击选中与浮层（**无 `_plans`**——断言不出现方案行）。
3. 单规格同尺寸多 SKU（不同 name）：`_plans` ≤3、推荐/当前徽章、点击方案行→Worker 重算→`_planSel` 高亮；混装/托盘场景断言无方案行。
4. 托盘全套参数：卡片预览 SVG/note/理论容量/3D 托盘；进叉方向 long/short 生效；**模板下载**（24 列表头三语、示例行、文件名）。
5. 运输标志矩阵 + 联动 + 朝向过滤 + 禁翻滚锁定；`sideTopOnly` 仅顶层侧放标注。
6. 手动：托盘拒绝/越界/重叠/支撑/层数/同类/禁散货/数量不一致/逐行错误/导入自动（跳过托盘+确认）/2000 上限；**清空手动行后结果仍在、导出仍可用（保真）；存在行错误时导出禁用；清空货物清单不清结果、导出仍可用（保真）**。
7. 3D：旋转成功与失败 alert、删除 confirm→未装载出现「手动从装载方案移除」、orderComparison 清空、相机回默认、HUD 折叠、墙体透明、标签裁剪、>2500 关闭阴影（构造 2600 箱）。
8. 导出：Excel 三 sheet/列/单重 3 位/汇总/未装载/文件名（解析比较）；PDF 页数/逐页栅格/3D 截图存在/文件名/中文文案/**未装载清单与仓库作业说明版块存在**。
9. 反馈：mock 上游 success/failure、空内容 alert、非法邮箱→空串断言（请求体）、4900 截断、成功清空、发送中禁用。
10. AI：未配置提示；mock 网关：读单（txt/图片 dataURL 结构/pdf 文本提取）、计算、解读、50 上限、替换货物提示；`http(s)://` 图→400、5 图→400、>2MB 图→400、超大 body→413、匿名高频→429。
11. i18n：en/ja/zh 全页截图；`?lang=xx`→zh；`<html lang>` 与 adv-toggle 文案；中文-only 豁免清单核对。
12. 移动端 375×812：三页签/操作坞/自动切页/单击定位/首屏无 FOUC/3D resize/深色。
13. 计算中：取消、30s 超时（mock）、版本不匹配（mock worker）、输入快照保护、按钮禁用/恢复、pagehide 终止。
14. 清理：无 legacy/CDN/importmap/`window.parent`；`.env` 未跟踪；baseline 可回溯。

### 9.2 QA-2 架构质量（判据）

- 结构/构建：`npm ci`、`lint`、`tsc --noEmit`、`npm test`、`build`、`start` 冒烟、dev 模式；worker/pdfjs chunk 存在且可加载；产物 grep 无 `AI_API_KEY`。
- 清理 grep（客户端源码/产物）：`container-loader.html|container-loader-worker.js|libs/|importmap|cdn.jsdelivr|unpkg|tailwind\.js|flattenParentShell|html\.embedded|window\.parent`；例外：`api.neutemu.com` 仅服务端、`.reference/` 与 docs 允许。
- 安全：AI 路由（无 body/超大/5 图/URL 图/GET→405/上游 5xx/超时/限流 429）；反馈路由（Origin/空/超长/mock 失败）；密钥不进客户端 bundle/RSC payload；`.env*` 忽略、`.env.example` 无真实密钥。
- 健壮性：SSR 无顶层 window/document；3D dispose 与监听清理（10 轮计算+切柜+旋转删除，`renderer.info.memory` 与 heap 快照对比）；错误路径保留旧方案。
- 质量：TS 无 `any` 泛滥（必要处 unknown+收窄）；新增 UI 无硬编码三语文案（中文-only 豁免清单除外）；无死代码/console 噪音。
- 转义：`<img onerror=alert(1)>`/`A&B`/引号/换行的货物名在浮层/明细/HUD/Excel/PDF 字面量显示。

## 10. 验收标准（全部可执行）

1. `npm ci && npm run lint && npx tsc --noEmit && npm test && npm run build && npm start`（冒烟：`/?lang=zh-CN` 计算一次、导出一份）全绿；`next dev` 同核心场景通过；
2. parity：固定场景 + fuzz 100% 一致（`timeBudgetMs=20000`、`budgetExhausted===false`）；
3. QA-1 场景 1-14 全部通过（证据落 `.qa-evidence/`、golden 在仓库）；
4. QA-2 无阻断/主要缺陷；清理 grep 通过；`.env` 未跟踪；
5. 视觉：桌面/移动/深色/三语与旧版基线 diff 通过（§6.6 差异清单除外）；
6. AI：mock 网关全流程 + 未配置降级；安全用例全过；
7. 边界：200 货物/12000 件/2000 手动箱/50 AI 行/20 PDF 页/4 图/4900 反馈/12MB body；
8. 仓库仅含新应用 + docs + .reference + baseline tag；**legacy 工作树与旧文件的删除仅在 W5 复核通过、确认不再需要双端对照后执行**（删除后仍可用 `git show baseline:` 取证）。

## 11. 风险与对策

| 风险 | 对策 |
| --- | --- |
| 混淆代码长尾分支遗漏 | QA-1 场景全覆盖 + golden 预落盘 + 双端对照；缺陷按台账修复 |
| Worker/框架运行时差异 | dev/prod 双模式烟雾为 W3 退出条件；public 回退预案 |
| 3D 视觉差异（GPU/纹理） | 固定浏览器/视口/DPR；像素阈值；记录 WebGL renderer |
| PDF 版式像素差 | 同浏览器栅格化对比；只允许抗锯齿级差异并记录 |
| xlsx 0.18.5→0.20.3 解析差异 | 夹具对比导入/导出；差异需解释并更新基线 |
| Vercel 4.5MB body | 客户端图片压缩 + 服务端 413 文案 + README 限制说明 |
| jsPDF 2.5.1 安全通告 | 仅本地生成（无解析面）；升级列为后续任务 |
| 时间预算影响等价性 | 小/中场景 + 断言非 budgetExhausted；大场景不纳入 parity |

## 12. 决策变更记录

| 日期 | 变更 | 原因 |
| --- | --- | --- |
| 2026-12-04 | v1 初稿 | — |
| 2026-12-04 | v2：PDF 改 Canvas+3D 截图、删除 autotable；`_plans` 语义修正；单位契约与完整字段契约；新增 validate/orientation/theory/pallet/colors/xlsx/resultEdit/viewerCapture 模块与所有权；parity 口径改为固定预算+断言；AI 代理安全收口；QA 场景重写；依赖锁版（three 0.160.1/jsPDF 2.5.1/pdfjs 3.11.174） | 并入两份计划 QA 报告（7 阻断全部修复） |
| 2026-12-04 | 手动错误态导出禁用、`html lang` 同步、颜色键统一、转义修复列为有意差异 | QA 报告 F-13/A-07/S-04 决策 |
