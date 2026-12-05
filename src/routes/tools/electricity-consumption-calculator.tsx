import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatIntlNumber,
  formatRupees,
} from "@/components/nexora/calculator-ui";
import {
  calculateElectricityConsumption,
  type ApplianceEntryInput,
} from "@/lib/calc/everyday-calculators";

export const Route = createFileRoute("/tools/electricity-consumption-calculator")({
  head: () => ({
    meta: [
      { title: "Electricity Consumption Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Calculate total kWh electricity units consumed and estimated energy charges across multiple household or office appliances.",
      },
      { property: "og:title", content: "Electricity Consumption Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ElectricityCalculatorPage,
});

const DEFAULT_APPLIANCES: ApplianceEntryInput[] = [
  { id: "a1", name: "Split AC (1.5 Ton)", wattage: "1500", quantity: "1", hoursPerDay: "6", days: "30" },
  { id: "a2", name: "Ceiling Fan", wattage: "75", quantity: "3", hoursPerDay: "10", days: "30" },
  { id: "a3", name: "LED Lights", wattage: "18", quantity: "6", hoursPerDay: "6", days: "30" },
];

const QUICK_PRESETS = [
  { name: "Ceiling Fan", wattage: "75", hoursPerDay: "10" },
  { name: "1.5T Inverter AC", wattage: "1400", hoursPerDay: "6" },
  { name: "Refrigerator (Avg)", wattage: "150", hoursPerDay: "12" },
  { name: "Geyser / Water Heater", wattage: "2000", hoursPerDay: "1" },
  { name: "Desktop / Workstation", wattage: "250", hoursPerDay: "8" },
];

function ElectricityCalculatorPage() {
  const [tariffPerKwh, setTariffPerKwh] = useState("7.5");
  const [appliances, setAppliances] = useState<ApplianceEntryInput[]>(DEFAULT_APPLIANCES);

  const result = useMemo(
    () => calculateElectricityConsumption({ tariffPerKwh, appliances }),
    [tariffPerKwh, appliances],
  );
  const errors = result.ok ? {} : result.errors;

  function updateRow(idx: number, field: keyof ApplianceEntryInput, value: string) {
    setAppliances((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    );
  }

  function addRow(preset?: { name: string; wattage: string; hoursPerDay: string }) {
    setAppliances((prev) => [
      ...prev,
      {
        id: `app_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: preset?.name ?? "New Appliance",
        wattage: preset?.wattage ?? "500",
        quantity: "1",
        hoursPerDay: preset?.hoursPerDay ?? "4",
        days: prev[0]?.days ?? "30",
      },
    ]);
  }

  function removeRow(idx: number) {
    setAppliances((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  function resetAll() {
    setTariffPerKwh("7.5");
    setAppliances(DEFAULT_APPLIANCES);
  }

  return (
    <ToolShell
      category="Calculators"
      title="Electricity Consumption Calculator"
      intro="Estimate kilowatt-hour (kWh / Unit) electricity usage and flat-rate energy charges across multiple appliances."
      onReset={resetAll}
      instructions={[
        "Enter your average per-unit electricity tariff (₹/kWh).",
        "Edit wattage (Watts), quantity, daily usage hours, and days for each appliance, or add extra appliances.",
        "Review per-appliance unit share and combined estimated consumption immediately.",
      ]}
      limitations={[
        "Actual utility bills depend on progressive tariff slabs, sanctioned load/fixed demand charges, fuel/power purchase adjustments (FPPAS), meter rent, electricity duty, and taxes.",
        "Appliances with thermostats (refrigerators, inverter ACs) cycle their compressors, so rated wattage is higher than continuous average draw.",
      ]}
    >
      <div className="space-y-6">
        <Panel
          title="Tariff & Multi-Appliance List"
          action={
            <Button type="button" size="sm" variant="outline" onClick={() => addRow()}>
              <Plus className="size-3.5" /> Add appliance
            </Button>
          }
        >
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <CalcField
                id="elec-tariff"
                label="Electricity Tariff (per kWh / Unit)"
                prefix="₹"
                suffix="/unit"
                value={tariffPerKwh}
                onChange={setTariffPerKwh}
                error={errors["tariffPerKwh"]}
              />

              <div className="sm:col-span-2 flex flex-col justify-end">
                <span className="mb-1.5 text-xs font-medium text-muted-foreground">
                  Quick-add common appliances:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => addRow(p)}
                      className="rounded-md border border-border bg-secondary/40 px-2.5 py-1 text-xs text-foreground transition-colors hover:border-brand/50 hover:bg-secondary"
                    >
                      + {p.name} ({p.wattage}W)
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {errors["appliances"] && (
              <p role="alert" className="text-xs text-destructive">
                {errors["appliances"]}
              </p>
            )}

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[680px] border-collapse text-xs">
                <thead className="bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Appliance</th>
                    <th className="px-3 py-2 font-semibold">Wattage (W)</th>
                    <th className="px-3 py-2 font-semibold">Qty</th>
                    <th className="px-3 py-2 font-semibold">Hours / Day</th>
                    <th className="px-3 py-2 font-semibold">Days</th>
                    <th className="px-3 py-2 text-right font-semibold">Est. Units</th>
                    <th className="px-2 py-2 text-center font-semibold">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border bg-card">
                  {appliances.map((row, idx) => {
                    const computedRow = result.ok ? result.data.rows[idx] : undefined;
                    const rowErr =
                      errors[`row_${idx}_wattage`] ??
                      errors[`row_${idx}_quantity`] ??
                      errors[`row_${idx}_hoursPerDay`] ??
                      errors[`row_${idx}_days`];

                    return (
                      <tr key={row.id} className="align-top">
                        <td className="px-3 py-2">
                          <Input
                            aria-label={`Appliance ${idx + 1} name`}
                            value={row.name}
                            onChange={(e) => updateRow(idx, "name", e.target.value)}
                            className="h-8 text-xs"
                          />
                          {rowErr && (
                            <p role="alert" className="mt-1 text-[11px] text-destructive">
                              {rowErr}
                            </p>
                          )}
                        </td>
                        <td className="w-28 px-2 py-2">
                          <Input
                            aria-label={`Appliance ${idx + 1} wattage`}
                            inputMode="decimal"
                            value={String(row.wattage)}
                            onChange={(e) => updateRow(idx, "wattage", e.target.value)}
                            className="h-8 text-xs tabular-nums"
                          />
                        </td>
                        <td className="w-20 px-2 py-2">
                          <Input
                            aria-label={`Appliance ${idx + 1} quantity`}
                            inputMode="numeric"
                            value={String(row.quantity)}
                            onChange={(e) => updateRow(idx, "quantity", e.target.value)}
                            className="h-8 text-xs tabular-nums"
                          />
                        </td>
                        <td className="w-24 px-2 py-2">
                          <Input
                            aria-label={`Appliance ${idx + 1} hours per day`}
                            inputMode="decimal"
                            value={String(row.hoursPerDay)}
                            onChange={(e) => updateRow(idx, "hoursPerDay", e.target.value)}
                            className="h-8 text-xs tabular-nums"
                          />
                        </td>
                        <td className="w-24 px-2 py-2">
                          <Input
                            aria-label={`Appliance ${idx + 1} days`}
                            inputMode="numeric"
                            value={String(row.days)}
                            onChange={(e) => updateRow(idx, "days", e.target.value)}
                            className="h-8 text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-foreground">
                          {computedRow ? `${formatIntlNumber(computedRow.unitsKwh, 2)} kWh` : "—"}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            disabled={appliances.length <= 1}
                            onClick={() => removeRow(idx)}
                            aria-label={`Remove ${row.name}`}
                            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-destructive disabled:opacity-40"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>

        <Panel title="Estimated Electricity Consumption & Cost">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Fix any highlighted appliance rows or tariff value above to calculate units and cost.
            </p>
          ) : (
            <div className="space-y-5">
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-lg border border-border bg-warning/50 px-3.5 py-2.5 text-xs text-warning-foreground"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>
                  <strong>Energy-Charge Estimate Only:</strong> Actual electricity bills depend on your utility&apos;s progressive slab tariffs, fixed/demand charges, fuel adjustments (FPPAS), meter rent, subsidies, and electricity duty/taxes.
                </span>
              </div>

              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Estimated Units Consumed",
                    value: `${formatIntlNumber(result.data.totalUnitsKwh, 2)} kWh`,
                    sublabel: `Avg ${formatIntlNumber(result.data.averageDailyUnits, 2)} units/day`,
                  },
                  {
                    label: "Estimated Energy Cost",
                    value: formatRupees(result.data.totalCost),
                    sublabel: `At flat ${formatRupees(result.data.tariffPerKwh)}/kWh`,
                    tone: "primary",
                  },
                  {
                    label: "Appliances Counted",
                    value: `${result.data.rows.length} line item${result.data.rows.length === 1 ? "" : "s"}`,
                    sublabel: `${result.data.rows.reduce((s, r) => s + r.quantity, 0)} total units active`,
                  },
                ]}
              />

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full border-collapse text-xs tabular-nums">
                  <thead className="bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">Appliance</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Load</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Units (kWh)</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Est. Cost</th>
                      <th className="px-3.5 py-2 text-right font-semibold">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {result.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3.5 py-2 font-medium">{r.name}</td>
                        <td className="px-3.5 py-2 text-right text-muted-foreground">
                          {r.wattage}W × {r.quantity} × {r.hoursPerDay}h × {r.days}d
                        </td>
                        <td className="px-3.5 py-2 text-right font-mono">{r.unitsKwh.toFixed(2)}</td>
                        <td className="px-3.5 py-2 text-right font-medium">
                          {formatRupees(r.cost)}
                        </td>
                        <td className="px-3.5 py-2 text-right text-brand">
                          {r.sharePercent.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <CalcFormulaBox
                formula="Units (kWh) = (Wattage × Quantity × Hours/Day × Days) ÷ 1,000; Energy Cost = Total Units × Tariff"
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
