# Container Loader

**English** · [简体中文](./README.zh-CN.md) · [Watch demo (53s MP4)](./assets/readme/demo-en.mp4?raw=true) · [Quick start](#quick-start) · [AI analysis](#compare-costs-and-explain-unplaced-cargo) · [Parameters](#calculations-and-inputs) · [MIT](./LICENSE)

Plan a shipment in 3D, compare container costs and give the warehouse a step-by-step loading guide. Container Loader handles loose cartons, pallets and irregular shapes in the same order.

<a href="./assets/readme/demo-en.mp4?raw=true">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/mixed-load.svg">
    <img src="./assets/readme/mixed-load.gif" width="100%" alt="Rotate the 40HQ load to inspect 395 cartons across four SKUs, including eight pallets. Open the English demo video.">
  </picture>
</a>

**Can all 440 cartons ship for less than two 40HQs?** The 40HQ above takes 395 cartons and a 20GP takes the remaining 45. That saves **500** at the sample rates. The total load weighs **6,304 kg**, including the weight of eight pallets.

## Quick start

**Windows x64** — Download the portable ZIP, extract it and run `Start.cmd`. Open [the English workbench](http://127.0.0.1:3000/?lang=en) and keep the terminal open while you work. The ZIP includes Node.js and the sample files. [Download the latest release](https://github.com/Ubanillx/container-loader/releases/latest)

**From source** — Use Node.js 24 and npm. Packing, 3D inspection and exports run with the built-in engine. The Codex assistant is optional.

```sh
git clone https://github.com/Ubanillx/container-loader.git
cd container-loader
npm ci
npm run dev
```

Open the workbench in [English](http://localhost:3000/?lang=en), [简体中文](http://localhost:3000/?lang=zh-CN) or [日本語](http://localhost:3000/?lang=ja). The default language is Simplified Chinese.

1. Download the [mixed cargo CSV](./assets/readme/mixed-cargo.csv?raw=true). In **Cargo list → Import**, select the file. Import replaces the current list. Save any plan you want to revisit in **History** first.
2. Open **Container sources** and set the shipment limit to **2**. Enable **40HQ** and **20GP**. Set stock to **2** and **1** respectively. Expand each row and enter costs of **1,400** and **900** in the same currency.
3. Choose **Auto Load → Calculate**. Open **Overview** to compare both containers. Select a container or a cargo row to locate each SKU in 3D.

## Compare costs and explain unplaced cargo

The sample has 64 cartons of A, 96 of B and 120 of C shipped loose. The 160 cartons of D travel on eight pallets of 20. Each pallet measures 1,200 × 1,000 × 150 mm, weighs 20 kg empty and carries up to 500 kg.

| Fleet | Unplaced | Fill | Cost |
| --- | ---: | ---: | ---: |
| 1 × 40HQ | 99 | 88.0% | 1,400 |
| 2 × 40HQ | 0 | 52.7% | 2,800 |
| **40HQ + 20GP** | **0** | **72.8%** | **2,300** |

Fill is the average of the individual container fill rates. A single 40HQ holds 341 of the 440 cartons in this run. Set the limit to one 40HQ and open **Unplaced** to see the shortfall split into 24 cartons of B and 75 of C. Select **Edit SKU** to inspect the constraints on either row.

With Codex connected, open **Packing assistant** and ask it to run the same comparison.

> Compare one 40HQ, two 40HQs and a 40HQ plus a 20GP at the current rates. Which option ships all 440 cartons for the lowest cost? Show unplaced counts and savings. Keep the current plan.

![The packing assistant reads four SKUs, runs three scenarios and reports a saving of 500 for the mixed fleet.](./assets/readme/assistant-en.webp)

The assistant can also preview a packing list, explain a weight imbalance or try a different loading order while respecting stock limits. It calls the same packing engine as the workbench. Some assistant responses and detailed diagnostics use Chinese.

## Check the door before choosing a layout

Import the [auto-fill CSV](./assets/readme/auto-fill.csv?raw=true) and enable only the standard **40HQ**. The sample carton measures **1,440 × 760 × 450 mm** and weighs **34.5 kg**. Leave the quantity blank, allow all six orientations and set both the cargo gap and overhead clearance to zero. Calculate and open **Plans & order**.

| Cartons | Fill | What the loading crew needs to know |
| ---: | ---: | --- |
| 146 | 94.7% | Capacity reference. The engine could not verify an entry sequence. Review the layout before loading. |
| **144** | **93.4%** | **Recommended.** The door end stays clear for 22 cartons that need lifting inside. |
| 138 | 89.5% | The verified sequence requires no lifting after entry. |

The 144-carton layout reaches **2,650 mm**, 65 mm above the door opening and 40 mm below the roof. The order matters. In step 4, seven cartons go on the upper level while the floor near the door is still clear. The engine checks the entry path and support at each placement. Confirm actual clearances and lifting space on site.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/loading-guide.svg">
  <img src="./assets/readme/loading-guide.gif" width="100%" alt="Twelve loading steps for 144 cartons. Blue shows the active group, grey shows earlier groups, and the orange line traces the first carton’s path.">
</picture>

Open **Loading guide → Step through** to inspect all 12 steps. Blue marks the current group, grey marks previous loads and the orange line traces the first unit’s entry path. On a phone, **Warehouse mode** switches between instructions and 3D. Checkmarks last for the current walkthrough.

The **Warehouse copy** includes a picking checklist, layer plans and door views. The **Technical report** adds placement coordinates. Excel includes load details and warnings. Layouts with an unverified sequence show a review warning and omit the step list. [Open the five-page warehouse PDF](./assets/readme/warehouse-en.pdf)

## Calculations and inputs

The four-shape example fits **102 cartons weighing 1,204 kg** in one 20GP. The engine uses the sloped face or cutout when computing volume and testing whether two cartons can nest. [Try the four-shape CSV](./assets/readme/carton-shapes.csv?raw=true)

![The example has 24 boxes, 28 wedges, 32 trapezoids with a 220 mm low end and 18 L-shaped cartons with a 450 × 300 mm cutout.](./assets/readme/carton-shapes.svg)

| Task | Inputs and results |
| --- | --- |
| Estimate capacity | Enter length, width, height, unit weight and quantity. Leave one SKU’s quantity blank or set it to `0` for auto-fill. Compare single-SKU capacity with the calculated load. |
| Pack shaped cargo | Use boxes, right triangles, trapezoids and L-shaped cartons. Set the low end height `H2` or the cutout `L2 × H2`. Allow complementary pairs where handling rules permit. |
| Control orientation and stacking | Choose from six orientations. Set upright, rotation, side and end restrictions, top-layer-only side placement, maximum layers, no stacking and allowable weight above each carton. |
| Build pallets | Set base dimensions, height, tare, load limit, cartons per layer, layers, cartons per pallet and fork entry direction. Quantity counts cartons. Preview the pattern and partial last layer. |
| Allocate containers | Choose 20GP, 40GP, 40HQ, 45HQ or custom dimensions. Set door width and height, payload, stock, price and total container limit. Compare the resulting split and cost. |
| Arrange mixed loads | Set carton and wall gaps, overhead clearance, unload priority, groups, loading order, zone overlap, lengthwise balance and same-SKU stacking. Restrict loose cargo above pallets. |
| Inspect and adjust | Switch between isometric, side, door and top views. Check center-of-gravity offsets, weight by half and remaining payload. In **Manual Place**, enter loose-carton coordinates and orientation to check bounds, overlap, door fit and support. |

The editor displays mm or cm. The sample files and MCP tools use mm and kg. Use **Template** for an Excel workbook or import XLSX, XLS or CSV. After an input change, recalculate or validate the manual layout before exporting.

## Codex and MCP

<details>
<summary>Connect the optional assistant and import documents</summary>

Configure Codex CLI under the account running the app. The project pins `@openai/codex` to `0.174.0`. Check `codex --version` and [assistant status](http://localhost:3000/api/codex/status). Set `CODEX_BIN` in `.env.local` for a custom executable. The local Codex configuration supplies the model and image capabilities.

Attach up to two documents and four images per message, up to 25 MiB each. The server stores the originals. Supported inputs include spreadsheets, PDF, DOCX, TXT, CSV, TSV, JSON, Markdown and PNG/JPEG/WebP images. For a scanned PDF, a vision-capable model can inspect the first four page images.

State whether to preview, append or replace the cargo list. Sending only an attachment defaults to an import that can replace the list. The built-in multi-container example replaces both cargo and container sources.

</details>

<details>
<summary>Run the three cost scenarios from an MCP client</summary>

Connect over HTTP at `http://127.0.0.1:3000/api/mcp`. For stdio, run the bridge from the repository root while the app is running.

```sh
node scripts/mcp-server.mjs
```

Set `CONTAINER_LOADER_MCP_URL` on the client to override the endpoint. `get_workspace_state` returns the `clientId` for targeting a specific workbench. Omitting it selects the most recently active connected workbench.

With the mixed cargo CSV loaded, call `batch_pack_scenarios` with these arguments. The tool ranks by unplaced cartons first, then by quoted cost. `applyBest: false` keeps the comparison separate from the active plan.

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

The sample returns `bestScenarioId` of `mixed`. Supply `goods` and `fleet` for every scenario to compare up to 32 independent cases without an open workbench.

For document imports, pass `fileId`, text `content` or `spreadsheetBase64` to `import_cargo_document`. Preview with `dryRun: true` and append with `mode: "append"`. `defaultUnit` accepts `mm`, `cm` or `m`. Read `container-loader://guide/usage` for tool arguments and examples. [MCP guide source](./src/lib/mcp/guide.ts)

</details>

## Development and hosting

Next.js, React and TypeScript power the workbench. Three.js renders the load. Browser calculations run in a Web Worker, and MCP runs the same TypeScript engine in server workers. SQLite stores plan history. [Packing engine](./src/lib/packing/) · [Regression tests](./tests/packing/) · [Original offline version](https://github.com/Ubanillx/container-loader/tree/1863cfeaeadf724203b7c41c3affea539bfd5541)

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

The build produces a standalone Node.js server. For a local production build, copy the public and static assets before starting it. The Dockerfile performs these copies for container deployments.

```sh
node -e "require('node:fs').cpSync('public', '.next/standalone/public', { recursive: true })"
node -e "require('node:fs').cpSync('.next/static', '.next/standalone/.next/static', { recursive: true })"
node .next/standalone/server.js
```

Set `HISTORY_DB_PATH` for a persistent database location. The default is `data/container-loader.db` relative to the server working directory. Behind a reverse proxy, preserve `Host`, overwrite forwarded headers and disable buffering for server-sent events. Keep the workbench reachable over server loopback for local MCP connections. [Environment example](./.env.example) · [Deployment guide](./deploy/README.md)

## License

[MIT License](./LICENSE) © 2026 Ubanillx and contributors.
