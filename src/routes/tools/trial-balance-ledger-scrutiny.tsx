import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Play, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  DEFAULT_LEDGER_THRESHOLDS,
  DEFAULT_TB_THRESHOLDS,
  detectScrutinyColumns,
  detectScrutinyHeaderRow,
  extractAndNormalizeScrutinyRows,
  runLedgerScrutiny,
  SAMPLE_LEDGER_ROWS,
  SAMPLE_TB_ROWS,
  SCRUTINY_FIELD_META,
  suggestScrutinyMode,
  type ExceptionRule,
  type ScrutinyColumnMapping,
  type ScrutinyFieldKey,
  type ScrutinyMode,
  type ScrutinyThresholds,
  type WeekendRule,
} from "@/lib/calc/ledger-scrutiny";
import { formatINR, parseNumber } from "@/lib/calc/numbers";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/trial-balance-ledger-scrutiny")({
  head: () => ({
    meta: [
      { title: "Trial Balance & Ledger Scrutiny Helper — NEXORA" },
      {
        name: "description",
        content:
          "Audit Trial Balances and Ledger/Voucher exports for Dr/Cr totals, negative cash/bank balances, duplicate vouchers, weekend entries, round figures and Sec 40A(3) cash screening.",
      },
      { property: "og:title", content: "Trial Balance & Ledger Scrutiny Helper — NEXORA" },
      {
        property: "og:description",
        content: "Browser-based Trial Balance & Ledger exception detector with multi-sheet Excel audit report.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LedgerScrutinyPage,
});

interface UploadedScrutinySheet {
  fileName: string;
  sheetNames: string[];
  selectedSheet: string;
  sheets: Record<string, unknown[][]>;
  headerRowIdx: number;
  mapping: ScrutinyColumnMapping;
}

const selectCls = "mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs";

function buildUploaded(fileName: string, sheetNames: string[], selectedSheet: string, sheets: Record<string, unknown[][]>): {
  dataset: UploadedScrutinySheet;
  suggestedMode: ScrutinyMode;
} {
  const rows = sheets[selectedSheet] ?? [];
  const headerRowIdx = detectScrutinyHeaderRow(rows);
  const headers = (rows[headerRowIdx] ?? []).map((c) => String(c ?? "").trim());
  const mapping = detectScrutinyColumns(headers);
  return {
    dataset: { fileName, sheetNames, selectedSheet, sheets, headerRowIdx, mapping },
    suggestedMode: suggestScrutinyMode(mapping),
  };
}

function parseNonNeg(raw: string, fallback: number): { val: number; err?: string } {
  if (raw.trim() === "") return { val: fallback };
  const p = parseNumber(raw);
  if (p.kind !== "ok" || p.value < 0) return { val: fallback, err: "Enter 0 or a positive number." };
  return { val: p.value };
}

function LedgerScrutinyPage() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [dataset, setDataset] = useState<UploadedScrutinySheet | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mode, setMode] = useState<ScrutinyMode>("trial_balance");
  const [showMapping, setShowMapping] = useState(false);

  const [tolStr, setTolStr] = useState(String(DEFAULT_TB_THRESHOLDS.balanceTolerance));
  const [highValStr, setHighValStr] = useState(String(DEFAULT_TB_THRESHOLDS.highValueThreshold));
  const [roundMinStr, setRoundMinStr] = useState(String(DEFAULT_TB_THRESHOLDS.roundMinAmount));
  const [roundDivStr, setRoundDivStr] = useState(String(DEFAULT_TB_THRESHOLDS.roundDivisor));
  const [sec40a3Str, setSec40a3Str] = useState(String(DEFAULT_LEDGER_THRESHOLDS.sec40a3Threshold));
  const [weekendRule, setWeekendRule] = useState<WeekendRule>("sat_sun");

  const [ruleFilter, setRuleFilter] = useState<"all" | ExceptionRule>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSampleLoaded, setIsSampleLoaded] = useState(false);

  function applyModeDefaults(nextMode: ScrutinyMode) {
    setMode(nextMode);
    setRuleFilter("all");
    const def = nextMode === "trial_balance" ? DEFAULT_TB_THRESHOLDS : DEFAULT_LEDGER_THRESHOLDS;
    setTolStr(String(def.balanceTolerance));
    setHighValStr(String(def.highValueThreshold));
    setRoundMinStr(String(def.roundMinAmount));
    setRoundDivStr(String(def.roundDivisor));
    setSec40a3Str(String(def.sec40a3Threshold));
  }

  async function handleFileUpload(file: File) {
    setUploadError(null);
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setUploadError("Please upload an .xlsx, .xls, or .csv file.");
      return;
    }
    try {
      const XLSX = await import("xlsx");
      const isCsv = file.name.toLowerCase().endsWith(".csv");
      const wb = isCsv
        ? XLSX.read((await file.text()).replace(/^\uFEFF/, ""), { type: "string", raw: true })
        : XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const sheets: Record<string, unknown[][]> = {};
      for (const name of wb.SheetNames) {
        const ws = wb.Sheets[name];
        if (!ws) continue;
        const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true });
        if (rows.length > 0) sheets[name] = rows;
      }
      const names = Object.keys(sheets);
      if (names.length === 0) {
        setUploadError("The uploaded file has no readable sheets.");
        return;
      }
      const built = buildUploaded(file.name, names, names[0]!, sheets);
      setIsSampleLoaded(false);
      setDataset(built.dataset);
      applyModeDefaults(built.suggestedMode);
    } catch {
      setUploadError("Couldn't read this file. Make sure it is a valid Excel/CSV file and not password-protected.");
    }
  }

  function loadSample(sampleMode: ScrutinyMode) {
    setUploadError(null);
    setIsSampleLoaded(true);
    if (sampleMode === "trial_balance") {
      const built = buildUploaded("sample-trial-balance.xlsx", ["Trial Balance"], "Trial Balance", {
        "Trial Balance": SAMPLE_TB_ROWS,
      });
      setDataset(built.dataset);
      applyModeDefaults("trial_balance");
    } else {
      const built = buildUploaded("sample-ledger-vouchers.xlsx", ["Ledger"], "Ledger", {
        Ledger: SAMPLE_LEDGER_ROWS,
      });
      setDataset(built.dataset);
      applyModeDefaults("ledger_vouchers");
    }
  }

  async function downloadSampleTb() {
    const tbBlob = await buildWorkbook([
      { name: "Trial Balance", widths: [28, 22, 14, 14], rows: SAMPLE_TB_ROWS },
    ]);
    downloadBlob(tbBlob, "sample-trial-balance.xlsx");
  }

  async function downloadSampleLedger() {
    const ledBlob = await buildWorkbook([
      { name: "Ledger Vouchers", widths: [12, 12, 14, 24, 28, 12, 14, 14], rows: SAMPLE_LEDGER_ROWS },
    ]);
    downloadBlob(ledBlob, "sample-ledger-vouchers.xlsx");
  }

  function updateColumn(field: ScrutinyFieldKey, colIdx: number) {
    if (!dataset) return;
    setDataset({ ...dataset, mapping: { ...dataset.mapping, [field]: colIdx } });
  }

  function updateHeaderRow(rowNum1: number) {
    if (!dataset) return;
    const rows = dataset.sheets[dataset.selectedSheet] ?? [];
    const idx = Math.max(0, Math.min(rows.length - 1, rowNum1 - 1));
    const headers = (rows[idx] ?? []).map((c) => String(c ?? "").trim());
    setDataset({ ...dataset, headerRowIdx: idx, mapping: detectScrutinyColumns(headers) });
  }

  const pTol = parseNonNeg(tolStr, DEFAULT_TB_THRESHOLDS.balanceTolerance);
  const pHigh = parseNonNeg(highValStr, DEFAULT_TB_THRESHOLDS.highValueThreshold);
  const pRoundMin = parseNonNeg(roundMinStr, DEFAULT_TB_THRESHOLDS.roundMinAmount);
  const pRoundDiv = parseNonNeg(roundDivStr, DEFAULT_TB_THRESHOLDS.roundDivisor);
  const p40a3 = parseNonNeg(sec40a3Str, DEFAULT_LEDGER_THRESHOLDS.sec40a3Threshold);

  const hasAmountCols =
    dataset !== null &&
    (dataset.mapping.debit >= 0 || dataset.mapping.credit >= 0 || dataset.mapping.balance >= 0);

  const scrutiny = useMemo(() => {
    if (!dataset || !hasAmountCols) return null;
    const thresholds: ScrutinyThresholds = {
      balanceTolerance: pTol.val,
      highValueThreshold: pHigh.val,
      roundMinAmount: pRoundMin.val,
      roundDivisor: pRoundDiv.val,
      sec40a3Threshold: p40a3.val,
      weekendRule,
    };
    const rawRows = dataset.sheets[dataset.selectedSheet] ?? [];
    const normalized = extractAndNormalizeScrutinyRows(rawRows, dataset.headerRowIdx, dataset.mapping, mode);
    return runLedgerScrutiny(normalized, mode, thresholds);
  }, [dataset, hasAmountCols, mode, pTol.val, pHigh.val, pRoundMin.val, pRoundDiv.val, p40a3.val, weekendRule]);

  const filteredExceptions = useMemo(() => {
    if (!scrutiny) return [];
    const q = searchQuery.trim().toLowerCase();
    return scrutiny.exceptions.filter((ex) => {
      if (ruleFilter !== "all" && ex.rule !== ruleFilter) return false;
      if (!q) return true;
      return `${ex.accountName} ${ex.particulars} ${ex.voucherNo} ${ex.reason} ${ex.ruleLabel}`.toLowerCase().includes(q);
    });
  }, [scrutiny, ruleFilter, searchQuery]);

  async function exportReport() {
    if (!scrutiny || !dataset) return;
    const s = scrutiny.summary;
    const exHeaders = ["Row #", "Severity", "Rule", "Date", "Voucher No", "Account / Ledger", "Particulars", "Debit (₹)", "Credit (₹)", "Why Flagged"];
    const exWidths = [8, 10, 28, 12, 14, 26, 30, 14, 14, 58];
    const mapEx = (e: (typeof scrutiny.exceptions)[number]) => [
      e.rowNum || "Total",
      e.severity,
      e.ruleLabel,
      e.date,
      e.voucherNo,
      e.accountName,
      e.particulars,
      e.debit,
      e.credit,
      e.reason,
    ];

    const summaryRows: (string | number | boolean | null)[][] = [
      ["Trial Balance & Ledger Scrutiny Audit Exceptions Report"],
      ["Source File", `${dataset.fileName} (${dataset.selectedSheet})`],
      ["Scrutiny Mode", s.mode === "trial_balance" ? "Trial Balance (Balance-level)" : "Ledger / Voucher Register (Transaction-level)"],
      ["Rows Scanned", s.rowsScanned],
      ["Total Debits (₹)", s.totalDebit],
      ["Total Credits (₹)", s.totalCredit],
      ["Debit − Credit Difference (₹)", s.difference],
      ["Within Balance Tolerance", s.isBalanced ? "Yes" : "No"],
      [],
      ["Configured Thresholds", "Value"],
      ["Balance Tolerance (₹)", pTol.val],
      ["High-Value Exception Threshold (₹)", pHigh.val],
      ["Round-Figure Minimum (₹)", pRoundMin.val],
      ["Round-Figure Divisor (₹)", pRoundDiv.val],
      ["Sec 40A(3) Cash Screening Limit (₹)", p40a3.val],
      ["Weekend Rule", weekendRule === "sat_sun" ? "Saturday & Sunday" : "Sunday only"],
      [],
      ["Rule Summary", "Flags Count"],
      ["Trial Balance Out of Balance", s.countsByRule.trial_balance_diff],
      ["Negative / Overdrawn Cash & Bank", s.countsByRule.negative_cash_bank],
      ["Unusual Debit / Credit Balances", s.countsByRule.unusual_balance_sign],
      ["Duplicate Accounts (TB)", s.countsByRule.duplicate_account],
      ["Duplicate Vouchers", s.countsByRule.duplicate_voucher],
      ["Weekend Transactions", s.countsByRule.weekend_transaction],
      ["Sec 40A(3) Cash Screening", s.countsByRule.cash_40a3_screen],
      ["Sec 269ST Cash Receipts (>= ₹2L)", s.countsByRule.cash_269st_screen],
      ["Round-Figure Amounts", s.countsByRule.round_figure],
      ["High-Value Exceptions", s.countsByRule.high_value],
      ["Data / Format Issues", s.countsByRule.data_issue],
      [],
      ...scrutiny.notes.map((n) => ["Audit Note", n]),
    ];

    const cashBank = scrutiny.exceptions.filter((e) => e.rule === "negative_cash_bank" || e.rule === "unusual_balance_sign" || e.rule === "trial_balance_diff");
    const cash40a3 = scrutiny.exceptions.filter((e) => e.rule === "cash_40a3_screen");
    const cash269st = scrutiny.exceptions.filter((e) => e.rule === "cash_269st_screen");
    const dupVch = scrutiny.exceptions.filter((e) => e.rule === "duplicate_voucher" || e.rule === "duplicate_account");
    const weekends = scrutiny.exceptions.filter((e) => e.rule === "weekend_transaction");
    const roundHigh = scrutiny.exceptions.filter((e) => e.rule === "round_figure" || e.rule === "high_value");

    const sheets = [
      { name: "Audit Summary", widths: [40, 26], rows: summaryRows },
      { name: "All Exceptions", widths: exWidths, rows: [exHeaders, ...scrutiny.exceptions.map(mapEx)] },
      { name: "Cash Bank & Balances", widths: exWidths, rows: [exHeaders, ...cashBank.map(mapEx)] },
      { name: "40A(3) Cash Screen", widths: exWidths, rows: [exHeaders, ...cash40a3.map(mapEx)] },
      { name: "269ST Cash Screen", widths: exWidths, rows: [exHeaders, ...cash269st.map(mapEx)] },
      { name: "Duplicates", widths: exWidths, rows: [exHeaders, ...dupVch.map(mapEx)] },
      { name: "Weekend Txns", widths: exWidths, rows: [exHeaders, ...weekends.map(mapEx)] },
      { name: "Round & High Value", widths: exWidths, rows: [exHeaders, ...roundHigh.map(mapEx)] },
    ];
    const blob = await buildWorkbook(sheets);
    downloadBlob(blob, `audit-scrutiny-${mode === "trial_balance" ? "trial-balance" : "ledger"}.xlsx`);
  }

  function resetAll() {
    setDataset(null);
    setUploadError(null);
    setShowMapping(false);
    setIsSampleLoaded(false);
    applyModeDefaults("trial_balance");
    setWeekendRule("sat_sun");
    setSearchQuery("");
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="Trial Balance & Ledger Scrutiny Helper"
      intro="Screen Trial Balances and Ledger/Voucher Excel or CSV exports for balancing differences, negative cash/bank balances, duplicate vouchers, weekend entries, round figures, Sec 40A(3) cash payments, and Sec 269ST cash receipts."
      onReset={resetAll}
      instructions={[
        "Select Trial Balance Mode or Ledger / Voucher Mode (auto-suggested on upload) and upload your .xlsx/.csv file.",
        "Confirm column mapping and set audit thresholds (balancing tolerance, high value, round figures, Sec 40A(3) cash limit).",
        "Filter exceptions by rule type and download the multi-sheet audit scrutiny workbook.",
      ]}
      limitations={[
        "Automated scrutiny flags anomalies for audit review; each flagged entry still requires voucher-level verification.",
        "Section 40A(3) cash payments and Sec 269ST (>= ₹2,00,000) cash receipts depend on voucher type/mode/narration mentioning cash — verify Rule 6DD and statutory exceptions separately.",
      ]}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => loadSample("trial_balance")}>
            <Play /> Load sample Trial Balance
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => loadSample("ledger_vouchers")}>
            <Play /> Load sample Ledger
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadSampleTb}>
            <Download /> Sample TB (.xlsx)
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadSampleLedger}>
            <Download /> Sample Ledger (.xlsx)
          </Button>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => applyModeDefaults("trial_balance")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              mode === "trial_balance" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Trial Balance Mode
          </button>
          <button
            type="button"
            onClick={() => applyModeDefaults("ledger_vouchers")}
            className={`rounded-md px-3 py-1.5 text-xs font-medium ${
              mode === "ledger_vouchers" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Ledger / Voucher Mode
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-6">
          <Panel
            title="1. Upload Trial Balance or Ledger"
            action={
              dataset && (
                <Button type="button" size="sm" variant="ghost" onClick={() => setShowMapping((v) => !v)}>
                  {showMapping ? "Hide mapping" : "Column mapping"}
                </Button>
              )
            }
          >
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) void handleFileUpload(f);
              }}
              className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-5 text-sm hover:bg-secondary"
            >
              <Upload className="size-5 text-muted-foreground" />
              <span className="font-medium">{dataset ? dataset.fileName : "Click or drop .xlsx / .csv"}</span>
              <span className="text-xs text-muted-foreground">Supports Debit/Credit columns or single Amount + Dr/Cr</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileUpload(f);
                e.target.value = "";
              }}
            />
            {uploadError && <p role="alert" className="mt-2 text-sm text-destructive">{uploadError}</p>}
            {dataset && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                {dataset.sheetNames.length > 1 && (
                  <label className="flex items-center gap-1.5">
                    Sheet:
                    <select
                      className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground"
                      value={dataset.selectedSheet}
                      onChange={(e) => {
                        const built = buildUploaded(dataset.fileName, dataset.sheetNames, e.target.value, dataset.sheets);
                        setDataset(built.dataset);
                      }}
                    >
                      {dataset.sheetNames.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                )}
                <span>Header row: {dataset.headerRowIdx + 1}</span>
                {!hasAmountCols && (
                  <span className="font-medium text-destructive">Map Debit/Credit or Balance column to run scrutiny.</span>
                )}
              </div>
            )}
          </Panel>

          {(showMapping || (dataset && !hasAmountCols)) && dataset && (
            <Panel title="Column mapping">
              <div className="mb-3 flex items-center gap-2 text-xs">
                <Label htmlFor="tb-hdr">Header row #</Label>
                <Input
                  id="tb-hdr"
                  type="number"
                  min={1}
                  max={Math.max(1, (dataset.sheets[dataset.selectedSheet] ?? []).length)}
                  className="h-8 w-20"
                  value={dataset.headerRowIdx + 1}
                  onChange={(e) => updateHeaderRow(Number(e.target.value) || 1)}
                />
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {SCRUTINY_FIELD_META.filter((f) => f.modes.includes(mode)).map((f) => {
                  const rawRows = dataset.sheets[dataset.selectedSheet] ?? [];
                  const headers = (rawRows[dataset.headerRowIdx] ?? []).map((c, idx) => String(c ?? "").trim() || `Column ${idx + 1}`);
                  return (
                    <div key={f.key}>
                      <Label className="text-xs">{f.label}</Label>
                      <select
                        className={selectCls}
                        value={dataset.mapping[f.key]}
                        onChange={(e) => updateColumn(f.key, Number(e.target.value))}
                      >
                        <option value={-1}>— Not mapped —</option>
                        {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
            </Panel>
          )}

          <Panel title="2. Scrutiny Thresholds">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="tol-tb">Balancing Tolerance (₹)</Label>
                <Input id="tol-tb" inputMode="decimal" className="mt-1" value={tolStr} onChange={(e) => setTolStr(e.target.value)} />
                <FieldError msg={pTol.err} />
              </div>
              <div>
                <Label htmlFor="high-val">High-Value Threshold (₹)</Label>
                <Input id="high-val" inputMode="decimal" className="mt-1" value={highValStr} onChange={(e) => setHighValStr(e.target.value)} />
                <FieldError msg={pHigh.err} />
              </div>
              <div>
                <Label htmlFor="rnd-min">Round-Figure Minimum (₹)</Label>
                <Input id="rnd-min" inputMode="decimal" className="mt-1" value={roundMinStr} onChange={(e) => setRoundMinStr(e.target.value)} />
                <FieldError msg={pRoundMin.err} />
              </div>
              <div>
                <Label htmlFor="rnd-div">Round-Figure Multiple (₹)</Label>
                <Input id="rnd-div" inputMode="decimal" className="mt-1" value={roundDivStr} onChange={(e) => setRoundDivStr(e.target.value)} />
                <FieldError msg={pRoundDiv.err} />
              </div>
              {mode === "ledger_vouchers" && (
                <>
                  <div>
                    <Label htmlFor="cash-lim">Sec 40A(3) Cash Limit (₹)</Label>
                    <Input id="cash-lim" inputMode="decimal" className="mt-1" value={sec40a3Str} onChange={(e) => setSec40a3Str(e.target.value)} />
                    <p className="mt-1 text-xs text-muted-foreground">Default ₹10,000 (₹35,000 for goods carriage)</p>
                    <FieldError msg={p40a3.err} />
                  </div>
                  <div>
                    <Label htmlFor="wknd">Weekend Days</Label>
                    <select
                      id="wknd"
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={weekendRule}
                      onChange={(e) => setWeekendRule(e.target.value as WeekendRule)}
                    >
                      <option value="sat_sun">Saturday &amp; Sunday</option>
                      <option value="sunday_only">Sunday Only</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel
            title="Scrutiny Summary"
            action={
              scrutiny && (
                <Button size="sm" variant="outline" onClick={exportReport}>
                  <Download /> Download Excel report
                </Button>
              )
            }
          >
            {!scrutiny ? (
              <p className="text-sm text-muted-foreground">
                Upload a Trial Balance or Ledger export, or click one of the sample buttons above to run audit scrutiny.
              </p>
            ) : (
              <div className="space-y-4">
                {isSampleLoaded && (
                  <div className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground">
                    Sample Data Loaded — Demonstration Figures Only
                  </div>
                )}
                <div
                  className={`flex items-start gap-3 rounded-lg p-3.5 text-sm ${
                    scrutiny.summary.isBalanced
                      ? "bg-accent text-accent-foreground"
                      : "bg-warning text-warning-foreground"
                  }`}
                >
                  {scrutiny.summary.isBalanced ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
                  ) : (
                    <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {scrutiny.summary.isBalanced
                        ? "Debits and Credits agree within tolerance"
                        : `Debits and Credits differ by ₹${formatINR(Math.abs(scrutiny.summary.difference))}`}
                    </p>
                    <p className="mt-0.5 text-xs tabular-nums">
                      Rows: {scrutiny.summary.rowsScanned} · Total Debit: ₹{formatINR(scrutiny.summary.totalDebit)} · Total Credit: ₹{formatINR(scrutiny.summary.totalCredit)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      ["all", "All Exceptions", scrutiny.summary.totalExceptions],
                      ["negative_cash_bank", "Cash / Bank Flags", scrutiny.summary.countsByRule.negative_cash_bank],
                      ["unusual_balance_sign", "Unusual Dr/Cr", scrutiny.summary.countsByRule.unusual_balance_sign],
                      ["cash_40a3_screen", "40A(3) Cash Screen", scrutiny.summary.countsByRule.cash_40a3_screen],
                      ["cash_269st_screen", "269ST Cash Receipt", scrutiny.summary.countsByRule.cash_269st_screen],
                      ["duplicate_voucher", "Dup Vouchers", scrutiny.summary.countsByRule.duplicate_voucher],
                      ["weekend_transaction", "Weekend Txns", scrutiny.summary.countsByRule.weekend_transaction],
                      ["round_figure", "Round Figures", scrutiny.summary.countsByRule.round_figure],
                      ["high_value", "High Value", scrutiny.summary.countsByRule.high_value],
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRuleFilter(key)}
                      className={`rounded-lg border p-2.5 text-left transition-colors ${
                        ruleFilter === key ? "border-primary bg-secondary" : "border-border bg-card hover:bg-secondary/50"
                      }`}
                    >
                      <p className="text-xs text-muted-foreground">{label}</p>
                      <p className="font-display text-lg font-bold tabular-nums text-primary">{count}</p>
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5 text-xs text-muted-foreground">
                  {scrutiny.notes.map((n, idx) => (
                    <p key={idx}>• {n}</p>
                  ))}
                </div>
              </div>
            )}
          </Panel>

          {scrutiny && (
            <Panel
              title={`Exceptions Flagged (${filteredExceptions.length})`}
              action={
                <Input
                  placeholder="Filter by account, voucher, reason..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 w-56 text-xs"
                />
              }
            >
              <div className="max-h-[480px] overflow-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="bg-secondary text-left font-semibold text-primary">
                      <th className="px-2 py-2">Row</th>
                      <th className="px-2 py-2">Rule</th>
                      <th className="px-2 py-2">Date / Vch</th>
                      <th className="px-2 py-2">Account</th>
                      <th className="px-2 py-2 text-right">Debit</th>
                      <th className="px-2 py-2 text-right">Credit</th>
                      <th className="px-2 py-2">Why Flagged</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExceptions.slice(0, 150).map((ex) => (
                      <tr key={ex.id} className="border-t border-border align-top">
                        <td className="whitespace-nowrap px-2 py-2">{ex.rowNum || "Total"}</td>
                        <td className="whitespace-nowrap px-2 py-2">
                          <span
                            className={`font-semibold ${
                              ex.severity === "High"
                                ? "text-destructive"
                                : ex.severity === "Medium"
                                  ? "text-warning-foreground"
                                  : "text-primary"
                            }`}
                          >
                            {ex.ruleLabel}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2">
                          {ex.date || "—"}
                          {ex.voucherNo ? ` · ${ex.voucherNo}` : ""}
                        </td>
                        <td className="px-2 py-2 font-medium">{ex.accountName || "—"}</td>
                        <td className="whitespace-nowrap px-2 py-2 text-right">
                          {ex.debit > 0 ? `₹${formatINR(ex.debit)}` : "—"}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-right">
                          {ex.credit > 0 ? `₹${formatINR(ex.credit)}` : "—"}
                        </td>
                        <td className="px-2 py-2 text-muted-foreground">{ex.reason}</td>
                      </tr>
                    ))}
                    {filteredExceptions.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-muted-foreground">
                          No exceptions found for the active filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {filteredExceptions.length > 150 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Showing first 150 of {filteredExceptions.length} flags. Download the Excel report to view all items.
                  </p>
                )}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </ToolShell>
  );
}
