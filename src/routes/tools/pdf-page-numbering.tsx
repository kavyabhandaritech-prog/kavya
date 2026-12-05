import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Download, Hash } from "lucide-react";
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
import type { PageNumberPosition } from "@/lib/calc/pdf-tools";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-page-numbering")({
  head: () => ({
    meta: [
      { title: "PDF Page Numbering — NEXORA" },
      {
        name: "description",
        content: "Insert customizable page numbers onto PDF documents with cover-page exclusion and live preview.",
      },
      { property: "og:title", content: "PDF Page Numbering — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfPageNumberingPage,
});

const MAX_FILE_BYTES = 50 * 1024 * 1024;

function PdfPageNumberingPage() {
  const [pdfFile, setPdfFile] = useState<{
    name: string;
    bytes: Uint8Array;
    pageCount: number;
    previewUrls: string[];
  } | null>(null);
  const [position, setPosition] = useState<PageNumberPosition>("bottom_center");
  const [startNumber, setStartNumber] = useState("1");
  const [fontSize, setFontSize] = useState(11);
  const [format, setFormat] = useState<"numeric" | "page_x" | "x_of_n">("page_x");
  const [excludeFirstPage, setExcludeFirstPage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    numberedPages: number;
    previewUrls: string[];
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
      const { thumbnails } = await renderPdfThumbnails(bytes, f.name, { scale: 0.5, maxPages: 2 });
      setPdfFile({
        name: f.name,
        bytes,
        pageCount: loaded.pageCount,
        previewUrls: thumbnails.map((t) => t.dataUrl),
      });
    } catch {
      setError("Could not read this PDF file.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  async function applyNumbering() {
    if (!pdfFile) return;
    setError(null);
    setResult(null);
    const startNum = Math.max(1, Math.floor(Number(startNumber) || 1));
    setBusy(true);
    setProgressText("Inserting page numbers...");
    try {
      const [{ numberPdfPages }, { renderPdfThumbnails }] = await Promise.all([
        import("@/lib/calc/pdf-tools"),
        import("@/lib/pdf-browser"),
      ]);
      const res = await numberPdfPages(
        pdfFile.bytes,
        { position, startNumber: startNum, fontSize, excludeFirstPage, format },
        pdfFile.name,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { thumbnails } = await renderPdfThumbnails(res.bytes, "numbered.pdf", {
        scale: 0.55,
        maxPages: 2,
      });
      const base = pdfFile.name.replace(/\.pdf$/i, "");
      setResult({
        bytes: res.bytes,
        fileName: `${base}-numbered.pdf`,
        numberedPages: res.numberedPages,
        previewUrls: thumbnails.map((t) => t.dataUrl),
      });
    } catch {
      setError("Could not add page numbers to this PDF.");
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

  const sampleNum = Math.max(1, Math.floor(Number(startNumber) || 1));
  const sampleLabel =
    format === "numeric"
      ? String(sampleNum)
      : format === "page_x"
        ? `Page ${sampleNum}`
        : `${sampleNum} / ${pdfFile?.pageCount ?? sampleNum}`;

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Page Numbering"
      intro="Stamp clean page numbers in any header or footer position with optional cover-page exclusion and live preview."
      onReset={resetAll}
      instructions={[
        "Upload a PDF file (up to 50 MB).",
        "Select corner/center placement, starting number, format style, font size, and whether to skip Page 1.",
        "Click Add Page Numbers, verify the rendered pages, and download.",
      ]}
      limitations={[
        "Numbers are stamped 24 pt from the selected edge; documents with very narrow footers may overlap existing footer text.",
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
            title="2. Numbering Options & Preview"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfFile.name} · {pdfFile.pageCount} pages
              </span>
            }
          >
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="pn-pos">Position</Label>
                    <select
                      id="pn-pos"
                      value={position}
                      onChange={(e) => setPosition(e.target.value as PageNumberPosition)}
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="bottom_center">Bottom Center</option>
                      <option value="bottom_right">Bottom Right</option>
                      <option value="bottom_left">Bottom Left</option>
                      <option value="top_center">Top Center</option>
                      <option value="top_right">Top Right</option>
                      <option value="top_left">Top Left</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="pn-fmt">Number Format</Label>
                    <select
                      id="pn-fmt"
                      value={format}
                      onChange={(e) => setFormat(e.target.value as typeof format)}
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="numeric">1, 2, 3...</option>
                      <option value="page_x">Page 1, Page 2...</option>
                      <option value="x_of_n">1 / N, 2 / N...</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="pn-start">Starting Number</Label>
                    <Input
                      id="pn-start"
                      type="number"
                      min={1}
                      value={startNumber}
                      onChange={(e) => setStartNumber(e.target.value)}
                      className="mt-1 font-mono"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <Label htmlFor="pn-size">Font Size</Label>
                      <span className="font-mono text-xs tabular-nums">{fontSize} pt</span>
                    </div>
                    <input
                      id="pn-size"
                      type="range"
                      min={8}
                      max={24}
                      value={fontSize}
                      onChange={(e) => setFontSize(Number(e.target.value))}
                      className="mt-3 w-full accent-brand"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={excludeFirstPage}
                    onChange={(e) => setExcludeFirstPage(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>Exclude first page (skip numbering on cover page)</span>
                </label>

                <ActionFooterBar>
                  <Button type="button" disabled={busy} onClick={applyNumbering}>
                    <Hash /> Add Page Numbers
                  </Button>
                </ActionFooterBar>
              </div>

              <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-secondary/30 p-4">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  {excludeFirstPage && pdfFile.pageCount > 1
                    ? "Preview (Page 2 — Page 1 excluded)"
                    : "Preview (Page 1)"}
                </p>
                <div className="relative aspect-[3/4] w-52 overflow-hidden rounded-lg border border-border bg-white shadow-xs">
                  {(excludeFirstPage && pdfFile.previewUrls[1] ? pdfFile.previewUrls[1] : pdfFile.previewUrls[0]) && (
                    <img
                      src={
                        excludeFirstPage && pdfFile.previewUrls[1]
                          ? pdfFile.previewUrls[1]
                          : pdfFile.previewUrls[0]
                      }
                      alt="Page numbering mockup"
                      className="h-full w-full object-contain"
                    />
                  )}
                  {(!excludeFirstPage || pdfFile.pageCount > 1) && (
                    <span
                      className={`pointer-events-none absolute font-sans font-medium text-slate-800 ${
                        position.startsWith("top") ? "top-2" : "bottom-2"
                      } ${
                        position.endsWith("left")
                          ? "left-3"
                          : position.endsWith("right")
                            ? "right-3"
                            : "left-1/2 -translate-x-1/2"
                      }`}
                      style={{ fontSize: `${Math.max(8, Math.round(fontSize * 0.72))}px` }}
                    >
                      {sampleLabel}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </Panel>
        )}

        {result && (
          <Panel title="3. Numbered PDF Ready">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Added numbers to {result.numberedPages} pages.</span>
            </div>
            <div className="flex flex-wrap items-start gap-4">
              {result.previewUrls.map((url, idx) => (
                <div key={idx} className="text-center">
                  <img
                    src={url}
                    alt={`Numbered preview ${idx + 1}`}
                    className="aspect-[3/4] w-36 rounded-lg border border-border bg-white object-contain"
                  />
                  <span className="mt-1 block font-mono text-[11px] text-muted-foreground">
                    Page {idx + 1}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-3 font-mono text-xs text-muted-foreground tabular-nums">
              {result.fileName} · {formatFileBytes(result.bytes.byteLength)}
            </p>
            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }),
                    result.fileName,
                  )
                }
              >
                <Download /> Download Numbered PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
