import type { DictEntry } from "../dictionary";

/**
 * AI 实验室（启用态）。
 * 旧版静态三语：读单按钮（i18n-static.js:132）。
 * 旧版中文-only（无 en/ja 译文，按「保留中文并注释」处理）：
 * 计算/解读按钮与状态（body.html:232,236,240；app.deobf.js:4024,4093,4130,4159）、
 * 卡片标题「AI 助手」为启用版新增文案（旧版只有 labToggle 标题与维护公告，已删除），
 * 未配置提示为新增文案。AI 错误弹窗/提示词/模型输出固定中文，不入字典。
 */
export const dict: Record<string, DictEntry> = {
  // 启用版新卡片标题：旧版无对应译文，en/ja 暂保留中文（见 docs/i18n-scope.md 追加节）。
  "lab.cardTitle": { "zh-CN": "🤖 AI 助手", en: "AI assistant", ja: "AI アシスタント" },

  // 读单按钮：旧版 i18n-static.js:132 真实三语。
  "lab.docBtn": { "zh-CN": "🤖 AI 读单", en: "🤖 AI Parse", ja: "🤖 AI 読取" },

  // 以下为旧版中文-only 文案（原样保留，en/ja 暂用中文）。
  "lab.parseStatus": {
    "zh-CN": "AI 解析中，通常需要 20~60 秒（大文件更久），请勿关闭页面…",
    en: "AI 解析中，通常需要 20~60 秒（大文件更久），请勿关闭页面…",
    ja: "AI 解析中，通常需要 20~60 秒（大文件更久），请勿关闭页面…",
  },
  "lab.parseOk": {
    "zh-CN": "✅ 已识别 {n} 种货物并填入清单，请核对尺寸、单重与数量后再计算",
    en: "✅ 已识别 {n} 种货物并填入清单，请核对尺寸、单重与数量后再计算",
    ja: "✅ 已识别 {n} 种货物并填入清单，请核对尺寸、单重与数量后再计算",
  },
  "lab.calcBtn": {
    "zh-CN": "🧮 AI 智能计算",
    en: "🧮 AI 智能计算",
    ja: "🧮 AI 智能计算",
  },
  "lab.calcStatus": {
    "zh-CN": "AI 计算中，通常需要 30~90 秒，可继续手动操作…",
    en: "AI 计算中，通常需要 30~90 秒，可继续手动操作…",
    ja: "AI 计算中，通常需要 30~90 秒，可继续手动操作…",
  },
  "lab.adviceBtn": {
    "zh-CN": "🤖 AI 解读方案与建议",
    en: "🤖 AI 解读方案与建议",
    ja: "🤖 AI 解读方案与建议",
  },
  "lab.adviceStatus": {
    "zh-CN": "AI 解读中，通常需要 30~90 秒，可继续查看 3D 与明细…",
    en: "AI 解读中，通常需要 30~90 秒，可继续查看 3D 与明细…",
    ja: "AI 解读中，通常需要 30~90 秒，可继续查看 3D 与明细…",
  },
  "lab.hint": {
    "zh-CN":
      "⏳ AI 解析需要时间：读单约 20~60 秒、AI 计算与方案解读约 30~90 秒（取决于清单大小与网络），期间可继续手动操作。AI 失败不影响计算、Excel/PDF 导出等任何既有功能。",
    en: "⏳ AI 解析需要时间：读单约 20~60 秒、AI 计算与方案解读约 30~90 秒（取决于清单大小与网络），期间可继续手动操作。AI 失败不影响计算、Excel/PDF 导出等任何既有功能。",
    ja: "⏳ AI 解析需要时间：读单约 20~60 秒、AI 计算与方案解读约 30~90 秒（取决于清单大小与网络），期间可继续手动操作。AI 失败不影响计算、Excel/PDF 导出等任何既有功能。",
  },
  // 启用版新增：未配置提示（旧版无此状态，中文-only）。
  "lab.notConfigured": {
    "zh-CN": "AI 服务未配置：请在 .env 设置 AI_BASE_URL 与 AI_MODEL（详见 README）",
    en: "AI 服务未配置：请在 .env 设置 AI_BASE_URL 与 AI_MODEL（详见 README）",
    ja: "AI 服务未配置：请在 .env 设置 AI_BASE_URL 与 AI_MODEL（详见 README）",
  },
};
