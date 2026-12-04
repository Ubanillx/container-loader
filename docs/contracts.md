# 实施契约 v2（多 Agent 并行开发基准）

> 与 `docs/refactor-plan.md` v2 配套。冻结物不得单方修改；契约变更必须回报主线并更新本文件。
> 行为唯一准绳：`.reference/app.deobf.js`（主逻辑）、`.reference/worker.beauty.js`（算法）、`.reference/body.html`（标记）、`.reference/i18n-static.js`（静态三语）、`.reference/app.css`（已入 globals.css）。定位用 `.reference/function-index-*.txt`、`.reference/event-index.txt`、`.reference/i18n-extracted.json`（130 组三语三元组）。

## 0. 通用约定

- UI 组件均为客户端组件（`"use client"`）；状态经 `useAppStore`；文本经 `useT()`；格式化经 `@/lib/format`；配色经 `@/lib/colors`。
- 不直接 DOM 查询（无 getElementById）；根元素属性（`html.m-ui`/`data-m-panel`/`lang`）只在 `ContainerLoaderApp`/layout 内联脚本处理。
- 样式类名沿用旧类（tool-card/fld/btn/...）；Tailwind utility 必须字面量出现（勿拼接）。
- 逻辑逐函数对照 deobf；注释仅解释非显然的保真取舍。
- 完成条件：`npm run typecheck`、`npm run lint` 无新增错误；`npm run build` 通过；无 console.log（i18n dev 警告除外）。

## 1. 冻结物（主线所有，只读）

| 文件 | 内容 |
| --- | --- |
| `src/lib/packing/types.ts` | 全量数据契约（单位注释，见计划 §4.3） |
| `src/lib/packing/constants.ts` | 常量 + `PACKING_WORKER_VERSION（旧 cl-8e5896fa32 / 新 cl-next-1）` + 超时 |
| `src/lib/packing/client.ts` | `runPackingJob(job,{onProgress,onResult,onError(message,kind)}) => {cancel}`；30s 看门狗；版本校验；错误 kind=timeout/version/load/worker |
| `src/lib/store.ts` | 状态与 setter（见 §2）；`selectExportEnabled` |
| `src/lib/format.ts` | num/count/kgToGrams/gramsToKg/formatKgText/dimToDisplay/dimInputToMm/dimLabel/escapeHtml |
| `src/lib/goods.ts` | CONTAINER_TYPES/DIM_FIELDS/createGoods/normalizeHandlingMarks/toggleHandlingMark/applyNumberField/isValidGoodSize/validateGoodsListForCompute |
| `src/lib/compute.ts` | `runAutoCompute()` / `cancelAutoCompute()`（原 ye/ge/fe；快照比对、禁用态、移动端切页） |
| `src/lib/colors.ts` | `colorForGood(id)`、`shadedColor(base,item)`（统一 id 配色，有意修复） |
| `src/lib/viewerCapture.ts` | `registerViewerCapture({captureContainer})`（PDF 用） |
| `src/app/globals.css`、`layout.tsx`、`page.tsx`、`components/app/*` | 外壳 |
| `src/components/ui/HelpPop.tsx` | 帮助弹层（hover/focus/click/.open/点外关） |

## 2. store 摘要

字段：`lang/unit/container/goods/goodsSeq/mode/manual/manualSeq/manualErrorKeys/result/lastAuto/planIdx/computing/calcState/progress/activeContainer/detailCollapsed/shade/hudCollapsed/mobilePanel/isMobile/selection/focus/aiConfigured/aiModel`。
常用：`patchContainer/updateGoods(id,updater)/replaceGoodsList/setMode/setManual/setManualErrorKeys/setResult/setLastAuto/setPlanIdx/setComputing/setCalcState/setProgress/setActiveContainer/setDetailCollapsed/setShade/setHudCollapsed/setMobilePanel/setSelection/requestFocus/clearFocus/resetAfterResult/setAiStatus/nextGoodsId/nextManualId`。
单位：goods 尺寸恒 mm；container 恒 mm；job 构造时仅 maxLoad kg→克。

## 3. 共享库所有权（W1 交付，W2 只读）

| 模块 | 所有者 | 导出（关键） |
| --- | --- | --- |
| `packing/engine.ts` | A1 | `runPackingJob(job)`（Worker 内部）、`buildItems`、`finalizeContainer`、`pack` 等；逻辑零改动 |
| `packing/validate.ts` | A1 | `validateGoodsInput`(Z)、`revalidateContainer`(K)、`recomputeContainer`(se)、`computeWeightBalance`(le)、`SpatialHash`(ae)、支撑检查(q/U/G/V/Y/X) |
| `packing/orientation.ts` | A1 | `orientations`(te)、`resolveOrientationLock/ne`、`buildOrientationOptions(xe)`、`defaultOrientation(be)` |
| `packing/theory.ts` | A1 | `theoryCapacity(container,gap,good)`（对传入 good 副本回写 palletResolvedLayers/perPallet，faithful 旧版；调用方 responsible 传副本经 updateGoods 落库） |
| `packing/pallet.ts` | A1 | `resolvePalletLayers(T)`、`resolvePerPallet(R)`、`palletLevelLayoutUI(bt)`、`palletPlanSvg(Lt)`、`palletPlanText(vt)`（React 版 SVG 由 B 在 ui/PalletPlanSvg 复用） |
| `i18n/modules/common.ts|shell.ts|errors.ts` | A2 | 三语字典；`docs/i18n-scope.md` 中文-only 豁免清单 |
| `lib/resultEdit.ts` | C | `rotateItem(result,cIdx,iIdx)`、`deleteItem(result,cIdx,iIdx)` → 新 result（经 validate.ts K/se；清空 orderComparison/_plans；删除推入 unplaced） |
| `components/ui/PalletPlanSvg.tsx` | A1（与 pallet.ts 同交付） | React 版托盘俯视图（对应旧 Lt）；C 的 PickInfo 与 B 的卡片共用 |
| `components/ui/SectionCard.tsx`、`components/lab/AiDocButton.tsx`（stub） | 主线（已交付） | AiDocButton 由 E 在 W2 覆盖实现，接口不变 |
| `lib/manual.ts` | D | `runManualCompute()` 全部客户端校验（原 $e；复用 validate/orientation） |
| `lib/xlsx shared` | 各自引用 `xlsx` npm 包 | 导入= B（importers/excel.ts+template.ts）；导出= D（exporters/excel.ts），互不 import |

i18n 追加协议：W2 各 agent 仅写自己命名空间文件（`modules/{setup,goods,viewer,results,manual,lab}.ts`，`export const dict: Record<string, DictEntry>`），`dictionary.ts` 由 A2 聚合；dev 缺失 key console.warn。

## 4. 组件互操作契约

- **GoodsToolbar ↔ AI**：B 在工具栏渲染 `<AiDocButton/>`（`@/components/lab/AiDocButton`，E 提供；主线在 W1 末放 stub，E 覆盖实现）。B 不再自行实现 AI 按钮逻辑。
- **PDF ↔ 3D**：C 在 Viewer3D 挂载时 `registerViewerCapture`（captureContainer(i)：临时将该柜设为渲染对象 → render → `renderer.domElement.toDataURL('image/png')` → 恢复当前柜；期间抑制选中高亮）；D 的 exporters/pdf.ts 经 `getViewerCapture()` 调用；renderer 必须 `preserveDrawingBuffer:true`。
- **3D 选中 ↔ 明细**：`setSelection({containerIdx,itemIdx})`；明细行高亮由 selection 驱动；明细双击 `requestFocus(sel)` → Viewer3D 选中并展示浮层（相机不飞，保真）。
- **方案切换**：StrategyBox 点击方案行 → `setPlanIdx(i); runAutoCompute()`。
- **柜页签**：`setActiveContainer(i)` → Viewer3D 重渲染该柜、DetailTable 切换。
- **旋转/删除**：PickInfo 按钮 → `rotateItem/deleteItem` → `setResult(newResult)`（并保持 activeContainer/selection 合理重置），导出态经 selector 自动更新。

## 5. API Route 契约

### POST /api/ai/chat（E）

- 请求：`{messages:[{role:'user'|'system', content:string, images?:string[]}], temperature?:number, maxTokens?:number(≤4000), timeoutMs?:number(≤240000)}`
- 校验：body content-length ≤12MB（无 content-length 则读取上限同值，超限 413；12MB 仅自建 Node 生效，Vercel 平台约 4.5MB 由平台先拒）；images 仅 `^data:image/(png|jpeg|webp);base64,`，每消息 1 图、总共 ≤4 图、单图解 base64 后 ≤2MB、总 ≤8MB；role 白名单；同源校验基于「Origin/Referer 与请求 Host（含 X-Forwarded-Host/Proto；默认端口按 URL 语义归一化）推导源一致」或命中 `AI_ALLOWED_ORIGINS` 白名单，否则 403（`next start` 下 `nextUrl.origin` 恒为 localhost，不可用于同源判断——见 src/lib/server/requestOrigin.ts）；进程内固定窗口限流（60s）默认 10 次/分/IP（`AI_RATE_LIMIT_PER_MIN` 可配）否则 429。
- 上游：`${AI_BASE_URL}/chat/completions`，`Authorization: Bearer ${AI_API_KEY}`；模型 `AI_VISION_MODEL`（有图）否则 `AI_MODEL`；`stream:false`；`max_tokens`；超时 AbortSignal 统一 **240s**（请求 timeoutMs 仅可缩短）；route `export const maxDuration = 300`；12MB body 上限仅自建 Node 生效（Vercel 平台约 4.5MB 由平台先拒）。
- 响应：`{text}`；错误 `{error}` 中文：未配置 503、校验 400/413/403/429、上游 502、超时 504。
- `export const maxDuration = 300`；GET → 405。
- GET /api/ai/status → `{configured:boolean, model:string|null, visionModel:string|null}`。

### POST /api/feedback（D）

- 请求 `{text, email?, page?}`（客户端只传原文与联系方式；来源页面/时间在客户端拼接后 `slice(0,4900)`，与原版一致）；服务端再校验 text ≤4900、同源 Origin（同上，含 `FEEDBACK_ALLOWED_ORIGINS` 白名单）、固定窗口限流默认 5 次/分/IP（`FEEDBACK_RATE_LIMIT_PER_MIN` 可配）。
- 上游：`FEEDBACK_API_URL`（默认 `https://api.neutemu.com/store/contact`），头 `x-publishable-api-key: FEEDBACK_API_KEY`（默认内置原 publishable key），body `{name:'装柜计算器用户', email: 合法邮箱或'', company:'', topic:'装柜计算器需求反馈', message, website:''}`。
- 响应透传 `{success,message}`；上游非 JSON/5xx → `{success:false,message:'提交未成功，请稍后重试'}`。

## 6. 自测与取证

- 每 agent 完成：`npm run typecheck && npm run lint && npm run build`；A1 另跑 `npm test`（parity 全绿）。
- 对照旧版：`.qa-legacy/` 用 `npx http-server -p 8788` 打开 `http://127.0.0.1:8788/container-loader.html?lang=...`（浏览器）。
- W2 交付不得修改他人文件；接口不足只读记录并回报。
