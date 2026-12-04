import { Suspense } from "react";
import type { Metadata } from "next";
import { ContainerLoaderApp } from "@/components/app/ContainerLoaderApp";
import { DICT } from "@/lib/i18n/dictionary";
import type { Lang } from "@/lib/packing/types";

function parseLang(raw: string | string[] | undefined): Lang {
  const v = (Array.isArray(raw) ? raw[0] : raw) || "zh-CN";
  const s = v.toLowerCase();
  return s.startsWith("ja") ? "ja" : s.startsWith("en") ? "en" : "zh-CN";
}

const DESCRIPTIONS: Record<Lang, string> = {
  "zh-CN": "集装箱 3D 装柜计算：自动装载、托盘规划、同规格网格排布方案、手动摆放与 Excel/PDF 导出",
  en: "3D container loading calculator: auto packing, pallet planning, grid layout plans, manual placement and Excel/PDF export",
  ja: "3Dコンテナ積載計算：自動積載、パレット計画、グリッド配置プラン、手動配置、Excel/PDF出力",
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { lang } = await searchParams;
  const l = parseLang(lang);
  return {
    title: DICT["app.title"][l],
    description: DESCRIPTIONS[l],
  };
}

export default function Page() {
  return (
    <Suspense>
      <ContainerLoaderApp />
    </Suspense>
  );
}
