import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Download, Stamp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { WatermarkPosition } from "@/lib/calc/pdf-tools";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-watermark")({
  head: () => ({
    meta: [
      { title: "PDF Watermark — NEXORA" },
      {
        name: "description",
        content: "Add custom text watermarks across PDF pages with font size, opacity, position, and live preview.",
      },
      { property: "og:title", content: "PDF Watermark — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfWatermarkPage,
});

const MAX_FILE_BYTES = 50 * 1024 * 1024;

function PdfWatermarkPage() {
  const [pdfFile, setPdfFile] = useState<{
    name: string;
    bytes: Uint8Array;
    pageCount: number;
    previewUrl: string | undefined;
  } | null>(null);
  const [text, setText] = useState("CONFIDENTIAL");
  const [fontSize, setFontSize] = useState(44);
  const [opacityPct, setOpacityPct] = useState(30);
  const [position, setPosition] = useState<WatermarkPosition>("center_diagonal");
  const [color, setColor] = useState<"slate" | "blue" | "red">("slate");
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    previewUrl: string | undefined;
  } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setResult(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a .pdf file.`);
      return;
    }
    if (f.size === 0 || f.size > MAX_FILE_BYTES) {
      setError(f.size === 0 ? `"${f.name}" is empty.` : `"${f.name}" exceeds 50 MB limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Loading PDF preview...");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const [{ loadPdfSafely }, { renderPdfThumbnails }] = await Promise.all([
        import("@/lib/calc/pdf-tools"),
        import("@/lib/pdf-browser"),
      ]);
      const loaded = await loadPdfSafely(bytes, f.name);
      if (!loaded.ok) {
        setError(loaded.message);
        return;
      }
      const { thumbnails } = await renderPdfThumbnails(bytes, f.name, { scale: 0.6, maxPages: 1 });
      setPdfFile({
        name: f.name,
        bytes,
        pageCount: loaded.pageCount,
        previewUrl: thumbnails[0]?.dataUrl,
      });
    } catch {
      setError("Could not read this PDF file.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  async function applyWatermark() {
    if (!pdfFile) return;
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText("Applying watermark to all pages...");
    try {
      const [{ watermarkPdf }, { renderPdfThumbnails }] = await Promise.all([
        import("@/lib/calc/pdf-tools"),
        import("@/lib/pdf-browser"),
      ]);
      const res = await watermarkPdf(
        pdfFile.bytes,
        { text, fontSize, opacity: opacityPct / 100, position, color },
        pdfFile.name,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { thumbnails } = await renderPdfThumbnails(res.bytes, "watermarked.pdf", {
        scale: 0.65,
        maxPages: 1,
      });
      const base = pdfFile.name.replace(/\.pdf$/i, "");
      setResult({
        bytes: res.bytes,
        fileName: `${base}-watermarked.pdf`,
        previewUrl: thumbnails[0]?.dataUrl,
      });
    } catch {
      setError("Failed to apply watermark to this PDF.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    setPdfFile(null);
    setResult(null);
    setError(null);
    setProgressText("");
  }

  const overlayColor =
    color === "red" ? "text-red-600" : color === "blue" ? "text-blue-600" : "text-slate-600";

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Watermark"
      intro="Stamp customizable text watermarks onto every page of a PDF with live preview before exporting."
      onReset={resetAll}
      instructions={[
        "Upload a PDF file (up to 50 MB).",
        "Customize watermark text, font size, opacity, color, and placement.",
        "Preview placement, click Apply Watermark, verify Page 1 output, and download.",
      ]}
      limitations={[
        "Uses standard Helvetica bold characters (ASCII / Latin-1); unsupported symbols are normalized to spaces.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 50 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} />
        </Panel>

        {pdfFile && (
          <Panel
            title="2. Watermark Settings & Live Placement Preview"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfFile.name} · {pdfFile.pageCount} pages
              </span>
            }
          >
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <Label htmlFor="wm-text">Watermark Text</Label>
                  <Input
                    id="wm-text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="CONFIDENTIAL"
                    className="mt-1"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="wm-pos">Position</Label>
                    <select
                      id="wm-pos"
                      value={position}
                      onChange={(e) => setPosition(e.target.value as WatermarkPosition)}
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="center_diagonal">Center Diagonal (45°)</option>
                      <option value="tiled">Tiled Across Page</option>
                      <option value="top_left">Top Left</option>
                      <option value="top_right">Top Right</option>
                      <option value="bottom_left">Bottom Left</option>
                      <option value="bottom_right">Bottom Right</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="wm-color">Color</Label>
                    <select
                      id="wm-color"
                      value={color}
                      onChange={(e) => setColor(e.target.value as typeof color)}
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="slate">Neutral Slate</option>
                      <option value="blue">Electric Blue</option>
                      <option value="red">Stamp Red</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between">
                    <Label htmlFor="wm-size">Font Size</Label>
                    <span className="font-mono text-xs tabular-nums">{fontSize} pt</span>
                  </div>
                  <input
                    id="wm-size"
                    type="range"
                    min={12}
                    max={96}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="mt-1.5 w-full accent-brand"
                  />
                </div>

                <div>
                  <div className="flex justify-between">
                    <Label htmlFor="wm-opacity">Opacity</Label>
                    <span className="font-mono text-xs tabular-nums">{opacityPct}%</span>
                  </div>
                  <input
                    id="wm-opacity"
                    type="range"
                    min={10}
                    max={95}
                    value={opacityPct}
                    onChange={(e) => setOpacityPct(Number(e.target.value))}
                    className="mt-1.5 w-full accent-brand"
                  />
                </div>

                <ActionFooterBar>
                  <Button type="button" disabled={busy || !text.trim()} onClick={applyWatermark}>
                    <Stamp /> Apply Watermark
                  </Button>
                </ActionFooterBar>
              </div>

              <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-secondary/30 p-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Live Page 1 Mockup</p>
                <div className="relative aspect-[3/4] w-56 overflow-hidden rounded-lg border border-border bg-white shadow-xs">
                  {pdfFile.previewUrl && (
                    <img
                      src={pdfFile.previewUrl}
                      alt="Page 1 base"
                      className="h-full w-full object-contain"
                    />
                  )}
                  <div
                    className={`pointer-events-none absolute inset-0 flex p-4 font-bold tracking-wide select-none ${overlayColor} ${
                      position === "center_diagonal"
                        ? "items-center justify-center"
                        : position === "top_left"
                          ? "items-start justify-start"
                          : position === "top_right"
                            ? "items-start justify-end"
                            : position === "bottom_left"
                              ? "items-end justify-start"
                              : position === "bottom_right"
                                ? "items-end justify-end"
                                : "items-center justify-center"
                    }`}
                    style={{ opacity: opacityPct / 100 }}
                  >
                    <span
                      style={{
                        fontSize: `${Math.max(10, Math.round(fontSize * 0.36))}px`,
                        transform:
                          position === "center_diagonal"
                            ? "rotate(-45deg)"
                            : position === "tiled"
                              ? "rotate(-35deg)"
                              : undefined,
                      }}
                    >
                      {text || "WATERMARK"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Panel>
        )}

        {result && (
          <Panel title="3. Watermarked PDF Result">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              {result.previewUrl && (
                <img
                  src={result.previewUrl}
                  alt="Watermarked page 1 preview"
                  className="aspect-[3/4] w-40 rounded-lg border border-border bg-white object-contain"
                />
              )}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-success">
                  <CheckCircle2 className="size-4" />
                  <span>Watermark stamped across all {pdfFile?.pageCount} pages.</span>
                </div>
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  {result.fileName} · {formatFileBytes(result.bytes.byteLength)}
                </p>
                <Button
                  type="button"
                  onClick={() =>
                    downloadBlob(
                      new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }),
                      result.fileName,
                    )
                  }
                >
                  <Download /> Download Watermarked PDF
                </Button>
              </div>
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
