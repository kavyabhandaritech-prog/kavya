import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  buildReportSheets,
  DEFAULT_CONFIG,
  formatAmount,
  reportFileName,
  runFinanceChecks,
  summarizeChecks,
  type Cell,
  type CheckResult,
  type CheckStatus,
  type WorkbookGrids,
} from "@/lib/calc/finance-checker";
import { dateToIsoLocal } from "@/lib/calc/numbers";
import { downloadBlob } from "@/lib/xlsx-export";
import { buildStyledWorkbook } from "@/lib/xlsx-styled";

export const Route = createFileRoute("/tools/finance-checker")({
  head: () => ({
    meta: [
      { title: "Finance Checker — NEXORA" },
      {
        name: "description",
        content:
          "Check that a balance sheet tallies, P&L ties to capital and schedules tie to the balance sheet, with a colour-coded Excel report.",
      },
      { property: "og:title", content: "Finance Checker — NEXORA" },
      {
        property: "og:description",
        content: "Upload final accounts in Excel and get a green/red check report in seconds.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FinanceCheckerPage,
});

const MAX = 10 * 1024 * 1024;

const STATUS_CLASSES: Record<CheckStatus, { row: string; badge: string }> = {
  PASS: {
    row: "bg-emerald-50 dark:bg-emerald-950/30",
    badge: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200",
  },
  FAIL: {
    row: "bg-red-50 dark:bg-red-950/30",
    badge: "bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200",
  },
  "NOT FOUND": {
    row: "bg-amber-50 dark:bg-amber-950/30",
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200",
  },
  SKIPPED: {
    row: "bg-muted/40",
    badge: "bg-muted text-muted-foreground",
  },
};

const SHEET_ROLES: [string, string][] = [
  ["Balance sheet", "BS, Balance Sheet"],
  ["Profit & loss", "PL, P&L, Profit and Loss"],
  ["Capital account", "CAPITAL, Capital A/c"],
  ["Depreciation schedule", "DEP ACC, Depreciation, Fixed Assets"],
  ["Debtor / creditor lists", "LIST, Schedule"],
];

async function readWorkbook(f: File): Promise<WorkbookGrids> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
  const book: WorkbookGrids = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const ref = ws?.["!ref"];
    if (!ws || !ref) {
      book.push({ name, grid: [] });
      continue;
    }
    // Always start at A1 so reported cell addresses match Excel.
    const range = XLSX.utils.decode_range(ref);
    range.s = { r: 0, c: 0 };
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: null,
      raw: true,
      blankrows: true,
      range,
    });
    const grid: Cell[][] = rows.map((r) =>
      r.map((c) =>
        c instanceof Date
          ? dateToIsoLocal(c)
          : typeof c === "string" || typeof c === "number" || typeof c === "boolean"
            ? c
            : null,
      ),
    );
    book.push({ name, grid });
  }
  return book;
}

function FinanceCheckerPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; book: WorkbookGrids } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toleranceText, setToleranceText] = useState(String(DEFAULT_CONFIG.tolerance));
  const [busy, setBusy] = useState(false);

  const tolerance = Number(toleranceText);
  const toleranceValid =
    toleranceText.trim() !== "" && Number.isFinite(tolerance) && tolerance >= 0;
  const results: CheckResult[] | null =
    file && toleranceValid ? runFinanceChecks(file.book, DEFAULT_CONFIG, tolerance) : null;
  const summary = results ? summarizeChecks(results) : null;

  async function load(f: File) {
    setError(null);
    setFile(null);
    if (!/\.(xlsx|xlsm|xls)$/i.test(f.name)) {
      setError("Please choose an .xlsx, .xlsm or .xls file.");
      return;
    }
    if (f.size > MAX) {
      setError("File is larger than 10 MB.");
      return;
    }
    setBusy(true);
    try {
      const book = await readWorkbook(f);
      if (book.length === 0) {
        setError("The file has no sheets.");
        return;
      }
      setFile({ name: f.name, book });
    } catch {
      setError("Couldn't read this file. Check it opens in Excel and isn't password-protected.");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!file || !results) return;
    const sheets = buildReportSheets(results, {
      sourceName: file.name,
      runAt: new Date(),
      tolerance,
    });
    const blob = await buildStyledWorkbook(sheets);
    downloadBlob(blob, reportFileName(file.name));
  }

  function resetAll() {
    setFile(null);
    setError(null);
    setToleranceText(String(DEFAULT_CONFIG.tolerance));
  }

  const overallClass =
    summary?.overall === "ISSUES FOUND" ? STATUS_CLASSES.FAIL.badge : STATUS_CLASSES.PASS.badge;

  return (
    <ToolShell
      category="Excel & Data"
      title="Finance Checker"
      intro="Upload a set of final accounts in Excel to check that the balance sheet tallies, the P&L ties to the capital account, and the schedules tie to the balance sheet. Files are processed in your browser and never uploaded to a server."
      onReset={resetAll}
      instructions={[
        "Upload an .xlsx, .xlsm or .xls workbook (up to 10 MB) with sheets such as BS, PL, CAPITAL, DEP ACC and LIST.",
        "The checks run straight away. Each row shows the exact cell each figure was read from, so you can trace any mismatch.",
        "Click Download report to get the colour-coded Excel report: green = pass, red = fail.",
      ]}
      limitations={[
        "Figures are found by their labels (for example 'Sundry Debtors', 'To Balance c/d' or 'Total'), not by fixed cell addresses. A check shows 'Not found' if your file uses wording the checker doesn't recognise yet.",
        "Formulas are read using the values Excel last saved. Open and save the file in Excel first if it was generated by another program.",
        "Checks whose sheet isn't in the workbook (for example no LIST sheet) are skipped, not failed.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div className="space-y-6">
          <Panel title="1. Upload workbook">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) void load(f);
              }}
              className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-sm hover:bg-secondary"
            >
              <Upload className="size-6 text-muted-foreground" />
              <span className="font-medium">
                {busy ? "Reading…" : file ? file.name : "Click or drop .xlsx / .xls"}
              </span>
              <span className="text-xs text-muted-foreground">Max 10 MB</span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xlsm,.xls"
              className="hidden"
              data-testid="file-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void load(f);
                e.target.value = "";
              }}
            />
            {file && (
              <p className="mt-3 text-xs text-muted-foreground">
                Sheets found: {file.book.map((s) => s.name).join(", ")}
              </p>
            )}
            {error && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </Panel>

          <Panel title="2. Tolerance">
            <Label htmlFor="tolerance" className="text-sm">
              Allowed rounding difference (₹)
            </Label>
            <Input
              id="tolerance"
              inputMode="decimal"
              className="mt-2"
              value={toleranceText}
              onChange={(e) => setToleranceText(e.target.value)}
            />
            {!toleranceValid && (
              <p role="alert" className="mt-1 text-xs text-destructive">
                Enter zero or a positive amount.
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Differences up to this amount count as a pass.
            </p>
          </Panel>

          <Panel title="Sheets it looks for">
            <table className="w-full text-xs">
              <tbody>
                {SHEET_ROLES.map(([role, names]) => (
                  <tr key={role} className="border-t border-border first:border-t-0">
                    <td className="py-1.5 pr-2 font-medium text-foreground">{role}</td>
                    <td className="py-1.5 text-muted-foreground">{names}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted-foreground">
              Sheet names are matched loosely and ignore case.
            </p>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel
            title="Results"
            action={
              results && (
                <Button onClick={() => void download()}>
                  <Download /> Download report
                </Button>
              )
            }
          >
            {!results || !summary ? (
              <p className="text-sm text-muted-foreground">Upload a workbook to run the checks.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3" data-testid="summary">
                  <span className={`rounded-md px-3 py-1 text-sm font-semibold ${overallClass}`}>
                    {summary.overall}
                  </span>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    Pass {summary.pass} · Fail {summary.fail} · Not found {summary.notFound} ·
                    Skipped {summary.skipped}
                  </span>
                </div>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-xs" data-testid="results-table">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="px-2 py-1.5 font-medium">Check</th>
                        <th className="px-2 py-1.5 font-medium">Left</th>
                        <th className="px-2 py-1.5 font-medium">Right</th>
                        <th className="px-2 py-1.5 text-right font-medium">Difference</th>
                        <th className="px-2 py-1.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((r) => (
                        <tr
                          key={r.index}
                          className={`border-t border-border align-top ${STATUS_CLASSES[r.status].row}`}
                        >
                          <td className="px-2 py-2">
                            <p className="font-medium text-foreground">{r.name}</p>
                            <p className="text-muted-foreground">{r.category}</p>
                            {r.note && <p className="mt-1 text-muted-foreground">{r.note}</p>}
                          </td>
                          <td className="px-2 py-2">
                            <SideCell value={r.left?.value} source={r.leftSource} />
                          </td>
                          <td className="px-2 py-2">
                            <SideCell value={r.right?.value} source={r.rightSource} />
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {r.difference === null ? "—" : formatAmount(r.difference)}
                          </td>
                          <td className="px-2 py-2">
                            <span
                              className={`inline-block whitespace-nowrap rounded px-2 py-0.5 font-semibold ${STATUS_CLASSES[r.status].badge}`}
                            >
                              {r.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}

function SideCell({ value, source }: { value: number | undefined; source: string }) {
  return (
    <>
      <p className="tabular-nums font-medium text-foreground">
        {value === undefined ? "—" : formatAmount(value)}
      </p>
      {source && <p className="break-words text-muted-foreground">{source}</p>}
    </>
  );
}
