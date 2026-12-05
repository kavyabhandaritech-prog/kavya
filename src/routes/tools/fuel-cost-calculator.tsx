import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatIntlNumber,
  formatRupees,
} from "@/components/nexora/calculator-ui";
import { calculateFuelCost, type FuelCostInput } from "@/lib/calc/everyday-calculators";

export const Route = createFileRoute("/tools/fuel-cost-calculator")({
  head: () => ({
    meta: [
      { title: "Fuel Cost Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Estimate fuel required in litres, total trip fuel expense, cost per kilometre, and per-person carpool split.",
      },
      { property: "og:title", content: "Fuel Cost Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: FuelCostPage,
});

const DEFAULT_INPUT: FuelCostInput = {
  distanceKm: "320",
  mileageKmPerLitre: "18",
  fuelPricePerLitre: "104",
  roundTrip: false,
  passengers: "1",
};

function FuelCostPage() {
  const [input, setInput] = useState<FuelCostInput>(DEFAULT_INPUT);
  const result = useMemo(() => calculateFuelCost(input), [input]);
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setInput(DEFAULT_INPUT);
  }

  return (
    <ToolShell
      category="Calculators"
      title="Fuel Cost Calculator"
      intro="Estimate fuel consumption in litres, trip fuel cost, and per-kilometre running expense from distance, vehicle mileage, and fuel price."
      onReset={resetAll}
      instructions={[
        "Enter trip distance (km), average vehicle mileage (km/L), and current fuel price per litre.",
        "Optionally check Round Trip to double distance or split cost across multiple passengers.",
        "Review fuel needed, total cost, and cost per km immediately.",
      ]}
      limitations={[
        "Real-world fuel economy varies with traffic congestion, highway speed, air-conditioning load, tyre pressure, and gradient.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Trip & Vehicle Inputs">
          <div className="space-y-4">
            <CalcField
              id="fuel-dist"
              label="Distance (One-Way)"
              suffix="km"
              value={String(input.distanceKm)}
              onChange={(v) => setInput((p) => ({ ...p, distanceKm: v }))}
              error={errors["distanceKm"]}
            />

            <CalcField
              id="fuel-mileage"
              label="Vehicle Mileage (Fuel Efficiency)"
              suffix="km/L"
              value={String(input.mileageKmPerLitre)}
              onChange={(v) => setInput((p) => ({ ...p, mileageKmPerLitre: v }))}
              error={errors["mileageKmPerLitre"]}
            />

            <CalcField
              id="fuel-price"
              label="Fuel Price per Litre"
              prefix="₹"
              suffix="/L"
              value={String(input.fuelPricePerLitre)}
              onChange={(v) => setInput((p) => ({ ...p, fuelPricePerLitre: v }))}
              error={errors["fuelPricePerLitre"]}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <CalcField
                id="fuel-pax"
                label="Split Across People"
                suffix="people"
                value={String(input.passengers ?? "1")}
                onChange={(v) => setInput((p) => ({ ...p, passengers: v }))}
                error={errors["passengers"]}
              />
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={Boolean(input.roundTrip)}
                    onChange={(e) => setInput((p) => ({ ...p, roundTrip: e.target.checked }))}
                    className="size-4 rounded border-border accent-brand"
                  />
                  <span>Round trip (× 2 distance)</span>
                </label>
              </div>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Estimated Trip Fuel Breakdown">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter valid positive distance, mileage, and non-negative fuel price to compute trip cost.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Estimated Fuel Required",
                    value: `${formatIntlNumber(result.data.fuelRequiredLitres, 2)} L`,
                    sublabel: `For ${formatIntlNumber(result.data.effectiveDistanceKm, 2)} km`,
                  },
                  {
                    label: "Total Estimated Fuel Cost",
                    value: formatRupees(result.data.totalFuelCost),
                    sublabel:
                      result.data.passengers > 1
                        ? `${formatRupees(result.data.costPerPerson)} per person (${result.data.passengers})`
                        : "Total fuel outlay",
                    tone: "primary",
                  },
                  {
                    label: "Cost per Kilometre",
                    value: `${formatRupees(result.data.costPerKm)}/km`,
                    sublabel: `At ${result.data.mileageKmPerLitre} km/L`,
                  },
                ]}
              />

              <CalcFormulaBox
                formula="Fuel (L) = Distance ÷ Mileage; Total Cost = Fuel × Price/L; Cost/km = Price/L ÷ Mileage"
                notes={[
                  "Toll charges, parking fees, and maintenance wear are not included.",
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
