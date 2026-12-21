"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Crosshair, Layers2, ListChecks, Minus, Plus, Trash2, X } from "lucide-react";
import { SkuSection } from "@/components/goods/SkuSection";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SelectField } from "@/components/ui/SelectField";
import { dimToDisplay } from "@/lib/format";
import { useNumberDraft } from "@/lib/goodsReducer";
import { useT } from "@/lib/i18n/useT";
import { MAX_PACKING_ITEMS } from "@/lib/packing/constants";
import { validBatchCounts, type SlipSheetBatchPlan, type SlipSheetBatchRule } from "@/lib/packing/slipSheetBatch";
import { canUseSlipSheet, cartonNumbers, DEFAULT_SHEET_ANGLE_DEG, DEFAULT_SHEET_FLAPS, sheetMembership, SLIP_SHEET_SIDES, slipSheetLayout,
  validOverhang, validSheetAngle, validSheetFlaps, type SlipSheetFlaps } from "@/lib/packing/slipSheets";
import { selectExportEnabled, useAppStore, type SlipSheetDraft } from "@/lib/store";

const PAGE_SIZE = 40;

export function toggleSheetCarton(draft: SlipSheetDraft, index: number) {
  if (!canUseSlipSheet(draft.container.items[index])) return "sheet.looseOnly";
  const other = draft.container.slipSheets?.find((sheet) => sheet.id !== draft.id && sheet.itemIndices.includes(index));
  if (other) return "sheet.assigned";
  const itemIndices = draft.itemIndices.includes(index) ? draft.itemIndices.filter((item) => item !== index) : [...draft.itemIndices, index];
  updateDraft(draft, { itemIndices });
}

function closeEditor() {
  useAppStore.setState({ slipSheetDraft: null });
}

function updateDraft(draft: SlipSheetDraft, patch: Partial<SlipSheetDraft>) {
  useAppStore.setState({ slipSheetDraft: { ...draft, ...patch } });
}

function SheetPager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  const { t } = useT();
  return <div className="sheet-page">
    <Button size="xs" variant="ghost" disabled={!page} aria-label={t("sheet.previous")} onClick={() => onPage(page - 1)}><ChevronLeft size={14} /></Button>
    {page + 1} / {pages}
    <Button size="xs" variant="ghost" disabled={page + 1 >= pages} aria-label={t("sheet.next")} onClick={() => onPage(page + 1)}><ChevronRight size={14} /></Button>
  </div>;
}

type FocusCartons = (indices: number[]) => void;

function CartonPicker({ draft, onFocus }: { draft: SlipSheetDraft; onFocus: FocusCartons }) {
  const { t } = useT();
  const unit = useAppStore((s) => s.unit);
  const active = useAppStore((s) => s.activeContainer);
  const open = useAppStore((s) => s.openSlipSheet);
  const [showList, setShowList] = useState(false);
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(0);
  const { container, id, itemIndices } = draft;
  const selected = new Set(itemIndices);
  const owners = sheetMembership(container.slipSheets);
  const query = filter.trim().toLowerCase();
  const matches = showList ? container.items.flatMap((item, index) => {
    if (!canUseSlipSheet(item)) return [];
    if (query && !String(index + 1).startsWith(query.replace(/^#/, "")) && !item.name.toLowerCase().includes(query)) return [];
    return [index];
  }) : [];
  const pages = Math.ceil(matches.length / PAGE_SIZE);
  return <>
    {container.slipSheets?.length ? <SelectField ariaLabel={t("sheet.title")} value={String(id)} variant="compact"
      onValueChange={(value) => open(active, undefined, Number(value) || undefined)}
      options={[{ value: "0", label: t("sheet.new") }, ...container.slipSheets.map((sheet) => ({
        value: String(sheet.id), label: t("sheet.summary", { id: sheet.id, n: sheet.itemIndices.length }),
      }))]} /> : null}
    <div>
      <div className="sheet-selection">
        <strong aria-live="polite">{selected.size ? t("sheet.selected", { n: selected.size }) : t("sheet.pickIn3D")}</strong>
        {selected.size > 0 && <>
          <Button size="xs" variant="ghost" onClick={() => onFocus(itemIndices)} title={t("sheet.focus")} aria-label={t("sheet.focus")}><Crosshair size={14} /></Button>
          <Button size="xs" variant="ghost" onClick={() => updateDraft(draft, { itemIndices: [] })}>{t("common.clear")}</Button>
        </>}
        <Button size="xs" className="sheet-link" variant={showList ? "soft" : "ghost"} aria-expanded={showList} onClick={() => setShowList(!showList)}>
          <ListChecks size={14} />{t("sheet.list")}
        </Button>
      </div>
      {selected.size ? <p className="sheet-numbers">{t("results.sheetCartonNo")} · {cartonNumbers(itemIndices)}</p>
        : <p className="sheet-hint">{t("sheet.hint")}</p>}
    </div>
    {showList && <div className="sheet-picker">
      <input type="search" aria-label={t("sheet.search")} placeholder={t("sheet.search")} value={filter}
        onChange={(e) => { setFilter(e.target.value); setPage(0); }} />
      <div className="sheet-cartons" key={page + filter}>
        {matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((index) => {
          const item = container.items[index];
          const owner = owners.get(index);
          const disabled = !!owner && owner.id !== id;
          const label = `#${index + 1} · ${item.name}`;
          return <label key={index} data-checked={selected.has(index)} data-disabled={disabled}>
            <Checkbox checked={selected.has(index)} disabled={disabled} ariaLabel={label} onCheckedChange={() => toggleSheetCarton(draft, index)} />
            <span><b title={label}>{label}</b>
              <small>{t("sheet.position", {
                x: dimToDisplay(item.x, unit), y: dimToDisplay(item.y, unit), z: dimToDisplay(item.z, unit), unit,
              })}</small></span>
            {disabled && <small>{t("sheet.number", { id: owner.id })}</small>}
          </label>;
        })}
        {!matches.length && <p className="sheet-hint">{t("sheet.noMatch")}</p>}
      </div>
      {pages > 1 && <SheetPager page={page} pages={pages} onPage={setPage} />}
    </div>}
  </>;
}

function BatchRule({ rule, onChange }: { rule: SlipSheetBatchRule; onChange: (next: SlipSheetBatchRule) => void }) {
  const { t } = useT();
  const { cartonsPerLayer, layersPerSheet } = rule;
  const valid = validBatchCounts(rule);
  const count = cartonsPerLayer * layersPerSheet;
  return <div className="sheet-rule">
    {(["cartonsPerLayer", "layersPerSheet"] as const).map((key) => {
      const label = t(`sheet.${key}`);
      const value = rule[key];
      const change = (next: number) => onChange({ ...rule, [key]: next });
      return <div className="sheet-count" key={key}>
        <span>{label}</span>
        <div className="sheet-counter">
          <Button size="xs" variant="ghost" disabled={!(value > 1)} aria-label={t("sheet.decrease", { label })}
            onClick={() => change(Math.min(MAX_PACKING_ITEMS, Math.ceil(value) - 1))}><Minus size={13} /></Button>
          <input type="number" min={1} max={MAX_PACKING_ITEMS} step={1} inputMode="numeric" aria-label={label}
            aria-invalid={!Number.isSafeInteger(value) || value < 1 || count > MAX_PACKING_ITEMS}
            value={Number.isFinite(value) ? value : ""} onChange={(event) => change(event.target.valueAsNumber)} />
          <Button size="xs" variant="ghost" disabled={value >= MAX_PACKING_ITEMS} aria-label={t("sheet.increase", { label })}
            onClick={() => change(value > 0 ? Math.floor(value) + 1 : 1)}><Plus size={13} /></Button>
        </div>
      </div>;
    })}
    <div className="sheet-per-group">
      {valid && cartonsPerLayer <= 8 && layersPerSheet <= 5 && <div className="sheet-stack" aria-hidden="true"
        style={{ gridTemplateColumns: `repeat(${cartonsPerLayer}, 1fr)` }}>
        {Array.from({ length: count }, (_, i) => <span key={i} />)}
      </div>}
      <b>{valid ? t("sheet.perSheet", { n: count }) : "—"}</b>
    </div>
  </div>;
}

function BatchPreview({ draft, plan }: { draft: SlipSheetDraft; plan: SlipSheetBatchPlan }) {
  const { t } = useT();
  const [showRemaining, setShowRemaining] = useState(false);
  const preview = draft.previewIndex;
  const sheet = preview === undefined ? undefined : plan.sheets[preview];
  const existing = draft.container.slipSheets?.length ?? 0;
  const remaining = plan.unassignedIndices.length;
  const showSheet = (previewIndex?: number) => updateDraft(draft, { previewIndex });
  return <div className="sheet-batch-preview" aria-live="polite">
    <div className="sheet-selection">
      <strong>{plan.sheets.length ? t("sheet.batchSummary", { n: plan.sheets.length, boxes: plan.coveredCartonCount })
        : t(remaining ? "sheet.noGroup" : "sheet.allAssigned")}</strong>
      {plan.sheets.length > 0 && <Button className="sheet-link" size="xs" variant="ghost" aria-pressed={!!sheet}
        onClick={() => showSheet(sheet ? undefined : 0)}>{t(sheet ? "sheet.showAll" : "sheet.inspect")}</Button>}
    </div>
    {sheet && preview !== undefined ? <>
      <div className="sheet-selection">
        <b>{t("sheet.number", { id: sheet.id })}</b>
        <SheetPager page={preview} pages={plan.sheets.length} onPage={showSheet} />
      </div>
      <p className="sheet-numbers">{t("results.sheetCartonNo")} · {cartonNumbers(sheet.itemIndices)}</p>
    </> : <>
      {!!(existing || remaining || plan.skippedUnitCount) && <div className="sheet-breakdown">
        {!!existing && <span>{t("sheet.retained", { n: existing, boxes: plan.existingCartonCount })}</span>}
        {!!plan.skippedUnitCount && <span>{t("sheet.skipped", { n: plan.skippedUnitCount })}</span>}
        {!!remaining && <Button size="xs" variant="ghost" aria-expanded={showRemaining} onClick={() => setShowRemaining(!showRemaining)}>
          {t("sheet.remaining", { n: remaining })}<ChevronDown size={13} />
        </Button>}
      </div>}
      {!!remaining && showRemaining && <p className="sheet-numbers">{t("results.sheetCartonNo")} · {cartonNumbers(plan.unassignedIndices)}</p>}
      {!!remaining && <p className="sheet-hint">{t(plan.sheets.length ? "sheet.batchHint" : "sheet.adjustRule")}</p>}
    </>}
  </div>;
}

function FlapSettings({ settings, onChange }: { settings: SlipSheetFlaps; onChange: (patch: Partial<SlipSheetFlaps>) => void }) {
  const { t, lang } = useT();
  const unit = useAppStore((s) => s.unit);
  const [open, setOpen] = useState(false);
  const { overhangMm, sides, angleDeg = DEFAULT_SHEET_ANGLE_DEG } = settings;
  const overhang = useNumberDraft(dimToDisplay(overhangMm, unit));
  const sideLabel = (side: string) => t(`sheet.side.${side}`);
  const summary = validSheetFlaps(settings) ? [
    dimToDisplay(overhangMm, unit).toLocaleString(lang) + " " + unit,
    angleDeg.toLocaleString(lang) + "°",
    sides.map(sideLabel).join(lang === "en" ? ", " : "、"),
  ].join(" · ") : t("sheet.checkFlaps");
  return <SkuSection title={t("sheet.flaps")} open={open} onOpenChange={setOpen} summary={!open && <span title={summary}>{summary}</span>}
    action={open && <Button size="xs" variant="ghost" className="sheet-link" onClick={() => onChange(DEFAULT_SHEET_FLAPS)}>{t("sheet.reset")}</Button>}>
    <div className="sheet-flaps">
      <label className="sheet-length">
        <span>{t("sheet.overhang")}</span>
        <input type="number" min={unit === "cm" ? 0.1 : 1} step={unit === "cm" ? 0.1 : 1}
          value={overhang.value} aria-invalid={!validOverhang(overhangMm)} onBlur={overhang.onBlur}
          onChange={(e) => {
            overhang.onChange(e.target.value);
            onChange({ overhangMm: Number(e.target.value) * (unit === "cm" ? 10 : 1) });
          }} />{unit}
      </label>
      <label className="sheet-angle">
        <span>{t("sheet.angle")}</span>
        <input type="number" min={0} max={90} step="any" value={Number.isFinite(angleDeg) ? angleDeg : ""}
          aria-invalid={!validSheetAngle(angleDeg)} onChange={(e) => onChange({ angleDeg: e.target.valueAsNumber })} />°
      </label>
      <p className="sheet-hint">{t("sheet.angleHint")}</p>
    </div>
    <fieldset className="sheet-sides"><legend>{t("sheet.sides")}</legend>
      {SLIP_SHEET_SIDES.map((side) => <label key={side}>
        <Checkbox checked={sides.includes(side)} ariaLabel={sideLabel(side)}
          onCheckedChange={(checked) => onChange({ sides: checked ? [...sides, side] : sides.filter((value) => value !== side) })} />
        {sideLabel(side)}
      </label>)}
    </fieldset>
  </SkuSection>;
}

export function SlipSheetEditor({ draft, notice, batchPlan, onFocus }: {
  draft: SlipSheetDraft;
  notice?: string;
  batchPlan?: SlipSheetBatchPlan;
  onFocus: FocusCartons;
}) {
  const { t, lang } = useT();
  const unit = useAppStore((s) => s.unit);
  const active = useAppStore((s) => s.activeContainer);
  const open = useAppStore((s) => s.openSlipSheet);
  const save = useAppStore((s) => s.saveSlipSheet);
  const editable = useAppStore(selectExportEnabled);
  const { container, id, mode, previewIndex } = draft;
  const batch = mode === "batch" ? draft.batch : undefined;
  const { overhangMm, sides, angleDeg = DEFAULT_SHEET_ANGLE_DEG } = batch ?? draft;
  const error = !editable ? "sheet.stale" : !validOverhang(overhangMm) ? "sheet.invalidLength"
    : !validSheetAngle(angleDeg) ? "sheet.invalidAngle" : !sides.length ? "sheet.noSides" : notice;
  const sheet = batch ? (previewIndex === undefined ? undefined : batchPlan?.sheets[previewIndex]) : draft;
  const layout = sheet?.itemIndices.length && validSheetFlaps(sheet) ? slipSheetLayout(container, sheet) : null;
  const dimensions = (...lengths: number[]) => lengths.map((length) => dimToDisplay(length, unit).toLocaleString(lang)).join(" × ") + " " + unit;
  const additions = batchPlan?.sheets.length ?? 0;

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) closeEditor();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);

  return (
    <aside className="sheet-editor" aria-label={t("sheet.title")}>
      <header>
        <Layers2 size={16} aria-hidden="true" />
        <strong>{t("sheet.title")} · {t("results.containerNumber", { n: active + 1 })}</strong>
        <Button variant="ghost" size="xs" aria-label={t("app.closeDialog")} onClick={closeEditor}><X size={15} /></Button>
      </header>
      <div className="sheet-body">
        <SegmentedControl value={mode} ariaLabel={t("sheet.title")} onValueChange={(next) => open(active, next)}
          items={[{ value: "batch", label: t("sheet.batch") }, { value: "manual", label: t("sheet.manual") }]} />
        {batch ? <>
          <BatchRule rule={batch} onChange={(rule) => updateDraft(draft, { batch: rule, previewIndex: undefined })} />
          {!validBatchCounts(batch) && <p role="status" className="sheet-error">{t("sheet.invalidRule", { max: MAX_PACKING_ITEMS })}</p>}
          {batchPlan && <BatchPreview draft={draft} plan={batchPlan} />}
        </> : <CartonPicker draft={draft} onFocus={onFocus} />}
        {layout && <div className="sheet-dimensions">
          <div>{t("sheet.group")}<b>{dimensions(layout.group.L, layout.group.W, layout.group.H)}</b></div>
          <div>{t("sheet.blank")}<b>{dimensions(layout.blank.L, layout.blank.W)}</b></div>
        </div>}
        <FlapSettings settings={batch ?? draft} onChange={(patch) => updateDraft(draft, batch ? { batch: { ...batch, ...patch } } : patch)} />
        {error && <p role="status" className="sheet-error">{t(error)}</p>}
      </div>
      <footer>
        {!batch && id > 0 && <Button size="xs" variant="ghost" disabled={!editable} onClick={() => save(draft, true)}>
          <Trash2 size={13} />{t("sheet.remove")}
        </Button>}
        <Button size="xs" variant="ghost" onClick={closeEditor}>{t("common.cancel")}</Button>
        <Button size="xs" variant="primary" disabled={!editable || (batch ? !additions : !layout)} onClick={() => save(draft)}>
          {batch ? t(additions ? "sheet.applyBatch" : "sheet.applyNone", { n: additions }) : t(id ? "sheet.save" : "sheet.add")}
        </Button>
      </footer>
    </aside>
  );
}
