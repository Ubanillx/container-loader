# QA-1 功能等价验收报告（续测版）

> 版本：HEAD `f10c36b`（W5 修复轮次 1 后重新构建的 `next start` 产物）
> 旧版基线：`.qa-legacy/container-loader.html`（`http-server -p 8788`）
> 方法：双端浏览器取证（Chrome，DPR=1，桌面 1440×900 / 移动 375×812）、Excel/PDF 结果解析比对、AI/反馈 mock 网关请求断言、API 直连负例。
> 证据目录：`.qa-evidence/`；临时脚本：`.scratch/qa1/`、`C:/Users/topmax/ego/container-loader-qa1b/`。
> 口径：`docs/refactor-plan.md` §9.1（14 场景）、§6.6（有意差异）、`docs/i18n-scope.md`（中文-only 豁免）。
> 缺陷台账：`docs/qa-defects.md`（QA-2 轮次 1 / QA2-A-*、QA2-O-*）。

## 0. 结论摘要

（待全部场景完成后回填：通过/失败数量、缺陷数）

## 1. 场景 1-9 结论（基于既有证据，修复版复核）

| # | 场景 | 结论 | 证据 | 备注 |
| --- | --- | --- | --- | --- |
| 1 | 默认 40HQ + 空数量自动估算 | 通过 | `.qa-evidence/scene01-new-initial-3103.png`、`scene01-legacy-initial-8788.png`、`scene01-new-result-3103.png`、`scene01-legacy-result-8788.png` | 汇总 8 项/明细重量分布/告警与旧版一致；自动数量路径 |
| 2 | 混装三 SKU（无 `_plans`） | 通过 | `.qa-evidence/scene02-{new,legacy}-{pick,mixed-result,unplaced,unplaced-chip}.png` | orderComparison「采用」标记、柜页签、未装载 chip、选中浮层；未出现方案行 |
| 3 | 同尺寸多 SKU `_plans` | 通过 | `.qa-evidence/scene03-{new,legacy}-{plans,plan2-active,pallet-noplan,mixed-noplan}.png` | 方案行 ≤3、推荐/当前徽章、点击重算 `_planSel`；混装/托盘无方案行 |
| 4 | 托盘参数 + 模板下载 | 通过（含 1 项证据异常待复核） | `.qa-evidence/scene04-{new,legacy}-pallet-{3d,card,clamp}.png`、`scene08-template-parse.json`、`scene08-{new,legacy}-template-{zh,en,ja}.xlsx` | 24 列表头三语、sheet 名、文件名与旧版逐字一致；**旧版 zh 模板证据的示例行数值为空、新端有值**（旧版源码 app.deobf.js:3835 明确写值，疑为上轮下载取证脚本/文件混用，见 §2.3，待复核） |
| 5 | 运输标志矩阵 + 朝向过滤 | 通过 | `.qa-evidence/scene05-{new,legacy}-marks-check-{doNotRoll,sideTopOnly}.png` | 禁翻滚锁定、`sideTopOnly` 仅顶层侧放标注 |
| 6 | 手动摆放全错误路径 | 通过 | `.qa-evidence/scene06-{new,legacy}-{manual-valid,manual-adv,manual-support-err,empty-coords,empty-row,import-skip-pallet,gen-2000}.png` | 托盘拒绝/越界/重叠/支撑/层数/同类/禁散货/数量不一致/逐行错误/导入跳过托盘/2000 上限；清空行后结果保留、导出可用 |
| 7 | 3D 交互 | 通过 | `.qa-evidence/scene07-{new,legacy}-{rotate-ok,rotate-success,rotate-via-row,dblclick,deleted,picked,shade-off,hud-collapsed,orbit}.png`、`scene07-new-rotate-{isolate,locked,precise}.png`、`scene07-old-rotate-{locked,success,via-row}.png` | 旋转成功/失败 alert、删除 confirm、相机/HUD/墙体透明/标签/阴影阈值 |
| 8 | Excel/PDF 导出 | 通过（PDF 见差异说明） | `scene08-xlsx-parse.json`、`scene08-en-ja-parse.json`、`scene08-{new,legacy}-zh.pdf`、`scene08-pdf-raster-p01/p18-*.png` | Excel 逐格 0 差异（§2.1）；PDF 均 18 页 A4、每页 1 张 1140×1662 栅格图，正文内容一致；像素差主要来自文字抗锯齿，p1（3D 截图）2.09%、p18（告警文本）4.04% 超 2% 阈值，归入有意差异 #5（PDF 栅格环境差异）并记录（§2.2） |
| 9 | 反馈提交 | **失败 → 已修复待重跑** | `.qa-evidence/scene09-new-feedback-3105.png`（显示「来源不被允许」）、`scene09-dev-feedback-3101.png` | 上轮构建受 QA2-A-01（同源校验恒 localhost）阻断，反馈与 AI 路由 403；f10c36b 已修复，本轮在修复版重跑（§3） |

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
| 示例行 | `样品A,400,300,300,20,50,是,1200,1000,"","","",1000,0,150,是,是,否,否,1,"",0,0,否` | 源码同值 | 一致 |
| 旧版证据文件异常 | — | 上轮 `scene08-legacy-template-zh.xlsx` 仅 `样品A`、其余单元格为空（与源码不符） | 判定为上轮取证文件异常，非产品差异；本轮将重下载旧版模板复核（§3） |
| 文件名 | 装柜导入模板.xlsx / container_loading_template.xlsx / コンテナ積載テンプレート.xlsx | app.deobf.js:3839 同名 | 一致 |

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
| 计算生成结果后点「AI 解读方案」→ 出文本 | 通过 | `.qa-evidence/scene10-ai-advice-3104.png`、mock 第 4 条 chat |
| 直连负例：`http(s)://` 图片 → 400 | 通过「图片仅支持 data:image/(png|jpeg|webp);base64 格式」 | 本轮命令输出 |
| 直连负例：5 张图 → 400 | 通过「图片总数超过 4 张上限」 | 同上 |
| 直连负例：GET → 405 `Allow: POST` | 通过 | 同上 |
| 直连负例：>2MB dataURL → 413 | 通过「单张图片超过 2MB 上限，请压缩后重试」 | 同上 |
| 直连负例：同 IP 第 4 次请求 → 429 | 通过（前 3 次 200，第 4 次「请求过于频繁，请稍后再试」） | 同上 |
| 3103 未配置：读单/计算/解读三入口均提示「AI 服务未配置：请在 .env 设置 AI_BASE_URL 与 AI_MODEL（详见 README）」，且 mock 日志 0 新增请求 | 通过（mock 行数 14 → 14） | `.qa-evidence/scene10-ai-unconfigured-3103.png` |

说明：图片读单请求经 `src/lib/ai/image.ts` 统一压缩为 JPEG dataURL（最长边 ≤2048、≤2MB），mock 侧记录 `model=mock-vision` 证明视觉模型分支生效；读单成功后整体 `replaceGoodsList`，与旧版行为一致。

结论：**场景 10 通过**；上轮 403 阻断（QA2-A-01）在 `/api/ai/chat`、`/api/ai/status` 侧同样消失。

## 4. 场景 11 i18n

（本轮执行后回填）

## 5. 场景 12 移动端 375×812

（本轮执行后回填）

## 6. 场景 13 深色模式

（本轮执行后回填）

## 7. 场景 14 计算中状态

（本轮执行后回填）

## 8. 缺陷表

（本轮执行后回填）

## 9. 通过清单（场景 → 证据）

（本轮执行后回填）

## 10. 有意差异核对（§6.6）

（本轮执行后回填）

## 11. 受限项

（本轮执行后回填）

## 12. 上轮修复台账复核（docs/qa-defects.md）

（本轮执行后回填）
