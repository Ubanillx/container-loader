# TOPMAX 集装箱装柜计算工作台设计规范

本规范沉淀自已完成落地并验证的 UI/UX 改造，供后续界面迭代与组件新增复用。实际色值、圆角与暗色模式映射以 `src/app/globals.css` 为唯一真值来源。

## 方向

- **定位**：阿里系 / Ant Design 风格的高密度轻快工程工作台，面向多货物、多货柜装柜规划（用户确认）。
- **布局骨架**：顶部半透明悬浮命令栏 + 左侧可缩放/可收起的纯白货物检查器 + 右侧全屏 3D 装柜舞台 + 底部可展开/可拖拽高度的结果工作台，桌面与移动端断点为 `1024px`（`src/app/layout.tsx` 注入 `m-ui` 标识）（用户确认）。
- **视觉克制**：左栏去 AI 模板感与厚重卡片嵌套，改用纯白底 + 浅灰填充输入 + 细线分组；深色模式通过 `@media (prefers-color-scheme: dark)` 与浅色模式一一映射，页面不在正文内硬编码色值（用户确认）。
- **数据排版**：正文统一 `13px / 1.45`、系统无衬线字体，全局启用 `tabular-nums`，所有尺寸、重量、装载率数值对齐可读（用户确认）。

## 品牌资产（不动）

- **主品牌字标**：`src/components/app/TopmaxLogo.tsx` 与 `public/brand/topmax-logo.svg`，用于顶部命令栏品牌位，替代旧文字标题；其中红色笔触 `O` 保持官方品牌红，字标文字随 `--heading` 适配浅/暗色，不替换、不改色（用户确认）。
- **浏览器图标**：`public/brand/topmax-icon.ico` 与 `src/app/favicon.ico`，由 `src/app/layout.tsx` 引用（用户确认）。
- **图标体系**：全站功能图标统一使用 `lucide-react` 线框图标，不混用多套图标库或 emoji 图标（用户确认）。

## 语义角色

所有颜色、圆角与表面层级定义在 `src/app/globals.css` 的 `:root` 与暗色媒体查询中，组件仅消费语义变量：

- **画布与层级**：`--page`（底布）、`--surface`（主检查器/面板纯白底）、`--surface-soft`（次级底）、`--surface-muted`（轨道/徽标底）、`--stage-background`（3D 舞台柔和径向底）。
- **命令栏与浮层**：`--command-background` + `--command-border`（顶部轻透命令栏）、`--hud-surface` + `--hud-border`（3D 舞台 HUD 与切柜器浮层）、`--inspector-surface`、`--selected-sku-surface`。
- **交互输入**：`--field-fill`（浅灰无框感填充底）、`--field-fill-hover`（悬停加深）、`--border` / `--border-soft`（主分割线与细线）、`--metric-track`（进度条底轨）。
- **文字层级**：`--heading`（标题与关键数值）、`--copy`（正文）、`--muted`（辅助提示与单位）。
- **语义强调**：主强调 `--accent` / `--accent-hover` / `--accent-strong` / `--accent-soft` / `--accent-border` / `--on-accent` / `--command-focus`；成功 `--success` / `--success-soft` / `--success-border`；告警 `--warn` / `--warn-soft` / `--warn-border`；危险 `--danger` / `--danger-soft` / `--danger-border`。
- **尺寸与圆角**：`--radius-panel`（`8px` 面板/抽屉）、`--radius-control`（`6px` 按钮/输入/分段器）、`--radius-xs`（`4px` 徽标/小标签）、`--section-gutter`（`14px` 栏内边距）、`--mobile-dock-height`（移动端底部操作栏预留高度）。

## 可用组件

所有交互控件基于 Radix UI Primitives 封装，位于 `src/components/ui/`：

- **基础表单与控件**：`src/components/ui/Button.tsx`、`src/components/ui/SelectField.tsx`、`src/components/ui/Checkbox.tsx`、`src/components/ui/Switch.tsx`、`src/components/ui/RadioGroup.tsx`、`src/components/ui/SegmentedControl.tsx`。
- **容器与布局原语**：`src/components/ui/CollapsibleBlock.tsx`、`src/components/ui/SectionCard.tsx`、`src/components/ui/Separator.tsx`、`src/components/ui/Splitter.tsx`、`src/components/ui/HelpPop.tsx`、`src/components/app/WorkspaceDialog.tsx`。
- **工作台核心模块**：
  - 顶部命令与进度：`src/components/app/WorkspaceHeader.tsx`、`src/components/app/TopmaxLogo.tsx`、`src/components/app/ActionBar.tsx`、`src/components/app/ComputingOverlay.tsx`。
  - 左侧货物检查器：`src/components/app/LeftRail.tsx`、`src/components/goods/GoodsPanel.tsx`、`src/components/goods/GoodsCard.tsx`、`src/components/goods/SkuSection.tsx`。
  - 右侧业务抽屉：`src/components/setup/ContainerSetupCard.tsx`（统一柜源配置）、`src/components/history/HistoryPanel.tsx`（历史记录）、`src/components/lab/AiLabPanel.tsx`（桌面停靠顶栏下方 `48px` 的非阻断 Codex + MCP 操控抽屉）。
  - 3D 舞台与多柜结果：`src/components/viewer/Viewer3D.tsx`、`src/components/viewer/Hud.tsx`、`src/components/results/FleetSummaryBar.tsx`、`src/components/results/ContainerSwitcher.tsx`、`src/components/results/ResultsDock.tsx`、`src/components/results/UnplacedList.tsx`。

## 样板页面

- **唯一主工作台**：`src/components/app/ContainerLoaderApp.tsx`（桌面双栏 + 3D 舞台 + 底部结果 Dock + 右侧滑出抽屉；移动端通过 `src/components/app/MobileTabs.tsx` 与 `src/components/app/MobileActionDock.tsx` 切换设置/3D/结果）。新增面板或抽屉均以此页的层次、间距与动画节奏为基准。

## 用户取舍

1. **轻快阿里系左栏**（用户确认）：去卡片重边框与高饱和渐变，改用纯白背景、浅灰填充输入框与 `SkuSection` 细线折叠分组。
2. **品牌资产替换**（用户确认）：顶部使用 TOPMAX 矢量字标与圆形图标，移除纯文字标题与独立反馈入口。
3. **计算反馈与防抖动**（用户确认）：计算中提供平滑 `ComputingOverlay` 动效并对高频按钮操作做防抖与状态锁定，避免误触重复提交。
4. **双层持久化与历史记录**（用户确认）：当前工作区状态同步本地存储防刷新丢失，计算方案写入服务端 SQLite 并在右侧 `HistoryPanel` 抽屉查看与回载。
5. **统一柜源配置 + 舞台切柜 + SKU 双向联动**（用户确认）：
   - 所有柜型、库存、成本与总开柜上限统一收口于右侧抽屉 `ContainerSetupCard`；修改柜源只标记「结果待更新」，保留上次结果可查。
   - 顶栏展示全队汇总（按柜平均装载率 + 未装直达），3D 舞台与结果表共用 `ContainerSwitcher`（≥10 柜自动展开搜索框）。
   - 点击左侧 SKU 主体保持当前柜，点击 SKU 的柜号芯片或 3D 提示才切换货柜并聚焦；未装项展示结构化原因标签并可一键跳回原 SKU 编辑。

## 不要做

- **不要使用浏览器原生表单与折叠控件**：禁止在 `src/` 中使用原生 `<select>`、`<input type="checkbox">`、`<input type="radio">`、`<details>`，一律使用 `src/components/ui/` 下的 Radix 封装组件（用户确认）。
- **不要恢复反馈入口**：产品已明确移除「意见反馈」入口及相关表单（用户确认）。
- **不要混用全队与本柜口径**：全队汇总栏只呈现多柜总计与按柜平均装载率，单柜 HUD 与装箱明细只呈现当前选中货柜的数据，不把单柜和全队指标混排在同一组数字中（用户确认）。
- **不要硬编码明暗色值**：新增样式一律引用 `src/app/globals.css` 中的语义变量，确保浅色与暗色模式自动同步（用户确认）。
- **不要破坏单柜算法契约**：涉及装箱结果字段扩展时，不得向遗留单柜兼容输出随意附加字段，以免破坏 `tests/packing/parity.test.ts` 的全等校验（用户确认）。
- **不要用全屏遮罩阻断输入**：计算动画与抽屉切换保持克制，不堆叠多层重阴影或无意义大弹窗干扰用户核对货物清单（用户确认）。
