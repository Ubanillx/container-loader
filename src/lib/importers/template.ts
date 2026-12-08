/**
 * 货物导入模板下载（对应旧版 app.deobf.js:3832-3841 的 btnTpl）。
 *
 * 三语表头与方箱、梯形箱示例。
 * 仅 xlsx 模板；导入侧另见 ./excel.ts（CSV 仅导入）。
 */
import type { Lang } from "@/lib/packing/types";
import * as XLSX from "xlsx";

type TemplateCell = string | number;

interface TemplateText {
  headers: string[];
  sample: TemplateCell[];
  sheetName: string;
  fileName: string;
}

const TEMPLATE_TEXT: Record<Lang, TemplateText> = {
  "zh-CN": {
    headers: [
      "名称",
      "长",
      "宽",
      "高",
      "单重",
      "数量",
      "是否托盘",
      "托盘长",
      "托盘宽",
      "每层数量",
      "每托层数",
      "每托数量",
      "托盘最大承重",
      "托盘重",
      "托盘高",
      "允许水平旋转",
      "向上",
      "禁止堆叠",
      "禁止滚动",
      "优先级",
      "分组",
      "最大上层承重",
      "堆码限制层数",
      "顶层可侧放",
      "箱型",
      "高2",
      "允许反扣配对",
    ],
    sample: ["样品A", 400, 300, 300, 20, 50, "是", 1200, 1000, "", "", "", 1000, 0, 150, "是", "是", "否", "否", 1, "", 0, 0, "否"],
    sheetName: "模板",
    fileName: "装柜导入模板.xlsx",
  },
  en: {
    headers: [
      "Name",
      "Length",
      "Width",
      "Height",
      "Weight",
      "Qty",
      "IsPallet",
      "PalletL",
      "PalletW",
      "PerLayer",
      "PalletLayers",
      "PerPallet",
      "PalletMaxLoad",
      "PalletTare",
      "PalletH",
      "AllowRotate",
      "ThisWayUp",
      "DoNotStack",
      "DoNotRoll",
      "Priority",
      "Group",
      "MaxTopLoad",
      "MaxStackLayers",
      "SideLayTopOnly",
      "Shape",
      "H2",
      "AllowWedgePair",
    ],
    sample: [
      "Sample A",
      400,
      300,
      300,
      20,
      50,
      "Yes",
      1200,
      1000,
      "",
      "",
      "",
      1000,
      0,
      150,
      "Yes",
      "Yes",
      "No",
      "No",
      1,
      "",
      0,
      0,
      "No",
    ],
    sheetName: "Template",
    fileName: "container_loading_template.xlsx",
  },
  ja: {
    headers: [
      "品名",
      "長",
      "幅",
      "高",
      "単重",
      "数量",
      "パレット",
      "パレット長",
      "パレット幅",
      "1層あたり数量",
      "パレット層数",
      "パレット積載数",
      "パレット最大耐荷重",
      "パレット自重",
      "パレット高",
      "水平回転許可",
      "天地無用",
      "段積み禁止",
      "転がし禁止",
      "優先度",
      "グループ",
      "天面耐荷重",
      "段積み上限",
      "最上段のみ横積み可",
      "箱の形状",
      "低い側の高さ",
      "反転ペアを許可",
    ],
    sample: [
      "サンプルA",
      400,
      300,
      300,
      20,
      50,
      "有",
      1200,
      1000,
      "",
      "",
      "",
      1000,
      0,
      150,
      "有",
      "有",
      "無",
      "無",
      1,
      "",
      0,
      0,
      "無",
    ],
    sheetName: "テンプレート",
    fileName: "コンテナ積載テンプレート.xlsx",
  },
};

export function buildTemplateWorkbook(lang: Lang) {
  const text = TEMPLATE_TEXT[lang] ?? TEMPLATE_TEXT["zh-CN"];
  const workbook = XLSX.utils.book_new();
  const wedge = [...text.sample];
  wedge[0] = `${text.sample[0]} · 37`;
  wedge[3] = 400;
  wedge[6] = "No";
  wedge.fill("", 7, 15);
  wedge[19] = 2;
  wedge.push("37 Trapezoid Carton", 100, "Yes");
  const lShape = [...wedge];
  const shapeIndex = text.headers.length - 3;
  lShape[0] = `${text.sample[0]} · 38`;
  lShape[1] = 1000;
  lShape[2] = 800;
  lShape[3] = 1000;
  lShape[5] = 2;
  lShape[shapeIndex] = "38 L-shaped Carton";
  lShape[shapeIndex + 1] = 500;
  lShape.push(500);
  const cutoutLength = { "zh-CN": "次长", en: "Cutout Length", ja: "欠き長" }[lang];
  const sheet = XLSX.utils.aoa_to_sheet([[...text.headers, cutoutLength], text.sample, wedge, lShape]);
  XLSX.utils.book_append_sheet(workbook, sheet, text.sheetName);
  return { workbook, filename: text.fileName };
}

/** 下载填写模板（xlsx）；文件名与旧版一致 */
export async function downloadTemplate(lang: Lang): Promise<void> {
  const { workbook, filename } = buildTemplateWorkbook(lang);
  XLSX.writeFile(workbook, filename);
}
