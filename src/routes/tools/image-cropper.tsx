import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Crop, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { DecodedBrowserImage, SupportedOutputImageMime } from "@/lib/image-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/image-cropper")({
  head: () => ({
    meta: [
      { title: "Image Cropper — NEXORA" },
      {
        name: "description",
        content: "Interactive drag-and-resize image cropper supporting free crop and aspect ratio presets in your browser.",
      },
      { property: "og:title", content: "Image Cropper — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageCropperPage,
});

interface NormRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

type AspectPresetId = "free" | "1:1" | "4:3" | "16:9" | "3:2" | "35:45";

const ASPECT_PRESETS: { id: AspectPresetId; label: string; ratio: number | null }[] = [
  { id: "free", label: "Free Crop", ratio: null },
  { id: "1:1", label: "1:1 Square", ratio: 1 },
  { id: "4:3", label: "4:3 Standard", ratio: 4 / 3 },
  { id: "16:9", label: "16:9 Widescreen", ratio: 16 / 9 },
  { id: "3:2", label: "3:2 Photo", ratio: 3 / 2 },
  { id: "35:45", label: "35:45 ID Portrait", ratio: 35 / 45 },
];

type DragMode = "move" | "se" | "nw" | null;

function ImageCropperPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<DecodedBrowserImage | null>(null);
  const [aspectId, setAspectId] = useState<AspectPresetId>("free");
  const [rect, setRect] = useState<NormRect>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const [dragState, setDragState] = useState<{
    mode: DragMode;
    startX: number;
    startY: number;
    origRect: NormRect;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    previewUrl: string;
    fileName: string;
    width: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (source) URL.revokeObjectURL(source.objectUrl);
    };
  }, [source]);

  useEffect(() => {
    return () => {
      if (result) URL.revokeObjectURL(result.previewUrl);
    };
  }, [result]);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    if (result) {
      URL.revokeObjectURL(result.previewUrl);
      setResult(null);
    }
    if (source) {
      URL.revokeObjectURL(source.objectUrl);
      setSource(null);
    }
    if (!/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name) && !f.type.startsWith("image/")) {
      setError(`"${f.name}" is not a supported image.`);
      return;
    }

    setBusy(true);
    try {
      const { decodeBrowserImageFile } = await import("@/lib/image-browser");
      const decoded = await decodeBrowserImageFile(f);
      setSource(decoded);
      setAspectId("free");
      setRect({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load image.");
    } finally {
      setBusy(false);
    }
  }

  function applyAspectPreset(nextId: AspectPresetId) {
    setAspectId(nextId);
    if (!source) return;
    const preset = ASPECT_PRESETS.find((p) => p.id === nextId);
    if (!preset || !preset.ratio) return;

    // Fit centered box matching desired pixel aspect ratio inside source dimensions
    const srcRatio = source.width / source.height;
    const targetRatio = preset.ratio;
    let normW = 0.75;
    let normH = (normW * srcRatio) / targetRatio;
    if (normH > 0.85) {
      normH = 0.85;
      normW = (normH * targetRatio) / srcRatio;
    }
    setRect({
      x: Math.max(0, (1 - normW) / 2),
      y: Math.max(0, (1 - normH) / 2),
      w: Math.min(1, normW),
      h: Math.min(1, normH),
    });
  }

  function startPointer(mode: DragMode, e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origRect: rect,
    });
  }

  function movePointer(e: React.PointerEvent) {
    if (!dragState || !dragState.mode || !containerRef.current || !source) return;
    const bounds = containerRef.current.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const dx = (e.clientX - dragState.startX) / bounds.width;
    const dy = (e.clientY - dragState.startY) / bounds.height;
    const o = dragState.origRect;
    const presetRatio = ASPECT_PRESETS.find((p) => p.id === aspectId)?.ratio ?? null;
    const srcRatio = source.width / source.height;
    const minSize = 0.06;

    if (dragState.mode === "move") {
      const nx = Math.max(0, Math.min(1 - o.w, o.x + dx));
      const ny = Math.max(0, Math.min(1 - o.h, o.y + dy));
      setRect({ ...o, x: nx, y: ny });
    } else if (dragState.mode === "se") {
      let nw = Math.max(minSize, Math.min(1 - o.x, o.w + dx));
      let nh = presetRatio ? (nw * srcRatio) / presetRatio : Math.max(minSize, Math.min(1 - o.y, o.h + dy));
      if (o.y + nh > 1) {
        nh = 1 - o.y;
        if (presetRatio) nw = (nh * presetRatio) / srcRatio;
      }
      setRect({ x: o.x, y: o.y, w: Math.max(minSize, nw), h: Math.max(minSize, nh) });
    } else if (dragState.mode === "nw") {
      const right = o.x + o.w;
      const bottom = o.y + o.h;
      const nx = Math.max(0, Math.min(right - minSize, o.x + dx));
      let nw = right - nx;
      let nh = presetRatio ? (nw * srcRatio) / presetRatio : Math.max(minSize, bottom - Math.max(0, Math.min(bottom - minSize, o.y + dy)));
      let ny = bottom - nh;
      if (ny < 0) {
        ny = 0;
        nh = bottom;
        if (presetRatio) nw = (nh * presetRatio) / srcRatio;
      }
      setRect({ x: right - nw, y: ny, w: Math.max(minSize, nw), h: Math.max(minSize, nh) });
    }
  }

  function endPointer() {
    setDragState(null);
  }

  async function applyCrop() {
    if (!source) return;
    setError(null);
    if (result) {
      URL.revokeObjectURL(result.previewUrl);
      setResult(null);
    }
    setBusy(true);
    try {
      const { checkWebpEncodeSupport, extensionForMime, processImageWithCanvas } = await import(
        "@/lib/image-browser"
      );
      const cropRect = {
        x: Math.round(rect.x * source.width),
        y: Math.round(rect.y * source.height),
        width: Math.max(1, Math.round(rect.w * source.width)),
        height: Math.max(1, Math.round(rect.h * source.height)),
      };
      const mime: SupportedOutputImageMime =
        source.inspection.format === "PNG"
          ? "image/png"
          : source.inspection.format === "WebP" && checkWebpEncodeSupport()
            ? "image/webp"
            : "image/jpeg";

      const out = await processImageWithCanvas(source, {
        cropRect,
        targetWidth: cropRect.width,
        targetHeight: cropRect.height,
        targetMime: mime,
        quality: 0.92,
      });

      const base = source.fileName.replace(/\.[^.]+$/, "");
      const ext = extensionForMime(out.mime);
      setResult({
        blob: out.blob,
        previewUrl: URL.createObjectURL(out.blob),
        fileName: `${base}-cropped.${ext}`,
        width: out.width,
        height: out.height,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not crop this image.");
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    if (source) URL.revokeObjectURL(source.objectUrl);
    if (result) URL.revokeObjectURL(result.previewUrl);
    setSource(null);
    setResult(null);
    setError(null);
  }

  const cropPxW = source ? Math.max(1, Math.round(rect.w * source.width)) : 0;
  const cropPxH = source ? Math.max(1, Math.round(rect.h * source.height)) : 0;

  return (
    <ToolShell
      category="Images & Media"
      title="Image Cropper"
      intro="Drag and resize an interactive crop box across any image with free crop or locked aspect ratios."
      onReset={resetAll}
      instructions={[
        "Upload a JPG, PNG, or WebP image (up to 35 MB).",
        "Select Free Crop or an aspect ratio preset, then drag the crop area or its corner handles.",
        "Click Crop Image, preview the cropped output, and download.",
      ]}
      limitations={[
        "Crop coordinates snap to nearest whole pixels of the underlying source image.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Image">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            label="Drop a JPG, PNG, or WebP image here or click to browse"
            hint="Max 35 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text="Cropping image..." />
        </Panel>

        {source && (
          <Panel
            title="2. Interactive Crop Area & Aspect Presets"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Crop size: {cropPxW} x {cropPxH} px (Original {source.width}x{source.height})
              </span>
            }
          >
            <div className="mb-4">
              <Label className="mb-2 block">Aspect Ratio Preset</Label>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyAspectPreset(p.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      aspectId === p.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-secondary/35 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-center rounded-xl border border-border bg-secondary/30 p-4">
              <div
                ref={containerRef}
                onPointerMove={movePointer}
                onPointerUp={endPointer}
                onPointerCancel={endPointer}
                className="relative inline-block max-w-full touch-none select-none overflow-hidden rounded"
              >
                <img
                  src={source.objectUrl}
                  alt={source.fileName}
                  draggable={false}
                  className="block max-h-[420px] max-w-full object-contain"
                />
                {/* Crop Selection Overlay */}
                <div
                  onPointerDown={(e) => startPointer("move", e)}
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                    boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.55)",
                  }}
                  className="absolute cursor-move border-2 border-brand"
                >
                  {/* Top-left handle */}
                  <div
                    onPointerDown={(e) => startPointer("nw", e)}
                    aria-label="Resize top-left corner"
                    className="absolute -left-2 -top-2 size-4 cursor-nwse-resize rounded-sm border border-white bg-brand shadow"
                  />
                  {/* Bottom-right handle */}
                  <div
                    onPointerDown={(e) => startPointer("se", e)}
                    aria-label="Resize bottom-right corner"
                    className="absolute -bottom-2 -right-2 size-4 cursor-nwse-resize rounded-sm border border-white bg-brand shadow"
                  />
                </div>
              </div>
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={applyCrop}>
                <Crop /> Crop Image ({cropPxW} x {cropPxH} px)
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Cropped Result">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Cropped cleanly to {result.width} x {result.height} px</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Cropped Size", value: `${result.width} x ${result.height} px`, accent: "brand" },
                { label: "File Size", value: formatFileBytes(result.blob.size), accent: "success" },
                { label: "File Name", value: result.fileName },
              ]}
            />
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={result.previewUrl}
                alt={result.fileName}
                className="max-h-56 rounded-lg border border-border bg-secondary/20 object-contain"
              />
              <Button type="button" onClick={() => downloadBlob(result.blob, result.fileName)}>
                <Download /> Download Cropped Image
              </Button>
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
