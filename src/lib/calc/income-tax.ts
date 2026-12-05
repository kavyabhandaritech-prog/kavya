import { parseNumber, round2 } from "./numbers";

export type AssessmentFY = "2024-25" | "2025-26" | "2026-27";
export type AgeGroup = "below60" | "senior60" | "super80";

export interface TaxPeriodMeta {
  periodLabel: string;
  actName: string;
  stdDeductionSection: string;
  rebateSection: string;
}

export function getTaxPeriodMeta(fy: AssessmentFY): TaxPeriodMeta {
  if (fy === "2026-27") {
    return {
      periodLabel: "Tax Year 2026-27",
      actName: "Income-tax Act, 2025",
      stdDeductionSection: "Sec 19",
      rebateSection: "Sec 156",
    };
  }
  if (fy === "2025-26") {
    return {
      periodLabel: "FY 2025-26 (AY 2026-27)",
      actName: "Income-tax Act, 1961",
      stdDeductionSection: "Sec 16(ia)",
      rebateSection: "Sec 87A",
    };
  }
  return {
    periodLabel: "FY 2024-25 (AY 2025-26)",
    actName: "Income-tax Act, 1961",
    stdDeductionSection: "Sec 16(ia)",
    rebateSection: "Sec 87A",
  };
}

export interface IncomeTaxInput {
  fy: AssessmentFY;
  ageGroup: AgeGroup;
  salaried: boolean;
  salaryIncome: number;
  otherIncome: number;
  hraExemption: number;
  sec80C: number;
  sec80CCD1B: number;
  sec80CCD2: number;
  sec80D: number;
  sec24b: number;
  otherDeductions: number;
}

export interface IncomeTaxRawFields {
  fy: AssessmentFY;
  ageGroup: AgeGroup;
  salaried: boolean;
  salaryIncome: string;
  otherIncome: string;
  hraExemption: string;
  sec80C: string;
  sec80CCD1B: string;
  sec80CCD2: string;
  sec80D: string;
  sec24b: string;
  otherDeductions: string;
}

export const EMPTY_TAX_FIELDS: IncomeTaxRawFields = {
  fy: "2025-26",
  ageGroup: "below60",
  salaried: true,
  salaryIncome: "",
  otherIncome: "",
  hraExemption: "",
  sec80C: "",
  sec80CCD1B: "",
  sec80CCD2: "",
  sec80D: "",
  sec24b: "",
  otherDeductions: "",
};

export const SAMPLE_TAX_FIELDS: IncomeTaxRawFields = {
  fy: "2025-26",
  ageGroup: "below60",
  salaried: true,
  salaryIncome: "1600000",
  otherIncome: "85000",
  hraExemption: "180000",
  sec80C: "150000",
  sec80CCD1B: "50000",
  sec80CCD2: "60000",
  sec80D: "25000",
  sec24b: "120000",
  otherDeductions: "10000",
};

export interface SlabRow {
  label: string;
  rate: number;
  taxableSlice: number;
  tax: number;
}

export interface RegimeResult {
  regime: "old" | "new";
  grossIncome: number;
  standardDeduction: number;
  chapter6ADeductions: number;
  totalDeductions: number;
  taxableIncome: number;
  slabBreakdown: SlabRow[];
  slabTax: number;
  rebate87A: number;
  marginalRelief87A: number;
  taxAfterRebate: number;
  surchargeRate: number;
  surcharge: number;
  cess: number;
  totalTax: number;
  effectiveRate: number;
}

export interface TaxComparisonResult {
  meta: TaxPeriodMeta;
  oldRegime: RegimeResult;
  newRegime: RegimeResult;
  recommended: "old" | "new" | "equal";
  savings: number;
}

type SlabDef = { upto: number; rate: number; label: string };

function getOldSlabs(ageGroup: AgeGroup): SlabDef[] {
  if (ageGroup === "super80") {
    return [
      { upto: 500_000, rate: 0, label: "Up to ₹5,00,000" },
      { upto: 1_000_000, rate: 20, label: "₹5,00,001 – ₹10,00,000" },
      { upto: Infinity, rate: 30, label: "Above ₹10,00,000" },
    ];
  }
  if (ageGroup === "senior60") {
    return [
      { upto: 300_000, rate: 0, label: "Up to ₹3,00,000" },
      { upto: 500_000, rate: 5, label: "₹3,00,001 – ₹5,00,000" },
      { upto: 1_000_000, rate: 20, label: "₹5,00,001 – ₹10,00,000" },
      { upto: Infinity, rate: 30, label: "Above ₹10,00,000" },
    ];
  }
  return [
    { upto: 250_000, rate: 0, label: "Up to ₹2,50,000" },
    { upto: 500_000, rate: 5, label: "₹2,50,001 – ₹5,00,000" },
    { upto: 1_000_000, rate: 20, label: "₹5,00,001 – ₹10,00,000" },
    { upto: Infinity, rate: 30, label: "Above ₹10,00,000" },
  ];
}

function getNewSlabs(fy: AssessmentFY): SlabDef[] {
  if (fy === "2024-25") {
    return [
      { upto: 300_000, rate: 0, label: "Up to ₹3,00,000" },
      { upto: 700_000, rate: 5, label: "₹3,00,001 – ₹7,00,000" },
      { upto: 1_000_000, rate: 10, label: "₹7,00,001 – ₹10,00,000" },
      { upto: 1_200_000, rate: 15, label: "₹10,00,001 – ₹12,00,000" },
      { upto: 1_500_000, rate: 20, label: "₹12,00,001 – ₹15,00,000" },
      { upto: Infinity, rate: 30, label: "Above ₹15,00,000" },
    ];
  }
  return [
    { upto: 400_000, rate: 0, label: "Up to ₹4,00,000" },
    { upto: 800_000, rate: 5, label: "₹4,00,001 – ₹8,00,000" },
    { upto: 1_200_000, rate: 10, label: "₹8,00,001 – ₹12,00,000" },
    { upto: 1_600_000, rate: 15, label: "₹12,00,001 – ₹16,00,000" },
    { upto: 2_000_000, rate: 20, label: "₹16,00,001 – ₹20,00,000" },
    { upto: 2_400_000, rate: 25, label: "₹20,00,001 – ₹24,00,000" },
    { upto: Infinity, rate: 30, label: "Above ₹24,00,000" },
  ];
}

function computeSlabs(taxableIncome: number, slabs: SlabDef[]): { rows: SlabRow[]; total: number } {
  let prev = 0;
  let total = 0;
  const rows: SlabRow[] = [];
  for (const s of slabs) {
    const slice = Math.max(0, Math.min(taxableIncome, s.upto) - prev);
    const tax = round2((slice * s.rate) / 100);
    rows.push({ label: s.label, rate: s.rate, taxableSlice: slice, tax });
    total += tax;
    prev = s.upto;
  }
  return { rows, total: round2(total) };
}

function surchargeBand(income: number, regime: "old" | "new"): { threshold: number; rate: number; prevRate: number } {
  if (income <= 5_000_000) return { threshold: 0, rate: 0, prevRate: 0 };
  if (income <= 10_000_000) return { threshold: 5_000_000, rate: 0.1, prevRate: 0 };
  if (income <= 20_000_000) return { threshold: 10_000_000, rate: 0.15, prevRate: 0.1 };
  if (income <= 50_000_000) return { threshold: 20_000_000, rate: 0.25, prevRate: 0.15 };
  return regime === "new"
    ? { threshold: 20_000_000, rate: 0.25, prevRate: 0.15 }
    : { threshold: 50_000_000, rate: 0.37, prevRate: 0.25 };
}

function computeSurchargeWithRelief(
  taxableIncome: number,
  taxAfterRebate: number,
  slabs: SlabDef[],
  regime: "old" | "new",
): { rate: number; surcharge: number } {
  const band = surchargeBand(taxableIncome, regime);
  if (band.rate === 0 || taxAfterRebate <= 0) return { rate: 0, surcharge: 0 };
  const rawSurcharge = round2(taxAfterRebate * band.rate);
  const taxAtThreshold = computeSlabs(band.threshold, slabs).total;
  const maxAllowedTotal = taxAtThreshold * (1 + band.prevRate) + (taxableIncome - band.threshold);
  const surcharge = Math.max(0, Math.min(rawSurcharge, round2(maxAllowedTotal - taxAfterRebate)));
  return { rate: band.rate * 100, surcharge };
}

function roundSec288B(tax: number): number {
  if (tax <= 0) return 0;
  return Math.round(tax / 10) * 10;
}

export function computeIncomeTax(input: IncomeTaxInput): TaxComparisonResult {
  const sal = Math.max(0, input.salaryIncome);
  const oth = Math.max(0, input.otherIncome);
  const grossIncome = sal + oth;

  // Employer NPS (80CCD(2)) only applies to salaried taxpayers with salary income
  const eligible80CCD2 = input.salaried ? Math.min(Math.max(0, input.sec80CCD2), sal) : 0;

  // Old Regime
  const oldStdDed = input.salaried ? Math.min(50_000, sal) : 0;
  const oldHra = input.salaried ? Math.min(Math.max(0, input.hraExemption), sal) : 0;
  const old80C = Math.min(150_000, Math.max(0, input.sec80C));
  const old80CCD1B = Math.min(50_000, Math.max(0, input.sec80CCD1B));
  const old80CCD2 = eligible80CCD2;
  const old80D = Math.max(0, input.sec80D);
  const old24b = Math.min(200_000, Math.max(0, input.sec24b));
  const oldOtherDed = Math.max(0, input.otherDeductions);
  const oldChapter6ARaw = oldHra + old80C + old80CCD1B + old80CCD2 + old80D + old24b + oldOtherDed;
  const oldChapter6AApplied = Math.max(0, Math.min(oldChapter6ARaw, grossIncome - oldStdDed));
  const oldTotalDed = oldStdDed + oldChapter6AApplied;
  const oldTaxable = Math.max(0, grossIncome - oldTotalDed);

  const oldSlabs = getOldSlabs(input.ageGroup);
  const oldSlabCalc = computeSlabs(oldTaxable, oldSlabs);
  const oldRebate = oldTaxable <= 500_000 ? Math.min(12_500, oldSlabCalc.total) : 0;
  const oldAfterRebate = round2(oldSlabCalc.total - oldRebate);
  const oldSur = computeSurchargeWithRelief(oldTaxable, oldAfterRebate, oldSlabs, "old");
  const oldCess = round2((oldAfterRebate + oldSur.surcharge) * 0.04);
  const oldTotalTax = roundSec288B(oldAfterRebate + oldSur.surcharge + oldCess);

  const oldRegime: RegimeResult = {
    regime: "old",
    grossIncome,
    standardDeduction: oldStdDed,
    chapter6ADeductions: oldChapter6AApplied,
    totalDeductions: oldTotalDed,
    taxableIncome: oldTaxable,
    slabBreakdown: oldSlabCalc.rows,
    slabTax: oldSlabCalc.total,
    rebate87A: oldRebate,
    marginalRelief87A: 0,
    taxAfterRebate: oldAfterRebate,
    surchargeRate: oldSur.rate,
    surcharge: oldSur.surcharge,
    cess: oldCess,
    totalTax: oldTotalTax,
    effectiveRate: grossIncome > 0 ? round2((oldTotalTax / grossIncome) * 100) : 0,
  };

  // New Regime
  const newStdDed = input.salaried ? Math.min(75_000, sal) : 0;
  const new80CCD2Applied = Math.max(0, Math.min(eligible80CCD2, grossIncome - newStdDed));
  const newTotalDed = newStdDed + new80CCD2Applied;
  const newTaxable = Math.max(0, grossIncome - newTotalDed);

  const newSlabs = getNewSlabs(input.fy);
  const newSlabCalc = computeSlabs(newTaxable, newSlabs);
  const rebateLimit = input.fy === "2024-25" ? 700_000 : 1_200_000;
  const rebateCap = input.fy === "2024-25" ? 25_000 : 60_000;
  let newRebate = 0;
  let newMarginal87A = 0;
  if (newTaxable <= rebateLimit) {
    newRebate = Math.min(rebateCap, newSlabCalc.total);
  } else {
    const excess = newTaxable - rebateLimit;
    if (newSlabCalc.total > excess) {
      newMarginal87A = round2(newSlabCalc.total - excess);
    }
  }
  const newAfterRebate = round2(newSlabCalc.total - newRebate - newMarginal87A);
  const newSur = computeSurchargeWithRelief(newTaxable, newAfterRebate, newSlabs, "new");
  const newCess = round2((newAfterRebate + newSur.surcharge) * 0.04);
  const newTotalTax = roundSec288B(newAfterRebate + newSur.surcharge + newCess);

  const newRegime: RegimeResult = {
    regime: "new",
    grossIncome,
    standardDeduction: newStdDed,
    chapter6ADeductions: new80CCD2Applied,
    totalDeductions: newTotalDed,
    taxableIncome: newTaxable,
    slabBreakdown: newSlabCalc.rows,
    slabTax: newSlabCalc.total,
    rebate87A: newRebate,
    marginalRelief87A: newMarginal87A,
    taxAfterRebate: newAfterRebate,
    surchargeRate: newSur.rate,
    surcharge: newSur.surcharge,
    cess: newCess,
    totalTax: newTotalTax,
    effectiveRate: grossIncome > 0 ? round2((newTotalTax / grossIncome) * 100) : 0,
  };

  const meta = getTaxPeriodMeta(input.fy);
  const diff = oldTotalTax - newTotalTax;
  const recommended = diff === 0 ? "equal" : diff > 0 ? "new" : "old";
  return {
    meta,
    oldRegime,
    newRegime,
    recommended,
    savings: Math.abs(diff),
  };
}

export type TaxFieldKey = Exclude<keyof IncomeTaxRawFields, "fy" | "ageGroup" | "salaried">;

export function validateTaxFields(raw: IncomeTaxRawFields): {
  input?: IncomeTaxInput;
  errors: Partial<Record<TaxFieldKey, string>>;
} {
  const keys: TaxFieldKey[] = [
    "salaryIncome",
    "otherIncome",
    "hraExemption",
    "sec80C",
    "sec80CCD1B",
    "sec80CCD2",
    "sec80D",
    "sec24b",
    "otherDeductions",
  ];
  const errors: Partial<Record<TaxFieldKey, string>> = {};
  const nums: Record<TaxFieldKey, number> = {
    salaryIncome: 0,
    otherIncome: 0,
    hraExemption: 0,
    sec80C: 0,
    sec80CCD1B: 0,
    sec80CCD2: 0,
    sec80D: 0,
    sec24b: 0,
    otherDeductions: 0,
  };
  for (const k of keys) {
    const p = parseNumber(raw[k]);
    if (p.kind === "invalid") errors[k] = "Enter a valid number (commas and ₹ are fine).";
    else if (p.kind === "ok") {
      if (p.value < 0) errors[k] = "Amount cannot be negative.";
      else nums[k] = p.value;
    }
  }
  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    input: {
      fy: raw.fy,
      ageGroup: raw.ageGroup,
      salaried: raw.salaried,
      ...nums,
    },
  };
}
