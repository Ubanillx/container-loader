/**
 * 客户端图片压缩：任意 png/jpg/webp → JPEG dataURL。
 * 规则（计划 §6.3）：最长边 ≤2048；质量 0.85 起逐级下调；仍超 2MB 则缩小尺寸再试。
 * 代理路由只接受 data:image/(png|jpeg|webp);base64,... 且单图 ≤2MB。
 */

const MAX_SIDE_PX = 2048;
const MAX_DATA_URL_BYTES = 2 * 1024 * 1024;
const QUALITIES = [0.85, 0.8, 0.75, 0.7, 0.6];
/** 缩到此尺寸后仍超限则放弃继续缩小（避免无限循环，返回最后一张）。 */
const MIN_SHRINK_SIDE_PX = 640;

interface LoadedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

/** dataURL 实际解码后的字节数（与服务端的 base64 估算口径一致）。 */
export function dataUrlByteLength(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // 某些浏览器对 HEIC/异常文件不支持 createImageBitmap，回退 <img>。
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("无法读取图片文件，请换一张 PNG/JPG/WebP 图片"));
      el.src = objectUrl;
    });
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!(width > 0) || !(height > 0)) {
      throw new Error("图片尺寸无效，请换一张图片");
    }
    return {
      source: img,
      width,
      height,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

/**
 * 压缩图片并返回 JPEG dataURL（最长边 ≤2048、解码后 ≤2MB）。
 * 透明区域以白底填充，避免 JPEG 编码后变黑。
 */
export async function compressImageToDataUrl(file: File): Promise<string> {
  const image = await loadImage(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("当前浏览器不支持 Canvas，无法压缩图片");
    }

    const scale = Math.min(1, MAX_SIDE_PX / Math.max(image.width, image.height));
    let width = Math.max(1, Math.round(image.width * scale));
    let height = Math.max(1, Math.round(image.height * scale));

    for (;;) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image.source, 0, 0, width, height);

      let dataUrl = "";
      for (const quality of QUALITIES) {
        dataUrl = canvas.toDataURL("image/jpeg", quality);
        if (dataUrlByteLength(dataUrl) <= MAX_DATA_URL_BYTES) {
          return dataUrl;
        }
      }

      if (Math.max(width, height) <= MIN_SHRINK_SIDE_PX) {
        // 已达最小可读尺寸仍超限：返回最后一张，交给服务端 413 明确报错。
        return dataUrl;
      }
      width = Math.max(1, Math.round(width * 0.8));
      height = Math.max(1, Math.round(height * 0.8));
    }
  } finally {
    image.release();
  }
}
