# 集装箱装柜计算器（Container Loader）

3D 集装箱装柜计算工具，支持自动装载、托盘规划、手动摆放、Excel/PDF 导入导出和中英日三语界面。Codex 助手可以读单，并通过 MCP 修改货物和柜源、计算装柜方案及切换 3D 结果。
本项目由原始离线单文件版（`git tag baseline` 可回溯）重构为标准 Next.js 架构。

## 技术栈

- Next.js（App Router）+ React + TypeScript（strict）+ Tailwind CSS
- three.js r160（3D 预览）、SheetJS xlsx（导入/导出）、jsPDF 2.5.1（PDF：Canvas 画页 + 3D 截图）、pdfjs-dist 3.11（AI 读单 PDF 文本）
- zustand（状态）、Vitest（引擎等价性测试）
- 浏览器和 MCP 复用 `src/lib/packing/` 装箱引擎。浏览器手动触发的计算在 Web Worker 中运行，遗留单柜输出由 `tests/packing/parity.test.ts` 校验。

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

- 自托管 Node.js 22.13+。执行 `npm run build`，再执行 `npm start`。Codex 子进程和 SQLite 由应用所在机器托管。
- Codex 与 MCP 路由接受同源浏览器请求和本机回环客户端请求。使用反向代理时，让代理覆盖客户端发送的 `X-Forwarded-*`，透传 Host，并关闭 SSE 缓冲。工作台端口需可从应用所在机器的 `127.0.0.1` 访问。

## Codex 助手（可选）

在应用运行帐号下安装并配置 Codex CLI。可用 `codex --version` 和 `/api/codex/status` 检查。本项目在 Codex CLI `0.174.0` 上验证。默认从 `PATH` 查找 `codex`，可在 `.env.local` 中用 `CODEX_BIN` 指定可执行文件。默认模型及图片能力来自本机 Codex 配置和模型目录。

打开工作台右上角的 Codex 助手即可发送指令。自动配柜和分析使用本地装柜引擎。多柜演示会替换当前货物清单及柜源，现有方案可先通过历史功能保存。

外部 MCP 客户端可连接 `http://127.0.0.1:3000/api/mcp`。使用 stdio 的客户端可将以下命令配置为 MCP 服务，工作目录设为本项目目录。

```sh
node scripts/mcp-server.mjs
```

自定义端口时，在该 MCP 客户端的环境变量中将 `CONTAINER_LOADER_MCP_URL` 设为实际地址。外部工具可显式传入 `clientId`，省略时使用最近活跃且仍连接的浏览器工作台。

## 目录结构

```
src/app/             # 页面、全局样式、Codex / MCP / 工作台 API
src/components/      # setup / goods / viewer / results / manual / lab / app 壳
src/lib/packing/     # 装箱引擎（TS 移植）+ Worker 协议壳
src/lib/codex/       # Codex App Server JSON-RPC、进程和会话
src/lib/mcp/         # MCP 工具、工作台同步和协议
src/lib/             # store、compute 编排、i18n、导入导出、format/goods 工具
tests/packing/       # 新旧引擎等价性测试（旧 Worker 仅作测试夹具）
```
