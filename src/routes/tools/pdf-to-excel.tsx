import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { suggestedName } from "@/lib/calc/pdf-tools";
import type { TableCell } from "@/lib/calc/pdf-table";

export const Route = createFileRoute("/tools/pdf-to-excel")({
  head: () => ({
    meta: [
      { title: "PDF to Excel — NEXORA" },
      {
        name: "description",
        content:
          "Extract tables from a PDF into an Excel (.xlsx) workbook, in your browser. Amounts become real numbers.",
      },
      { property: "og:title", content: "PDF to Excel — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfToExcelPage,
});

const MAX_FILE_BYTES = 60 * 1024 * 1024;
type Layout = "sheet_per_page" | "single_sheet";

function PdfToExcelPage() {
  const [pdf, setPdf] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(
    null,
  );
  const [layout, setLayout] = useState<Layout>("sheet_per_page");
  const [convertNumbers, setConvertNumbers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    preview: TableCell[][];
    rowCount: number;
    emptyPages: number;
  } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setResult(null);
    setPdf(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf")
      return setError(`"${f.name}" is not a PDF file.`);
    if (f.size === 0) return setError(`"${f.name}" is empty.`);
    if (f.size > MAX_FILE_BYTES) return setError(`"${f.name}" is larger than 60 MB.`);
    setBusy(true);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { loadPdfSafely } = await import("@/lib/calc/pdf-tools");
      const loaded = await loadPdfSafely(bytes, f.name);
      if (!loaded.ok) return setError(loaded.message);
      setPdf({ name: f.name, bytes, pageCount: loaded.pageCount });
    } finally {
      setBusy(false);
    }
  }

  async function convert() {
    if (!pdf) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress("Reading text positions...");
    try {
      const [{ extractPdfPositionedText }, { pdfTextToTable }, { buildWorkbook }] =
        await Promise.all([
          import("@/lib/pdf-browser"),
          import("@/lib/calc/pdf-table"),
          import("@/lib/xlsx-export"),
        ]);
      const pages = await extractPdfPositionedText(pdf.bytes.slice(), pdf.name, (d, t) =>
        setProgress(`Reading page ${d} of ${t}...`),
      );
      const tables = pages.map((p) => ({
        page: p.pageNumber,
        rows: pdfTextToTable(p.items, { convertNumbers }),
      }));
      const emptyPages = tables.filter((t) => t.rows.length === 0).length;
      if (emptyPages === tables.length) {
        return setError(
          "No selectable text was found. This looks like a scanned PDF; run it through OCR first.",
        );
      }
      setProgress("Building workbook...");
      const sheets =
        layout === "single_sheet"
          ? [
              {
                name: "Tables",
                rows: tables.flatMap((t, i) => (i > 0 && t.rows.length ? [[], ...t.rows] : t.rows)),
              },
            ]
          : tables
              .filter((t) => t.rows.length)
              .map((t) => ({ name: `Page ${t.page}`, rows: t.rows }));
      const widths = (rows: TableCell[][]) => {
        const n = Math.max(0, ...rows.map((r) => r.length));
        return Array.from({ length: n }, (_, c) =>
          Math.min(60, Math.max(8, ...rows.map((r) => String(r[c] ?? "").length + 2))),
        );
      };
      const blob = await buildWorkbook(sheets.map((s) => ({ ...s, widths: widths(s.rows) })));
      setResult({
        blob,
        preview: (tables.find((t) => t.rows.length)?.rows ?? []).slice(0, 12),
        rowCount: tables.reduce((a, t) => a + t.rows.length, 0),
        emptyPages,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not convert this PDF.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  const previewCols = result ? Math.max(0, ...result.preview.map((r) => r.length)) : 0;

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF to Excel"
      intro="Pull tables out of a PDF into an Excel workbook. Rows and columns are rebuilt from the text layout, and amounts are stored as numbers. Your file never leaves the browser."
      onReset={() => {
        setPdf(null);
        setResult(null);
        setError(null);
      }}
      instructions={[
        "Upload a PDF with selectable text (bank statements, invoices, reports).",
        "Choose one sheet per page or everything on one sheet.",
        "Click Convert, check the preview, set the file name, and download.",
      ]}
      limitations={[
        "Scanned PDFs (pictures of text) need OCR first.",
        "Columns are inferred from text positions; merged or wrapped cells may need a quick tidy-up in Excel.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept="application/pdf,.pdf"
            label="Drop a PDF here or click to browse"
            hint="Up to 60 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          {pdf && (
            <p className="mt-3 text-sm text-muted-foreground">
              {pdf.name} · {pdf.pageCount} {pdf.pageCount === 1 ? "page" : "pages"}
            </p>
          )}
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progress} />
        </Panel>

        {pdf && (
          <Panel title="2. Options">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["sheet_per_page", "One sheet per page"],
                  ["single_sheet", "All pages on one sheet"],
                ] as const
              ).map(([v, label]) => (
                <Button
                  key={v}
                  type="button"
                  size="sm"
                  variant={layout === v ? "default" : "outline"}
                  aria-pressed={layout === v}
                  onClick={() => {
                    setLayout(v);
                    setResult(null);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={convertNumbers}
                onChange={(e) => {
                  setConvertNumbers(e.target.checked);
                  setResult(null);
                }}
              />
              Store amounts like 1,23,456.00 and (500) as numbers
            </label>
            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={convert}>
                <FileSpreadsheet /> Convert to Excel
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {pdf && result && (
          <Panel title="3. Preview and download">
            <p className="mb-3 text-sm text-muted-foreground">
              {result.rowCount} rows extracted
              {result.emptyPages > 0
                ? ` · ${result.emptyPages} page(s) had no selectable text`
                : ""}
              . First rows:
            </p>
            <div className="overflow-x-auto rounded border">
              <table className="w-full text-xs" data-testid="excel-preview">
                <tbody>
                  {result.preview.map((r, ri) => (
                    <tr key={ri} className="border-b last:border-0">
                      {Array.from({ length: previewCols }, (_, ci) => {
                        const v = r[ci];
                        return (
                          <td
                            key={ci}
                            className={`whitespace-nowrap px-2 py-1 ${typeof v === "number" ? "text-right tabular-nums" : ""}`}
                          >
                            {v ?? ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <DownloadBar
              data={result.blob}
              defaultName={suggestedName(pdf.name, "tables")}
              ext="xlsx"
            />
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
