import type { Lang } from "@/lib/packing/types";
import { DICT } from "./dictionary";

const warnedMissingKeys = new Set<string>();

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const entry = DICT[key];
  if (!entry && process.env.NODE_ENV !== "production" && !warnedMissingKeys.has(key)) {
    warnedMissingKeys.add(key);
    console.warn(`[i18n] missing dictionary key: "${key}"`);
  }
  const text = entry ? entry[lang] ?? entry["zh-CN"] ?? key : key;
  return vars ? text.replace(/\{(\w+)\}/g, (match, name) => vars[name] === undefined ? match : String(vars[name])) : text;
}
