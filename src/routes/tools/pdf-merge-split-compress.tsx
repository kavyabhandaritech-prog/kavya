import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Download,
  FilePlus2,
  Files,
  Minimize2,
  RotateCcw,
  RotateCw,
  Scissors,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  buildFixedSplitRanges,
  compressPdfLossless,
  createSampleMultiPagePdf,
  formatFileBytes,
  loadPdfSafely,
  mergePdfBuffers,
  parsePageRanges,
  reorderAndRotatePdf,
  splitOrExtractPdf,
  type CompressionEvaluation,
} from "@/lib/calc/pdf-tools";
import {
  PdfAccessError,
  buildZipFromFiles,
  compressPdfRasterized,
  renderPdfThumbnails,
  type RenderedPdfThumbnail,
} from "@/lib/pdf-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-merge-split-compress")({
  head: () => ({
    meta: [
      { title: "PDF Merge, Split and Compress — NEXORA" },
      {
        name: "description",
        content:
          "Merge and reorder PDFs, split or extract page ranges, rotate pages with previews, and compress PDFs locally in your browser.",
      },
      { property: "og:title", content: "PDF Merge, Split and Compress — NEXORA" },
      {
        property: "og:description",
        content: "100% browser-side PDF processing centre: merge, split, extract, rotate, reorder and compress client documents safely.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PdfCentrePage,
});

type PdfMode = "merge" | "split" | "organize" | "compress";
type SplitStrategy = "extract_single" | "ranges_multi" | "fixed_every";
type CompressTier = "lossless" | "balanced" | "high";

interface QueuedMergePdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
}

interface ActiveSinglePdf {
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  thumbnails: RenderedPdfThumbnail[];
}

interface OrganizePageItem {
  id: string;
  originalIndex: number; // 0-indexed
  pageNumber: number; // 1-indexed
  rotateDeltaDeg: 0 | 90 | 180 | 270;
  thumbUrl: string | undefined;
}

const MAX_SINGLE_PDF_BYTES = 60 * 1024 * 1024;

function PdfCentrePage() {
  const [mode, setMode] = useState<PdfMode>("merge");
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Merge state
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const [mergeQueue, setMergeQueue] = useState<QueuedMergePdf[]>([]);

  // Single PDF state shared across Split / Organize / Compress
  const singleInputRef = useRef<HTMLInputElement>(null);
  const [singlePdf, setSinglePdf] = useState<ActiveSinglePdf | null>(null);

  // Split & Extract state
  const [splitStrategy, setSplitStrategy] = useState<SplitStrategy>("extract_single");
  const [rangeInput, setRangeInput] = useState("1-2");
  const [fixedPagesPerSplit, setFixedPagesPerSplit] = useState("1");
  const [selectedPageNums, setSelectedPageNums] = useState<number[]>([]);
  const [splitOutputs, setSplitOutputs] = useState<{ name: string; bytes: Uint8Array; pageCount: number }[]>([]);

  // Rotate & Reorder state
  const [orgPages, setOrgPages] = useState<OrganizePageItem[]>([]);

  // Compress state
  const [compressTier, setCompressTier] = useState<CompressTier>("balanced");
  const [jpegQualityPct, setJpegQualityPct] = useState(72);
  const [targetSizeKbInput, setTargetSizeKbInput] = useState("");
  const [compressedResult, setCompressedResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    evaluation: CompressionEvaluation;
  } | null>(null);

  async function addMergeFiles(files: FileList | File[]) {
    setError(null);
    setBusy(true);
    try {
      const additions: QueuedMergePdf[] = [];
      for (const f of Array.from(files)) {
        if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
          setError(`Skipped "${f.name}" — only .pdf files are supported.`);
          continue;
        }
        if (f.size > MAX_SINGLE_PDF_BYTES) {
          setError(`"${f.name}" exceeds the 60 MB browser safety limit.`);
          continue;
        }
        const bytes = new Uint8Array(await f.arrayBuffer());
        const loaded = await loadPdfSafely(bytes, f.name);
        if (!loaded.ok) {
          setError(loaded.message);
          continue;
        }
        additions.push({
          id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: f.name,
          bytes,
          pageCount: loaded.pageCount,
        });
      }
      if (additions.length > 0) {
        setMergeQueue((prev) => [...prev, ...additions]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function loadSampleMergeFiles() {
    setError(null);
    setBusy(true);
    try {
      const a = await createSampleMultiPagePdf("Part A - Financial Statements", 2);
      const b = await createSampleMultiPagePdf("Part B - Audit Notes", 3);
      setMergeQueue([
        { id: `sample-a-${Date.now()}`, name: "part-a-financials.pdf", bytes: a, pageCount: 2 },
        { id: `sample-b-${Date.now()}`, name: "part-b-audit-notes.pdf", bytes: b, pageCount: 3 },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function moveMergeItem(index: number, dir: -1 | 1) {
    setMergeQueue((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index]!;
      copy[index] = copy[target]!;
      copy[target] = temp;
      return copy;
    });
  }

  async function runMerge() {
    setError(null);
    setBusy(true);
    setProgressText("Merging PDFs in browser...");
    try {
      const res = await mergePdfBuffers(mergeQueue.map((q) => ({ name: q.name, bytes: q.bytes })));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      downloadBlob(new Blob([new Uint8Array(res.bytes)], { type: "application/pdf" }), "merged-document.pdf");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  async function loadSinglePdfBytes(name: string, bytes: Uint8Array) {
    setError(null);
    setSplitOutputs([]);
    setCompressedResult(null);
    setBusy(true);
    setProgressText("Inspecting PDF & rendering previews...");
    setProgressPct(5);
    try {
      const loaded = await loadPdfSafely(bytes, name);
      if (!loaded.ok) {
        setError(loaded.message);
        return;
      }
      const rendered = await renderPdfThumbnails(bytes, name, {
        scale: 0.35,
        maxPages: 60,
        onProgress: (done, total) => {
          setProgressText(`Rendering page preview ${done} of ${total}...`);
          setProgressPct(total > 0 ? Math.round((done / total) * 100) : null);
        },
      });

      const thumbMap = new Map<number, string>();
      for (const t of rendered.thumbnails) thumbMap.set(t.pageNumber, t.dataUrl);

      setSinglePdf({
        name,
        bytes,
        pageCount: loaded.pageCount,
        thumbnails: rendered.thumbnails,
      });
      setRangeInput(loaded.pageCount >= 2 ? "1-2" : "1");
      setSelectedPageNums(loaded.pageCount >= 1 ? [1] : []);
      setOrgPages(
        Array.from({ length: loaded.pageCount }, (_, i) => ({
          id: `org-${i + 1}`,
          originalIndex: i,
          pageNumber: i + 1,
          rotateDeltaDeg: 0,
          thumbUrl: thumbMap.get(i + 1),
        })),
      );
    } catch (err) {
      if (err instanceof PdfAccessError) setError(err.message);
      else setError(`Could not open "${name}". Verify it is an uncorrupted PDF.`);
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  async function handleSingleFileUpload(f: File) {
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a PDF file.`);
      return;
    }
    if (f.size > MAX_SINGLE_PDF_BYTES) {
      setError(`"${f.name}" exceeds the 60 MB browser safety limit.`);
      return;
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    await loadSinglePdfBytes(f.name, bytes);
  }

  async function loadSampleSinglePdf() {
    const sample = await createSampleMultiPagePdf("GST Working File", 4);
    await loadSinglePdfBytes("sample-gst-working-file.pdf", sample);
  }

  function toggleSplitPage(pageNum: number) {
    setSelectedPageNums((prev) => {
      const next = prev.includes(pageNum) ? prev.filter((p) => p !== pageNum) : [...prev, pageNum].sort((a, b) => a - b);
      setRangeInput(next.join(", "));
      return next;
    });
  }

  async function runSplitOrExtract() {
    if (!singlePdf) return;
    setError(null);
    setSplitOutputs([]);
    setBusy(true);
    try {
      let groups: number[][] = [];
      if (splitStrategy === "fixed_every") {
        const n = Number(fixedPagesPerSplit);
        if (!Number.isInteger(n) || n < 1) {
          setError("Pages per split must be a whole number of at least 1.");
          return;
        }
        groups = buildFixedSplitRanges(singlePdf.pageCount, n);
      } else {
        const parsed = parsePageRanges(rangeInput, singlePdf.pageCount, {
          splitOnCommaAsSeparateFiles: splitStrategy === "ranges_multi" && !rangeInput.includes(";"),
        });
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        groups =
          splitStrategy === "extract_single" ? [parsed.flatPages] : parsed.groups;
      }

      const res = await splitOrExtractPdf(singlePdf.bytes, groups, singlePdf.name);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.files.length === 1) {
        const only = res.files[0]!;
        downloadBlob(new Blob([new Uint8Array(only.bytes)], { type: "application/pdf" }), only.name);
      }
      setSplitOutputs(res.files);
    } finally {
      setBusy(false);
    }
  }

  async function downloadSplitZip() {
    if (splitOutputs.length === 0) return;
    const zipBlob = await buildZipFromFiles(splitOutputs.map((f) => ({ name: f.name, bytes: f.bytes })));
    const base = (singlePdf?.name ?? "split").replace(/\.pdf$/i, "");
    downloadBlob(zipBlob, `${base}-split-pages.zip`);
  }

  function rotateOrgPage(idx: number, delta: 90 | 180 | 270) {
    setOrgPages((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, rotateDeltaDeg: ((item.rotateDeltaDeg + delta) % 360) as 0 | 90 | 180 | 270 } : item,
      ),
    );
  }

  function rotateAllOrgPages(delta: 90 | 180 | 270) {
    setOrgPages((prev) =>
      prev.map((item) => ({ ...item, rotateDeltaDeg: ((item.rotateDeltaDeg + delta) % 360) as 0 | 90 | 180 | 270 })),
    );
  }

  function moveOrgPage(idx: number, dir: -1 | 1) {
    setOrgPages((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx]!;
      copy[idx] = copy[target]!;
      copy[target] = temp;
      return copy;
    });
  }

  function deleteOrgPage(idx: number) {
    setOrgPages((prev) => prev.filter((_, i) => i !== idx));
  }

  function resetOrgPages() {
    if (!singlePdf) return;
    const thumbMap = new Map<number, string>();
    for (const t of singlePdf.thumbnails) thumbMap.set(t.pageNumber, t.dataUrl);
    setOrgPages(
      Array.from({ length: singlePdf.pageCount }, (_, i) => ({
        id: `org-${i + 1}`,
        originalIndex: i,
        pageNumber: i + 1,
        rotateDeltaDeg: 0,
        thumbUrl: thumbMap.get(i + 1),
      })),
    );
  }

  async function exportOrganizedPdf() {
    if (!singlePdf) return;
    setError(null);
    setBusy(true);
    try {
      const res = await reorderAndRotatePdf(
        singlePdf.bytes,
        orgPages.map((p) => ({ originalIndex: p.originalIndex, rotateDeltaDeg: p.rotateDeltaDeg })),
        singlePdf.name,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const base = singlePdf.name.replace(/\.pdf$/i, "");
      downloadBlob(new Blob([new Uint8Array(res.bytes)], { type: "application/pdf" }), `${base}-organized.pdf`);
    } finally {
      setBusy(false);
    }
  }

  async function runCompression() {
    if (!singlePdf) return;
    setError(null);
    setCompressedResult(null);
    setBusy(true);
    const parsedTargetKb = Number(targetSizeKbInput);
    const targetBytes =
      targetSizeKbInput.trim() !== "" && Number.isFinite(parsedTargetKb) && parsedTargetKb > 0
        ? Math.round(parsedTargetKb * 1024)
        : null;

    try {
      const base = singlePdf.name.replace(/\.pdf$/i, "");
      if (compressTier === "lossless") {
        setProgressText("Optimizing PDF object streams...");
        const res = await compressPdfLossless(singlePdf.bytes, targetBytes, singlePdf.name);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setCompressedResult({
          bytes: res.bytes,
          fileName: `${base}-optimized.pdf`,
          evaluation: res.evaluation,
        });
      } else {
        const dpiScale = compressTier === "balanced" ? 1.45 : 1.0;
        const quality = Math.min(0.95, Math.max(0.3, jpegQualityPct / 100));
        setProgressPct(5);
        const res = await compressPdfRasterized(singlePdf.bytes, singlePdf.name, {
          dpiScale,
          jpegQuality: quality,
          targetBytes,
          onProgress: (done, total) => {
            setProgressText(`Compressing page ${done} of ${total}...`);
            setProgressPct(total > 0 ? Math.round((done / total) * 100) : null);
          },
        });
        setCompressedResult({
          bytes: res.bytes,
          fileName: `${base}-compressed.pdf`,
          evaluation: res.evaluation,
        });
      }
    } catch (err) {
      if (err instanceof PdfAccessError) setError(err.message);
      else setError("Compression failed for this PDF. Try Lossless mode or verify the file.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  const totalMergePages = mergeQueue.reduce((sum, item) => sum + item.pageCount, 0);
  const totalMergeBytes = mergeQueue.reduce((sum, item) => sum + item.bytes.byteLength, 0);

  function resetAll() {
    setError(null);
    setProgressText("");
    setProgressPct(null);
    setMergeQueue([]);
    setSinglePdf(null);
    setRangeInput("1-2");
    setFixedPagesPerSplit("1");
    setSelectedPageNums([]);
    setSplitOutputs([]);
    setOrgPages([]);
    setTargetSizeKbInput("");
    setCompressedResult(null);
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Merge, Split & Compress"
      intro="Unified browser-only PDF centre for CA firms and clients. Merge and reorder documents, split or extract selected pages, rotate pages with previews, and compress scanned or heavy PDFs locally without uploading client files."
      onReset={resetAll}
      instructions={[
        "Choose Merge, Split & Extract, Rotate & Reorder, or Compress from the tabs below.",
        "Drop or upload one or more .pdf files (up to 60 MB per file), or try the built-in sample PDFs.",
        "Arrange pages, select ranges, or choose a compression tier, then process locally and download.",
      ]}
      limitations={[
        "Encrypted or password-locked PDFs cannot be modified until unlocked first.",
        "Lossless optimization preserves searchable text; Balanced/High tiers rasterize pages to JPEG to shrink heavy scans, which removes selectable text.",
      ]}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["merge", "Merge PDFs", Files],
              ["split", "Split & Extract Pages", Scissors],
              ["organize", "Rotate & Reorder Pages", RotateCw],
              ["compress", "Compress PDF", Minimize2],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setError(null);
                }}
                className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-secondary"
                }`}
              >
                <Icon className="size-4" />
                {label}
              </button>
            );
          })}
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {busy && progressText && (
          <div className="space-y-1.5 rounded-lg border border-border bg-secondary px-4 py-2.5 text-xs font-medium text-foreground">
            <div className="flex items-center justify-between gap-2">
              <span>{progressText}</span>
              {progressPct !== null && <span className="font-mono tabular-nums">{progressPct}%</span>}
            </div>
            {progressPct !== null && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                <div className="h-full bg-primary transition-all duration-200" style={{ width: `${progressPct}%` }} />
              </div>
            )}
          </div>
        )}

        {mode === "merge" && (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Panel title="1. Add PDF files to merge">
              <div className="space-y-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => mergeInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (e.dataTransfer.files.length > 0) void addMergeFiles(e.dataTransfer.files);
                  }}
                  className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-sm transition hover:bg-secondary disabled:opacity-60"
                >
                  <Upload className="size-6 text-muted-foreground" />
                  <span className="font-medium">Click or drop multiple .pdf files</span>
                  <span className="text-xs text-muted-foreground">Files stay strictly in browser memory · Password-locked PDFs must be unlocked first</span>
                </button>
                <input
                  ref={mergeInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) void addMergeFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={loadSampleMergeFiles} disabled={busy}>
                    <FilePlus2 /> Load 2 sample PDFs
                  </Button>
                  {mergeQueue.length > 0 && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => setMergeQueue([])} disabled={busy}>
                      Clear queue
                    </Button>
                  )}
                </div>
              </div>
            </Panel>

            <Panel
              title={`2. Reorder & merge (${mergeQueue.length} files · ${totalMergePages} pages · ${formatFileBytes(totalMergeBytes)})`}
              action={
                <Button type="button" disabled={mergeQueue.length < 2 || busy} onClick={runMerge}>
                  <Download /> Merge & download PDF
                </Button>
              }
            >
              {mergeQueue.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Upload 2 or more PDF files (or load sample PDFs), arrange them in exact order using the arrows, then download your combined PDF.
                </p>
              ) : (
                <div className="space-y-2">
                  {mergeQueue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {idx + 1}. {item.name}
                        </p>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {item.pageCount} page(s) · {formatFileBytes(item.bytes.byteLength)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => moveMergeItem(idx, -1)}
                          aria-label="Move up"
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={idx === mergeQueue.length - 1}
                          onClick={() => moveMergeItem(idx, 1)}
                          aria-label="Move down"
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setMergeQueue((prev) => prev.filter((q) => q.id !== item.id))}
                          aria-label="Remove file"
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        )}

        {mode !== "merge" && (
          <div className="space-y-6">
            <Panel
              title={singlePdf ? `Active PDF: ${singlePdf.name} (${singlePdf.pageCount} pages · ${formatFileBytes(singlePdf.bytes.byteLength)})` : "1. Select a PDF file"}
              action={
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => singleInputRef.current?.click()} disabled={busy}>
                    <Upload /> {singlePdf ? "Change PDF" : "Upload PDF"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={loadSampleSinglePdf} disabled={busy}>
                    <FilePlus2 /> Load 4-page sample
                  </Button>
                </div>
              }
            >
              <input
                ref={singleInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleSingleFileUpload(f);
                  e.target.value = "";
                }}
              />
              {!singlePdf ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => singleInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files[0];
                    if (f) void handleSingleFileUpload(f);
                  }}
                  className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-8 text-sm transition hover:bg-secondary"
                >
                  <Upload className="size-6 text-muted-foreground" />
                  <span className="font-medium">Click or drop a .pdf file to {mode === "split" ? "split or extract pages" : mode === "organize" ? "rotate or reorder pages" : "compress"}</span>
                  <span className="text-xs text-muted-foreground">Runs locally in browser memory · Up to 60 MB</span>
                </button>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Processed locally in your browser. {singlePdf.pageCount > 60 ? "Showing visual previews for the first 60 pages; range expressions still work for all pages." : "All page previews loaded."}
                </p>
              )}
            </Panel>

            {singlePdf && mode === "split" && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <Panel title="2. Split & extract options">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Output mode</Label>
                      <div className="grid gap-2">
                        {(
                          [
                            ["extract_single", "Extract selected pages into one PDF", "e.g. 1-3, 5 creates a single combined PDF"],
                            ["ranges_multi", "Split by page ranges into separate PDFs", "Use semicolons for groups, e.g. 1-2; 3-4"],
                            ["fixed_every", "Split every N pages", "Divides the PDF evenly into equal chunks"],
                          ] as const
                        ).map(([id, title, hint]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setSplitStrategy(id)}
                            className={`rounded-lg border p-3 text-left text-xs transition ${
                              splitStrategy === id ? "border-primary bg-secondary" : "border-border bg-card hover:bg-secondary/50"
                            }`}
                          >
                            <p className="font-semibold text-foreground">{title}</p>
                            <p className="mt-0.5 text-muted-foreground">{hint}</p>
                          </button>
                        ))}
                      </div>
                    </div>

                    {splitStrategy === "fixed_every" ? (
                      <div>
                        <Label htmlFor="pages-per-split">Pages per split file</Label>
                        <Input
                          id="pages-per-split"
                          type="number"
                          min={1}
                          max={singlePdf.pageCount}
                          value={fixedPagesPerSplit}
                          onChange={(e) => setFixedPagesPerSplit(e.target.value)}
                          className="mt-1 font-mono tabular-nums"
                        />
                      </div>
                    ) : (
                      <div>
                        <Label htmlFor="range-input">
                          Page numbers / ranges (1–{singlePdf.pageCount})
                        </Label>
                        <Input
                          id="range-input"
                          value={rangeInput}
                          onChange={(e) => setRangeInput(e.target.value)}
                          placeholder={splitStrategy === "ranges_multi" ? "1-2; 3-4" : "1-2, 4"}
                          className="mt-1 font-mono"
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          Tip: Click page thumbnails on the right to build your selection automatically.
                        </p>
                      </div>
                    )}

                    <Button type="button" disabled={busy} onClick={runSplitOrExtract} className="w-full">
                      <Scissors /> {splitStrategy === "extract_single" ? "Extract & download PDF" : "Split PDF"}
                    </Button>

                    {splitOutputs.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-border bg-secondary/50 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            Generated {splitOutputs.length} file(s)
                          </span>
                          {splitOutputs.length > 1 && (
                            <Button type="button" size="sm" onClick={downloadSplitZip}>
                              <Archive /> Download all (.zip)
                            </Button>
                          )}
                        </div>
                        <div className="max-h-48 space-y-1.5 overflow-y-auto">
                          {splitOutputs.map((out) => (
                            <div key={out.name} className="flex items-center justify-between gap-2 rounded bg-card px-2.5 py-1.5 text-xs">
                              <span className="truncate font-medium">
                                {out.name} ({out.pageCount} pg · {formatFileBytes(out.bytes.byteLength)})
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  downloadBlob(new Blob([new Uint8Array(out.bytes)], { type: "application/pdf" }), out.name)
                                }
                              >
                                <Download className="size-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Panel>

                <Panel title="Click pages to select / inspect">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                    {singlePdf.thumbnails.map((thumb) => {
                      const picked = selectedPageNums.includes(thumb.pageNumber);
                      return (
                        <button
                          key={thumb.pageNumber}
                          type="button"
                          onClick={() => toggleSplitPage(thumb.pageNumber)}
                          className={`group rounded-lg border p-2 text-left transition ${
                            picked ? "border-primary bg-accent/50 ring-2 ring-primary/30" : "border-border bg-card hover:bg-secondary/50"
                          }`}
                        >
                          <img
                            src={thumb.dataUrl}
                            alt={`Page ${thumb.pageNumber}`}
                            className="aspect-[3/4] w-full rounded border border-border object-contain bg-white"
                          />
                          <p className="mt-1.5 text-center text-xs font-medium tabular-nums">
                            Page {thumb.pageNumber} {picked ? "✓" : ""}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </Panel>
              </div>
            )}

            {singlePdf && mode === "organize" && (
              <Panel
                title={`2. Rotate & reorder pages (${orgPages.length} remaining)`}
                action={
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => rotateAllOrgPages(90)}>
                      <RotateCw /> Rotate all 90° CW
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={resetOrgPages}>
                      <RotateCcw /> Reset
                    </Button>
                    <Button type="button" size="sm" disabled={orgPages.length === 0 || busy} onClick={exportOrganizedPdf}>
                      <Download /> Export PDF
                    </Button>
                  </div>
                }
              >
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {orgPages.map((pg, idx) => (
                    <div key={`${pg.id}-${idx}`} className="flex flex-col rounded-lg border border-border bg-card p-2.5">
                      <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded border border-border bg-white">
                        {pg.thumbUrl ? (
                          <img
                            src={pg.thumbUrl}
                            alt={`Page ${pg.pageNumber}`}
                            style={{ transform: `rotate(${pg.rotateDeltaDeg}deg)` }}
                            className="max-h-full max-w-full object-contain transition-transform duration-150"
                          />
                        ) : (
                          <span className="text-xs text-muted-foreground">Page {pg.pageNumber}</span>
                        )}
                      </div>
                      <p className="mt-2 text-center text-xs font-medium tabular-nums text-foreground">
                        Pos {idx + 1} · Orig Pg {pg.pageNumber}
                        {pg.rotateDeltaDeg > 0 ? ` (+${pg.rotateDeltaDeg}°)` : ""}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => moveOrgPage(idx, -1)}
                          title="Move earlier"
                          className="h-7 px-1.5"
                        >
                          <ArrowLeft className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => rotateOrgPage(idx, 90)}
                          title="Rotate 90° clockwise"
                          className="h-7 px-1.5"
                        >
                          <RotateCw className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={idx === orgPages.length - 1}
                          onClick={() => moveOrgPage(idx, 1)}
                          title="Move later"
                          className="h-7 px-1.5"
                        >
                          <ArrowRight className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={orgPages.length <= 1}
                          onClick={() => deleteOrgPage(idx)}
                          title="Remove page"
                          className="h-7 px-1.5 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            {singlePdf && mode === "compress" && (
              <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <Panel title="2. Compression settings">
                  <div className="space-y-4">
                    <div className="space-y-2">
                      {(
                        [
                          [
                            "lossless",
                            "Lossless Stream Optimization",
                            "Keeps crisp searchable text; strips redundant metadata & compresses object streams. Modest savings.",
                          ],
                          [
                            "balanced",
                            "Balanced Scan Compression (144 DPI JPEG)",
                            "Best for scanned KYC, bank statements & tax bills. Rasterizes pages to reduce embedded image weight.",
                          ],
                          [
                            "high",
                            "High Compression (96 DPI JPEG)",
                            "Maximum size reduction for email/portal upload limits (e.g. MCA/Income Tax attachments).",
                          ],
                        ] as const
                      ).map(([tier, label, desc]) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setCompressTier(tier)}
                          className={`w-full rounded-lg border p-3 text-left text-xs transition ${
                            compressTier === tier ? "border-primary bg-secondary" : "border-border bg-card hover:bg-secondary/50"
                          }`}
                        >
                          <p className="font-semibold text-foreground">{label}</p>
                          <p className="mt-0.5 text-muted-foreground">{desc}</p>
                        </button>
                      ))}
                    </div>

                    {compressTier !== "lossless" && (
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <Label htmlFor="jpeg-qual">JPEG Image Quality</Label>
                          <span className="font-mono font-semibold tabular-nums">{jpegQualityPct}%</span>
                        </div>
                        <input
                          id="jpeg-qual"
                          type="range"
                          min={35}
                          max={92}
                          value={jpegQualityPct}
                          onChange={(e) => setJpegQualityPct(Number(e.target.value))}
                          className="mt-2 w-full accent-primary"
                        />
                      </div>
                    )}

                    <div>
                      <Label htmlFor="target-kb" className="text-xs">
                        Optional target max size (KB) — verified honestly after compression
                      </Label>
                      <Input
                        id="target-kb"
                        type="number"
                        min={10}
                        value={targetSizeKbInput}
                        onChange={(e) => setTargetSizeKbInput(e.target.value)}
                        placeholder="e.g. 500"
                        className="mt-1 font-mono tabular-nums"
                      />
                    </div>

                    <Button type="button" disabled={busy} onClick={runCompression} className="w-full">
                      <Minimize2 /> Compress PDF locally
                    </Button>
                  </div>
                </Panel>

                <Panel title="3. Actual compression result">
                  {!compressedResult ? (
                    <div className="space-y-2 text-sm text-muted-foreground">
                      <p>Original size: <strong className="font-mono tabular-nums text-foreground">{formatFileBytes(singlePdf.bytes.byteLength)}</strong></p>
                      <p className="text-xs">
                        Click <strong>Compress PDF locally</strong> to measure actual byte reduction. We never guess or guarantee a target size until the output PDF is generated and measured.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-lg bg-secondary p-3">
                          <p className="text-xs text-muted-foreground">Original Size</p>
                          <p className="font-display text-lg font-bold tabular-nums text-foreground">
                            {formatFileBytes(compressedResult.evaluation.originalBytes)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-secondary p-3">
                          <p className="text-xs text-muted-foreground">Actual Output</p>
                          <p className="font-display text-lg font-bold tabular-nums text-primary">
                            {formatFileBytes(compressedResult.evaluation.compressedBytes)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-secondary p-3">
                          <p className="text-xs text-muted-foreground">Size Change</p>
                          <p
                            className={`font-display text-lg font-bold tabular-nums ${
                              compressedResult.evaluation.shrank ? "text-success" : "text-warning-foreground"
                            }`}
                          >
                            {compressedResult.evaluation.savedPercent > 0
                              ? `-${compressedResult.evaluation.savedPercent}%`
                              : `+${Math.abs(compressedResult.evaluation.savedPercent)}%`}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                          compressedResult.evaluation.shrank && compressedResult.evaluation.targetMet !== false
                            ? "border-success/30 bg-accent text-accent-foreground"
                            : "border-warning-foreground/30 bg-warning text-warning-foreground"
                        }`}
                      >
                        {compressedResult.evaluation.shrank && compressedResult.evaluation.targetMet !== false ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                        )}
                        <p>{compressedResult.evaluation.honestSummary}</p>
                      </div>

                      {!compressedResult.evaluation.shrank && (
                        <p className="text-xs font-medium text-foreground">
                          Recommendation: Keep your original PDF — this optimization/rasterization pass did not reduce file size.
                        </p>
                      )}

                      <Button
                        type="button"
                        variant={compressedResult.evaluation.shrank ? "default" : "outline"}
                        onClick={() =>
                          downloadBlob(
                            new Blob([new Uint8Array(compressedResult.bytes)], { type: "application/pdf" }),
                            compressedResult.fileName,
                          )
                        }
                      >
                        <Download />{" "}
                        {compressedResult.evaluation.shrank
                          ? `Download ${compressedResult.fileName}`
                          : "Download anyway (larger than original)"}
                      </Button>
                    </div>
                  )}
                </Panel>
              </div>
            )}
          </div>
        )}
      </div>
    </ToolShell>
  );
}
