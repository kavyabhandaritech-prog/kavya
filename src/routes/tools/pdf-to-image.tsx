import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Archive, Download, FileImage } from "lucide-react";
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
import type { RenderedPdfImageFile } from "@/lib/pdf-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-to-image")({
  head: () => ({
    meta: [
      { title: "PDF to Image (PNG / JPG) — NEXORA" },
      {
        name: "description",
        content: "Convert selected PDF pages into high-resolution PNG or JPG images with individual or ZIP downloads.",
      },
      { property: "og:title", content: "PDF to Image — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfToImagePage,
});

interface RenderedPreviewItem extends RenderedPdfImageFile {
  previewUrl: string;
}

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const DPI_OPTIONS = [
  { label: "72 DPI (Compact Web)", scale: 1.0 },
  { label: "150 DPI (Standard)", scale: 150 / 72 },
  { label: "200 DPI (Crisp Document)", scale: 200 / 72 },
  { label: "300 DPI (High Print)", scale: 300 / 72 },
];

function PdfToImagePage() {
  const [pdfFile, setPdfFile] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [format, setFormat] = useState<"png" | "jpeg">("png");
  const [dpiIndex, setDpiIndex] = useState(1);
  const [pageMode, setPageMode] = useState<"all" | "custom">("all");
  const [rangeInput, setRangeInput] = useState("1");
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<RenderedPreviewItem[]>([]);

  useEffect(() => {
    return () => {
      outputs.forEach((o) => URL.revokeObjectURL(o.previewUrl));
    };
  }, [outputs]);

  function clearOutputs() {
    outputs.forEach((o) => URL.revokeObjectURL(o.previewUrl));
    setOutputs([]);
  }

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    clearOutputs();
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a .pdf file.`);
      return;
    }
    if (f.size === 0 || f.size > MAX_FILE_BYTES) {
      setError(f.size === 0 ? `"${f.name}" is empty.` : `"${f.name}" exceeds 50 MB limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Inspecting PDF...");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { loadPdfSafely } = await import("@/lib/calc/pdf-tools");
      const loaded = await loadPdfSafely(bytes, f.name);
      if (!loaded.ok) {
        setError(loaded.message);
        return;
      }
      setPdfFile({ name: f.name, bytes, pageCount: loaded.pageCount });
      setRangeInput(loaded.pageCount > 1 ? `1-${Math.min(3, loaded.pageCount)}` : "1");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  async function convertPages() {
    if (!pdfFile) return;
    setError(null);
    clearOutputs();
    setBusy(true);
    setProgressPct(5);

    try {
      const { parsePageRanges } = await import("@/lib/calc/pdf-tools");
      const { renderPdfPagesToImages } = await import("@/lib/pdf-browser");

      let pageNumbers: number[];
      if (pageMode === "all") {
        pageNumbers = Array.from({ length: pdfFile.pageCount }, (_, i) => i + 1);
      } else {
        const parsed = parsePageRanges(rangeInput, pdfFile.pageCount);
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        pageNumbers = Array.from(new Set(parsed.flatPages)).map((idx) => idx + 1);
      }

      const dpi = DPI_OPTIONS[dpiIndex] ?? DPI_OPTIONS[1]!;
      const images = await renderPdfPagesToImages(pdfFile.bytes, pdfFile.name, {
        pageNumbers,
        format,
        dpiScale: dpi.scale,
        jpegQuality: 0.92,
        onProgress: (done, total) => {
          setProgressText(`Rendering page ${done} of ${total}...`);
          setProgressPct(total > 0 ? Math.round((done / total) * 100) : null);
        },
      });

      setOutputs(
        images.map((img) => ({
          ...img,
          previewUrl: URL.createObjectURL(new Blob([new Uint8Array(img.bytes)], { type: img.mime })),
        })),
      );
    } catch {
      setError("Could not render PDF pages. Ensure the PDF is valid and unprotected.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  async function downloadZip() {
    if (outputs.length === 0) return;
    setBusy(true);
    setProgressText("Packaging ZIP archive...");
    try {
      const { buildZipFromFiles } = await import("@/lib/pdf-browser");
      const blob = await buildZipFromFiles(outputs.map((o) => ({ name: o.name, bytes: o.bytes })));
      const base = (pdfFile?.name ?? "pages").replace(/\.pdf$/i, "");
      downloadBlob(blob, `${base}-images.zip`);
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    clearOutputs();
    setPdfFile(null);
    setError(null);
    setProgressText("");
    setProgressPct(null);
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF to Image"
      intro="Render selected PDF pages into crisp PNG or JPG images with resolution options and ZIP export."
      onReset={resetAll}
      instructions={[
        "Upload a PDF file (up to 50 MB).",
        "Select PNG or JPG output, resolution (72 to 300 DPI), and all pages or a specific page range.",
        "Click Convert to Images, preview each page, and download individually or as a ZIP.",
      ]}
      limitations={[
        "300 DPI renders large canvases on multi-page PDFs; select specific page ranges on mobile devices for large documents.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 50 MB · Rendered locally via PDF.js"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} percent={progressPct} />
        </Panel>

        {pdfFile && (
          <Panel
            title="2. Output Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfFile.name} · {pdfFile.pageCount} pages
              </span>
            }
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="p2i-format">Image Format</Label>
                <select
                  id="p2i-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as "png" | "jpeg")}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="png">PNG (Lossless sharp text)</option>
                  <option value="jpeg">JPG (Smaller file size)</option>
                </select>
              </div>
              <div>
                <Label htmlFor="p2i-dpi">Resolution</Label>
                <select
                  id="p2i-dpi"
                  value={dpiIndex}
                  onChange={(e) => setDpiIndex(Number(e.target.value))}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {DPI_OPTIONS.map((opt, idx) => (
                    <option key={opt.label} value={idx}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="p2i-pages-mode">Page Selection</Label>
                <select
                  id="p2i-pages-mode"
                  value={pageMode}
                  onChange={(e) => setPageMode(e.target.value as "all" | "custom")}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="all">All pages (1–{pdfFile.pageCount})</option>
                  <option value="custom">Specific page range</option>
                </select>
              </div>
            </div>

            {pageMode === "custom" && (
              <div className="mt-4 max-w-sm">
                <Label htmlFor="p2i-range">Pages (e.g. 1-3, 5)</Label>
                <Input
                  id="p2i-range"
                  value={rangeInput}
                  onChange={(e) => setRangeInput(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
            )}

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={convertPages}>
                <FileImage /> Convert to Images
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {outputs.length > 0 && (
          <Panel
            title={`3. Rendered Images (${outputs.length})`}
            action={
              outputs.length > 1 && (
                <Button type="button" size="sm" onClick={downloadZip}>
                  <Archive /> Download All as ZIP
                </Button>
              )
            }
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {outputs.map((img) => (
                <div key={img.name} className="rounded-xl border border-border bg-secondary/25 p-3">
                  <div className="aspect-[3/4] overflow-hidden rounded-lg border border-border bg-white">
                    <img src={img.previewUrl} alt={img.name} className="h-full w-full object-contain" />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">{img.name}</p>
                      <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {img.width}x{img.height} · {formatFileBytes(img.bytes.byteLength)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        downloadBlob(new Blob([new Uint8Array(img.bytes)], { type: img.mime }), img.name)
                      }
                    >
                      <Download /> Save
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
