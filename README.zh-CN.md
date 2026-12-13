# 集装箱装柜计算器

[English](./README.md) · **简体中文** · [观看演示（53 秒 MP4）](./assets/readme/demo-zh.mp4?raw=true) · [快速开始](#快速开始) · [智能分析](#智能分析与配柜比价) · [参数表](#计算功能与参数) · [MIT](./LICENSE)

Container Loader 支持散箱、托盘和异形箱混装。先比较用哪些柜、要花多少钱，再用 3D 预览和分步说明书指导仓库装货。

<a href="./assets/readme/demo-zh.mp4?raw=true">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/mixed-load.svg">
    <img src="./assets/readme/mixed-load.gif" width="100%" alt="旋转查看 40HQ 中四种货物的排布，共 395 箱，含 8 托货。点击观看中文演示视频。">
  </picture>
</a>

**440 箱货，怎样比开两个 40HQ 更省？** 上图这只 40HQ 装了 395 箱，剩下 45 箱用一个 20GP 就能装完。按示例单价比较，两柜合计节省 **500**。计入 8 个空托盘后，货物总重 **6,304 kg**。

## 快速开始

**Windows x64** — 下载便携版 ZIP，解压后双击 `Start.cmd`，打开[中文工作台](http://127.0.0.1:3000/?lang=zh-CN)。使用期间请保持终端窗口打开。压缩包内置 Node.js 和示例文件。[下载最新版本](https://github.com/Ubanillx/container-loader/releases/latest)

**从源码启动** — 使用 Node.js 24 和 npm。内置引擎可以独立完成装柜计算、3D 检查和文件导出。需要智能分析时再接入 Codex 助手。

```sh
git clone https://github.com/Ubanillx/container-loader.git
cd container-loader
npm ci
npm run dev
```

工作台默认显示简体中文，也可以通过链接选择界面语言。[简体中文](http://localhost:3000/?lang=zh-CN) · [English](http://localhost:3000/?lang=en) · [日本語](http://localhost:3000/?lang=ja)

1. 下载[混装货物 CSV](./assets/readme/mixed-cargo.csv?raw=true)，在 **货物清单 → 导入** 中选取文件。导入会替换当前清单，需要回看的方案请先保存到 **历史使用记录**。
2. 打开 **柜源配置**，总开柜上限填 **2**。勾选 **40HQ** 和 **20GP**，可用柜数分别填 **2** 和 **1**。展开各柜型，按同一币种填写单柜成本 **1,400** 和 **900**。
3. 选择 **自动装载 → 开始计算**。点击 **全局** 对照两柜的装载情况，切换柜号或点选货物行，在 3D 视图中定位对应货物。

## 智能分析与配柜比价

这批货有 4 个 SKU。A 有 64 箱，B 有 96 箱，C 有 120 箱，均为散装。D 的 160 箱按每托 20 箱打成 8 托。每个托盘尺寸为 1,200 × 1,000 × 150 mm，自重 20 kg，限载 500 kg。

| 用柜 | 未装 | 装载率 | 费用 |
| --- | ---: | ---: | ---: |
| 1 × 40HQ | 99 箱 | 88.0% | 1,400 |
| 2 × 40HQ | 0 箱 | 52.7% | 2,800 |
| **40HQ + 20GP** | **0 箱** | **72.8%** | **2,300** |

表中的装载率取各柜空间装载率的算术平均值。把柜源限制为一个 40HQ，本次计算装入 341 箱。打开 **未装载**，就能看到剩下的 99 箱里有 24 箱 B、75 箱 C。点击对应货物的编辑按钮，可以回到原行核对限制条件。

接入 Codex 后，在右上角的 **装柜助手** 输入下面这段话即可复算。

> 按当前单价比较一个 40HQ、两个 40HQ、一个 40HQ 加一个 20GP。哪种方案能以最低费用装完这 440 箱？请列出各方案的未装箱数和费用，算出节省金额，保留当前方案。

![装柜助手读取 4 种货物，并行计算三种配柜方案，显示各方案的费用和未装箱数。](./assets/readme/assistant-zh.webp)

助手还可以预览装箱单、解释前后或左右偏重的原因，也可以在库存上限内尝试其他装载顺序。它调用工作台使用的同一套装柜引擎。

## 为什么自动满柜推荐 144 箱

导入[自动满柜 CSV](./assets/readme/auto-fill.csv?raw=true)，只启用标准 **40HQ**。纸箱尺寸为 **1,440 × 760 × 450 mm**，单重 **34.5 kg**。数量留空，允许六种朝向，箱间隙和顶部操作间隙均设为零。计算后打开 **方案与顺序**。

| 箱数 | 装载率 | 现场操作条件 |
| ---: | ---: | --- |
| 146 | 94.7% | 容量参考。引擎未能验证可行的入柜顺序，需先复核布局。 |
| **144** | **93.4%** | **自动推荐。** 门端留出操作空间，22 箱需要完全过门后在柜内举升。 |
| 138 | 89.5% | 入柜路径已验证，无需过门后举升。 |

144 箱方案最高 **2,650 mm**，比柜门高 65 mm，距柜顶还有 40 mm。装载顺序会影响能否举升。例如第 4 步先把 7 箱送到上层，此时靠门的下层仍有空间。引擎逐箱检查入柜路径和支撑条件，现场还要核对实测净空和举升空间。

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/loading-guide.svg">
  <img src="./assets/readme/loading-guide.gif" width="100%" alt="144 箱分 12 步装入 40HQ，蓝色标出本步货物，灰色表示已装货物，橙线表示本步首箱的入柜路径。">
</picture>

打开 **装货说明书 → 按步骤演示** 查看全部 12 步。蓝色标出本步货物，灰色表示已装货物，橙线表示本步首箱的入柜路径。手机上进入 **仓库作业**，可以在文字说明和 3D 视图之间切换。核对勾选只保留在本次演示中。

**仓库作业版** 包含备货清单、分层俯视图和柜门正视图。**完整技术版** 增加逐件坐标。Excel 提供装载明细和告警。入柜顺序未通过验证时，说明书会提示复核并隐藏操作步骤。[查看 5 页仓库版 PDF](./assets/readme/warehouse-zh.pdf)

## 计算功能与参数

四种箱型的示例共 **102 箱，重 1,204 kg**，可以装入一个 20GP。引擎按实际斜面和缺口计算体积，并判断能否反扣配对。[下载四种箱型 CSV](./assets/readme/carton-shapes.csv?raw=true)

![示例含 24 个方箱、28 个三角箱、32 个低端高 220 mm 的梯形箱，以及 18 个缺口为 450 × 300 mm 的 L 型箱。](./assets/readme/carton-shapes.svg)

| 任务 | 可设置的参数与计算结果 |
| --- | --- |
| 估算容量 | 填写长、宽、高、单重和数量。每次可将一个 SKU 的数量留空或填 `0` 自动装满，对比单品理论容量与实际排布结果。 |
| 计算异形箱 | 支持方箱、直角三角箱、梯形箱和 L 型箱。可填低端高度 `H2` 或缺口尺寸 `L2 × H2`，在运输条件允许时尝试反扣配对。 |
| 限定朝向和堆码 | 从六种朝向中选择可用姿态，设置向上、旋转、侧放、竖放、仅顶层侧放、禁止堆叠、最大层数和上层承重。 |
| 规划托盘 | 设置托盘长宽高、自重、限载、每层箱数、层数、每托箱数和进叉方向。数量按纸箱填写，可预览每层排法和末层余箱。 |
| 自动配柜 | 选择 20GP、40GP、40HQ、45HQ 或自定义柜型，设置内尺寸、门宽、门高、载重、库存、单柜成本和开柜上限，对比各柜分货及费用。 |
| 混装与卸货 | 设置箱间及柜壁预留、顶部操作间隙、卸货优先级、分组、摆放顺序、分区重叠、纵向配重和同 SKU 堆叠，可禁止散箱压在托货上方。 |
| 检查与调整 | 切换等轴测、侧视、柜门视和俯视，核对重心偏置、前后及左右重量和剩余载重。在 **手动摆放** 中输入散箱坐标和姿态，检查越界、重叠、过门与支撑情况。 |

界面尺寸可切换 mm 和 cm。示例文件与 MCP 使用 mm 和 kg。点击 **模板** 获取 Excel 填写样表，支持导入 XLSX、XLS 和 CSV。修改输入后，重新计算或校验手动布局再导出。

## Codex 与 MCP

<details>
<summary>接入可选助手和导入单据</summary>

在运行应用的账号下配置 Codex CLI。项目使用 `@openai/codex` 版本 `0.174.0`。可以通过 `codex --version` 和[助手状态接口](http://localhost:3000/api/codex/status)检查连接。需要指定可执行文件时，在 `.env.local` 设置 `CODEX_BIN`。模型和图片识别能力取自本机 Codex 配置。

每条消息最多附带 2 份文档和 4 张图片，单文件上限 25 MiB。服务端保存原件。支持电子表格、PDF、DOCX、TXT、CSV、TSV、JSON、Markdown 和 PNG、JPEG、WebP 图片。扫描 PDF 可将前 4 页交给支持图片的模型识别。

发送时可说明先预览、追加还是替换货物。只发附件时，助手默认尝试导入并替换清单。内置的多柜示例会替换当前货物和柜源。

</details>

<details>
<summary>通过 MCP 客户端复算三组费用</summary>

HTTP 地址为 `http://127.0.0.1:3000/api/mcp`。使用 stdio 的客户端可在应用运行期间，从仓库根目录启动桥接脚本。

```sh
node scripts/mcp-server.mjs
```

端口变化时，在客户端设置 `CONTAINER_LOADER_MCP_URL`。用 `get_workspace_state` 获取 `clientId` 可以指定工作台，省略时会选择最近活跃且仍连接的工作台。

工作台导入混装 CSV 后，使用以下参数调用 `batch_pack_scenarios`。工具先比较未装箱数，再按完整报价比较费用。设置 `applyBest: false` 只做试算，保留当前方案。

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

示例返回的 `bestScenarioId` 为 `mixed`。为每个方案都提供 `goods` 和 `fleet` 时，可脱离浏览器工作台独立试算，一次最多比较 32 个方案。

导入单据时，向 `import_cargo_document` 传入 `fileId`、文本 `content` 或 `spreadsheetBase64`。设置 `dryRun: true` 预览，设置 `mode: "append"` 追加。`defaultUnit` 支持 `mm`、`cm` 和 `m`。完整参数与示例见资源 `container-loader://guide/usage`。[MCP 使用指南源码](./src/lib/mcp/guide.ts)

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
