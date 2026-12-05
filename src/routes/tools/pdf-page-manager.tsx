import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  GripVertical,
  RotateCcw,
  RotateCw,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-page-manager")({
  head: () => ({
    meta: [
      { title: "PDF Page Manager — NEXORA" },
      {
        name: "description",
        content: "View PDF thumbnails, select pages, drag-and-drop to reorder, rotate, or delete pages locally.",
      },
      { property: "og:title", content: "PDF Page Manager — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfPageManagerPage,
});

interface ManagedPage {
  id: string;
  originalIndex: number;
  pageNumber: number;
  rotateDeltaDeg: 0 | 90 | 180 | 270;
  thumbUrl: string | undefined;
  selected: boolean;
}

const MAX_FILE_BYTES = 60 * 1024 * 1024;

function PdfPageManagerPage() {
  const [sourcePdf, setSourcePdf] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [pages, setPages] = useState<ManagedPage[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exported, setExported] = useState<{ bytes: Uint8Array; pageCount: number; fileName: string } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setExported(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a .pdf file.`);
      return;
    }
    if (f.size === 0 || f.size > MAX_FILE_BYTES) {
      setError(f.size === 0 ? `"${f.name}" is empty.` : `"${f.name}" exceeds 60 MB limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Loading pages and rendering thumbnails...");
    setProgressPct(10);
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

      const { thumbnails } = await renderPdfThumbnails(bytes, f.name, {
        scale: 0.36,
        maxPages: 80,
        onProgress: (done, total) => setProgressPct(total > 0 ? Math.round((done / total) * 100) : null),
      });
      const map = new Map(thumbnails.map((t) => [t.pageNumber, t.dataUrl]));

      setSourcePdf({ name: f.name, bytes, pageCount: loaded.pageCount });
      setPages(
        Array.from({ length: loaded.pageCount }, (_, i) => ({
          id: `pg-${i + 1}-${Date.now()}`,
          originalIndex: i,
          pageNumber: i + 1,
          rotateDeltaDeg: 0,
          thumbUrl: map.get(i + 1),
          selected: false,
        })),
      );
    } catch {
      setError("Could not read this PDF file.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  function movePage(from: number, to: number) {
    if (to < 0 || to >= pages.length || from === to) return;
    setExported(null);
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      if (item) copy.splice(to, 0, item);
      return copy;
    });
  }

  function rotatePage(idx: number, delta: 90 | -90) {
    setExported(null);
    setPages((prev) =>
      prev.map((p, i) =>
        i === idx ? { ...p, rotateDeltaDeg: (((p.rotateDeltaDeg + delta + 360) % 360) as 0 | 90 | 180 | 270) } : p,
      ),
    );
  }

  function rotateSelected(delta: 90 | -90) {
    setExported(null);
    setPages((prev) =>
      prev.map((p) =>
        p.selected
          ? { ...p, rotateDeltaDeg: (((p.rotateDeltaDeg + delta + 360) % 360) as 0 | 90 | 180 | 270) }
          : p,
      ),
    );
  }

  function deleteSelected() {
    setExported(null);
    const remaining = pages.filter((p) => !p.selected);
    if (remaining.length === 0) {
      setError("At least one page must remain in the PDF.");
      return;
    }
    setError(null);
    setPages(remaining);
  }

  async function buildOutputPdf() {
    if (!sourcePdf) return;
    setError(null);
    setBusy(true);
    setProgressText("Building reordered PDF...");
    try {
      const { reorderAndRotatePdf } = await import("@/lib/calc/pdf-tools");
      const res = await reorderAndRotatePdf(
        sourcePdf.bytes,
        pages.map((p) => ({ originalIndex: p.originalIndex, rotateDeltaDeg: p.rotateDeltaDeg })),
        sourcePdf.name,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const base = sourcePdf.name.replace(/\.pdf$/i, "");
      setExported({
        bytes: res.bytes,
        pageCount: res.pageCount,
        fileName: `${base}-managed.pdf`,
      });
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    setSourcePdf(null);
    setPages([]);
    setExported(null);
    setError(null);
    setProgressText("");
    setProgressPct(null);
  }

  const selectedCount = pages.filter((p) => p.selected).length;

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Page Manager"
      intro="Select pages, drag and drop thumbnails to reorder, rotate pages individually or in batch, and delete unwanted pages."
      onReset={resetAll}
      instructions={[
        "Upload a PDF file to render page thumbnails locally.",
        "Drag thumbnails or use Left/Right arrows to reorder pages, rotate clockwise/counterclockwise, or check pages to batch-rotate or delete.",
        "Click Build Modified PDF and download your updated file.",
      ]}
      limitations={[
        "Thumbnails render up to the first 80 pages in the browser grid; pages beyond 80 remain in sequence unless deleted.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 60 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} percent={progressPct} />
        </Panel>

        {sourcePdf && pages.length > 0 && (
          <Panel
            title={`2. Manage Pages (${pages.length} remaining of ${sourcePdf.pageCount})`}
            action={
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={selectedCount === 0}
                  onClick={() => rotateSelected(-90)}
                >
                  <RotateCcw /> Rotate Left ({selectedCount})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={selectedCount === 0}
                  onClick={() => rotateSelected(90)}
                >
                  <RotateCw /> Rotate Right ({selectedCount})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={selectedCount === 0}
                  onClick={deleteSelected}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 /> Delete Selected
                </Button>
              </div>
            }
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {pages.map((pg, idx) => (
                <div
                  key={pg.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) movePage(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className={`flex flex-col rounded-xl border p-2.5 transition-colors ${
                    pg.selected ? "border-brand bg-brand-soft/45" : "border-border bg-secondary/25"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-1 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono font-medium">
                      <input
                        type="checkbox"
                        checked={pg.selected}
                        onChange={() =>
                          setPages((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, selected: !item.selected } : item)),
                          )
                        }
                        className="size-3.5 accent-brand"
                      />
                      <span>P.{pg.pageNumber}</span>
                    </label>
                    <GripVertical className="size-3.5 cursor-grab text-muted-foreground" />
                  </div>

                  <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-md bg-white p-1">
                    {pg.thumbUrl ? (
                      <img
                        src={pg.thumbUrl}
                        alt={`Page ${pg.pageNumber}`}
                        className="max-h-full max-w-full object-contain transition-transform"
                        style={{ transform: `rotate(${pg.rotateDeltaDeg}deg)` }}
                      />
                    ) : (
                      <span className="font-mono text-xs text-slate-500">Page {pg.pageNumber}</span>
                    )}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, idx - 1)}
                      aria-label="Move page earlier"
                    >
                      <ArrowLeft className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      onClick={() => rotatePage(idx, 90)}
                      aria-label="Rotate page 90 degrees"
                    >
                      <RotateCw className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7 text-destructive hover:text-destructive"
                      disabled={pages.length <= 1}
                      onClick={() => {
                        setExported(null);
                        setPages((prev) => prev.filter((_, i) => i !== idx));
                      }}
                      aria-label="Delete page"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      disabled={idx === pages.length - 1}
                      onClick={() => movePage(idx, idx + 1)}
                      aria-label="Move page later"
                    >
                      <ArrowRight className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={buildOutputPdf}>
                Build Modified PDF ({pages.length} pages)
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {exported && (
          <Panel title="3. Ready to Download">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Updated PDF prepared: {exported.fileName}</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Final Pages", value: String(exported.pageCount), accent: "brand" },
                { label: "Output Size", value: formatFileBytes(exported.bytes.byteLength), accent: "success" },
                { label: "Original Pages", value: String(sourcePdf?.pageCount ?? exported.pageCount) },
              ]}
            />
            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(exported.bytes)], { type: "application/pdf" }),
                    exported.fileName,
                  )
                }
              >
                <Download /> Download Modified PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
