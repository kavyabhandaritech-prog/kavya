import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
} from "@/components/nexora/calculator-ui";
import {
  UNIT_CATEGORIES,
  convertUnit,
  formatConvertedNumber,
  type UnitCategoryId,
} from "@/lib/calc/unit-converter";

export const Route = createFileRoute("/tools/unit-converter")({
  head: () => ({
    meta: [
      { title: "Unit Converter — NEXORA" },
      {
        name: "description",
        content:
          "Accurate metric, imperial, Indian, and computing unit converter across Length, Weight, Temperature, Area, Volume, Speed, Time, and Data Storage.",
      },
      { property: "og:title", content: "Unit Converter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: UnitConverterPage,
});

function UnitConverterPage() {
  const [categoryId, setCategoryId] = useState<UnitCategoryId>("length");
  const [value, setValue] = useState("100");
  const [fromUnitId, setFromUnitId] = useState("m");
  const [toUnitId, setToUnitId] = useState("ft");

  const activeCategory = useMemo(
    () => UNIT_CATEGORIES.find((c) => c.id === categoryId) ?? UNIT_CATEGORIES[0]!,
    [categoryId],
  );

  const result = useMemo(
    () => convertUnit({ categoryId, value, fromUnitId, toUnitId }),
    [categoryId, value, fromUnitId, toUnitId],
  );

  function selectCategory(nextId: UnitCategoryId) {
    const cat = UNIT_CATEGORIES.find((c) => c.id === nextId)!;
    setCategoryId(nextId);
    setFromUnitId(cat.units[0]!.id);
    setToUnitId(cat.units[1]?.id ?? cat.units[0]!.id);
    setValue("1");
  }

  function swapUnits() {
    setFromUnitId(toUnitId);
    setToUnitId(fromUnitId);
  }

  function resetAll() {
    setCategoryId("length");
    setValue("100");
    setFromUnitId("m");
    setToUnitId("ft");
  }

  return (
    <ToolShell
      category="Calculators"
      title="Unit Converter"
      intro="Convert accurately across Length, Weight, Temperature, Area, Volume, Speed, Time, and Data Storage (SI Decimal & IEC Binary)."
      onReset={resetAll}
      instructions={[
        "Choose a measurement category from the tabs below.",
        "Enter your value and select From and To units (or click Swap).",
        "View the exact conversion alongside a live table of all related units in that category.",
      ]}
      limitations={[
        "Uses exact SI / NIST international definitions (1 inch = 25.4 mm exact, 1 lb = 0.45359237 kg exact, 0 °C = 273.15 K).",
        "Ambiguous regional land measures whose size differs by Indian state (such as Bigha/Katha) are intentionally omitted to avoid inaccurate conversions.",
      ]}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Unit categories">
          {UNIT_CATEGORIES.map((cat) => {
            const active = cat.id === categoryId;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectCategory(cat.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Panel title={`${activeCategory.label} Conversion`}>
            <div className="space-y-4">
              <CalcField
                id="uc-value"
                label="Input Value"
                value={value}
                onChange={setValue}
                error={!result.ok ? result.error : undefined}
              />

              <div>
                <label htmlFor="uc-from" className="text-sm font-medium text-foreground">
                  From Unit
                </label>
                <select
                  id="uc-from"
                  value={fromUnitId}
                  onChange={(e) => setFromUnitId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-hidden focus:border-brand"
                >
                  {activeCategory.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label} ({u.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-center">
                <Button type="button" variant="outline" size="sm" onClick={swapUnits}>
                  <ArrowLeftRight className="size-3.5" /> Swap Units
                </Button>
              </div>

              <div>
                <label htmlFor="uc-to" className="text-sm font-medium text-foreground">
                  To Unit
                </label>
                <select
                  id="uc-to"
                  value={toUnitId}
                  onChange={(e) => setToUnitId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-hidden focus:border-brand"
                >
                  {activeCategory.units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.label} ({u.symbol})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-1">
                <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                  Reset defaults
                </Button>
              </div>
            </div>
          </Panel>

          <Panel title="Converted Result & Equivalents">
            {!result.ok ? (
              <p className="text-sm text-muted-foreground">
                Enter a valid numeric input to convert across {activeCategory.label} units.
              </p>
            ) : (
              <div className="space-y-5">
                <CalcSummaryGrid
                  cols={2}
                  items={[
                    {
                      label: `${result.data.fromUnit.label}`,
                      value: `${formatConvertedNumber(result.data.inputValue)} ${result.data.fromUnit.symbol}`,
                    },
                    {
                      label: `Converted to ${result.data.toUnit.label}`,
                      value: `${formatConvertedNumber(result.data.outputValue)} ${result.data.toUnit.symbol}`,
                      tone: "primary",
                    },
                  ]}
                />

                <CalcFormulaBox
                  title="Conversion Factor"
                  formula={result.data.formulaText}
                  notes={activeCategory.note ? [activeCategory.note] : undefined}
                />

                <div>
                  <h3 className="mb-2 text-sm font-semibold text-foreground">
                    All {activeCategory.label} Equivalents
                  </h3>
                  <div className="max-h-72 overflow-auto rounded-lg border border-border">
                    <table className="w-full border-collapse text-xs tabular-nums">
                      <thead className="sticky top-0 bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-3.5 py-2 font-semibold">Unit</th>
                          <th className="px-3.5 py-2 text-right font-semibold">Converted Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border bg-card">
                        {result.data.allUnits.map(({ unit, value: converted }) => (
                          <tr
                            key={unit.id}
                            className={unit.id === toUnitId ? "bg-brand-soft/35 font-semibold" : ""}
                          >
                            <td className="px-3.5 py-1.5">
                              {unit.label}{" "}
                              <span className="font-mono text-muted-foreground">({unit.symbol})</span>
                            </td>
                            <td className="px-3.5 py-1.5 text-right font-mono">
                              {formatConvertedNumber(converted)} {unit.symbol}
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
      </div>
    </ToolShell>
  );
}
