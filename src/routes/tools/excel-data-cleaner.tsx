import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { cleanGrid, DEFAULT_OPTIONS, type CleanOptions, type CleanStats, type Grid } from "@/lib/calc/excel-clean";
import { dateToIsoLocal } from "@/lib/calc/numbers";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/excel-data-cleaner")({
  head: () => ({
    meta: [
      { title: "Excel Data Cleaner — NEXORA" },
      { name: "description", content: "Clean ledgers, party lists and bank exports in your browser, with before-and-after statistics." },
      { property: "og:title", content: "Excel Data Cleaner — NEXORA" },
      { property: "og:description", content: "Trim, de-duplicate and fix numbers in XLSX/CSV files, with a cleaning report." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CleanerPage,
});

const OPTIONS: { key: keyof CleanOptions; label: string }[] = [
  { key: "trim", label: "Trim extra spaces in every cell" },
  { key: "removeEmptyRows", label: "Remove empty rows" },
  { key: "removeEmptyCols", label: "Remove empty columns" },
  { key: "removeDuplicates", label: "Remove duplicate rows (case-insensitive)" },
  { key: "convertNumbers", label: "Convert numbers stored as text (₹, commas, brackets)" },
  { key: "tidyHeaders", label: "Tidy headers (title case, fill blanks, de-duplicate)" },
];
const MAX = 10 * 1024 * 1024;

function CleanerPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{
    name: string;
    sheetNames: string[];
    selectedSheet: string;
    sheets: Record<string, Grid>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opts, setOpts] = useState<CleanOptions>(DEFAULT_OPTIONS);
  const [includeOriginal, setIncludeOriginal] = useState(false);
  const [result, setResult] = useState<{ grid: Grid; stats: CleanStats } | null>(null);

  async function load(f: File) {
    setError(null); setResult(null); setFile(null);
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) { setError("Please choose an .xlsx, .xls or .csv file."); return; }
    if (f.size > MAX) { setError("File is larger than 10 MB."); return; }
    try {
      const XLSX = await import("xlsx");
      const isCsv = f.name.toLowerCase().endsWith(".csv");
      // CSV is decoded as UTF-8 text so ₹ and Indian names survive; spreadsheets are read as binary.
      const wb = isCsv
        ? XLSX.read((await f.text()).replace(/^\uFEFF/, ""), { type: "string", raw: true })
        : XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
      const sheets: Record<string, Grid> = {};
      for (const name of wb.SheetNames) {
        const ws = wb.Sheets[name];
        if (!ws) continue;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, raw: true, blankrows: true });
        const grid: Grid = rows.map((r) =>
          r.map((c) =>
            c instanceof Date
              ? dateToIsoLocal(c)
              : typeof c === "string" || typeof c === "number" || typeof c === "boolean"
                ? c
                : null,
          ),
        );
        if (grid.length > 0) sheets[name] = grid;
      }
      const sheetNames = Object.keys(sheets);
      if (sheetNames.length === 0) {
        setError(wb.SheetNames.length === 0 ? "The file has no sheets." : "All sheets in this file are empty.");
        return;
      }
      setFile({ name: f.name, sheetNames, selectedSheet: sheetNames[0]!, sheets });
    } catch {
      setError("Couldn't read this file. Check it opens in Excel and isn't password-protected.");
    }
  }

  const activeGrid = file ? (file.sheets[file.selectedSheet] ?? []) : [];

  async function download() {
    if (!result || !file) return;
    const s = result.stats;
    const exportSheets = [
      { name: "Cleaned data", rows: result.grid },
      { name: "Cleaning report", widths: [36, 12, 12], rows: [
        ["Measure", "Before", "After"],
        ["Worksheet cleaned", file.selectedSheet, "—"],
        ["Data rows (excluding header)", s.before.dataRows, s.after.dataRows],
        ["Columns", s.before.columns, s.after.columns],
        ["Blank cells", s.before.blankCells, s.after.blankCells],
        ["Numbers stored as text", s.before.textNumbers, s.after.textNumbers],
        [], ["Action", "Count"],
        ["Cells trimmed", s.cellsTrimmed], ["Empty rows removed", s.emptyRowsRemoved], ["Empty columns removed", s.emptyColsRemoved],
        ["Duplicate rows removed", s.duplicatesRemoved], ["Text converted to numbers", s.numbersConverted], ["Headers renamed", s.headersChanged],
      ] },
      ...(includeOriginal ? [{ name: "Original Data", rows: activeGrid }] : []),
    ];
    const blob = await buildWorkbook(exportSheets);
    downloadBlob(blob, file.name.replace(/\.(xlsx|xls|csv)$/i, "") + "-cleaned.xlsx");
  }

  const shown = result?.grid ?? activeGrid;
  const s = result?.stats;

  function resetAll() {
    setFile(null);
    setError(null);
    setOpts(DEFAULT_OPTIONS);
    setIncludeOriginal(false);
    setResult(null);
  }

  return (
    <ToolShell
      category="Excel & Data"
      title="Excel Data Cleaner"
      intro="Upload a ledger, party list or bank statement export. Files are processed in your browser and never uploaded to a server. Choose any non-empty worksheet; the first row is treated as headers."
      onReset={resetAll}
      instructions={[
        "Upload a .xlsx, .xls, or UTF-8 .csv file (up to 10 MB) and choose the worksheet if your workbook has multiple sheets.",
        "Select the cleaning rules you want applied (trim spaces, remove blanks/duplicates, convert text numbers, tidy headers).",
        "Click Clean data to inspect before-and-after metrics, then download the cleaned Excel file (optionally including an Original Data backup sheet).",
      ]}
      limitations={[
        "Treats row 1 of the selected worksheet as the header row; delete banner title rows first if row 1 is not the header.",
        "Leading-zero codes (bank account numbers, PIN codes), + prefixed phone numbers, and 12+ digit numeric IDs (Aadhaar, cards, UTRs) are intentionally preserved as text.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div className="space-y-6">
          <Panel title="1. Upload file">
            <button type="button" onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void load(f); }}
              className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-sm hover:bg-secondary">
              <Upload className="size-6 text-muted-foreground" />
              <span className="font-medium">{file ? file.name : "Click or drop .xlsx / .csv"}</span>
              <span className="text-xs text-muted-foreground">Max 10 MB</span>
            </button>
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" data-testid="file-input"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ""; }} />
            {file && file.sheetNames.length > 1 && (
              <label className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Worksheet:</span>
                <select
                  className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                  value={file.selectedSheet}
                  onChange={(e) => {
                    setFile({ ...file, selectedSheet: e.target.value });
                    setResult(null);
                  }}
                >
                  {file.sheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            )}
            {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
          </Panel>
          <Panel title="2. Cleaning options">
            <div className="space-y-3">
              {OPTIONS.map((o) => (
                <label key={o.key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={opts[o.key]} onCheckedChange={(v) => setOpts({ ...opts, [o.key]: v === true })} />{o.label}
                </label>
              ))}
              <label className="flex items-center gap-2 border-t border-border pt-3 text-sm">
                <Checkbox checked={includeOriginal} onCheckedChange={(v) => setIncludeOriginal(v === true)} />
                Include untouched &quot;Original Data&quot; worksheet in download
              </label>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button disabled={!file || activeGrid.length === 0} onClick={() => file && setResult(cleanGrid(activeGrid, opts))}>Clean data</Button>
              {result && <Button variant="outline" onClick={download}><Download /> Download cleaned Excel</Button>}
            </div>
          </Panel>
        </div>
        <div className="space-y-6">
          {s && (
            <Panel title="Before and after">
              <table className="w-full text-sm tabular-nums" data-testid="stats-table">
                <thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">Measure</th><th className="font-medium">Before</th><th className="font-medium">After</th></tr></thead>
                <tbody>
                  {([["Data rows", s.before.dataRows, s.after.dataRows], ["Columns", s.before.columns, s.after.columns],
                    ["Blank cells", s.before.blankCells, s.after.blankCells], ["Numbers stored as text", s.before.textNumbers, s.after.textNumbers]] as const).map(([l, b, a]) => (
                    <tr key={l} className="border-t border-border"><td className="py-1.5">{l}</td><td>{b}</td><td className="font-semibold">{a}</td></tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                {([["Cells trimmed", s.cellsTrimmed], ["Empty rows removed", s.emptyRowsRemoved], ["Empty columns removed", s.emptyColsRemoved],
                  ["Duplicates removed", s.duplicatesRemoved], ["Text → numbers", s.numbersConverted], ["Headers renamed", s.headersChanged]] as const).map(([l, n]) => (
                  <div key={l} className="rounded-lg bg-secondary p-2"><p className="text-muted-foreground">{l}</p><p className="font-display text-lg font-bold tabular-nums text-primary">{n}</p></div>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Leading-zero codes, + phone numbers, and 12+ digit numeric IDs (such as Aadhaar or cards) are kept as text.</p>
            </Panel>
          )}
          <Panel title={result ? "Preview (cleaned)" : "Preview"}>
            {shown.length === 0 ? <p className="text-sm text-muted-foreground">Upload a file to see a preview.</p> : (
              <div className="max-h-[480px] overflow-auto">
                <table className="w-full text-xs">
                  <tbody>
                    {shown.slice(0, 50).map((r, i) => (
                      <tr key={i} className={i === 0 ? "bg-secondary font-semibold" : "border-t border-border"}>
                        {r.map((c, j) => <td key={j} className={`whitespace-nowrap px-2 py-1 ${typeof c === "number" ? "text-right tabular-nums" : ""}`}>{c === null ? "" : String(c)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {shown.length > 50 && <p className="mt-2 text-xs text-muted-foreground">Showing first 50 of {shown.length} rows.</p>}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
