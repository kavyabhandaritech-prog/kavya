import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, RefreshCw } from "lucide-react";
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

export const Route = createFileRoute("/tools/image-format-converter")({
  head: () => ({
    meta: [
      { title: "Image Format Converter (JPG, PNG, WebP) — NEXORA" },
      {
        name: "description",
        content: "Convert between JPG, PNG, and WebP images locally in your browser with quality control and preview.",
      },
      { property: "og:title", content: "Image Format Converter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageFormatConverterPage,
});

function ImageFormatConverterPage() {
  const [source, setSource] = useState<DecodedBrowserImage | null>(null);
  const [targetMime, setTargetMime] = useState<SupportedOutputImageMime>("image/png");
  const [qualityPct, setQualityPct] = useState(90);
  const [webpSupported, setWebpSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    previewUrl: string;
    fileName: string;
    mime: SupportedOutputImageMime;
  } | null>(null);

  useEffect(() => {
    let active = true;
    import("@/lib/image-browser").then(({ checkWebpEncodeSupport }) => {
      if (active) setWebpSupported(checkWebpEncodeSupport());
    });
    return () => {
      active = false;
    };
  }, []);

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
      // Pick sensible contrasting default format automatically
      if (decoded.inspection.format === "PNG") setTargetMime("image/jpeg");
      else if (decoded.inspection.format === "JPEG") setTargetMime("image/png");
      else setTargetMime("image/png");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load image.");
    } finally {
      setBusy(false);
    }
  }

  async function convertFormat() {
    if (!source) return;
    setError(null);
    if (result) {
      URL.revokeObjectURL(result.previewUrl);
      setResult(null);
    }
    if (targetMime === "image/webp" && !webpSupported) {
      setError("WebP encoding is not supported by this browser. Choose PNG or JPG.");
      return;
    }

    setBusy(true);
    try {
      const { extensionForMime, processImageWithCanvas } = await import("@/lib/image-browser");
      const out = await processImageWithCanvas(source, {
        targetMime,
        quality: Math.max(0.2, Math.min(1, qualityPct / 100)),
      });
      const base = source.fileName.replace(/\.[^.]+$/, "");
      const ext = extensionForMime(out.mime);
      setResult({
        blob: out.blob,
        previewUrl: URL.createObjectURL(out.blob),
        fileName: `${base}.${ext}`,
        mime: out.mime,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed.");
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
      title="Image Format Converter"
      intro="Convert images cleanly between JPG, PNG, and WebP inside your browser with transparent background handling for JPG."
      onReset={resetAll}
      instructions={[
        "Upload a JPG, PNG, WebP, GIF, or BMP image (up to 35 MB).",
        "Select target format (JPG, PNG, or WebP) and quality setting if applicable.",
        "Click Convert Format, preview the result, and download.",
      ]}
      limitations={[
        "Converting a transparent PNG or WebP to JPEG automatically fills transparent pixels with a clean white background because JPEG does not support alpha transparency.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Source Image">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp"
            label="Drop a JPG, PNG, or WebP image here or click to browse"
            hint="Max 35 MB · Converted locally in browser Canvas"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text="Converting image format..." />
        </Panel>

        {source && (
          <Panel
            title="2. Target Format Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Detected: {source.inspection.format} · {source.width}x{source.height} px · {formatFileBytes(source.originalSizeBytes)}
              </span>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="ifc-target">Convert To</Label>
                <select
                  id="ifc-target"
                  value={targetMime}
                  onChange={(e) => setTargetMime(e.target.value as SupportedOutputImageMime)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="image/png">PNG (.png — lossless, supports transparency)</option>
                  <option value="image/jpeg">JPG (.jpg — universal photo format)</option>
                  <option value="image/webp" disabled={!webpSupported}>
                    {webpSupported ? "WebP (.webp — compact modern format)" : "WebP (unsupported in this browser)"}
                  </option>
                </select>
              </div>

              {targetMime !== "image/png" && (
                <div>
                  <div className="flex justify-between">
                    <Label htmlFor="ifc-q">Encoding Quality</Label>
                    <span className="font-mono text-xs tabular-nums">{qualityPct}%</span>
                  </div>
                  <input
                    id="ifc-q"
                    type="range"
                    min={20}
                    max={100}
                    value={qualityPct}
                    onChange={(e) => setQualityPct(Number(e.target.value))}
                    className="mt-3 w-full accent-brand"
                  />
                </div>
              )}
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={convertFormat}>
                <RefreshCw /> Convert Image
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Converted Output">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Converted cleanly to {result.fileName}</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Source Format", value: source?.inspection.format ?? "—" },
                { label: "New Format", value: result.mime.replace("image/", "").toUpperCase(), accent: "brand" },
                { label: "Output Size", value: formatFileBytes(result.blob.size), accent: "success" },
              ]}
            />
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={result.previewUrl}
                alt={result.fileName}
                className="max-h-56 rounded-lg border border-border bg-secondary/20 object-contain"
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
