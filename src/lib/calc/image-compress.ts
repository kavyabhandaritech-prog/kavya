// Pure helpers for the Image Compressor: upload checks, output format choice, savings maths,
// and EXIF handling for JPEGs. No DOM here, so everything is unit-testable.

export type CompressibleFormat = "JPEG" | "PNG" | "WebP" | "GIF" | "AVIF";
export type OutputMime = "image/jpeg" | "image/png" | "image/webp";
export type FormatMode = "keep" | "webp" | "jpeg";

export const MAX_IMAGE_FILES = 20;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export const COMPRESS_PRESETS = [
  { id: "web", label: "Web", quality: 75 },
  { id: "print", label: "Print", quality: 90 },
  { id: "maximum", label: "Maximum", quality: 50 },
] as const;

const EXT_FORMAT: Record<string, CompressibleFormat> = {
  jpg: "JPEG",
  jpeg: "JPEG",
  jfif: "JPEG",
  png: "PNG",
  webp: "WebP",
  gif: "GIF",
  avif: "AVIF",
};

const ascii = (b: Uint8Array, start: number, len: number) =>
  String.fromCharCode(...b.subarray(start, start + len));

/** Identifies the image format from its first bytes (not the file name). */
export function detectImageFormat(b: Uint8Array): CompressibleFormat | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "JPEG";
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG") return "PNG";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "WebP";
  if (b.length >= 6 && (ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a")) return "GIF";
  if (b.length >= 12 && ascii(b, 4, 4) === "ftyp" && /^avi[fs]$/.test(ascii(b, 8, 4)))
    return "AVIF";
  return null;
}

/** Checks a file before it is read. Returns an error message or null. */
export function validateImageUpload(
  name: string,
  size: number,
  alreadyAdded: number,
): string | null {
  if (alreadyAdded >= MAX_IMAGE_FILES)
    return `You can compress up to ${MAX_IMAGE_FILES} images at once. "${name}" was skipped.`;
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!EXT_FORMAT[ext]) return `"${name}" is not a JPG, PNG, WebP, GIF or AVIF image.`;
  if (size === 0) return `"${name}" is empty.`;
  if (size > MAX_IMAGE_BYTES) return `"${name}" is larger than 25 MB.`;
  return null;
}

/**
 * Picks what to encode to. Browsers' canvas can only write JPEG, PNG and WebP, so
 * "keep" maps GIF to PNG (first frame) and AVIF to WebP (or JPEG without WebP support).
 */
export function chooseOutputMime(
  source: CompressibleFormat,
  mode: FormatMode,
  webpSupported: boolean,
): OutputMime {
  if (mode === "jpeg") return "image/jpeg";
  if (mode === "webp") return webpSupported ? "image/webp" : "image/jpeg";
  switch (source) {
    case "JPEG":
      return "image/jpeg";
    case "PNG":
    case "GIF":
      return "image/png";
    default:
      return webpSupported ? "image/webp" : "image/jpeg";
  }
}

export function outputExtension(mime: OutputMime): string {
  return mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
}

/** Same format as the source file, so the original bytes are a valid fallback output. */
export function isSameFormat(source: CompressibleFormat, mime: OutputMime): boolean {
  return (
    (source === "JPEG" && mime === "image/jpeg") ||
    (source === "PNG" && mime === "image/png") ||
    (source === "WebP" && mime === "image/webp")
  );
}

/** Percentage saved, one decimal; negative when the output is bigger. */
export function savingsPercent(original: number, output: number): number {
  if (original <= 0) return 0;
  return Math.round((1 - output / original) * 1000) / 10;
}

export function totals(items: { original: number; output: number }[]) {
  const original = items.reduce((a, i) => a + i.original, 0);
  const output = items.reduce((a, i) => a + i.output, 0);
  return {
    original,
    output,
    saved: Math.max(0, original - output),
    percent: savingsPercent(original, output),
  };
}

/** "photo.jpeg" + "webp" → "photo-compressed.webp"; repeats get "-2", "-3". */
export function outputFileName(source: string, ext: string, taken: Set<string>): string {
  const base = source.replace(/\.[^.]+$/, "") || "image";
  let name = `${base}-compressed.${ext}`;
  for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base}-compressed-${i}.${ext}`;
  taken.add(name.toLowerCase());
  return name;
}

/**
 * True when the untouched original should be returned instead of the re-encoded file: the output
 * is not smaller, and either it is the same format or the user asked to keep the original format
 * (e.g. a GIF that would grow as PNG). Never when metadata has to be stripped from the original.
 */
export function shouldKeepOriginal(p: {
  source: CompressibleFormat;
  mode: FormatMode;
  outMime: OutputMime;
  outSize: number;
  originalSize: number;
  mustStrip: boolean;
}): boolean {
  if (p.mustStrip || p.outSize < p.originalSize) return false;
  return p.mode === "keep" || isSameFormat(p.source, p.outMime);
}

// ---------- JPEG EXIF ----------

interface Segment {
  marker: number;
  start: number;
  end: number;
}

/** Lists JPEG header segments up to the start of image data. */
function jpegSegments(b: Uint8Array): Segment[] {
  const out: Segment[] = [];
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1]!;
    if (marker === 0xda || marker === 0xd9) break;
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2) break;
    out.push({ marker, start: i, end: i + 2 + len });
    i += 2 + len;
  }
  return out;
}

const isExif = (b: Uint8Array, s: Segment) =>
  s.marker === 0xe1 && ascii(b, s.start + 4, 6) === "Exif\0\0";

/** Reads what privacy-relevant EXIF the JPEG carries (GPS position, camera make/model). */
export function inspectJpegExif(b: Uint8Array): {
  hasExif: boolean;
  hasGps: boolean;
  hasCamera: boolean;
} {
  const none = { hasExif: false, hasGps: false, hasCamera: false };
  if (detectImageFormat(b) !== "JPEG") return none;
  const seg = jpegSegments(b).find((s) => isExif(b, s));
  if (!seg) return none;
  const tiff = seg.start + 10;
  const le = ascii(b, tiff, 2) === "II";
  const u16 = (o: number) => (le ? b[o]! | (b[o + 1]! << 8) : (b[o]! << 8) | b[o + 1]!);
  const u32 = (o: number) =>
    le
      ? (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16)) + b[o + 3]! * 2 ** 24
      : b[o]! * 2 ** 24 + ((b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!);
  const ifd0 = tiff + u32(tiff + 4);
  if (ifd0 + 2 > seg.end) return { ...none, hasExif: true };
  let hasGps = false;
  let hasCamera = false;
  const count = u16(ifd0);
  for (let k = 0; k < count; k++) {
    const e = ifd0 + 2 + k * 12;
    if (e + 12 > seg.end) break;
    const tag = u16(e);
    if (tag === 0x8825) hasGps = true;
    if (tag === 0x010f || tag === 0x0110) hasCamera = true;
  }
  return { hasExif: true, hasGps, hasCamera };
}

/**
 * Copies the EXIF block from the original JPEG into the re-encoded one (used when the user keeps
 * metadata). The orientation tag is reset to 1 because the browser has already drawn the pixels upright.
 */
export function copyJpegExif(original: Uint8Array, output: Uint8Array): Uint8Array {
  if (detectImageFormat(original) !== "JPEG" || detectImageFormat(output) !== "JPEG") return output;
  const seg = jpegSegments(original).find((s) => isExif(original, s));
  if (!seg) return output;
  const exif = original.slice(seg.start, seg.end);
  // reset orientation (tag 0x0112) in IFD0
  const tiff = 10;
  const le = ascii(exif, tiff, 2) === "II";
  const u16 = (o: number) => (le ? exif[o]! | (exif[o + 1]! << 8) : (exif[o]! << 8) | exif[o + 1]!);
  const u32 = (o: number) =>
    le
      ? (exif[o]! | (exif[o + 1]! << 8) | (exif[o + 2]! << 16)) + exif[o + 3]! * 2 ** 24
      : exif[o]! * 2 ** 24 + ((exif[o + 1]! << 16) | (exif[o + 2]! << 8) | exif[o + 3]!);
  const ifd0 = tiff + u32(tiff + 4);
  if (ifd0 + 2 <= exif.length) {
    const count = u16(ifd0);
    for (let k = 0; k < count; k++) {
      const e = ifd0 + 2 + k * 12;
      if (e + 12 > exif.length) break;
      if (u16(e) === 0x0112) {
        exif[e + 8] = le ? 1 : 0;
        exif[e + 9] = le ? 0 : 1;
      }
    }
  }
  // Insert after SOI and any JFIF APP0 of the output.
  const outSegs = jpegSegments(output);
  const app0 = outSegs[0]?.marker === 0xe0 ? outSegs[0].end : 2;
  const merged = new Uint8Array(output.length + exif.length);
  merged.set(output.subarray(0, app0), 0);
  merged.set(exif, app0);
  merged.set(output.subarray(app0), app0 + exif.length);
  return merged;
}

// ---------- Lossy PNG (palette quantisation) ----------

/**
 * PNG is lossless, so for PNG output the quality slider sets the palette size instead:
 * 95+ keeps every colour (normal PNG); below that the image is reduced to 8–256 colours
 * and saved as an 8-bit indexed PNG, the technique dedicated PNG optimisers use.
 */
export function pngColorsForQuality(quality: number): number | null {
  const q = Math.min(100, Math.max(1, Math.round(quality)));
  if (q >= 95) return null;
  return Math.max(8, Math.min(256, Math.round(8 * 2 ** ((q / 94) * 5))));
}

interface Box {
  colors: number[][]; // [r, g, b, a, count]
}

/** Median-cut palette (RGBA) from a pixel sample, then maps every pixel to its nearest entry. */
export function quantizeRgba(
  data: Uint8Array | Uint8ClampedArray,
  maxColors: number,
): { palette: Uint8Array; indices: Uint8Array } {
  const pixels = data.length / 4;
  // Histogram on 5-bit channels over a sample of at most ~250k pixels.
  const stride = Math.max(1, Math.floor(pixels / 250_000));
  const hist = new Map<number, number[]>();
  for (let p = 0; p < pixels; p += stride) {
    const i = p * 4;
    const a = data[i + 3]!;
    const key =
      a === 0
        ? -1
        : ((data[i]! >> 3) << 15) |
          ((data[i + 1]! >> 3) << 10) |
          ((data[i + 2]! >> 3) << 5) |
          (a >> 3);
    const e = hist.get(key);
    if (e) {
      e[0]! += data[i]!;
      e[1]! += data[i + 1]!;
      e[2]! += data[i + 2]!;
      e[3]! += a;
      e[4]!++;
    } else hist.set(key, a === 0 ? [0, 0, 0, 0, 1] : [data[i]!, data[i + 1]!, data[i + 2]!, a, 1]);
  }
  const colors = [...hist.values()].map((c) => [
    c[0]! / c[4]!,
    c[1]! / c[4]!,
    c[2]! / c[4]!,
    c[3]! / c[4]!,
    c[4]!,
  ]);
  const boxes: Box[] = [{ colors }];
  while (boxes.length < maxColors) {
    // split the box with the widest weighted channel range
    let best = -1;
    let bestScore = 0;
    let bestCh = 0;
    boxes.forEach((b, bi) => {
      if (b.colors.length < 2) return;
      for (let ch = 0; ch < 4; ch++) {
        let lo = 255;
        let hi = 0;
        for (const c of b.colors) {
          lo = Math.min(lo, c[ch]!);
          hi = Math.max(hi, c[ch]!);
        }
        const weight = b.colors.reduce((s, c) => s + c[4]!, 0);
        const score = (hi - lo) * Math.sqrt(weight);
        if (score > bestScore) {
          bestScore = score;
          best = bi;
          bestCh = ch;
        }
      }
    });
    if (best < 0) break;
    const box = boxes[best]!;
    box.colors.sort((x, y) => x[bestCh]! - y[bestCh]!);
    const total = box.colors.reduce((s, c) => s + c[4]!, 0);
    let acc = 0;
    let cut = 1;
    for (; cut < box.colors.length - 1; cut++) {
      acc += box.colors[cut - 1]![4]!;
      if (acc >= total / 2) break;
    }
    boxes.splice(best, 1, { colors: box.colors.slice(0, cut) }, { colors: box.colors.slice(cut) });
  }
  const palette = new Uint8Array(boxes.length * 4);
  boxes.forEach((b, i) => {
    const w = b.colors.reduce((s, c) => s + c[4]!, 0);
    for (let ch = 0; ch < 4; ch++)
      palette[i * 4 + ch] = Math.round(b.colors.reduce((s, c) => s + c[ch]! * c[4]!, 0) / w);
  });
  // Nearest palette entry per pixel, cached by 5-bit colour key.
  const n = boxes.length;
  const cache = new Map<number, number>();
  const indices = new Uint8Array(pixels);
  for (let p = 0; p < pixels; p++) {
    const i = p * 4;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const a = data[i + 3]!;
    const key = ((r >> 2) << 18) | ((g >> 2) << 12) | ((b >> 2) << 6) | (a >> 2);
    let idx = cache.get(key);
    if (idx === undefined) {
      let bestD = Infinity;
      idx = 0;
      for (let k = 0; k < n; k++) {
        const o = k * 4;
        const dr = r - palette[o]!;
        const dg = g - palette[o + 1]!;
        const db = b - palette[o + 2]!;
        const da = a - palette[o + 3]!;
        const d = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11 + da * da;
        if (d < bestD) {
          bestD = d;
          idx = k;
        }
      }
      cache.set(key, idx);
    }
    indices[p] = idx;
  }
  return { palette, indices };
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

/** Writes an 8-bit indexed PNG. `deflate` must produce zlib-wrapped data (RFC 1950). */
export async function encodeIndexedPng(
  width: number,
  height: number,
  palette: Uint8Array,
  indices: Uint8Array,
  deflate: (raw: Uint8Array) => Promise<Uint8Array> | Uint8Array,
): Promise<Uint8Array> {
  const n = palette.length / 4;
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, width);
  dv.setUint32(4, height);
  ihdr.set([8, 3, 0, 0, 0], 8); // 8-bit, palette, deflate, adaptive filter, no interlace
  const plte = new Uint8Array(n * 3);
  const trns = new Uint8Array(n);
  let hasAlpha = false;
  for (let k = 0; k < n; k++) {
    plte.set(palette.subarray(k * 4, k * 4 + 3), k * 3);
    trns[k] = palette[k * 4 + 3]!;
    if (trns[k] !== 255) hasAlpha = true;
  }
  const raw = new Uint8Array(height * (width + 1)); // filter byte 0 per row
  for (let y = 0; y < height; y++)
    raw.set(indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const idat = await deflate(raw);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("PLTE", plte),
    ...(hasAlpha ? [chunk("tRNS", trns)] : []),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
