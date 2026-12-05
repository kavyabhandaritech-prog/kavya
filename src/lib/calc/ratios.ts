import { parseNumber } from "./numbers";

export const RATIO_FIELDS = [
  { key: "currentAssets", label: "Current assets", hint: "Inventory, debtors, cash, short-term investments", canBeNegative: false },
  { key: "currentLiabilities", label: "Current liabilities", hint: "Creditors, short-term borrowings, provisions", canBeNegative: false },
  { key: "inventory", label: "Inventory", hint: "Closing stock", canBeNegative: false },
  { key: "cash", label: "Cash & cash equivalents", hint: "Cash, bank, liquid investments", canBeNegative: false },
  { key: "receivables", label: "Trade receivables", hint: "Sundry debtors", canBeNegative: false },
  { key: "totalAssets", label: "Total assets", hint: "Balance sheet total", canBeNegative: false },
  { key: "totalDebt", label: "Total debt", hint: "Long + short-term borrowings", canBeNegative: false },
  { key: "equity", label: "Shareholders' equity", hint: "Share capital + reserves (can be negative)", canBeNegative: true },
  { key: "revenue", label: "Revenue from operations", hint: "Net sales", canBeNegative: false },
  { key: "cogs", label: "Cost of goods sold", hint: "Materials + direct expenses ± stock change", canBeNegative: false },
  { key: "pat", label: "Net profit after tax", hint: "PAT (negative for a loss)", canBeNegative: true },
  { key: "ebit", label: "EBIT", hint: "Profit before interest and tax (negative for a loss)", canBeNegative: true },
  { key: "financeCost", label: "Finance cost", hint: "Interest expense", canBeNegative: false },
] as const;

export type RatioFieldKey = (typeof RATIO_FIELDS)[number]["key"];
export type RatioInputs = Record<RatioFieldKey, string>;
export type RatioValues = Partial<Record<RatioFieldKey, number>>;

export const EMPTY_INPUTS: RatioInputs = Object.fromEntries(RATIO_FIELDS.map((f) => [f.key, ""])) as RatioInputs;

export const SAMPLE_INPUTS: RatioInputs = {
  currentAssets: "850000", currentLiabilities: "500000", inventory: "300000", cash: "150000",
  receivables: "250000", totalAssets: "2000000", totalDebt: "600000", equity: "1100000",
  revenue: "3000000", cogs: "2100000", pat: "240000", ebit: "420000", financeCost: "60000",
};

export interface ValidationResult {
  values: RatioValues;
  errors: Partial<Record<RatioFieldKey, string>>;
  warnings: string[];
}

export function validateRatioInputs(inputs: RatioInputs): ValidationResult {
  const values: RatioValues = {};
  const errors: ValidationResult["errors"] = {};
  for (const f of RATIO_FIELDS) {
    const p = parseNumber(inputs[f.key]);
    if (p.kind === "invalid") errors[f.key] = "Enter a number (commas and ₹ are fine).";
    else if (p.kind === "ok") {
      if (!f.canBeNegative && p.value < 0) errors[f.key] = `${f.label} cannot be negative.`;
      else values[f.key] = p.value;
    }
  }
  const warnings: string[] = [];
  const v = values;
  const parts = (v.inventory ?? 0) + (v.cash ?? 0) + (v.receivables ?? 0);
  if (v.currentAssets !== undefined && v.inventory !== undefined && v.inventory > v.currentAssets + 1e-9)
    warnings.push("Inventory exceeds current assets, so quick assets are negative. Check the figures.");
  if (v.currentAssets !== undefined && parts > v.currentAssets + 1e-9)
    warnings.push("Inventory + cash + receivables is more than current assets. Check the figures.");
  if (v.currentAssets !== undefined && v.totalAssets !== undefined && v.currentAssets > v.totalAssets + 1e-9)
    warnings.push("Current assets are more than total assets. Check the figures.");
  if (v.cogs !== undefined && v.revenue !== undefined && v.cogs > v.revenue)
    warnings.push("Cost of goods sold exceeds revenue, so gross margin is negative.");
  if (v.equity !== undefined && v.equity < 0)
    warnings.push("Equity is negative (accumulated losses exceed capital). Ratios using equity are not meaningful.");
  return { values, errors, warnings };
}

export type RatioCategory = "Liquidity" | "Solvency" | "Profitability" | "Efficiency";

export interface RatioDef {
  id: string;
  name: string;
  category: RatioCategory;
  formula: string;
  explanation: string;
  unit: "times" | "%" | "days" | ":1";
  numerator: RatioFieldKey | "grossProfit" | "quickAssets";
  denominator: RatioFieldKey;
  /** Multiply result (100 for %, 365 days handled separately) */
  scale?: number;
  /** days ratios: 365 / (numerator/denominator) */
  days?: boolean;
  /** Ratio is not meaningful when this field is negative */
  meaninglessIfNegative?: RatioFieldKey;
}

export const DAYS_IN_YEAR = 365;

export const RATIOS: RatioDef[] = [
  { id: "current", name: "Current ratio", category: "Liquidity", unit: ":1",
    formula: "Current assets ÷ Current liabilities", numerator: "currentAssets", denominator: "currentLiabilities",
    explanation: "How many rupees of current assets are available for every rupee of current liabilities. Shows ability to meet short-term obligations." },
  { id: "quick", name: "Quick (acid-test) ratio", category: "Liquidity", unit: ":1",
    formula: "(Current assets − Inventory) ÷ Current liabilities", numerator: "quickAssets", denominator: "currentLiabilities",
    explanation: "Like the current ratio but excludes inventory, which may take time to convert into cash." },
  { id: "cash", name: "Cash ratio", category: "Liquidity", unit: ":1",
    formula: "Cash & cash equivalents ÷ Current liabilities", numerator: "cash", denominator: "currentLiabilities",
    explanation: "The strictest liquidity measure: only cash and near-cash against current liabilities." },
  { id: "de", name: "Debt-equity ratio", category: "Solvency", unit: ":1",
    formula: "Total debt ÷ Shareholders' equity", numerator: "totalDebt", denominator: "equity", meaninglessIfNegative: "equity",
    explanation: "Borrowed funds per rupee of owners' funds. Higher means more financial leverage and risk." },
  { id: "da", name: "Debt to total assets", category: "Solvency", unit: "%", scale: 100,
    formula: "Total debt ÷ Total assets × 100", numerator: "totalDebt", denominator: "totalAssets",
    explanation: "Share of the company's assets financed by borrowings." },
  { id: "icr", name: "Interest coverage ratio", category: "Solvency", unit: "times",
    formula: "EBIT ÷ Finance cost", numerator: "ebit", denominator: "financeCost",
    explanation: "How many times operating profit covers interest expense. Below 1 means profit does not cover interest." },
  { id: "gpm", name: "Gross profit margin", category: "Profitability", unit: "%", scale: 100,
    formula: "(Revenue − COGS) ÷ Revenue × 100", numerator: "grossProfit", denominator: "revenue",
    explanation: "Percentage of sales left after direct costs of goods sold." },
  { id: "npm", name: "Net profit margin", category: "Profitability", unit: "%", scale: 100,
    formula: "Net profit after tax ÷ Revenue × 100", numerator: "pat", denominator: "revenue",
    explanation: "Percentage of sales that remains as profit after all expenses and tax." },
  { id: "roe", name: "Return on equity (ROE)", category: "Profitability", unit: "%", scale: 100,
    formula: "Net profit after tax ÷ Shareholders' equity × 100", numerator: "pat", denominator: "equity", meaninglessIfNegative: "equity",
    explanation: "Profit earned on owners' funds. Uses closing equity; use average equity for more precise analysis." },
  { id: "roa", name: "Return on assets (ROA)", category: "Profitability", unit: "%", scale: 100,
    formula: "Net profit after tax ÷ Total assets × 100", numerator: "pat", denominator: "totalAssets",
    explanation: "Profit generated per rupee of total assets. Uses closing total assets." },
  { id: "at", name: "Asset turnover", category: "Efficiency", unit: "times",
    formula: "Revenue ÷ Total assets", numerator: "revenue", denominator: "totalAssets",
    explanation: "Sales generated per rupee of assets." },
  { id: "it", name: "Inventory turnover", category: "Efficiency", unit: "times",
    formula: "COGS ÷ Inventory", numerator: "cogs", denominator: "inventory",
    explanation: "How many times inventory is sold and replaced in the year. Uses closing stock; average stock is more precise." },
  { id: "idays", name: "Inventory holding period", category: "Efficiency", unit: "days", days: true,
    formula: "365 ÷ Inventory turnover  (= Inventory ÷ COGS × 365)", numerator: "cogs", denominator: "inventory",
    explanation: "Average number of days stock is held before it is sold." },
  { id: "rt", name: "Receivables turnover", category: "Efficiency", unit: "times",
    formula: "Revenue ÷ Trade receivables", numerator: "revenue", denominator: "receivables",
    explanation: "How many times receivables are collected in the year. Uses total revenue as a proxy for credit sales." },
  { id: "dso", name: "Debtor collection period", category: "Efficiency", unit: "days", days: true,
    formula: "365 ÷ Receivables turnover  (= Receivables ÷ Revenue × 365)", numerator: "revenue", denominator: "receivables",
    explanation: "Average number of days taken to collect from customers." },
];

export type RatioResult =
  | { status: "ok"; value: number; working: string }
  | { status: "missing"; message: string }
  | { status: "undefined"; message: string }
  | { status: "not-meaningful"; value: number; message: string; working: string };

function fmt(n: number) {
  return n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function labelOf(k: RatioDef["numerator"]): string {
  if (k === "grossProfit") return "Gross profit";
  if (k === "quickAssets") return "Quick assets";
  return RATIO_FIELDS.find((f) => f.key === k)?.label ?? k;
}

export function computeRatio(def: RatioDef, v: RatioValues): RatioResult {
  let num: number | undefined;
  const needed: string[] = [];
  if (def.numerator === "grossProfit") {
    if (v.revenue === undefined) needed.push("Revenue from operations");
    if (v.cogs === undefined) needed.push("Cost of goods sold");
    if (v.revenue !== undefined && v.cogs !== undefined) num = v.revenue - v.cogs;
  } else if (def.numerator === "quickAssets") {
    if (v.currentAssets === undefined) needed.push("Current assets");
    if (v.inventory === undefined) needed.push("Inventory");
    if (v.currentAssets !== undefined && v.inventory !== undefined) num = v.currentAssets - v.inventory;
  } else {
    num = v[def.numerator];
    if (num === undefined) needed.push(labelOf(def.numerator));
  }
  const den = v[def.denominator];
  if (den === undefined && !needed.includes(labelOf(def.denominator))) needed.push(labelOf(def.denominator));
  if (num === undefined || den === undefined) return { status: "missing", message: `Needs: ${needed.join(", ")}` };
  if (den === 0) return { status: "undefined", message: `${labelOf(def.denominator)} is zero, so this ratio cannot be calculated.` };
  const ratio = num / den;
  let value: number;
  let working: string;
  if (def.days) {
    if (ratio === 0) return { status: "undefined", message: `${labelOf(def.numerator)} is zero, so the period cannot be calculated.` };
    value = DAYS_IN_YEAR / ratio;
    working = `${labelOf(def.denominator)} ${fmt(den)} ÷ ${labelOf(def.numerator)} ${fmt(num)} × 365 = ${fmt(value)} days`;
  } else {
    value = ratio * (def.scale ?? 1);
    working = `${labelOf(def.numerator)} ${fmt(num)} ÷ ${labelOf(def.denominator)} ${fmt(den)}${def.scale ? ` × ${def.scale}` : ""} = ${fmt(value)}${def.unit === "%" ? "%" : ""}`;
  }
  if (def.meaninglessIfNegative && (v[def.meaninglessIfNegative] ?? 0) < 0) {
    return { status: "not-meaningful", value, working, message: `${labelOf(def.meaninglessIfNegative)} is negative, so this ratio is not meaningful.` };
  }
  return { status: "ok", value, working };
}

export function formatRatioValue(def: RatioDef, value: number): string {
  const n = value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (def.unit === "%") return `${n}%`;
  if (def.unit === "days") return `${n} days`;
  if (def.unit === ":1") return `${n} : 1`;
  return `${n} times`;
}
