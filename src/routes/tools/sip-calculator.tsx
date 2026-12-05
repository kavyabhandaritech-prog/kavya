import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSplitBar,
  CalcSummaryGrid,
  StackedGrowthChart,
  formatRupees,
} from "@/components/nexora/calculator-ui";
import { calculateSip, type SipInput } from "@/lib/calc/finance-calculators";

export const Route = createFileRoute("/tools/sip-calculator")({
  head: () => ({
    meta: [
      { title: "SIP Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Project Systematic Investment Plan (SIP) invested capital, estimated wealth gain, and year-by-year growth curve.",
      },
      { property: "og:title", content: "SIP Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SipCalculatorPage,
});

const DEFAULT_INPUT: SipInput = {
  monthlyInvestment: "10000",
  annualReturnRate: "12",
  years: "10",
  timing: "beginning",
};

function SipCalculatorPage() {
  const [input, setInput] = useState<SipInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateSip(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  return (
    <ToolShell
      category="Calculators"
      title="SIP Calculator"
      intro="Estimate future wealth from a monthly Systematic Investment Plan (SIP) with year-by-year growth visualization."
      onReset={resetAll}
      instructions={[
        "Enter your monthly SIP contribution, expected annual rate of return, and investment period in years.",
        "Toggle installment timing (Beginning vs End of month) depending on how you want compounding modeled.",
        "Inspect the year-by-year investment growth chart and table.",
      ]}
      limitations={[
        "Returns shown are purely hypothetical mathematical illustrations assuming steady monthly compounding.",
        "Actual market-linked returns fluctuate daily and are NOT guaranteed; this excludes expense ratios, exit loads, inflation, and capital gains tax.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="SIP Assumptions">
          <div className="space-y-4">
            <CalcField
              id="sip-monthly"
              label="Monthly Investment"
              prefix="₹"
              value={String(input.monthlyInvestment)}
              onChange={(v) => setInput((p) => ({ ...p, monthlyInvestment: v }))}
              error={errors["monthlyInvestment"]}
            />

            <CalcField
              id="sip-rate"
              label="Expected Annual Return (%)"
              suffix="% p.a."
              value={String(input.annualReturnRate)}
              onChange={(v) => setInput((p) => ({ ...p, annualReturnRate: v }))}
              error={errors["annualReturnRate"]}
              hint="Hypothetical constant return assumption (0% to 50%)."
            />

            <CalcField
              id="sip-years"
              label="Investment Period (Years)"
              suffix="years"
              value={String(input.years)}
              onChange={(v) => setInput((p) => ({ ...p, years: v }))}
              error={errors["years"]}
            />

            <div>
              <span className="text-sm font-medium text-foreground">Installment Timing</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-secondary/40 p-1">
                {(
                  [
                    { id: "beginning", label: "Start of month" },
                    { id: "end", label: "End of month" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInput((p) => ({ ...p, timing: opt.id }))}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      input.timing === opt.id
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>

            <CalcFormulaBox
              formula={
                input.timing === "beginning"
                  ? "FV = P × [((1 + i)^n − 1) / i] × (1 + i), where i = R / (12 × 100)"
                  : "FV = P × [((1 + i)^n − 1) / i], where i = R / (12 × 100)"
              }
              notes={[
                "Start-of-month (annuity due) is the standard convention in Indian mutual fund SIP calculators.",
                "When expected return = 0%, Future Value equals Monthly Investment × Months.",
              ]}
            />
          </div>
        </Panel>

        <Panel title="Projected Investment Value">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter valid SIP inputs on the left to compute projected wealth and chart data.
            </p>
          ) : (
            <div className="space-y-5">
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-lg border border-border bg-warning/50 px-3.5 py-2.5 text-xs text-warning-foreground"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>
                  <strong>Hypothetical Illustration:</strong> Estimated returns assume a constant annual yield of{" "}
                  {result.data.annualReturnRate}% compounded monthly and are <strong>not guaranteed</strong>. Market-linked investments are subject to risk.
                </span>
              </div>

              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Total Invested",
                    value: formatRupees(result.data.totalInvested),
                    sublabel: `${result.data.months} monthly installments`,
                  },
                  {
                    label: "Estimated Returns",
                    value: formatRupees(result.data.estimatedReturns),
                    sublabel: `${result.data.returnsPercent.toFixed(1)}% of maturity value`,
                    tone: "success",
                  },
                  {
                    label: "Estimated Future Value",
                    value: formatRupees(result.data.futureValue),
                    sublabel: `After ${result.data.years} years`,
                    tone: "primary",
                  },
                ]}
              />

              <CalcSplitBar
                primaryLabel="Estimated Returns"
                primaryPercent={result.data.returnsPercent}
                primaryValueText={formatRupees(result.data.estimatedReturns)}
                secondaryLabel="Invested Capital"
                secondaryPercent={result.data.investedPercent}
                secondaryValueText={formatRupees(result.data.totalInvested)}
              />

              <StackedGrowthChart
                data={result.data.yearlyGrowth.map((y) => ({
                  label: `Year ${y.year}`,
                  baseValue: y.invested,
                  gainValue: y.returns,
                  totalValue: y.value,
                }))}
                baseLabel="Invested"
                gainLabel="Estimated Returns"
                formatVal={(v) => formatRupees(v, 0)}
              />

              <div className="max-h-60 overflow-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-xs tabular-nums">
                  <thead className="sticky top-0 bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Year</th>
                      <th className="px-3 py-2 text-right font-semibold">Invested</th>
                      <th className="px-3 py-2 text-right font-semibold">Est. Returns</th>
                      <th className="px-3 py-2 text-right font-semibold">Projected Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {result.data.yearlyGrowth.map((row) => (
                      <tr key={row.year} className="hover:bg-secondary/30">
                        <td className="px-3 py-1.5 font-mono text-muted-foreground">Year {row.year}</td>
                        <td className="px-3 py-1.5 text-right">{formatRupees(row.invested)}</td>
                        <td className="px-3 py-1.5 text-right text-success">{formatRupees(row.returns)}</td>
                        <td className="px-3 py-1.5 text-right font-medium text-brand">
                          {formatRupees(row.value)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
