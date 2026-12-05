import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Download, FileCheck, Info } from "lucide-react";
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
import type { ParsedDocxResult } from "@/lib/calc/docx-tools";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/word-to-pdf")({
  head: () => ({
    meta: [
      { title: "Word to PDF (.docx) — NEXORA" },
      {
        name: "description",
        content: "Convert Microsoft Word (.docx) files into formatted PDFs locally in your browser with headings, lists, tables, and images.",
      },
      { property: "og:title", content: "Word to PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: WordToPdfPage,
});

const MAX_DOCX_BYTES = 25 * 1024 * 1024;

function WordToPdfPage() {
  const [docxFile, setDocxFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [pageSize, setPageSize] = useState<"A4" | "Letter">("A4");
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    pageCount: number;
    parsed: ParsedDocxResult;
    previewUrl: string | undefined;
  } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setResult(null);
    if (/\.doc$/i.test(f.name) && !/\.docx$/i.test(f.name)) {
      setError("Legacy binary .doc files are not supported. Save the document as .docx first and re-upload.");
      return;
    }
    if (!/\.docx$/i.test(f.name)) {
      setError(`"${f.name}" is not a .docx Word document.`);
      return;
    }
    if (f.size === 0 || f.size > MAX_DOCX_BYTES) {
      setError(f.size === 0 ? `"${f.name}" is empty.` : `"${f.name}" exceeds 25 MB limit.`);
      return;
    }

    const bytes = new Uint8Array(await f.arrayBuffer());
    setDocxFile({ name: f.name, bytes });
  }

  async function runConvert() {
    if (!docxFile) return;
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText("Parsing .docx structure and generating PDF...");
    try {
      const [{ convertDocxToPdf }, { renderPdfThumbnails }] = await Promise.all([
        import("@/lib/calc/docx-tools"),
        import("@/lib/pdf-browser"),
      ]);
      const res = await convertDocxToPdf(docxFile.bytes, docxFile.name, pageSize);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const { thumbnails } = await renderPdfThumbnails(res.bytes, "converted.pdf", {
        scale: 0.65,
        maxPages: 1,
      });
      const base = docxFile.name.replace(/\.docx$/i, "");
      setResult({
        bytes: res.bytes,
        fileName: `${base}.pdf`,
        pageCount: res.pageCount,
        parsed: res.parsed,
        previewUrl: thumbnails[0]?.dataUrl,
      });
    } catch {
      setError("Failed to convert this .docx file to PDF.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    setDocxFile(null);
    setResult(null);
    setError(null);
    setProgressText("");
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Word to PDF"
      intro="Convert .docx Word documents into clean, printable A4 or Letter PDFs in your browser with headings, lists, tables, and embedded images."
      onReset={resetAll}
      instructions={[
        "Upload a .docx Word document (up to 25 MB).",
        "Select A4 or US Letter page dimensions.",
        "Click Convert to PDF, check Page 1 preview and summary counts, then download.",
      ]}
      limitations={[
        "Supports modern .docx archives (not legacy .doc binary files).",
        "Standard Helvetica WinAnsi rendering covers English/Latin characters; complex Word shapes, SmartArt, floating text boxes, and custom embedded fonts are simplified.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Word Document (.docx)">
          <FileDropZone
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            label="Drop a .docx file here or click to browse"
            hint="Supports .docx up to 25 MB · Processed locally in browser"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} />
        </Panel>

        {docxFile && (
          <Panel
            title="2. PDF Page Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {docxFile.name} · {formatFileBytes(docxFile.bytes.byteLength)}
              </span>
            }
          >
            <div className="max-w-xs">
              <Label htmlFor="w2p-size">Output Page Size</Label>
              <select
                id="w2p-size"
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as "A4" | "Letter")}
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="A4">A4 (210 x 297 mm)</option>
                <option value="Letter">US Letter (8.5 x 11 in)</option>
              </select>
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={runConvert}>
                <FileCheck /> Convert to PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Generated PDF">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Converted to {result.fileName}</span>
            </div>

            <ResultMetricStrip
              items={[
                { label: "PDF Pages", value: String(result.pageCount), accent: "brand" },
                {
                  label: "Converted Elements",
                  value: `${result.parsed.paragraphCount} paras · ${result.parsed.tableCount} tables · ${result.parsed.imageCount} imgs`,
                },
                { label: "Output Size", value: formatFileBytes(result.bytes.byteLength), accent: "success" },
              ]}
            />

            {result.parsed.unsupportedNotes.length > 0 && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0 text-brand" />
                <ul className="list-disc space-y-1 pl-4">
                  {result.parsed.unsupportedNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-5">
              {result.previewUrl && (
                <img
                  src={result.previewUrl}
                  alt="Converted PDF page 1"
                  className="aspect-[3/4] w-40 rounded-lg border border-border bg-white object-contain"
                />
              )}
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }),
                    result.fileName,
                  )
                }
              >
                <Download /> Download PDF
              </Button>
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
