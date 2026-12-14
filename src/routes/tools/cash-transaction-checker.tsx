import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { ExcelDrop } from "@/components/toolkit/excel-drop";
import { formatAmount, type WorkbookGrids } from "@/lib/calc/finance-checker";
import {
  buildCashReportSheets,
  checkCashBook,
  DEFAULT_CASH_LIMIT,
  FLAG_INFO,
  type CashFlag,
} from "@/lib/calc/cash-transactions";
import { formatIsoForDisplay } from "@/lib/calc/numbers";
import { downloadBlob } from "@/lib/xlsx-export";
import { checkExcelFile, readWorkbookGrids } from "@/lib/xlsx-read";
import { buildStyledWorkbook } from "@/lib/xlsx-styled";

export const Route = createFileRoute("/tools/cash-transaction-checker")({
  head: () => ({
    meta: [
      { title: "Cash Transaction Checker (Sec 269SS/269T) — NEXORA" },
      {
        name: "description",
        content:
          "Flag cash receipts and payments of Rs 20,000 or more and cash loans in a Tally cash book, with a Form 3CD clause 31 report.",
      },
      { property: "og:title", content: "Cash Transaction Checker (Sec 269SS/269T) — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: CashCheckerPage,
});

function CashCheckerPage() {
  const [file, setFile] = useState<{ name: string; book: WorkbookGrids } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(f: File) {
    setError(null);
    const bad = checkExcelFile(f);
    if (bad) return setError(bad);
    try {
      setFile({ name: f.name, book: await readWorkbookGrids(f) });
    } catch {
      setError(`Couldn't read ${f.name}.`);
    }
  }

  const r = file ? checkCashBook(file.book) : null;

  async function download() {
    if (!r || !file) return;
    const base = file.name.replace(/\.(xlsx|xlsm|xls)$/i, "");
    downloadBlob(
      await buildStyledWorkbook(buildCashReportSheets(r)),
      `${base}_269SS_269T_Form3CD.xlsx`,
    );
  }

  return (
    <ToolShell
      category="Excel & Data"
      title="Cash Transaction Checker (Sec 269SS/269T)"
      intro={`Upload a Tally cash book export to flag cash receipts and payments of Rs ${DEFAULT_CASH_LIMIT.toLocaleString("en-IN")} or more, and every cash loan or deposit taken or repaid. Download the flagged list for Form 3CD clause 31. Files are processed in your browser.`}
      onReset={() => {
        setFile(null);
        setError(null);
      }}
      instructions={[
        "In Tally: Display → Account Books → Cash/Bank Book → Cash → Export as Excel (with Date, Particulars, Vch Type, Vch No., Debit, Credit).",
        "Upload the file and review the flagged entries.",
        "Download the report and use it for Form 3CD clause 31 (and 21 for 40A(3)).",
      ]}
      limitations={[
        "Sec 269SS/269T apply at Rs 20,000 or more, so amounts equal to the limit are flagged too.",
        "Loans and deposits are recognised from ledger names (loan, deposit, unsecured, advance from/to, repay…). Check the nature of each party.",
        "Contra vouchers (cash deposited into or withdrawn from your own bank) are skipped.",
        "The limit applies per transaction. Aggregate per person per day (269ST) isn't computed.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <Panel title="1. Upload cash book">
          <ExcelDrop
            label="Click or drop cash book .xlsx"
            fileName={file?.name}
            onFile={(f) => void load(f)}
            testId="file-input"
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          )}
          {r && (
            <dl className="mt-4 space-y-1 text-sm">
              {(Object.keys(FLAG_INFO) as CashFlag[]).map((f) => (
                <div key={f} className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{FLAG_INFO[f].label}</dt>
                  <dd className="font-semibold tabular-nums">{r.counts[f]}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-2 border-t pt-1">
                <dt className="text-muted-foreground">Entries read / contra skipped</dt>
                <dd className="tabular-nums">
                  {r.entries.length} / {r.skippedContra}
                </dd>
              </div>
            </dl>
          )}
          {r && r.warnings.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 rounded-lg bg-amber-50 p-3 pl-6 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {r.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={`2. Flagged entries${r ? ` (${r.flagged.length})` : ""}`}
          action={
            r &&
            r.entries.length > 0 && (
              <Button onClick={() => void download()}>
                <Download /> Download Form 3CD report
              </Button>
            )
          }
        >
          {!r ? (
            <p className="text-sm text-muted-foreground">
              Upload a cash book to see flagged entries.
            </p>
          ) : r.flagged.length === 0 ? (
            <p className="text-sm text-emerald-600">No cash transactions flagged.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="cash-table">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-1.5">Date</th>
                    <th>Particulars</th>
                    <th>Vch</th>
                    <th className="text-right">Receipt</th>
                    <th className="text-right">Payment</th>
                    <th className="pl-3">Flag</th>
                  </tr>
                </thead>
                <tbody>
                  {r.flagged.map((e) => (
                    <tr key={e.row} className="border-t border-border align-top">
                      <td className="whitespace-nowrap py-1">
                        {e.date ? formatIsoForDisplay(e.date) : ""}
                      </td>
                      <td>{e.particulars}</td>
                      <td className="whitespace-nowrap text-xs text-muted-foreground">
                        {e.vchType} {e.vchNo}
                      </td>
                      <td className="text-right tabular-nums">
                        {e.receipt ? formatAmount(e.receipt) : ""}
                      </td>
                      <td className="text-right tabular-nums">
                        {e.payment ? formatAmount(e.payment) : ""}
                      </td>
                      <td className="pl-3 text-xs">
                        {e.flags.map((f) => (
                          <div key={f}>
                            <span className="font-semibold text-destructive">
                              {FLAG_INFO[f].label}
                            </span>
                            <span className="block text-muted-foreground">
                              {FLAG_INFO[f].clause}
                            </span>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
