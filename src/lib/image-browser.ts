import { inspectImageBytes, type ImageBinaryInspection } from "./calc/image-tools";
import { passportSheetToPdf, type PdfReadyImageInput } from "./calc/pdf-tools";

export type SupportedOutputImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface DecodedBrowserImage {
  fileName: string;
  originalBytes: Uint8Array;
  originalSizeBytes: number;
  width: number;
  height: number;
  inspection: ImageBinaryInspection;
  objectUrl: string;
  element: HTMLImageElement;
}

export async function decodeBrowserImageFile(
  file: File,
  maxBytes = 35 * 1024 * 1024,
): Promise<DecodedBrowserImage> {
  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty (0 bytes).`);
  }
  if (file.size > maxBytes) {
    throw new Error(`"${file.name}" exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
  }
  const originalBytes = new Uint8Array(await file.arrayBuffer());
  const inspection = inspectImageBytes(originalBytes, file.name);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(new Error(`Could not decode "${file.name}" as a supported browser image.`));
      el.src = objectUrl;
    });

    return {
      fileName: file.name,
      originalBytes,
      originalSizeBytes: file.size,
      width: img.naturalWidth || inspection.width || 1,
      height: img.naturalHeight || inspection.height || 1,
      inspection,
      objectUrl,
      element: img,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export function checkWebpEncodeSupport(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: SupportedOutputImageMime,
  quality: number,
): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, mime === "image/png" ? undefined : quality),
  );
  if (!blob) {
    throw new Error(`Your browser could not encode output as ${mime}.`);
  }
  return blob;
}

export function extensionForMime(mime: SupportedOutputImageMime): string {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

export async function processImageWithCanvas(
  decoded: DecodedBrowserImage,
  opts: {
    targetWidth?: number;
    targetHeight?: number;
    cropRect?: { x: number; y: number; width: number; height: number };
    targetMime: SupportedOutputImageMime;
    quality: number; // 0.1 .. 1.0
    backgroundHex?: string; // used for JPEG transparency fill
  },
): Promise<{
  blob: Blob;
  bytes: Uint8Array;
  width: number;
  height: number;
  mime: SupportedOutputImageMime;
}> {
  const sx = Math.max(0, Math.round(opts.cropRect?.x ?? 0));
  const sy = Math.max(0, Math.round(opts.cropRect?.y ?? 0));
  const sw = Math.max(1, Math.round(opts.cropRect?.width ?? decoded.width));
  const sh = Math.max(1, Math.round(opts.cropRect?.height ?? decoded.height));

  const outW = Math.max(1, Math.round(opts.targetWidth ?? sw));
  const outH = Math.max(1, Math.round(opts.targetHeight ?? sh));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable in this browser.");

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  if (opts.targetMime === "image/jpeg") {
    ctx.fillStyle = opts.backgroundHex ?? "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.drawImage(decoded.element, sx, sy, sw, sh, 0, 0, outW, outH);
  const blob = await canvasToBlob(canvas, opts.targetMime, opts.quality);
  return {
    blob,
    bytes: new Uint8Array(await blob.arrayBuffer()),
    width: outW,
    height: outH,
    mime: opts.targetMime,
  };
}

/**
 * Prepares any browser-supported image (JPG/PNG/WebP/GIF/BMP) for pdf-lib embedding.
 * Preserves native JPEG/PNG bytes directly without re-compression when possible.
 */
export async function convertImageFileForPdf(file: File, quality = 1): Promise<PdfReadyImageInput> {
  const decoded = await decodeBrowserImageFile(file);
  try {
    if (quality < 1) {
      // Smaller file: re-encode as JPEG and cap the longest side (see pdfImageMaxSide).
      const { pdfImageMaxSide } = await import("./calc/image-tools");
      const longest = Math.max(decoded.width, decoded.height);
      const ratio = Math.min(1, pdfImageMaxSide(quality) / longest);
      const out = await processImageWithCanvas(decoded, {
        targetWidth: decoded.width * ratio,
        targetHeight: decoded.height * ratio,
        targetMime: "image/jpeg",
        quality,
      });
      return { name: file.name, mime: "image/jpeg", bytes: out.bytes };
    }
    if (decoded.inspection.format === "JPEG") {
      return { name: file.name, mime: "image/jpeg", bytes: decoded.originalBytes };
    }
    if (decoded.inspection.format === "PNG") {
      return { name: file.name, mime: "image/png", bytes: decoded.originalBytes };
    }
    // WebP / GIF / BMP -> draw onto canvas and encode cleanly as PNG
    const out = await processImageWithCanvas(decoded, {
      targetMime: "image/png",
      quality: 1,
    });
    return { name: file.name, mime: "image/png", bytes: out.bytes };
  } finally {
    URL.revokeObjectURL(decoded.objectUrl);
  }
}

export async function renderPassportSheetOutputs(
  decoded: DecodedBrowserImage,
  layout: {
    paperWidthMm: number;
    paperHeightMm: number;
    photoWidthMm: number;
    photoHeightMm: number;
    positionsMm: { xMm: number; yMm: number }[];
  },
  opts: {
    showCutMarks: boolean;
    dpi?: number;
    imageMime?: "image/jpeg" | "image/png";
  },
): Promise<{
  imageBlob: Blob;
  imageWidthPx: number;
  imageHeightPx: number;
  pdfBytes: Uint8Array;
}> {
  const dpi = opts.dpi ?? 300;
  const pxPerMm = dpi / 25.4;
  const sheetW = Math.max(100, Math.round(layout.paperWidthMm * pxPerMm));
  const sheetH = Math.max(100, Math.round(layout.paperHeightMm * pxPerMm));
  const photoW = Math.max(20, Math.round(layout.photoWidthMm * pxPerMm));
  const photoH = Math.max(20, Math.round(layout.photoHeightMm * pxPerMm));

  const canvas = document.createElement("canvas");
  canvas.width = sheetW;
  canvas.height = sheetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, sheetW, sheetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Center-crop photo cleanly to match target photo aspect ratio ("cover" fit)
  const targetRatio = layout.photoWidthMm / layout.photoHeightMm;
  const srcRatio = decoded.width / decoded.height;
  let sx = 0;
  let sy = 0;
  let sw = decoded.width;
  let sh = decoded.height;
  if (srcRatio > targetRatio) {
    sw = Math.round(decoded.height * targetRatio);
    sx = Math.round((decoded.width - sw) / 2);
  } else if (srcRatio < targetRatio) {
    sh = Math.round(decoded.width / targetRatio);
    sy = Math.round((decoded.height - sh) / 2);
  }

  for (const pos of layout.positionsMm) {
    const xPx = Math.round(pos.xMm * pxPerMm);
    const yPx = Math.round(pos.yMm * pxPerMm);
    ctx.drawImage(decoded.element, sx, sy, sw, sh, xPx, yPx, photoW, photoH);
    if (opts.showCutMarks) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.strokeRect(xPx, yPx, photoW, photoH);
    }
  }

  // Also encode single cropped photo for crisp PDF embedding
  const singleCanvas = document.createElement("canvas");
  singleCanvas.width = photoW;
  singleCanvas.height = photoH;
  const sCtx = singleCanvas.getContext("2d");
  if (!sCtx) throw new Error("Canvas context unavailable.");
  sCtx.fillStyle = "#ffffff";
  sCtx.fillRect(0, 0, photoW, photoH);
  sCtx.drawImage(decoded.element, sx, sy, sw, sh, 0, 0, photoW, photoH);
  const singleJpg = await canvasToBlob(singleCanvas, "image/jpeg", 0.94);

  const imageBlob = await canvasToBlob(canvas, opts.imageMime ?? "image/jpeg", 0.94);
  const pdfBytes = await passportSheetToPdf(
    {
      name: decoded.fileName,
      mime: "image/jpeg",
      bytes: new Uint8Array(await singleJpg.arrayBuffer()),
    },
    layout,
    opts.showCutMarks,
  );

  return {
    imageBlob,
    imageWidthPx: sheetW,
    imageHeightPx: sheetH,
    pdfBytes,
  };
}
