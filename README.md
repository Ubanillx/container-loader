# 集装箱装柜计算器（Container Loader）

3D 集装箱装柜计算工具：自动装载、托盘规划、同规格网格排布方案（点击切换）、手动摆放、Excel/PDF 导入导出、三语界面（中/英/日）、AI 读单与方案解读。
本项目由原始离线单文件版（`git tag baseline` 可回溯）重构为标准 Next.js 架构。

## 技术栈

- Next.js（App Router）+ React + TypeScript（strict）+ Tailwind CSS
- three.js r160（3D 预览）、SheetJS xlsx（导入/导出）、jsPDF 2.5.1（PDF：Canvas 画页 + 3D 截图）、pdfjs-dist 3.11（AI 读单 PDF 文本）
- zustand（状态）、Vitest（引擎等价性测试）
- 装箱算法运行在 Web Worker 中（`src/lib/packing/`），与旧版逐字节等价（`tests/packing/parity.test.ts`）

## 运行

```bash
npm ci
npm run dev          # 开发（默认 3000 端口）
npm run build        # 生产构建
npm start            # 生产运行
npm run lint         # ESLint
npm run typecheck    # tsc --noEmit
npm test             # Vitest（含新旧引擎等价性）
```

语言切换：URL 参数 `?lang=zh-CN|en|ja`（默认中文）。

## 部署说明

- **标准 Node 部署**：`npm run build` 后 `npm start`（默认 3000 端口）。API 路由（`/api/ai/chat`、`/api/feedback`）需要 Node 运行时。
- **请求体限制**：自建 Node 下服务端上限 12MB（超出返回 413）；Vercel 平台请求体上限约 **4.5MB**，由平台先拒，AI 读单图片依赖客户端压缩（≤2048px / JPEG / 单图 ≤2MB）以适配。
- **函数时长**：AI 代理路由声明 `maxDuration = 300`（Vercel 套餐上限以内生效）；上游超时统一 240s。
- **反向代理**：同源校验基于请求 Host（支持 `X-Forwarded-Host`/`X-Forwarded-Proto`）；代理必须**覆盖（而非追加）** `X-Forwarded-*` 头并透传 `Host`；限流按 `X-Forwarded-For`/`X-Real-IP` 取 IP，请将服务置于可信反向代理之后（由代理写入这两个头）。
- 额外允许的跨源可用 `AI_ALLOWED_ORIGINS` / `FEEDBACK_ALLOWED_ORIGINS` 配置（逗号分隔）。

## AI 实验室配置（可选）

AI 读单 / AI 智能计算 / AI 方案解读通过服务端代理转发到 OpenAI 兼容网关（newapi / LiteLLM / Higress 等）：

```bash
cp .env.example .env.local
# 编辑 .env.local：
# AI_BASE_URL=https://your-gateway.example.com/v1
# AI_API_KEY=sk-...
# AI_MODEL=your-text-model
# AI_VISION_MODEL=your-vision-model   # 图片读单需要
```

未配置时 AI 功能会给出明确提示，不影响本地计算与导出。

## 需求反馈

反馈表单经服务端代理提交（`/api/feedback`）。默认转发至内置上游地址；可用 `FEEDBACK_API_URL` / `FEEDBACK_API_KEY` 覆盖（密钥仅存服务端）。

## 目录结构

```
src/app/             # 页面、全局样式、API Route（ai/feedback 代理）
src/components/      # setup / goods / viewer / results / manual / lab / feedback / app 壳
src/lib/packing/     # 装箱引擎（TS 移植）+ Worker 协议壳
src/lib/             # store、compute 编排、i18n、导入导出、format/goods 工具
tests/packing/       # 新旧引擎等价性测试（旧 Worker 仅作测试夹具）
```
