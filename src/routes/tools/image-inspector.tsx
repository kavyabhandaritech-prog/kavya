import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FileSearch2 } from "lucide-react";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { DecodedBrowserImage } from "@/lib/image-browser";

export const Route = createFileRoute("/tools/image-inspector")({
  head: () => ({
    meta: [
      { title: "Image Format Inspector — NEXORA" },
      {
        name: "description",
        content: "Inspect image format signature, exact pixel width and height, aspect ratio, file size, and print DPI estimates.",
      },
      { property: "og:title", content: "Image Format Inspector — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageInspectorPage,
});

function ImageInspectorPage() {
  const [source, setSource] = useState<DecodedBrowserImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (source) URL.revokeObjectURL(source.objectUrl);
    };
  }, [source]);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    if (source) {
      URL.revokeObjectURL(source.objectUrl);
      setSource(null);
    }
    setBusy(true);
    try {
      const { decodeBrowserImageFile } = await import("@/lib/image-browser");
      const decoded = await decodeBrowserImageFile(f);
      setSource(decoded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not inspect this file as an image.");
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    if (source) URL.revokeObjectURL(source.objectUrl);
    setSource(null);
    setError(null);
  }

  const widthIn300 = source ? ((source.width / 300) * 25.4).toFixed(1) : "—";
  const heightIn300 = source ? ((source.height / 300) * 25.4).toFixed(1) : "—";
  const widthIn150 = source ? ((source.width / 150) * 25.4).toFixed(1) : "—";
  const heightIn150 = source ? ((source.height / 150) * 25.4).toFixed(1) : "—";

  return (
    <ToolShell
      category="Images & Media"
      title="Image Format Inspector"
      intro="Verify an image's true file format signature, pixel dimensions, aspect ratio, file size, and estimated print size."
      onReset={resetAll}
      instructions={[
        "Drop or select any JPG, PNG, WebP, GIF, or BMP image (up to 35 MB).",
        "Inspect binary signature format, pixel dimensions, simplified aspect ratio, and print-resolution estimates.",
      ]}
      limitations={[
        "Browser file APIs do not preserve camera EXIF DPI tags consistently, so print size estimates show exact physical sizes at standard 150 DPI and 300 DPI print densities.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Image to Inspect">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.gif,.bmp"
            label="Drop an image file here or click to browse"
            hint="Max 35 MB · Inspected locally using binary headers"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text="Inspecting image headers..." />
        </Panel>

        {source && (
          <Panel
            title="2. Inspection Report"
            action={
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
                <FileSearch2 className="size-3.5 text-brand" />
                {source.fileName}
              </span>
            }
          >
            <ResultMetricStrip
              items={[
                { label: "Detected Format", value: source.inspection.format, accent: "brand" },
                { label: "Dimensions", value: `${source.width} x ${source.height} px`, accent: "success" },
                { label: "File Size", value: formatFileBytes(source.originalSizeBytes) },
              ]}
            />

            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <div className="flex items-center justify-center rounded-xl border border-border bg-secondary/30 p-4">
                <img
                  src={source.objectUrl}
                  alt={source.fileName}
                  className="max-h-72 rounded object-contain"
                />
              </div>

              <dl className="divide-y divide-border rounded-xl border border-border bg-secondary/20 text-sm">
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">True Format / MIME</dt>
                  <dd className="font-mono font-medium text-foreground">
                    {source.inspection.format} ({source.inspection.mimeGuess})
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Width x Height</dt>
                  <dd className="font-mono font-medium tabular-nums text-foreground">
                    {source.width} x {source.height} px
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Aspect Ratio</dt>
                  <dd className="font-mono font-medium tabular-nums text-foreground">
                    {source.inspection.aspectRatioLabel}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Exact Bytes</dt>
                  <dd className="font-mono font-medium tabular-nums text-foreground">
                    {source.originalSizeBytes.toLocaleString("en-IN")} bytes ({formatFileBytes(source.originalSizeBytes)})
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Estimated Resolution</dt>
                  <dd className="font-mono font-medium tabular-nums text-foreground">
                    {source.inspection.megapixels ?? "—"} MP ({(source.width * source.height).toLocaleString("en-IN")} px)
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Transparency Support</dt>
                  <dd className="font-medium text-foreground">
                    {source.inspection.hasAlphaHint === true
                      ? "Alpha channel present / supported"
                      : source.inspection.hasAlphaHint === false
                        ? "Opaque (no alpha)"
                        : "Unknown"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Max Crisp Print @ 300 DPI</dt>
                  <dd className="font-mono font-medium tabular-nums text-foreground">
                    {widthIn300} x {heightIn300} mm
                  </dd>
                </div>
                <div className="flex justify-between gap-4 px-4 py-2.5">
                  <dt className="text-muted-foreground">Standard Print @ 150 DPI</dt>
                  <dd className="font-mono font-medium tabular-nums text-foreground">
                    {widthIn150} x {heightIn150} mm
                  </dd>
                </div>
              </dl>
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
