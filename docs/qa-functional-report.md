# QA-1 功能等价验收报告（续测版）

> 版本：HEAD `f10c36b`（W5 修复轮次 1 后重新构建的 `next start` 产物）
> 旧版基线：`.qa-legacy/container-loader.html`（`http-server -p 8788`）
> 方法：双端浏览器取证（Chrome，DPR=1，桌面 1440×900 / 移动 375×812）、Excel/PDF 结果解析比对、AI/反馈 mock 网关请求断言、API 直连负例。
> 证据目录：`.qa-evidence/`；临时脚本：`.scratch/qa1/`、`C:/Users/topmax/ego/container-loader-qa1b/`。
> 口径：`docs/refactor-plan.md` §9.1（14 场景）、§6.6（有意差异）、`docs/i18n-scope.md`（中文-only 豁免）。
> 缺陷台账：`docs/qa-defects.md`（QA-2 轮次 1 / QA2-A-*、QA2-O-*）。

## 0. 结论摘要

- **场景 1-14：全部通过（14/14），无失败场景。** 其中场景 14 的「Worker 版本不一致 / 30s 超时 / pagehide 终止」子项以源码与手工触发边界佐证，标注为受限（§11）。
- **阻断/主要/次要缺陷：0。** 新增 1 项观察（QA1B-O-01：旧版模板示例行因嵌套数组缺陷只写名称，新端正确写满 24 列；属旧版缺陷修复，建议登记为有意差异）。
- 上轮 403 阻断（QA2-A-01）在反馈与 AI 两条链路均复核通过；同源策略未放宽（跨源仍 403）。
- 附件：`npm test` 2 个文件 / **45 用例全部通过**（`.qa-evidence/qa1b-npm-test.log`）。

## 1. 场景 1-9 结论（基于既有证据，修复版复核）

| # | 场景 | 结论 | 证据 | 备注 |
| --- | --- | --- | --- | --- |
| 1 | 默认 40HQ + 空数量自动估算 | 通过 | `.qa-evidence/scene01-new-initial-3103.png`、`scene01-legacy-initial-8788.png`、`scene01-new-result-3103.png`、`scene01-legacy-result-8788.png` | 汇总 8 项/明细重量分布/告警与旧版一致；自动数量路径 |
| 2 | 混装三 SKU（无 `_plans`） | 通过 | `.qa-evidence/scene02-{new,legacy}-{pick,mixed-result,unplaced,unplaced-chip}.png` | orderComparison「采用」标记、柜页签、未装载 chip、选中浮层；未出现方案行 |
| 3 | 同尺寸多 SKU `_plans` | 通过 | `.qa-evidence/scene03-{new,legacy}-{plans,plan2-active,pallet-noplan,mixed-noplan}.png` | 方案行 ≤3、推荐/当前徽章、点击重算 `_planSel`；混装/托盘无方案行 |
| 4 | 托盘参数 + 模板下载 | 通过（含 1 项观察差异） | `.qa-evidence/scene04-{new,legacy}-pallet-{3d,card,clamp}.png`、`scene08-template-parse.json`、`scene08-{new,legacy}-template-{zh,en,ja}.xlsx`、`scene08-*template-zh-rerun.xlsx` | 24 列表头三语、sheet 名、文件名与旧版逐字一致；示例行实际文件不同：旧版仅写名称（源码嵌套数组缺陷），新端写满 24 列（§2.3、QA1B-O-01） |
| 5 | 运输标志矩阵 + 朝向过滤 | 通过 | `.qa-evidence/scene05-{new,legacy}-marks-check-{doNotRoll,sideTopOnly}.png` | 禁翻滚锁定、`sideTopOnly` 仅顶层侧放标注 |
| 6 | 手动摆放全错误路径 | 通过 | `.qa-evidence/scene06-{new,legacy}-{manual-valid,manual-adv,manual-support-err,empty-coords,empty-row,import-skip-pallet,gen-2000}.png` | 托盘拒绝/越界/重叠/支撑/层数/同类/禁散货/数量不一致/逐行错误/导入跳过托盘/2000 上限；清空行后结果保留、导出可用 |
| 7 | 3D 交互 | 通过 | `.qa-evidence/scene07-{new,legacy}-{rotate-ok,rotate-success,rotate-via-row,dblclick,deleted,picked,shade-off,hud-collapsed,orbit}.png`、`scene07-new-rotate-{isolate,locked,precise}.png`、`scene07-old-rotate-{locked,success,via-row}.png` | 旋转成功/失败 alert、删除 confirm、相机/HUD/墙体透明/标签/阴影阈值 |
| 8 | Excel/PDF 导出 | 通过（PDF 见环境差异说明） | `scene08-xlsx-parse.json`、`scene08-en-ja-parse.json`、`scene08-{new,legacy}-zh.pdf`、`scene08-pdf-raster-p01/p18-*.png`、`scene08-new-zh-rerun.xlsx` | Excel 逐格 0 差异（§2.1）；PDF 均 18 页 A4、每页 1 张 1140×1662 栅格图，正文内容一致；像素差主要来自文字抗锯齿，p1（3D 截图）2.09%、p18（告警文本）4.04% 超 2% 阈值，归入有意差异 #5（PDF 栅格环境差异）并记录（§2.2） |
| 9 | 反馈提交 | 通过（修复版重跑） | `.qa-evidence/scene09-new-feedback-3105.png`（上轮 403）、`scene09b-feedback-{ok,fail,long}-3105.png` | 上轮构建受 QA2-A-01 阻断；本轮 3105 + mock 全链路通过（§3.1） |

### 场景 1-9 证据说明

- 场景 1-7 桌面双端截图均在 1440×900 视口、`DPR=1` 下采集；3D 画面按计划 §7.2 允许 WebGL 颜色差，结构/文案/交互一致。
- 场景 8 的 Excel 解析结果为 SheetJS 逐 sheet 读取；PDF 页数/栅格尺寸由 pdfjs-dist 3.11.174 读取，逐页嵌入图直接比较。
- 场景 9 上轮证据仅到「页面渲染/点击提交」级别，未取得成功文案，故不能计通过。

## 2. 场景 8 新旧导出深度对比（本轮复核）

### 2.1 Excel（SheetJS 逐单元格）

对象：`scene08-new-zh.xlsx` vs `scene08-legacy-zh.xlsx`；`scene08-new-en.xlsx` vs `scene08-legacy-en.xlsx`。

| 维度 | 新端 | 旧版 | 结论 |
| --- | --- | --- | --- |
| 工作表名（zh） | 装箱明细 / 汇总 / 未装载 | 同 | 一致（名称、顺序） |
| 工作表名（en） | Loading Details / Summary | 同 | 一致 |
| 明细列序 | 柜号/名称/长/宽/高/数量/单重kg/X/Y/Z/朝向/分组/托盘/可堆叠/可旋转 | 同（15 列） | 一致 |
| 汇总列序 | 柜号/柜型/内尺寸/件数/总重kg/剩余载重kg/体积m3/装载率/里端半柜kg/门端半柜kg/最重半柜/纵向重心偏移mm/状态 | 同（13 列） | 一致 |
| 未装载列序 | 名称/数量/重量kg/未装原因 | 同 | 一致 |
| 行数 | 明细 262（261 数据行+表头）、汇总 2、未装载 2 | 同 | 一致 |
| 单元格逐格比较 | — | — | **zh 与 en 均为 0 处差异** |
| 单重精度 | 明细 `单重kg` = `(weight/1000/count).toFixed(3)`；en 样例 1.235 | 同 | 3 位小数一致 |
| 文件名（源码对照） | `装柜方案.xlsx` 系 `results.xlsFile`（壳层 i18n），模板 `装柜导入模板.xlsx` / `container_loading_template.xlsx` / `コンテナ積載テンプレート.xlsx` | app.deobf.js:3839/4528 同名 | 一致 |

### 2.2 PDF（页数/尺寸/栅格）

| 维度 | 新端 `scene08-new-zh.pdf` | 旧版 `scene08-legacy-zh.pdf` | 结论 |
| --- | --- | --- | --- |
| 页数 | 18 | 18 | 一致 |
| 页面尺寸 | 595×842pt（A4） | 同 | 一致 |
| 每页内容 | 1 张 1140×1662 嵌入图（RGB） | 1 张 1140×1662 嵌入图（RGBA） | 一致（编码通道不同，属有意差异 #5） |
| 文字层 | 0 text item（内容即图片） | 同 | 一致 |
| 页面内容目检 | 「集装箱装柜作业指引」、汇总表、柜1 3D 示意图、货物明细、告警页、未装载清单/仓库作业说明 | 同 | 文案/表格/版式一致；旧版 p1 3D 截图多一条红色辅助线（镜头/高亮时机差异），正文无差异 |
| 逐页像素差（通道差 >12 占比） | — | — | p2-p16 约 0.57%（文字抗锯齿）；p1 2.09%（3D 截图）；p17 1.61%；p18 4.04%（红字告警抗锯齿）。**无内容差异**；按计划 §6.6-5「jsPDF 输出结构可能因环境差异（内容以渲染像素比较）」记录为环境差异，不作缺陷 |

### 2.3 模板（三语表头/示例行/文件名）

| 维度 | 新端 | 旧版（源码 app.deobf.js:3827-3841） | 结论 |
| --- | --- | --- | --- |
| sheet 名 | 模板 / Template / テンプレート | 同 | 一致 |
| 表头 24 列（zh/en/ja） | 与旧版逐字一致 | 同 | 一致 |
| 示例行（实际下载文件） | `样品A,400,300,300,20,50,是,1200,1000,"","","",1000,0,150,是,是,否,否,1,"",0,0,否` | 仅 A2=`样品A`，B2:X2 空 | **不一致**：旧版源码把示例行写成嵌套数组（`[[...24值...]]` 再被 `[headers, sample]` 包一层），SheetJS 只写入 A2（`f:400` 作为公式丢弃其余值）；新实现按 24 列正确写入。见缺陷表 QA1B-O-01 |
| 复核方式 | 本轮重新下载并与旧版重下载对比（`scene08-template-zh-rerun.xlsx` / `scene08-legacy-template-zh-rerun.xlsx`，均 16795/17408 字节） | — | 旧版重下载仍为「仅名称」，确认是旧版真实行为而非上轮取证异常 |
| 文件下载名 | 装柜导入模板.xlsx（下载事件实测） | 装柜导入模板.xlsx（下载事件实测） | 一致 |
| Excel 下载名 | 装柜方案.xlsx（下载事件实测） | 装柜方案.xlsx（下载事件实测） | 一致 |
| PDF 下载名 | 装柜作业指引.pdf（下载事件实测） | `app.deobf.js:4732` 同名字面量；旧版 136MB 生成超过 180s 未完成下载事件，未实测（受限） | 一致（旧版以源码为证） |

## 3. 修复版重跑：场景 9 反馈 / 场景 10 AI

### 3.1 场景 9 反馈（3105 + mock `/contact`，修复版结论：通过）

环境：`FEEDBACK_API_URL=http://127.0.0.1:4010/contact FEEDBACK_RATE_LIMIT_PER_MIN=3 npm start -- -p 3105`；mock 日志 `.scratch/qa1/mock-ai-log.jsonl`。
浏览器：ego lite（Chrome），注入 `window.alert/confirm` 采集器采集原生弹窗。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 空内容提交 → alert「请先填写需求或问题内容」，无状态行、无请求 | 通过（`alerts=["请先填写需求或问题内容"]`，`#fbStatus=null`） | `.qa-evidence/scene09b-feedback-ok-3105.png`（同页） |
| 填写提交 → 成功文案「✅ 已提交成功，感谢反馈！」+ 输入清空 | 通过（textarea/contact 均为 `""`） | `.qa-evidence/scene09b-feedback-ok-3105.png` |
| mock 请求字段 | 通过：`name=装柜计算器用户`、`topic=装柜计算器需求反馈`、`email=""`（非法邮箱 `not-an-email` 回退空串）、`message` 含「联系方式：not-an-email」「来源页面：http://127.0.0.1:3105/」「提交时间：2026/12/4 11:41:51」 | mock 日志第 1 条 `/contact` |
| 联系方式留空 → 文案「联系方式：未填写」、email 空串 | 通过 | mock 日志第 2 条 `/contact` |
| mock 返回 failure → 失败文案「❌ 模拟上游失败：服务暂不可用」 | 通过（`__FAIL__` 触发） | `.qa-evidence/scene09b-feedback-fail-3105.png` |
| 5000 字提交 → 客户端截断到 4900 | 通过（mock `messageLen=4900`，首尾均为「长」） | `.qa-evidence/scene09b-feedback-long-3105.png`、mock 日志第 3 条 |
| 服务端超长（5001，直连） | 通过：HTTP 400「反馈内容过长（上限 4900 字符）」 | 本轮命令输出 |
| 跨源 Origin 仍被拒 | 通过：`origin: http://evil.example` → HTTP 403「来源不被允许」 | 本轮命令输出（QA2-A-01 修复未放宽同源策略） |
| GET → 405 `Allow: POST` | 通过 | 本轮命令输出 |
| 合法直连（无 Origin）放行且 email 归一化小写 | 通过：`test@example.com`，HTTP 200 | mock 日志第 4 条 |
| 发送中禁用 | 源码佐证：按钮 `disabled={sending}`（`src/components/feedback/FeedbackCard.tsx:84`）；mock 秒回，未稳定捕获禁用帧，记为受限项 | — |

结论：**场景 9 通过**；上轮「来源不被允许」403 阻断（QA2-A-01）在修复版消失，反馈链路（页面 → 本站代理 → 上游 mock）完整。

### 3.2 场景 10 AI（3104 + mock 网关，修复版结论：通过）

环境：`AI_BASE_URL=http://127.0.0.1:4010/v1 AI_MODEL=mock-model AI_VISION_MODEL=mock-vision AI_RATE_LIMIT_PER_MIN=3 npm start -- -p 3104`；未配置端 `3103`。mock 网关 `.scratch/qa1/mock-ai.mjs`（读单提示词同时识别「装箱数据提取助手」与「提取货物清单」，用于覆盖图片读单）。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 无有效货物点「AI 智能计算」→ alert「请先录入有效货物」 | 通过 | round-02 输出（`alertsInitial[0]`） |
| 无结果点「AI 解读方案」→ alert「请先点「开始计算」生成方案」 | 通过 | round-02 输出（`alertsInitial[1]`） |
| 读单 txt → mock 返回 3 行 JSON → 货物清单被替换（Mock纸箱A/B、Mock木箱C）+ 成功文案「✅ 已识别 3 种货物并填入清单…」 | 通过 | `.qa-evidence/scene10-ai-read-txt-3104.png`、mock 第 1 条 chat（model=mock-model，纯文本 messages） |
| 读单 png → mock 收到 OpenAI content parts：`text` + `image_url`，dataURL `data:image/jpeg;base64,…`（压缩后 6119 字节）→ 清单再次替换 | 通过 | `.qa-evidence/scene10-ai-read-png-3104.png`、mock 第 2 条 chat（model=mock-vision） |
| 有货物点「AI 智能计算」→ 出文本 | 通过（mock 建议文本） | `.qa-evidence/scene10-ai-calc-3104.png`、mock 第 3 条 chat（calc 提示词） |
| 计算生成结果后点「AI 解读方案」→ 出文本 | 通过 | `.qa-evidence/scene10-ai-advice-3104.png`、mock chat 日志（AI 解读提示词，model=mock-model） |
| 直连负例：`http(s)://` 图片 → 400 | 通过「图片仅支持 data:image/(png|jpeg|webp);base64 格式」 | 本轮命令输出 |
| 直连负例：5 张图 → 400 | 通过「图片总数超过 4 张上限」 | 同上 |
| 直连负例：GET → 405 `Allow: POST` | 通过 | 同上 |
| 直连负例：>2MB dataURL → 413 | 通过「单张图片超过 2MB 上限，请压缩后重试」 | 同上 |
| 直连负例：同 IP 第 4 次请求 → 429 | 通过（前 3 次 200，第 4 次「请求过于频繁，请稍后再试」） | 同上 |
| 3103 未配置：读单/计算/解读三入口均提示「AI 服务未配置：请在 .env 设置 AI_BASE_URL 与 AI_MODEL（详见 README）」，且 mock 日志 0 新增请求 | 通过（mock 行数 14 → 14） | `.qa-evidence/scene10-ai-unconfigured-3103.png` |

说明：图片读单请求经 `src/lib/ai/image.ts` 统一压缩为 JPEG dataURL（最长边 ≤2048、≤2MB），mock 侧记录 `model=mock-vision` 证明视觉模型分支生效；读单成功后整体 `replaceGoodsList`，与旧版行为一致。

结论：**场景 10 通过**；上轮 403 阻断（QA2-A-01）在 `/api/ai/chat`、`/api/ai/status` 侧同样消失。

## 4. 场景 11 i18n（结论：通过）

环境：3103，ego lite 1440×900，light；每语言独立导航并在该语言下完成一次计算。

| 语言 | `<html lang>` | 文档标题（metadata + 运行时） | adv-toggle 文案 | 页签 | 计算状态 | 截图 |
| --- | --- | --- | --- | --- | --- | --- |
| en (`?lang=en`) | `en` | `3D Container Loading Calculator` | `Door Dimensions & Loading Sequence` | Setup / 3D Preview / Results | `Calculation complete · Estimated single-container quantity: 1840` | `.qa-evidence/scene11-en-result-3103.png` |
| ja (`?lang=ja`) | `ja` | `3D コンテナ積載計算ツール` | `ドア寸法と積載順序` | 設定 / 3Dプレビュー / 計算結果 | `計算完了 · 単一コンテナ推定数量：1840` | `.qa-evidence/scene11-ja-result-3103.png` |
| zh (`?lang=zh-CN`) | `zh-CN` | `集装箱装柜计算工具` | `柜门尺寸与装柜顺序` | 设置 / 3D 预览 / 结果 | `计算完成 · 单柜估算数量：1840` | `.qa-evidence/scene11-zh-result-3103.png` |
| 非法 `?lang=xx` | `zh-CN` | `集装箱装柜计算工具` | `柜门尺寸与装柜顺序` | — | 初始中文状态 | 本轮 DOM 断言 |

- 三种语言的汇总 8 个 stat tile 均完整渲染；en/ja 截图中非豁免文案无中文泄漏（AI 助手卡标题、AI 状态、Worker 告警、PDF、反馈状态按 `docs/i18n-scope.md` §3.1/§3.6/§3.7 为中文-only 豁免，不计缺陷）。
- `<html lang>` 由 `ContainerLoaderApp` 同步（`src/components/app/ContainerLoaderApp.tsx:42`），高级设置按钮英文/日文 CSS `::after` 随 lang 生效（`docs/i18n-scope.md` §4）。

## 5. 场景 12 移动端 375×812（结论：通过）

CDP `Emulation.setDeviceMetricsOverride(375×812, DPR=1, mobile=true)`，3103。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 首屏：`m-ui` 生效、三页签（设置/3D 预览/结果）、操作坞存在（自动装载/手动摆放/开始计算/导出 Excel/导出 PDF）、无横向溢出（scrollWidth=375=innerWidth） | 通过 | `.qa-evidence/scene12-mobile-first-3103.png` |
| 计算后自动切到「3D 预览」，3D canvas 随视口 resize（323×554） | 通过（`data-m-panel=preview`，active=3D 预览） | `.qa-evidence/scene12-mobile-preview-3103.png` |
| 结果页签：1840 行明细自动折叠；展开后可见明细与移动端提示 | 通过（`#detailCollapsedSummary` → 展开） | `.qa-evidence/scene12-mobile-result-3103.png` |
| 单击明细行 → 自动切回「3D 预览」并弹出定位浮层 | 通过：`#pickInfo`=「货物1 尺寸 300×400×300mm · 纸箱 坐标 (0,0,0) 数量 1 · 分组 -」、行 `row-selected`、无横向溢出 | `.qa-evidence/scene12-mobile-locate-3103.png` |
| 备注 | 首次自动点击行时被固定底部操作坞遮挡，滚动使行居中后可正常单击；真实用户滚动即可，不判定缺陷 | — |

## 6. 场景 13 深色模式（结论：通过）

CDP `Emulation.setEmulatedMedia(prefers-color-scheme: dark)`，1440×900；新端 3103 与旧版 8788 各计算一次。

| 计算样式 | 新端 | 旧版 |
| --- | --- | --- |
| `body` 背景 | `rgb(7, 17, 31)` | `rgb(7, 17, 31)` |
| `.tool-card` 背景 | `rgb(13, 31, 54)` | `rgb(13, 31, 54)` |
| `.tool-card h2` 文字 | `rgb(243, 248, 255)` | `rgb(243, 248, 255)` |

截图：`.qa-evidence/scene13-dark-result-3103.png`、`scene13-dark-result-8788.png`。两图版式、配色、3D 场景一致；新端多出「AI 读单」按钮（AI 实验室启用，属计划内功能差异）。

## 7. 场景 14 计算中状态（结论：通过；版本/超时子项受限）

环境：3103，桌面 1440×900；先用默认货物（自动 1840 箱）取得旧方案，再把货物改为 1000 箱 100×100×100（实测约 8.2s 计算窗口）。

| 断言 | 结果 | 证据 |
| --- | --- | --- |
| 计算中：计算按钮变「取消计算」、`#calcState`=「正在比较摆放顺序 0/4」、导出 Excel/PDF 均禁用，旧方案（1840 箱）仍显示 | 通过 | `.qa-evidence/scene14-computing-3103.png` |
| 点击「取消计算」→ 状态「已取消，保留此前的装载方案」，旧方案保留，导出恢复可用 | 通过 | `.qa-evidence/scene14-cancelled-3103.png` |
| 输入快照保护：计算中点击「添加」新增货物 → 结果返回被拒，状态「货物输入已改变，请重新计算；新输入未被覆盖」，旧方案未被覆盖（仍 1840 箱），新行（货物2，长 400）保留，导出可用 | 通过 | `.qa-evidence/scene14-input-changed-3103.png` |
| 首次计算且预算不足（12000 箱 50mm）时仅弹 alert「本次时间预算内未得到完整且通过校验的方案…」 | 观察（与旧版一致：无结果时结果区不渲染，`#calcState` 不可见）；不属本场景必测项 | round-13 运行记录 |
| Worker 版本不一致（`ready.version !== PACKING_WORKER_VERSION` → 「工具版本不一致，请强制刷新页面后重试」） | **受限**：源码路径明确（`src/lib/packing/client.ts:54-57`），未构造拦截 | — |
| 30s Worker 看门狗超时（`WORKER_TIMEOUT_MS=30000` → 「计算超时」） | **受限**：源码明确（`src/lib/packing/client.ts:31-35`、`constants.ts:14`），未构造挂起 Worker | — |
| pagehide 终止计算 | **受限**：源码明确（`ContainerLoaderApp.tsx:63-68` 调 `cancelAutoCompute`），未在真实关闭页时断言 | — |

结论：取消、快照保护、导出禁用/恢复三项主干通过；版本/超时/页面退出以源码佐证并列入受限。

## 8. 缺陷表

| ID | 严重度 | 场景 | 复现 | 证据 | 新旧差异（file:line） |
| --- | --- | --- | --- | --- | --- |
| QA1B-O-01 | 观察（非阻断，建议登记为有意差异） | 4 / 8 模板下载 | 下载「模板」并解析第 2 行 | `scene08-legacy-template-zh-rerun.xlsx`（仅 A2=样品A）、`scene08-template-zh-rerun.xlsx`（24 列完整） | 旧版 `.reference/app.deobf.js:3835` 示例行本身是嵌套数组，`:3840` 又包一层 `[headers, sample]`，SheetJS 只写 A2（其余值变成 `f:400` 丢弃）；新 `src/lib/importers/template.ts:169` 直接 `[text.headers, text.sample]`，正确写满示例行 |

- 无阻断/主要/次要缺陷；上轮 QA2-A-01 已复核关闭（§12）。
- 模板差异属旧版缺陷修复（计划 §9.1 场景 4 要求「示例行」），不判新端缺陷；建议在 `docs/refactor-plan.md` §6.6 增补该条，避免后续把旧版空示例行当作等价基线。

## 9. 通过清单（场景 → 证据）

| 场景 | 结论 | 主要证据 |
| --- | --- | --- |
| 1 自动数量 | 通过 | `scene01-{new,legacy}-initial-3103/8788.png`、`scene01-{new,legacy}-result-*.png` |
| 2 混装 | 通过 | `scene02-*`（8 张） |
| 3 同尺寸多 SKU 方案 | 通过 | `scene03-*`（8 张） |
| 4 托盘 + 模板 | 通过（含 QA1B-O-01） | `scene04-*`（6 张）、`scene08-*template*` |
| 5 运输标志 | 通过 | `scene05-*`（4 张） |
| 6 手动 | 通过 | `scene06-*`（14 张） |
| 7 3D | 通过 | `scene07-*`（19 张） |
| 8 导出 | 通过（PDF 环境差异） | `scene08-xlsx-parse.json`、`scene08-en-ja-parse.json`、`scene08-*-zh.pdf`、`scene08-pdf-raster-p01/p18-*.png`、`scene08-*-rerun.xlsx` |
| 9 反馈 | 通过 | `scene09-new-feedback-3105.png`、`scene09b-feedback-*.png`、mock 日志 |
| 10 AI | 通过 | `scene10-ai-*.png`、mock 日志 |
| 11 i18n | 通过 | `scene11-{en,ja,zh}-result-3103.png` |
| 12 移动端 | 通过 | `scene12-mobile-{first,preview,result,locate}-3103.png` |
| 13 深色 | 通过 | `scene13-dark-result-{3103,8788}.png` |
| 14 计算中 | 通过（版本/超时受限） | `scene14-{computing,cancelled,input-changed}-3103.png` |
| 测试附件 | 45/45 通过 | `.qa-evidence/qa1b-npm-test.log` |

## 10. 有意差异核对（§6.6）

| # | 差异项 | 本轮核对 | 结论 |
| --- | --- | --- | --- |
| 1 | `<html lang>` 同步（激活 en/ja CSS） | en/ja/zh 三语均读取 `document.documentElement.lang` 与 adv-toggle 实际文案 | 符合 |
| 2 | 3D/HUD 配色统一 good.id | 深色结果页 3D 与旧版目检一致；场景 1-7 截图对照 | 符合 |
| 3 | 浮层/明细文本自动转义（XSS 修复） | 未在本轮构造 XSS 名称；React 文本节点自动转义，属 QA-2 范围 | 未复测（沿用 QA-2） |
| 4 | 手动错误态导出禁用一致性修复 | 沿用场景 6 既有证据；源码 `selectExportEnabled` 覆盖 manualErrorKeys | 未复测（沿用场景 6） |
| 5 | jsPDF 输出结构/环境差异（按渲染像素比较） | PDF 18 页结构一致；文字抗锯齿差 p2-16≈0.57%，p18 红字 4.04%，p1 3D 2.09%；内容逐页目检一致 | 符合（记录超 2% 的单页） |
| 6 | Tailwind v4 间距生成 | 双端截图版式对照无可见差异 | 符合 |
| — | 模板示例行（未列入 §6.6） | QA1B-O-01：旧版只写名称，新端写满 24 列 | **新增差异，建议收录** |

## 11. 受限项

1. **场景 14 版本不一致**：未拦截 Worker 请求篡改版本；源码 `src/lib/packing/client.ts:54-57` 有明确分支与中文提示。
2. **场景 14 30s 超时 / pagehide 终止**：未构造挂起 Worker/真实关页；源码 `client.ts:31-35`、`constants.ts:14`、`ContainerLoaderApp.tsx:63-68`。
3. **场景 9 发送中禁用帧**：mock 秒回，未稳定捕获 `sending=true` 的按钮禁用帧；源码 `FeedbackCard.tsx:84` `disabled={sending}`。
4. **旧版 PDF 下载名实测**：旧版 136MB PDF 生成超过 180s 未触发下载事件；以 `.reference/app.deobf.js:4732` 源文件名为证，新端实测同名。
5. **移动端深色**：本轮深色仅桌面取证（任务 E），移动端未单独截深色图。
6. **PDF 读单**：任务 B 只要求 txt/png；PDF 文本提取（前 20 页/24000 字符）本轮未重跑，源码 `readDocument.ts` 路径未变。
7. **QA2 其余台账项**：QA2-A-02..A-11/O-02 仅做静态抽查（§12），完整复核归 QA-2。

## 12. 上轮修复台账复核（docs/qa-defects.md）

| ID | 台账结论 | 本轮复核 | 结论 |
| --- | --- | --- | --- |
| QA2-A-01 | 同源校验改 Host/X-Forwarded-Host；反馈/AI 不再 403 | 3105 反馈 UI 提交成功、3104 AI 读单/计算/解读成功；跨源 Origin 仍 403；GET 405 | **verified**（反馈 + AI 两路由；自托管 LAN/自定义 Host 未复测） |
| QA2-A-02 | 限流 IP 取 XFF，文档化「置于可信反代之后」 | 直连负例用不同 `X-Forwarded-For` 可绕过限流 → 与「文档收口」一致；README 已有部署要求 | confirmed（文档收口，非代码修复） |
| QA2-A-03 | 删除未实现的 `AI_MAX_DURATION` | `.env.example` 已无该变量 | verified |
| QA2-A-04 | README 补 Vercel 4.5MB / maxDuration / 反代 | README:30-32 已包含 | verified |
| QA2-A-05 | 删除 `html.embedded` 嵌入样式 | `grep -rn "html.embedded\|window.parent" src` 0 命中 | verified |
| QA2-A-06 | 删除 `public/` 脚手架 SVG | `public/` 已空 | verified |
| QA2-A-07 | i18n-scope 计数/豁免更新 | `docs/i18n-scope.md` §2 为 292 key / 29 同形，并登记 palletPlan*/palletLegend* 豁免 | verified（文档静态核对） |
| QA2-A-08 | 删除死代码/未用导出 | `grep -rn "isComputing\|getPlanIndex\|newManualId" src` 0 命中 | verified（静态） |
| QA2-A-09 | 版本令牌仅 ready 握手，不加 Worker URL `?v=` | `client.ts:22` 无 `?v=`，`ready` 版本校验存在 | verified |
| QA2-A-11 | 「令牌桶」改为固定窗口 | 源码两路由为固定窗口；计划/契约已改措辞（账外归档报告仍存旧词） | verified |
| QA2-O-02 | `/api/ai/status` 返回 visionModel 与契约同步 | 3104 返回 `{"configured":true,"model":"mock-model","visionModel":"mock-vision"}` | verified |

（QA-1 本轮不重跑 QA-2 的构建/清理/安全全套；上表仅覆盖与功能场景相交的项。）
