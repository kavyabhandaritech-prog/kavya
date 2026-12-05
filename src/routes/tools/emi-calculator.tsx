import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSplitBar,
  CalcSummaryGrid,
  formatRupees,
} from "@/components/nexora/calculator-ui";
import {
  amortizationScheduleToCsv,
  calculateEmi,
  type EmiInput,
} from "@/lib/calc/finance-calculators";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/emi-calculator")({
  head: () => ({
    meta: [
      { title: "EMI Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Calculate monthly EMI, total interest, total repayment, principal-vs-interest breakdown, and download the amortization schedule as CSV.",
      },
      { property: "og:title", content: "EMI Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: EmiCalculatorPage,
});

const DEFAULT_INPUT: EmiInput = {
  principal: "1000000",
  annualRate: "8.75",
  tenureValue: "10",
  tenureUnit: "years",
};

function EmiCalculatorPage() {
  const [input, setInput] = useState<EmiInput>(DEFAULT_INPUT);
  const [showFullSchedule, setShowFullSchedule] = useState(false);

  const result = useMemo(() => calculateEmi(input), [input]);

  function handleDownloadCsv() {
    if (!result.ok) return;
    const csv = amortizationScheduleToCsv(result.data.schedule);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    downloadBlob(blob, "emi-amortization-schedule.csv");
  }

  function resetAll() {
    setInput(DEFAULT_INPUT);
    setShowFullSchedule(false);
  }

  const errors = result.ok ? {} : result.errors;
  const visibleRows = result.ok
    ? showFullSchedule
      ? result.data.schedule
      : result.data.schedule.slice(0, 24)
    : [];

  return (
    <ToolShell
      category="Calculators"
      title="EMI Calculator"
      intro="Calculate monthly Equated Monthly Installment (EMI), total interest payable, principal-versus-interest split, and export the full month-by-month repayment schedule to CSV."
      onReset={resetAll}
      instructions={[
        "Enter the loan principal, annual interest rate, and tenure in years or months.",
        "Review monthly EMI, total interest, total repayment, and the principal-vs-interest bar immediately.",
        "Inspect the month-by-month amortization schedule or click Download CSV for spreadsheet analysis.",
      ]}
      limitations={[
        "Uses standard fixed-rate monthly reducing-balance compounding across equal monthly installments.",
        "Does not include loan processing fees, stamp duty, insurance premiums, or floating rate resets.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Loan Parameters">
          <div className="space-y-4">
            <CalcField
              id="emi-principal"
              label="Loan Amount"
              prefix="₹"
              value={String(input.principal)}
              onChange={(v) => setInput((p) => ({ ...p, principal: v }))}
              error={errors["principal"]}
              hint="Supports Indian or international comma formatting (e.g. 10,00,000)."
            />

            <CalcField
              id="emi-rate"
              label="Annual Interest Rate (%)"
              suffix="% p.a."
              value={String(input.annualRate)}
              onChange={(v) => setInput((p) => ({ ...p, annualRate: v }))}
              error={errors["annualRate"]}
              hint="Supports 0% interest-free loans up to 100%."
            />

            <div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <CalcField
                    id="emi-tenure"
                    label="Loan Tenure"
                    value={String(input.tenureValue)}
                    onChange={(v) => setInput((p) => ({ ...p, tenureValue: v }))}
                    error={errors["tenureValue"]}
                  />
                </div>
                <div className="flex rounded-lg border border-border bg-secondary/40 p-1">
                  {(["years", "months"] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, tenureUnit: unit }))}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                        input.tenureUnit === unit
                          ? "bg-card text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>
              {result.ok && (
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  Total installments: {result.data.tenureMonths} monthly EMIs
                </p>
              )}
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>

            <CalcFormulaBox
              formula="EMI = P × r × (1 + r)^n / ((1 + r)^n − 1), where r = R / (12 × 100)"
              notes={[
                "When R = 0%, EMI simplifies cleanly to Principal ÷ Tenure Months.",
                "Final installment adjusts the principal component by a few paise so closing balance settles to ₹0.00.",
              ]}
            />
          </div>
        </Panel>

        <Panel
          title="Repayment Summary & Schedule"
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
              Enter valid positive loan values on the left to compute EMI and the repayment schedule.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Monthly EMI",
                    value: formatRupees(result.data.monthlyEmi),
                    sublabel: `${result.data.tenureMonths} months`,
                    tone: "primary",
                  },
                  {
                    label: "Total Interest",
                    value: formatRupees(result.data.totalInterest),
                    sublabel: `${result.data.interestPercent.toFixed(1)}% of total payment`,
                  },
                  {
                    label: "Total Repayment",
                    value: formatRupees(result.data.totalRepayment),
                    sublabel: `Principal + Interest`,
                  },
                ]}
              />

              <CalcSplitBar
                primaryLabel="Principal"
                primaryPercent={result.data.principalPercent}
                primaryValueText={formatRupees(result.data.principal)}
                secondaryLabel="Total Interest"
                secondaryPercent={result.data.interestPercent}
                secondaryValueText={formatRupees(result.data.totalInterest)}
              />

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-foreground">Amortization Schedule</h3>
                  {result.data.schedule.length > 24 && (
                    <button
                      type="button"
                      onClick={() => setShowFullSchedule((s) => !s)}
                      className="text-xs font-medium text-brand hover:underline"
                    >
                      {showFullSchedule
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
