import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, Check, Copy, Download, FileType2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import type { ExtractedTextPage } from "@/lib/pdf-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-text-extractor")({
  head: () => ({
    meta: [
      { title: "PDF Text Extractor — NEXORA" },
      {
        name: "description",
        content: "Extract selectable text from PDFs locally, copy to clipboard, download TXT, and detect scanned pages requiring OCR.",
      },
      { property: "og:title", content: "PDF Text Extractor — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfTextExtractorPage,
});

const MAX_FILE_BYTES = 50 * 1024 * 1024;

function PdfTextExtractorPage() {
  const [pdfMeta, setPdfMeta] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [extracted, setExtracted] = useState<{
    totalPages: number;
    pages: ExtractedTextPage[];
    combinedText: string;
    emptyPageCount: number;
  } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setExtracted(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a .pdf file.`);
      return;
    }
    if (f.size === 0 || f.size > MAX_FILE_BYTES) {
      setError(f.size === 0 ? `"${f.name}" is empty.` : `"${f.name}" exceeds 50 MB limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Reading PDF metadata...");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { loadPdfSafely } = await import("@/lib/calc/pdf-tools");
      const loaded = await loadPdfSafely(bytes, f.name);
      if (!loaded.ok) {
        setError(loaded.message);
        return;
      }
      setPdfMeta({ name: f.name, bytes, pageCount: loaded.pageCount });
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  async function runExtraction() {
    if (!pdfMeta) return;
    setError(null);
    setExtracted(null);
    setBusy(true);
    setProgressPct(5);
    try {
      const { extractPdfTextByPage } = await import("@/lib/pdf-browser");
      const res = await extractPdfTextByPage(pdfMeta.bytes, pdfMeta.name, (done, total) => {
        setProgressText(`Extracting text from page ${done} of ${total}...`);
        setProgressPct(total > 0 ? Math.round((done / total) * 100) : null);
      });
      setExtracted(res);
    } catch {
      setError("Could not read text from this PDF. Check if it is corrupted or password-locked.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  async function copyAllText() {
    if (!extracted) return;
    try {
      await navigator.clipboard.writeText(extracted.combinedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function resetAll() {
    setPdfMeta(null);
    setExtracted(null);
    setError(null);
    setProgressText("");
    setProgressPct(null);
    setCopied(false);
  }

  const totalChars = extracted ? extracted.pages.reduce((s, p) => s + p.charCount, 0) : 0;

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Text Extractor"
      intro="Extract selectable text from digital PDFs page-by-page, copy cleanly, download as TXT, and detect scanned pages needing OCR."
      onReset={resetAll}
      instructions={[
        "Upload a PDF file (up to 50 MB).",
        "Click Extract Selectable Text to pull embedded text layers locally via PDF.js.",
        "Review page text, copy to clipboard, or download a UTF-8 .txt file.",
      ]}
      limitations={[
        "This tool extracts embedded selectable text only; scanned image-only PDFs contain no text layer and require Optical Character Recognition (OCR).",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 50 MB · Extracted locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} percent={progressPct} />
        </Panel>

        {pdfMeta && (
          <Panel
            title="2. Ready to Extract"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfMeta.name} · {pdfMeta.pageCount} pages
              </span>
            }
          >
            <p className="text-sm text-muted-foreground">
              Selectable text will be grouped line-by-line by visual position across all {pdfMeta.pageCount} pages.
            </p>
            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={runExtraction}>
                <FileType2 /> Extract Selectable Text
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {extracted && (
          <Panel title="3. Extracted Text">
            <ResultMetricStrip
              items={[
                { label: "Total Pages", value: String(extracted.totalPages) },
                { label: "Selectable Characters", value: totalChars.toLocaleString("en-IN"), accent: "brand" },
                {
                  label: "Scanned / Empty Pages",
                  value: String(extracted.emptyPageCount),
                  accent: extracted.emptyPageCount > 0 ? "warning" : "success",
                },
              ]}
            />

            {extracted.emptyPageCount > 0 && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs text-warning-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-medium">
                    {extracted.emptyPageCount} of {extracted.totalPages} pages had little or no selectable text.
                  </p>
                  <p className="mt-0.5">
                    Those pages appear to be scanned images (flat photographs inside a PDF) rather than digital text. To read scanned bank statements, try{" "}
                    <Link to="/tools/bank-statement-pdf-to-excel" className="font-semibold underline">
                      Bank Statement PDF to Excel (with local OCR)
                    </Link>
                    .
                  </p>
                </div>
              </div>
            )}

            <textarea
              readOnly
              value={extracted.combinedText}
              aria-label="Extracted PDF text"
              className="mt-4 h-80 w-full rounded-lg border border-input bg-secondary/30 p-3 font-mono text-xs leading-relaxed text-foreground outline-hidden"
            />

            <ActionFooterBar>
              <Button type="button" onClick={copyAllText}>
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied to Clipboard" : "Copy All Text"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const base = (pdfMeta?.name ?? "extracted").replace(/\.pdf$/i, "");
                  downloadBlob(new Blob([extracted.combinedText], { type: "text/plain;charset=utf-8" }), `${base}.txt`);
                }}
              >
                <Download /> Download .TXT
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
