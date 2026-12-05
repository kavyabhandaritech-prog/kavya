import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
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
  calculateRecurringDeposit,
  type RdCompounding,
  type RdInput,
} from "@/lib/calc/finance-calculators";

export const Route = createFileRoute("/tools/recurring-deposit-calculator")({
  head: () => ({
    meta: [
      { title: "Recurring Deposit Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Compute Recurring Deposit (RD) total deposited capital, estimated compounded interest, and maturity amount with transparent compounding assumptions.",
      },
      { property: "og:title", content: "Recurring Deposit Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: RecurringDepositPage,
});

const DEFAULT_INPUT: RdInput = {
  monthlyDeposit: "5000",
  annualRate: "6.5",
  tenureValue: "3",
  tenureUnit: "years",
  compounding: "quarterly",
};

function RecurringDepositPage() {
  const [input, setInput] = useState<RdInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateRecurringDeposit(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  return (
    <ToolShell
      category="Calculators"
      title="Recurring Deposit Calculator"
      intro="Estimate Recurring Deposit (RD) maturity value from monthly installments and your chosen interest rate, with visible compounding assumptions."
      onReset={resetAll}
      instructions={[
        "Enter your monthly RD deposit amount and annual interest rate.",
        "Choose tenure in years or months (up to 360 months).",
        "Select quarterly compounding (standard Indian bank RD convention) or monthly compounding.",
      ]}
      limitations={[
        "Assumes every monthly installment is deposited on time on the same day each month.",
        "Actual bank maturity amounts may vary by a few rupees depending on day-count basis (365/366), delayed installments, or TDS deductions.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="RD Inputs & Compounding">
          <div className="space-y-4">
            <CalcField
              id="rd-deposit"
              label="Monthly Deposit"
              prefix="₹"
              value={String(input.monthlyDeposit)}
              onChange={(v) => setInput((p) => ({ ...p, monthlyDeposit: v }))}
              error={errors["monthlyDeposit"]}
            />

            <CalcField
              id="rd-rate"
              label="Annual Interest Rate (%)"
              suffix="% p.a."
              value={String(input.annualRate)}
              onChange={(v) => setInput((p) => ({ ...p, annualRate: v }))}
              error={errors["annualRate"]}
              hint="Editable user rate; not a live bank rate sheet."
            />

            <div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <CalcField
                    id="rd-tenure"
                    label="Tenure"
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
                      className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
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
                  {result.data.tenureMonths} monthly installments
                </p>
              )}
            </div>

            <div>
              <label htmlFor="rd-comp" className="text-sm font-medium text-foreground">
                Compounding Assumption
              </label>
              <select
                id="rd-comp"
                value={input.compounding}
                onChange={(e) => setInput((p) => ({ ...p, compounding: e.target.value as RdCompounding }))}
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-hidden focus:border-brand"
              >
                <option value="quarterly">Quarterly Compounding (Standard Indian Bank Formula)</option>
                <option value="monthly">Monthly Compounding</option>
              </select>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Estimated Maturity">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Fix the highlighted RD parameters to calculate estimated interest and maturity.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Total Deposited",
                    value: formatRupees(result.data.totalDeposited),
                    sublabel: `${result.data.tenureMonths} deposits of ${formatRupees(result.data.monthlyDeposit, 0)}`,
                  },
                  {
                    label: "Estimated Interest",
                    value: formatRupees(result.data.estimatedInterest),
                    sublabel: `${result.data.interestPercent.toFixed(1)}% of maturity`,
                    tone: "success",
                  },
                  {
                    label: "Maturity Amount",
                    value: formatRupees(result.data.maturityAmount),
                    sublabel: `${result.data.compounding === "quarterly" ? "Quarterly" : "Monthly"} compounding`,
                    tone: "primary",
                  },
                ]}
              />

              <CalcSplitBar
                primaryLabel="Total Deposited"
                primaryPercent={result.data.depositPercent}
                primaryValueText={formatRupees(result.data.totalDeposited)}
                secondaryLabel="Estimated Interest"
                secondaryPercent={result.data.interestPercent}
                secondaryValueText={formatRupees(result.data.estimatedInterest)}
              />

              <CalcFormulaBox
                title="Calculation Method & Assumptions"
                formula={
                  result.data.compounding === "quarterly"
                    ? "M = Σ_{k=1..N} P × (1 + r / 4)^(k / 3), where k is months remaining for each deposit"
                    : "M = Σ_{k=1..N} P × (1 + r / 12)^k, where k is months remaining for each deposit"
                }
                notes={[
                  "Under Indian bank quarterly compounding, each monthly installment earns interest compounded at quarterly rests (4 times per year) for the exact number of months remaining until maturity.",
                  "Pre-tax figure only; applicable TDS on RD interest above statutory thresholds is not deducted.",
                  "Assumes uniform monthly calendar spacing and uninterrupted on-time deposits.",
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
