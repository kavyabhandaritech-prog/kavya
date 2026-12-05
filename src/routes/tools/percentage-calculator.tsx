import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatIntlNumber,
} from "@/components/nexora/calculator-ui";
import {
  calculatePercentage,
  type PercentageMode,
} from "@/lib/calc/everyday-calculators";

export const Route = createFileRoute("/tools/percentage-calculator")({
  head: () => ({
    meta: [
      { title: "Percentage Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Compute what percent X is of Y, percent of an amount, percentage increase/decrease, percentage difference, and original amount before markup or discount.",
      },
      { property: "og:title", content: "Percentage Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PercentageCalculatorPage,
});

const MODE_META: {
  id: PercentageMode;
  tabLabel: string;
  aLabel: string;
  bLabel: string;
  defaultA: string;
  defaultB: string;
  formulaHint: string;
}[] = [
  {
    id: "what_percent",
    tabLabel: "Find Percentage",
    aLabel: "Part Value (X)",
    bLabel: "Total / Base Value (Y)",
    defaultA: "450",
    defaultB: "1800",
    formulaHint: "Percentage = (X ÷ Y) × 100",
  },
  {
    id: "percent_of",
    tabLabel: "% of an Amount",
    aLabel: "Percentage (%)",
    bLabel: "Base Amount",
    defaultA: "18",
    defaultB: "2500",
    formulaHint: "Result = (Percentage ÷ 100) × Base Amount",
  },
  {
    id: "increase",
    tabLabel: "% Increase",
    aLabel: "Starting Value",
    bLabel: "Increase By (%)",
    defaultA: "1200",
    defaultB: "15",
    formulaHint: "Final = Starting Value + (Increase % × Starting Value)",
  },
  {
    id: "decrease",
    tabLabel: "% Decrease",
    aLabel: "Starting Value",
    bLabel: "Decrease By (%)",
    defaultA: "1200",
    defaultB: "15",
    formulaHint: "Final = Starting Value − (Decrease % × Starting Value)",
  },
  {
    id: "difference",
    tabLabel: "% Difference",
    aLabel: "Value A",
    bLabel: "Value B",
    defaultA: "100",
    defaultB: "125",
    formulaHint: "% Difference = |A − B| ÷ ((|A| + |B|) ÷ 2) × 100",
  },
  {
    id: "original_amount",
    tabLabel: "Find Original Amount",
    aLabel: "Final Amount (After Change)",
    bLabel: "Percentage Change (%)",
    defaultA: "1180",
    defaultB: "18",
    formulaHint: "Original = Final ÷ (1 ± Change % / 100)",
  },
];

function PercentageCalculatorPage() {
  const [mode, setMode] = useState<PercentageMode>("what_percent");
  const [a, setA] = useState("450");
  const [b, setB] = useState("1800");
  const [direction, setDirection] = useState<"increase" | "decrease">("increase");

  const meta = MODE_META.find((m) => m.id === mode) ?? MODE_META[0]!;
  const result = useMemo(
    () => calculatePercentage({ mode, a, b, direction }),
    [mode, a, b, direction],
  );
  const errors = result.ok ? {} : result.errors;

  function selectMode(next: PercentageMode) {
    const target = MODE_META.find((m) => m.id === next)!;
    setMode(next);
    setA(target.defaultA);
    setB(target.defaultB);
    setDirection("increase");
  }

  function resetAll() {
    selectMode("what_percent");
  }

  return (
    <ToolShell
      category="Calculators"
      title="Percentage Calculator"
      intro="All-in-one percentage utility covering six everyday math operations with exact formulas and step-by-step workings."
      onReset={resetAll}
      instructions={[
        "Choose one of the 6 calculation modes below.",
        "Enter both numbers; results and exact arithmetic steps update immediately.",
        "Use Find Original Amount to reverse a percentage markup or discount cleanly.",
      ]}
      limitations={[
        "Results are rounded half-away-from-zero to 2 decimal places for display.",
        "Division by zero (e.g. Base = 0 or a 100% decrease in reverse calculation) is flagged cleanly.",
      ]}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Percentage calculation modes">
          {MODE_META.map((m) => {
            const active = m.id === mode;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectMode(m.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.tabLabel}
              </button>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Panel title={meta.tabLabel}>
            <div className="space-y-4">
              <CalcField
                id="pct-a"
                label={meta.aLabel}
                value={a}
                onChange={setA}
                error={errors["a"]}
                suffix={mode === "percent_of" ? "%" : undefined}
              />

              <CalcField
                id="pct-b"
                label={meta.bLabel}
                value={b}
                onChange={setB}
                error={errors["b"]}
                suffix={
                  mode === "increase" || mode === "decrease" || mode === "original_amount"
                    ? "%"
                    : undefined
                }
              />

              {mode === "original_amount" && (
                <div>
                  <span className="text-sm font-medium text-foreground">Direction of Change</span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-secondary/40 p-1">
                    {(
                      [
                        { id: "increase", label: "Was increased by %" },
                        { id: "decrease", label: "Was decreased by %" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDirection(opt.id)}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          direction === opt.id
                            ? "bg-card text-foreground shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => selectMode(mode)}>
                  Reset this mode
                </Button>
              </div>
            </div>
          </Panel>

          <Panel title="Calculated Result">
            {!result.ok ? (
              <p className="text-sm text-muted-foreground">
                Fix the highlighted value(s) on the left to compute the percentage result.
              </p>
            ) : (
              <div className="space-y-5">
                <CalcSummaryGrid
                  cols={result.data.deltaValue !== undefined ? 2 : 2}
                  items={[
                    {
                      label: "Result",
                      value:
                        result.data.unit === "%"
                          ? `${formatIntlNumber(result.data.resultValue, 2)}%`
                          : formatIntlNumber(result.data.resultValue, 2),
                      tone: "primary",
                    },
                    ...(result.data.deltaValue !== undefined
                      ? [
                          {
                            label: "Net Difference / Change",
                            value: formatIntlNumber(result.data.deltaValue, 2),
                          },
                        ]
                      : [
                          {
                            label: "Plain Summary",
                            value: result.data.unit === "%" ? "Percentage Share" : "Calculated Share",
                            sublabel: result.data.summaryText,
                          },
                        ]),
                  ]}
                />

                <p className="text-sm font-medium text-foreground">{result.data.summaryText}</p>

                <CalcFormulaBox formula={result.data.formulaText} notes={[meta.formulaHint]} />
              </div>
            )}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
