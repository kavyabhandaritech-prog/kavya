import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatRupees,
} from "@/components/nexora/calculator-ui";
import { calculateGstAmount, type GstCalcInput } from "@/lib/calc/everyday-calculators";

export const Route = createFileRoute("/tools/gst-calculator")({
  head: () => ({
    meta: [
      { title: "GST Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Add GST to an exclusive amount or extract GST from an inclusive price with CGST, SGST, IGST breakdown and custom GST rates.",
      },
      { property: "og:title", content: "GST Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: GstCalculatorPage,
});

const COMMON_GST_RATES = ["0", "5", "12", "18", "28"];

const DEFAULT_INPUT: GstCalcInput = {
  mode: "exclusive",
  amount: "10000",
  ratePercent: "18",
  supplyType: "intra",
};

function GstCalculatorPage() {
  const [input, setInput] = useState<GstCalcInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateGstAmount(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  return (
    <ToolShell
      category="Calculators"
      title="GST Calculator"
      intro="Quickly add GST to a net base amount or remove GST from an inclusive invoice amount, with CGST, SGST, and IGST breakdowns."
      onReset={resetAll}
      instructions={[
        "Choose Add GST (Exclusive) or Remove GST (Inclusive).",
        "Enter the amount and select a common GST rate (0%, 5%, 12%, 18%, 28%) or type any custom rate.",
        "Switch between Intra-State (CGST + SGST) and Inter-State (IGST) supply view as applicable.",
      ]}
      limitations={[
        "Arithmetic tax calculator only. Actual GST rate, HSN/SAC classification, place of supply, reverse charge (RCM), compensation cess, and ITC eligibility depend on the specific transaction and applicable CGST/IGST/SGST law.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Transaction Inputs">
          <div className="space-y-4">
            <div>
              <span className="text-sm font-medium text-foreground">Calculation Mode</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-secondary/40 p-1">
                {(
                  [
                    { id: "exclusive", label: "Add GST (Exclusive)" },
                    { id: "inclusive", label: "Remove GST (Inclusive)" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setInput((p) => ({ ...p, mode: m.id }))}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      input.mode === m.id
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <CalcField
              id="gst-amount"
              label={input.mode === "exclusive" ? "Taxable Base Amount" : "GST-Inclusive Total Amount"}
              prefix="₹"
              value={String(input.amount)}
              onChange={(v) => setInput((p) => ({ ...p, amount: v }))}
              error={errors["amount"]}
            />

            <div>
              <CalcField
                id="gst-rate"
                label="GST Rate (%)"
                suffix="%"
                value={String(input.ratePercent)}
                onChange={(v) => setInput((p) => ({ ...p, ratePercent: v }))}
                error={errors["ratePercent"]}
                hint="Select a preset slab below or enter a custom rate (e.g. 0.25, 3, 18)."
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {COMMON_GST_RATES.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setInput((p) => ({ ...p, ratePercent: rate }))}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                      String(input.ratePercent).trim() === rate
                        ? "border-brand bg-brand-soft text-brand-soft-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {rate}%
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-sm font-medium text-foreground">Primary Supply View</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-secondary/40 p-1">
                {(
                  [
                    { id: "intra", label: "Intra-State (CGST + SGST)" },
                    { id: "inter", label: "Inter-State (IGST)" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setInput((p) => ({ ...p, supplyType: s.id }))}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      input.supplyType === s.id
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Tax & Invoice Breakdown">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter a valid non-negative amount and GST rate to compute the breakdown.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Taxable Amount",
                    value: formatRupees(result.data.taxableAmount),
                    sublabel: "Pre-GST value",
                  },
                  {
                    label: `Total GST (${result.data.ratePercent}%)`,
                    value: formatRupees(result.data.totalGst),
                    sublabel:
                      result.data.supplyType === "intra"
                        ? "Split CGST + SGST"
                        : "Single IGST levy",
                  },
                  {
                    label: "Final Amount",
                    value: formatRupees(result.data.finalAmount),
                    sublabel: "Total invoice value",
                    tone: "primary",
                  },
                ]}
              />

              <div className="rounded-lg border border-border bg-card">
                <table className="w-full border-collapse text-sm tabular-nums">
                  <thead className="bg-secondary text-left text-xs uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Tax Component</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Rate</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="px-4 py-2.5 font-medium">Taxable Value</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">—</td>
                      <td className="px-4 py-2.5 text-right font-medium">
                        {formatRupees(result.data.taxableAmount)}
                      </td>
                    </tr>
                    <tr className={result.data.supplyType === "intra" ? "bg-brand-soft/30" : ""}>
                      <td className="px-4 py-2.5">CGST (If Intra-State)</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {(result.data.ratePercent / 2).toFixed(2).replace(/\.00$/, "")}%
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatRupees(result.data.cgst)}</td>
                    </tr>
                    <tr className={result.data.supplyType === "intra" ? "bg-brand-soft/30" : ""}>
                      <td className="px-4 py-2.5">SGST / UTGST (If Intra-State)</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {(result.data.ratePercent / 2).toFixed(2).replace(/\.00$/, "")}%
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatRupees(result.data.sgst)}</td>
                    </tr>
                    <tr className={result.data.supplyType === "inter" ? "bg-brand-soft/30" : ""}>
                      <td className="px-4 py-2.5">IGST (If Inter-State)</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        {result.data.ratePercent}%
                      </td>
                      <td className="px-4 py-2.5 text-right">{formatRupees(result.data.igst)}</td>
                    </tr>
                    <tr className="bg-secondary/35 font-semibold">
                      <td className="px-4 py-2.5">Final Invoice Amount</td>
                      <td className="px-4 py-2.5 text-right text-muted-foreground">
                        +{result.data.ratePercent}%
                      </td>
                      <td className="px-4 py-2.5 text-right text-brand">
                        {formatRupees(result.data.finalAmount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <CalcFormulaBox
                title="Formula & Legal Notice"
                formula={
                  result.data.mode === "exclusive"
                    ? "GST = Base × Rate/100; Final Amount = Base + GST; CGST = SGST = GST/2"
                    : "Taxable = Inclusive Amount ÷ (1 + Rate/100); GST = Inclusive − Taxable"
                }
                notes={[
                  "Actual tax treatment (exemptions, reverse charge, composition levy, place of supply, and cess) depends on the specific transaction and applicable GST law.",
                ]}
              >
                <div className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Scale className="size-3.5 shrink-0" />
                  <span>For late GST interest calculations under Section 50, see our dedicated GST Interest Calculator.</span>
                </div>
              </CalcFormulaBox>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
