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
| `src/lib/packing/constants.ts` | 常量 + `PACKING_WORKER_VERSION（旧 cl-8e5896fa32 / 新 cl-next-2）` + 超时 |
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
| `components/ui/SectionCard.tsx` | 主线（已交付） | 通用分区卡片 |
| `lib/manual.ts` | D | `runManualCompute()` 全部客户端校验（原 $e；复用 validate/orientation） |
| `lib/xlsx shared` | 各自引用 `xlsx` npm 包 | 导入= B（importers/excel.ts+template.ts）；导出= D（exporters/excel.ts），互不 import |

i18n 追加协议：W2 各 agent 仅写自己命名空间文件（`modules/{setup,goods,viewer,results,manual,lab}.ts`，`export const dict: Record<string, DictEntry>`），`dictionary.ts` 由 A2 聚合；dev 缺失 key console.warn。

## 4. 组件互操作契约

- **单据导入**：货物工具栏提供手动 Excel/CSV 导入。报价单与装箱单可在 Codex 抽屉中作为附件发送，由 MCP 工具处理。独立「AI 读单」按钮已移除。
- **PDF ↔ 3D**：C 在 Viewer3D 挂载时 `registerViewerCapture`（captureContainer(i)：临时将该柜设为渲染对象 → render → `renderer.domElement.toDataURL('image/png')` → 恢复当前柜；期间抑制选中高亮）；D 的 exporters/pdf.ts 经 `getViewerCapture()` 调用；renderer 必须 `preserveDrawingBuffer:true`。
- **3D 选中 ↔ 明细**：`setSelection({containerIdx,itemIdx})`；明细行高亮由 selection 驱动；明细双击 `requestFocus(sel)` → Viewer3D 选中并展示浮层（相机不飞，保真）。
- **方案切换**：StrategyBox 点击方案行 → `setPlanIdx(i); runAutoCompute()`。
- **柜页签**：`setActiveContainer(i)` → Viewer3D 重渲染该柜、DetailTable 切换。
- **旋转/删除**：PickInfo 按钮 → `rotateItem/deleteItem` → `setResult(newResult)`（并保持 activeContainer/selection 合理重置），导出态经 selector 自动更新。

## 5. API Route 契约

### Codex 与单据附件

- `GET /api/codex/status` 返回进程版本、默认模型与档位、视觉模型、模型目录和 MCP 状态。`GET /api/codex/models` 返回 `{models}`，含各模型支持的档位和默认值。
- `POST /api/codex/chat` 接收 `{clientId, threadId?, prompt, fileIds?, imagePreviews?, attachment?: {name, content}, images?, model?, effort?, workspace?}`，返回 SSE。事件包括 `meta`、`turn_started`、`delta`、`tool_started`、`tool_completed`、`workspace_sync`、`ui_command`、`turn_completed`、`error`。
- `POST /api/codex/interrupt` 接收 `{threadId,turnId?}`，启动阶段支持按 `clientId` 停止。`POST /api/codex/threads` 接收 `{clientId,model?}` 并新建会话。`DELETE /api/codex/threads` 清除当前会话。
- `POST /api/codex/files` 以 `multipart/form-data` 接收 `clientId` 与原始 `file`，返回附件 ID、类型、字节数、SHA-256 和可选扫描 PDF 标记。`GET` 与 `DELETE /api/codex/files/[fileId]?clientId=…` 分别回读字节和删除附件。文件在 `UPLOAD_DIR`（默认 `data/uploads`）按工作台持久化，单文件最多 25 MiB，每个工作台保留最近 50 个文件，保存期限为 24 小时。
- 抽屉每轮支持 2 份文档加 4 张图片，通过 `fileIds` 引用原文件。Excel 读取所有非空工作表，PDF 提取前 20 页文本，扫描 PDF 的前 4 页可附带视觉页图。视觉输入单图解码后最多 2 MiB。聊天 API 兼容原有的 `attachment` 文本字段及 `images` 数据 URL。
- `/api/ai/chat` 和 `/api/ai/status` 已移除。Codex 和 MCP 路由接受同源浏览器或回环请求。

### MCP

- `POST /api/mcp` 实现 Streamable HTTP JSON-RPC 2.0，支持协议版本 `2025-06-18` 和 `2025-03-26`。`2025-06-18` 下的 JSON-RPC 2.0 请求数组是 Container Loader 的兼容扩展。请求数组支持 1–32 项，空数组及超限返回 `-32600`。每项独立校验工作台作用域。同一工作台的写请求按输入顺序串行，其他工作台、读操作及无状态方案比较可并行。回复按输入顺序排列并省略通知。仅有通知时返回 202，`GET /api/mcp` 返回 405。
- `initialize.instructions` 说明工作台绑定、单位、原生箱型及调用流程，并指向使用指南。`resources/list` 列出两个资源，`resources/read` 可读取 `container-loader://workspace/current`（当前工作台 JSON）和 `container-loader://guide/usage`（无需工作台绑定的 Markdown 指南）。尺寸用 mm，重量用 kg。有效方案装载率为 0–1，无效手动预览可能超过 1。
- `tools/list` 返回 27 个工具及其 JSON Schema。
  - 工作台与录入 `get_workspace_state`、`set_goods`、`update_good`、`remove_good`、`configure_fleet`、`import_cargo_document`、`read_uploaded_file`、`set_workspace_settings`。
  - 装柜与导出 `run_packing`、`get_theory_capacity`、`get_container_items`、`edit_packed_item`、`edit_slip_sheet`、`batch_add_slip_sheets`、`set_manual_plan`、`validate_manual_plan`、`export_packing_plan`。
  - 视图与历史 `select_container`、`focus_sku`、`open_panel`、`list_history`、`save_history`、`restore_history`、`update_history`、`delete_history`。
  - 批量操作 `run_batch_operations`、`batch_pack_scenarios`。
- `run_batch_operations` 顺序执行 1–50 个单工作台步骤。默认 `atomic: true` 和 `stopOnError: true`。原子模式一起提交工作台和历史，并合并 SSE 界面指令。纯视图和历史批次实时发送界面指令。任一步执行失败则回滚，返回各步结果及 `committed: false`。非原子模式可用 `stopOnError: false` 保留已成功的操作并继续执行。Excel Base64 只出现在步骤的结构化结果中。`save_history` 返回的 `item.id` 可用于后续调用。`list_history` 和 `read_uploaded_file` 须直接调用。
- `batch_pack_scenarios` 独立校验和并行计算 1–32 个方案。同时提供货物和柜源的方案使用默认工作台规则及显式覆盖项，其他方案继承当前工作台并可用 `goodPatches` 修改货物。完整货物和柜源的比较支持无状态调用。成功方案先按未装件数排序，再按 `rankBy` 比较，默认按柜数。可用 `applyBest` 或 `applyScenarioId` 将成功方案、输入配置及结果一次写入工作台。
- `run_packing` 和 `batch_pack_scenarios` 在复用的 Node.js `worker_threads` 池中计算。`PACKING_WORKER_CONCURRENCY` 支持 1–16，默认按可用并行度取最多 4。方案批次可用 `maxConcurrency` 进一步限制并发。单方案默认引擎预算 8 秒，超出其引擎预算 5 秒的任务由线程池终止。npm 的 `dev`、`test`、`build` 自动生成 `generated/packing-worker.cjs`，Next.js standalone 包含该文件。
- `scripts/mcp-server.mjs` 通过 JSONL 转发单条及批量消息。首次初始化完成后并行转发，独立请求可按完成顺序回复。`CONTAINER_LOADER_MCP_CONCURRENCY` 默认 8、范围 1–32，`CONTAINER_LOADER_MCP_TIMEOUT_MS` 默认 120,000 毫秒。标准输入关闭后会等待所有已排队和进行中的请求结束。
- `import_cargo_document` 的来源可单独指定 `fileId`、`spreadsheetBase64`（解码后最多 6 MiB）或 `content`（最多 200,000 字符），依此优先级读取。`fileId` 来自同一工作台的附件上传，无须再传文本。Excel 读取全部工作表，返回 `sheetCount`。附件提取返回 `truncated` 和 `scannedPdf`。`defaultUnit` 可选 `mm`、`cm`、`m`，默认 `mm`，JSON 行的 `weightUnit` 支持 `kg` 和 `g`。最多返回 200 条通过校验的货物，并报告跳过和截断的行数。首次可传 `{ "fileId": "…", "dryRun": true }`。预览与写入使用同样的货物校验。默认 `mode: "replace"` 会替换并清空结果和手动行，添加到现有清单时传 `mode: "append"`。没有可直接解析的有效货物时返回 `applied: false` 和 `needsExtraction: true`。`read_uploaded_file` 用 `offset` 和 `limit` 分页读取附件文本。
- `get_container_items` 返回 `resultRevision` 和每件的 `placementId`，供 `edit_packed_item` 做陈旧索引校验。手动结果导出前须通过当前草稿的校验。`export_packing_plan` 支持 `json`、`xlsx_base64`，以及无需结果的 `template_xlsx_base64`。
- `get_container_items` 同时返回柜内纸滑托 `slipSheets`、界面箱号 `cartonNumber`（从 1 开始）和所属 `slipSheetId`。`edit_slip_sheet` 要求指定柜号和对应的 `expectedRevision`。`create` 提交同柜散箱的 `itemIndices`（从 0 开始），`update`、`remove` 指定 `sheetId`。矩形纸滑托厚度和自重均为零，默认在 `door` 和 `yMax` 两侧各留 `overhangMm: 180` 的翻边，向上折至与箱壁成 `angleDeg: 10`。夹角范围为 0°（贴箱）到 90°（平铺）。`group` 为箱组外框，`blank` 为矩形纸滑托展开后的底角坐标和长宽，`riseMm` 与 `projectionMm` 分别为翻边的高度与水平投影。旧记录缺少夹角时采用 10°。
- `batch_add_slip_sheets` 按 `containerNumber`（从 1 开始）或 `index`（从 0 开始）处理一柜，`cartonsPerLayer: 3`、`layersPerSheet: 2` 是默认值。沿实际箱位匹配相邻、对齐的完整矩形箱组，跳过整托、已有成员和未成组箱。预览默认 `dryRun: true`，返回 `plannedSheetCount`、`sheets`、`coveredCartonCount`、`unassignedCartonNumbers` 和 `resultRevision`。相同规则加 `dryRun: false` 与 `expectedRevision` 一次写入，返回 `applied`、`addedSheetCount` 和 `slipSheetCount`。没有完整组时保留原版本。
- `/api/mcp/events?clientId=...` 使用 SSE 推送工作台快照或 UI 指令。快照带单调递增的 `updatedAt`，供聊天流和工作台事件流去重及重放。打开面板和查看总览使用纯 UI 指令。

### POST /api/feedback（D）

- 请求 `{text, email?, page?}`（客户端只传原文与联系方式；来源页面/时间在客户端拼接后 `slice(0,4900)`，与原版一致）；服务端再校验 text ≤4900、同源 Origin（同上，含 `FEEDBACK_ALLOWED_ORIGINS` 白名单）、固定窗口限流默认 5 次/分/IP（`FEEDBACK_RATE_LIMIT_PER_MIN` 可配）。
- 上游：`FEEDBACK_API_URL`（默认 `https://api.neutemu.com/store/contact`），头 `x-publishable-api-key: FEEDBACK_API_KEY`（默认内置原 publishable key），body `{name:'装柜计算器用户', email: 合法邮箱或'', company:'', topic:'装柜计算器需求反馈', message, website:''}`。
- 响应透传 `{success,message}`；上游非 JSON/5xx → `{success:false,message:'提交未成功，请稍后重试'}`。

## 6. 自测与取证

- 每 agent 完成：`npm run typecheck && npm run lint && npm run build`；A1 另跑 `npm test`（parity 全绿）。
- 对照旧版：`.qa-legacy/` 用 `npx http-server -p 8788` 打开 `http://127.0.0.1:8788/container-loader.html?lang=...`（浏览器）。
- W2 交付不得修改他人文件；接口不足只读记录并回报。
