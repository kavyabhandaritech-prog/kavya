import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, Scaling } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { computeResizedDimensions } from "@/lib/calc/image-tools";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { DecodedBrowserImage, SupportedOutputImageMime } from "@/lib/image-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/image-resizer")({
  head: () => ({
    meta: [
      { title: "Image Resizer — NEXORA" },
      {
        name: "description",
        content: "Resize JPG, PNG, and WebP images by exact pixel dimensions with aspect-ratio lock and common presets.",
      },
      { property: "og:title", content: "Image Resizer — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageResizerPage,
});

const PRESETS = [
  { label: "Square 1080 x 1080", w: 1080, h: 1080 },
  { label: "HD 1280 x 720", w: 1280, h: 720 },
  { label: "Full HD 1920 x 1080", w: 1920, h: 1080 },
  { label: "Portrait 600 x 600", w: 600, h: 600 },
  { label: "Signature 300 x 100", w: 300, h: 100 },
];

function ImageResizerPage() {
  const [source, setSource] = useState<DecodedBrowserImage | null>(null);
  const [widthPx, setWidthPx] = useState(800);
  const [heightPx, setHeightPx] = useState(600);
  const [lockAspect, setLockAspect] = useState(true);
  const [outputMime, setOutputMime] = useState<"same" | SupportedOutputImageMime>("same");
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
      setError(`"${f.name}" is not a supported image file.`);
      return;
    }

    setBusy(true);
    try {
      const { decodeBrowserImageFile } = await import("@/lib/image-browser");
      const decoded = await decodeBrowserImageFile(f);
      setSource(decoded);
      setWidthPx(decoded.width);
      setHeightPx(decoded.height);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this image.");
    } finally {
      setBusy(false);
    }
  }

  function handleAxisChange(axis: "width" | "height", rawVal: string) {
    const num = Number(rawVal);
    if (!source || !Number.isFinite(num) || num <= 0) {
      if (axis === "width") setWidthPx(Math.max(0, Math.round(num || 0)));
      else setHeightPx(Math.max(0, Math.round(num || 0)));
      return;
    }
    const next = computeResizedDimensions(source.width, source.height, axis, num, lockAspect);
    setWidthPx(next.width);
    setHeightPx(next.height);
  }

  async function runResize() {
    if (!source) return;
    if (widthPx < 1 || heightPx < 1 || widthPx > 12000 || heightPx > 12000) {
      setError("Enter target dimensions between 1 px and 12,000 px.");
      return;
    }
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
      let mime: SupportedOutputImageMime;
      if (outputMime === "same") {
        mime =
          source.inspection.format === "PNG"
            ? "image/png"
            : source.inspection.format === "WebP" && checkWebpEncodeSupport()
              ? "image/webp"
              : "image/jpeg";
      } else {
        mime = outputMime;
      }

      const out = await processImageWithCanvas(source, {
        targetWidth: widthPx,
        targetHeight: heightPx,
        targetMime: mime,
        quality: 0.92,
      });
      const base = source.fileName.replace(/\.[^.]+$/, "");
      const ext = extensionForMime(out.mime);
      setResult({
        blob: out.blob,
        previewUrl: URL.createObjectURL(out.blob),
        fileName: `${base}-${out.width}x${out.height}.${ext}`,
        width: out.width,
        height: out.height,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Resize failed.");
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

  return (
    <ToolShell
      category="Images & Media"
      title="Image Resizer"
      intro="Resize JPG, PNG, and WebP images to exact pixel widths and heights with aspect-ratio lock and quick presets."
      onReset={resetAll}
      instructions={[
        "Upload an image (up to 35 MB).",
        "Enter custom pixel dimensions, toggle Lock Aspect Ratio, or pick a common preset size.",
        "Click Resize Image, verify the result preview and size, and download.",
      ]}
      limitations={[
        "Enlarging small low-resolution images beyond original dimensions softens sharpness.",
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
          <ProcessingStatusBar busy={busy} text="Resizing image..." />
        </Panel>

        {source && (
          <Panel
            title="2. Dimensions & Presets"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Original: {source.width} x {source.height} px · {formatFileBytes(source.originalSizeBytes)}
              </span>
            }
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="ir-w">Width (px)</Label>
                <Input
                  id="ir-w"
                  type="number"
                  min={1}
                  max={12000}
                  value={widthPx}
                  onChange={(e) => handleAxisChange("width", e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="ir-h">Height (px)</Label>
                <Input
                  id="ir-h"
                  type="number"
                  min={1}
                  max={12000}
                  value={heightPx}
                  onChange={(e) => handleAxisChange("height", e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="ir-fmt">Output Format</Label>
                <select
                  id="ir-fmt"
                  value={outputMime}
                  onChange={(e) => setOutputMime(e.target.value as typeof outputMime)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="same">Keep Original ({source.inspection.format})</option>
                  <option value="image/jpeg">JPEG (.jpg)</option>
                  <option value="image/png">PNG (.png)</option>
                  <option value="image/webp">WebP (.webp)</option>
                </select>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={lockAspect}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setLockAspect(checked);
                    if (checked && source) {
                      const next = computeResizedDimensions(source.width, source.height, "width", widthPx, true);
                      setHeightPx(next.height);
                    }
                  }}
                  className="size-4 accent-brand"
                />
                <span>Maintain original aspect ratio</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setWidthPx(source.width);
                  setHeightPx(source.height);
                }}
                className="text-xs font-medium text-brand hover:underline"
              >
                Reset to {source.width} x {source.height}
              </button>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Quick Presets (switches off aspect lock when fixed):</p>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <Button
                    key={p.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setLockAspect(false);
                      setWidthPx(p.w);
                      setHeightPx(p.h);
                    }}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={runResize}>
                <Scaling /> Resize Image
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Resized Image Preview">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Resized to {result.width} x {result.height} px</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Dimensions", value: `${result.width} x ${result.height} px`, accent: "brand" },
                { label: "Output Size", value: formatFileBytes(result.blob.size), accent: "success" },
                { label: "Original Size", value: formatFileBytes(source?.originalSizeBytes ?? result.blob.size) },
              ]}
            />
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={result.previewUrl}
                alt={result.fileName}
                className="max-h-56 rounded-lg border border-border bg-secondary/25 object-contain"
              />
              <Button type="button" onClick={() => downloadBlob(result.blob, result.fileName)}>
                <Download /> Download {result.fileName}
              </Button>
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
