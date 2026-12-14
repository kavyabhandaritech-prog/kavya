import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Archive, CheckCircle2, Download, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { RenderedPdfThumbnail } from "@/lib/pdf-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-splitter")({
  head: () => ({
    meta: [
      { title: "PDF Splitter — NEXORA" },
      {
        name: "description",
        content:
          "Split PDF files by custom page ranges, extract selected pages, and download individual PDFs or a ZIP archive.",
      },
      { property: "og:title", content: "PDF Splitter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfSplitterPage,
});

type SplitMode = "extract_single" | "ranges_multi" | "fixed_every";

const MAX_FILE_BYTES = 60 * 1024 * 1024;

function PdfSplitterPage() {
  const [pdfFile, setPdfFile] = useState<{
    name: string;
    bytes: Uint8Array;
    pageCount: number;
    thumbs: RenderedPdfThumbnail[];
  } | null>(null);
  const [splitMode, setSplitMode] = useState<SplitMode>("extract_single");
  const [rangeInput, setRangeInput] = useState("1-2");
  const [fixedPages, setFixedPages] = useState("1");
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<{ name: string; bytes: Uint8Array; pageCount: number }[]>(
    [],
  );
  const [zipBlob, setZipBlob] = useState<Blob | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setOutputs([]);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a .pdf file.`);
      return;
    }
    if (f.size === 0) {
      setError(`"${f.name}" is empty (0 bytes).`);
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      setError(`"${f.name}" exceeds the 60 MB browser safety limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Reading PDF & rendering page previews...");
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
        scale: 0.34,
        maxPages: 60,
        onProgress: (done, total) =>
          setProgressPct(total > 0 ? Math.round((done / total) * 100) : null),
      });

      setPdfFile({ name: f.name, bytes, pageCount: loaded.pageCount, thumbs: thumbnails });
      setRangeInput(loaded.pageCount >= 2 ? "1-2" : "1");
      setSelectedPages([1]);
    } catch {
      setError("Could not read this PDF file.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  function togglePage(pageNum: number) {
    setSelectedPages((prev) =>
      prev.includes(pageNum)
        ? prev.filter((p) => p !== pageNum)
        : [...prev, pageNum].sort((a, b) => a - b),
    );
  }

  async function runSplit() {
    if (!pdfFile) return;
    setError(null);
    setOutputs([]);
    setBusy(true);
    setProgressText("Splitting PDF pages...");
    try {
      const { buildFixedSplitRanges, parsePageRanges, splitOrExtractPdf } =
        await import("@/lib/calc/pdf-tools");
      let groups: number[][] = [];
      if (splitMode === "extract_single") {
        if (selectedPages.length > 0 && rangeInput.trim() === "") {
          groups = [selectedPages.map((p) => p - 1)];
        } else {
          const parsed = parsePageRanges(rangeInput, pdfFile.pageCount);
          if (!parsed.ok) {
            setError(parsed.error);
            return;
          }
          groups = [parsed.flatPages];
        }
      } else if (splitMode === "ranges_multi") {
        const parsed = parsePageRanges(rangeInput, pdfFile.pageCount, {
          splitOnCommaAsSeparateFiles: !rangeInput.includes(";"),
        });
        if (!parsed.ok) {
          setError(parsed.error);
          return;
        }
        groups = parsed.groups;
      } else {
        const step = Number(fixedPages);
        if (!Number.isFinite(step) || step < 1) {
          setError("Pages per output PDF must be at least 1.");
          return;
        }
        groups = buildFixedSplitRanges(pdfFile.pageCount, step);
      }

      const res = await splitOrExtractPdf(pdfFile.bytes, groups, pdfFile.name);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOutputs(res.files);
      setZipBlob(null);
      if (res.files.length > 1) {
        const { buildZipFromFiles } = await import("@/lib/pdf-browser");
        setZipBlob(
          await buildZipFromFiles(res.files.map((o) => ({ name: o.name, bytes: o.bytes }))),
        );
      }
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    setPdfFile(null);
    setOutputs([]);
    setSelectedPages([]);
    setError(null);
    setProgressText("");
    setProgressPct(null);
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Splitter"
      intro="Extract selected pages or split a PDF into multiple documents by custom page ranges, with one-click ZIP download."
      onReset={resetAll}
      instructions={[
        "Upload one PDF file (up to 60 MB) to inspect its page count and thumbnails.",
        "Choose Extract Pages, Split by Custom Ranges (e.g. 1-2, 3-5), or Split Every N Pages.",
        "Click Split PDF, then download individual files or export all outputs as a ZIP.",
      ]}
      limitations={[
        "Password-protected PDFs must be unlocked before splitting.",
        "Preview thumbnails render up to the first 60 pages for fast browser performance; range splitting still supports all pages.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 60 MB · Processed in browser memory"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} percent={progressPct} />
        </Panel>

        {pdfFile && (
          <Panel
            title="2. Preview & Split Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfFile.name} · {pdfFile.pageCount} pages ·{" "}
                {formatFileBytes(pdfFile.bytes.byteLength)}
              </span>
            }
          >
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: "extract_single", label: "Extract Selected Pages (1 PDF)" },
                  { id: "ranges_multi", label: "Custom Page Ranges (Multiple PDFs)" },
                  { id: "fixed_every", label: "Split Every N Pages" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSplitMode(tab.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    splitMode === tab.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-secondary/40 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {splitMode !== "fixed_every" ? (
                <div>
                  <Label htmlFor="split-ranges">
                    {splitMode === "extract_single"
                      ? "Pages to extract (e.g. 1-3, 5)"
                      : "Separate output ranges (e.g. 1-2, 3-4 or 1-2; 3, 5)"}
                  </Label>
                  <Input
                    id="split-ranges"
                    className="mt-1 font-mono"
                    value={rangeInput}
                    onChange={(e) => {
                      setRangeInput(e.target.value);
                      if (splitMode === "extract_single" && e.target.value.trim() === "") {
                        setSelectedPages([]);
                      }
                    }}
                    placeholder={splitMode === "extract_single" ? "1-3, 5" : "1-2, 3-5"}
                  />
                </div>
              ) : (
                <div>
                  <Label htmlFor="split-step">Pages per output PDF</Label>
                  <Input
                    id="split-step"
                    type="number"
                    min={1}
                    max={pdfFile.pageCount}
                    className="mt-1 font-mono"
                    value={fixedPages}
                    onChange={(e) => setFixedPages(e.target.value)}
                  />
                </div>
              )}

              {splitMode === "extract_single" && (
                <div className="flex items-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const all = Array.from({ length: pdfFile.pageCount }, (_, i) => i + 1);
                      setSelectedPages(all);
                      setRangeInput(`1-${pdfFile.pageCount}`);
                    }}
                  >
                    Select All ({pdfFile.pageCount})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSelectedPages([]);
                      setRangeInput("");
                    }}
                  >
                    Clear Selection
                  </Button>
                </div>
              )}
            </div>

            {pdfFile.thumbs.length > 0 && (
              <div className="mt-5">
                <p className="mb-2 text-xs text-muted-foreground">
                  {splitMode === "extract_single"
                    ? "Click page thumbnails to include/exclude them in your extracted PDF:"
                    : "Page previews:"}
                </p>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6">
                  {pdfFile.thumbs.map((t) => {
                    const selected = selectedPages.includes(t.pageNumber);
                    return (
                      <button
                        key={t.pageNumber}
                        type="button"
                        onClick={() => {
                          if (splitMode !== "extract_single") return;
                          const next = selected
                            ? selectedPages.filter((p) => p !== t.pageNumber)
                            : [...selectedPages, t.pageNumber].sort((a, b) => a - b);
                          setSelectedPages(next);
                          setRangeInput(next.join(", "));
                        }}
                        className={`overflow-hidden rounded-lg border p-1.5 text-center transition-colors ${
                          splitMode === "extract_single" && selected
                            ? "border-brand bg-brand-soft/50"
                            : "border-border bg-secondary/30"
                        }`}
                      >
                        <img
                          src={t.dataUrl}
                          alt={`Page ${t.pageNumber}`}
                          className="mx-auto aspect-[3/4] w-full rounded object-contain bg-white"
                        />
                        <span className="mt-1 block font-mono text-[11px] font-medium tabular-nums text-foreground">
                          P.{t.pageNumber}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={runSplit}>
                <Scissors /> Split PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {outputs.length > 0 && (
          <Panel
            title={`3. Split Outputs (${outputs.length} ${outputs.length === 1 ? "file" : "files"})`}
            action={undefined}
          >
            <div className="mb-3 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>
                Generated {outputs.length} valid PDF {outputs.length === 1 ? "file" : "files"}.
              </span>
            </div>
            <ul className="space-y-2">
              {outputs.map((out) => (
                <li
                  key={out.name}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-secondary/30 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">{out.name}</p>
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {out.pageCount} {out.pageCount === 1 ? "page" : "pages"} ·{" "}
                      {formatFileBytes(out.bytes.byteLength)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      downloadBlob(
                        new Blob([new Uint8Array(out.bytes)], { type: "application/pdf" }),
                        out.name,
                      )
                    }
                  >
                    <Download /> Download
                  </Button>
                </li>
              ))}
            </ul>
            {outputs.length === 1 && outputs[0] && (
              <DownloadBar
                data={outputs[0].bytes}
                defaultName={outputs[0].name.replace(/\.pdf$/i, "")}
                ext="pdf"
              />
            )}
            {outputs.length > 1 && zipBlob && (
              <DownloadBar
                data={zipBlob}
                defaultName={`${(pdfFile?.name ?? "split").replace(/\.pdf$/i, "")}-split`}
                ext="zip"
              />
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
