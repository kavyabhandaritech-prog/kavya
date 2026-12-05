import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  computeIncomeTax,
  EMPTY_TAX_FIELDS,
  SAMPLE_TAX_FIELDS,
  validateTaxFields,
  type AgeGroup,
  type AssessmentFY,
  type IncomeTaxRawFields,
  type TaxComparisonResult,
  type TaxFieldKey,
} from "@/lib/calc/income-tax";
import { formatINR, parseNumber } from "@/lib/calc/numbers";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/income-tax-calculator")({
  head: () => ({
    meta: [
      { title: "Income Tax Old vs New Regime Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Compare Old vs New income tax regime for FY 2024-25, FY 2025-26 (Income-tax Act, 1961) and Tax Year 2026-27 (Income-tax Act, 2025) with standard deduction, rebate, marginal relief, surcharge and cess.",
      },
      { property: "og:title", content: "Income Tax Old vs New Regime Calculator — NEXORA" },
      {
        property: "og:description",
        content: "Side-by-side Old vs New Regime comparison with slab breakdown and Excel export.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: IncomeTaxPage,
});

const selectCls = "mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

const DEDUCTION_FIELDS: { key: TaxFieldKey; label: string; hint: string }[] = [
  { key: "hraExemption", label: "HRA Exemption u/s 10(13A)", hint: "Old regime only (for salaried)" },
  { key: "sec80C", label: "Section 80C (PF, PPF, ELSS, LIC)", hint: "Old regime, capped at ₹1,50,000" },
  { key: "sec80CCD1B", label: "Section 80CCD(1B) Self NPS", hint: "Old regime, capped at ₹50,000" },
  { key: "sec80CCD2", label: "Section 80CCD(2) Employer NPS", hint: "Allowed in BOTH Old & New regimes" },
  { key: "sec80D", label: "Section 80D Health Insurance", hint: "Old regime only" },
  { key: "sec24b", label: "Section 24(b) Home Loan Interest", hint: "Old regime, capped at ₹2,00,000 (self-occupied)" },
  { key: "otherDeductions", label: "Other Deductions (80G, 80TTA/TTB)", hint: "Old regime only" },
];

function IncomeTaxPage() {
  const [fields, setFields] = useState<IncomeTaxRawFields>(EMPTY_TAX_FIELDS);
  const [errors, setErrors] = useState<Partial<Record<TaxFieldKey, string>>>({});
  const [result, setResult] = useState<TaxComparisonResult | null>(null);
  const [isSampleLoaded, setIsSampleLoaded] = useState(false);

  const nonSalariedIgnored =
    !fields.salaried &&
    ((parseNumber(fields.hraExemption).kind === "ok" && (parseNumber(fields.hraExemption) as { kind: "ok"; value: number }).value > 0) ||
      (parseNumber(fields.sec80CCD2).kind === "ok" && (parseNumber(fields.sec80CCD2) as { kind: "ok"; value: number }).value > 0));

  function calculate(src = fields, fromSample = false) {
    const v = validateTaxFields(src);
    setErrors(v.errors);
    if (!v.input) {
      setResult(null);
      return;
    }
    if (v.input.salaryIncome + v.input.otherIncome === 0) {
      setResult(null);
      toast.error("Enter salary or other income to calculate tax.");
      return;
    }
    setIsSampleLoaded(fromSample);
    setResult(computeIncomeTax(v.input));
  }

  async function exportXlsx() {
    if (!result) return;
    const { oldRegime: o, newRegime: n, meta } = result;
    const summaryRows = [
      ["Applicable Law", meta.actName, meta.periodLabel],
      [],
      ["Particulars", "Old Regime (₹)", "New Regime (₹)"],
      ["Gross Total Income", o.grossIncome, n.grossIncome],
      [`Standard Deduction (${meta.stdDeductionSection})`, o.standardDeduction, n.standardDeduction],
      ["Deductions & Exemptions", o.chapter6ADeductions, n.chapter6ADeductions],
      ["Net Taxable Income", o.taxableIncome, n.taxableIncome],
      ["Tax on Slabs", o.slabTax, n.slabTax],
      [`Rebate (${meta.rebateSection})`, o.rebate87A, n.rebate87A],
      [`Marginal Relief (${meta.rebateSection})`, o.marginalRelief87A, n.marginalRelief87A],
      ["Surcharge (after marginal relief)", o.surcharge, n.surcharge],
      ["Health & Education Cess (4%)", o.cess, n.cess],
      ["Total Tax Payable", o.totalTax, n.totalTax],
      ["Effective Tax Rate (%)", o.effectiveRate, n.effectiveRate],
    ];
    const slabRows = [
      ["Regime", "Slab", "Rate %", "Income in Slab (₹)", "Tax (₹)"],
      ...o.slabBreakdown.map((r) => ["Old Regime", r.label, r.rate, r.taxableSlice, r.tax]),
      [],
      ...n.slabBreakdown.map((r) => ["New Regime", r.label, r.rate, r.taxableSlice, r.tax]),
    ];
    const blob = await buildWorkbook([
      { name: "Comparison", widths: [30, 18, 18], rows: summaryRows },
      { name: "Slab Breakdown", widths: [14, 28, 10, 20, 14], rows: slabRows },
    ]);
    downloadBlob(blob, `income-tax-FY${fields.fy}.xlsx`);
  }

  function resetAll() {
    setFields(EMPTY_TAX_FIELDS);
    setErrors({});
    setResult(null);
    setIsSampleLoaded(false);
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="Income Tax Old vs New Regime Calculator"
      intro="Compare Old and New tax regimes side by side for Resident Individuals. Includes standard deduction, Section 87A rebate, marginal relief, surcharge and 4% cess."
      onReset={resetAll}
      instructions={[
        "Choose the applicable Financial Year / Tax Year and age category, then indicate salaried/pensioner status.",
        "Enter gross salary, other normal-slab income, and eligible deductions (or click Load sample).",
        "Click Compare regimes to inspect slab breakdowns and download a 2-sheet Excel comparison.",
      ]}
      limitations={[
        "Applies to Resident Individuals on normal slab-rate income; capital gains (STCG/LTCG) and special-rate incomes are taxed separately.",
        "Always check current Finance Act amendments and deduction eligibility limits before final ITR filing.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Income & deductions">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              calculate(fields, false);
            }}
            className="space-y-4"
            noValidate
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="fy">Tax Year / Financial Year</Label>
                <select
                  id="fy"
                  className={selectCls}
                  value={fields.fy}
                  onChange={(e) => { setIsSampleLoaded(false); setFields({ ...fields, fy: e.target.value as AssessmentFY }); }}
                >
                  <option value="2026-27">Tax Year 2026-27 (Income-tax Act, 2025)</option>
                  <option value="2025-26">FY 2025-26 (AY 2026-27 · 1961 Act)</option>
                  <option value="2024-25">FY 2024-25 (AY 2025-26 · 1961 Act)</option>
                </select>
              </div>
              <div>
                <Label htmlFor="ageGroup">Age Category (Old Regime)</Label>
                <select
                  id="ageGroup"
                  className={selectCls}
                  value={fields.ageGroup}
                  onChange={(e) => { setIsSampleLoaded(false); setFields({ ...fields, ageGroup: e.target.value as AgeGroup }); }}
                >
                  <option value="below60">Below 60 years</option>
                  <option value="senior60">Senior Citizen (60–79)</option>
                  <option value="super80">Super Senior (80+)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={fields.salaried}
                onCheckedChange={(v) => { setIsSampleLoaded(false); setFields({ ...fields, salaried: v === true }); }}
              />
              Salaried / Pensioner (applies Standard Deduction: ₹50,000 Old / ₹75,000 New)
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="salaryIncome">Gross Salary / Pension (₹)</Label>
                <Input
                  id="salaryIncome"
                  inputMode="decimal"
                  className="mt-1"
                  value={fields.salaryIncome}
                  onChange={(e) => { setIsSampleLoaded(false); setFields({ ...fields, salaryIncome: e.target.value }); }}
                />
                <FieldError msg={errors.salaryIncome} />
              </div>
              <div>
                <Label htmlFor="otherIncome">Other Income (Business, Interest, Rent) (₹)</Label>
                <Input
                  id="otherIncome"
                  inputMode="decimal"
                  className="mt-1"
                  value={fields.otherIncome}
                  onChange={(e) => { setIsSampleLoaded(false); setFields({ ...fields, otherIncome: e.target.value }); }}
                />
                <FieldError msg={errors.otherIncome} />
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Deductions & Exemptions
              </p>
              {nonSalariedIgnored && (
                <p className="mb-3 rounded-md border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground">
                  Note: HRA u/s 10(13A) and Employer NPS u/s 80CCD(2) apply only to salaried taxpayers and will be excluded while &quot;Salaried / Pensioner&quot; is unchecked.
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {DEDUCTION_FIELDS.map((f) => (
                  <div key={f.key}>
                    <Label htmlFor={f.key}>{f.label}</Label>
                    <Input
                      id={f.key}
                      inputMode="decimal"
                      className="mt-1"
                      value={fields[f.key]}
                      onChange={(e) => { setIsSampleLoaded(false); setFields({ ...fields, [f.key]: e.target.value }); }}
                    />
                    <p className="mt-1 text-xs text-muted-foreground">{f.hint}</p>
                    <FieldError msg={errors[f.key]} />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button type="submit">Compare regimes</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setFields(SAMPLE_TAX_FIELDS);
                  calculate(SAMPLE_TAX_FIELDS, true);
                }}
              >
                Load sample
              </Button>
              <Button type="button" variant="ghost" onClick={resetAll}>
                Reset
              </Button>
            </div>
          </form>
        </Panel>

        <Panel
          title="Regime comparison"
          action={
            result && (
              <Button size="sm" variant="outline" onClick={exportXlsx}>
                <Download /> Download Excel report
              </Button>
            )
          }
        >
          {!result ? (
            <p className="text-sm text-muted-foreground">
              Enter your income and deductions, then press Compare regimes.
            </p>
          ) : (
            <div className="space-y-6">
              {isSampleLoaded && (
                <div className="rounded-md border border-border bg-secondary px-3 py-1.5 text-xs font-medium text-foreground">
                  Sample Data Loaded — Demonstration Figures Only
                </div>
              )}
              <div className="flex items-start gap-3 rounded-lg bg-accent p-4 text-accent-foreground">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
                <div className="text-sm">
                  {result.recommended === "equal" ? (
                    <p className="font-semibold">Both regimes result in the exact same tax payable.</p>
                  ) : (
                    <p className="font-semibold" data-testid="tax-recommendation">
                      {result.recommended === "new" ? "New Regime" : "Old Regime"} saves ₹
                      {formatINR(result.savings, 0)}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs tabular-nums opacity-90">
                    Old Regime: ₹{formatINR(result.oldRegime.totalTax, 0)} · New Regime: ₹
                    {formatINR(result.newRegime.totalTax, 0)} ({result.meta.periodLabel} · {result.meta.actName})
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 font-medium">Particulars</th>
                      <th className="py-2 text-right font-medium">Old Regime</th>
                      <th className="py-2 text-right font-medium">New Regime</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    <tr>
                      <td className="py-2">Gross Total Income</td>
                      <td className="py-2 text-right">₹{formatINR(result.oldRegime.grossIncome, 0)}</td>
                      <td className="py-2 text-right">₹{formatINR(result.newRegime.grossIncome, 0)}</td>
                    </tr>
                    <tr>
                      <td className="py-2">Standard Deduction</td>
                      <td className="py-2 text-right">−₹{formatINR(result.oldRegime.standardDeduction, 0)}</td>
                      <td className="py-2 text-right">−₹{formatINR(result.newRegime.standardDeduction, 0)}</td>
                    </tr>
                    <tr>
                      <td className="py-2">Chapter VI-A / Exemptions</td>
                      <td className="py-2 text-right">−₹{formatINR(result.oldRegime.chapter6ADeductions, 0)}</td>
                      <td className="py-2 text-right">−₹{formatINR(result.newRegime.chapter6ADeductions, 0)}</td>
                    </tr>
                    <tr className="font-medium">
                      <td className="py-2">Net Taxable Income</td>
                      <td className="py-2 text-right">₹{formatINR(result.oldRegime.taxableIncome, 0)}</td>
                      <td className="py-2 text-right">₹{formatINR(result.newRegime.taxableIncome, 0)}</td>
                    </tr>
                    <tr>
                      <td className="py-2">Tax on Slabs</td>
                      <td className="py-2 text-right">₹{formatINR(result.oldRegime.slabTax, 0)}</td>
                      <td className="py-2 text-right">₹{formatINR(result.newRegime.slabTax, 0)}</td>
                    </tr>
                    <tr>
                      <td className="py-2">Rebate ({result.meta.rebateSection})</td>
                      <td className="py-2 text-right">−₹{formatINR(result.oldRegime.rebate87A, 0)}</td>
                      <td className="py-2 text-right">−₹{formatINR(result.newRegime.rebate87A, 0)}</td>
                    </tr>
                    {(result.oldRegime.marginalRelief87A > 0 || result.newRegime.marginalRelief87A > 0) && (
                      <tr>
                        <td className="py-2">Marginal Relief ({result.meta.rebateSection})</td>
                        <td className="py-2 text-right">−₹{formatINR(result.oldRegime.marginalRelief87A, 0)}</td>
                        <td className="py-2 text-right">−₹{formatINR(result.newRegime.marginalRelief87A, 0)}</td>
                      </tr>
                    )}
                    {(result.oldRegime.surcharge > 0 || result.newRegime.surcharge > 0) && (
                      <tr>
                        <td className="py-2">Surcharge (after marginal relief)</td>
                        <td className="py-2 text-right">₹{formatINR(result.oldRegime.surcharge, 0)}</td>
                        <td className="py-2 text-right">₹{formatINR(result.newRegime.surcharge, 0)}</td>
                      </tr>
                    )}
                    <tr>
                      <td className="py-2">Health & Education Cess (4%)</td>
                      <td className="py-2 text-right">₹{formatINR(result.oldRegime.cess, 0)}</td>
                      <td className="py-2 text-right">₹{formatINR(result.newRegime.cess, 0)}</td>
                    </tr>
                    <tr className="bg-secondary/60 font-display text-base font-bold text-primary">
                      <td className="px-2 py-2.5">Total Tax Payable</td>
                      <td className="px-2 py-2.5 text-right" data-testid="old-total-tax">
                        ₹{formatINR(result.oldRegime.totalTax, 0)}
                      </td>
                      <td className="px-2 py-2.5 text-right" data-testid="new-total-tax">
                        ₹{formatINR(result.newRegime.totalTax, 0)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 text-xs text-muted-foreground">Effective Tax Rate</td>
                      <td className="py-2 text-right text-xs text-muted-foreground">
                        {result.oldRegime.effectiveRate}%
                      </td>
                      <td className="py-2 text-right text-xs text-muted-foreground">
                        {result.newRegime.effectiveRate}%
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <details className="rounded-lg border border-border p-3 text-sm">
                <summary className="cursor-pointer font-medium text-primary">
                  View slab-by-slab breakdown
                </summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {[
                    { title: "Old Regime Slabs", rows: result.oldRegime.slabBreakdown },
                    { title: "New Regime Slabs", rows: result.newRegime.slabBreakdown },
                  ].map((blk) => (
                    <div key={blk.title}>
                      <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
                        {blk.title}
                      </p>
                      <table className="w-full text-xs">
                        <tbody>
                          {blk.rows.map((r) => (
                            <tr key={r.label} className="border-t border-border">
                              <td className="py-1">{r.label} ({r.rate}%)</td>
                              <td className="py-1 text-right">₹{formatINR(r.tax, 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              </details>

              <p className="text-xs text-muted-foreground">
                Governing law: {result.meta.actName} ({result.meta.periodLabel}). Total tax payable is rounded to the nearest ₹10 under Sec 288B. Standard deduction ({result.meta.stdDeductionSection}) and resident rebate ({result.meta.rebateSection}) apply to normal slab-rate income of Resident Individuals. Special-rate income (STCG, LTCG) is taxed at separate statutory rates. This is an estimation utility and not a binding tax opinion.
              </p>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
