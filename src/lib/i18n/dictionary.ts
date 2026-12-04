import { dict as workspaceDict } from "./modules/workspace";
import type { Lang } from "@/lib/packing/types";
import { dict as commonDict } from "./modules/common";
import { dict as errorsDict } from "./modules/errors";
import { dict as goodsDict } from "./modules/goods";
import { dict as labDict } from "./modules/lab";
import { dict as manualDict } from "./modules/manual";
import { dict as resultsDict } from "./modules/results";
import { dict as setupDict } from "./modules/setup";
import { dict as shellDict } from "./modules/shell";
import { dict as viewerDict } from "./modules/viewer";

export type DictEntry = Record<Lang, string>;

const MODULES: Record<string, Record<string, DictEntry>> = {
  workspace: workspaceDict,
  shell: shellDict,
  common: commonDict,
  errors: errorsDict,
  setup: setupDict,
  goods: goodsDict,
  viewer: viewerDict,
  results: resultsDict,
  manual: manualDict,
  lab: labDict,
};

/**
 * 全量三语字典（键：模块.含义；占位符 {name}）。
 * 文案来源：.reference/i18n-static.js（静态三语）与 .reference/app.deobf.js
 * 的 `l ? EN : s ? JA : ZH` 三元组；旧版中文-only 文案不虚构翻译，
 * 豁免清单见 docs/i18n-scope.md。
 */
export const DICT: Record<string, DictEntry> = {
  ...workspaceDict,
  ...shellDict,
  ...commonDict,
  ...errorsDict,
  ...setupDict,
  ...goodsDict,
  ...viewerDict,
  ...resultsDict,
  ...manualDict,
  ...labDict,
};

// dev 环境重复键检测（同一 key 被两个模块定义时只保留后者，容易静默回归）。
if (process.env.NODE_ENV !== "production") {
  const owner = new Map<string, string>();
  for (const [moduleName, moduleDict] of Object.entries(MODULES)) {
    for (const key of Object.keys(moduleDict)) {
      const prev = owner.get(key);
      if (prev) {
        console.warn(`[i18n] duplicate key "${key}" in modules "${prev}" and "${moduleName}"`);
      } else {
        owner.set(key, moduleName);
      }
    }
  }
}
