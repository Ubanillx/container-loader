"use client";

import { useAppStore } from "@/lib/store";
import type { Lang } from "@/lib/packing/types";
import { DICT } from "./dictionary";

const warnedMissingKeys = new Set<string>();

function interpolate(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const entry = DICT[key];
  if (!entry && process.env.NODE_ENV !== "production" && !warnedMissingKeys.has(key)) {
    warnedMissingKeys.add(key);
    console.warn(`[i18n] missing dictionary key: "${key}"`);
  }
  const text = entry ? entry[lang] ?? entry["zh-CN"] ?? key : key;
  return interpolate(text, vars);
}

export function useT() {
  const lang = useAppStore((s) => s.lang);
  return {
    lang,
    t: (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
  };
}
