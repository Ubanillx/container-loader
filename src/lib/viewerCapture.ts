import type { PackingResult } from "@/lib/packing/types";

/**
 * Viewer3D 注册的截图能力（PDF 导出用）。
 * 旧版 PDF 导出逐柜调用 ht(i) 渲染 3D，再 drawImage(renderer.domElement)；
 * PDF exporter 通过本注册表取得同样的能力，避免 exporters ↔ viewer 反向依赖。
 */
export interface ViewerCaptureApi {
  /** 渲染第 index 柜并返回 PNG dataURL；失败返回 null */
  captureContainer: (index: number, result?: PackingResult) => string | null;
}

let api: ViewerCaptureApi | null = null;

export function registerViewerCapture(next: ViewerCaptureApi | null): void {
  api = next;
}

export function getViewerCapture(): ViewerCaptureApi | null {
  return api;
}
