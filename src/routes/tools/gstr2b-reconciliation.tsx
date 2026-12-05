import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Download, FileSpreadsheet, Play, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  detectHeaderRowIndex,
  detectReconColumns,
  extractRecordsFromRows,
  isGstr2bTransactionSheet,
  RECON_FIELD_LABELS,
  reconcileGstr2b,
  SAMPLE_GSTR2B_ROWS,
  SAMPLE_PURCHASE_ROWS,
  type RawReconRecord,
  type ReconColumnMapping,
  type ReconFieldKey,
  type ReconStatus,
} from "@/lib/calc/gst-reconciliation";
import { parseTolerance } from "@/lib/calc/gst-validator";
import { formatINR } from "@/lib/calc/numbers";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/gstr2b-reconciliation")({
  head: () => ({
    meta: [
      { title: "GSTR-2B vs Purchase Register Reconciliation — NEXORA" },
      {
        name: "description",
        content:
          "Reconcile GSTR-2B and Purchase Register Excel/CSV files in your browser. Detects mismatches, duplicates, invoice number variations and exports a multi-sheet report.",
      },
      { property: "og:title", content: "GSTR-2B vs Purchase Register Reconciliation — NEXORA" },
      {
        property: "og:description",
        content: "Browser-based GSTR-2B vs Books reconciliation with manual column mapping and Excel export.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Gstr2bReconPage,
});

interface UploadedSheetDataset {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  sheets: Record<string, unknown[][]>;
  headerRowIdx: number;
  mapping: ReconColumnMapping;
}

const STATUS_META: Record<ReconStatus, { label: string; cls: string }> = {
  exact_match: { label: "Exact Match", cls: "text-success" },
  taxable_mismatch: { label: "Taxable / Tax Mismatch", cls: "text-destructive" },
  tax_mismatch: { label: "Tax Amount Mismatch", cls: "text-destructive" },
  only_in_books: { label: "Only in Purchase Reg", cls: "text-warning-foreground" },
  only_in_2b: { label: "Only in GSTR-2B", cls: "text-warning-foreground" },
  possible_variation: { label: "Possible Inv Variation", cls: "text-primary" },
  duplicate: { label: "Duplicate", cls: "text-destructive" },
  review_required: { label: "Needs Review", cls: "text-warning-foreground" },
};

const selectCls = "mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs";

async function readSpreadsheetWorkbook(f: File): Promise<{ sheetNames: string[]; sheets: Record<string, unknown[][]> }> {
  const XLSX = await import("xlsx");
  const isCsv = f.name.toLowerCase().endsWith(".csv");
  const wb = isCsv
    ? XLSX.read((await f.text()).replace(/^\uFEFF/, ""), { type: "string", raw: true })
    : XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
  const sheets: Record<string, unknown[][]> = {};
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
    if (rows.length > 0) sheets[name] = rows;
  }
  return { sheetNames: Object.keys(sheets), sheets };
}

const ALL_2B_TXN_SHEETS = "__ALL_2B_TXN__";

function pickInitialSheet(sheetNames: string[], kind: "2b" | "books"): string {
  if (kind === "2b") {
    const txnSheets = sheetNames.filter(isGstr2bTransactionSheet);
    if (txnSheets.length >= 2) return ALL_2B_TXN_SHEETS;
    const b2b = sheetNames.find((s) => s.trim().toLowerCase() === "b2b");
    if (b2b) return b2b;
  }
  const nonReadme = sheetNames.find((s) => !s.toLowerCase().includes("read") && !s.toLowerCase().includes("summary"));
  return nonReadme ?? sheetNames[0] ?? "";
}

function getPreviewSheetName(ds: UploadedSheetDataset): string {
  if (ds.selectedSheet !== ALL_2B_TXN_SHEETS) return ds.selectedSheet;
  return ds.sheetNames.find(isGstr2bTransactionSheet) ?? ds.sheetNames[0] ?? "";
}

function buildDatasetFromRows(fileName: string, sheetNames: string[], selectedSheet: string, sheets: Record<string, unknown[][]>): UploadedSheetDataset {
  const targetSheet = selectedSheet === ALL_2B_TXN_SHEETS
    ? sheetNames.find(isGstr2bTransactionSheet) ?? sheetNames[0] ?? ""
    : selectedSheet;
  const rows = sheets[targetSheet] ?? [];
  const headerRowIdx = detectHeaderRowIndex(rows);
  const headers = (rows[headerRowIdx] ?? []).map((c) => String(c ?? "").trim());
  const mapping = detectReconColumns(headers);
  return { fileName, sheetNames, selectedSheet, sheets, headerRowIdx, mapping };
}

function Gstr2bReconPage() {
  const g2bInputRef = useRef<HTMLInputElement>(null);
  const booksInputRef = useRef<HTMLInputElement>(null);

  const [g2bData, setG2bData] = useState<UploadedSheetDataset | null>(null);
  const [booksData, setBooksData] = useState<UploadedSheetDataset | null>(null);
  const [g2bError, setG2bError] = useState<string | null>(null);
  const [booksError, setBooksError] = useState<string | null>(null);
  const [tolerance, setTolerance] = useState("1");
  const [filterStatus, setFilterStatus] = useState<"all" | ReconStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showMapping, setShowMapping] = useState(false);
  const [isSampleMode, setIsSampleMode] = useState(false);

  const parsedTol = parseTolerance(tolerance);
  const tolNum = parsedTol ?? 1;
  const tolError = parsedTol === null ? "Enter 0 or a positive number." : undefined;

  async function handleUpload(kind: "2b" | "books", file: File) {
    const setErr = kind === "2b" ? setG2bError : setBooksError;
    const setData = kind === "2b" ? setG2bData : setBooksData;
    setErr(null);
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setErr("Please upload an .xlsx, .xls, or .csv file.");
      return;
    }
    try {
      const { sheetNames, sheets } = await readSpreadsheetWorkbook(file);
      if (sheetNames.length === 0) {
        setErr("The uploaded file has no readable sheets.");
        return;
      }
      const initialSheet = pickInitialSheet(sheetNames, kind);
      const ds = buildDatasetFromRows(file.name, sheetNames, initialSheet, sheets);
      setData(ds);
      setIsSampleMode(false);
    } catch {
      setErr("Could not read this file. Check that it is not password-protected or corrupted.");
    }
  }

  function loadSamplePair() {
    setG2bError(null);
    setBooksError(null);
    setG2bData(buildDatasetFromRows("sample-gstr2b.xlsx", ["B2B"], "B2B", { B2B: SAMPLE_GSTR2B_ROWS }));
    setBooksData(buildDatasetFromRows("sample-purchase-register.xlsx", ["Purchase Register"], "Purchase Register", { "Purchase Register": SAMPLE_PURCHASE_ROWS }));
    setIsSampleMode(true);
  }

  async function downloadSample2BTemplate() {
    const g2bBlob = await buildWorkbook([
      { name: "B2B", widths: [18, 24, 15, 13, 12, 10, 12, 14, 12, 12, 12, 10], rows: SAMPLE_GSTR2B_ROWS },
    ]);
    downloadBlob(g2bBlob, "sample-gstr2b.xlsx");
  }

  async function downloadSampleBooksTemplate() {
    const prBlob = await buildWorkbook([
      { name: "Purchase Register", widths: [18, 24, 14, 13, 12, 8, 14, 12, 12, 12, 10], rows: SAMPLE_PURCHASE_ROWS },
    ]);
    downloadBlob(prBlob, "sample-purchase-register.xlsx");
  }

  function updateDatasetSheet(kind: "2b" | "books", sheetName: string) {
    const ds = kind === "2b" ? g2bData : booksData;
    const setDs = kind === "2b" ? setG2bData : setBooksData;
    if (!ds) return;
    setDs(buildDatasetFromRows(ds.fileName, ds.sheetNames, sheetName, ds.sheets));
  }

  function updateHeaderRow(kind: "2b" | "books", rowNum1: number) {
    const ds = kind === "2b" ? g2bData : booksData;
    const setDs = kind === "2b" ? setG2bData : setBooksData;
    if (!ds) return;
    const sheet = getPreviewSheetName(ds);
    const rows = ds.sheets[sheet] ?? [];
    const idx = Math.max(0, Math.min(rows.length - 1, rowNum1 - 1));
    const headers = (rows[idx] ?? []).map((c) => String(c ?? "").trim());
    setDs({ ...ds, headerRowIdx: idx, mapping: detectReconColumns(headers) });
  }

  function updateColumnMap(kind: "2b" | "books", field: ReconFieldKey, colIdx: number) {
    const ds = kind === "2b" ? g2bData : booksData;
    const setDs = kind === "2b" ? setG2bData : setBooksData;
    if (!ds) return;
    setDs({ ...ds, mapping: { ...ds.mapping, [field]: colIdx } });
  }

  const g2bMissingReq = g2bData ? RECON_FIELD_LABELS.filter((f) => f.required && g2bData.mapping[f.key] === -1).map((f) => f.label) : [];
  const booksMissingReq = booksData ? RECON_FIELD_LABELS.filter((f) => f.required && booksData.mapping[f.key] === -1).map((f) => f.label) : [];

  const recon = useMemo(() => {
    if (!g2bData || !booksData) return null;
    if (g2bMissingReq.length > 0 || booksMissingReq.length > 0) return null;
    let g2bRows: RawReconRecord[] = [];
    if (g2bData.selectedSheet === ALL_2B_TXN_SHEETS) {
      for (const sName of g2bData.sheetNames.filter(isGstr2bTransactionSheet)) {
        const sRows = g2bData.sheets[sName] ?? [];
        const hdrIdx = detectHeaderRowIndex(sRows);
        const hdrs = (sRows[hdrIdx] ?? []).map((c) => String(c ?? "").trim());
        const map = detectReconColumns(hdrs);
        if (map.gstin >= 0 && map.invoiceNo >= 0 && map.taxableValue >= 0) {
          g2bRows = g2bRows.concat(extractRecordsFromRows(sRows, hdrIdx, map, sName));
        }
      }
    } else {
      g2bRows = extractRecordsFromRows(
        g2bData.sheets[g2bData.selectedSheet] ?? [],
        g2bData.headerRowIdx,
        g2bData.mapping,
        g2bData.selectedSheet,
      );
    }
    const bookRows = extractRecordsFromRows(booksData.sheets[booksData.selectedSheet] ?? [], booksData.headerRowIdx, booksData.mapping, booksData.selectedSheet);
    return reconcileGstr2b(bookRows, g2bRows, tolNum);
  }, [g2bData, booksData, g2bMissingReq.length, booksMissingReq.length, tolNum]);

  const filteredItems = useMemo(() => {
    if (!recon) return [];
    const q = searchQuery.trim().toLowerCase();
    return recon.items.filter((item) => {
      if (filterStatus !== "all" && item.status !== filterStatus) return false;
      if (!q) return true;
      return `${item.supplierGstin} ${item.supplierName} ${item.invoiceNo} ${item.reasons.join(" ")}`.toLowerCase().includes(q);
    });
  }, [recon, filterStatus, searchQuery]);

  async function exportReport() {
    if (!recon) return;
    const s = recon.summary;
    const toRow = (item: (typeof recon.items)[number]) => [
      STATUS_META[item.status].label,
      item.supplierGstin,
      item.supplierName,
      item.invoiceNo,
      item.books?.invoiceDate ?? "",
      item.gstr2b?.invoiceDate ?? "",
      item.books?.taxableValue ?? 0,
      item.gstr2b?.taxableValue ?? 0,
      item.diffTaxable,
      item.books?.igst ?? 0,
      item.gstr2b?.igst ?? 0,
      item.diffIgst,
      item.books?.cgst ?? 0,
      item.gstr2b?.cgst ?? 0,
      item.diffCgst,
      item.books?.sgst ?? 0,
      item.gstr2b?.sgst ?? 0,
      item.diffSgst,
      item.books?.cess ?? 0,
      item.gstr2b?.cess ?? 0,
      item.diffCess,
      item.diffTotalTax,
      item.reasons.join(" | "),
      item.reviewNotes.join(" | "),
    ];

    const detailHeader = [
      "Category", "Supplier GSTIN", "Supplier Name", "Invoice / Note No", "Books Date", "2B Date",
      "Books Taxable", "2B Taxable", "Diff Taxable",
      "Books IGST", "2B IGST", "Diff IGST",
      "Books CGST", "2B CGST", "Diff CGST",
      "Books SGST", "2B SGST", "Diff SGST",
      "Books Cess", "2B Cess", "Diff Cess",
      "Diff Total Tax", "Reason", "Review Notes",
    ];
    const detailWidths = [20, 18, 24, 18, 12, 12, 14, 14, 13, 12, 12, 12, 12, 12, 12, 12, 12, 12, 10, 10, 10, 13, 42, 42];

    const summaryRows: (string | number | boolean | null)[][] = [
      ["GSTR-2B vs Purchase Register Reconciliation Summary"],
      ["Tolerance Used (₹)", tolNum],
      ["GSTR-2B Source", `${g2bData?.fileName ?? ""} (${g2bData?.selectedSheet ?? ""})`],
      ["Purchase Register Source", `${booksData?.fileName ?? ""} (${booksData?.selectedSheet ?? ""})`],
      [],
      ["Metric", "Purchase Register", "GSTR-2B", "Difference (Books - 2B)"],
      ["Document Count (net sign)", s.booksTotals.count, s.gstr2bTotals.count, s.booksTotals.count - s.gstr2bTotals.count],
      ["Taxable Value (₹)", s.booksTotals.taxableValue, s.gstr2bTotals.taxableValue, Number((s.booksTotals.taxableValue - s.gstr2bTotals.taxableValue).toFixed(2))],
      ["IGST (₹)", s.booksTotals.igst, s.gstr2bTotals.igst, Number((s.booksTotals.igst - s.gstr2bTotals.igst).toFixed(2))],
      ["CGST (₹)", s.booksTotals.cgst, s.gstr2bTotals.cgst, Number((s.booksTotals.cgst - s.gstr2bTotals.cgst).toFixed(2))],
      ["SGST (₹)", s.booksTotals.sgst, s.gstr2bTotals.sgst, Number((s.booksTotals.sgst - s.gstr2bTotals.sgst).toFixed(2))],
      ["Cess (₹)", s.booksTotals.cess, s.gstr2bTotals.cess, Number((s.booksTotals.cess - s.gstr2bTotals.cess).toFixed(2))],
      ["Total Tax (₹)", s.booksTotals.totalTax, s.gstr2bTotals.totalTax, Number((s.booksTotals.totalTax - s.gstr2bTotals.totalTax).toFixed(2))],
      [],
      ["Reconciliation Breakdown", "Count"],
      ["Exact Matches", s.counts.exact_match],
      ["Taxable Value / Tax Mismatches", s.counts.taxable_mismatch],
      ["Tax Amount Mismatches", s.counts.tax_mismatch],
      ["Possible Invoice Number Variations", s.counts.possible_variation],
      ["Only in Purchase Register", s.counts.only_in_books],
      ["Only in GSTR-2B", s.counts.only_in_2b],
      ["Duplicate Invoices", s.counts.duplicate],
      ["Needs Review (CN/DN/Amendments/Incomplete)", s.counts.review_required],
      [],
      ["Important Note", "Invoice matching alone does not determine ITC eligibility under Section 16 / 17(5) of the CGST Act. Review RCM, blocked credits, 180-day payment rule, and GSTR-2B ITC Availability separately."],
    ];

    const mismatches = recon.items.filter((i) => i.status === "taxable_mismatch" || i.status === "tax_mismatch" || i.status === "possible_variation");
    const onlyBooks = recon.items.filter((i) => i.status === "only_in_books");
    const only2b = recon.items.filter((i) => i.status === "only_in_2b");
    const dupReview = recon.items.filter((i) => i.status === "duplicate" || i.status === "review_required");

    const blob = await buildWorkbook([
      { name: "Summary", widths: [38, 18, 18, 22], rows: summaryRows },
      { name: "All Reconciliation", widths: detailWidths, rows: [detailHeader, ...recon.items.map(toRow)] },
      { name: "Mismatches & Variations", widths: detailWidths, rows: [detailHeader, ...mismatches.map(toRow)] },
      { name: "Only in Books", widths: detailWidths, rows: [detailHeader, ...onlyBooks.map(toRow)] },
      { name: "Only in GSTR-2B", widths: detailWidths, rows: [detailHeader, ...only2b.map(toRow)] },
      { name: "Duplicates & Review", widths: detailWidths, rows: [detailHeader, ...dupReview.map(toRow)] },
    ]);
    downloadBlob(blob, "gstr2b-vs-purchase-reconciliation.xlsx");
  }

  function resetAll() {
    setG2bData(null);
    setBooksData(null);
    setG2bError(null);
    setBooksError(null);
    setTolerance("1");
    setFilterStatus("all");
    setSearchQuery("");
    setShowMapping(false);
    setIsSampleMode(false);
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="GSTR-2B vs Purchase Register Reconciliation"
      intro="Upload GSTR-2B and Purchase Register Excel/CSV files to match invoices by Supplier GSTIN and normalized invoice number. Runs 100% in your browser."
      onReset={resetAll}
      instructions={[
        "Upload your GSTR-2B Excel/CSV and Purchase Register Excel/CSV (or click Load sample data to test).",
        "Verify the auto-detected sheet and column mappings, or click Adjust column mapping if your headings differ.",
        "Set your rounding tolerance (₹), filter mismatches or invoice variations, and download the multi-sheet Excel report.",
      ]}
      limitations={[
        "Invoice matching alone does not confirm ITC eligibility under Sections 16 or 17(5) of the CGST Act.",
        "Credit notes, debit notes, amendments, and RCM entries that cannot be reliably paired are flagged for manual review.",
      ]}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={loadSamplePair}>
            <Play /> Load sample data
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadSample2BTemplate}>
            <Download /> Sample 2B (.xlsx)
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadSampleBooksTemplate}>
            <Download /> Sample Purchase Reg (.xlsx)
          </Button>
          {isSampleMode && (
            <span className="rounded-md bg-warning px-2.5 py-1 text-xs font-medium text-warning-foreground">
              Sample Data Loaded
            </span>
          )}
          {(g2bData || booksData) && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowMapping((v) => !v)}>
              {showMapping ? "Hide column mapping" : "Adjust column mapping"}
            </Button>
          )}
        </div>
        <div>
          <div className="flex items-center gap-2 text-sm">
            <Label htmlFor="recon-tol">Matching tolerance (₹)</Label>
            <Input
              id="recon-tol"
              inputMode="decimal"
              className="h-8 w-20 tabular-nums"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
            />
          </div>
          <FieldError msg={tolError} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="1. Upload GSTR-2B (.xlsx / .csv)">
          <button
            type="button"
            onClick={() => g2bInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void handleUpload("2b", f);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-5 text-sm hover:bg-secondary"
          >
            <Upload className="size-5 text-muted-foreground" />
            <span className="font-medium">{g2bData ? g2bData.fileName : "Click or drop GSTR-2B Excel / CSV"}</span>
            <span className="text-xs text-muted-foreground">Supports GST portal GSTR-2B B2B/CDNR sheets & CSV exports</span>
          </button>
          <input
            ref={g2bInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUpload("2b", f);
              e.target.value = "";
            }}
          />
          {g2bError && <p role="alert" className="mt-2 text-sm text-destructive">{g2bError}</p>}
          {g2bData && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              {g2bData.sheetNames.length > 1 && (
                <label className="flex items-center gap-1.5">
                  Sheet:
                  <select
                    className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground"
                    value={g2bData.selectedSheet}
                    onChange={(e) => updateDatasetSheet("2b", e.target.value)}
                  >
                    {g2bData.sheetNames.filter(isGstr2bTransactionSheet).length >= 2 && (
                      <option value={ALL_2B_TXN_SHEETS}>
                        All 2B Transaction Sheets ({g2bData.sheetNames.filter(isGstr2bTransactionSheet).join(", ")})
                      </option>
                    )}
                    {g2bData.sheetNames.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              )}
              <span>Header row: {g2bData.headerRowIdx + 1}</span>
              <span>
                · Rows:{" "}
                {g2bData.selectedSheet === ALL_2B_TXN_SHEETS
                  ? `${g2bData.sheetNames.filter(isGstr2bTransactionSheet).length} sheets combined`
                  : Math.max(0, (g2bData.sheets[g2bData.selectedSheet]?.length ?? 1) - g2bData.headerRowIdx - 1)}
              </span>
            </div>
          )}
          {g2bMissingReq.length > 0 && (
            <p className="mt-2 text-xs text-destructive">
              Could not auto-detect: {g2bMissingReq.join(", ")}. Open &ldquo;Adjust column mapping&rdquo; above to map columns manually.
            </p>
          )}
        </Panel>

        <Panel title="2. Upload Purchase Register (.xlsx / .csv)">
          <button
            type="button"
            onClick={() => booksInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void handleUpload("books", f);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-5 text-sm hover:bg-secondary"
          >
            <FileSpreadsheet className="size-5 text-muted-foreground" />
            <span className="font-medium">{booksData ? booksData.fileName : "Click or drop Purchase Register Excel / CSV"}</span>
            <span className="text-xs text-muted-foreground">Flexible headings from Tally, Zoho, Busy, SAP, or custom Excel</span>
          </button>
          <input
            ref={booksInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUpload("books", f);
              e.target.value = "";
            }}
          />
          {booksError && <p role="alert" className="mt-2 text-sm text-destructive">{booksError}</p>}
          {booksData && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              {booksData.sheetNames.length > 1 && (
                <label className="flex items-center gap-1.5">
                  Sheet:
                  <select
                    className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground"
                    value={booksData.selectedSheet}
                    onChange={(e) => updateDatasetSheet("books", e.target.value)}
                  >
                    {booksData.sheetNames.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
              )}
              <span>Header row: {booksData.headerRowIdx + 1}</span>
              <span>· Rows: {Math.max(0, (booksData.sheets[booksData.selectedSheet]?.length ?? 1) - booksData.headerRowIdx - 1)}</span>
            </div>
          )}
          {booksMissingReq.length > 0 && (
            <p className="mt-2 text-xs text-destructive">
              Could not auto-detect: {booksMissingReq.join(", ")}. Open &ldquo;Adjust column mapping&rdquo; above to map columns manually.
            </p>
          )}
        </Panel>
      </div>

      {(showMapping || g2bMissingReq.length > 0 || booksMissingReq.length > 0) && (g2bData || booksData) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {[
            { kind: "2b" as const, title: "GSTR-2B Column Mapping", ds: g2bData },
            { kind: "books" as const, title: "Purchase Register Column Mapping", ds: booksData },
          ].map(({ kind, title, ds }) => {
            if (!ds) return null;
            const sheet = getPreviewSheetName(ds);
            const rows = ds.sheets[sheet] ?? [];
            const headers = (rows[ds.headerRowIdx] ?? []).map((c, idx) => String(c ?? "").trim() || `Column ${idx + 1}`);
            return (
              <Panel key={kind} title={title}>
                <div className="mb-3 flex items-center gap-2 text-xs">
                  <Label htmlFor={`hdr-${kind}`}>Header row #</Label>
                  <Input
                    id={`hdr-${kind}`}
                    type="number"
                    min={1}
                    max={Math.max(1, rows.length)}
                    className="h-8 w-20"
                    value={ds.headerRowIdx + 1}
                    onChange={(e) => updateHeaderRow(kind, Number(e.target.value) || 1)}
                  />
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {RECON_FIELD_LABELS.map((f) => (
                    <div key={f.key}>
                      <Label className="text-xs">
                        {f.label} {f.required ? "*" : ""}
                      </Label>
                      <select
                        className={selectCls}
                        value={ds.mapping[f.key]}
                        onChange={(e) => updateColumnMap(kind, f.key, Number(e.target.value))}
                      >
                        <option value={-1}>— Not mapped —</option>
                        {headers.map((h, i) => (
                          <option key={i} value={i}>{h}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {recon && (
        <div className="mt-6 space-y-6">
          <Panel
            title="Reconciliation Summary"
            action={
              <Button size="sm" variant="outline" onClick={exportReport}>
                <Download /> Download Excel report
              </Button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="py-2 font-medium">Summary Totals</th>
                    <th className="py-2 text-right font-medium">Purchase Register</th>
                    <th className="py-2 text-right font-medium">GSTR-2B</th>
                    <th className="py-2 text-right font-medium">Difference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  <tr>
                    <td className="py-2">Documents Parsed</td>
                    <td className="py-2 text-right">{recon.summary.booksTotals.count}</td>
                    <td className="py-2 text-right">{recon.summary.gstr2bTotals.count}</td>
                    <td className="py-2 text-right">{recon.summary.booksTotals.count - recon.summary.gstr2bTotals.count}</td>
                  </tr>
                  <tr>
                    <td className="py-2">Taxable Value</td>
                    <td className="py-2 text-right">₹{formatINR(recon.summary.booksTotals.taxableValue)}</td>
                    <td className="py-2 text-right">₹{formatINR(recon.summary.gstr2bTotals.taxableValue)}</td>
                    <td className="py-2 text-right font-medium">
                      ₹{formatINR(recon.summary.booksTotals.taxableValue - recon.summary.gstr2bTotals.taxableValue)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2">IGST</td>
                    <td className="py-2 text-right">₹{formatINR(recon.summary.booksTotals.igst)}</td>
                    <td className="py-2 text-right">₹{formatINR(recon.summary.gstr2bTotals.igst)}</td>
                    <td className="py-2 text-right">₹{formatINR(recon.summary.booksTotals.igst - recon.summary.gstr2bTotals.igst)}</td>
                  </tr>
                  <tr>
                    <td className="py-2">CGST + SGST</td>
                    <td className="py-2 text-right">
                      ₹{formatINR(recon.summary.booksTotals.cgst + recon.summary.booksTotals.sgst)}
                    </td>
                    <td className="py-2 text-right">
                      ₹{formatINR(recon.summary.gstr2bTotals.cgst + recon.summary.gstr2bTotals.sgst)}
                    </td>
                    <td className="py-2 text-right">
                      ₹{formatINR(
                        recon.summary.booksTotals.cgst +
                          recon.summary.booksTotals.sgst -
                          (recon.summary.gstr2bTotals.cgst + recon.summary.gstr2bTotals.sgst),
                      )}
                    </td>
                  </tr>
                  <tr className="bg-secondary/60 font-semibold text-primary">
                    <td className="px-2 py-2.5">Total Tax (IGST + CGST + SGST + Cess)</td>
                    <td className="px-2 py-2.5 text-right">₹{formatINR(recon.summary.booksTotals.totalTax)}</td>
                    <td className="px-2 py-2.5 text-right">₹{formatINR(recon.summary.gstr2bTotals.totalTax)}</td>
                    <td className="px-2 py-2.5 text-right">
                      ₹{formatINR(recon.summary.booksTotals.totalTax - recon.summary.gstr2bTotals.totalTax)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(
                [
                  ["all", "All Items", recon.summary.totalItems],
                  ["exact_match", "Exact Matches", recon.summary.counts.exact_match],
                  ["taxable_mismatch", "Taxable Mismatch", recon.summary.counts.taxable_mismatch],
                  ["tax_mismatch", "Tax Mismatch", recon.summary.counts.tax_mismatch],
                  ["possible_variation", "Inv No Variations", recon.summary.counts.possible_variation],
                  ["only_in_books", "Only in Books", recon.summary.counts.only_in_books],
                  ["only_in_2b", "Only in GSTR-2B", recon.summary.counts.only_in_2b],
                  ["duplicate", "Duplicates", recon.summary.counts.duplicate],
                  ["review_required", "Needs Review", recon.summary.counts.review_required],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterStatus(key)}
                  className={`rounded-lg border p-3 text-left transition-colors ${
                    filterStatus === key ? "border-primary bg-secondary" : "border-border bg-card hover:bg-secondary/50"
                  }`}
                >
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="font-display text-xl font-bold tabular-nums text-primary">{count}</p>
                </button>
              ))}
            </div>

            <div className="mt-4 flex gap-2 rounded-lg bg-warning p-3 text-xs text-warning-foreground">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                Invoice matching alone does not determine ITC eligibility under Sections 16 &amp; 17(5) of the CGST Act. Review Reverse Charge (RCM), GSTR-2B &ldquo;ITC Availability&rdquo;, credit notes, amendments, and 180-day payment rules separately.
              </span>
            </div>
          </Panel>

          <Panel
            title={`Invoice-Level Details (${filteredItems.length})`}
            action={
              <Input
                placeholder="Search GSTIN, party, invoice..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 w-56 text-xs"
              />
            }
          >
            <div className="max-h-[520px] overflow-auto">
              <table className="w-full text-xs tabular-nums">
                <thead>
                  <tr className="bg-secondary text-left font-semibold text-primary">
                    <th className="px-2 py-2">Status</th>
                    <th className="px-2 py-2">Supplier GSTIN</th>
                    <th className="px-2 py-2">Party</th>
                    <th className="px-2 py-2">Invoice No</th>
                    <th className="px-2 py-2 text-right">Books Taxable</th>
                    <th className="px-2 py-2 text-right">2B Taxable</th>
                    <th className="px-2 py-2 text-right">Diff Tax</th>
                    <th className="px-2 py-2">Remarks / Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.slice(0, 150).map((item) => {
                    const meta = STATUS_META[item.status];
                    return (
                      <tr key={item.id} className="border-t border-border align-top">
                        <td className={`whitespace-nowrap px-2 py-2 font-semibold ${meta.cls}`}>{meta.label}</td>
                        <td className="whitespace-nowrap px-2 py-2 font-mono">{item.supplierGstin}</td>
                        <td className="px-2 py-2">{item.supplierName || "—"}</td>
                        <td className="whitespace-nowrap px-2 py-2">{item.invoiceNo}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right">
                          {item.books ? `₹${formatINR(item.books.taxableValue)}` : "—"}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right">
                          {item.gstr2b ? `₹${formatINR(item.gstr2b.taxableValue)}` : "—"}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right font-medium">
                          ₹{formatINR(item.diffTotalTax)}
                        </td>
                        <td className="px-2 py-2">
                          <p>{item.reasons.join(" · ")}</p>
                          {item.reviewNotes.length > 0 && (
                            <p className="mt-0.5 text-warning-foreground">{item.reviewNotes.join(" · ")}</p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-muted-foreground">
                        No records match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {filteredItems.length > 150 && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Showing first 150 of {filteredItems.length} rows. Download the Excel report to view all records.
                </p>
              )}
            </div>
          </Panel>
        </div>
      )}
    </ToolShell>
  );
}
