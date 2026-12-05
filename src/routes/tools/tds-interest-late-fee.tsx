import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, Download, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { formatINR, formatIsoForDisplay, parseIsoDate, parseNumber } from "@/lib/calc/numbers";
import {
  computeLateFee234E,
  computeTdsInterest,
  defaultReturnDueDate,
  defaultTdsDueDate,
  SAMPLE_TDS_201_ENTRIES,
  SAMPLE_TDS_234E,
  validateTdsEntry,
  type MonthCountMethod,
  type TdsInterestEntry,
  type TdsQuarter,
} from "@/lib/calc/tds-interest";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/tds-interest-late-fee")({
  head: () => ({
    meta: [
      { title: "TDS Interest & Late Fee Calculator (201(1A) & 234E) — NEXORA" },
      {
        name: "description",
        content:
          "Calculate TDS late deduction (1% p.m.), late deposit interest (1.5% p.m.) u/s 201(1A) and Section 234E return late fee (₹200/day).",
      },
      { property: "og:title", content: "TDS Interest & Late Fee Calculator — NEXORA" },
      {
        property: "og:description",
        content: "Section 201(1A) interest & Section 234E late fee calculator with Excel export.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TdsInterestPage,
});

const selectCls = "mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

const SECTIONS = [
  "194C (Contractor)",
  "194J (Professional / Technical)",
  "194H (Commission / Brokerage)",
  "194I (Rent)",
  "194A (Interest other than securities)",
  "194Q (Purchase of Goods)",
  "192 (Salary)",
  "195 (Non-Resident)",
  "Other Section",
];

function TdsInterestPage() {
  const [monthMethod, setMonthMethod] = useState<MonthCountMethod>("traces");
  const [entries, setEntries] = useState<TdsInterestEntry[]>([]);
  const [isSampleMode, setIsSampleMode] = useState(false);

  const [form, setForm] = useState({
    section: SECTIONS[0]!,
    tdsAmount: "",
    deductibleDate: "",
    deductionDate: "",
    dueDate: "",
    paymentDate: "",
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Section 234E State — starts blank so sample figures are never mistaken for user output
  const [fyStart, setFyStart] = useState(2025);
  const [quarter, setQuarter] = useState<TdsQuarter>("Q1");
  const [returnTdsTotal, setReturnTdsTotal] = useState("");
  const [returnDue, setReturnDue] = useState(() => defaultReturnDueDate(2025, "Q1"));
  const [filingDate, setFilingDate] = useState("");

  function onDeductionDateChange(val: string) {
    const autoDue = defaultTdsDueDate(val);
    setForm((prev) => ({
      ...prev,
      deductionDate: val,
      dueDate: autoDue ?? prev.dueDate,
    }));
  }

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const v = validateTdsEntry(form);
    setFormErrors(v.errors);
    if (Object.keys(v.errors).length || v.tdsAmount === undefined) return;
    setEntries((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        section: form.section,
        tdsAmount: v.tdsAmount!,
        deductibleDate: form.deductibleDate,
        deductionDate: form.deductionDate,
        dueDate: form.dueDate,
        paymentDate: form.paymentDate,
        monthMethod,
      },
    ]);
    setIsSampleMode(false);
    setForm((prev) => ({ ...prev, tdsAmount: "" }));
  }

  function loadSampleData() {
    setFormErrors({});
    setMonthMethod("traces");
    setEntries(
      SAMPLE_TDS_201_ENTRIES.map((e, i) => ({
        ...e,
        id: `sample-tds-${i}`,
        monthMethod: "traces",
      })),
    );
    setFyStart(SAMPLE_TDS_234E.fyStart);
    setQuarter(SAMPLE_TDS_234E.quarter);
    setReturnTdsTotal(SAMPLE_TDS_234E.returnTdsTotal);
    setReturnDue(SAMPLE_TDS_234E.returnDue);
    setFilingDate(SAMPLE_TDS_234E.filingDate);
    setIsSampleMode(true);
  }

  const dueWarning =
    parseIsoDate(form.dueDate) !== null &&
    parseIsoDate(form.deductionDate) !== null &&
    parseIsoDate(form.dueDate)! < parseIsoDate(form.deductionDate)!
      ? "Deposit due date is earlier than actual deduction date — verify the dates."
      : null;

  const workings = useMemo(
    () => entries.map((entry) => computeTdsInterest({ ...entry, monthMethod })),
    [entries, monthMethod],
  );
  const totalInterest = workings.reduce((sum, w) => sum + w.totalInterest, 0);

  const parsedReturnTds = parseNumber(returnTdsTotal);
  const returnDueValid = parseIsoDate(returnDue) !== null;
  const filingDateValid = parseIsoDate(filingDate) !== null;
  const fee234E = useMemo(() => {
    if (parsedReturnTds.kind !== "ok") return null;
    return computeLateFee234E(parsedReturnTds.value, returnDue, filingDate);
  }, [parsedReturnTds, returnDue, filingDate]);

  async function exportXlsx() {
    const interestRows = workings.map((w) => [
      w.entry.section,
      w.entry.tdsAmount,
      w.entry.deductibleDate,
      w.entry.deductionDate,
      w.entry.dueDate,
      w.entry.paymentDate,
      w.lateDeductionMonths,
      w.lateDeductionInterest,
      w.latePaymentMonths,
      w.latePaymentInterest,
      w.totalInterest,
    ]);
    const feeRows = fee234E
      ? [
          ["Financial Year", `FY ${fyStart}-${String(fyStart + 1).slice(2)}`],
          ["Quarter", quarter],
          ["Total TDS in Statement (₹)", parsedReturnTds.kind === "ok" ? parsedReturnTds.value : 0],
          ["Return Due Date", returnDue],
          ["Actual Filing Date", filingDate],
          ["Days of Delay", fee234E.delayDays],
          ["Uncapped Fee (₹200/day)", fee234E.uncappedFee],
          ["Section 234E Late Fee Payable (₹)", fee234E.lateFee234E],
        ]
      : [["Section 234E Late Fee", "Not computed — enter a valid non-negative TDS amount and dates."]];

    const blob = await buildWorkbook([
      {
        name: "Sec 201(1A) Interest",
        widths: [24, 14, 13, 13, 13, 13, 12, 16, 12, 16, 16],
        rows: [
          [
            "Section",
            "TDS (₹)",
            "Deductible On",
            "Deducted On",
            "Due Date",
            "Deposited On",
            "1% Months",
            "1% Interest (₹)",
            "1.5% Months",
            "1.5% Interest (₹)",
            "Total Interest (₹)",
          ],
          ...interestRows,
          [],
          ["Total Interest", "", "", "", "", "", "", "", "", "", Number(totalInterest.toFixed(2))],
        ],
      },
      { name: "Sec 234E Late Fee", widths: [30, 20], rows: feeRows },
    ]);
    downloadBlob(blob, `tds-interest-234e-FY${fyStart}-${String(fyStart + 1).slice(2)}.xlsx`);
  }

  function resetAll() {
    setMonthMethod("traces");
    setEntries([]);
    setIsSampleMode(false);
    setForm({
      section: SECTIONS[0]!,
      tdsAmount: "",
      deductibleDate: "",
      deductionDate: "",
      dueDate: "",
      paymentDate: "",
    });
    setFormErrors({});
    setFyStart(2025);
    setQuarter("Q1");
    setReturnTdsTotal("");
    setReturnDue(defaultReturnDueDate(2025, "Q1"));
    setFilingDate("");
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="TDS Interest & Late Fee Calculator"
      intro="Compute Section 201(1A) interest for late deduction (1% p.m.) and late deposit (1.5% p.m.), plus Section 234E return late filing fee (₹200/day capped at TDS amount)."
      onReset={resetAll}
      instructions={[
        "Select TRACES Calendar Month or Exact Anniversary counting, choose the TDS section, and enter deduction/deposit dates.",
        "Add multiple deduction lines to build a Section 201(1A) interest schedule (or click Load sample to inspect sample calculations).",
        "Enter your Section 234E statement total and dates, then download both schedules in one Excel file.",
      ]}
      limitations={[
        "Interest applies per month or part of a month; TRACES normally computes calendar-month touches while taxpayers sometimes contest anniversary splits.",
        "Section 234E fee is capped at total TDS in the statement; delays beyond 1 year may separately attract Section 271H penalty.",
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" onClick={loadSampleData}>
          <Play /> Load sample data
        </Button>
        {isSampleMode && (
          <span className="rounded-md bg-warning px-2.5 py-1 text-xs font-medium text-warning-foreground">
            Sample Data Loaded — Demonstration Figures Only (Edit inputs or Reset to clear)
          </span>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="1. Add TDS Challan / Deduction Entry (Sec 201(1A))">
          <form onSubmit={addEntry} noValidate className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="monthMethod">Month counting method</Label>
                <select
                  id="monthMethod"
                  className={selectCls}
                  value={monthMethod}
                  onChange={(e) => setMonthMethod(e.target.value as MonthCountMethod)}
                >
                  <option value="traces">TRACES Calendar Month (Default)</option>
                  <option value="anniversary">Exact Anniversary + Part Month</option>
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  {monthMethod === "traces"
                    ? "Counts each calendar month touched from deduction to payment."
                    : "Counts full date-to-date months plus 1 for any extra days."}
                </p>
              </div>
              <div>
                <Label htmlFor="section">TDS Section</Label>
                <select
                  id="section"
                  className={selectCls}
                  value={form.section}
                  onChange={(e) => setForm({ ...form, section: e.target.value })}
                >
                  {SECTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="tdsAmount">TDS Amount (₹)</Label>
                <Input
                  id="tdsAmount"
                  inputMode="decimal"
                  className="mt-1 tabular-nums"
                  placeholder="e.g. 25000"
                  value={form.tdsAmount}
                  onChange={(e) => setForm({ ...form, tdsAmount: e.target.value })}
                />
                <FieldError msg={formErrors["tdsAmount"]} />
              </div>
              <div>
                <Label htmlFor="deductibleDate">Date Tax Was Deductible</Label>
                <Input
                  id="deductibleDate"
                  type="date"
                  className="mt-1 tabular-nums"
                  value={form.deductibleDate}
                  onChange={(e) => setForm({ ...form, deductibleDate: e.target.value })}
                />
                <FieldError msg={formErrors["deductibleDate"]} />
              </div>
              <div>
                <Label htmlFor="deductionDate">Actual Date of Deduction</Label>
                <Input
                  id="deductionDate"
                  type="date"
                  className="mt-1 tabular-nums"
                  value={form.deductionDate}
                  onChange={(e) => onDeductionDateChange(e.target.value)}
                />
                <FieldError msg={formErrors["deductionDate"]} />
              </div>
              <div>
                <Label htmlFor="dueDate">Deposit Due Date</Label>
                <Input
                  id="dueDate"
                  type="date"
                  className="mt-1 tabular-nums"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                />
                <p className="mt-1 text-xs text-muted-foreground">Auto-filled: 7th next month (30 Apr for March)</p>
                <FieldError msg={formErrors["dueDate"]} />
                {dueWarning && !formErrors["dueDate"] && (
                  <p className="mt-1 text-xs text-warning-foreground">{dueWarning}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="paymentDate">Actual Challan Deposit Date</Label>
                <Input
                  id="paymentDate"
                  type="date"
                  className="mt-1 max-w-56 tabular-nums"
                  value={form.paymentDate}
                  onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                />
                <FieldError msg={formErrors["paymentDate"]} />
              </div>
            </div>
            <Button type="submit">Add to interest computation</Button>
          </form>
        </Panel>

        <Panel
          title="Section 201(1A) Interest Schedule"
          action={
            (workings.length > 0 || fee234E !== null) && (
              <Button size="sm" variant="outline" onClick={exportXlsx}>
                <Download /> Download Excel report
              </Button>
            )
          }
        >
          {workings.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Add one or more TDS deduction entries (or click <strong>Load sample data</strong>) to see the interest breakdown.
            </p>
          ) : (
            <div className="space-y-3">
              {workings.map((w) => (
                <div key={w.entry.id} className="rounded-lg border border-border p-3 text-sm" data-testid="tds-row">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                    <div>
                      <p className="font-medium text-primary">
                        {w.entry.section} · ₹{formatINR(w.entry.tdsAmount)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Deducted {formatIsoForDisplay(w.entry.deductionDate)} · Due{" "}
                        {formatIsoForDisplay(w.entry.dueDate)} · Paid {formatIsoForDisplay(w.entry.paymentDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="font-display font-bold tabular-nums text-primary">₹{formatINR(w.totalInterest)}</span>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Remove entry"
                        onClick={() => {
                          setEntries(entries.filter((x) => x.id !== w.entry.id));
                          setIsSampleMode(false);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 font-mono text-xs">{w.note}</p>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-3 font-semibold tabular-nums">
                <span>Total Sec 201(1A) Interest</span>
                <span data-testid="tds-total-interest">₹{formatINR(totalInterest)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Note: Once payment crosses the due date, 1.5% interest u/s 201(1A)(ii) runs from the date of deduction to the date of payment.
              </p>
            </div>
          )}
        </Panel>

        <Panel title="2. Section 234E Late Return Fee Calculator">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="fyStart">Financial Year</Label>
              <select
                id="fyStart"
                className={selectCls}
                value={fyStart}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  setFyStart(y);
                  setReturnDue(defaultReturnDueDate(y, quarter));
                  setIsSampleMode(false);
                }}
              >
                {Array.from({ length: 8 }, (_, i) => 2019 + i).map((y) => (
                  <option key={y} value={y}>
                    FY {y}-{String(y + 1).slice(2)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="quarter">Quarter (Form 24Q / 26Q / 27Q)</Label>
              <select
                id="quarter"
                className={selectCls}
                value={quarter}
                onChange={(e) => {
                  const q = e.target.value as TdsQuarter;
                  setQuarter(q);
                  setReturnDue(defaultReturnDueDate(fyStart, q));
                  setIsSampleMode(false);
                }}
              >
                <option value="Q1">Q1 (Apr–Jun) — Due 31 Jul</option>
                <option value="Q2">Q2 (Jul–Sep) — Due 31 Oct</option>
                <option value="Q3">Q3 (Oct–Dec) — Due 31 Jan</option>
                <option value="Q4">Q4 (Jan–Mar) — Due 31 May</option>
              </select>
            </div>
            <div>
              <Label htmlFor="returnTds">Total TDS in Return (₹)</Label>
              <Input
                id="returnTds"
                inputMode="decimal"
                placeholder="e.g. 45000"
                className="mt-1 tabular-nums"
                value={returnTdsTotal}
                onChange={(e) => {
                  setReturnTdsTotal(e.target.value);
                  setIsSampleMode(false);
                }}
              />
              {parsedReturnTds.kind === "invalid" && <FieldError msg="Enter a valid number." />}
              {parsedReturnTds.kind === "ok" && parsedReturnTds.value < 0 && (
                <FieldError msg="TDS amount cannot be negative." />
              )}
            </div>
            <div>
              <Label htmlFor="returnDue">Return Due Date</Label>
              <Input
                id="returnDue"
                type="date"
                className="mt-1 tabular-nums"
                value={returnDue}
                onChange={(e) => {
                  setReturnDue(e.target.value);
                  setIsSampleMode(false);
                }}
              />
              {!returnDueValid && <FieldError msg="Enter a valid date." />}
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="filingDate">Actual / Expected Filing Date</Label>
              <Input
                id="filingDate"
                type="date"
                className="mt-1 max-w-56 tabular-nums"
                value={filingDate}
                onChange={(e) => {
                  setFilingDate(e.target.value);
                  setIsSampleMode(false);
                }}
              />
              {filingDate !== "" && !filingDateValid && <FieldError msg="Enter a valid date." />}
            </div>
          </div>
        </Panel>

        <Panel
          title={isSampleMode ? "Section 234E Result (Sample)" : "Section 234E Result"}
          action={
            fee234E && (
              <Button size="sm" variant="outline" onClick={exportXlsx}>
                <Download /> Excel report
              </Button>
            )
          }
        >
          {!fee234E ? (
            <p className="text-sm text-muted-foreground">
              Enter your Total TDS in Return and Actual / Expected Filing Date (or click <strong>Load sample data</strong>) to compute the Section 234E fee.
            </p>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-secondary p-3">
                  <p className="text-xs text-muted-foreground">Delay Days</p>
                  <p className="font-display text-2xl font-bold tabular-nums text-primary">{fee234E.delayDays}</p>
                </div>
                <div className="rounded-lg bg-accent p-3 text-accent-foreground">
                  <p className="text-xs">Sec 234E Fee Payable</p>
                  <p className="font-display text-2xl font-bold tabular-nums" data-testid="fee-234e">
                    ₹{formatINR(fee234E.lateFee234E, 0)}
                  </p>
                </div>
              </div>
              <p className="font-mono text-xs">
                {fee234E.delayDays} days × ₹200/day = ₹{formatINR(fee234E.uncappedFee, 0)}
                {fee234E.cappedByTds ? ` (capped at TDS ₹${formatINR(parsedReturnTds.kind === "ok" ? parsedReturnTds.value : 0, 0)})` : ""}
              </p>
              {fee234E.beyondOneYear271HRisk && (
                <div className="flex gap-2 rounded-lg bg-warning p-3 text-xs text-warning-foreground">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>
                    Delay exceeds 1 year from due date — Section 271H penalty (₹10,000 to ₹1,00,000) may also be levied unless TDS + interest + 234E fee were paid and return filed within 1 year.
                  </span>
                </div>
              )}
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}

