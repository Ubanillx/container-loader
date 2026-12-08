const fileTypes = {
  ".txt": "text/plain",
  ".csv": "text/csv",
  ".tsv": "text/tab-separated-values",
  ".json": "application/json",
  ".md": "text/markdown",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const MAX_VISION_BYTES = 2 * 1024 * 1024;
export const MAX_DOCUMENTS = 2;
export const MAX_IMAGES = 4;
export const MAX_SCAN_PAGES = 4;
export const FILE_ID_PATTERN = "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";
export const DOCUMENT_ACCEPT = Object.keys(fileTypes).filter((extension) => !fileTypes[extension as keyof typeof fileTypes].startsWith("image/")).join(",");
export const IMAGE_ACCEPT = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";

export interface UploadedFile {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: "image" | "file";
  sha256: string;
  scannedPdf?: boolean;
}

export function isUploadedFileId(value: unknown): value is string {
  return typeof value === "string" && new RegExp(FILE_ID_PATTERN).test(value);
}

export function uploadedFileMimeType(name: string): string | undefined {
  const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
  return fileTypes[extension as keyof typeof fileTypes];
}
