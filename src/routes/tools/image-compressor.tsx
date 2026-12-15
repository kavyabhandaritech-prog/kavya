import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, ImageDown, MapPin, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import {
  COMPRESS_PRESETS,
  MAX_IMAGE_FILES,
  chooseOutputMime,
  copyJpegExif,
  detectImageFormat,
  inspectJpegExif,
  outputFileName,
  encodeIndexedPng,
  pngColorsForQuality,
  quantizeRgba,
  outputExtension,
  savingsPercent,
  shouldKeepOriginal,
  totals,
  validateImageUpload,
  type CompressibleFormat,
  type FormatMode,
  type OutputMime,
} from "@/lib/calc/image-compress";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/image-compressor")({
  head: () => ({
    meta: [
      { title: "Image Compressor (JPG, PNG, WebP, GIF, AVIF) — NEXORA" },
      {
        name: "description",
        content:
          "Compress up to 20 images at once in your browser. Quality slider, Web/Print/Maximum presets, WebP or JPG conversion, metadata removal, before/after slider and ZIP download.",
      },
      { property: "og:title", content: "Image Compressor — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageCompressorPage,
});

interface Output {
  blob: Blob;
  url: string;
  size: number;
  /** Format label and file extension of what will be downloaded. */
  label: string;
  ext: string;
  keptOriginal: boolean;
}

interface Item {
  id: string;
  file: File;
  bytes: Uint8Array;
  format: CompressibleFormat;
  srcUrl: string;
  width: number;
  height: number;
  exif: { hasExif: boolean; hasGps: boolean; hasCamera: boolean };
  out: Output | null;
  error: string | null;
}

const FORMAT_LABEL: Record<OutputMime, string> = {
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WebP",
};

/** zlib-wrapped deflate using the browser's built-in CompressionStream. */
async function deflateZlib(raw: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(raw)])
    .stream()
    .pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode"));
    img.src = url;
  });
}

async function compressOne(
  item: Item,
  img: HTMLImageElement,
  opts: { quality: number; mode: FormatMode; strip: boolean; webp: boolean },
): Promise<Output> {
  const mime = chooseOutputMime(item.format, opts.mode, opts.webp);
  const canvas = document.createElement("canvas");
  canvas.width = item.width;
  canvas.height = item.height;
  const ctx = canvas.getContext("2d", {
    willReadFrequently: mime === "image/png" && opts.quality < 95,
  });
  if (!ctx) throw new Error("Canvas is not available in this browser.");
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);
  const colors = mime === "image/png" ? pngColorsForQuality(opts.quality) : null;
  let blob: Blob | null;
  if (colors && typeof CompressionStream !== "undefined") {
    // Lossy PNG: reduce to a palette and write an 8-bit indexed PNG.
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { palette, indices } = quantizeRgba(data, colors);
    const png = await encodeIndexedPng(canvas.width, canvas.height, palette, indices, deflateZlib);
    blob = new Blob([new Uint8Array(png)], { type: "image/png" });
  } else {
    blob = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, mime, mime === "image/png" ? undefined : opts.quality / 100),
    );
  }
  if (!blob) throw new Error(`This browser can't save ${FORMAT_LABEL[mime]} images.`);
  if (!opts.strip && mime === "image/jpeg" && item.exif.hasExif) {
    const merged = copyJpegExif(item.bytes, new Uint8Array(await blob.arrayBuffer()));
    blob = new Blob([new Uint8Array(merged)], { type: mime });
  }
  // Never hand back a bigger file when the original can be kept (and its metadata may stay).
  if (
    shouldKeepOriginal({
      source: item.format,
      mode: opts.mode,
      outMime: mime,
      outSize: blob.size,
      originalSize: item.file.size,
      mustStrip: opts.strip && item.exif.hasExif,
    })
  ) {
    const original = item.file.slice(0, item.file.size, item.file.type);
    const ext = item.file.name.split(".").pop()?.toLowerCase() ?? "img";
    return {
      blob: original,
      url: URL.createObjectURL(original),
      size: original.size,
      label: item.format,
      ext,
      keptOriginal: true,
    };
  }
  return {
    blob,
    url: URL.createObjectURL(blob),
    size: blob.size,
    label: FORMAT_LABEL[mime],
    ext: outputExtension(mime),
    keptOriginal: false,
  };
}

function ImageCompressorPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [quality, setQuality] = useState(75);
  const [mode, setMode] = useState<FormatMode>("keep");
  const [strip, setStrip] = useState(true);
  const [webp, setWebp] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [zip, setZip] = useState<Blob | null>(null);
  const images = useRef(new Map<string, HTMLImageElement>());
  const runId = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    import("@/lib/image-browser").then(({ checkWebpEncodeSupport }) =>
      setWebp(checkWebpEncodeSupport()),
    );
  }, []);

  // Revoke every object URL when leaving the page.
  useEffect(
    () => () => {
      for (const it of itemsRef.current) {
        URL.revokeObjectURL(it.srcUrl);
        if (it.out) URL.revokeObjectURL(it.out.url);
      }
    },
    [],
  );

  const idsKey = items.map((i) => i.id).join(",");

  // Live recompression: runs shortly after any setting or file change.
  useEffect(() => {
    if (items.length === 0) return;
    const id = ++runId.current;
    const timer = setTimeout(async () => {
      const list = itemsRef.current;
      setZip(null);
      setProgress({ done: 0, total: list.length });
      for (let i = 0; i < list.length; i++) {
        if (runId.current !== id) return;
        const item = list[i]!;
        const img = images.current.get(item.id);
        let out: Output | null = null;
        let error: string | null = null;
        try {
          if (!img) throw new Error("decode");
          out = await compressOne(item, img, { quality, mode, strip, webp });
        } catch (e) {
          error =
            e instanceof Error && e.message !== "decode"
              ? e.message
              : "This image couldn't be compressed.";
        }
        if (runId.current !== id) {
          if (out) URL.revokeObjectURL(out.url);
          return;
        }
        setItems((prev) =>
          prev.map((p) => {
            if (p.id !== item.id) return p;
            if (p.out) URL.revokeObjectURL(p.out.url);
            return { ...p, out, error };
          }),
        );
        setProgress({ done: i + 1, total: list.length });
      }
      if (runId.current === id) setProgress(null);
    }, 350);
    return () => clearTimeout(timer);
  }, [quality, mode, strip, webp, idsKey, items.length]);

  // Build the ZIP once every image has an output.
  const allDone = items.length > 0 && !progress && items.every((i) => i.out || i.error);
  useEffect(() => {
    if (!allDone) return;
    let cancelled = false;
    (async () => {
      const JSZip = (await import("jszip")).default;
      const z = new JSZip();
      const taken = new Set<string>();
      for (const it of itemsRef.current) {
        if (it.out) z.file(outputFileName(it.file.name, it.out.ext, taken), it.out.blob);
      }
      const blob = await z.generateAsync({ type: "blob", compression: "STORE" });
      if (!cancelled) setZip(blob);
    })();
    return () => {
      cancelled = true;
    };
  }, [allDone]);

  async function addFiles(files: File[]) {
    const problems: string[] = [];
    const added: Item[] = [];
    for (const f of files) {
      const problem = validateImageUpload(f.name, f.size, items.length + added.length);
      if (problem) {
        problems.push(problem);
        continue;
      }
      const bytes = new Uint8Array(await f.arrayBuffer());
      const format = detectImageFormat(bytes);
      if (!format) {
        problems.push(`"${f.name}" doesn't look like a real image file.`);
        continue;
      }
      const srcUrl = URL.createObjectURL(f);
      try {
        const img = await loadImage(srcUrl);
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        images.current.set(id, img);
        added.push({
          id,
          file: f,
          bytes,
          format,
          srcUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          exif: inspectJpegExif(bytes),
          out: null,
          error: null,
        });
      } catch {
        URL.revokeObjectURL(srcUrl);
        problems.push(
          format === "AVIF"
            ? `"${f.name}": this browser can't open AVIF images. Try Chrome, Edge or Firefox.`
            : `"${f.name}" couldn't be opened. The file may be damaged.`,
        );
      }
    }
    setErrors(problems);
    if (added.length) setItems((prev) => [...prev, ...added]);
  }

  function remove(id: string) {
    setItems((prev) => {
      const it = prev.find((p) => p.id === id);
      if (it) {
        URL.revokeObjectURL(it.srcUrl);
        if (it.out) URL.revokeObjectURL(it.out.url);
      }
      images.current.delete(id);
      return prev.filter((p) => p.id !== id);
    });
  }

  function resetAll() {
    runId.current++;
    for (const it of items) {
      URL.revokeObjectURL(it.srcUrl);
      if (it.out) URL.revokeObjectURL(it.out.url);
    }
    images.current.clear();
    setItems([]);
    setErrors([]);
    setZip(null);
    setProgress(null);
  }

  const sum = useMemo(
    () =>
      totals(
        items.filter((i) => i.out).map((i) => ({ original: i.file.size, output: i.out!.size })),
      ),
    [items],
  );
  const anyExif = items.some((i) => i.exif.hasExif);

  return (
    <ToolShell
      category="Images & Media"
      title="Image Compressor"
      intro="Shrink up to 20 JPG, PNG, WebP, GIF or AVIF images at once. Adjust quality with a live before/after preview, convert to WebP or JPG, remove location and camera data, and download one by one or as a ZIP."
      onReset={resetAll}
      instructions={[
        "Drop up to 20 images (25 MB each) or click to browse.",
        "Pick a preset (Web 75%, Print 90%, Maximum 50%) or drag the quality slider. Results update automatically.",
        "Choose to keep the format or convert to WebP or JPG, and whether to strip metadata.",
        "Drag the slider on each preview to compare before and after, then download each image or all as a ZIP.",
      ]}
      limitations={[
        "Browsers can only save JPG, PNG and WebP. With Keep original, a GIF or AVIF that would not get smaller is left untouched (animated GIFs stay animated); otherwise GIFs become PNG (first frame) and AVIFs WebP.",
        "PNG is lossless, so below quality 95 PNGs are reduced to a palette of 8–256 colours (like dedicated PNG optimisers). Quality 95+ keeps every colour. Converting to WebP often saves even more.",
        "If an image can't get smaller in its own format, the original is kept so you never download a bigger file.",
        "Keeping metadata is supported for JPG output; other formats always drop it.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload images">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.avif"
            multiple
            label="Drop images here or click to browse"
            hint={`JPG, PNG, WebP, GIF, AVIF · up to ${MAX_IMAGE_FILES} files · 25 MB each`}
            onFiles={(f) => void addFiles(f)}
          />
          <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-success">
            <ShieldCheck className="size-4" /> Processed locally - your files stay private
          </p>
          {errors.map((e) => (
            <ToolErrorAlert key={e} message={e} />
          ))}
        </Panel>

        {items.length > 0 && (
          <Panel title="2. Compression settings">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-sm font-medium">Preset</p>
                  <div className="flex flex-wrap gap-2">
                    {COMPRESS_PRESETS.map((p) => (
                      <Button
                        key={p.id}
                        type="button"
                        size="sm"
                        variant={quality === p.quality ? "default" : "outline"}
                        aria-pressed={quality === p.quality}
                        onClick={() => setQuality(p.quality)}
                      >
                        {p.label} ({p.quality}%)
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex justify-between">
                    <Label htmlFor="ic-quality">Quality</Label>
                    <span className="font-mono text-sm font-semibold tabular-nums">{quality}</span>
                  </div>
                  <input
                    id="ic-quality"
                    type="range"
                    min={1}
                    max={100}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="mt-2 w-full accent-brand"
                  />
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Smaller file</span>
                    <span>Better quality</span>
                  </div>
                </div>
              </div>
              <div className="space-y-4">
                <div>
                  <p className="mb-2 text-sm font-medium">Output format</p>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["keep", "Keep original"],
                        ["webp", "Convert to WebP"],
                        ["jpeg", "Convert to JPG"],
                      ] as const
                    ).map(([v, label]) => (
                      <Button
                        key={v}
                        type="button"
                        size="sm"
                        variant={mode === v ? "default" : "outline"}
                        aria-pressed={mode === v}
                        disabled={v === "webp" && !webp}
                        onClick={() => setMode(v)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  {!webp && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      This browser can't save WebP; JPG is used instead.
                    </p>
                  )}
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={strip}
                    onChange={(e) => setStrip(e.target.checked)}
                  />
                  <span>
                    <span className="font-medium">Strip metadata</span>
                    <span className="block text-xs text-muted-foreground">
                      Removes GPS location, camera make/model, dates and other EXIF data.
                      {anyExif && " Some of your photos contain this data."}
                    </span>
                  </span>
                </label>
              </div>
            </div>
            <ProcessingStatusBar
              busy={!!progress}
              text={
                progress
                  ? `Compressing ${Math.min(progress.done + 1, progress.total)} of ${progress.total}...`
                  : ""
              }
              percent={progress ? Math.round((progress.done / progress.total) * 100) : null}
            />
          </Panel>
        )}

        {items.length > 0 && (
          <Panel title={`3. Results (${items.length} ${items.length === 1 ? "image" : "images"})`}>
            <ResultMetricStrip
              items={[
                { label: "Original total", value: formatFileBytes(sum.original) },
                { label: "Compressed total", value: formatFileBytes(sum.output), accent: "brand" },
                {
                  label: "Total saved",
                  value:
                    sum.saved > 0
                      ? `${formatFileBytes(sum.saved)} (${sum.percent}%)`
                      : "No savings",
                  accent: sum.saved > 0 ? "success" : "warning",
                },
              ]}
            />

            <ul className="mt-5 grid gap-4 md:grid-cols-2" data-testid="image-cards">
              {items.map((it) => (
                <ImageCard key={it.id} item={it} onRemove={() => remove(it.id)} />
              ))}
            </ul>

            {zip && items.filter((i) => i.out).length > 1 && (
              <div className="mt-6">
                <p className="text-sm font-medium">Download all as ZIP</p>
                <DownloadBar data={zip} defaultName="compressed-images" ext="zip" />
              </div>
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}

function ImageCard({ item, onRemove }: { item: Item; onRemove: () => void }) {
  const out = item.out;
  const pct = out ? savingsPercent(item.file.size, out.size) : null;
  const name = out ? outputFileName(item.file.name, out.ext, new Set()) : "";
  return (
    <li
      className="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
      data-testid="image-card"
    >
      {out ? (
        <CompareSlider before={item.srcUrl} after={out.url} alt={item.file.name} />
      ) : (
        <div className="flex aspect-video items-center justify-center bg-secondary/30 text-sm text-muted-foreground">
          {item.error ?? "Compressing..."}
        </div>
      )}
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold" title={item.file.name}>
              {item.file.name}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {item.width}×{item.height} px · {item.format}
              {out && out.label !== item.format && ` → ${out.label}`}
            </p>
          </div>
          {pct !== null && (
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${pct > 0 ? "bg-success/15 text-success" : "bg-secondary text-muted-foreground"}`}
              data-testid="savings-badge"
            >
              {pct > 0 ? `-${pct}%` : "0%"}
            </span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm tabular-nums">
          <div>
            <dt className="text-xs text-muted-foreground">Original</dt>
            <dd className="font-medium">{formatFileBytes(item.file.size)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Compressed</dt>
            <dd className={`font-semibold ${pct !== null && pct > 0 ? "text-success" : ""}`}>
              {out ? formatFileBytes(out.size) : "—"}
            </dd>
          </div>
        </dl>
        {item.exif.hasGps && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3.5" /> Original contains GPS location
          </p>
        )}
        {out?.keptOriginal && (
          <p className="text-xs text-muted-foreground">
            Already well optimised, so the original file is kept unchanged.
          </p>
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            className="flex-1"
            disabled={!out}
            onClick={() => out && downloadBlob(out.blob, name)}
          >
            <Download /> Download{out ? ` (${formatFileBytes(out.size)})` : ""}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={`Remove ${item.file.name}`}
            onClick={onRemove}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
    </li>
  );
}

/** Before/after comparison: the compressed image is revealed to the right of a draggable divider. */
function CompareSlider({ before, after, alt }: { before: string; after: string; alt: string }) {
  const [pos, setPos] = useState(50);
  return (
    <div
      className="relative h-64 w-full select-none overflow-hidden bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] bg-[length:16px_16px]"
      data-testid="compare-slider"
    >
      <img
        src={before}
        alt={`${alt} before`}
        className="absolute inset-0 size-full object-contain"
        draggable={false}
      />
      <img
        src={after}
        alt={`${alt} after`}
        className="absolute inset-0 size-full object-contain"
        style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
        draggable={false}
      />
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.25)]"
        style={{ left: `${pos}%` }}
      >
        <span className="absolute top-1/2 left-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-white text-xs text-foreground shadow">
          ↔
        </span>
      </div>
      <span className="pointer-events-none absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        BEFORE
      </span>
      <span className="pointer-events-none absolute top-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        AFTER
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare before and after"
        className="absolute inset-0 size-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
