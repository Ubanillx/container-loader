# Container Loader

**English** · [简体中文](./README.zh-CN.md) · [Get started](#get-started) · [Compare costs](#compare-container-costs) · [AI assistant](#ask-the-packing-assistant) · [Loading guide](#follow-the-loading-guide) · [MIT](./LICENSE)

Container Loader is an open-source web app for planning container loads. Import a packing list to see how many containers you need, where each carton or pallet goes in 3D and how much the containers will cost at your rates. If you’re planning an order, start with a carton size to estimate how many will fit in one container.

[**Watch the narrated demo**](./assets/readme/demo-en.mp4?raw=true) · 1 min 52 sec · English audio and captions

<a href="./assets/readme/demo-en.mp4?raw=true">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/mixed-load.svg">
    <img src="./assets/readme/mixed-load.gif" width="100%" alt="Rotating view of the larger container in a two-container shipment. Colors identify the four carton sizes. Open the English video.">
  </picture>
</a>

The demo follows a shipment of loose cartons and pallets. It shows how to check what’s left over and decide whether a smaller second container will do. A separate example shows how the height of the doors affects the order in which the crew can load the cartons.

**Quick tour (20 s):**

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/quick-tour-en-poster.png">
  <img src="./assets/readme/quick-tour-en.gif" width="800" alt="Five-step quick tour GIF: add cargo, configure containers, calculate, read the loading guide, and let the AI assistant analyze a document.">
</picture>

## Get started

**Windows x64** Download the portable ZIP, extract it and double-click `Start.cmd`. Keep the terminal open and visit the English workbench. The package includes Node.js and the sample spreadsheets in `assets/readme`. [Download the latest release](https://github.com/Ubanillx/container-loader/releases/latest) · [Open in English](http://127.0.0.1:3000/?lang=en)

<details>
<summary>Run from source with Node.js 24 and npm</summary>

```sh
git clone https://github.com/Ubanillx/container-loader.git
cd container-loader
npm ci
npm run dev
```

The workbench defaults to Simplified Chinese. Choose a language when you open it. [English](http://localhost:3000/?lang=en) · [简体中文](http://localhost:3000/?lang=zh-CN) · [日本語](http://localhost:3000/?lang=ja)

</details>

### Plan your first load

1. **Enter the cargo.** In **Cargo list**, add a row for each item or choose **Import** for an XLSX, XLS or CSV file. Enter the outside dimensions, weight per carton and carton count. Use **Template** for a blank workbook. Import replaces the list, so save any plan you need under **History → Save snapshot** first.
2. **Set handling rules.** For cartons that must stay upright, restrict their orientation. For palletized cargo, enter the total carton count, cartons per pallet and pallet dimensions. Include the empty pallet weight so the payload calculation accounts for it.
3. **Choose containers.** In **Container sources**, select the available types, enter the number of each and set the shipment limit. Check the inside dimensions, door opening and payload. To compare costs, enter a rate per container in the same currency for every type.
4. **Calculate and inspect.** Select **Auto Load → Calculate**. Check **Unplaced** for any items left out. Open **Overview** to compare containers, then select one and click a cargo row to locate that item in 3D. Recalculate after editing the inputs.

## Compare container costs

The sample shipment has 440 cartons. A, B and C ship loose, with 64, 96 and 120 cartons respectively. For D, enter **160 cartons** and **20 per pallet**. Each pallet measures 1,200 × 1,000 × 150 mm, weighs 20 kg empty and can carry 500 kg. The shipment weighs 6,304 kg including all eight pallets. [Download the mixed cargo CSV](./assets/readme/mixed-cargo.csv?raw=true)

Enable only the 40-foot high cube (40HQ), enter a rate of 1,400 and set stock to two. Limit the first run to one container. It takes 341 cartons. **Unplaced** lists 24 cartons of B and 75 of C. Select **Edit SKU** to check the handling rules for either item. Then raise the limit to two and recalculate.

| Containers available | Cartons left out | Average fill | Cost at sample rates |
| --- | ---: | ---: | ---: |
| One 40HQ | 99 | 88.0% | 1,400 |
| Two 40HQs | 0 | 52.7% | 2,800 |
| **One 40HQ and one 20GP** | **0** | **72.8%** | **2,300** |

For the last run, also enable one 20-foot general purpose container (20GP) at 900. Keep the overall limit at two. The planner redistributes the whole shipment, putting **395 cartons in the 40HQ and 45 in the 20GP**. Using the smaller second container saves **500** at these rates. Average fill gives each container equal weight.

### Ask the packing assistant

With Codex connected, open **Packing assistant** and ask a question about the current list. The assistant uses the same calculations as the workbench. It can compare alternatives, explain why cargo was left out or help you investigate uneven weight distribution.

> Compare one 40HQ, two 40HQs and a 40HQ with a 20GP. Use my rates. Which option carries the whole shipment at the lowest cost? Show the cost and any cartons left out for each option. Keep my current plan.

![The assistant checks the cargo list, calculates three options and compares their costs. Some detailed results appear in Chinese.](./assets/readme/assistant-en.webp)

You can also attach a packing list and ask for a preview before importing it. Some assistant responses and diagnostics appear in Chinese. Packing, 3D inspection and exports work independently of Codex. [Assistant setup and file formats](#codex-and-mcp)

## Share a paper slip sheet across cartons

After packing or validating a manual plan, open **Slip sheet** in the goods panel or the 3D view. Choose **Whole container** for automatic grouping or **Pick cartons** to click individual cartons in 3D. Use **Carton list** to find hidden cartons by number, name and coordinates. A sheet can cover several layers or SKUs in one container. Each carton can belong to one sheet.

Each rectangular sheet has **18 cm** flaps at the door and the right wall as seen from the door. The yellow flaps fold up at **10°** from the vertical carton faces. Open **Flap settings** to adjust the length, sides and angle. Set 0° for a flush fit or 90° to lay them flat. Sheet thickness and weight count as zero. Select a member carton or a saved sheet number to edit or remove the sheet. Saved plans, Excel and PDF include sheet assignments. Select cartons again after a fresh automatic packing run.

Choose **Whole container** to group adjacent, vertically aligned cartons. The default is 3 cartons per layer and 2 layers per sheet. Check the count and any ungrouped carton numbers, choose **Inspect** to preview individual sheets, then apply the batch. Existing assignments, pallet units and incomplete groups stay in place. You can also ask the assistant “Add slip sheets throughout container 1, with 3 cartons per layer and 2 layers per sheet” or “Apply the rule in my draft.”

With the selection open, ask the assistant “Put the selected cartons on one slip sheet.” You can also specify carton numbers, for example “Put cartons 1 through 6 in container 1 on one slip sheet with an 18 cm flap.” To change or remove it, try “Set sheet 1 in container 1 to a 20 cm door flap at 5° from vertical” or “Remove sheet 1 in container 1 and keep the cartons.”

MCP clients can read placements and the current revision with `get_container_items` and call `edit_slip_sheet` to create, update or remove a sheet. Use `batch_add_slip_sheets` to preview a container, then pass the same rule with `dryRun: false` and the preview revision as `expectedRevision` to apply it. Carton numbers start at 1 in the UI and `itemIndex` starts at 0 in MCP. [MCP examples](./src/lib/mcp/guide.ts)

## Estimate carton capacity

For a new order with one carton size, leave the quantity blank or enter `0`. The planner tries different layouts and checks how the cartons can pass through the doors. You can use this setting for one item at a time.

Try a standard **40HQ** with cartons measuring **1,440 × 760 × 450 mm** and weighing **34.5 kg** each. Enable all six orientations, set the carton gap and overhead clearance to zero, then calculate and open **Plans & order**. [Download the capacity example](./assets/readme/auto-fill.csv?raw=true)

| Cartons | Space used | Loading conditions |
| ---: | ---: | --- |
| 146 | 94.7% | The layout fits inside. The planner could not confirm a loading sequence, so review the entry path before using it. |
| **144** | **93.4%** | **Recommended for these settings.** The sequence leaves room to raise 22 cartons after they pass through the doors. |
| 138 | 89.5% | Choose this verified sequence if the crew cannot lift cartons inside the container. |

In the 144-carton plan, the stack reaches 2,650 mm. That’s 65 mm above the door opening, with 40 mm to spare under the roof. The crew needs room to lift the upper cartons inside. Check the actual door height and lifting space before loading.

## Follow the loading guide

Open **Loading guide → Step through**. Blue marks the cartons to load now, gray shows those already in place and the orange line traces the path of the first carton in the group. In step 4 of this 12-step plan, the crew places seven cartons on top while there’s still room to work near the doors.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/loading-guide.svg">
  <img src="./assets/readme/loading-guide.gif" width="100%" alt="The 144-carton load builds up in 12 steps, with space left near the door until the upper cartons are in place.">
</picture>

On a phone, **Warehouse mode** lets the crew switch between the instructions and 3D view. Checkmarks last for the current walkthrough. To print the checklist, layer plans and door views, export the **Warehouse copy**. [View the five-page PDF](./assets/readme/warehouse-en.pdf)

The **Technical report** adds coordinates for each unit. Excel includes loading details and warnings. If the planner cannot verify the loading sequence, the guide flags the layout for review and omits the steps.

## Cargo and container settings

The editor displays dimensions in mm or cm. The sample files and MCP packing tools use mm and kg.

| What you need to control | Settings to check |
| --- | --- |
| Carton orientation and stacking | Choose among six orientations. Allow rotation, side or end placement, or restrict side placement to the top layer. Limit layers and weight on top, or prohibit stacking. |
| Pallets | Set length, width, height, empty weight, load limit, fork entry direction, cartons per layer, layers and cartons per pallet. Preview the last layer if it’s only partly full. |
| Container size and availability | Choose 20GP, 40GP, 40HQ, 45HQ or custom dimensions. Adjust door width and height, payload, stock, unit cost and the total container limit. |
| Access and unloading | Reserve space between cartons, at the walls and overhead. Set unloading priority, groups, loading order, zone overlap and lengthwise weight balance. Control stacking of identical items and loose cartons above pallets. |
| Weight distribution | Check the center of gravity, front-to-back and side-to-side weight distribution and remaining payload. |
| Manual adjustments | Switch between isometric, side, top and door views. In **Manual Place**, enter coordinates and orientation for loose cartons. Validate the layout before export to check boundaries, overlap, door fit and support. |

### Irregular cartons

For a triangular carton, the low end is zero. For a trapezoid, enter the low end height `H2`. For an L-shaped carton, enter the cutout length and height `L2 × H2`. If handling rules allow it, the planner can try fitting two complementary shapes together.

![Profiles of a rectangular carton, a wedge, a trapezoid and an L-shaped carton with the dimensions needed for each.](./assets/readme/carton-shapes.svg)

The four-shape sample fits 102 cartons weighing 1,204 kg in one 20GP. [Download the carton shapes CSV](./assets/readme/carton-shapes.csv?raw=true)

## Codex and MCP

<details>
<summary>Connect the optional assistant and import documents</summary>

Configure Codex CLI under the account that runs the app. The project pins `@openai/codex` to `0.174.0`. Check `codex --version` and the status endpoint. Set `CODEX_BIN` in `.env.local` to use a custom executable. Model and image support depend on your Codex configuration. [Check assistant status](http://localhost:3000/api/codex/status)

Each message can include up to two documents and four images, each up to 25 MiB. The server stores the originals. Supported formats include spreadsheets, PDF, DOCX, TXT, CSV, TSV, JSON, Markdown and PNG, JPEG or WebP images. A vision-capable model can read the first four pages of a scanned PDF.

Specify whether to preview the rows, append them or replace the list. Sending an attachment alone can replace the current list. The built-in multi-container example replaces both the cargo list and the container settings.

</details>

<details>
<summary>Compare shipments from a Model Context Protocol (MCP) client</summary>

Connect over HTTP at `http://127.0.0.1:3000/api/mcp`. For stdio, start the bridge from the repository root while the app is running.

```sh
node scripts/mcp-server.mjs
```

Set `CONTAINER_LOADER_MCP_URL` on the client to override the endpoint. Use `get_workspace_state` to find the `clientId` of a specific workbench. Omitting it selects the most recently active connected workbench.

After importing the mixed cargo CSV, call `batch_pack_scenarios` with the arguments below. The tool ranks plans by the fewest cartons left out, then by cost when all rates are available. With `applyBest: false`, you can compare plans while keeping the one on screen.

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

The sample returns `mixed` as `bestScenarioId`. To compare up to 32 scenarios without an open workbench, supply `goods` and `fleet` for every scenario.

To import a document, pass `fileId`, text `content` or `spreadsheetBase64` to `import_cargo_document`. Preview with `dryRun: true` and append with `mode: "append"`. `defaultUnit` accepts `mm`, `cm` or `m`. The resource `container-loader://guide/usage` lists the arguments and examples. [MCP guide source](./src/lib/mcp/guide.ts)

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
