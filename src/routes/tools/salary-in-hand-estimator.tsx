import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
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
  calculateSalaryEstimate,
  type SalaryEstimatorInput,
} from "@/lib/calc/everyday-calculators";

export const Route = createFileRoute("/tools/salary-in-hand-estimator")({
  head: () => ({
    meta: [
      { title: "Salary / In-Hand Salary Estimator — NEXORA" },
      {
        name: "description",
        content:
          "Estimate monthly and annual gross salary, PF/PT/TDS deductions, and take-home pay with custom editable salary components.",
      },
      { property: "og:title", content: "Salary / In-Hand Salary Estimator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SalaryEstimatorPage,
});

const DEFAULT_INPUT: SalaryEstimatorInput = {
  inputBasis: "annual",
  ctcAmount: "1200000",
  basicSalary: "480000",
  hra: "240000",
  allowances: "458400",
  employerPfIncludedInCtc: true,
  employerPf: "21600",
  employeePf: "21600",
  professionalTax: "2400",
  incomeTaxTds: "60000",
  otherDeductions: "0",
};

function SalaryEstimatorPage() {
  const [input, setInput] = useState<SalaryEstimatorInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateSalaryEstimate(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function switchBasis(nextBasis: "annual" | "monthly") {
    if (nextBasis === input.inputBasis) return;
    const factor = nextBasis === "monthly" ? 1 / 12 : 12;
    const scaleStr = (v: string | number) => {
      const n = Number(String(v).replace(/,/g, ""));
      if (!Number.isFinite(n) || String(v).trim() === "") return String(v);
      return String(Math.round(n * factor));
    };
    setInput((prev) => ({
      ...prev,
      inputBasis: nextBasis,
      ctcAmount: scaleStr(prev.ctcAmount),
      basicSalary: scaleStr(prev.basicSalary),
      hra: scaleStr(prev.hra),
      allowances: scaleStr(prev.allowances),
      employerPf: scaleStr(prev.employerPf),
      employeePf: scaleStr(prev.employeePf),
      professionalTax: scaleStr(prev.professionalTax),
      incomeTaxTds: scaleStr(prev.incomeTaxTds),
      otherDeductions: scaleStr(prev.otherDeductions),
    }));
  }

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  const takeHomePct =
    result.ok && result.data.annualGrossSalary > 0
      ? Number(((result.data.annualTakeHome / result.data.annualGrossSalary) * 100).toFixed(1))
      : 100;
  const dedPct = Number(Math.max(0, 100 - takeHomePct).toFixed(1));

  return (
    <ToolShell
      category="Calculators"
      title="Salary / In-Hand Salary Estimator"
      intro="Estimate monthly and annual gross salary and take-home pay from your custom CTC components, PF, professional tax, and TDS deductions."
      onReset={resetAll}
      instructions={[
        "Choose Annual or Monthly input mode and enter your CTC alongside Basic, HRA, and Allowances.",
        "Adjust Employer PF (if part of CTC), Employee PF, Professional Tax, estimated TDS, and any other deductions.",
        "Review estimated monthly and annual in-hand pay immediately.",
      ]}
      limitations={[
        "Illustrative estimate only — NOT an official payslip, offer letter breakdown, or statutory tax computation.",
        "Every employer structures Basic %, HRA, statutory PF ceiling (₹1,800/mo vs 12% of Basic), gratuity, variable bonus, and reimbursements differently.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Custom Salary Components">
          <div className="space-y-4">
            <div>
              <span className="text-sm font-medium text-foreground">Input Period</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-secondary/40 p-1">
                {(["annual", "monthly"] as const).map((basis) => (
                  <button
                    key={basis}
                    type="button"
                    onClick={() => switchBasis(basis)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                      input.inputBasis === basis
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {basis} amounts
                  </button>
                ))}
              </div>
            </div>

            <CalcField
              id="sal-ctc"
              label={input.inputBasis === "annual" ? "Annual CTC" : "Monthly CTC"}
              prefix="₹"
              value={String(input.ctcAmount)}
              onChange={(v) => setInput((p) => ({ ...p, ctcAmount: v }))}
              error={errors["ctcAmount"]}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <CalcField
                id="sal-basic"
                label="Basic Salary"
                prefix="₹"
                value={String(input.basicSalary)}
                onChange={(v) => setInput((p) => ({ ...p, basicSalary: v }))}
                error={errors["basicSalary"]}
              />
              <CalcField
                id="sal-hra"
                label="HRA"
                prefix="₹"
                value={String(input.hra)}
                onChange={(v) => setInput((p) => ({ ...p, hra: v }))}
                error={errors["hra"]}
              />
            </div>

            <CalcField
              id="sal-allow"
              label="Special & Other Allowances"
              prefix="₹"
              value={String(input.allowances)}
              onChange={(v) => setInput((p) => ({ ...p, allowances: v }))}
              error={errors["allowances"]}
              hint="If Basic, HRA, and Allowances are left 0, Gross is derived from CTC minus Employer PF."
            />

            <label className="flex items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={input.employerPfIncludedInCtc}
                onChange={(e) =>
                  setInput((p) => ({ ...p, employerPfIncludedInCtc: e.target.checked }))
                }
                className="size-4 rounded border-border accent-brand"
              />
              <span>CTC includes Employer PF / Gratuity contribution</span>
            </label>

            {input.employerPfIncludedInCtc && (
              <CalcField
                id="sal-emp-pf"
                label="Employer PF (Part of CTC, Excluded from Gross)"
                prefix="₹"
                value={String(input.employerPf)}
                onChange={(v) => setInput((p) => ({ ...p, employerPf: v }))}
                error={errors["employerPf"]}
              />
            )}

            <div className="border-t border-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                Payroll Deductions ({input.inputBasis})
              </h3>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <CalcField
                  id="sal-ee-pf"
                  label="Employee PF"
                  prefix="₹"
                  value={String(input.employeePf)}
                  onChange={(v) => setInput((p) => ({ ...p, employeePf: v }))}
                  error={errors["employeePf"]}
                />
                <CalcField
                  id="sal-pt"
                  label="Professional Tax"
                  prefix="₹"
                  value={String(input.professionalTax)}
                  onChange={(v) => setInput((p) => ({ ...p, professionalTax: v }))}
                  error={errors["professionalTax"]}
                  hint="Varies by Indian state (often ₹0–₹2,500/yr)."
                />
                <CalcField
                  id="sal-tds"
                  label="Estimated TDS / Income Tax"
                  prefix="₹"
                  value={String(input.incomeTaxTds)}
                  onChange={(v) => setInput((p) => ({ ...p, incomeTaxTds: v }))}
                  error={errors["incomeTaxTds"]}
                />
                <CalcField
                  id="sal-other"
                  label="Other Deductions"
                  prefix="₹"
                  value={String(input.otherDeductions)}
                  onChange={(v) => setInput((p) => ({ ...p, otherDeductions: v }))}
                  error={errors["otherDeductions"]}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
              <Link
                to="/tools/income-tax-calculator"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                Need Old vs New tax? <ArrowRight className="size-3.5" />
              </Link>
            </div>
          </div>
        </Panel>

        <Panel title="Estimated Take-Home Summary">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Review the highlighted salary or deduction fields on the left to update the estimate.
            </p>
          ) : (
            <div className="space-y-5">
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-lg border border-border bg-warning/50 px-3.5 py-2.5 text-xs text-warning-foreground"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>
                  <strong>Illustrative Estimate Only:</strong> Not an official payslip or income tax filing computation. Salary structures, PF caps, variable bonus, and tax TDS differ across employers.
                </span>
              </div>

              {result.data.componentMismatchNote && (
                <div className="rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                  {result.data.componentMismatchNote}
                </div>
              )}

              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Estimated Monthly Take-Home",
                    value: formatRupees(result.data.monthlyTakeHome),
                    sublabel: `Annual ${formatRupees(result.data.annualTakeHome)}`,
                    tone: "primary",
                  },
                  {
                    label: "Estimated Gross Salary",
                    value: formatRupees(result.data.monthlyGrossSalary) + "/mo",
                    sublabel: `Annual ${formatRupees(result.data.annualGrossSalary)}`,
                  },
                  {
                    label: "Total Deductions",
                    value: formatRupees(result.data.monthlyTotalDeductions) + "/mo",
                    sublabel: `Annual ${formatRupees(result.data.annualTotalDeductions)}`,
                  },
                ]}
              />

              <CalcSplitBar
                primaryLabel="Net Take-Home"
                primaryPercent={takeHomePct}
                primaryValueText={formatRupees(result.data.annualTakeHome) + "/yr"}
                secondaryLabel="Deductions (PF, PT, Tax, Other)"
                secondaryPercent={dedPct}
                secondaryValueText={formatRupees(result.data.annualTotalDeductions) + "/yr"}
              />

              <div className="overflow-hidden rounded-lg border border-border">
                <table className="w-full border-collapse text-xs tabular-nums">
                  <thead className="bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Line Item</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Monthly</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Annual</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    <tr>
                      <td className="px-3.5 py-2">Basic Salary</td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualBasic / 12)}</td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualBasic)}</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2">HRA</td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualHra / 12)}</td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualHra)}</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2">Special / Other Allowances</td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualAllowances / 12)}
                      </td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualAllowances)}</td>
                    </tr>
                    <tr className="bg-secondary/35 font-semibold">
                      <td className="px-3.5 py-2">Estimated Gross Salary</td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.monthlyGrossSalary)}</td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualGrossSalary)}</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-muted-foreground">(-) Employee PF</td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualEmployeePf / 12)}
                      </td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualEmployeePf)}</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-muted-foreground">(-) Professional Tax</td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualProfessionalTax / 12)}
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualProfessionalTax)}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-muted-foreground">(-) Estimated TDS / Income Tax</td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualIncomeTaxTds / 12)}
                      </td>
                      <td className="px-3.5 py-2 text-right">{formatRupees(result.data.annualIncomeTaxTds)}</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2 text-muted-foreground">(-) Other Deductions</td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualOtherDeductions / 12)}
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        {formatRupees(result.data.annualOtherDeductions)}
                      </td>
                    </tr>
                    <tr className="bg-brand-soft/45 font-bold">
                      <td className="px-3.5 py-2.5 text-foreground">Estimated Take-Home Pay</td>
                      <td className="px-3.5 py-2.5 text-right text-brand">
                        {formatRupees(result.data.monthlyTakeHome)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-brand">
                        {formatRupees(result.data.annualTakeHome)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <CalcFormulaBox
                formula="Estimated In-Hand = Estimated Gross Salary − (Employee PF + Professional Tax + Estimated TDS + Other Deductions)"
                notes={[
                  "Employer PF / Gratuity are part of Cost to Company (CTC) where checked, and are not part of Monthly Gross Cash Salary.",
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
