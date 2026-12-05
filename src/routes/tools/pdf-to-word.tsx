import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileCode2 } from "lucide-react";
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

export const Route = createFileRoute("/tools/pdf-to-word")({
  head: () => ({
    meta: [
      { title: "PDF to Word (.docx) — NEXORA" },
      {
        name: "description",
        content: "Convert selectable PDF text and headings into an editable Microsoft Word (.docx) document in your browser.",
      },
      { property: "og:title", content: "PDF to Word — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfToWordPage,
});

const MAX_FILE_BYTES = 50 * 1024 * 1024;

function PdfToWordPage() {
  const [pdfMeta, setPdfMeta] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [insertPageBreaks, setInsertPageBreaks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    docxBytes: Uint8Array;
    fileName: string;
    totalPages: number;
    paragraphCount: number;
    emptyPageCount: number;
    previewLines: string[];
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
    setProgressText("Inspecting PDF...");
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

  async function convertToDocx() {
    if (!pdfMeta) return;
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressPct(5);
    try {
      const [{ extractPdfStructuredParagraphs }, { buildDocxFromPages }] = await Promise.all([
        import("@/lib/pdf-browser"),
        import("@/lib/calc/docx-tools"),
      ]);
      const extracted = await extractPdfStructuredParagraphs(pdfMeta.bytes, pdfMeta.name, (done, total) => {
        setProgressText(`Analyzing layout on page ${done} of ${total}...`);
        setProgressPct(total > 0 ? Math.round((done / total) * 90) : null);
      });

      setProgressText("Building .docx Word archive...");
      setProgressPct(95);
      const base = pdfMeta.name.replace(/\.pdf$/i, "");
      const docxBytes = await buildDocxFromPages(extracted.pages, {
        insertPageBreaks,
      });

      const allParas = extracted.pages.flatMap((p) => p.paragraphs);
      setResult({
        docxBytes,
        fileName: `${base}.docx`,
        totalPages: extracted.totalPages,
        paragraphCount: allParas.length,
        emptyPageCount: extracted.emptyPageCount,
        previewLines: allParas.slice(0, 12).map((p) => (p.isHeading ? `# ${p.text}` : p.text)),
      });
    } catch {
      setError("Could not convert this PDF to Word format.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  function resetAll() {
    setPdfMeta(null);
    setResult(null);
    setError(null);
    setProgressText("");
    setProgressPct(null);
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF to Word"
      intro="Extract selectable text, headings, and paragraphs from a PDF into an editable Microsoft Word (.docx) document."
      onReset={resetAll}
      instructions={[
        "Upload a digital PDF with selectable text (up to 50 MB).",
        "Choose whether to preserve page breaks between PDF pages.",
        "Click Convert to Word (.docx), preview the extracted paragraphs, and download.",
      ]}
      limitations={[
        "Important accuracy notice: Complex tables, embedded images, multi-column designs, headers/footers, and exact visual spacing are NOT preserved identically in browser-only conversion.",
        "Scanned image PDFs contain no selectable text layer and will note empty scanned pages instead of reconstructed Word text.",
      ]}
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 p-4 text-xs leading-relaxed text-warning-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Honest layout notice</p>
            <p className="mt-0.5">
              This converter rebuilds headings and flowable paragraphs cleanly for editing in Word, LibreOffice, or Google Docs. Complex tables, charts, embedded photos, and multi-column magazine layouts are not reconstructed pixel-for-pixel.
            </p>
          </div>
        </div>

        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 50 MB · Converted locally in browser"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} percent={progressPct} />
        </Panel>

        {pdfMeta && (
          <Panel
            title="2. Conversion Options"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfMeta.name} · {pdfMeta.pageCount} pages
              </span>
            }
          >
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={insertPageBreaks}
                onChange={(e) => setInsertPageBreaks(e.target.checked)}
                className="size-4 accent-brand"
              />
              <span>Insert Word page breaks between original PDF pages</span>
            </label>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={convertToDocx}>
                <FileCode2 /> Convert to Word (.docx)
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Word Document Ready">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Generated editable {result.fileName}</span>
            </div>

            <ResultMetricStrip
              items={[
                { label: "Pages Processed", value: String(result.totalPages) },
                { label: "Extracted Paragraphs", value: String(result.paragraphCount), accent: "brand" },
                { label: "DOCX Size", value: formatFileBytes(result.docxBytes.byteLength), accent: "success" },
              ]}
            />

            {result.emptyPageCount > 0 && (
              <p className="mt-3 text-xs text-warning-foreground">
                Note: {result.emptyPageCount} page(s) had no selectable text (likely scanned images) and were marked with a placeholder note inside the .docx.
              </p>
            )}

            {result.previewLines.length > 0 && (
              <div className="mt-4 rounded-lg border border-border bg-secondary/30 p-3.5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Content Preview (First {result.previewLines.length} blocks)
                </p>
                <div className="space-y-1.5 text-xs text-foreground">
                  {result.previewLines.map((ln, idx) => (
                    <p key={idx} className={ln.startsWith("# ") ? "font-semibold" : "text-muted-foreground"}>
                      {ln}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(result.docxBytes)], {
                      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    }),
                    result.fileName,
                  )
                }
              >
                <Download /> Download {result.fileName}
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
