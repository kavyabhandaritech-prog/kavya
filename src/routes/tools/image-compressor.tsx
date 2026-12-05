import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Download, ImageDown, Info } from "lucide-react";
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
import { evaluateCompressionResult, type CompressionEvaluation } from "@/lib/calc/pdf-tools";
import type { DecodedBrowserImage, SupportedOutputImageMime } from "@/lib/image-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/image-compressor")({
  head: () => ({
    meta: [
      { title: "Image Compressor (JPG, PNG, WebP) — NEXORA" },
      {
        name: "description",
        content: "Compress JPG, PNG, and WebP photos in your browser with quality controls, live preview, and size savings metrics.",
      },
      { property: "og:title", content: "Image Compressor — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageCompressorPage,
});

function ImageCompressorPage() {
  const [source, setSource] = useState<DecodedBrowserImage | null>(null);
  const [outputFormat, setOutputFormat] = useState<"same" | SupportedOutputImageMime>("same");
  const [qualityPct, setQualityPct] = useState(75);
  const [maxDimension, setMaxDimension] = useState<number>(0);
  const [webpSupported, setWebpSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    previewUrl: string;
    fileName: string;
    width: number;
    height: number;
    evaluation: CompressionEvaluation;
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
    if (!/\.(jpe?g|png|webp)$/i.test(f.name) && !["image/jpeg", "image/png", "image/webp"].includes(f.type)) {
      setError(`"${f.name}" is not a JPG, PNG, or WebP image.`);
      return;
    }

    setBusy(true);
    try {
      const { decodeBrowserImageFile } = await import("@/lib/image-browser");
      const decoded = await decodeBrowserImageFile(f);
      setSource(decoded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this image.");
    } finally {
      setBusy(false);
    }
  }

  async function compressImage() {
    if (!source) return;
    setError(null);
    if (result) {
      URL.revokeObjectURL(result.previewUrl);
      setResult(null);
    }
    setBusy(true);
    try {
      const { extensionForMime, processImageWithCanvas } = await import("@/lib/image-browser");
      let targetMime: SupportedOutputImageMime;
      if (outputFormat === "same") {
        targetMime =
          source.inspection.format === "PNG"
            ? "image/png"
            : source.inspection.format === "WebP"
              ? webpSupported
                ? "image/webp"
                : "image/jpeg"
              : "image/jpeg";
      } else {
        targetMime = outputFormat;
      }

      let targetWidth = source.width;
      let targetHeight = source.height;
      if (maxDimension > 0 && Math.max(source.width, source.height) > maxDimension) {
        const scale = maxDimension / Math.max(source.width, source.height);
        targetWidth = Math.max(1, Math.round(source.width * scale));
        targetHeight = Math.max(1, Math.round(source.height * scale));
      }

      const out = await processImageWithCanvas(source, {
        targetWidth,
        targetHeight,
        targetMime,
        quality: Math.max(0.15, Math.min(0.95, qualityPct / 100)),
      });

      const base = source.fileName.replace(/\.[^.]+$/, "");
      const ext = extensionForMime(out.mime);
      const previewUrl = URL.createObjectURL(out.blob);
      setResult({
        blob: out.blob,
        previewUrl,
        fileName: `${base}-compressed.${ext}`,
        width: out.width,
        height: out.height,
        evaluation: evaluateCompressionResult(source.originalSizeBytes, out.blob.size, null),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Compression failed.");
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
      title="Image Compressor"
      intro="Compress JPG, PNG, and WebP photos in your browser with quality controls, optional max dimensions, and exact savings metrics."
      onReset={resetAll}
      instructions={[
        "Upload a JPG, PNG, or WebP image (up to 35 MB).",
        "Adjust the compression quality slider and optional dimension limit or output format.",
        "Click Compress Image to compare file sizes and preview visually before downloading.",
      ]}
      limitations={[
        "PNG is a lossless format; quality sliders do not shrink a PNG kept in PNG format unless you also reduce pixel dimensions or convert to JPEG/WebP.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Image">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            label="Drop a JPG, PNG, or WebP image here or click to browse"
            hint="Max 35 MB · Processed locally on your device"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text="Processing image locally..." />
        </Panel>

        {source && (
          <Panel
            title="2. Preview & Compression Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {source.fileName} · {source.width}x{source.height} px · {formatFileBytes(source.originalSizeBytes)}
              </span>
            }
          >
            <div className="grid gap-6 md:grid-cols-2">
              <div className="flex items-center justify-center rounded-xl border border-border bg-secondary/30 p-4">
                <img
                  src={source.objectUrl}
                  alt={source.fileName}
                  className="max-h-64 rounded object-contain"
                />
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex justify-between">
                    <Label htmlFor="ic-quality">Compression Quality</Label>
                    <span className="font-mono text-xs font-semibold tabular-nums">{qualityPct}%</span>
                  </div>
                  <input
                    id="ic-quality"
                    type="range"
                    min={15}
                    max={95}
                    value={qualityPct}
                    onChange={(e) => setQualityPct(Number(e.target.value))}
                    className="mt-2 w-full accent-brand"
                  />
                </div>

                <div>
                  <Label htmlFor="ic-fmt">Output Format</Label>
                  <select
                    id="ic-fmt"
                    value={outputFormat}
                    onChange={(e) => setOutputFormat(e.target.value as typeof outputFormat)}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="same">Keep Original ({source.inspection.format})</option>
                    <option value="image/jpeg">JPEG (.jpg — smallest for photos)</option>
                    {webpSupported && <option value="image/webp">WebP (.webp — modern smaller web size)</option>}
                    <option value="image/png">PNG (.png — lossless)</option>
                  </select>
                </div>

                <div>
                  <Label htmlFor="ic-max">Max Width / Height</Label>
                  <select
                    id="ic-max"
                    value={maxDimension}
                    onChange={(e) => setMaxDimension(Number(e.target.value))}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value={0}>Keep Original ({source.width}x{source.height} px)</option>
                    <option value={1920}>Cap longest side at 1920 px</option>
                    <option value={1280}>Cap longest side at 1280 px</option>
                    <option value={800}>Cap longest side at 800 px</option>
                  </select>
                </div>

                <ActionFooterBar>
                  <Button type="button" disabled={busy} onClick={compressImage}>
                    <ImageDown /> Compress Image
                  </Button>
                </ActionFooterBar>
              </div>
            </div>
          </Panel>
        )}

        {result && (
          <Panel title="3. Compressed Result">
            <ResultMetricStrip
              items={[
                { label: "Original Size", value: formatFileBytes(result.evaluation.originalBytes) },
                {
                  label: "Output Size",
                  value: formatFileBytes(result.evaluation.compressedBytes),
                  accent: result.evaluation.shrank ? "success" : "warning",
                },
                {
                  label: "Reduction",
                  value: result.evaluation.shrank ? `${result.evaluation.savedPercent}% saved` : "No reduction",
                  accent: result.evaluation.shrank ? "brand" : "warning",
                },
              ]}
            />

            <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5 text-xs text-muted-foreground">
              {result.evaluation.shrank ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
              )}
              <span>
                {result.evaluation.shrank
                  ? `${result.evaluation.honestSummary} Dimensions: ${result.width}x${result.height} px.`
                  : "Output did not shrink under these settings. For PNG images, switch Output Format to JPEG or WebP or cap dimensions for strong savings."}
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              <img
                src={result.previewUrl}
                alt="Compressed output preview"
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
