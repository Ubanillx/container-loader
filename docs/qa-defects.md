# W5 缺陷台账（Quality Defect Ledger）

> 来源：`docs/qa-functional-report.md`（QA-1）、`docs/qa-architecture-report.md`（QA-2，f10c36b 前的 HEAD=65474c6）。
> 状态机：open → fixed → verified（复核关闭）/ reopened。阻断/主要必修；次要由主线裁定。

## 修复轮次 1（QA-2 发现，commit f10c36b）

| ID | 严重度 | 缺陷 | 修复 | 状态 | 复核 |
| --- | --- | --- | --- | --- | --- |
| QA2-A-01 | 阻断 | 同源校验用 `req.nextUrl.origin`（next start 恒 localhost），自托管经域名/LAN IP 访问时 `/api/ai/chat`、`/api/feedback` 全部 403 | 新增 `src/lib/server/requestOrigin.ts`：按 Host / X-Forwarded-Host + X-Forwarded-Proto 推导本站源；两路由共用 `isOriginAllowed`；反馈增加 `FEEDBACK_ALLOWED_ORIGINS` 白名单（与 `AI_ALLOWED_ORIGINS` 对称）；dev 实测 127.0.0.1/自定义 Host/XFH 通过、跨源 403 | fixed | ✅ verified（QA2R 复核，f10c36b 生产构建） |
| QA2-A-02 | 次要 | 限流 IP 取 XFF 可被伪造头绕过 | 代码注释 + README「置于可信反向代理之后」部署要求（服务端无法在 Next Web Request 中取 socket 地址；文档化收口） | fixed（文档收口） | ✅ verified |
| QA2-A-03 | 次要 | `.env.example` 的 `AI_MAX_DURATION` 未实现 | 删除该变量（`maxDuration=300` 为代码级常量，README 已说明） | fixed | ✅ verified（QA2R） |
| QA2-A-04 | 次要 | README 缺 Vercel 4.5MB / maxDuration / 反代说明 | README 新增「部署说明」节 | fixed | ✅ verified（QA2R） |
| QA2-A-05 | 次要 | `globals.css` 残留 `html.embedded` 嵌入 hack 样式 | 已删除（清理 grep 归零） | fixed | ✅ verified（QA2R） |
| QA2-A-06 | 次要 | `public/` 5 个未引用脚手架 SVG | 已删除 | fixed | ✅ verified（QA2R） |
| QA2-A-07 | 次要 | `docs/i18n-scope.md` 计数漂移 | §2 表更新为实测 292 key / 29 同形；登记 goods.palletPlan*/palletLegend* 5 条豁免；标注删除的 9 键 | fixed | ✅ verified（QA2R） |
| QA2-A-08 | 次要 | 死代码：13 未用字典键 + 4 未用导出 | 9 键删除（其余 4 个 `results.order*` 经核实被 StrategyBox 映射使用，QA 报告为 grep 误报）；`isComputing`/`getPlanIndex`/`newManualId` 删除，`dataUrlByteLength` 去导出 | fixed（含 1 项驳回：order* 键在用，QA2R 确认成立） | ✅ verified |
| QA2-A-09 | 次要 | 计划称版本令牌用于 Worker URL `?v=`，实现未加 | 计划/契约措辞修订：令牌仅 ready 握手；缓存失效由打包内容 hash 承担 | fixed | ✅ verified（QA2R） |
| QA2-A-10 | 次要 | 计划文档未提交 | 已随各轮提交 | fixed | — |
| QA2-A-11 | 次要 | 「令牌桶」措辞与固定窗口实现不符 | 计划/契约改为「进程内固定窗口（60s）」 | fixed | ✅ verified（QA2R） |
| QA2-O-02 | 观察 | `/api/ai/status` 多返回 visionModel，契约未同步 | 契约/计划已同步 `{configured, model, visionModel}` | fixed | ✅ verified（QA2R） |

## 其他记录

- QA2-O-04（环境侧）：本机 git 内容过滤器导致 `pk_` 默认 key 在 blob 与工作树取值不同——部署构建需确认最终取值；客户端/静态产物无泄漏（QA-2 扫描 0 命中）。
- QA-2 测试副作用：审计期间向反馈上游提交 1 条 `qa test feedback` 测试数据（报告 §3.2 说明 2）。

## 修复轮次 2（QA-1/QA-2R 发现）

| ID | 严重度 | 缺陷 | 处理 | 状态 |
| --- | --- | --- | --- | --- |
| QA2-R-01 | 次要（文档） | i18n-scope 4 处 key 名失真 | 文档勘误（palletPlanPrefix/Fallback、lab.docBtn、template 硬编码说明） | fixed ✅ |
| QA2-R-02 | 次要 | 同源比对未做默认端口归一化 | requestOrigin 双方归一化（URL.origin 语义），生产实测 Host demo.local:80 + Origin http://demo.local 通过 | fixed ✅ |
| QA2-R-03 | 观察 | XFH 信任首值 | README/契约写明「代理必须覆盖而非追加 X-Forwarded-*」 | fixed ✅ |
| QA2-R-04 | 观察 | 字典行缩进 | 已统一两空格缩进 | fixed ✅ |
| QA1B-O-01 | 观察 | 旧版模板示例行嵌套数组缺陷仅写名称 | 新端按 24 列写入（有意差异 §6.6 #7），不修复旧行为 | accepted ✅ |

## 最终结论

- QA-1（功能等价，ego lite 双端）：**场景 1-14 全部通过（14/14）**，0 阻断/主要/次要；3 项受限子项（版本不一致/30s 超时/pagehide）以源码佐证。
- QA-2（架构/质量）+ QA2R 复核：**通过**；阻断 1 项关闭，次要 10/10 关闭，O-02 关闭。
- 构建门禁：lint / tsc / 45 用例 / build / start 全绿；密钥无泄漏；清理 grep 通过。
- UI 改版（d6b5e98）经 ego lite 实机截图核验（桌面/手动/移动端/深色）与生产构建令牌断言（卡片 10px/按钮 6px/标签 4px/分节 0px）。
- legacy 对照环境（.qa-legacy/.qa-qa2 worktree）在复核通过后按计划移除；baseline tag 保留可回溯。
