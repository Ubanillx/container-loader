import { slopePairWarning } from "@/lib/packing/validate";
import type { Lang } from "@/lib/packing/types";
import { translate } from "./translate";

/** Maps an engine warning string to its dictionary key, or null when it has none. */
function warningKey(message: string): string | null {
  return message === slopePairWarning ? "slopePairWarning" : null;
}

/** True when the warning has a translation in every UI/export language. */
export function isTranslatedPackingWarning(message: string): boolean {
  return warningKey(message) !== null;
}

/**
 * Renders an engine warning in the UI language. Engine warnings are produced in
 * Chinese; those with a dictionary entry are translated, the rest pass through
 * unchanged. Shared by the web warnings tab and the exports so the two never
 * diverge again.
 */
export function localizePackingWarning(lang: Lang, message: string): string {
  const key = warningKey(message);
  return key ? translate(lang, `results.${key}`) : message;
}
