# Container Loader 装柜计算器

[English](./README.md) · **简体中文** · [快速开始](#快速开始) · [配柜比价](#配柜比价) · [智能分析](#智能分析) · [装货说明书](#装货说明书) · [MIT](./LICENSE)

Container Loader 是一款在浏览器里使用的开源装柜工具。导入货物清单，选好柜型，填上报价，就能估算用柜数量和费用，还能在 3D 视图里查看每个柜的货物怎么摆。订货数量还没定时，也可以先输入纸箱尺寸，试算一个柜能装多少箱。

[**观看中文演示**](./assets/readme/demo-zh.mp4?raw=true) · 2 分 14 秒 · 普通话配音，中文字幕

<a href="./assets/readme/demo-zh.mp4?raw=true">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/mixed-load.svg">
    <img src="./assets/readme/mixed-load.gif" width="100%" alt="旋转查看两柜中较大的一柜。四种颜色分别代表四种规格的纸箱。点击观看中文演示。">
  </picture>
</a>

视频先用一批散箱和托盘货演示怎样查找没装下的货物，判断第二个柜能否换小。随后换成同一种规格的纸箱，看看柜门高度为什么会影响装货顺序。

20 秒看懂从手工到 AI 助手的五个步骤：

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/quick-tour-zh-poster.png">
  <img src="./assets/readme/quick-tour-zh.gif" width="800" alt="五步上手动图：录入货物、配置柜源、开始计算、看懂结果与装货说明、AI 助手分析单据">
</picture>

## 快速开始

**Windows x64 便携版** 下载 ZIP 压缩包，完整解压后双击 `Start.cmd`，打开中文工作台。使用期间请保持终端窗口打开。便携版内置 Node.js，示例表格在 `assets/readme` 目录里。[下载最新版本](https://github.com/Ubanillx/container-loader/releases/latest) · [打开中文工作台](http://127.0.0.1:3000/?lang=zh-CN)

<details>
<summary>使用 Node.js 24 和 npm 从源码启动</summary>

```sh
git clone https://github.com/Ubanillx/container-loader.git
cd container-loader
npm ci
npm run dev
```

工作台默认使用简体中文，也可以通过下面的链接选择界面语言。[简体中文](http://localhost:3000/?lang=zh-CN) · [English](http://localhost:3000/?lang=en) · [日本語](http://localhost:3000/?lang=ja)

</details>

### 第一次装柜

1. **录入货物。** 在「货物清单」里为每种货物添加一行，填写纸箱外尺寸、每箱重量和箱数。已有表格可以点「导入」，支持 XLSX、XLS 和 CSV。点「模板」可下载 Excel 样表。导入会替换当前清单，需要保留原方案时，先到「历史使用记录」点「保存当前」。
2. **设置装货要求。** 纸箱必须正放时，限定允许的朝向。打托的货物按纸箱总数填写，再填每托箱数、托盘尺寸和自重，这样计算载重时就会计入托盘的重量。
3. **选择货柜。** 在「柜源配置」里勾选柜型，填写各柜型的可用数量和本次开柜总数上限。核对柜内尺寸、柜门尺寸和限重。需要比价时，按同一币种填写各柜型的单柜成本。
4. **查看结果。** 选择「自动装载」，点击「开始计算」。先看「未装载」里还有哪些货，再点「全局」对照各柜的分货情况。选中一个柜后，点击货物行就能在 3D 视图中找到它。修改参数后记得重新计算。

## 配柜比价

这批货共 440 箱。A、B、C 三种货物分别有 64 箱、96 箱和 120 箱，都按散箱装。D 需要打托，数量填 **160 箱**，每托填 **20 箱**，系统就会按 8 托计算。[下载混装示例 CSV](./assets/readme/mixed-cargo.csv?raw=true)

示例用的托盘尺寸为 1,200 × 1,000 × 150 mm，每个托盘自重 20 kg，限载 500 kg。计入托盘自重后，整批货重 6,304 kg。

先只勾选 40 英尺高柜（40HQ），可用数量填 2，单价填 1,400。第一次把总开柜上限设为 1，能装进 341 箱。点开「未装载」可以看到，B 还剩 24 箱，C 还剩 75 箱。点击对应行的编辑按钮，可以核对这两种货物的装载限制。再把上限改为 2，重新计算。

| 配柜方案 | 未装箱数 | 平均装载率 | 按示例报价计算的费用 |
| --- | ---: | ---: | ---: |
| 一个 40HQ | 99 箱 | 88.0% | 1,400 |
| 两个 40HQ | 0 箱 | 52.7% | 2,800 |
| **一个 40HQ 加一个 20GP** | **0 箱** | **72.8%** | **2,300** |

要复算最后一行，再勾选 20 英尺普柜（20GP），可用数量填 1，单价填 900。总开柜上限仍为 2。

系统会把整批货重新分配，结果是 **高柜装 395 箱，普柜装 45 箱**。按这组报价，第二个柜换成普柜能省 **500**。表中的平均装载率是各柜空间装载率的算术平均值。

### 智能分析

接入 Codex 后，打开「装柜助手」，就可以针对当前清单提问。助手会调用工作台的装柜引擎试算，也能帮你查找货物没装下的原因，分析柜内哪一侧偏重。

> 这批货用一个 40HQ、两个 40HQ，或者一个 40HQ 加一个 20GP，分别能装多少箱？按当前报价算一下各要花多少钱，哪种方案能用最低的费用装完这批货？请保留当前方案。

![装柜助手读取工作台的货物清单，分别试算三种方案，列出未装箱数和费用。](./assets/readme/assistant-zh.webp)

有装箱单时，也可以把文件发给助手，请它先列出识别到的货物，核对后再导入。日常的装柜计算、3D 查看和文件导出都可以独立使用。[助手配置与支持的文件格式](#codex-与-mcp)

## 多箱共用纸滑托

自动装柜或手动校验后，在货物录入的「纸滑托」里选择「整柜添加」或「手动选箱」。也可以在单柜 3D 预览里点左上角的「纸滑托」。

- **整柜添加**默认每层 3 箱、叠 2 层，6 箱共用一张。用加减按钮或直接输入数字调整。系统优先沿柜宽寻找相邻、上下对齐的完整箱组。核对张数后点「添加 … 张纸滑托」即可。点「逐张预览」自动定位箱组，点「未成组」查看余箱号。已有纸滑托、整托和余箱均保留。
- **手动选箱**时，在 3D 图中点选要共用一张纸滑托的箱子，再点一次可取消。点「从清单选」可按箱号或货名找到被挡住的箱子。选好后点「添加纸滑托」。可跨层、跨 SKU，每箱限用一张。
- **翻边设置**默认柜门侧和右侧各留 **18 cm**，沿箱底向上折，与箱壁成 **10°**。左右方向以站在柜门往里看为准。展开该项可改长度、方向和夹角。0° 贴合箱壁，90° 水平展开。纸滑托厚度和自重按零计算。
- **调整或移除**时，点击成员箱的「编辑纸滑托」，或在「手动选箱」的下拉列表里选编号。保存的历史方案、Excel 和 PDF 都能查看纸滑托。重新自动装柜后按新位置选箱。

例如每箱 138 × 67 × 65 cm，沿柜宽摆 3 箱、叠 2 层，箱组宽 201、深 138、高 130 cm，纸滑托展开尺寸为 156 × 219 cm。默认翻边竖直高度约 17.7 cm，水平投影约 3.1 cm。

在装柜助手中选择「预览整柜纸滑托，查看选箱和批量用法」。也可以先在纸滑托面板选箱或填好整柜规则，直接告诉助手「给选中的箱子加一张纸滑托」或「按这个规则给整柜添加」。输入框上方显示随消息提交的草稿。

- 批量时可说「给第 1 柜整柜添加纸滑托，每层 3 箱，叠 2 层，翻边 18 厘米，与箱壁夹角 10 度」。
- 新增时可说「第 1 柜的 1 至 6 号箱共用一张纸滑托，翻边 18 厘米」。
- 修改时可说「把第 1 柜纸滑托 1 改成只在柜门端翻边 20 厘米，夹角 5 度」。
- 移除时可说「移除第 1 柜纸滑托 1，保留箱子」。

MCP 客户端先用 `get_container_items` 读取箱号、位置和版本，再用 `edit_slip_sheet` 新增、修改或移除。整柜用 `batch_add_slip_sheets` 预览，带上相同规则、`dryRun: false` 和预览版本 `expectedRevision` 即可提交。界面箱号从 1 开始，MCP 的 `itemIndex` 从 0 开始。[MCP 操作示例](./src/lib/mcp/guide.ts)

## 单品满柜试算

如果纸箱规格已经确定，订货数量还没定，可以把数量留空或填 `0`。系统会尝试多种摆法，检查纸箱能否按顺序通过柜门。每次可以选一种货物这样试算。

换一份清单，只用一个标准 **40HQ**。纸箱尺寸为 **1,440 × 760 × 450 mm**，每箱重 **34.5 kg**。允许六种朝向，箱间隙和顶部操作间隙均设为零。计算后打开「方案与顺序」。[下载满柜试算 CSV](./assets/readme/auto-fill.csv?raw=true)

| 箱数 | 空间装载率 | 现场需要哪些操作条件 |
| ---: | ---: | --- |
| 146 | 94.7% | 柜内能排下这些箱子，但系统还没找到可验证的入柜顺序，采用前需要复核。 |
| **144** | **93.4%** | **本例推荐方案。** 靠门处留出了操作空间，22 箱要完全通过柜门后再举升。 |
| 138 | 89.5% | 入柜路径已通过验证。现场无法在柜内举升时，可以选这个方案。 |

为什么装 144 箱还要考虑举升？这套方案的堆高是 2,650 mm，比柜门开口高 65 mm，离柜顶还有 40 mm。要把纸箱送到上层，就得先在柜内留出举升空间。实际装货前，还要核对现场的柜门净高和操作空间。

## 装货说明书

打开「装货说明书」，选择「按步骤演示」。蓝色是这一步要装的纸箱，灰色是已经装好的货物，橙线标出本步第一箱的入柜路径。上面的 144 箱分 12 步装完。看第 4 步，趁靠门处还有空间，先把 7 箱送到上层。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/loading-guide.svg">
  <img src="./assets/readme/loading-guide.gif" width="100%" alt="144 箱分 12 步装柜。先留出靠门处的空间，等上层纸箱就位后再继续装货。">
</picture>

仓库同事可以在手机上打开「仓库作业」，切换文字说明和 3D 视图，逐步核对。勾选状态保留到本次演示结束。需要打印时，导出「仓库作业版」即可拿到备货清单、分层俯视图和柜门正视图。[查看 5 页仓库版 PDF](./assets/readme/warehouse-zh.pdf)

要核对每件货物的坐标，可以导出「完整技术版」。Excel 里有装载明细和告警。入柜顺序尚未通过验证时，说明书会提示复核，并隐藏操作步骤。

## 货物与货柜参数

工作台的尺寸单位可以切换为 mm 或 cm。示例表格和 MCP 装柜工具使用 mm 和 kg。

| 需要控制的条件 | 可设置或查看的内容 |
| --- | --- |
| 朝向和堆码 | 从六种朝向中选择允许的摆法，可限制旋转、侧放和竖放，也可只允许顶层侧放。设置最大层数、上层承重，或禁止堆叠。 |
| 托盘 | 设置长宽高、自重、限载、进叉方向、每层箱数、层数和每托箱数。末层装不满时，可以预览余箱的排法。 |
| 柜型和数量 | 选择 20GP、40GP、40HQ、45HQ 或自定义柜型，调整柜门宽高、载重、可用数量、单柜成本和总开柜上限。 |
| 混装和卸货 | 设置箱间、柜壁和顶部的预留空间，指定卸货优先级、分组、摆放顺序、分区重叠和纵向配重。可限制同种货物的堆叠方式，禁止散箱压在托盘货上。 |
| 重量分布 | 查看重心偏移、前后及左右两侧的重量和剩余载重。 |
| 手动调整 | 切换等轴测、侧视、俯视和柜门视图。在「手动摆放」中输入散箱坐标和朝向。导出前先校验，检查纸箱是否越界或重叠、能否通过柜门、底部支撑是否足够。 |

### 异形箱

直角三角箱的低端高度为零。梯形箱要填写低端高度 `H2`，L 型箱要填写缺口的长度和高度 `L2 × H2`。如果货物允许反扣，系统会尝试把外形互补的两箱拼在一起。

![方箱、直角三角箱、梯形箱和 L 型箱的尺寸示意图。](./assets/readme/carton-shapes.svg)

这份示例包含四种箱型，共 102 箱，重 1,204 kg，用一个 20GP 就能装完。[下载四种箱型 CSV](./assets/readme/carton-shapes.csv?raw=true)

## Codex 与 MCP

<details>
<summary>接入装柜助手和导入单据</summary>

用运行应用的账号配置 Codex CLI。项目使用 `@openai/codex` 版本 `0.174.0`。运行 `codex --version` 查看版本，通过状态接口检查连接。如需指定可执行文件，在 `.env.local` 设置 `CODEX_BIN`。助手使用的模型和图片识别能力取决于本机的 Codex 配置。[检查助手状态](http://localhost:3000/api/codex/status)

每条消息最多附上 2 份文档和 4 张图片，每个文件最大 25 MiB。服务端会保存原件。支持电子表格、PDF、DOCX、TXT、CSV、TSV、JSON、Markdown，以及 PNG、JPEG 和 WebP 图片。如果模型支持图片识别，还能读取扫描版 PDF 的前 4 页。

发送文件时请说明是先预览、追加货物，还是替换清单。只发附件时，助手可能会直接导入并替换当前清单。使用内置多柜示例会同时替换货物和柜源配置。

</details>

<details>
<summary>通过 MCP 客户端批量比较装柜方案</summary>

HTTP 地址为 `http://127.0.0.1:3000/api/mcp`。如果客户端使用 stdio，请保持应用运行，在仓库根目录启动桥接脚本。

```sh
node scripts/mcp-server.mjs
```

需要更改连接地址时，在客户端设置 `CONTAINER_LOADER_MCP_URL`。调用 `get_workspace_state` 获取 `clientId`，可以指定要操作的工作台。省略时，系统会选择最近活跃且仍在线的工作台。

在工作台导入混装示例后，用以下参数调用 `batch_pack_scenarios`。工具优先选择剩余箱数最少的方案，报价齐全时再比较费用。`applyBest: false` 表示只试算，保留当前方案。

```json
{
  "rankBy": "cost",
  "applyBest": false,
  "scenarios": [
    { "id": "one", "fleet": [{ "type": "40HQ", "cost": 1400, "maxCount": 2 }], "fleetMaxTotal": 1 },
    { "id": "two", "fleet": [{ "type": "40HQ", "cost": 1400, "maxCount": 2 }], "fleetMaxTotal": 2 },
    {
      "id": "mixed",
      "fleet": [
        { "type": "40HQ", "cost": 1400, "maxCount": 2 },
        { "type": "20GP", "cost": 900, "maxCount": 1 }
      ],
      "fleetMaxTotal": 2
    }
  ]
}
```

本例返回的 `bestScenarioId` 是 `mixed`。如果给每种方案都传入 `goods` 和 `fleet`，就可以独立试算，一次最多比较 32 种方案。

导入单据时，向 `import_cargo_document` 传入 `fileId`、文本 `content` 或 `spreadsheetBase64`。设置 `dryRun: true` 可以预览，设置 `mode: "append"` 可以追加。`defaultUnit` 支持 `mm`、`cm` 和 `m`。资源 `container-loader://guide/usage` 提供完整的参数说明和示例。[MCP 使用指南源码](./src/lib/mcp/guide.ts)

</details>

## 开发与部署

工作台基于 Next.js、React 和 TypeScript，使用 Three.js 渲染。浏览器通过 Web Worker 计算，MCP 通过服务端工作线程运行同一套 TypeScript 引擎。方案历史保存在 SQLite 中。[装柜引擎](./src/lib/packing/) · [回归测试](./tests/packing/) · [原始离线版](https://github.com/Ubanillx/container-loader/tree/1863cfeaeadf724203b7c41c3affea539bfd5541)

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

构建会生成独立运行的 Node.js 服务。用本地生产构建启动时，先复制公共资源和静态文件。使用 Docker 部署时，Dockerfile 会完成这两步。

```sh
node -e "require('node:fs').cpSync('public', '.next/standalone/public', { recursive: true })"
node -e "require('node:fs').cpSync('.next/static', '.next/standalone/.next/static', { recursive: true })"
node .next/standalone/server.js
```

`HISTORY_DB_PATH` 可指定持久化数据库路径，默认为服务运行目录下的 `data/container-loader.db`。使用反向代理时，透传 `Host`，由代理覆盖转发头，并关闭 SSE 缓冲。工作台端口需能从服务端本机回环地址访问，供 MCP 调用。[环境变量示例](./.env.example) · [部署指南](./deploy/README.md)

## 开源协议

[MIT 许可证](./LICENSE) © 2026 Ubanillx 及贡献者。
