import { parseNumber } from "./numbers";

export type UnitCategoryId =
  | "length"
  | "weight"
  | "temperature"
  | "area"
  | "volume"
  | "speed"
  | "time"
  | "data";

export interface UnitDefinition {
  id: string;
  label: string;
  symbol: string;
  /** Ratio to base unit (exact for linear categories; unused for temperature). */
  toBase: number;
}

export interface UnitCategorySpec {
  id: UnitCategoryId;
  label: string;
  baseUnitLabel: string;
  note?: string;
  units: UnitDefinition[];
}

export const UNIT_CATEGORIES: UnitCategorySpec[] = [
  {
    id: "length",
    label: "Length",
    baseUnitLabel: "metre",
    units: [
      { id: "mm", label: "Millimetre", symbol: "mm", toBase: 0.001 },
      { id: "cm", label: "Centimetre", symbol: "cm", toBase: 0.01 },
      { id: "m", label: "Metre", symbol: "m", toBase: 1 },
      { id: "km", label: "Kilometre", symbol: "km", toBase: 1000 },
      { id: "in", label: "Inch", symbol: "in", toBase: 0.0254 },
      { id: "ft", label: "Foot", symbol: "ft", toBase: 0.3048 },
      { id: "yd", label: "Yard", symbol: "yd", toBase: 0.9144 },
      { id: "mi", label: "Mile", symbol: "mi", toBase: 1609.344 },
      { id: "nmi", label: "Nautical Mile", symbol: "nmi", toBase: 1852 },
    ],
  },
  {
    id: "weight",
    label: "Weight / Mass",
    baseUnitLabel: "kilogram",
    units: [
      { id: "mg", label: "Milligram", symbol: "mg", toBase: 1e-6 },
      { id: "g", label: "Gram", symbol: "g", toBase: 0.001 },
      { id: "kg", label: "Kilogram", symbol: "kg", toBase: 1 },
      { id: "q", label: "Quintal (Metric)", symbol: "q", toBase: 100 },
      { id: "t", label: "Metric Tonne", symbol: "t", toBase: 1000 },
      { id: "oz", label: "Ounce (Avoirdupois)", symbol: "oz", toBase: 0.028349523125 },
      { id: "lb", label: "Pound", symbol: "lb", toBase: 0.45359237 },
    ],
  },
  {
    id: "temperature",
    label: "Temperature",
    baseUnitLabel: "Celsius",
    note: "Validates physical minimum at Absolute Zero (0 K / -273.15 °C / -459.67 °F).",
    units: [
      { id: "c", label: "Celsius", symbol: "°C", toBase: 1 },
      { id: "f", label: "Fahrenheit", symbol: "°F", toBase: 1 },
      { id: "k", label: "Kelvin", symbol: "K", toBase: 1 },
    ],
  },
  {
    id: "area",
    label: "Area",
    baseUnitLabel: "square metre",
    units: [
      { id: "sqmm", label: "Square Millimetre", symbol: "mm²", toBase: 1e-6 },
      { id: "sqcm", label: "Square Centimetre", symbol: "cm²", toBase: 1e-4 },
      { id: "sqm", label: "Square Metre", symbol: "m²", toBase: 1 },
      { id: "sqft", label: "Square Foot", symbol: "ft²", toBase: 0.09290304 },
      { id: "sqyd", label: "Square Yard", symbol: "yd²", toBase: 0.83612736 },
      { id: "cent", label: "Cent (1/100 Acre)", symbol: "cent", toBase: 40.468564224 },
      { id: "ac", label: "Acre", symbol: "ac", toBase: 4046.8564224 },
      { id: "ha", label: "Hectare", symbol: "ha", toBase: 10_000 },
      { id: "sqkm", label: "Square Kilometre", symbol: "km²", toBase: 1_000_000 },
      { id: "sqmi", label: "Square Mile", symbol: "mi²", toBase: 2_589_988.110336 },
    ],
  },
  {
    id: "volume",
    label: "Volume",
    baseUnitLabel: "litre",
    units: [
      { id: "ml", label: "Millilitre", symbol: "mL", toBase: 0.001 },
      { id: "l", label: "Litre", symbol: "L", toBase: 1 },
      { id: "m3", label: "Cubic Metre", symbol: "m³", toBase: 1000 },
      { id: "ft3", label: "Cubic Foot", symbol: "ft³", toBase: 28.316846592 },
      { id: "tsp", label: "Teaspoon (US)", symbol: "tsp", toBase: 0.00492892159375 },
      { id: "tbsp", label: "Tablespoon (US)", symbol: "tbsp", toBase: 0.01478676478125 },
      { id: "floz", label: "Fluid Ounce (US)", symbol: "fl oz", toBase: 0.0295735295625 },
      { id: "cup", label: "Cup (US)", symbol: "cup", toBase: 0.2365882365 },
      { id: "pt", label: "Pint (US Liquid)", symbol: "pt", toBase: 0.473176473 },
      { id: "qt", label: "Quart (US Liquid)", symbol: "qt", toBase: 0.946352946 },
      { id: "gal_us", label: "Gallon (US)", symbol: "gal", toBase: 3.785411784 },
      { id: "gal_uk", label: "Gallon (UK Imperial)", symbol: "imp gal", toBase: 4.54609 },
    ],
  },
  {
    id: "speed",
    label: "Speed",
    baseUnitLabel: "metres per second",
    units: [
      { id: "mps", label: "Metres per second", symbol: "m/s", toBase: 1 },
      { id: "kmh", label: "Kilometres per hour", symbol: "km/h", toBase: 1000 / 3600 },
      { id: "mph", label: "Miles per hour", symbol: "mph", toBase: 1609.344 / 3600 },
      { id: "fps", label: "Feet per second", symbol: "ft/s", toBase: 0.3048 },
      { id: "kn", label: "Knot", symbol: "kn", toBase: 1852 / 3600 },
    ],
  },
  {
    id: "time",
    label: "Time",
    baseUnitLabel: "second",
    note: "Year uses 365.25 days (Julian average) and Month uses 30.4375 days.",
    units: [
      { id: "ms", label: "Millisecond", symbol: "ms", toBase: 0.001 },
      { id: "s", label: "Second", symbol: "s", toBase: 1 },
      { id: "min", label: "Minute", symbol: "min", toBase: 60 },
      { id: "hr", label: "Hour", symbol: "hr", toBase: 3600 },
      { id: "day", label: "Day (24 hr)", symbol: "day", toBase: 86_400 },
      { id: "wk", label: "Week (7 days)", symbol: "wk", toBase: 604_800 },
      { id: "mo", label: "Month (Avg 30.4375d)", symbol: "mo", toBase: 2_629_800 },
      { id: "yr", label: "Year (365.25d)", symbol: "yr", toBase: 31_557_600 },
    ],
  },
  {
    id: "data",
    label: "Data Storage",
    baseUnitLabel: "Byte",
    note: "Includes both Decimal SI units (KB = 1,000 B) and Binary IEC units (KiB = 1,024 B).",
    units: [
      { id: "bit", label: "Bit", symbol: "bit", toBase: 0.125 },
      { id: "B", label: "Byte", symbol: "B", toBase: 1 },
      { id: "KB", label: "Kilobyte (Decimal SI)", symbol: "KB", toBase: 1_000 },
      { id: "KiB", label: "Kibibyte (Binary)", symbol: "KiB", toBase: 1_024 },
      { id: "MB", label: "Megabyte (Decimal SI)", symbol: "MB", toBase: 1_000_000 },
      { id: "MiB", label: "Mebibyte (Binary)", symbol: "MiB", toBase: 1_048_576 },
      { id: "GB", label: "Gigabyte (Decimal SI)", symbol: "GB", toBase: 1_000_000_000 },
      { id: "GiB", label: "Gibibyte (Binary)", symbol: "GiB", toBase: 1_073_741_824 },
      { id: "TB", label: "Terabyte (Decimal SI)", symbol: "TB", toBase: 1_000_000_000_000 },
      { id: "TiB", label: "Tebibyte (Binary)", symbol: "TiB", toBase: 1_099_511_627_776 },
    ],
  },
];

export interface UnitConversionResult {
  category: UnitCategorySpec;
  fromUnit: UnitDefinition;
  toUnit: UnitDefinition;
  inputValue: number;
  outputValue: number;
  formulaText: string;
  allUnits: { unit: UnitDefinition; value: number }[];
}

export function formatConvertedNumber(val: number): string {
  if (!Number.isFinite(val)) return "—";
  if (val === 0) return "0";
  const abs = Math.abs(val);
  if (abs >= 1e12 || (abs > 0 && abs < 1e-6)) {
    return val.toExponential(6);
  }
  const decimals = abs >= 1000 ? 4 : abs >= 1 ? 6 : 8;
  return Number(val.toPrecision(12))
    .toLocaleString("en-US", { maximumFractionDigits: decimals });
}

export function convertUnit(params: {
  categoryId: UnitCategoryId;
  value: string | number;
  fromUnitId: string;
  toUnitId: string;
}): { ok: true; data: UnitConversionResult } | { ok: false; error: string } {
  const category = UNIT_CATEGORIES.find((c) => c.id === params.categoryId);
  if (!category) return { ok: false, error: "Unsupported unit category." };

  const fromUnit = category.units.find((u) => u.id === params.fromUnitId);
  const toUnit = category.units.find((u) => u.id === params.toUnitId);
  if (!fromUnit || !toUnit) return { ok: false, error: "Select valid source and target units." };

  const parsed = parseNumber(params.value);
  if (parsed.kind !== "ok") {
    return { ok: false, error: "Enter a valid numeric value to convert." };
  }

  const v = parsed.value;
  if (category.id !== "temperature" && v < 0) {
    return { ok: false, error: `${category.label} values cannot be negative.` };
  }

  if (category.id === "temperature") {
    let celsius: number;
    if (fromUnit.id === "c") celsius = v;
    else if (fromUnit.id === "f") celsius = (v - 32) * (5 / 9);
    else celsius = v - 273.15;

    if (celsius < -273.15 - 1e-9) {
      return {
        ok: false,
        error: "Temperature cannot be below Absolute Zero (-273.15 °C / 0 K).",
      };
    }

    const fromCelsius = (id: string): number => {
      if (id === "c") return celsius;
      if (id === "f") return celsius * (9 / 5) + 32;
      return celsius + 273.15;
    };

    const out = fromCelsius(toUnit.id);
    const formulaText =
      fromUnit.id === toUnit.id
        ? "Same unit (1:1)"
        : fromUnit.id === "c" && toUnit.id === "f"
          ? "°F = (°C × 9/5) + 32"
          : fromUnit.id === "f" && toUnit.id === "c"
            ? "°C = (°F − 32) × 5/9"
            : fromUnit.id === "c" && toUnit.id === "k"
              ? "K = °C + 273.15"
              : fromUnit.id === "k" && toUnit.id === "c"
                ? "°C = K − 273.15"
                : "Converted via Celsius (°C = K − 273.15, °F = °C × 9/5 + 32)";

    return {
      ok: true,
      data: {
        category,
        fromUnit,
        toUnit,
        inputValue: v,
        outputValue: out,
        formulaText,
        allUnits: category.units.map((u) => ({ unit: u, value: fromCelsius(u.id) })),
      },
    };
  }

  const baseVal = v * fromUnit.toBase;
  const out = baseVal / toUnit.toBase;
  const factor = fromUnit.toBase / toUnit.toBase;
  const formulaText = `1 ${fromUnit.symbol} = ${formatConvertedNumber(factor)} ${toUnit.symbol}`;

  return {
    ok: true,
    data: {
      category,
      fromUnit,
      toUnit,
      inputValue: v,
      outputValue: out,
      formulaText,
      allUnits: category.units.map((u) => ({ unit: u, value: baseVal / u.toBase })),
    },
  };
}
