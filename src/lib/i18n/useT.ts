"use client";

import { useAppStore } from "@/lib/store";
import { translate } from "./translate";

export { translate } from "./translate";

export function useT() {
  const lang = useAppStore((s) => s.lang);
  return {
    lang,
    t: (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars),
  };
}
