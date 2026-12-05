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
  calculateFixedDeposit,
  type FdCompounding,
  type FdInput,
} from "@/lib/calc/finance-calculators";

export const Route = createFileRoute("/tools/fixed-deposit-calculator")({
  head: () => ({
    meta: [
      { title: "Fixed Deposit Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Calculate Fixed Deposit maturity value, earned interest, effective yield, and period breakdown across quarterly, monthly, yearly, or simple compounding.",
      },
      { property: "og:title", content: "Fixed Deposit Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: FixedDepositPage,
});

const DEFAULT_INPUT: FdInput = {
  principal: "500000",
  annualRate: "6.5",
  tenureValue: "5",
  tenureUnit: "years",
  compounding: "quarterly",
};

const COMPOUNDING_OPTIONS: { id: FdCompounding; label: string }[] = [
  { id: "quarterly", label: "Quarterly (Standard Bank FD)" },
  { id: "monthly", label: "Monthly" },
  { id: "half_yearly", label: "Half-Yearly" },
  { id: "yearly", label: "Yearly" },
  { id: "simple", label: "Simple Interest" },
];

function FixedDepositPage() {
  const [input, setInput] = useState<FdInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateFixedDeposit(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  return (
    <ToolShell
      category="Calculators"
      title="Fixed Deposit Calculator"
      intro="Calculate Fixed Deposit (FD) maturity value and interest earned using your own interest rate and compounding frequency."
      onReset={resetAll}
      instructions={[
        "Enter the deposit principal and your chosen annual FD interest rate (rates are editable and not bank offers).",
        "Set deposit tenure in years, months, or days.",
        "Select compounding frequency (Quarterly is standard for Indian cumulative bank FDs).",
      ]}
      limitations={[
        "Interest rates are user-entered assumptions only and do not reflect live bank FD slabs.",
        "Calculations show pre-tax maturity value before TDS (Section 194A) or income tax.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Deposit Parameters">
          <div className="space-y-4">
            <CalcField
              id="fd-principal"
              label="Deposit Principal"
              prefix="₹"
              value={String(input.principal)}
              onChange={(v) => setInput((p) => ({ ...p, principal: v }))}
              error={errors["principal"]}
            />

            <CalcField
              id="fd-rate"
              label="Annual Interest Rate (%)"
              suffix="% p.a."
              value={String(input.annualRate)}
              onChange={(v) => setInput((p) => ({ ...p, annualRate: v }))}
              error={errors["annualRate"]}
              hint="Enter your bank or NBFC offered rate (not a fixed/live bank quote)."
            />

            <div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <CalcField
                    id="fd-tenure"
                    label="Tenure"
                    value={String(input.tenureValue)}
                    onChange={(v) => setInput((p) => ({ ...p, tenureValue: v }))}
                    error={errors["tenureValue"]}
                  />
                </div>
                <div className="flex rounded-lg border border-border bg-secondary/40 p-1">
                  {(["years", "months", "days"] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, tenureUnit: unit }))}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize transition-colors ${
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
            </div>

            <div>
              <label htmlFor="fd-comp" className="text-sm font-medium text-foreground">
                Compounding Frequency
              </label>
              <select
                id="fd-comp"
                value={input.compounding}
                onChange={(e) => setInput((p) => ({ ...p, compounding: e.target.value as FdCompounding }))}
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-hidden focus:border-brand"
              >
                {COMPOUNDING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>

            <CalcFormulaBox
              formula={
                input.compounding === "simple"
                  ? "Maturity A = P × (1 + r × t)"
                  : "Maturity A = P × (1 + r / n)^(n × t)"
              }
              notes={[
                "r = Annual Rate ÷ 100; t = Tenure in years (days ÷ 365 or months ÷ 12).",
                "Indian cumulative bank FDs typically compound quarterly (n = 4).",
              ]}
            />
          </div>
        </Panel>

        <Panel title="FD Maturity Summary">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter valid FD principal, interest rate, and tenure to view maturity details.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Principal Invested",
                    value: formatRupees(result.data.principal),
                    sublabel: `Rate ${result.data.annualRate}% p.a.`,
                  },
                  {
                    label: "Total Interest Earned",
                    value: formatRupees(result.data.interestEarned),
                    sublabel: `Effective yield ${result.data.effectiveAnnualYield.toFixed(2)}% p.a.`,
                    tone: "success",
                  },
                  {
                    label: "Maturity Amount",
                    value: formatRupees(result.data.maturityAmount),
                    sublabel: `${result.data.compounding.replace("_", "-")} compounding`,
                    tone: "primary",
                  },
                ]}
              />

              <CalcSplitBar
                primaryLabel="Principal"
                primaryPercent={result.data.principalPercent}
                primaryValueText={formatRupees(result.data.principal)}
                secondaryLabel="Interest Earned"
                secondaryPercent={result.data.interestPercent}
                secondaryValueText={formatRupees(result.data.interestEarned)}
              />

              <div>
                <h3 className="mb-2 text-sm font-semibold text-foreground">Year-by-Year Maturity Breakdown</h3>
                <div className="max-h-72 overflow-auto rounded-lg border border-border">
                  <table className="w-full border-collapse text-xs tabular-nums">
                    <thead className="sticky top-0 bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Period</th>
                        <th className="px-3 py-2 text-right font-semibold">Opening Balance</th>
                        <th className="px-3 py-2 text-right font-semibold">Interest Earned</th>
                        <th className="px-3 py-2 text-right font-semibold">Closing Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {result.data.breakdown.map((row) => (
                        <tr key={row.periodLabel} className="hover:bg-secondary/30">
                          <td className="px-3 py-1.5 font-medium">{row.periodLabel}</td>
                          <td className="px-3 py-1.5 text-right">{formatRupees(row.opening)}</td>
                          <td className="px-3 py-1.5 text-right text-success">{formatRupees(row.interest)}</td>
                          <td className="px-3 py-1.5 text-right font-semibold text-brand">
                            {formatRupees(row.closing)}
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
