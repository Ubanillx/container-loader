# QA-2 架构与代码质量审计报告（只读）

> 审计对象：`C:\code\container-loader`，HEAD=`65474c6`（tag `baseline`=1863cfe 可回溯）。
> 审计方式：独立 worktree `.qa-qa2`（`git worktree add .qa-qa2 HEAD`）内 `npm ci` → `lint` → `tsc --noEmit` → `npm test` → `npm run build` → `next start` 安全用例；主工作树仅只读。未修改产品代码/配置/既有 docs。
> 审计日期：2026-12-04。审计人：QA-2（独立）。
> 结论：**不通过**——1 个阻断（自托管部署下两条 API 的同源校验失效）、0 主要、10 次要。

## 1. 审计结论表

| # | 审计项 | 结论 | 说明 |
| --- | --- | --- | --- |
| 1 | 标准结构（App Router / src / @ 别名 / TS strict / ESLint / 无遗留框架痕迹） | 通过 | App Router 齐备；`@/*` 生效；`strict:true`；lint 0 错误；无 pages/、无 importmap/CDN；仅 public 脚手架 SVG 属清理项（见 A-06） |
| 2 | 清理度（根工作树） | 通过（附次要） | 跟踪清单符合允许范围；清理 grep 仅测试夹具 + 1 处注释 + 1 处遗留 CSS（A-05）；`.env*`/`.scratch`/`.qa-*` 均被忽略；`baseline` 存在；`.reference` 已入库、`.scratch/.qa-*` 未入库；`git status` 有 1 个未提交 docs 改动（A-10） |
| 3 | 依赖 | 通过 | 运行时依赖全部精确锁版；xlsx 官方 tarball 且 lockfile 含 integrity；无 `jspdf-autotable`；`npm ls --depth=0` 干净；无未使用依赖 |
| 4 | 安全（路由） | **不通过** | 9/9 计划用例行为正确，但发现同源校验在 `next start` 生产部署下对非 localhost 主机一律 403（A-01 阻断）；限流可被伪造 XFF 绕过（A-02 次要） |
| 5 | 代码审查（worker 客户端/快照/selector/DOM/SSR/dispose/监听） | 通过 | 30s 看门狗、版本校验、error kind 齐全；快照保护有效；`__clPlanIdx` 仅剩注释；无顶层 window/document；dispose 覆盖 renderer/geometry/material/texture/事件/ResizeObserver/capture；全局监听均有清理 |
| 6 | i18n | 通过（附次要） | 核心 UI 无硬编码三语；中文-only 项均能在 `docs/i18n-scope.md` 找到旧版 file:line 依据；en/ja 无空值、无 TODO；占位符 1 处有意不对称（文档已解释）；字典文档计数漂移（A-07） |
| 7 | 一致性 vs 契约 | 通过（附次要） | types 单位注释齐全；错误码区间一致；反馈默认 key 仅服务端；`.env.example` 多 1 个未实现变量（A-03）、README 缺 Vercel 4.5MB 说明（A-04）、Worker `?v=` 偏差（A-09）、限流实现与"令牌桶"措辞不符（A-11） |
| 8 | 可维护性 | 通过（附次要） | 无 console.log、无 any、无 TODO/FIXME；worker/pdfjs 产物存在且可加载；13 个未使用字典键 + 4 个未使用导出为死代码（A-08） |
| 9 | 测试 | 通过 | 33 固定场景 + 60 固定种子 fuzz；`timeBudgetMs=20000`；结果场景断言 `budgetExhausted===false`；错误场景比对 message/code；legacy worker 夹具注释/README 明确测试用途 |
| 10 | 仓库卫生 | 通过（附次要） | worktree 仅主树 + `.qa-legacy` + `.qa-qa2`；无 >1MB 跟踪文件；`.qa-evidence` 忽略生效；主树仅 `M docs/refactor-plan.md` 未提交（A-10） |

通过项统计：10 项中 6 项无缺陷通过、3 项通过（附次要缺陷）、1 项不通过；缺陷合计 11 个（阻断 1 / 主要 0 / 次要 10）。

## 2. 缺陷表

| ID | 严重度 | 标题 | 证据（file:line） | 建议 |
| --- | --- | --- | --- | --- |
| QA2-A-01 | **阻断** | 同源校验用 `req.nextUrl.origin`：标准 `next start` 部署下该值固定为 `http://localhost:<port>`，任何通过域名/LAN IP 访问的浏览器请求均 403，AI 实验室与反馈在生产不可用 | `src/app/api/ai/chat/route.ts:50-63,182-184`；`src/app/api/feedback/route.ts:46-52,117-119`；根因 Next 运行时 `node_modules/next/dist/server/next-server.js:1321`（`initUrl = http://${fetchHostname}:${port}${req.url}`，不读 Host/X-Forwarded-Host）；实测见 §4.2：`Origin: http://127.0.0.1:3106` → 403、`Origin: http://localhost:3106` → 通过、`Host: example.com + Origin: http://example.com` → 403 | 改为基于显式期望源集合校验（如 `APP_ORIGIN`/`AI_ALLOWED_ORIGINS`）或启用 `experimental.trustHostHeader`/读取受信 `x-forwarded-host`；反馈路由需同样的可配置源白名单；补 Host 伪造场景集成测试 |
| QA2-A-02 | 次要 | 限流取 `x-forwarded-for` 首段且无可信代理配置，直接暴露时可伪造头绕过限流 | `src/app/api/ai/chat/route.ts:44-48,186-189`；`src/app/api/feedback/route.ts:40-44,121-127` | 增加"可信代理"开关/环境变量，默认仅用 `req.socket` 远端地址；或文档注明必须置于可信代理之后 |
| QA2-A-03 | 次要 | `.env.example` 声明 `AI_MAX_DURATION` 但全代码无引用（route 写死 `maxDuration=300`） | `.env.example:11-12`；`src/app/api/ai/chat/route.ts:4`；`git grep process.env.AI_MAX_DURATION` 0 命中 | 删除该变量，或在 README 说明其为平台构建期参数并移除误导 |
| QA2-A-04 | 次要 | README 未写 Vercel 4.5MB 请求体限制与 `maxDuration`（计划 §2/§6.3 明确要求 README 注明） | `README.md:1-54`（全文无 Vercel/4.5MB/maxDuration 字样）；`docs/refactor-plan.md:17,166` | 补「部署」小节：自建 Node 12MB 上限、Vercel ≈4.5MB 平台先拒、`maxDuration=300` |
| QA2-A-05 | 次要 | 清理不全：`globals.css` 残留嵌入父页面 hack 选择器 `html.embedded`（计划 §3.2 要求移除 embed hack） | `src/app/globals.css:27-29`（`html.embedded, html.embedded body {...}`） | 删除该规则与注释；重跑清理 grep 应仅剩测试夹具 |
| QA2-A-06 | 次要 | `public/` 保留 5 个未引用的 Next.js 脚手架 SVG | `public/file.svg`、`globe.svg`、`next.svg`、`vercel.svg`、`window.svg`；`git grep` src 内 0 引用 | 删除或替换为项目资产 |
| QA2-A-07 | 次要 | i18n 文档计数与实际漂移：文档称 289 key / 18 条中文占位；实际 301 key、29 条 zh=en=ja（其中 `goods.palletPlan*`/`palletLegend*` 5 条未登记，但语义已被 §3.4 豁免覆盖） | `docs/i18n-scope.md:18-36`（合计 289、待定 18）；`src/lib/i18n/modules/goods.ts:159-163`（5 条未登记）；实测脚本输出（§4.3） | 更新 §2 统计与「待定」清单；`docs/i18n-scope.md:162` 的 lab 10 key 说明保留为最新口径 |
| QA2-A-08 | 次要 | 死代码：13 个字典键无引用；4 个导出函数仅定义处出现 | 未用键：`common.collapse/expand`、`goods.aiDoc/orientationOption/templateFile/templateSampleName`、`manual.orientationOption/sideLayTop`、`results.orderBottom/orderDoor/orderInside/orderSide`、`viewer.doorLabel`；未用导出：`src/lib/compute.ts:13 isComputing`、`src/lib/packing/engine.ts:68 getPlanIndex`、`src/lib/ai/image.ts:21 dataUrlByteLength`、`src/lib/store.ts:208 newManualId` | 删除或标注保留原因；`goods.aiDoc` 与 `lab.docBtn` 语义重复需二选一 |
| QA2-A-09 | 次要 | 计划称 Worker 版本令牌用于 URL `?v=`，实现未附加；属计划-实现漂移（Turbopack 产物名带 hash，无实际缓存风险） | `docs/refactor-plan.md:37,116,152`；`src/lib/packing/client.ts:22-25`（无 `?v=`） | 更新计划措辞，或在 URL 上追加 `?v=PACKING_WORKER_VERSION` 保持语义一致 |
| QA2-A-10 | 次要 | 主工作树不干净：`docs/refactor-plan.md` 有未提交修改（状态行改为 W4 进行中） | `git status --porcelain` → ` M docs/refactor-plan.md`；`git diff` 仅 1 行状态段落 | W4 结束时提交或还原；不影响产品代码 |
| QA2-A-11 | 次要 | 限流实现为固定窗口计数器，契约/计划表述为"内存令牌桶"（边界时刻可 2 倍突发） | `docs/contracts.md:68`；`docs/refactor-plan.md:166`；`src/app/api/ai/chat/route.ts:26-42`（fixed window）；`src/app/api/feedback/route.ts:20-38` | 按契约改令牌桶，或修订文档用语并注明固定窗口语义 |

## 3. 关键验证与说明

### 3.1 构建与测试（`.qa-qa2`，干净 worktree，不含 next-env.d.ts / .env）
- `npm ci` 成功（exit 0）。
- `npm run lint` 成功（exit 0，无输出）。
- `npx tsc --noEmit` 成功（exit 0）。
- `npm test`：2 文件 45 用例全过（units 11 + parity 34；parity 含 33 固定 + 1 组 60 种子 fuzz，总耗时 20.25s）。
- `npm run build` 成功：`✓ Compiled successfully in 3.9s`，路由表 `/`、`/_not-found`、`/api/ai/chat`、`/api/ai/status`、`/api/feedback`。
- `npm ls --depth=0` 干净（18 项，无 extraneous/missing）。
- 说明：`next-env.d.ts` 被 `.gitignore:41` 忽略；干净 checkout 下 tsc 仍通过，build 后自动生成。可维持现状，但若 CI 先跑 `next typegen` 再 tsc 需注意生成顺序。

### 3.2 安全用例实测（`next start` 生产构建，端口 3106/3107/3108/3109）

| 用例 | 期望 | 实测 |
| --- | --- | --- |
| `/api/ai/chat` GET | 405 | 405 |
| 无 body / 非法 JSON | 400 | 400 |
| bad role | 400 | 400 |
| `http(s)` URL 图片 | 400 | 400 |
| 5 张图（每消息 1 图） | 400 | 400 `图片总数超过 4 张上限` |
| >2MB dataURL | 413 | 413 `单张图片超过 2MB 上限` |
| 13MB body | 413 | 413 `请求体超过 12MB 上限` |
| 上游不可达（127.0.0.1:9） | 502 | 502 |
| 上游慢响应 + `timeoutMs:1000` | 504 | 504（1.06s） |
| 限流 2/min 第 3 次 | 429 | 429（AI 与反馈均是） |
| 异源 Origin | 403 | 403 |
| 同源 Origin（localhost） | 通过 Origin 校验 | 502（走到上游连接，符合预期） |
| 同源 Origin（127.0.0.1 / 其他主机） | 通过 | **403（缺陷 A-01）** |
| `/api/ai/status` 无 env | 503/`configured:false` | 200 `{"configured":false,"model":null}`；chat 503 |
| `/api/ai/status` 有 env | `{configured,model}` | 200 `{"configured":true,"model":"m","visionModel":null}`（超集，见 O-02） |
| `/api/feedback` GET | 405 | 405 |
| 空 text / 5000 字 | 400 | 400（服务端拒绝，非截断；客户端先 `slice(0,4900)`） |
| 70KB body | 413 | 413 |
| 上游失败 | `{success:false,message}` | 200 `{success:false,"提交未成功，请稍后重试"}` |
| 密钥进客户端 | 0 命中 | `.next/static` 无 `AI_API_KEY`/无 key（按运行时前缀扫描 = 0）；页面 HTML/RSC 无 key |

> 说明 1（A-01 证据链）：`next start -p 3106` 下 `Origin: http://localhost:3106` 能通过（502=已到上游），而 `Origin: http://127.0.0.1:3106`、LAN IP、`Host: example.com + Origin: http://example.com` 全部 403。根因是 Next Node 服务器把 `initURL` 固定为 `http(s)://<fetchHostname>:<port><req.url>`（`node_modules/next/dist/server/next-server.js:1321`），`req.nextUrl.origin` 因此恒为 `http://localhost:3106`，与浏览器真实 Origin 不等。浏览器对同源 POST 也会发送 Origin，因此域名/反代部署下 `/api/ai/chat`、`/api/feedback` 必然 403；AI 只能靠 `AI_ALLOWED_ORIGINS` 显式列出外部源兜底，反馈路由无兜底配置。Vercel 平台未在本机验证，自托管（README 明示 `npm start`）确定受影响。
> 说明 2：实测反馈代理时默认上游可达，成功提交了 1 条内容为 `qa test feedback` 的测试请求（返回 `咨询已发送…`），特此记录为测试副作用；未提交任何真实个人信息。

### 3.3 清理 grep 与仓库卫生
- `git grep -nE 'container-loader\.html|container-loader-worker\.js|libs/|importmap|cdn\.jsdelivr|unpkg|tailwind\.js|flattenParentShell|html\.embedded|window\.parent' -- ':!docs' ':!.reference'` 命中：
  - `src/app/globals.css:29`（`html.embedded`，缺陷 A-05）；
  - `src/lib/packing/engine.ts:2`（注释，说明移植来源；可接受）；
  - `tests/packing/legacy-worker/container-loader-worker.js:4,8`、`tests/packing/parity.test.ts:4,17`（测试夹具，允许）。
- `git check-ignore -v`：`.env`、`.env.local`、`.scratch`、`.qa-legacy`、`.qa-qa2`、`.qa-evidence`（目录存在后）全部命中 `.gitignore:32-47`。
- `git cat-file -e baseline` 通过（1863cfe）；`.reference/` 12 个文件已入库；`git ls-files` 无 `.scratch/.qa-*` 条目；无 >1MB 跟踪文件。
- 依赖锁版：next 16.5.0 / react+react-dom 19.3.1 / three 0.160.1 / jspdf 2.5.1 / pdfjs-dist 3.11.174 / xlsx 0.20.3（`resolved=https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`，integrity `sha512-oLDq3jw7…`）/ zustand 5.1.0 / tailwindcss 4.3.3 / @tailwindcss/turbopack 4.3.3 / vitest 5.1.2；`jspdf-autotable` 在 lockfile 0 命中。
- 代码卫生：`console.log/debug/info` 0 命中（仅 i18n dev `console.warn` 两处：`dictionary.ts:51`、`useT.ts:18`）；`any` 0 命中；`TODO/FIXME` 0 命中（src）。
- 构建产物：`.next/static/chunks/turbopack-worker-1hrsqshz0gfey.js`（927B，200，application/javascript）+ `3-lsg2ksmwzzs.js`（41.6KB，含引擎错误文案）+ `pdf.worker.min.*.js`（1,087,212B，200）；PDF 用 worker 正常产出。

### 3.4 i18n 校验（脚本解析 9 个模块）
- 301 个 key，无重复、无空值、无缺失（`t("…")`/`translate(…,"…")` 共 288 个在用 key 全部存在）。
- 占位符一致性：仅 `setup.theoryPalletDetail` 的 zh 多 `{singlePerLayer}`（中文括号「交错码盘，单朝向仅 N 箱」），en/ja 为完整句不含该变量，符合 `docs/i18n-scope.md:145` 说明，属有意为之。
- zh=en=ja 共 29 条：18 条文档登记「待定」+ `lab.cardTitle/notConfigured`（§6 已登记）+ 4 条语言中性列头（`manual.col*`，§2 已登记）+ 5 条 `goods.palletPlan*/palletLegend*`（未登记，依 §3.4 豁免，见 A-07）。
- 未使用 key 13 个（见 A-08）。

## 4. 命令与输出摘录

### 4.1 隔离构建
```
$ git worktree add .qa-qa2 HEAD
Preparing worktree (detached HEAD 65474c6)
$ cd .qa-qa2 && npm ci            # exit 0
$ npm run lint                    # exit 0（无输出）
$ npx tsc --noEmit                # exit 0
$ npm test
 Test Files  2 passed (2)
      Tests  45 passed (45)       # units 11 + parity 34（33 固定 + 60 种子 fuzz）
$ npm run build
✓ Compiled successfully in 3.9s
Route (app)
┌ ƒ /
├ ○ /_not-found
├ ƒ /api/ai/chat
├ ƒ /api/ai/status
└ ƒ /api/feedback
```

### 4.2 安全用例（节选）
```
ai-chat GET: 405 {"error":"Method Not Allowed"}
ai-chat bad role: 400 {"error":"请求格式错误：role 不受支持"}
ai-chat url image: 400 {"error":"图片仅支持 data:image/(png|jpeg|webp);base64 格式"}
ai-chat 5 images: 400 {"error":"图片总数超过 4 张上限"}
ai-chat >2MB image: 413 {"error":"单张图片超过 2MB 上限，请压缩后重试"}
ai-chat bad origin: 403 {"error":"来源不被允许"}
ai-chat valid (upstream 127.0.0.1:9): 502 {"error":"无法连接 AI 服务，请检查服务状态与网络"}
ai-status: 200 {"configured":true,"model":"m","visionModel":null}
feedback empty text: 400 {"success":false,"message":"反馈内容不能为空"}
feedback long text: 400 {"success":false,"message":"反馈内容过长（上限 4900 字符）"}
13MB body: 413 {"error":"请求体超过 12MB 上限"}
70KB feedback: 413 {"success":false,"message":"请求体过大"}
timeout 504: 504 in 1.061893s {"error":"AI 请求超时，请稍后重试"}
rate limit (2/min): ai#1 502 / ai#2 502 / ai#3 429；fb#1 200 / fb#2 200 / fb#3 429
unconfigured: 200 {"configured":false,...}；chat 503
page /?lang=en: 200 | title-en: true | pk leak: false | AI key leak: false
page /?lang=ja: 200 | title-ja: true；page /?lang=xx: 200
--- A-01 证据 ---
Origin http://127.0.0.1:3106  -> 403
Origin http://localhost:3106  -> 502   （通过 Origin 校验，上游不可达）
Host: example.com + Origin http://example.com -> 403
Referer http://127.0.0.1:3106/?lang=en -> 403
```

### 4.3 i18n / 清理 / 卫生（节选）
```
TOTAL keys: 301
DUPLICATES: none
PLACEHOLDER MISMATCH: setup.theoryPalletDetail（zh 独有 {singlePerLayer}，有意）
en/ja identical to zh count: 29
MISSING (used but not defined): none
unused keys count: 13
empty values: none
git check-ignore: .env/.env.local/.scratch/.qa-legacy/.qa-qa2/.qa-evidence 全部命中
git status --porcelain:  M docs/refactor-plan.md
git worktree list: 主树 65474c6 / .qa-legacy 1863cfe / .qa-qa2 65474c6
grep -R "pk_" .next/static: 0（运行时密钥前缀）；src 仅 api/feedback/route.ts（服务端常量，允许）
```

## 5. 观察项（非缺陷但需知悉）

- O-01 Turbopack 额外产出 `.next/static/media/worker.<hash>.ts`（原始 TS 文本 1202B，以 `video/mp2t` 提供，仅被 SSR 模块图 `next/server/chunks/ssr/...` 注册）；客户端实际 Worker 走 `turbopack-worker-*.js` 引导块（参数含依赖块清单）加载 `3-lsg2ksmwzzs.js` 引擎块。无功能影响，但该 `.ts` 资产属易误解产物，可在 Next 升级时复查是否消失。
- O-02 `/api/ai/status` 额外返回 `visionModel`（`src/app/api/ai/status/route.ts:12`），为契约超集；客户端已使用，建议同步更新 `docs/contracts.md:72`。
- O-03 Origin 缺失的请求放行（`chat/route.ts:59-60`、`feedback/route.ts:50-51`）是脚本/健康检查所需的有意设计，但也意味着非浏览器客户端可直接调用代理（仅受 IP 限流约束），需与 A-02 一并考虑。
- O-04 本机 Git 内容过滤器：工作树内反馈默认 key 与 HEAD blob 不同（工作树为运行时真实值，blob 为任务预期 `pk_e9a96c03…` 形式）；`src`/`.next/static` 扫描均未发现 key 泄漏（服务端 bundle 允许）。部署构建需确认过滤器不影响 key 的最终取值。
- O-05 `AGENTS.md` 已入库（Next 自动维护的 agent 规则块），不在允许清单字面范围内但属根级元数据文件，可接受。
- O-06 `tests/packing/legacy-worker/container-loader-worker.js:1-10` 头部未字面写「仅测试用」，但 `parity.test.ts:4-7` 与 `README.md:53` 已明确仅作 oracle/测试夹具，可视为通过。
- O-07 `next-env.d.ts` 被忽略；干净 checkout 下 tsc 通过（已验证），build 自动生成。若后续引入依赖 `.next/types` 的 typegen 流程需调整顺序。
- O-08 `.reference/legacy.html` 等旧资产入库属计划允许的迁移证据，未计入大文件误提交。

## 6. 结论与建议优先级

1. **必修（阻断）**：QA2-A-01。建议在 W5 第一轮修复：Origin 判断改为可配置白名单（如 `APP_ORIGIN`，默认从 `x-forwarded-host`/`host` + 协议推导并校验），两条路由共用同一工具函数，并补充「非 localhost 同源」集成用例；不得以 `trustHostHeader` 单开关替代白名单校验。
2. **随修（次要）**：A-02/A-03/A-04 与安全/文档直接相关，建议同轮处理；A-05/A-06/A-08 为清理项；A-07/A-09/A-11 为文档/措辞对齐；A-10 在 W4 收尾提交。
3. 构建、lint、tsc、单测、parity、产物与密钥隔离均通过；在 A-01 修复前，本报告判定 QA-2 **不通过**。

> 附件说明：本报告的实测脚本位于 `.qa-qa2/.qa-security-check.mjs`、`.qa-qa2/.qa-i18n-check.mjs`（worktree 内，未入库）；`.qa-qa2` 保留供 W5 复核复用。所有自启服务（3106-3109/3199）已停止。
