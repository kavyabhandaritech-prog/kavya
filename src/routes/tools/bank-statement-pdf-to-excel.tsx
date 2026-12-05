import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  BANK_FORMAT_OPTIONS,
  SAMPLE_BANK_STATEMENT_LINES,
  buildBankStatementCsv,
  parseBankStatementLines,
  reconcileBankTransactions,
  type BankFormatPreset,
  type ExtractedBankTransaction,
  type StatementMetadata,
} from "@/lib/calc/bank-statement";
import { formatINR, parseNumber } from "@/lib/calc/numbers";
import { createSampleBankStatementPdf } from "@/lib/calc/pdf-tools";
import { PdfAccessError, extractPdfStatementLines } from "@/lib/pdf-browser";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/bank-statement-pdf-to-excel")({
  head: () => ({
    meta: [
      { title: "Bank Statement PDF to Excel — NEXORA" },
      {
        name: "description",
        content:
          "Convert multi-page Indian bank statement PDFs to Excel and CSV locally in your browser with balance reconciliation and OCR review alerts.",
      },
      { property: "og:title", content: "Bank Statement PDF to Excel — NEXORA" },
      {
        property: "og:description",
        content: "Extract bank transactions, verify running & closing balances, edit entries inline and export Excel or CSV.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BankStatementPdfPage,
});

type RowFilter = "all" | "needs_review" | "balance_mismatch" | "ocr";
const PAGE_SIZE = 50;
const MAX_PDF_BYTES = 40 * 1024 * 1024;

function NumericCellInput({
  ariaLabel,
  value,
  widthClass = "w-24",
  onCommit,
}: {
  ariaLabel: string;
  value: number | null;
  widthClass?: string;
  onCommit: (nextVal: number | null) => void;
}) {
  const formatted = value !== null ? value.toFixed(2) : "";
  const [draft, setDraft] = useState(formatted);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(formatted);
    setInvalid(false);
  }, [formatted]);

  function commit() {
    const trimmed = draft.trim();
    if (trimmed === "") {
      setInvalid(false);
      if (value !== null) onCommit(null);
      return;
    }
    const p = parseNumber(trimmed);
    if (p.kind === "ok") {
      setInvalid(false);
      onCommit(p.value);
      setDraft(p.value.toFixed(2));
    } else {
      // Revert invalid input visually back to last valid numeric value after brief red state
      setInvalid(true);
      setDraft(formatted);
    }
  }

  return (
    <input
      aria-label={ariaLabel}
      aria-invalid={invalid}
      title={invalid ? "Enter a valid number — reverted to last valid value" : undefined}
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        if (invalid) setInvalid(false);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
      className={`${widthClass} rounded border px-1.5 py-1 text-right font-mono text-xs tabular-nums ${
        invalid ? "border-destructive bg-destructive/10" : "border-input bg-background"
      }`}
    />
  );
}

function BankStatementPdfPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [bankFormat, setBankFormat] = useState<BankFormatPreset>("generic");
  const [runOcrOnEmpty, setRunOcrOnEmpty] = useState(true);
  const [forceOcr, setForceOcr] = useState(false);

  const [fileName, setFileName] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [metadata, setMetadata] = useState<StatementMetadata | null>(null);
  const [openingInput, setOpeningInput] = useState<string>("");
  const [closingInput, setClosingInput] = useState<string>("");
  const [rawRows, setRawRows] = useState<ExtractedBankTransaction[]>([]);

  const [filter, setFilter] = useState<RowFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageIdx, setPageIdx] = useState(0);
  const [loadSeq, setLoadSeq] = useState(0);

  const openingOverride = useMemo(() => {
    const p = parseNumber(openingInput);
    return p.kind === "ok" ? p.value : null;
  }, [openingInput]);

  const closingOverride = useMemo(() => {
    const p = parseNumber(closingInput);
    return p.kind === "ok" ? p.value : null;
  }, [closingInput]);

  const reconciled = useMemo(() => {
    return reconcileBankTransactions(rawRows, {
      openingBalancePrinted: openingOverride,
      closingBalancePrinted: closingOverride,
    });
  }, [rawRows, openingOverride, closingOverride]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reconciled.transactions.filter((r) => {
      if (filter === "needs_review" && !r.uncertain && !r.balanceMismatch) return false;
      if (filter === "balance_mismatch" && !r.balanceMismatch) return false;
      if (filter === "ocr" && r.source !== "ocr") return false;
      if (!q) return true;
      return (
        r.date.toLowerCase().includes(q) ||
        r.narration.toLowerCase().includes(q) ||
        r.refNo.toLowerCase().includes(q)
      );
    });
  }, [reconciled.transactions, filter, searchQuery]);

  const totalTablePages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePageIdx = Math.min(pageIdx, totalTablePages - 1);
  const pagedRows = filteredRows.slice(safePageIdx * PAGE_SIZE, (safePageIdx + 1) * PAGE_SIZE);

  async function processFile(f: File) {
    setError(null);
    setWarnings([]);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError("Unsupported format. Please upload a .pdf bank statement file.");
      return;
    }
    if (f.size > MAX_PDF_BYTES) {
      setError("PDF exceeds the 40 MB browser safety limit. Split the statement into smaller periods and retry.");
      return;
    }

    setLoading(true);
    setProgressText("Opening PDF locally...");
    setProgressPct(0);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const extracted = await extractPdfStatementLines(bytes, f.name, {
        runOcrOnEmptyPages: runOcrOnEmpty,
        forceOcr,
        onProgress: (p) => {
          setProgressText(p.stage);
          setProgressPct(p.totalPages > 0 ? Math.round((p.page / p.totalPages) * 100) : null);
        },
      });

      const parsed = parseBankStatementLines(extracted.lines, { bankFormat });
      setFileName(f.name);
      setMetadata({
        ...parsed.metadata,
        pagesProcessed: extracted.pageCount,
        ocrPagesCount: extracted.ocrPages,
      });
      setOpeningInput(
        parsed.metadata.openingBalancePrinted !== null ? parsed.metadata.openingBalancePrinted.toFixed(2) : "",
      );
      setClosingInput(
        parsed.metadata.closingBalancePrinted !== null ? parsed.metadata.closingBalancePrinted.toFixed(2) : "",
      );
      setRawRows(parsed.transactions);
      setWarnings(parsed.warnings);
      setFilter("all");
      setPageIdx(0);
      setLoadSeq((n) => n + 1);
    } catch (err) {
      if (err instanceof PdfAccessError) {
        setError(err.message);
      } else {
        setError("Could not process this PDF file. Please verify it is a valid bank statement PDF.");
      }
      setRawRows([]);
      setMetadata(null);
    } finally {
      setLoading(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  function loadSampleParsed() {
    setError(null);
    const parsed = parseBankStatementLines(SAMPLE_BANK_STATEMENT_LINES, { bankFormat: "hdfc" });
    setBankFormat("hdfc");
    setFileName("sample-hdfc-statement.pdf (demo)");
    setMetadata(parsed.metadata);
    setOpeningInput(
      parsed.metadata.openingBalancePrinted !== null ? parsed.metadata.openingBalancePrinted.toFixed(2) : "",
    );
    setClosingInput(
      parsed.metadata.closingBalancePrinted !== null ? parsed.metadata.closingBalancePrinted.toFixed(2) : "",
    );
    setRawRows(parsed.transactions);
    setWarnings(parsed.warnings);
    setFilter("all");
    setPageIdx(0);
    setLoadSeq((n) => n + 1);
  }

  async function downloadSamplePdf() {
    const bytes = await createSampleBankStatementPdf();
    downloadBlob(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), "sample-bank-statement-hdfc.pdf");
  }

  function resetAll() {
    setBankFormat("generic");
    setRunOcrOnEmpty(true);
    setForceOcr(false);
    setFileName("");
    setError(null);
    setWarnings([]);
    setMetadata(null);
    setOpeningInput("");
    setClosingInput("");
    setRawRows([]);
    setFilter("all");
    setSearchQuery("");
    setPageIdx(0);
  }

  function updateRow(id: string, patch: Partial<ExtractedBankTransaction>) {
    setRawRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function addBlankRow() {
    const newId = `txn-manual-${Date.now()}`;
    setRawRows((prev) => [
      ...prev,
      {
        id: newId,
        page: metadata?.pagesProcessed || 1,
        date: "",
        rawDate: "",
        valueDate: "",
        narration: "",
        refNo: "",
        debit: null,
        credit: null,
        balance: null,
        source: "pdf_text",
        ocrConfidence: null,
        uncertain: true,
        balanceMismatch: false,
        expectedBalance: null,
        reviewReasons: ["Manually added row — enter date and amount"],
        reviewed: false,
      },
    ]);
  }

  function deleteRow(id: string) {
    setRawRows((prev) => prev.filter((r) => r.id !== id));
  }

  async function exportExcel() {
    const s = reconciled.summary;
    const txns = reconciled.transactions;
    const base = (fileName || "bank-statement").replace(/\.(pdf|demo).*$/i, "").replace(/[^a-zA-Z0-9_-]+/g, "-");

    const txnRows: (string | number | boolean | null)[][] = [
      [
        "Page",
        "Date",
        "Value Date",
        "Narration / Particulars",
        "Cheque / Ref No",
        "Debit (INR)",
        "Credit (INR)",
        "Balance (INR)",
        "Source",
        "OCR Confidence (%)",
        "Status",
        "Review Notes",
      ],
      ...txns.map((r) => [
        r.page,
        r.date,
        r.valueDate || null,
        r.narration,
        r.refNo || null,
        r.debit,
        r.credit,
        r.balance,
        r.source === "ocr" ? "OCR" : "PDF Text",
        r.ocrConfidence !== null ? Math.round(r.ocrConfidence) : null,
        r.balanceMismatch ? "Balance Mismatch" : r.uncertain ? "Needs Review" : r.reviewed ? "Reviewed" : "OK",
        r.reviewReasons.join("; ") || null,
      ]),
    ];

    const summaryRows: (string | number | boolean | null)[][] = [
      ["Bank Statement Extraction & Reconciliation Summary", ""],
      ["Source File", fileName || "Sample"],
      ["Bank Format Selected", BANK_FORMAT_OPTIONS.find((b) => b.id === bankFormat)?.label ?? bankFormat],
      ["Account Hint", metadata?.accountHint || "Not detected"],
      ["Period Hint", metadata?.periodHint || "Not detected"],
      ["Pages Processed", metadata?.pagesProcessed ?? 1],
      ["Pages Using Local OCR", metadata?.ocrPagesCount ?? 0],
      ["Extracted Transactions", s.transactionCount],
      [],
      ["Opening Balance (Effective)", s.openingBalanceEffective],
      ["Opening Balance Source", s.openingBalanceSource],
      ["Total Credits (+)", s.totalCredit],
      ["Total Debits (-)", s.totalDebit],
      ["Expected Closing Balance (Opening + Cr - Dr)", s.expectedClosingBalance],
      ["Closing Balance (Printed / Last Row)", s.closingBalancePrinted ?? s.lastRowBalance],
      ["Closing Balance Variance", s.closingDifference],
      ["Running Balance Sequence Breaks", s.sequenceBreakCount],
      ["Rows Flagged for Review / OCR Alert", s.uncertainCount],
      ["Overall Math Reconciliation", s.mathReconciles ? "Reconciled" : "Requires Manual Review"],
    ];

    const alertRows: (string | number | boolean | null)[][] = [
      ["Row #", "Page", "Date", "Narration", "Debit", "Credit", "Extracted Balance", "Expected Balance", "Alert Reasons"],
      ...txns
        .map((r, idx) => ({ r, idx: idx + 1 }))
        .filter(({ r }) => r.uncertain || r.balanceMismatch)
        .map(({ r, idx }) => [
          idx,
          r.page,
          r.date,
          r.narration,
          r.debit,
          r.credit,
          r.balance,
          r.expectedBalance,
          r.reviewReasons.join("; "),
        ]),
    ];

    const blob = await buildWorkbook([
      { name: "Transactions", rows: txnRows, widths: [7, 13, 13, 44, 18, 15, 15, 16, 11, 16, 17, 42] },
      { name: "Summary & Reconcile", rows: summaryRows, widths: [42, 32] },
      { name: "Review Alerts", rows: alertRows, widths: [8, 7, 13, 38, 14, 14, 17, 17, 45] },
    ]);
    downloadBlob(blob, `${base}-bank-statement.xlsx`);
  }

  function exportCsv() {
    const csv = buildBankStatementCsv(reconciled.transactions);
    const base = (fileName || "bank-statement").replace(/\.(pdf|demo).*$/i, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${base}-bank-statement.csv`);
  }

  const s = reconciled.summary;

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="Bank Statement PDF to Excel"
      intro="Extract multi-page bank statement transactions into Excel and CSV 100% locally in your browser. Checks opening/closing balance continuity, flags low-confidence OCR lines, and lets you edit every entry before export."
      onReset={resetAll}
      instructions={[
        "Choose your bank format preset (or keep Auto-Detect) and upload a .pdf bank statement.",
        "Wait for local PDF text extraction (or automatic OCR on scanned pages) to finish.",
        "Review flagged rows or balance breaks, confirm Opening/Closing balances, and edit any cell inline.",
        "Download the 3-sheet Excel workbook or UTF-8 CSV.",
      ]}
      limitations={[
        "Runs strictly in browser memory (40 MB PDF limit); password-protected PDFs must be unlocked before upload.",
        "Scanned or heavily skewed PDFs use browser-local Tesseract OCR (fetches its open-source English model once from jsDelivr CDN into browser cache without uploading any PDF pages) — always review OCR-flagged rows before posting into Tally.",
      ]}
    >
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Panel title="1. Upload bank statement PDF">
            <div className="space-y-4">
              <div>
                <Label htmlFor="bank-format">Statement format</Label>
                <select
                  id="bank-format"
                  value={bankFormat}
                  onChange={(e) => setBankFormat(e.target.value as BankFormatPreset)}
                  className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {BANK_FORMAT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  {BANK_FORMAT_OPTIONS.find((o) => o.id === bankFormat)?.hint}
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files[0];
                  if (f) void processFile(f);
                }}
                className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-sm transition hover:bg-secondary disabled:opacity-60"
              >
                <Upload className="size-6 text-muted-foreground" />
                <span className="font-medium text-foreground">
                  {loading ? progressText || "Processing PDF..." : fileName ? `Loaded: ${fileName}` : "Click or drop a Bank Statement .pdf"}
                </span>
                {loading && progressPct !== null && (
                  <div className="w-full max-w-xs overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-1.5 bg-primary transition-all duration-150"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
                <span className="text-xs text-muted-foreground">
                  Digital & scanned PDFs up to 40 MB · Runs locally, zero server upload
                </span>
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                data-testid="bank-pdf-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void processFile(f);
                  e.target.value = "";
                }}
              />

              <div className="space-y-2 rounded-lg bg-secondary/60 p-3 text-xs">
                <label className="flex items-center gap-2">
                  <Checkbox checked={runOcrOnEmpty} onCheckedChange={(v) => setRunOcrOnEmpty(v === true)} />
                  Run local OCR automatically on scanned / image-only PDF pages
                </label>
                <label className="flex items-center gap-2">
                  <Checkbox checked={forceOcr} onCheckedChange={(v) => setForceOcr(v === true)} />
                  Force OCR on every page (use only if embedded text is garbled)
                </label>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={loadSampleParsed} disabled={loading}>
                  <FileText /> Load sample statement
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={downloadSamplePdf} disabled={loading}>
                  <FileDown /> Download sample PDF
                </Button>
              </div>

              {error && (
                <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {error}
                </div>
              )}
              {warnings.length > 0 && (
                <div className="space-y-1 rounded-lg border border-warning-foreground/25 bg-warning p-3 text-xs text-warning-foreground">
                  {warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}
            </div>
          </Panel>

          <Panel
            title="2. Summary & balance reconciliation"
            action={
              rawRows.length > 0 ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    s.mathReconciles && s.uncertainCount === 0
                      ? "bg-accent text-accent-foreground"
                      : "bg-warning text-warning-foreground"
                  }`}
                >
                  {s.mathReconciles && s.uncertainCount === 0 ? (
                    <>
                      <CheckCircle2 className="size-3.5" /> Reconciled cleanly
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="size-3.5" /> Needs review ({s.uncertainCount} flagged)
                    </>
                  )}
                </span>
              ) : null
            }
          >
            {rawRows.length === 0 ? (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>Upload a digital or scanned bank statement PDF (or click <strong>Load sample statement</strong>) to extract transactions.</p>
                <ol className="list-decimal space-y-1.5 pl-5 text-xs">
                  <li>Digital bank PDFs extract text coordinates directly in seconds with no data leaving your browser.</li>
                  <li>Scanned PDFs trigger local Tesseract OCR page-by-page and flag low-confidence readings.</li>
                  <li>We verify <code>Opening + Credits − Debits = Closing</code> row-by-row and never invent missing amounts.</li>
                  <li>Edit any row inline, then export a 3-sheet Excel workbook or UTF-8 CSV.</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="open-bal" className="text-xs">
                      Opening Balance (₹) — {s.openingBalanceSource === "printed" ? "Printed on PDF" : s.openingBalanceSource === "derived_row_1" ? "Derived from Row 1" : "Enter manually"}
                    </Label>
                    <Input
                      id="open-bal"
                      value={openingInput}
                      onChange={(e) => setOpeningInput(e.target.value)}
                      placeholder="e.g. 250000.00"
                      className="mt-1 font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <Label htmlFor="close-bal" className="text-xs">
                      Closing Balance (₹) — {closingOverride !== null ? "Printed / Confirmed" : "Using Last Row"}
                    </Label>
                    <Input
                      id="close-bal"
                      value={closingInput}
                      onChange={(e) => setClosingInput(e.target.value)}
                      placeholder="e.g. 324830.00"
                      className="mt-1 font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Transactions</p>
                    <p className="font-display text-xl font-bold tabular-nums text-primary">{s.transactionCount}</p>
                    <p className="text-[11px] text-muted-foreground">{metadata?.pagesProcessed ?? 1} page(s)</p>
                  </div>
                  <div className="rounded-lg bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Total Credits</p>
                    <p className="font-display text-xl font-bold tabular-nums text-success">₹{formatINR(s.totalCredit)}</p>
                  </div>
                  <div className="rounded-lg bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Total Debits</p>
                    <p className="font-display text-xl font-bold tabular-nums text-primary">₹{formatINR(s.totalDebit)}</p>
                  </div>
                  <div className="rounded-lg bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Expected Closing</p>
                    <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                      {s.expectedClosingBalance !== null ? `₹${formatINR(s.expectedClosingBalance)}` : "—"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Closing Variance</p>
                    <p
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        s.closingDifference !== null && Math.abs(s.closingDifference) <= 0.05
                          ? "text-success"
                          : "text-destructive"
                      }`}
                    >
                      {s.closingDifference !== null ? `₹${formatINR(s.closingDifference)}` : "Missing"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Sequence / OCR Alerts</p>
                    <p className="font-mono text-sm font-semibold tabular-nums text-foreground">
                      {s.sequenceBreakCount} breaks · {s.uncertainCount} flagged
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" onClick={exportExcel}>
                    <Download /> Download Excel (.xlsx)
                  </Button>
                  <Button type="button" variant="outline" onClick={exportCsv}>
                    <Download /> Download CSV (.csv)
                  </Button>
                  <Button type="button" variant="ghost" onClick={addBlankRow}>
                    <Plus /> Add missing row
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        </div>

        {rawRows.length > 0 && (
          <Panel
            title={`3. Review & edit extracted transactions (${filteredRows.length})`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPageIdx(0);
                    }}
                    placeholder="Filter narration / ref / date..."
                    className="h-8 w-52 pl-8 text-xs"
                  />
                </div>
                {(
                  [
                    ["all", "All", reconciled.transactions.length],
                    [
                      "needs_review",
                      "Flagged",
                      reconciled.transactions.filter((r) => r.uncertain || r.balanceMismatch).length,
                    ],
                    [
                      "balance_mismatch",
                      "Balance Breaks",
                      reconciled.transactions.filter((r) => r.balanceMismatch).length,
                    ],
                    ["ocr", "OCR", reconciled.transactions.filter((r) => r.source === "ocr").length],
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setFilter(key);
                      setPageIdx(0);
                    }}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      filter === key
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-secondary"
                    }`}
                  >
                    {label} ({count})
                  </button>
                ))}
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-xs">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="px-2 py-2 font-medium">Pg</th>
                    <th className="px-2 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">Narration</th>
                    <th className="px-2 py-2 font-medium">Chq / Ref</th>
                    <th className="px-2 py-2 text-right font-medium">Debit (₹)</th>
                    <th className="px-2 py-2 text-right font-medium">Credit (₹)</th>
                    <th className="px-2 py-2 text-right font-medium">Balance (₹)</th>
                    <th className="px-2 py-2 font-medium">Status & Alerts</th>
                    <th className="px-2 py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map((row) => {
                    const rowBg = row.balanceMismatch
                      ? "bg-destructive/5"
                      : row.uncertain
                        ? "bg-warning/40"
                        : "";
                    return (
                      <tr key={`${loadSeq}-${row.id}`} className={`border-b border-border align-top ${rowBg}`}>
                        <td className="px-2 py-2 tabular-nums text-muted-foreground">{row.page}</td>
                        <td className="px-2 py-1.5">
                          <input
                            aria-label="Transaction date"
                            value={row.date}
                            onChange={(e) => updateRow(row.id, { date: e.target.value })}
                            className="w-24 rounded border border-input bg-background px-1.5 py-1 font-mono text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            aria-label="Narration"
                            value={row.narration}
                            onChange={(e) => updateRow(row.id, { narration: e.target.value })}
                            className="w-64 rounded border border-input bg-background px-1.5 py-1 text-xs"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <input
                            aria-label="Cheque or reference number"
                            value={row.refNo}
                            onChange={(e) => updateRow(row.id, { refNo: e.target.value })}
                            className="w-28 rounded border border-input bg-background px-1.5 py-1 font-mono text-xs"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <NumericCellInput
                            ariaLabel="Debit amount"
                            value={row.debit}
                            onCommit={(nextVal) => updateRow(row.id, { debit: nextVal })}
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <NumericCellInput
                            ariaLabel="Credit amount"
                            value={row.credit}
                            onCommit={(nextVal) => updateRow(row.id, { credit: nextVal })}
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <NumericCellInput
                            ariaLabel="Row balance"
                            widthClass="w-28"
                            value={row.balance}
                            onCommit={(nextVal) => updateRow(row.id, { balance: nextVal })}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <div className="space-y-1">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${
                                row.balanceMismatch
                                  ? "bg-destructive/15 text-destructive"
                                  : row.uncertain
                                    ? "bg-warning text-warning-foreground"
                                    : "bg-accent text-accent-foreground"
                              }`}
                            >
                              {row.balanceMismatch
                                ? "Balance break"
                                : row.uncertain
                                  ? row.source === "ocr"
                                    ? `OCR ${row.ocrConfidence !== null ? Math.round(row.ocrConfidence) + "%" : ""} Review`
                                    : "Review"
                                  : row.reviewed
                                    ? "Verified"
                                    : row.source === "ocr"
                                      ? `OCR (${Math.round(row.ocrConfidence ?? 0)}%)`
                                      : "OK"}
                            </span>
                            {row.reviewReasons.length > 0 && (
                              <p className="max-w-[220px] text-[11px] text-muted-foreground">
                                {row.reviewReasons.join("; ")}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {row.uncertain && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => updateRow(row.id, { reviewed: true, uncertain: false })}
                                title="Mark entry reviewed"
                                className="h-7 px-2 text-[11px]"
                              >
                                Verify
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => deleteRow(row.id)}
                              aria-label="Delete row"
                              className="h-7 px-1.5 text-destructive hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {pagedRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-muted-foreground">
                        No transactions match the selected filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {totalTablePages > 1 && (
              <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Page {safePageIdx + 1} of {totalTablePages} ({filteredRows.length} rows)
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safePageIdx === 0}
                    onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={safePageIdx >= totalTablePages - 1}
                    onClick={() => setPageIdx((p) => Math.min(totalTablePages - 1, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
