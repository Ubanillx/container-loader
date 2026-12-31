"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, TriangleAlert } from "lucide-react";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/Button";
import { useT } from "@/lib/i18n/useT";
import type { ContainerResult } from "@/lib/packing/types";
import { useAppStore } from "@/lib/store";
import { displayKg, percent } from "./resultMetrics";
import { ContainerOrder } from "./ContainerOrder";

export function ContainerSwitcher({ containers }: { containers: ContainerResult[] }) {
  const { t, lang } = useT();
  const active = useAppStore((s) => s.activeContainer);
  const select = useAppStore((s) => s.setActiveContainer);
  const viewScope = useAppStore((s) => s.viewScope);
  const setViewScope = useAppStore((s) => s.setViewScope);
  const isMobile = useAppStore((s) => s.isMobile);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const total = containers.length;
  if (!total || !containers[active]) return null;
  const indexLabel = (index: number) => t("results.containerNumber", { n: (index + 1).toLocaleString(lang) });
  const name = (container: ContainerResult) => container.spec.name || t("viewer.hudCustom");
  const label = (container: ContainerResult, index: number) => `${indexLabel(index)} · ${name(container)} · ${percent(container.loadRate)}`;
  const searchable = total >= 10;
  const compact = (text: string) => text.toLocaleLowerCase().replace(/\s/g, "");
  const term = compact(query);
  const rows = containers.map((container, index) => ({ container, index })).filter(({ container, index }) => {
    if (!term) return true;
    if (/^\d+$/.test(term)) return Number(term) === index + 1;
    return compact(indexLabel(index)).includes(term) || compact(name(container)).includes(term);
  });
  const changeOpen = (next: boolean) => { setOpen(next); if (!next) setQuery(""); };
  const choose = (index: number) => { select(index); changeOpen(false); };
  const current = containers[active];
  const isOverview = viewScope === "all" && total > 1;
  const chooseOverview = () => { setViewScope("all"); changeOpen(false); };
  return (
    <nav className="container-switcher" aria-label={t("results.switcherLabel")}>
      {total > 1 && <>
        <Button variant="ghost" size="xs" className="result-chip switch-overview" aria-pressed={isOverview} onClick={chooseOverview}>
          <LayoutGrid size={14} aria-hidden="true" />{t("results.scopeAll")}
        </Button>
        <span className="switch-divider" aria-hidden="true" />
        <Button variant="ghost" size="xs" className="switch-arrow" disabled={isOverview || active === 0} onClick={() => select(active - 1)} aria-label={t("results.previousContainer")}><ChevronLeft size={16} aria-hidden="true" /></Button>
      </>}
      {total === 1 ? <strong className="switch-single" title={label(current, active)}>{label(current, active)}</strong>
        : total <= 5 && !isMobile ? <div className="switch-short-list">
          {containers.map((container, index) => <button type="button" className="result-chip" key={index}
            aria-pressed={!isOverview && index === active} onClick={() => select(index)} title={label(container, index)}>
            <span>{indexLabel(index)}</span><span className="switch-type">{name(container)}</span><span>{percent(container.loadRate)}</span>
          </button>)}
        </div> : <Popover.Root open={open} onOpenChange={changeOpen}>
          <Popover.Trigger asChild><Button variant="soft" size="xs" className="switch-trigger" title={isOverview ? t("results.scopeAllCount", { n: total }) : label(current, active)}>
            {isOverview ? <span>{t("results.scopeAllCount", { n: total.toLocaleString(lang) })}</span> : <><span>{t("results.containerNumber", { n: `${(active + 1).toLocaleString(lang)}/${total.toLocaleString(lang)}` })}</span>
            <span className="switch-type">{name(current)}</span><span>{percent(current.loadRate)}</span></>}<ChevronDown size={14} aria-hidden="true" />
          </Button></Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="result-picker container-picker tool-card" sideOffset={6} collisionPadding={8} align={isMobile ? "center" : "start"}
              aria-label={t("results.switcherLabel")} onOpenAutoFocus={(event) => {
                event.preventDefault();
                const selected = listRef.current?.querySelector<HTMLButtonElement>("[aria-current='true']");
                (searchRef.current ?? selected)?.focus({ preventScroll: true });
                selected?.scrollIntoView({ block: "nearest" });
              }} onKeyDown={(event) => {
                const buttons = Array.from(listRef.current?.querySelectorAll("button") ?? []);
                const focused = buttons.indexOf(document.activeElement as HTMLButtonElement);
                if (!buttons.length) return;
                let next: number;
                if (event.key === "ArrowDown") next = Math.min(focused + 1, buttons.length - 1);
                else if (event.key === "ArrowUp") next = focused < 0 ? buttons.length - 1 : focused - 1;
                else if (event.key === "Home" && focused >= 0) next = 0;
                else if (event.key === "End" && focused >= 0) next = buttons.length - 1;
                else if (event.key === "Enter" && event.target === searchRef.current) { event.preventDefault(); choose(rows[0].index); return; }
                else return;
                event.preventDefault();
                (buttons[next] ?? searchRef.current ?? buttons[0]).focus();
              }}>
              {searchable && <input ref={searchRef} className="container-search" type="text" value={query}
                onChange={(event) => setQuery(event.target.value)} placeholder={t("results.containerSearch")} aria-label={t("results.containerSearch")} />}
              <div className="result-picker-list" ref={listRef}>
                <button type="button" className="result-picker-option" aria-current={isOverview || undefined} onClick={chooseOverview}>
                  <strong>{t("results.scopeAllOption", { n: total.toLocaleString(lang) })}</strong>
                </button>
                {rows.map(({ container, index }) => <button type="button" key={index} className="result-picker-option"
                  aria-current={!isOverview && index === active || undefined} onClick={() => choose(index)}>
                  <span className="picker-identity"><strong>{indexLabel(index)}</strong> <span>{name(container)}</span></span>
                  <span>{percent(container.loadRate)}</span><span>{displayKg(container.usedWeight)} kg</span>
                  {container.warnings?.length > 0 && <TriangleAlert size={14} role="img" aria-label={t("results.tabWarnings", { n: container.warnings.length })} />}
                </button>)}
                {!rows.length && <p className="result-empty">{t("results.containerNoMatch")}</p>}
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>}
      {total > 1 && <Button variant="ghost" size="xs" className="switch-arrow" disabled={!isOverview && active === total - 1} onClick={() => select(isOverview ? 0 : active + 1)} aria-label={t("results.nextContainer")}><ChevronRight size={16} aria-hidden="true" /></Button>}
      {total > 1 && !isOverview && current.spec.strictGroups && <ContainerOrder key={active} index={active} />}
    </nav>
  );
}
