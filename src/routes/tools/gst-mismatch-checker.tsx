import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { ExcelDrop } from "@/components/toolkit/excel-drop";
import { formatAmount, type WorkbookGrids } from "@/lib/calc/finance-checker";
import {
  buildMismatchSheets,
  compareReturns,
  DEFAULT_TOLERANCE,
  HEAD_LABELS,
  periodLabel,
} from "@/lib/calc/gst-mismatch";
import { downloadBlob } from "@/lib/xlsx-export";
import { checkExcelFile, readWorkbookGrids } from "@/lib/xlsx-read";
import { buildStyledWorkbook } from "@/lib/xlsx-styled";

export const Route = createFileRoute("/tools/gst-mismatch-checker")({
  head: () => ({
    meta: [
      { title: "GST Mismatch Checker (GSTR-1 vs GSTR-3B) — NEXORA" },
      {
        name: "description",
        content:
          "Compare taxable value and output tax between GSTR-1 and GSTR-3B Excel exports and flag differences above Rs 10.",
      },
      { property: "og:title", content: "GST Mismatch Checker — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: GstMismatchPage,
});

type Loaded = { name: string; book: WorkbookGrids };

function GstMismatchPage() {
  const [g1, setG1] = useState<Loaded | null>(null);
  const [g3, setG3] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(f: File, set: (l: Loaded) => void) {
    setError(null);
    const bad = checkExcelFile(f);
    if (bad) return setError(bad);
    try {
      set({ name: f.name, book: await readWorkbookGrids(f) });
    } catch {
      setError(`Couldn't read ${f.name}.`);
    }
  }

  const r = g1 && g3 ? compareReturns(g1.book, g3.book) : null;

  async function download() {
    if (!r) return;
    downloadBlob(
      await buildStyledWorkbook(buildMismatchSheets(r)),
      "GSTR1_vs_GSTR3B_Mismatch_Report.xlsx",
    );
  }

  return (
    <ToolShell
      category="Excel & Data"
      title="GST Mismatch Checker"
      intro="Upload your GSTR-1 and GSTR-3B Excel exports to compare taxable value and output tax (IGST, CGST, SGST, Cess) month by month. Differences above Rs 10 are flagged. Files are processed in your browser."
      onReset={() => {
        setG1(null);
        setG3(null);
        setError(null);
      }}
      instructions={[
        "Upload the GSTR-1 export (portal or offline-tool Excel with Taxable Value and tax columns).",
        "Upload the GSTR-3B export (table 3.1 summary, or a month-wise sheet with Taxable Value, IGST, CGST, SGST, Cess).",
        "Review flagged differences and download the Excel report.",
      ]}
      limitations={[
        "Sheets are read when a header row has 'Taxable value' and tax columns. Credit-note sheets (CDNR/CDNUR) are subtracted.",
        "GSTR-3B rows for nil-rated, exempt, non-GST and inward reverse-charge supplies are excluded.",
        "If a period/month column isn't in both files, full-file totals are compared.",
        "Amendments (B2BA etc.) are added as they appear. Check them by hand.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <Panel title="1. Upload returns">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-muted-foreground">GSTR-1</p>
            <ExcelDrop
              label="Click or drop GSTR-1 .xlsx"
              fileName={g1?.name}
              onFile={(f) => void load(f, setG1)}
              testId="gstr1-input"
            />
            <p className="text-xs font-semibold text-muted-foreground">GSTR-3B</p>
            <ExcelDrop
              label="Click or drop GSTR-3B .xlsx"
              fileName={g3?.name}
              onFile={(f) => void load(f, setG3)}
              testId="gstr3b-input"
            />
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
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
          title="2. Summary"
          action={
            r && (
              <Button onClick={() => void download()}>
                <Download /> Download Excel report
              </Button>
            )
          }
        >
          {!r ? (
            <p className="text-sm text-muted-foreground">
              Upload both files to see the comparison.
            </p>
          ) : (
            <>
              <p
                className={`mb-3 text-sm font-medium ${r.flaggedCount ? "text-destructive" : "text-emerald-600"}`}
              >
                {r.flaggedCount
                  ? `${r.flaggedCount} difference(s) above Rs ${DEFAULT_TOLERANCE} found.`
                  : `No differences above Rs ${DEFAULT_TOLERANCE}. GSTR-1 and GSTR-3B match.`}
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="mismatch-table">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="py-1.5">Period</th>
                      <th>Head</th>
                      <th className="text-right">GSTR-1</th>
                      <th className="text-right">GSTR-3B</th>
                      <th className="text-right">Difference</th>
                      <th className="text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.lines.map((l) => (
                      <tr
                        key={l.period + l.head}
                        className={`border-t border-border ${l.head === "tax" ? "font-semibold" : ""} ${l.flagged ? "bg-red-50 dark:bg-red-950/30" : ""}`}
                      >
                        <td className="py-1">{periodLabel(l.period)}</td>
                        <td>{HEAD_LABELS[l.head]}</td>
                        <td className="text-right tabular-nums">{formatAmount(l.gstr1)}</td>
                        <td className="text-right tabular-nums">{formatAmount(l.gstr3b)}</td>
                        <td className="text-right tabular-nums">{formatAmount(l.diff)}</td>
                        <td
                          className={`text-right text-xs font-semibold ${l.flagged ? "text-destructive" : "text-emerald-600"}`}
                        >
                          {l.flagged ? "MISMATCH" : "OK"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                All amounts in Rs. Difference = GSTR-1 minus GSTR-3B.
              </p>
            </>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
