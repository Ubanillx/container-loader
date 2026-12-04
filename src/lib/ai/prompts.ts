/**
 * AI 提示词（逐字照搬旧版 app.deobf.js:4027 / 4134 / 4177）。
 * 提示词固定中文，模型输出也固定中文（旧版行为，不随界面语言切换）。
 */

/** 读单系统提示前缀（app:4027），末尾带「单据内容：」与换行，正文直接拼接。 */
export const DOC_EXTRACT_PROMPT_PREFIX =
  "你是装箱数据提取助手。从下面的报价单/装箱单内容中提取全部货物，只输出一个 JSON 数组，不要任何解释或代码块标记。每个元素字段：name(字符串)、l、w、h(数字，毫米)、weight(数字，千克，单件)、qty(整数件数)。缺失字段用默认值 weight=0、qty=0；尺寸若以米或厘米给出请换算为毫米。\n\n单据内容：\n";

/** 图片读单的内容占位（旧版无 OCR 文本，直接把图片交给视觉模型）。 */
export const DOC_EXTRACT_IMAGE_CONTENT = "（见附带图片，需要视觉模型支持）请从图片中提取货物清单。";

/** 读单提示：前缀 + 单据正文/图片占位。 */
export function buildDocExtractPrompt(content: string): string {
  return DOC_EXTRACT_PROMPT_PREFIX + content;
}

/** AI 智能计算提示（app:4134）。 */
export function buildCalcPrompt(payload: unknown): string {
  return (
    "你是装柜计算专家。根据以下集装箱与货物数据，输出装柜计算方案，用中文短句要点，不要 markdown 表格：\n" +
    "1) 推荐柜型（当前柜型不合适时给出更优选择及理由）与所需柜数；\n" +
    "2) 每柜预计装载率、每层摆放方式与最大堆叠层数；\n" +
    "3) 重量校验结果与注意事项。\n" +
    "数字请基于给定数据推算，不要编造运费价格。\n" +
    "数据 JSON：\n" +
    JSON.stringify(payload)
  );
}

/** AI 方案解读提示（app:4177）。 */
export function buildAdvicePrompt(payload: unknown): string {
  return (
    "你是资深海运装柜顾问。基于以下装柜计算结果，用中文输出三部分，使用短句要点，不要 markdown 表格，不要复述原始数据：\n" +
    "1) 结果解读：柜数、装载率与重量情况；\n" +
    "2) 告警与未装载原因逐条解释，并给出应对办法；\n" +
    "3) 优化建议：如更换柜型组合（例：40HQ+20GP）、调整摆放顺序/箱间隙、托盘化或分批出货；涉及运费只做方向性说明，不要编造具体价格。\n" +
    "数据 JSON：\n" +
    JSON.stringify(payload)
  );
}
