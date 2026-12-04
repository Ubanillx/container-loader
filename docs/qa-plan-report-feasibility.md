# 装柜计算器 Next.js 重构计划 · 计划 QA 报告（技术可行性与风险）

> 说明：本报告的原执行 agent 在完成大部分实测后达到轮次上限未及落盘；报告由主线根据其留下的实验产物（`.scratch/planqa1/`）与实测记录重建。标注「已验证」的均可在产物中复查。
> 结论：技术栈可落地，无阻断级技术风险；关键口径（worker 打包、parity oracle、依赖版本、body 限制）已实证。

## 1. Worker 打包与 PDF Worker（已验证）

- `new Worker(new URL('./worker.ts', import.meta.url), { type:'module' })`：
  - `next dev`（Turbopack）通过：`.scratch/planqa1/next-demo/.next/dev/static/chunks/...worker_ts...js`；
  - `next build`（Turbopack 生产构建）通过：`.next/static/chunks/turbopack-worker-*.js`；
  - public 静态 worker（`public/legacy-worker.js`）路径亦验证可用（回退方案有效）。
- pdfjs-dist worker：构建产物中出现 `static/media/pdf.worker.min.*.mjs`（`new URL(..., import.meta.url)` 方式的资产被正确 emit）。
- 残余未验：真实浏览器中的 worker 消息往返与 pdfjs 运行时提取——列入实施期烟雾测试与 QA-1。

## 2. 等价性 oracle（已验证）

- `node:worker_threads` 垫片可行：`globalThis.self={onmessage,postMessage}`，无需 document；旧 Worker 内部 `const window={}` 自声明，`window.__clPlanIdx` 不依赖全局。
- 结果确定性：同一 job 连续两次运行结果哈希一致（`identicalAcrossRuns: true`），含 `_plans/_planSel/autoFilled/orderComparison`；美化版与压缩版 Worker 输出一致。
- 性能：35 柜 job 约 40–50ms 完成，`budgetExhausted:false`——远低于 25s clamp，parity 用小/中场景 + `timeBudgetMs=20000` 即可稳定全量比较（修正原「极大 timeBudget」口径）。
- 覆盖抽验：uniform（`_plans`=3、planSel=2 切换有效）、混装（无 `_plans`）、托盘（warnings=2）、自动数量（autoFilled qty=1840）均确定性复现。

## 3. 依赖与版本（已验证 + 决策）

- three：旧版 r160（`libs/three/three.module.js: REVISION='160'`）。npm `three@0.160.1` 安装后 `REVISION 160`，`three/examples/jsm/{controls/OrbitControls,environments/RoomEnvironment,geometries/RoundedBoxGeometry}.js` 均可导入。**决定：锁 0.160.1（视觉保真优先）**。
- jsPDF：旧版 2.5.1；旧 PDF 实际为「Canvas 手绘页 + 3D 截图 addImage」，不使用 autotable。**决定：锁 jspdf@2.5.1，删除 jspdf-autotable 依赖**（旧 HTML 虽加载 autotable 但代码零调用）。
- pdfjs-dist：旧版 3.11.174（`libs/pdf.min.js`）。**决定：锁 3.11.174**，workerSrc 本地打包。
- xlsx：旧内置 0.18.5（npm 最新版存在已知漏洞且 npm 不再更新）。**决定：官方 tarball xlsx@0.20.3（锁文件 integrity 校验），导入/导出等价性用夹具 QA 覆盖差异**；不再设计 exceljs 自动回退（差异需人工决策并重定基线）。
- Tailwind v4 类名覆盖：对 legacy 使用的 142 个 utility 类做生成检查——68 个由 app.css 自定义类覆盖；其余 `space-y-*` 等 v4 可正常生成（需在源码中以字面量出现）；`lab-title`/`legend-desktop` 为无样式 hook 类，无缺失风险。
- `useSearchParams + Suspense`（lang）demo 运行无错误。

## 4. Route Handler 请求体（实测）

- Next 16.5 Node 运行时 Route Handler 实测接受 6MB 与 20MB JSON 请求体（`{ok:true, received:20971531}`），无内置 1MB/4MB 限制。
- 但 Vercel 平台请求体上限约 4.5MB——AI 读单图片必须客户端压缩（建议 ≤2048px、JPEG/WebP、单图 ≤2MB），服务端仍需 content-length + 流式字节上限双保险。

## 5. 风险清单（更新）

| 风险 | 结论/对策 |
| --- | --- |
| Turbopack worker 运行时行为 | 已证打包可用；运行时往返列入实现期冒烟 + QA-1 双模式验证 |
| three r160 与 React 19/Next 兼容 | 无框架耦合（纯客户端 effect 内使用），已安装验证 |
| jsPDF 2.5.1 已知安全通告 | 仅本地生成 PDF（输入为自有数据，无 PDF 解析面）；升级 3.x 会改变输出结构，列为后续独立任务 |
| xlsx 0.20.3 解析差异 | 夹具对比导入结果/导出单元格逐项 QA |
| Vercel 4.5MB 请求体 | 客户端图片压缩 + 服务端上限 + README 部署说明 |
| WebGL 截图（preserveDrawingBuffer） | renderer 需开 preserveDrawingBuffer（旧版同），QA 用像素阈值比较 |
| 未验证的运行时项 | 明确列入 QA-1 首轮（worker 往返、pdfjs 提取、PDF 3D 截图） |
