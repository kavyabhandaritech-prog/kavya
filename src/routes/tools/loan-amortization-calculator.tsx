import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatRupees,
} from "@/components/nexora/calculator-ui";
import {
  amortizationScheduleToCsv,
  calculateLoanAmortization,
  type LoanAmortizationInput,
} from "@/lib/calc/finance-calculators";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/loan-amortization-calculator")({
  head: () => ({
    meta: [
      { title: "Loan Amortization Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Model loan repayments with extra monthly or lump-sum prepayments to see outstanding principal, remaining tenure, and interest saved.",
      },
      { property: "og:title", content: "Loan Amortization Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: LoanAmortizationPage,
});

const DEFAULT_INPUT: LoanAmortizationInput = {
  principal: "2500000",
  annualRate: "8.5",
  tenureValue: "15",
  tenureUnit: "years",
  extraMonthly: "5000",
  lumpSumAmount: "0",
  lumpSumMonth: "12",
  elapsedMonths: "0",
};

function LoanAmortizationPage() {
  const [input, setInput] = useState<LoanAmortizationInput>(DEFAULT_INPUT);
  const [showAll, setShowAll] = useState(false);

  const result = useMemo(() => calculateLoanAmortization(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function handleDownloadCsv() {
    if (!result.ok) return;
    const csv = amortizationScheduleToCsv(result.data.schedule);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    downloadBlob(blob, "loan-amortization-extra-payments.csv");
  }

  function resetAll() {
    setInput(DEFAULT_INPUT);
    setShowAll(false);
  }

  const visibleRows = result.ok
    ? showAll
      ? result.data.schedule
      : result.data.schedule.slice(0, 24)
    : [];

  return (
    <ToolShell
      category="Calculators"
      title="Loan Amortization Calculator"
      intro="Analyze how recurring extra monthly payments or one-time lump-sum prepayments reduce your outstanding principal, shorten remaining tenure, and save total loan interest."
      onReset={resetAll}
      instructions={[
        "Enter loan principal, annual interest rate, and original tenure.",
        "Add optional extra monthly payments or a one-time prepayment in a specific month.",
        "Optionally set EMIs already paid to inspect current outstanding principal and remaining tenure.",
      ]}
      limitations={[
        "Assumes 100% of extra payments go directly toward reducing principal and shorten tenure while keeping scheduled base EMI constant.",
        "Assumes zero prepayment/foreclosure penalty and no floating interest rate changes.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Loan & Prepayment Inputs">
          <div className="space-y-4">
            <CalcField
              id="amort-principal"
              label="Loan Amount"
              prefix="₹"
              value={String(input.principal)}
              onChange={(v) => setInput((p) => ({ ...p, principal: v }))}
              error={errors["principal"]}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <CalcField
                id="amort-rate"
                label="Annual Interest Rate"
                suffix="% p.a."
                value={String(input.annualRate)}
                onChange={(v) => setInput((p) => ({ ...p, annualRate: v }))}
                error={errors["annualRate"]}
              />
              <div>
                <CalcField
                  id="amort-tenure"
                  label={`Original Tenure (${input.tenureUnit})`}
                  value={String(input.tenureValue)}
                  onChange={(v) => setInput((p) => ({ ...p, tenureValue: v }))}
                  error={errors["tenureValue"]}
                />
                <div className="mt-1.5 flex gap-1">
                  {(["years", "months"] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, tenureUnit: unit }))}
                      className={`rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                        input.tenureUnit === unit
                          ? "border-brand bg-brand-soft text-brand-soft-foreground"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                Optional Extra Payments &amp; Progress
              </h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <CalcField
                  id="amort-extra"
                  label="Extra Monthly Payment"
                  prefix="₹"
                  value={String(input.extraMonthly)}
                  onChange={(v) => setInput((p) => ({ ...p, extraMonthly: v }))}
                  error={errors["extraMonthly"]}
                  hint="Applied every month toward principal."
                />
                <CalcField
                  id="amort-elapsed"
                  label="EMIs Already Paid"
                  suffix="mos"
                  value={String(input.elapsedMonths)}
                  onChange={(v) => setInput((p) => ({ ...p, elapsedMonths: v }))}
                  error={errors["elapsedMonths"]}
                  hint="Use 0 for a brand-new loan."
                />
              </div>

              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <CalcField
                  id="amort-lump"
                  label="One-Time Lump Sum"
                  prefix="₹"
                  value={String(input.lumpSumAmount)}
                  onChange={(v) => setInput((p) => ({ ...p, lumpSumAmount: v }))}
                  error={errors["lumpSumAmount"]}
                />
                <CalcField
                  id="amort-lump-mo"
                  label="Lump Sum in Month #"
                  value={String(input.lumpSumMonth)}
                  onChange={(v) => setInput((p) => ({ ...p, lumpSumMonth: v }))}
                  error={errors["lumpSumMonth"]}
                />
              </div>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>

            <CalcFormulaBox
              title="Visible Calculation Assumptions"
              formula="Monthly Interest = Opening Balance × (R / 1200); Principal Reduction = (Base EMI − Interest) + Extra Payment"
              notes={[
                "Interest is compounded monthly on the reducing balance.",
                "Base scheduled EMI stays fixed; prepayments directly shorten the payoff horizon instead of lowering EMI.",
                "Final installment adjusts automatically to bring closing balance cleanly to ₹0.00.",
              ]}
            />
          </div>
        </Panel>

        <Panel
          title="Amortization Impact & Schedule"
          action={
            result.ok && (
              <Button type="button" size="sm" variant="outline" onClick={handleDownloadCsv}>
                <Download className="size-4" /> Download CSV
              </Button>
            )
          }
        >
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Correct the highlighted loan or prepayment inputs to view updated amortization metrics.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Monthly Repayment",
                    value: formatRupees(result.data.effectiveMonthlyOutflow),
                    sublabel: `Base EMI ${formatRupees(result.data.scheduledEmi)}`,
                    tone: "primary",
                  },
                  {
                    label: "Interest Saved (Prepayment)",
                    value: formatRupees(result.data.totalInterestSaved),
                    sublabel: `${result.data.monthsSaved} months saved`,
                    tone: "success",
                  },
                  {
                    label: "Total Interest Payable",
                    value: formatRupees(result.data.actualTotalInterest),
                    sublabel: `Without extra: ${formatRupees(result.data.baseTotalInterest)}`,
                  },
                ]}
              />

              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label:
                      result.data.elapsedMonths > 0
                        ? `Outstanding After Month ${result.data.elapsedMonths}`
                        : "Opening Principal",
                    value: formatRupees(result.data.outstandingPrincipalAtElapsed),
                  },
                  {
                    label:
                      result.data.elapsedMonths > 0
                        ? `Interest Paid (${result.data.elapsedMonths} mos)`
                        : "Interest Paid So Far",
                    value: formatRupees(result.data.interestPaidToElapsed),
                  },
                  {
                    label: "Remaining Tenure",
                    value: `${result.data.remainingTenureMonths} months`,
                    sublabel: `Payoff at month ${result.data.actualTenureMonths} of ${result.data.baseTenureMonths}`,
                  },
                ]}
              />

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Payoff Schedule</h3>
                  {result.data.schedule.length > 24 && (
                    <button
                      type="button"
                      onClick={() => setShowAll((s) => !s)}
                      className="text-xs font-medium text-brand hover:underline"
                    >
                      {showAll
                        ? "Show first 24 months"
                        : `Show all ${result.data.schedule.length} months`}
                    </button>
                  )}
                </div>

                <div className="max-h-96 overflow-auto rounded-lg border border-border">
                  <table className="w-full border-collapse text-xs tabular-nums">
                    <thead className="sticky top-0 bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Mo</th>
                        <th className="px-3 py-2 text-right font-semibold">Opening</th>
                        <th className="px-3 py-2 text-right font-semibold">Extra</th>
                        <th className="px-3 py-2 text-right font-semibold">Principal</th>
                        <th className="px-3 py-2 text-right font-semibold">Interest</th>
                        <th className="px-3 py-2 text-right font-semibold">Closing</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {visibleRows.map((row) => (
                        <tr key={row.month} className="hover:bg-secondary/30">
                          <td className="px-3 py-1.5 font-mono text-muted-foreground">{row.month}</td>
                          <td className="px-3 py-1.5 text-right">{formatRupees(row.openingBalance)}</td>
                          <td className="px-3 py-1.5 text-right text-success">
                            {row.extraPaid > 0 ? formatRupees(row.extraPaid) : "—"}
                          </td>
                          <td className="px-3 py-1.5 text-right text-brand">
                            {formatRupees(row.principalComponent)}
                          </td>
                          <td className="px-3 py-1.5 text-right">{formatRupees(row.interestComponent)}</td>
                          <td className="px-3 py-1.5 text-right font-medium">
                            {formatRupees(row.closingBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
