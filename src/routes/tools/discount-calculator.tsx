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
import { calculateDiscount, type DiscountInput } from "@/lib/calc/everyday-calculators";

export const Route = createFileRoute("/tools/discount-calculator")({
  head: () => ({
    meta: [
      { title: "Discount Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Compute discounted sale price, single or stacked coupon savings, and true effective discount percentage.",
      },
      { property: "og:title", content: "Discount Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DiscountCalculatorPage,
});

const DEFAULT_INPUT: DiscountInput = {
  originalPrice: "2499",
  discountPercent: "20",
  additionalDiscountPercent: "10",
};

function DiscountCalculatorPage() {
  const [input, setInput] = useState<DiscountInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateDiscount(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  const finalPct =
    result.ok && result.data.originalPrice > 0
      ? Number(((result.data.finalPrice / result.data.originalPrice) * 100).toFixed(1))
      : 100;
  const savedPct = Number(Math.max(0, 100 - finalPct).toFixed(1));

  return (
    <ToolShell
      category="Calculators"
      title="Discount Calculator"
      intro="Calculate final sale price, rupee savings, and combined discount percentage with optional additional stacked coupon discounts."
      onReset={resetAll}
      instructions={[
        "Enter the original MRP or list price.",
        "Enter the main discount percentage and an optional additional discount percentage.",
        "Review each discount step, total rupee savings, effective combined discount %, and final payable price.",
      ]}
      limitations={[
        "Additional discounts stack sequentially on the already-reduced price (for example, 20% + 10% stacked equals 28% effective savings, not 30%).",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Price & Discount Inputs">
          <div className="space-y-4">
            <CalcField
              id="disc-price"
              label="Original Price"
              prefix="₹"
              value={String(input.originalPrice)}
              onChange={(v) => setInput((p) => ({ ...p, originalPrice: v }))}
              error={errors["originalPrice"]}
            />

            <CalcField
              id="disc-main"
              label="Primary Discount (%)"
              suffix="%"
              value={String(input.discountPercent)}
              onChange={(v) => setInput((p) => ({ ...p, discountPercent: v }))}
              error={errors["discountPercent"]}
            />

            <CalcField
              id="disc-extra"
              label="Additional Discount (% Optional)"
              suffix="%"
              value={String(input.additionalDiscountPercent ?? "")}
              onChange={(v) => setInput((p) => ({ ...p, additionalDiscountPercent: v }))}
              error={errors["additionalDiscountPercent"]}
              hint="Applied sequentially after the primary discount (leave 0 if none)."
            />

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Discount Breakdown">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter a valid non-negative price and discount percentages (0%–100%).
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Final Price",
                    value: formatRupees(result.data.finalPrice),
                    sublabel: `Down from ${formatRupees(result.data.originalPrice)}`,
                    tone: "primary",
                  },
                  {
                    label: "Total Discount Saved",
                    value: formatRupees(result.data.totalDiscountAmount),
                    sublabel: `Effective ${result.data.effectiveDiscountPercent.toFixed(2)}% off`,
                    tone: "success",
                  },
                  {
                    label: "Primary vs Additional",
                    value: formatRupees(result.data.firstDiscountAmount),
                    sublabel:
                      result.data.additionalDiscountPercent > 0
                        ? `+ ${formatRupees(result.data.additionalDiscountAmount)} extra`
                        : "Single discount",
                  },
                ]}
              />

              <CalcSplitBar
                primaryLabel="You Pay"
                primaryPercent={finalPct}
                primaryValueText={formatRupees(result.data.finalPrice)}
                secondaryLabel="Total Savings"
                secondaryPercent={savedPct}
                secondaryValueText={formatRupees(result.data.totalDiscountAmount)}
              />

              <CalcFormulaBox
                formula="Price₁ = Original × (1 − d₁/100); Final = Price₁ × (1 − d₂/100); Total Discount = Original − Final"
                notes={[
                  `Primary discount (${result.data.discountPercent}%): −${formatRupees(result.data.firstDiscountAmount)} → Subtotal ${formatRupees(result.data.priceAfterFirst)}.`,
                  ...(result.data.additionalDiscountPercent > 0
                    ? [
                        `Additional discount (${result.data.additionalDiscountPercent}% of ${formatRupees(result.data.priceAfterFirst)}): −${formatRupees(result.data.additionalDiscountAmount)}.`,
                      ]
                    : []),
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
