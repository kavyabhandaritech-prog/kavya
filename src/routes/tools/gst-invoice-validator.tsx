import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Download, ShieldAlert, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  GST_STATES,
  parseTolerance,
  SAMPLE_BULK_TEMPLATE_ROWS,
  validateGstin,
  validateInvoiceBatch,
  validateInvoiceRow,
  type InvoiceRowInput,
  type InvoiceValidationResult,
} from "@/lib/calc/gst-validator";
import { detectHeaderRowIndex } from "@/lib/calc/gst-reconciliation";
import { dateToIsoLocal, formatINR } from "@/lib/calc/numbers";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/gst-invoice-validator")({
  head: () => ({
    meta: [
      { title: "GST Invoice & GSTIN Validator — NEXORA" },
      {
        name: "description",
        content:
          "Validate 15-digit GSTIN checksums, intra-state CGST+SGST vs inter-state IGST rules, duplicate invoices and tax math in single or bulk Excel mode.",
      },
      { property: "og:title", content: "GST Invoice Validator — NEXORA" },
      {
        property: "og:description",
        content: "GSTIN checksum & bulk Excel invoice validator running in your browser.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GstValidatorPage,
});

function pickHeaderIndex(headers: string[], candidates: string[]): number {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  for (const c of candidates) {
    const idx = norm.findIndex((h) => h === c || h.includes(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

function GstValidatorPage() {
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [tolerance, setTolerance] = useState("1");

  // Single invoice state
  const [single, setSingle] = useState({
    supplierGstin: "27AAPFU0939F1ZV",
    recipientGstin: "27AAACA5600B1Z5",
    placeOfSupplyState: "",
    invoiceNo: "INV-2024-001",
    invoiceDate: "2024-05-12",
    taxableValue: "100000",
    gstRate: "18",
    cgst: "9000",
    sgst: "9000",
    igst: "0",
    cess: "0",
  });
  const [singleRes, setSingleRes] = useState<InvoiceValidationResult | null>(null);

  // Bulk Excel state
  const fileRef = useRef<HTMLInputElement>(null);
  const [bulkFileName, setBulkFileName] = useState<string | null>(null);
  const [bulkSheets, setBulkSheets] = useState<Record<string, unknown[][]> | null>(null);
  const [bulkSheetNames, setBulkSheetNames] = useState<string[]>([]);
  const [bulkSelectedSheet, setBulkSelectedSheet] = useState<string>("");
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkInputs, setBulkInputs] = useState<InvoiceRowInput[] | null>(null);
  const [filterStatus, setFilterStatus] = useState<"all" | "error" | "warning" | "valid">("all");

  const parsedTol = parseTolerance(tolerance);
  const tolNum = parsedTol ?? 1;
  const tolError = parsedTol === null ? "Enter 0 or a positive number." : undefined;
  const supCheck = validateGstin(single.supplierGstin);
  const recCheck = single.recipientGstin.trim() ? validateGstin(single.recipientGstin) : null;

  const bulkResults = useMemo(
    () => (bulkInputs ? validateInvoiceBatch(bulkInputs, tolNum) : null),
    [bulkInputs, tolNum],
  );

  function runSingle(e: React.FormEvent) {
    e.preventDefault();
    setSingleRes(
      validateInvoiceRow(
        {
          rowNum: 1,
          ...single,
        },
        tolNum,
      ),
    );
  }

  async function downloadSampleTemplate() {
    const blob = await buildWorkbook([
      {
        name: "Invoices",
        widths: [18, 18, 14, 14, 14, 12, 12, 12, 12, 10],
        rows: SAMPLE_BULK_TEMPLATE_ROWS,
      },
    ]);
    downloadBlob(blob, "gst-invoice-sample-template.xlsx");
  }

  function parseBulkSheetRows(rawRows: unknown[][]) {
    setBulkError(null);
    setBulkInputs(null);
    if (rawRows.length < 2) {
      setBulkError("Selected sheet needs a header row and at least one invoice row.");
      return;
    }
    const hdrIdx = detectHeaderRowIndex(rawRows);
    const headers = (rawRows[hdrIdx] ?? []).map((c) => String(c ?? "").trim());
    const iSup = pickHeaderIndex(headers, ["suppliergstin", "gstin", "sellergstin", "partygstin"]);
    const iRec = pickHeaderIndex(headers, ["recipientgstin", "buyergstin", "customergstin", "receivergstin"]);
    const iPos = pickHeaderIndex(headers, ["placeofsupply", "posstate", "pos", "supplystate"]);
    const iInv = pickHeaderIndex(headers, ["invoiceno", "invno", "billno", "docno", "invoicenumber"]);
    const iDate = pickHeaderIndex(headers, ["invoicedate", "invdate", "billdate", "date"]);
    const iTax = pickHeaderIndex(headers, ["taxablevalue", "taxable", "assessablevalue"]);
    const iRate = pickHeaderIndex(headers, ["gstrate", "rate", "taxrate"]);
    const iCgst = pickHeaderIndex(headers, ["cgst"]);
    const iSgst = pickHeaderIndex(headers, ["sgst", "utgst"]);
    const iIgst = pickHeaderIndex(headers, ["igst"]);
    const iCess = pickHeaderIndex(headers, ["cess"]);

    if (iSup === -1 || iInv === -1 || iTax === -1) {
      setBulkError(
        "Could not find required columns (Supplier GSTIN, Invoice No, Taxable Value). Download the sample template to see expected column names.",
      );
      return;
    }

    const cellStr = (row: unknown[], idx: number): string => {
      if (idx === -1) return "";
      const v = row[idx];
      if (v instanceof Date) return dateToIsoLocal(v) ?? "";
      return v === null || v === undefined ? "" : String(v);
    };

    const parsed: InvoiceRowInput[] = [];
    for (let r = hdrIdx + 1; r < rawRows.length; r++) {
      const row = rawRows[r]!;
      if (row.every((c) => c === null || c === undefined || String(c).trim() === "")) continue;
      const sup = cellStr(row, iSup).trim();
      const inv = cellStr(row, iInv).trim();
      const lead = `${sup} ${inv}`.trim().toLowerCase();
      if (lead === "total" || lead.startsWith("total ") || lead.startsWith("grand total")) continue;

      parsed.push({
        rowNum: r + 1,
        supplierGstin: sup,
        recipientGstin: cellStr(row, iRec),
        placeOfSupplyState: cellStr(row, iPos),
        invoiceNo: inv,
        invoiceDate: cellStr(row, iDate),
        taxableValue: cellStr(row, iTax),
        ...(iRate !== -1 ? { gstRate: cellStr(row, iRate) } : {}),
        cgst: iCgst === -1 ? "0" : cellStr(row, iCgst),
        sgst: iSgst === -1 ? "0" : cellStr(row, iSgst),
        igst: iIgst === -1 ? "0" : cellStr(row, iIgst),
        cess: iCess === -1 ? "0" : cellStr(row, iCess),
      });
    }
    if (parsed.length === 0) {
      setBulkError("No non-empty invoice rows found.");
      return;
    }
    setBulkInputs(parsed);
  }

  async function handleBulkFile(f: File) {
    setBulkError(null);
    setBulkInputs(null);
    setBulkSheets(null);
    setBulkSheetNames([]);
    setBulkFileName(f.name);
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) {
      setBulkError("Please upload an .xlsx, .xls, or .csv file.");
      return;
    }
    try {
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
      const names = Object.keys(sheets);
      if (names.length === 0) {
        setBulkError("The uploaded workbook has no readable sheets.");
        return;
      }
      const initial = names[0]!;
      setBulkSheets(sheets);
      setBulkSheetNames(names);
      setBulkSelectedSheet(initial);
      parseBulkSheetRows(sheets[initial] ?? []);
    } catch {
      setBulkError("Couldn't read this file. Make sure it is a valid Excel/CSV file.");
    }
  }

  async function exportBulkReport() {
    if (!bulkResults) return;
    const rows = bulkResults.map((r) => [
      r.rowNum,
      r.status.toUpperCase(),
      r.supplierGstin,
      r.recipientGstin || "(B2C)",
      r.invoiceNo,
      r.invoiceDate,
      r.taxableValue,
      r.gstRate,
      r.cgst,
      r.sgst,
      r.igst,
      r.expectedTax,
      r.actualTax,
      r.invoiceTotal,
      [...r.errors, ...r.warnings].join(" | ") || "OK",
    ]);
    const blob = await buildWorkbook([
      {
        name: "Validation Report",
        widths: [8, 10, 18, 18, 14, 12, 14, 8, 10, 10, 10, 12, 12, 14, 55],
        rows: [
          [
            "Row",
            "Status",
            "Supplier GSTIN",
            "Recipient GSTIN",
            "Invoice No",
            "Invoice Date",
            "Taxable Value",
            "Rate %",
            "CGST",
            "SGST",
            "IGST",
            "Expected Tax",
            "Actual Tax",
            "Invoice Total",
            "Issues / Warnings",
          ],
          ...rows,
        ],
      },
    ]);
    downloadBlob(blob, "gst-invoice-validation-report.xlsx");
  }

  const bulkCounts = bulkResults
    ? {
        total: bulkResults.length,
        valid: bulkResults.filter((r) => r.status === "valid").length,
        warning: bulkResults.filter((r) => r.status === "warning").length,
        error: bulkResults.filter((r) => r.status === "error").length,
      }
    : null;

  const filteredBulk = bulkResults
    ? bulkResults.filter((r) => filterStatus === "all" || r.status === filterStatus)
    : [];

  function resetAll() {
    setTolerance("1");
    setSingle({
      supplierGstin: "27AAPFU0939F1ZV",
      recipientGstin: "27AAACA5600B1Z5",
      placeOfSupplyState: "",
      invoiceNo: "INV-2024-001",
      invoiceDate: "2024-05-12",
      taxableValue: "100000",
      gstRate: "18",
      cgst: "9000",
      sgst: "9000",
      igst: "0",
      cess: "0",
    });
    setSingleRes(null);
    setBulkFileName(null);
    setBulkSheets(null);
    setBulkSheetNames([]);
    setBulkSelectedSheet("");
    setBulkError(null);
    setBulkInputs(null);
    setFilterStatus("all");
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="GST Invoice Validator"
      intro="Verify 15-digit GSTIN format and checksum digit, intra-state (CGST+SGST) vs inter-state (IGST) tax rules, tax rate math and duplicate invoice numbers — 100% in your browser."
      onReset={resetAll}
      instructions={[
        "Use Single Invoice Check to validate one invoice immediately, or switch to Bulk Excel / CSV Check.",
        "Download the sample Excel template if needed, upload your register, and adjust rounding tolerance (₹).",
        "Review error/warning flags and export the validation report workbook.",
      ]}
      limitations={[
        "Checks GSTIN structure, Luhn-mod-36 checksum digit, state code rules, and tax math offline — does not query live GSTN portal registration status.",
        "Reverse charge, composition scheme, or exempt supplies may require manual judgement where rate is 0%.",
      ]}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${mode === "single" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            Single Invoice Check
          </button>
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={`rounded-md px-4 py-1.5 text-sm font-medium ${mode === "bulk" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            Bulk Excel / CSV Check
          </button>
        </div>
        <div>
          <div className="flex items-center gap-2 text-sm">
            <Label htmlFor="tol">Rounding tolerance (₹)</Label>
            <Input
              id="tol"
              inputMode="decimal"
              className="h-8 w-20"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
            />
          </div>
          <FieldError msg={tolError} />
        </div>
      </div>

      {mode === "single" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Invoice details">
            <form onSubmit={runSingle} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="supGstin">Supplier GSTIN</Label>
                  <Input
                    id="supGstin"
                    className="mt-1 uppercase"
                    value={single.supplierGstin}
                    onChange={(e) => setSingle({ ...single, supplierGstin: e.target.value })}
                  />
                  <p className={`mt-1 text-xs ${supCheck.valid ? "text-success" : "text-destructive"}`}>
                    {supCheck.valid
                      ? `Valid · ${supCheck.stateName} (${supCheck.stateCode}) · PAN ${supCheck.pan}`
                      : supCheck.error}
                  </p>
                </div>
                <div>
                  <Label htmlFor="recGstin">Recipient GSTIN (leave blank for B2C)</Label>
                  <Input
                    id="recGstin"
                    className="mt-1 uppercase"
                    value={single.recipientGstin}
                    onChange={(e) => setSingle({ ...single, recipientGstin: e.target.value })}
                  />
                  {recCheck && (
                    <p className={`mt-1 text-xs ${recCheck.valid ? "text-success" : "text-destructive"}`}>
                      {recCheck.valid
                        ? `Valid · ${recCheck.stateName} (${recCheck.stateCode})`
                        : recCheck.error}
                    </p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="posState">Place of Supply (optional override)</Label>
                  <select
                    id="posState"
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={single.placeOfSupplyState}
                    onChange={(e) => setSingle({ ...single, placeOfSupplyState: e.target.value })}
                  >
                    <option value="">Auto (from Recipient GSTIN state)</option>
                    {Object.entries(GST_STATES).map(([code, name]) => (
                      <option key={code} value={code}>
                        {code} — {name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="invNo">Invoice Number</Label>
                  <Input
                    id="invNo"
                    className="mt-1"
                    value={single.invoiceNo}
                    onChange={(e) => setSingle({ ...single, invoiceNo: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="invDate">Invoice Date</Label>
                  <Input
                    id="invDate"
                    type="date"
                    className="mt-1"
                    value={single.invoiceDate}
                    onChange={(e) => setSingle({ ...single, invoiceDate: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="taxable">Taxable Value (₹)</Label>
                  <Input
                    id="taxable"
                    inputMode="decimal"
                    className="mt-1"
                    value={single.taxableValue}
                    onChange={(e) => setSingle({ ...single, taxableValue: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="gstRate">GST Rate (%)</Label>
                  <Input
                    id="gstRate"
                    inputMode="decimal"
                    className="mt-1"
                    value={single.gstRate}
                    onChange={(e) => setSingle({ ...single, gstRate: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="cgst">CGST (₹)</Label>
                  <Input
                    id="cgst"
                    inputMode="decimal"
                    className="mt-1"
                    value={single.cgst}
                    onChange={(e) => setSingle({ ...single, cgst: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sgst">SGST / UTGST (₹)</Label>
                  <Input
                    id="sgst"
                    inputMode="decimal"
                    className="mt-1"
                    value={single.sgst}
                    onChange={(e) => setSingle({ ...single, sgst: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="igst">IGST (₹)</Label>
                  <Input
                    id="igst"
                    inputMode="decimal"
                    className="mt-1"
                    value={single.igst}
                    onChange={(e) => setSingle({ ...single, igst: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="cess">Cess (₹)</Label>
                  <Input
                    id="cess"
                    inputMode="decimal"
                    className="mt-1"
                    value={single.cess}
                    onChange={(e) => setSingle({ ...single, cess: e.target.value })}
                  />
                </div>
              </div>
              <Button type="submit">Validate invoice</Button>
            </form>
          </Panel>

          <Panel title="Validation result">
            {!singleRes ? (
              <p className="text-sm text-muted-foreground">
                Click Validate invoice to verify GSTIN checksum, supply type, and tax math.
              </p>
            ) : (
              <div className="space-y-4 text-sm">
                <div
                  className={`flex items-start gap-3 rounded-lg p-4 ${
                    singleRes.status === "valid"
                      ? "bg-accent text-accent-foreground"
                      : singleRes.status === "warning"
                        ? "bg-warning text-warning-foreground"
                        : "bg-destructive/10 text-destructive"
                  }`}
                >
                  {singleRes.status === "valid" ? (
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
                  ) : singleRes.status === "warning" ? (
                    <ShieldAlert className="mt-0.5 size-5 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 size-5 shrink-0" />
                  )}
                  <div>
                    <p className="font-semibold" data-testid="single-invoice-status">
                      {singleRes.status === "valid"
                        ? "Invoice passed all GST validation checks"
                        : singleRes.status === "warning"
                          ? "Passed with warnings"
                          : `${singleRes.errors.length} validation error(s) found`}
                    </p>
                    <p className="mt-0.5 text-xs">
                      Expected Tax: ₹{formatINR(singleRes.expectedTax)} · Entered Tax: ₹
                      {formatINR(singleRes.actualTax)} · Invoice Total: ₹{formatINR(singleRes.invoiceTotal)}
                    </p>
                  </div>
                </div>

                {singleRes.errors.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-destructive">
                    {singleRes.errors.map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                )}
                {singleRes.warnings.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-warning-foreground">
                    {singleRes.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
                {singleRes.supplierStateCode && singleRes.posStateCode && singleRes.supplyType && (
                  <p className="text-xs text-muted-foreground">
                    Supply classification:{" "}
                    <strong>
                      {GST_STATES[singleRes.supplierStateCode]} → {GST_STATES[singleRes.posStateCode]}
                    </strong>{" "}
                    ({singleRes.supplyType === "intra" ? "Intra-state: CGST + SGST" : "Inter-state: IGST"}).
                  </p>
                )}
              </div>
            )}
          </Panel>
        </div>
      ) : (
        <div className="space-y-6">
          <Panel
            title="Upload Invoice Register (.xlsx / .csv)"
            action={
              <Button size="sm" variant="outline" onClick={downloadSampleTemplate}>
                <Download /> Download sample template
              </Button>
            }
          >
            <div className="flex flex-wrap items-center gap-4">
              <Button type="button" onClick={() => fileRef.current?.click()}>
                <Upload /> {bulkFileName ? `Replace (${bulkFileName})` : "Choose Excel / CSV file"}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleBulkFile(f);
                  e.target.value = "";
                }}
              />
              <p className="text-xs text-muted-foreground">
                Required columns: Supplier GSTIN, Invoice No, Taxable Value. Optional: Recipient GSTIN, Place of Supply, Invoice Date, GST Rate %, CGST, SGST, IGST, Cess.
              </p>
            </div>
            {bulkSheetNames.length > 1 && bulkSheets && (
              <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Label htmlFor="bulk-sheet-sel" className="text-xs">Worksheet:</Label>
                <select
                  id="bulk-sheet-sel"
                  className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground"
                  value={bulkSelectedSheet}
                  onChange={(e) => {
                    const next = e.target.value;
                    setBulkSelectedSheet(next);
                    parseBulkSheetRows(bulkSheets[next] ?? []);
                  }}
                >
                  {bulkSheetNames.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}
            {bulkError && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {bulkError}
              </p>
            )}
          </Panel>

          {bulkCounts && bulkResults && (
            <Panel
              title="Bulk validation summary"
              action={
                <Button size="sm" variant="outline" onClick={exportBulkReport}>
                  <Download /> Download Validation Report (.xlsx)
                </Button>
              }
            >
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => setFilterStatus("all")}
                  className={`rounded-lg border p-3 text-left ${filterStatus === "all" ? "border-primary bg-secondary" : "border-border"}`}
                >
                  <p className="text-xs text-muted-foreground">Total Invoices</p>
                  <p className="font-display text-xl font-bold text-primary">{bulkCounts.total}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus("valid")}
                  className={`rounded-lg border p-3 text-left ${filterStatus === "valid" ? "border-primary bg-accent" : "border-border"}`}
                >
                  <p className="text-xs text-muted-foreground">Valid</p>
                  <p className="font-display text-xl font-bold text-success">{bulkCounts.valid}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus("warning")}
                  className={`rounded-lg border p-3 text-left ${filterStatus === "warning" ? "border-primary bg-warning" : "border-border"}`}
                >
                  <p className="text-xs text-muted-foreground">Warnings</p>
                  <p className="font-display text-xl font-bold text-warning-foreground">{bulkCounts.warning}</p>
                </button>
                <button
                  type="button"
                  onClick={() => setFilterStatus("error")}
                  className={`rounded-lg border p-3 text-left ${filterStatus === "error" ? "border-primary bg-destructive/10" : "border-border"}`}
                >
                  <p className="text-xs text-muted-foreground">Errors</p>
                  <p className="font-display text-xl font-bold text-destructive">{bulkCounts.error}</p>
                </button>
              </div>

              <div className="max-h-[460px] overflow-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-secondary text-left font-semibold text-primary">
                      <th className="px-2 py-2">Row</th>
                      <th className="px-2 py-2">Status</th>
                      <th className="px-2 py-2">Supplier GSTIN</th>
                      <th className="px-2 py-2">Invoice No</th>
                      <th className="px-2 py-2 text-right">Taxable</th>
                      <th className="px-2 py-2 text-right">Actual Tax</th>
                      <th className="px-2 py-2">Issues / Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBulk.slice(0, 100).map((r) => (
                      <tr key={r.rowNum} className="border-t border-border">
                        <td className="px-2 py-1.5">{r.rowNum}</td>
                        <td className="px-2 py-1.5 font-semibold uppercase">
                          <span
                            className={
                              r.status === "valid"
                                ? "text-success"
                                : r.status === "warning"
                                  ? "text-warning-foreground"
                                  : "text-destructive"
                            }
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 font-mono">{r.supplierGstin}</td>
                        <td className="px-2 py-1.5">{r.invoiceNo}</td>
                        <td className="px-2 py-1.5 text-right">₹{formatINR(r.taxableValue)}</td>
                        <td className="px-2 py-1.5 text-right">₹{formatINR(r.actualTax)}</td>
                        <td className="px-2 py-1.5">
                          {[...r.errors, ...r.warnings].join(" • ") || "All checks passed"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredBulk.length > 100 && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Showing first 100 of {filteredBulk.length} rows. Download the Excel report to view all rows.
                  </p>
                )}
              </div>
            </Panel>
          )}
        </div>
      )}
    </ToolShell>
  );
}
