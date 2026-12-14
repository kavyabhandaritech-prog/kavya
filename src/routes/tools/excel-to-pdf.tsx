import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FileText } from "lucide-react";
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
import type { SheetForPdf, SheetsToPdfOptions } from "@/lib/calc/pdf-table";

export const Route = createFileRoute("/tools/excel-to-pdf")({
  head: () => ({
    meta: [
      { title: "Excel to PDF — NEXORA" },
      {
        name: "description",
        content:
          "Convert Excel (.xlsx) sheets into a clean, paginated PDF table in your browser. No upload.",
      },
      { property: "og:title", content: "Excel to PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ExcelToPdfPage,
});

const MAX_FILE_BYTES = 30 * 1024 * 1024;

function ExcelToPdfPage() {
  const [book, setBook] = useState<{ name: string; sheets: SheetForPdf[] } | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [opts, setOpts] = useState<SheetsToPdfOptions>({
    pageSize: "A4",
    orientation: "portrait",
    gridlines: true,
    fitToWidth: true,
    repeatHeader: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ bytes: Uint8Array; pageCount: number } | null>(null);

  function update<K extends keyof SheetsToPdfOptions>(key: K, value: SheetsToPdfOptions[K]) {
    setOpts((o) => ({ ...o, [key]: value }));
    setResult(null);
  }

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setResult(null);
    setBook(null);
    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(f.name))
      return setError(`"${f.name}" is not an Excel file (.xlsx, .xls or .csv).`);
    if (f.size === 0) return setError(`"${f.name}" is empty.`);
    if (f.size > MAX_FILE_BYTES) return setError(`"${f.name}" is larger than 30 MB.`);
    setBusy(true);
    try {
      const XLSX = await import("xlsx");
      const wb = /\.csv$/i.test(f.name)
        ? XLSX.read(await f.text(), { type: "string" })
        : XLSX.read(await f.arrayBuffer(), { type: "array" });
      const sheets: SheetForPdf[] = wb.SheetNames.map((name) => {
        const ws = wb.Sheets[name];
        if (!ws || !ws["!ref"]) return { name, rows: [] };
        const text = XLSX.utils.sheet_to_json<string[]>(ws, {
          header: 1,
          raw: false,
          defval: "",
          blankrows: true,
        });
        const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, {
          header: 1,
          raw: true,
          defval: null,
          blankrows: true,
        });
        const numericCols = new Set<number>();
        const nCols = Math.max(0, ...raw.map((r) => r.length));
        for (let c = 0; c < nCols; c++) {
          let nums = 0;
          let other = 0;
          for (const r of raw.slice(1)) {
            const v = r[c];
            if (typeof v === "number") nums++;
            else if (v !== null && v !== "") other++;
          }
          if (nums > 0 && nums >= other) numericCols.add(c);
        }
        return { name, rows: text.map((r) => r.map((c) => String(c ?? ""))), numericCols };
      });
      const withData = sheets.filter((s) => s.rows.some((r) => r.some((c) => c.trim() !== "")));
      if (withData.length === 0) return setError("This workbook has no data to convert.");
      setBook({ name: f.name, sheets });
      setChosen(new Set(withData.map((s) => s.name)));
    } catch {
      setError(
        `Could not read "${f.name}". If it's password-protected, remove the password in Excel first.`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function convert() {
    if (!book) return;
    setBusy(true);
    setError(null);
    try {
      const { sheetsToPdf } = await import("@/lib/calc/pdf-table");
      const res = await sheetsToPdf(
        book.sheets.filter((s) => chosen.has(s.name)),
        opts,
      );
      if (!res.ok) return setError(res.error);
      setResult(res);
    } finally {
      setBusy(false);
    }
  }

  const toggleBtn = (active: boolean, label: string, onClick: () => void) => (
    <Button
      key={label}
      type="button"
      size="sm"
      variant={active ? "default" : "outline"}
      aria-pressed={active}
      onClick={onClick}
    >
      {label}
    </Button>
  );

  return (
    <ToolShell
      category="PDF & Documents"
      title="Excel to PDF"
      intro="Turn spreadsheet sheets into a tidy PDF table with page breaks, gridlines and a repeated header row. The workbook is read in your browser and never uploaded."
      onReset={() => {
        setBook(null);
        setResult(null);
        setError(null);
      }}
      instructions={[
        "Upload an .xlsx, .xls or .csv file.",
        "Pick the sheets to include, page size and orientation.",
        "Click Convert to PDF, set the file name, and download.",
      ]}
      limitations={[
        "Values are printed as Excel formats them; cell colours, charts and images are not carried over.",
        "Symbols outside the standard PDF font (e.g. ₹) are written as text equivalents such as Rs.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Excel">
          <FileDropZone
            accept=".xlsx,.xlsm,.xls,.csv"
            label="Drop an Excel file here or click to browse"
            hint="Up to 30 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={busy ? "Working..." : ""} />
        </Panel>

        {book && (
          <Panel title="2. Options">
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-sm font-medium">Sheets</p>
                <div className="flex flex-wrap gap-3">
                  {book.sheets.map((s) => (
                    <label key={s.name} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={chosen.has(s.name)}
                        disabled={s.rows.length === 0}
                        onChange={() => {
                          setResult(null);
                          setChosen((prev) => {
                            const next = new Set(prev);
                            if (next.has(s.name)) next.delete(s.name);
                            else next.add(s.name);
                            return next;
                          });
                        }}
                      />
                      {s.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-24 text-sm font-medium">Page size</span>
                {(["A4", "Letter", "Legal"] as const).map((p) =>
                  toggleBtn(opts.pageSize === p, p, () => update("pageSize", p)),
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-24 text-sm font-medium">Orientation</span>
                {toggleBtn(opts.orientation === "portrait", "Portrait", () =>
                  update("orientation", "portrait"),
                )}
                {toggleBtn(opts.orientation === "landscape", "Landscape", () =>
                  update("orientation", "landscape"),
                )}
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={opts.fitToWidth}
                    onChange={(e) => update("fitToWidth", e.target.checked)}
                  />
                  Fit all columns on one page width
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={opts.gridlines}
                    onChange={(e) => update("gridlines", e.target.checked)}
                  />
                  Gridlines
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={opts.repeatHeader}
                    onChange={(e) => update("repeatHeader", e.target.checked)}
                  />
                  Repeat first row on each page
                </label>
              </div>
            </div>
            <ActionFooterBar>
              <Button type="button" disabled={busy || chosen.size === 0} onClick={convert}>
                <FileText /> Convert to PDF
              </Button>
            </ActionFooterBar>
            {result && (
              <>
                <p className="mt-4 text-sm text-success">
                  Created {result.pageCount} {result.pageCount === 1 ? "page" : "pages"}.
                </p>
                <DownloadBar
                  data={result.bytes}
                  defaultName={suggestedName(book.name, "")}
                  ext="pdf"
                />
              </>
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
