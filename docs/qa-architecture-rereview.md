# QA-2 架构/质量复核（第二轮，只读）

> 复核对象：`C:\code\container-loader`，被复核修复 commit **f10c36b**（基线 65474c6）。
> 方式：独立 worktree `.qa-qa2`（`checkout --detach f10c36b`，`npm ci` 全新安装）内 `lint`/`tsc --noEmit`/`npm test`/`npm run build` + `next start -p 3110/3111` 实测；主工作树仅只读（未修改产品代码）。
> 复核日期：2026-12-04。复核人：QA-2（独立）。
> 上游台账：`docs/qa-defects.md`（修复轮次 1）；首轮报告：`docs/qa-architecture-report.md`。

## 1. 复核判定摘要

- **原阻断 QA2-A-01：已关闭（verified）**——Host / X-Forwarded-Host 推导 + 白名单实现正确，生产构建下 7 组必测向量全部符合预期，未发现浏览器可利用的绕过组合。
- **次要项 10/10 关闭**（A-02..A-11），观察项 O-02 关闭；其中 A-07/A-08 修复引入 3 处文档 key 名失真（新问题 N-01，次要，不影响运行时）。
- **直接回归全绿**：lint / tsc / 45 用例 / build 全通过；清理 grep 仅剩测试夹具注释；忽略规则、环境变量、README 部署节、密钥隔离均符合。
- **新问题 3 个**：N-01（次要/文档）、N-02（次要/默认端口归一化边界）、N-03（观察/XFH 信任与代理措辞）。
- **复核判定：通过。**

## 2. 原缺陷逐项结论表

| ID | 严重度 | 原缺陷（首轮） | 复核结论 | 关键证据 |
| --- | --- | --- | --- | --- |
| QA2-A-01 | 阻断 | 同源校验用 `req.nextUrl.origin`（`next start` 恒 localhost），域名/LAN 访问两条 API 全部 403 | **verified**（关闭） | `src/lib/server/requestOrigin.ts:10-37`；`src/app/api/ai/chat/route.ts:161-163`；`src/app/api/feedback/route.ts:102-104`；§3 实测矩阵 23 组全部符合 |
| QA2-A-02 | 次要 | XFF 可伪造绕过限流 | fixed（文档收口，成立） | 两路由 `clientIp` 注释（chat:45、feedback:41）；`README.md:32` 明确须置于可信反代之后；代码未改属合理约定 |
| QA2-A-03 | 次要 | `.env.example` 的 `AI_MAX_DURATION` 未实现 | fixed | 根 `.env.example` 已删除（仅剩 10 个变量）；全仓 `AI_MAX_DURATION` 仅命中 `.scratch/` 脚手架（gitignored）与历史 docs |
| QA2-A-04 | 次要 | README 缺 Vercel 4.5MB/maxDuration/反代说明 | fixed | `README.md:27-33`「部署说明」节，4 项要点齐备 |
| QA2-A-05 | 次要 | `globals.css` 残留 `html.embedded` | fixed | `git grep html\.embedded src` 0 命中；构建产物 CSS 0 命中；`.tool-shell` 等选择器仍在 47.9KB CSS 中 |
| QA2-A-06 | 次要 | `public/` 5 个脚手架 SVG | fixed | `git ls-files public` = 0；`public/` 已空；src 无 SVG 引用 |
| QA2-A-07 | 次要 | i18n 文档计数漂移 | fixed（计数已核验；残留 3 处 key 名失真 → N-01） | 脚本实测 292 key / 29 同形 / 0 重复 / 0 空值，与 `docs/i18n-scope.md:29` 一致；`docs/i18n-scope.md:31,33,127,145` 存在失真 key 名 |
| QA2-A-08 | 次要 | 13 未用字典键 + 4 未用导出 | fixed（驳回成立） | 9 键已删且 0 引用；`isComputing`/`getPlanIndex`/`newManualId` 已删、`dataUrlByteLength` 去导出（仍有内部调用 `image.ts:98`），均 0 外部引用；`results.order*` 驳回成立（§4） |
| QA2-A-09 | 次要 | 计划称 Worker URL `?v=`，实现未加 | fixed | `docs/refactor-plan.md:37,152` 改为「令牌仅 ready 握手，hash 承担缓存失效」 |
| QA2-A-10 | 次要 | 计划文档未提交 | fixed | f10c36b 已含 `docs/refactor-plan.md` 等提交；复核起点主树仅 1 个未跟踪台账文件（复核期间被并行 W5 工作再次改动，见 §6 注） |
| QA2-A-11 | 次要 | 「令牌桶」措辞与固定窗口实现不符 | fixed | `docs/contracts.md:68,76`、`docs/refactor-plan.md:166` 均改为「进程内固定窗口（60s）」 |
| QA2-O-02 | 观察 | status 多返回 visionModel，契约未同步 | fixed | `docs/contracts.md:72`、`docs/refactor-plan.md:71,167` 已为 `{configured, model, visionModel}`；`src/app/api/ai/status/route.ts:9-13` 一致 |

## 3. QA2-A-01 复核详情（阻断关闭验证）

### 3.1 实现审查（只读）

`src/lib/server/requestOrigin.ts`：

- `requestOrigin`：`x-forwarded-proto` 首值 → 否则 `nextUrl.protocol`；`x-forwarded-host` 首值 → 否则 `host` → 否则 `nextUrl.host`；拼接后整体小写（`:10-19`）。
- `isOriginAllowed`：候选 = `Origin`（否则 Referer 的 `URL().origin`）；无候选放行；与推导源严格相等或命中 `extraOrigins`（trim + 小写 + 过滤空项）白名单（`:26-37`）。
- 两条路由共用同一函数，AI 用 `AI_ALLOWED_ORIGINS`、反馈用新增的 `FEEDBACK_ALLOWED_ORIGINS`（对称），与原 `nextUrl.origin` 逻辑完全解耦。

### 3.2 生产构建实测（`next build` + `next start`，AI=3110 / 反馈=3111，上游 `127.0.0.1:9`）

> 通过 = 已过 Origin 校验并尝试连上游：AI 返回 502；反馈返回 200 + `{"success":false,"message":"提交未成功，请稍后重试"}`。
> 为排除限流干扰，实例以 `AI_RATE_LIMIT_PER_MIN=1000` / `FEEDBACK_RATE_LIMIT_PER_MIN=1000` 启动（仅测试配置）。

| 用例（AI 3110） | 期望 | 实测 |
| --- | --- | --- |
| `GET` | 405 | 405 |
| localhost URL + `Origin: http://localhost:3110` | 通过→502 | 502 |
| 127.0.0.1 URL + `Origin: http://127.0.0.1:3110` | 通过→502 | 502 |
| `Host: example.com` + `Origin: http://example.com` | 通过→502 | 502 |
| `X-Forwarded-Host: gw.example` + `Origin: http://gw.example` | 通过→502 | 502 |
| XFH + `X-Forwarded-Proto: https` + `Origin: https://gw.example` | 通过→502 | 502 |
| XFH + XFP https 但 `Origin: http://gw.example` | 403 | 403 |
| 跨源 `Origin: http://evil.example` | 403 | 403 |
| `Origin: null` | 403 | 403 |
| 无 Origin（curl） | 放行→502 | 502 |
| 仅 Referer 自源 `http://127.0.0.1:3110/?lang=en` | 通过→502 | 502 |
| 仅 Referer 异源 `http://evil.example/page` | 403 | 403 |
| `Host: 192.168.1.10:3110` + 同源 Origin（LAN 部署回归） | 通过→502 | 502 |
| `Host: 192.168.1.10:3110` + `Origin: http://localhost:3110` | 403 | 403（证明按 Host 推导，非恒 localhost） |

| 用例（反馈 3111） | 期望 | 实测 |
| --- | --- | --- |
| `GET` | 405 | 405 |
| localhost URL + 同源 Origin | 通过→失败文案 | 200 `提交未成功，请稍后重试` |
| 127.0.0.1 URL + 同源 Origin | 通过 | 200 同上 |
| `Host: example.com` + 同源 Origin | 通过 | 200 同上 |
| XFH `gw.example` + 同源 Origin（http/https 两式） | 通过 | 200 同上 |
| XFP https + `Origin: http://gw.example`（协议不符） | 403 | 403 `来源不被允许` |
| 跨源 `http://evil.example` / `Origin: null` | 403 | 403 |
| 无 Origin | 放行 | 200 同上 |
| LAN Host + 同源 Origin | 通过 | 200 同上 |
| 仅 Referer 异源 | 403 | 403 |

**白名单实测**（重启时注入 `AI_ALLOWED_ORIGINS="http://app.example, https://alt.example"`、`FEEDBACK_ALLOWED_ORIGINS="http://app2.example"`）：

| 用例 | 期望 | 实测 |
| --- | --- | --- |
| `Origin: http://app.example`（AI） | 通过→502 | 502 |
| `Origin: https://alt.example`（AI，含前导空格配置） | 通过→502 | 502 |
| `Origin: http://app.example.evil`（后缀攻击） | 403 | 403 |
| `Origin: http://app2.example`（反馈） | 通过 | 200 失败文案 |
| `Origin: http://APP2.EXAMPLE`（大小写归一） | 通过 | 200 失败文案 |
| `Origin: http://app2.example.evil` | 403 | 403 |

### 3.3 绕过组合审查结论

- **多值 XFH**：取首段（`requestOrigin.ts:44-46`）。`gw.example, evil.example` + Origin=gw → 通过；Origin=evil → 403；**首个值为 evil 时 + Origin=evil → 通过**（说明信任首值，见 N-03）。浏览器跨源请求因预检/自定义头限制无法设置 XFH，且非浏览器本可省略 Origin（放行），故不构成新增浏览器绕过面。
- **大小写**：头名大小写（`X-FORWARDED-HOST`/`x-forwarded-host`）与 Origin 主机大小写均归一（`:18,31`），实测通过。
- **多值 XFF**：不参与同源判断，仅限流取 IP（A-02 已按约定文档化），不影响本阻断。
- **默认端口**：`Host: example.com:80` + `Origin: http://example.com`（及反向）返回 403——属归一化缺失，真实浏览器 URL 会规范化默认端口（Host/Origin 均不带 `:80`），仅反代改写 Host 时可能误伤，定级见 N-02。
- **协议**：XFP 优先级正确；只有 `X-Forwarded-Host` 而无 XFP 时按 `nextUrl.protocol`（http）推导，反代未写 XFP 会导致 https 浏览器 403——README 已要求代理写这两个头，属部署约定（N-03 建议措辞加强）。

## 4. A-08 驳回复核（`results.order*` 4 键）

驳回成立。证据：

- `src/components/results/StrategyBox.tsx:8-13`：`ORDER_LABEL_KEYS: Record<PackOrder, string>` 显式映射 `bottom/inside/door/side` → `results.orderBottom/orderInside/orderDoor/orderSide`；
- `StrategyBox.tsx:40`：`t(ORDER_LABEL_KEYS[row.order])` 动态取值；
- `src/lib/packing/types.ts:5`：`PackOrder = "bottom" | "inside" | "door" | "side"`，四个键均可达；
- `src/lib/i18n/modules/results.ts:18-21`：四键仍保留且三语完整。
- 补充核验：以「字面量 + `t()`/`translate()` + 已知命名空间」扫描 `src`，删除 9 键后 `UNUSED=0`、`MISSING=0`，无残留引用。

## 5. 直接回归结果

### 5.1 构建与用例（`.qa-qa2`，干净 checkout f10c36b + `npm ci`）

```
$ npm ci                 # exit 0
$ npm run lint           # exit 0（无输出）
$ npx tsc --noEmit       # exit 0（无输出）
$ npm test               # Test Files 2 passed (2) / Tests 45 passed (45)，21.66s
$ npm run build          # Next.js 16.5.0 (Turbopack) ✓ Compiled successfully in 248ms
                         # TypeScript 1647ms；路由：/ ƒ、/_not-found ○、/api/ai/chat ƒ、/api/ai/status ƒ、/api/feedback ƒ
```

### 5.2 清理 / 卫生 / 泄漏扫描

```
$ git grep -nE 'container-loader\.html|libs/|importmap|cdn\.jsdelivr|unpkg|tailwind\.js|flattenParentShell|html\.embedded|window\.parent' -- ':!docs' ':!.reference'
tests/packing/legacy-worker/container-loader-worker.js:8  (测试夹具注释)
# 仅此 1 条；src/ 0 命中

$ git check-ignore -v .env .scratch .qa-legacy .qa-qa2
.gitignore:32 .env / :44 .scratch/ / :45 .qa-legacy/ / :46 .qa-qa2/   # 全部命中

密钥：grep pk_e9a96c03 | AI_API_KEY / FEEDBACK_API_KEY
- .next/static：0 命中；.next 非 server/cache 目录：0 命中
- 页面 HTML（/?lang=zh|en|ja，各 ~23.5KB）：0 命中；标题三语正常
环境变量：.env.example 10 项逐一有实现引用，无未实现变量（AI_BASE_URL/AI_API_KEY/AI_MODEL/AI_VISION_MODEL/AI_ALLOWED_ORIGINS/AI_RATE_LIMIT_PER_MIN/FEEDBACK_API_URL/FEEDBACK_API_KEY/FEEDBACK_ALLOWED_ORIGINS/FEEDBACK_RATE_LIMIT_PER_MIN）
README 部署节：存在（README.md:27-33）
i18n：292 key / 29 同形 / 0 重复 / 0 空值 / 0 未用 / 0 缺失（与文档一致）
```

### 5.3 新代码风险抽查（仅 f10c36b diff）

- **requestOrigin 实现**：见 §3；无 `nextUrl.origin` 依赖；两路由无重复实现。
- **两路由改动**：diff 仅删除本地 `originAllowed/safeOrigin`、改调共用函数、新增限流注释，业务校验/限流/body 逻辑未变（`git diff 65474c6 f10c36b -- src/app/api`）。
- **9 个被删键**：`common.collapse/expand`、`goods.aiDoc/orientationOption/templateFile/templateSampleName`、`manual.orientationOption/sideLayTop`、`viewer.doorLabel` —— 全仓 0 引用；模板文件名实际由 `src/lib/importers/template.ts:48,104,160` 三语硬编码，删除安全。
- **4 个导出**：`isComputing`/`getPlanIndex`/`newManualId` 删除、`dataUrlByteLength` 去导出，全部 0 外部引用；后者仍有内部调用（`src/lib/ai/image.ts:98`），tsc/build 通过。
- **globals.css**：仅删 2 行 embed hack；构建 CSS 47.9KB 含 `--copy`（14 处）/`.card`（5 处）/`.tool-shell`（2 处），页面三语 200 且含 `tool-shell` 根类，无样式回归迹象。

## 6. 新问题（本轮复核发现）

| ID | 严重度 | 问题 | 证据 | 建议 |
| --- | --- | --- | --- | --- |
| QA2-R-01 | 次要（文档） | f10c36b 的 A-07/A-08 修复后，`docs/i18n-scope.md` 仍有 4 处 key 名失真：`:31` 写不存在的 `goods.palletPlanText`/`palletOverhang`（实为 `palletPlanPrefix`/`palletPlanFallback`）；`:33` 称「样品A 收录为 goods.templateSampleName」（已删）；`:127` 称 AI 读单按钮收录 `goods.aiDoc`（已删，实为 `lab.docBtn`）；`:145` 称模板文件名收录 `goods.templateFile`（已删，实为 template.ts 硬编码） | 对应文件行；`git grep` 0 定义 | 修正 4 处 key 名/说明，计数（292/29）保持不变 |
| QA2-R-02 | 次要（低，部署边界） | 同源比对未做默认端口归一化：`Host: example.com:80` + `Origin: http://example.com` 403（反向亦然）。浏览器 URL 会规范化默认端口，实际影响低；反代若改写 Host 附带默认端口会误伤同源请求 | §3.2 A13/A14/F11 实测 403；`requestOrigin.ts:10-19` 无端口归一 | 在 `requestOrigin`/候选中剥离 http:80、https:443 后再比较 |
| QA2-R-03 | 观察 | XFH/XFP 信任首值且无「可信代理」开关：若代理**追加**而非**覆盖**客户端传入的 `X-Forwarded-Host`，首值可被构造（实测 XFH `evil.example, gw.example` + Origin=evil → 通过）。浏览器跨源因预检无法设置该头，非浏览器本可省略 Origin 放行，故非新增浏览器绕过面；但建议把部署要求写死为「代理必须覆盖 XFH/XFP」 | §3.3；`README.md:32` 现仅表述「支持 X-Forwarded-Host/Proto」 | README/契约补一句「反向代理须覆盖（而非追加）X-Forwarded-* 且透传 Host」 |
| QA2-R-04 | 观察（格式） | 删键时 `common.ts`/`goods.ts` 个别字典行缩进被改为顶格，与文件其余两空格缩进不一致；lint/tsc/build 均通过 | `git diff 65474c6 f10c36b -- src/lib/i18n/modules` | 顺手统一缩进（可选） |

> 附注：复核进行中主工作树出现 4 个未提交产品改动（`globals.css`、`PalletSettings.tsx`、`DetailArea.tsx`、`PickInfo.tsx`，UI 圆角等样式调整）与 `docs/qa-functional-report.md`，应为并行的 W5 其他轮次工作，**不属于被复核 commit f10c36b**，本报告结论仅对 f10c36b 生效。

## 7. 命令输出摘录

### 7.1 构建

```
$ cd .qa-qa2 && git checkout --detach f10c36b
HEAD is now at f10c36b fix(w5-qa2): 同源校验改用 Host/X-Forwarded-Host 推导…
$ npm ci        # exit 0
$ npm install 完成，node_modules 重建
$ npm run build
▲ Next.js 16.5.0 (Turbopack)
✓ Running next.config.ts took 35ms
✓ Compiled successfully in 248ms
  Finished TypeScript in 1647ms ...
✓ Generating static pages using 8 workers (7/7) in 217ms
Route (app)
┌ ƒ /
├ ○ /_not-found
├ ƒ /api/ai/chat
├ ƒ /api/ai/status
└ ƒ /api/feedback
```

### 7.2 安全实测节选（原始输出）

```
== AI /api/ai/chat (3110) ==
GET -> 405
A1 localhost URL + Origin http://localhost:3110 -> 502 | 无法连接 AI 服务…
A2 127.0.0.1 URL + Origin http://127.0.0.1:3110 -> 502
A3 Host example.com + Origin http://example.com -> 502
A4 XFH gw.example + Origin http://gw.example -> 502
A5 XFH+XFP https + Origin https://gw.example -> 502
A6 XFH+XFP https + Origin http://gw.example -> 403
A7 cross-origin evil -> 403
A8 Origin null -> 403
A9 no Origin -> 502
A10 XFH 'gw.example, evil.example' + Origin gw -> 502
A11 XFH 'gw.example, evil.example' + Origin evil -> 403
A12 XFH 'evil.example, gw.example' + Origin evil -> 502   （首值信任，见 R-03）
A13 Host example.com:80 + Origin http://example.com -> 403 （默认端口，见 R-02）
A15 Origin uppercase + XFH gw -> 502
A16 Referer evil only -> 403
A17 Referer self 127.0.0.1 only -> 502
A18 Host 127.0.0.1:3110 + Origin http://localhost:3110 -> 403
A19 lowercase XFH + Origin -> 502
A20 XFH gw.example:8443 + XFP https + Origin https://gw.example:8443 -> 502
== Feedback /api/feedback (3111) ==
GET -> 405
F1 localhost + 同源 -> 200 {"success":false,"message":"提交未成功，请稍后重试"}
F3 Host example.com + 同源 -> 200 同上
F5 XFH+XFP https + Origin https -> 200 同上
F6 XFP https + Origin http -> 403
F7 evil -> 403；F8 null -> 403；F9 no Origin -> 200
F10 XFH evil 首值 + Origin evil -> 200（同 R-03 机理）
F11 Host example.com:80 + Origin http://example.com -> 403
LAN：Host 192.168.1.10:3110 + 同源 -> 502；+ Origin localhost -> 403
白名单：app.example/alt.example 通过(502)、app.example.evil 403、app2.example 通过(200)、APP2.EXAMPLE 通过、app2.example.evil 403
```

### 7.3 i18n / 扫描

```
per-file: common 8 / errors 7 / goods 61 / lab 10 / manual 18 / results 82 / setup 50 / shell 34 / viewer 22
TOTAL 292, problems 0, same 29
MISSING used-but-undefined: 0
UNUSED defined-but-unreferenced: 0
.next/static：pk_e9a96c03 0 命中；AI_API_KEY/FEEDBACK_API_KEY 0 命中
页面 HTML：pk_ 0；AI key 0；tool-shell 存在；三语 title 正确
git status（起点）：?? docs/qa-defects.md（复核期间被并行 W5 改动，见 §6 附注）
```

## 8. 复核判定

**通过。** 原阻断 QA2-A-01 在 f10c36b 生产构建下确认关闭（自托管域名/LAN IP、反代 XFH/XFP、白名单、跨源/null/无 Origin 共 30+ 组向量均符合预期，无浏览器可利用绕过）；10 个次要与 1 个观察项全部落地，A-08 对 4 个 `results.order*` 键的驳回经代码证据确认成立；lint/tsc/45 用例/build 全绿，清理、忽略、泄漏、env、README 均达标。本轮新发现 3 个低影响问题（R-01 文档 key 名失真、R-02 默认端口归一化、R-03 XFH 覆盖措辞）与 1 个格式微瑕，建议随下轮文档整理一并处理，不构成放行阻塞。

> 说明：所有自启 `next start` 实例（3110/3111）已停止（仅剩 TIME_WAIT，无 LISTENING）；未使用浏览器；未修改产品代码。复核脚本位于 `.qa-qa2/.qa-origin-check.sh`、`.qa-qa2/.qa-i18n-check2.mjs`（worktree 内，未入库）。
