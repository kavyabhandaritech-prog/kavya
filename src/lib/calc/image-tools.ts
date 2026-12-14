import { round2 } from "./numbers";

export type ImageFormatLabel = "JPEG" | "PNG" | "WebP" | "GIF" | "BMP" | "Unknown";

export interface ImageBinaryInspection {
  format: ImageFormatLabel;
  mimeGuess: string;
  width: number | null;
  height: number | null;
  hasAlphaHint: boolean | null;
  aspectRatioLabel: string;
  aspectDecimal: number | null;
  megapixels: number | null;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function formatAspectRatio(
  width: number,
  height: number,
): { label: string; decimal: number } {
  if (width <= 0 || height <= 0) return { label: "—", decimal: 0 };
  const d = gcd(width, height);
  const wRatio = Math.round(width / d);
  const hRatio = Math.round(height / d);
  const decimal = round2(width / height);
  // If gcd yields huge numbers (like 1923:1087), show clean decimal ratio too
  if (wRatio > 40 && hRatio > 40) {
    return { label: `${decimal}:1 (exact ${wRatio}:${hRatio})`, decimal };
  }
  return { label: `${wRatio}:${hRatio}`, decimal };
}

/**
 * Inspects PNG, JPEG, WebP, GIF, and BMP magic bytes and header dimensions without DOM dependencies.
 */
export function inspectImageBytes(bytes: Uint8Array, fileName = ""): ImageBinaryInspection {
  let format: ImageFormatLabel = "Unknown";
  let mimeGuess = "application/octet-stream";
  let width: number | null = null;
  let height: number | null = null;
  let hasAlphaHint: boolean | null = null;

  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    format = "PNG";
    mimeGuess = "image/png";
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = view.getUint32(16, false);
    height = view.getUint32(20, false);
    const colorType = bytes[25];
    hasAlphaHint = colorType === 4 || colorType === 6;
  } else if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    format = "JPEG";
    mimeGuess = "image/jpeg";
    hasAlphaHint = false;
    // Scan JPEG SOF0/SOF1/SOF2 markers for width/height
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1] ?? 0;
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
      if (segLen < 2) break;
      if (marker >= 0xc0 && marker <= 0xc3) {
        height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
        width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0);
        break;
      }
      offset += 2 + segLen;
    }
  } else if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    format = "WebP";
    mimeGuess = "image/webp";
    const chunk = String.fromCharCode(
      bytes[12] ?? 0,
      bytes[13] ?? 0,
      bytes[14] ?? 0,
      bytes[15] ?? 0,
    );
    if (chunk === "VP8X" && bytes.length >= 30) {
      width = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16));
      height = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16));
      hasAlphaHint = ((bytes[20] ?? 0) & 0x10) !== 0;
    } else if (chunk === "VP8 " && bytes.length >= 30) {
      width = ((bytes[26] ?? 0) | ((bytes[27] ?? 0) << 8)) & 0x3fff;
      height = ((bytes[28] ?? 0) | ((bytes[29] ?? 0) << 8)) & 0x3fff;
      hasAlphaHint = false;
    } else if (chunk === "VP8L" && bytes.length >= 25) {
      const b0 = bytes[21] ?? 0;
      const b1 = bytes[22] ?? 0;
      const b2 = bytes[23] ?? 0;
      const b3 = bytes[24] ?? 0;
      width = 1 + (b0 | ((b1 & 0x3f) << 8));
      height = 1 + (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10));
      hasAlphaHint = (b3 & 0x10) !== 0;
    }
  } else if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    format = "GIF";
    mimeGuess = "image/gif";
    width = (bytes[6] ?? 0) | ((bytes[7] ?? 0) << 8);
    height = (bytes[8] ?? 0) | ((bytes[9] ?? 0) << 8);
    hasAlphaHint = true;
  } else if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    format = "BMP";
    mimeGuess = "image/bmp";
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = Math.abs(view.getInt32(18, true));
    height = Math.abs(view.getInt32(22, true));
    hasAlphaHint = false;
  } else if (/\.webp$/i.test(fileName)) {
    format = "WebP";
    mimeGuess = "image/webp";
  }

  const ratio = width && height ? formatAspectRatio(width, height) : null;
  const megapixels = width && height ? round2((width * height) / 1_000_000) : null;

  return {
    format,
    mimeGuess,
    width,
    height,
    hasAlphaHint,
    aspectRatioLabel: ratio?.label ?? "—",
    aspectDecimal: ratio?.decimal ?? null,
    megapixels,
  };
}

export function computeResizedDimensions(
  srcW: number,
  srcH: number,
  changedAxis: "width" | "height",
  nextValue: number,
  lockAspect: boolean,
): { width: number; height: number } {
  const safeVal = Math.max(1, Math.min(12000, Math.round(nextValue)));
  if (!lockAspect || srcW <= 0 || srcH <= 0) {
    return changedAxis === "width"
      ? { width: safeVal, height: Math.max(1, srcH) }
      : { width: Math.max(1, srcW), height: safeVal };
  }
  if (changedAxis === "width") {
    return {
      width: safeVal,
      height: Math.max(1, Math.round((safeVal * srcH) / srcW)),
    };
  }
  return {
    width: Math.max(1, Math.round((safeVal * srcW) / srcH)),
    height: safeVal,
  };
}

export interface PassportPaperSpec {
  id: "4x6" | "a4" | "5x7" | "a5";
  label: string;
  widthMm: number;
  heightMm: number;
}

export const PASSPORT_PAPER_SPECS: PassportPaperSpec[] = [
  {
    id: "4x6",
    label: "4 x 6 inch Photo Print (101.6 x 152.4 mm)",
    widthMm: 101.6,
    heightMm: 152.4,
  },
  { id: "a4", label: "A4 Sheet (210 x 297 mm)", widthMm: 210, heightMm: 297 },
  { id: "5x7", label: "5 x 7 inch Sheet (127 x 177.8 mm)", widthMm: 127, heightMm: 177.8 },
  { id: "a5", label: "A5 Sheet (148 x 210 mm)", widthMm: 148, heightMm: 210 },
];

export interface PassportSheetLayout {
  paperWidthMm: number;
  paperHeightMm: number;
  photoWidthMm: number;
  photoHeightMm: number;
  cols: number;
  rows: number;
  maxCopies: number;
  copiesPlaced: number;
  gapMm: number;
  marginMm: number;
  startXMm: number;
  startYMm: number;
  positionsMm: { xMm: number; yMm: number }[];
}

export function computePassportSheetLayout(params: {
  paperWidthMm: number;
  paperHeightMm: number;
  photoWidthMm: number;
  photoHeightMm: number;
  gapMm: number;
  marginMm: number;
  requestedCopies?: number;
}): PassportSheetLayout | { error: string } {
  const { paperWidthMm, paperHeightMm, photoWidthMm, photoHeightMm, gapMm, marginMm } = params;
  if (photoWidthMm <= 5 || photoHeightMm <= 5) {
    return { error: "Photo dimensions must be greater than 5 mm." };
  }
  const usableW = paperWidthMm - marginMm * 2;
  const usableH = paperHeightMm - marginMm * 2;
  if (photoWidthMm > usableW || photoHeightMm > usableH) {
    return { error: "Photo size plus margins exceeds the selected paper sheet dimensions." };
  }

  const cols = Math.max(1, Math.floor((usableW + gapMm) / (photoWidthMm + gapMm)));
  const rows = Math.max(1, Math.floor((usableH + gapMm) / (photoHeightMm + gapMm)));
  const maxCopies = cols * rows;
  const copiesPlaced = Math.min(maxCopies, Math.max(1, params.requestedCopies ?? maxCopies));

  const gridW = cols * photoWidthMm + (cols - 1) * gapMm;
  const gridH = rows * photoHeightMm + (rows - 1) * gapMm;
  const startXMm = round2((paperWidthMm - gridW) / 2);
  const startYMm = round2((paperHeightMm - gridH) / 2);

  const positionsMm: { xMm: number; yMm: number }[] = [];
  for (let i = 0; i < copiesPlaced; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    positionsMm.push({
      xMm: round2(startXMm + c * (photoWidthMm + gapMm)),
      yMm: round2(startYMm + r * (photoHeightMm + gapMm)),
    });
  }

  return {
    paperWidthMm,
    paperHeightMm,
    photoWidthMm,
    photoHeightMm,
    cols,
    rows,
    maxCopies,
    copiesPlaced,
    gapMm,
    marginMm,
    startXMm,
    startYMm,
    positionsMm,
  };
}

/** Longest image side (px) kept in an Image-to-PDF at a given quality (0.3–1). 1 = keep original. */
export function pdfImageMaxSide(quality: number): number {
  if (quality >= 1) return Number.POSITIVE_INFINITY;
  const q = Math.max(0.3, quality);
  return Math.round(1000 + ((q - 0.3) / 0.7) * 2600); // 1000 px at 0.3 → 3600 px at ~1
}
