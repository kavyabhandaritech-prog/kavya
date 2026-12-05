import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AlertTriangle, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  computeRatio, EMPTY_INPUTS, formatRatioValue, RATIO_FIELDS, RATIOS, SAMPLE_INPUTS, validateRatioInputs,
  type RatioInputs, type RatioResult, type ValidationResult,
} from "@/lib/calc/ratios";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/financial-ratio-calculator")({
  head: () => ({
    meta: [
      { title: "Financial Ratio Calculator — NEXORA" },
      { name: "description", content: "Liquidity, solvency, profitability and efficiency ratios with formulas, workings and an Excel report." },
      { property: "og:title", content: "Financial Ratio Calculator — NEXORA" },
      { property: "og:description", content: "Ratios with formulas, explanations and a downloadable Excel report." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RatioPage,
});

type Computed = { validation: ValidationResult; results: { def: (typeof RATIOS)[number]; res: RatioResult }[] };

function RatioPage() {
  const [inputs, setInputs] = useState<RatioInputs>(EMPTY_INPUTS);
  const [computed, setComputed] = useState<Computed | null>(null);
  const [errors, setErrors] = useState<ValidationResult["errors"]>({});
  const [isSampleLoaded, setIsSampleLoaded] = useState(false);

  function calculate(src = inputs, fromSample = false) {
    const validation = validateRatioInputs(src);
    setErrors(validation.errors);
    if (Object.keys(validation.errors).length > 0) { setComputed(null); return; }
    if (Object.keys(validation.values).length === 0) { setComputed(null); toast.error("Enter at least one figure."); return; }
    setIsSampleLoaded(fromSample);
    setComputed({ validation, results: RATIOS.map((def) => ({ def, res: computeRatio(def, validation.values) })) });
  }

  async function exportXlsx() {
    if (!computed) return;
    const inputRows = RATIO_FIELDS.map((f) => [f.label, computed.validation.values[f.key] ?? "(blank)"]);
    const ratioRows = computed.results.map(({ def, res }) => [
      def.category, def.name, def.formula,
      res.status === "ok" || res.status === "not-meaningful" ? Number(res.value.toFixed(4)) : "N/A",
      def.unit,
      res.status === "ok" ? res.working : res.status === "not-meaningful" ? `${res.working} — ${res.message}` : res.message,
      def.explanation,
    ]);
    const blob = await buildWorkbook([
      { name: "Ratios", widths: [14, 28, 44, 12, 8, 60, 70], rows: [["Category", "Ratio", "Formula", "Value", "Unit", "Working / note", "What it means"], ...ratioRows] },
      { name: "Inputs", widths: [30, 18], rows: [["Figure", "Amount"], ...inputRows, [], ["Warnings"], ...computed.validation.warnings.map((w) => [w])] },
    ]);
    downloadBlob(blob, "financial-ratios.xlsx");
  }

  const categories = ["Liquidity", "Solvency", "Profitability", "Efficiency"] as const;

  function resetAll() {
    setInputs(EMPTY_INPUTS);
    setComputed(null);
    setErrors({});
    setIsSampleLoaded(false);
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="Financial Ratio Calculator"
      intro="Enter figures from the balance sheet and statement of profit & loss (any consistent unit — ₹, lakhs or crores). Leave a figure blank if you don't have it; only ratios that need it are skipped."
      onReset={resetAll}
      instructions={[
        "Enter available Balance Sheet and P&L figures in any consistent unit (₹, lakhs, or crores).",
        "Click Calculate ratios (or Load sample) and expand any ratio row to verify its exact formula and working.",
        "Download the formatted Excel report containing Ratios and Inputs worksheets.",
      ]}
      limitations={[
        "Turnover and efficiency ratios use closing balance figures and a 365-day year convention.",
        "Ratios with zero denominators or negative capital/equity are flagged as N/A or non-meaningful rather than hidden.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Financial figures">
          <form onSubmit={(e) => { e.preventDefault(); calculate(inputs, false); }} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              {RATIO_FIELDS.map((f) => (
                <div key={f.key}>
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <Input id={f.key} inputMode="decimal" value={inputs[f.key]} aria-invalid={!!errors[f.key]}
                    onChange={(e) => { setIsSampleLoaded(false); setInputs({ ...inputs, [f.key]: e.target.value }); }} className="mt-1" />
                  <p className="mt-1 text-xs text-muted-foreground">{f.hint}</p>
                  <FieldError msg={errors[f.key]} />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Calculate ratios</Button>
              <Button type="button" variant="outline" onClick={() => { setInputs(SAMPLE_INPUTS); calculate(SAMPLE_INPUTS, true); }}>Load sample</Button>
              <Button type="button" variant="ghost" onClick={resetAll}>Reset</Button>
            </div>
          </form>
        </Panel>
        <Panel title="Results" action={computed && <Button size="sm" variant="outline" onClick={exportXlsx}><Download /> Download Excel report</Button>}>
          {!computed ? (
            <p className="text-sm text-muted-foreground">
              {Object.keys(errors).length ? "Fix the highlighted figures, then calculate again." : "Fill in the figures and press Calculate ratios."}
            </p>
          ) : (
            <div className="space-y-6">
              {isSampleLoaded && (
                <div className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground">
                  Sample Data Loaded — Demonstration Figures Only
                </div>
              )}
              {computed.validation.warnings.map((w) => (
                <div key={w} className="flex gap-2 rounded-lg bg-warning p-3 text-sm text-warning-foreground"><AlertTriangle className="size-4 shrink-0" />{w}</div>
              ))}
              {categories.map((c) => (
                <div key={c}>
                  <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{c}</h3>
                  <div className="space-y-2">
                    {computed.results.filter((x) => x.def.category === c).map(({ def, res }) => (
                      <details key={def.id} className="rounded-lg border border-border p-3" data-testid={`ratio-${def.id}`}>
                        <summary className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                          <span className="min-w-0 font-medium">{def.name}</span>
                          <span className={`font-display font-bold tabular-nums ${res.status === "ok" ? "text-primary" : "text-muted-foreground"}`}>
                            {res.status === "ok" ? formatRatioValue(def, res.value) : res.status === "not-meaningful" ? `${formatRatioValue(def, res.value)} *` : "N/A"}
                          </span>
                        </summary>
                        <div className="mt-3 space-y-1.5 text-sm">
                          <p><span className="font-medium">Formula:</span> {def.formula}</p>
                          {(res.status === "ok" || res.status === "not-meaningful") && <p className="font-mono text-xs tabular-nums">{res.working}</p>}
                          {res.status !== "ok" && <p className="text-warning-foreground">{res.message}</p>}
                          <p className="text-muted-foreground">{def.explanation}</p>
                        </div>
                      </details>
                    ))}
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">Tap a ratio to see its formula, working and meaning. Ratios use closing balances and a 365-day year.</p>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
