# i18n 语言覆盖与范围（A2）

> 字典实现：`src/lib/i18n/modules/*.ts`，由 `src/lib/i18n/dictionary.ts` 聚合为 `DICT`；`useT.ts` 提供 `translate(lang,key,vars)` / `useT()`，支持 `{name}` 插值。dev（`NODE_ENV!=='production'`）下缺失 key 与跨模块重复 key 会 `console.warn`。

## 1. 文案来源与原则

| 来源 | 用途 |
| --- | --- |
| `.reference/i18n-static.js` | 静态 DOM 三语（标题/按钮/提示/图例/反馈/AI 开关等） |
| `.reference/app.deobf.js` | 动态渲染中的 `l ? EN : s ? JA : ZH` 三元组（`i18n-extracted.json` 已机抽 130 组，拼接型按原代码还原） |
| `.reference/body.html` | 中文默认文案、`title` tooltip、`placeholder` |
| `.reference/worker.beauty.js` | Worker 内文案（仅规划描述为三语，其余中文-only） |

规则：en/ja 一律取自上述真实文案，不新造翻译；旧版中文-only 的条目保留中文，在字典中 en/ja 暂与 zh 相同（或直接由组件保留中文字面量），并在第 3 节登记「待定（无旧版译文）」。

## 2. 三语覆盖清单（模块 → key 数）

| 模块文件 | 命名空间 | key 数 | 中文占位/同形（zh=en=ja） |
| --- | --- | ---: | ---: |
| `modules/shell.ts` | `app./action./calc./empty./alert.` | 34 | 0 |
| `modules/common.ts` | `common.` | 8 | 0 |
| `modules/errors.ts` | `errors.` | 7 | 0 |
| `modules/setup.ts` | `setup.` | 50 | 0 |
| `modules/goods.ts` | `goods.` | 61 | 15 |
| `modules/viewer.ts` | `viewer.` | 22 | 1 |
| `modules/results.ts` | `results.` | 82 | 0 |
| `modules/manual.ts` | `manual.` | 18 | 4 |
| `modules/lab.ts` | `lab.` | 10 | 9 |
| 合计 | — | **292** | **29** |

- 三语完整率：(292-29)/292 ≈ 90.1%；29 条同形条目 = 语言中性列头 4 条（`manual.col*`）+ lab 启用态中文-only 9 条（无旧版译文，见 §6）+ goods 托盘预览 5 条（`goods.palletPlanTitle/palletPlanPrefix/palletPlanFallback/palletLegendA/palletLegendB`，旧版中文-only，见 §3.4 豁免）+ viewer 1 条（`viewer.legendShadeTitle` tooltip）。
- 已删除 9 个未使用键（QA-2 A-08 清理：common.collapse/expand、goods.aiDoc/orientationOption/templateFile/templateSampleName、manual.orientationOption/sideLayTop、viewer.doorLabel）。
- `i18n-extracted.json` 机抽 130 组三元组已 130/130 覆盖；模板示例“样品A”由 `src/lib/importers/template.ts` 直接硬编码（不占字典键）。另按原代码补齐了机抽未覆盖的拼接型文案。
- 18 条「中文占位（待定）」：
  - goods 10 条：`goods.importTitle`、`goods.templateTitle`、`goods.clearTitle`、`goods.rotateTitle`、`goods.markThisWayUpTitle`、`goods.markDoNotStackTitle`、`goods.markDoNotRollTitle`、`goods.markNoSideLayTitle`、`goods.markNoStandTitle`、`goods.markSideTopTitle`。
  - viewer 1 条：`viewer.legendShadeTitle`。
  - lab 7 条：`lab.calcBtn`、`lab.adviceBtn`、`lab.hint`、`lab.parseStatus`、`lab.calcStatus`、`lab.adviceStatus`、`lab.parseOk`。
- 已从旧字典原样迁移：`app.*`（5）、`action.*`（8）、`calc.*`（12）、`empty.*`（2）、`alert.*`（2），语义不变；另补 `app.feedback*`（5，来源 i18n-static.js:212-222）。
- 拼接型文案用占位符建模：`setup.theoryApproxBoxes/Pallets/PalletDetail`、`results.strategyMeta/WeightSummary`、`goods/manual.orientationOption`、`errors.skippedPallets` 等，变量语义见 key 内 `{...}`。
- Excel 导出列头按旧版三语收录为 `results.xls*`；其中“名称/数量/分组/托盘/柜号”与明细表同词，复用 `results.colName/colQty/colGroup/colPallet/xlsColContainer`，“未装载清单”的名称/数量同理。
- `common.` 未单列“无 / 取消 / 提示”：旧版没有独立三语来源（“取消计算”归 `action.cancel`，“无货物”归 `viewer.hudNoItems`，“提示”无对应可见文案），避免虚构。

### 待定（无旧版译文）明细

| key | 旧版中文证据 |
| --- | --- |
| `goods.importTitle` | `body.html:178` title="导入 Excel / CSV 清单" |
| `goods.templateTitle` | `body.html:179` title="下载 Excel/CSV 填写模板" |
| `goods.clearTitle` | `body.html:180` title="清空全部货物" |
| `goods.rotateTitle` | `app.deobf.js:199` title="高保持朝上，仅交换长和宽" |
| `goods.markThisWayUpTitle` | `app.deobf.js:199` title="向上：高必须朝上，不可侧放或竖放" |
| `goods.markDoNotStackTitle` | `app.deobf.js:199` title="禁止堆叠：该件上方不可再码放任何货物" |
| `goods.markDoNotRollTitle` | `app.deobf.js:199` title="禁止翻滚：完全锁定录入朝向" |
| `goods.markNoSideLayTitle` | `app.deobf.js:199` title="禁止侧放：宽边不可朝上" |
| `goods.markNoStandTitle` | `app.deobf.js:199` title="禁止竖放：长边不可朝上" |
| `goods.markSideTopTitle` | `app.deobf.js:199` title="顶层可侧放：顶部空间不够直立时允许侧放补位，其上不再压货" |
| `viewer.legendShadeTitle` | `body.html:271` title="同一货物按层/排交替深浅，便于分辨码放结构；取消勾选恢复整色" |
| `lab.calcBtn` | `body.html:232` |
| `lab.adviceBtn` | `body.html:236` |
| `lab.hint` | `body.html:240` |
| `lab.parseStatus` | `app.deobf.js:4024` |
| `lab.calcStatus` | `app.deobf.js:4130` |
| `lab.adviceStatus` | `app.deobf.js:4159` |
| `lab.parseOk` | `app.deobf.js:4093` |

## 3. 旧版中文-only 豁免清单（不虚构 en/ja）

以下文案在新实现中**保留中文原样**（组件/共享库字面量或字典中文占位），不进入三语 key；如需对外三语，需产品另行提供译文。

### 3.1 Worker 错误 / 告警 / 未装载原因（`worker.beauty.js`）

| 位置 | 文案（示例） |
| --- | --- |
| `worker.beauty.js:1564` | 请为全部货物填写有效的长、宽、高 |
| `worker.beauty.js:1566-1567` | 货物「…」托盘配置无效：请核对尺寸、门高和承重 |
| `worker.beauty.js:1574` | 每次只能有一个货物数量留空或填 0 |
| `worker.beauty.js:1590` | 请先录入有效货物 |
| `worker.beauty.js:1623-1624` | 时间预算内未得到完整方案 / 当前策略未生成通过安全校验的装载方案 |
| `worker.beauty.js:1627-1630` | 限定单柜、已跳过顺序、时间预算、自动数量等追加告警 |
| `worker.beauty.js:1633` | 装载数量校验失败，请重试 |
| `worker.beauty.js:671-682` | 单重未填、超重、纵向/左右重量不均、托盘混向告警 |
| `worker.beauty.js:859,1194,1215,1226,1430` | 未装载原因（限定单柜/计算超时/容量不足等） |
| `worker.beauty.js:1184-1187` | 单件重量超限 / 尺寸超空间 / 无法安全放置 / 无法过门 |
| `worker.beauty.js:1207,1223,1232` | 分组拆柜、未装载汇总告警 |

呈现方式：Worker 通过 `onError(message)` / `result.warnings` 原样返回，新实现直接显示中文；顶部的“计算失败/超时”外层状态仍由三语 `calc.*` 承担。

### 3.2 手动逐行校验（`app.deobf.js:1476-1656`）

`$e()` 内 `_0x45ddbb(...)` / `_0x5a957b(...)` 的全部逐行错误（货物无效、仅支持散货、坐标无效、超界、过门、重叠、压货、承重、支撑、层数、同 SKU、禁止散货上托盘等）均为中文-only；新实现由 `lib/manual.ts` 逐字保留，展示在 `manual-errors` 区域。手动校验的**汇总提示**有三语，已收录为 `manual.validationPassed/Failed/Ok`。

### 3.3 旋转 / 删除 alert（`app.deobf.js:2101,2141` 附近）

- `app.deobf.js:2107` 该货物的朝向或托盘进叉方向已锁定，不能旋转
- `app.deobf.js:2131` 旋转未生效：…
- `app.deobf.js:2148` 确认从装载方案中移除该箱子？它将进入未装载清单。
- `app.deobf.js:2156` 未装载原因“手动从装载方案移除”
- `app.deobf.js:2170` 删除未生效：…

另：`K()` 重新校验错误（`app.deobf.js:662-699`：尺寸/位置/重量无效、超出柜内空间、无法过门、不符合允许朝向、重叠、支撑不足、承重超限）与朝向锁定错误（`app.deobf.js:839`）同为中文-only，会随上述 alert 显示。

### 3.4 托盘 note 与描述（主线程 3380-3413 与 Worker 托盘提示）

- `app.deobf.js:44-93`（T：层数 note“自动计算 N 层…/输入超过安全上限…/单重未填…”）
- `app.deobf.js:289-341`（R：每托数量 note / 末层 N 个）
- `app.deobf.js:342-370`（H：打托方案：无法摆放 / 朝向A、朝向B）
- `app.deobf.js:3316` 打托方案：无法摆放（箱比托盘大）；`:3376` “N 个/层”
- `app.deobf.js:3380-3413`（vt：每托 N 层 · 每层最多 N 个 …田字交错/行×个 …）
- `worker.beauty.js:38-122`（resolvePalletLayers 的 reason 与 palletLayerNote）
- `app.deobf.js:2179-2181` 点选浮层内的打托方案（俯视图）/朝向A/B

呈现方式：`Goods.palletLayerNote` 字段仍为中文；打托图固定中文标签。理论最大容量的**汇总行**有三语，已收录 `setup.theoryApprox*`。

### 3.5 3D 浮层（`app.deobf.js:2173-2224`）

`ot()` 内浮层文案全部中文-only：尺寸、坐标、数量、分组、托盘/纸箱、侧放(仅顶层)、按钮“旋转90°/删除”及其 title。新实现 `PickInfo` 保留中文（或后续单独补译）。

### 3.6 PDF 导出（`app.deobf.js:4531-4733`）

PDF 全链路中文-only：标题“集装箱装柜作业指引”、表头（柜号/件数/总重/体积/装载率/里端/门端/状态）、3D 示意图标题、货物明细、未装载清单、仓库作业说明 6 条、告警、文件名“装柜作业指引.pdf”。不进入字典。Excel 导出为三语，已收录 `results.xls*`（`app.deobf.js:4398-4530`）。

### 3.7 反馈 / AI 状态（`app.deobf.js:4350-4396,4002-4191`）

- 反馈：`4359` 正在提交…、`4382` 提交成功、`4387/4391` 提交失败、`4395` 请先填写需求或问题内容；请求 payload 中的“装柜计算器用户/装柜计算器需求反馈”等亦为中文。
- AI：`3957-3999` 错误（服务未开放/超时/无法连接/返回错误/无内容）、`4024/4093/4096/4116/4130/4148/4159/4188` 状态与错误拼接、`4027/4134/4177` 提示词。
- AI 按钮与 hint：`body.html:232,236,240`（字典以中文占位登记，见第 2 节）。
- 反馈卡标题/占位/按钮有三语，已收录 `app.feedback*`；`AI 读单` 按钮有三语，已收录 `lab.docBtn`。

呈现方式：反馈/AI 状态区保留中文；没有三语来源的 AI 结果文本不翻译（模型输出本身为中文）。

### 3.8 Z 校验（`app.deobf.js:709-728`）

四条：每次最多计算 200 种货物 / 货物含无效或负数输入 / 货物数量必须为非负整数 / 单次最多 12000 件。`src/lib/goods.ts` 已逐字保留中文并 `alert`；不进入字典。

### 3.9 导入相关

- Excel/CSV 导入（`app.deobf.js:3842-3942`）无任何用户提示，解析为空时静默返回，因此没有可豁免文案。
- “从自动结果导入”的三条提示均为三语，已收录：`errors.autoResultMissing`（4307）、`errors.replaceManualRows`（4310）、`errors.skippedPallets`（4334）。
- “添加箱子/按数量生成”的三语错误已收录：`errors.addCargoFirst`（4268）、`errors.tooManyBoxes`（4293）、`errors.noQtyCargo`（4300）。

### 3.10 其他中文-only 细节

- 帮助点 `aria-label="帮助"`（`body.html:55,81,108,140`）与 `help-dot` 无三语；仅无障碍文本。
- 柜型卡 `?` 帮助弹层正文有三语，已收录 `setup.help*`。
- 货物模板 Excel 的表头/文件名有三语，由 `src/lib/importers/template.ts` 按语言硬编码（不占字典键）；表头列名属导入器/导出器内部，未全部进入 UI 字典。
- `app.deobf.js:3688` 托盘理论容量明细行内中文括号“交错码盘，单朝向仅 N 箱”与 en/ja 各自完整句对应，已按语言分别建模为 `setup.theoryPalletDetail`。

## 4. 由 `<html lang>` 激活的 CSS 文案（不进字典）

高级设置折叠按钮的可见文字由 CSS `::after` 提供：

- `app.css:874-878`：`html[lang="en"] .adv-toggle::after { content:'Advanced Settings ▾' }`、`html[lang="ja"] ... { '詳細設定 ▾' }`，展开态 `Collapse ▴ / 閉じる ▴`；中文默认 `展开高级设置 ▾ / 收起 ▴`（`app.css:868-876`）。
- 移动端另有 `app.css:736-756` 的同类规则。

`ContainerLoaderApp` 已将 store 的 `lang` 同步到 `document.documentElement.lang`，因此这些文案随语言自动切换，无需字典 key。组件中不要重复渲染这段文字。

## 5. shell 组件所需键校验

对 `src/components/app/*.tsx`、`src/lib/compute.ts` 中的 `t("…")` 与 `translate(…, "…")` 逐一比对（`grep` 结果 27 个真实 key）：`app.title/tabsAria/tabSetup/tabPreview/tabResult`、`action.modesAria/auto/manual/calc/cancel/validatePreview/exportXls/exportPdf`、`calc.preparing/estimating/comparing/inputChanged/timeout/failedRetained/cancelled/complete/autoQty/budgetLimited`、`empty.title/desc`、`alert.containerInvalid/workerUnsupported` 全部存在，无缺失。`calc.idle`/`calc.manualIdle` 暂未被组件引用，作为初始状态文案保留。

## 6. AI 实验室启用差异（E · W2）

AI 实验室由「暂不可用」改为常态启用：删除 `labToggle` 复选框、`labBadge`「暂不可用」与维护公告（旧 key `lab.title/lab.badge/lab.noticeTitle/lab.noticeDesc` 移除），`modules/lab.ts` 重写为 10 个启用态 key。第 2 节的历史 key 统计仅代表启停前基线，以本节为准。

| key | 文案 | 语言来源 |
| --- | --- | --- |
| `lab.cardTitle` | 🤖 AI 助手 | 启用版新增，旧版无译文 → en/ja 暂保留中文（待产品补译） |
| `lab.docBtn` | 🤖 AI 读单 / 🤖 AI Parse / 🤖 AI 読取 | 旧版三语 `i18n-static.js:132` |
| `lab.parseStatus` | AI 解析中… | 旧版中文-only（`app.deobf.js:4024`） |
| `lab.parseOk` | ✅ 已识别 {n} 种货物… | 旧版中文-only（`app.deobf.js:4093`） |
| `lab.calcBtn` | 🧮 AI 智能计算 | 旧版中文-only（`body.html:232`，去掉「暂不可用」后缀） |
| `lab.calcStatus` | AI 计算中… | 旧版中文-only（`app.deobf.js:4130`） |
| `lab.adviceBtn` | 🤖 AI 解读方案与建议 | 旧版中文-only（`body.html:236`，去掉「暂不可用」后缀） |
| `lab.adviceStatus` | AI 解读中… | 旧版中文-only（`app.deobf.js:4159`） |
| `lab.hint` | ⏳ AI 解析需要时间… | 旧版中文-only（`body.html:240`） |
| `lab.notConfigured` | AI 服务未配置… | 启用版新增，中文-only |

中文-only 限定（仍属豁免）：
- 读单/计算/解读失败状态 `❌ {message}（不影响…）` 与两处 `alert`（「请先录入有效货物」「请先点「开始计算」生成方案」）为旧版中文原文。
- 三个提示词（`app.deobf.js:4027/4134/4177`）、代理返回错误与模型输出均为中文，不翻译。
- 读单解析错误（扫描件 PDF / 无效清单 / 无内容 / 无有效货物）为旧版中文原文。
- `lab.parseOk` 的 `{n}` 为导入货物条数插值（最多 50）。
