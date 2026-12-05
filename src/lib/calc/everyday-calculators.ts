import { parseNumber, round2 } from "./numbers";

export type EverydayCalcResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Record<string, string> };

// ---------------------------------------------------------------------------
// 6. GST CALCULATOR (ADD / REMOVE GST)
// ---------------------------------------------------------------------------

export interface GstCalcInput {
  mode: "exclusive" | "inclusive";
  amount: string | number;
  ratePercent: string | number;
  supplyType: "intra" | "inter";
}

export interface GstCalcOutput {
  mode: "exclusive" | "inclusive";
  supplyType: "intra" | "inter";
  ratePercent: number;
  taxableAmount: number;
  totalGst: number;
  cgst: number;
  sgst: number;
  igst: number;
  finalAmount: number;
}

export function calculateGstAmount(input: GstCalcInput): EverydayCalcResult<GstCalcOutput> {
  const errors: Record<string, string> = {};
  const aParsed = parseNumber(input.amount);
  const rParsed = parseNumber(input.ratePercent);

  if (aParsed.kind !== "ok" || aParsed.value < 0) {
    errors["amount"] = "Enter a valid non-negative amount.";
  } else if (aParsed.value > 1e12) {
    errors["amount"] = "Amount exceeds supported calculation limit.";
  }

  if (rParsed.kind !== "ok" || rParsed.value < 0) {
    errors["ratePercent"] = "Enter a valid GST rate (0% or higher).";
  } else if (rParsed.value > 100) {
    errors["ratePercent"] = "GST rate cannot exceed 100%.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const amount = aParsed.kind === "ok" ? aParsed.value : 0;
  const rate = rParsed.kind === "ok" ? rParsed.value : 0;

  let taxableAmount: number;
  let finalAmount: number;
  let totalGst: number;

  if (input.mode === "exclusive") {
    taxableAmount = round2(amount);
    totalGst = round2((amount * rate) / 100);
    finalAmount = round2(taxableAmount + totalGst);
  } else {
    finalAmount = round2(amount);
    taxableAmount = round2(amount / (1 + rate / 100));
    totalGst = round2(Math.max(0, finalAmount - taxableAmount));
  }

  const cgst = round2(totalGst / 2);
  const sgst = round2(totalGst - cgst); // guarantees cgst + sgst === totalGst exactly to the paisa
  const igst = totalGst;

  return {
    ok: true,
    data: {
      mode: input.mode,
      supplyType: input.supplyType,
      ratePercent: rate,
      taxableAmount,
      totalGst,
      cgst,
      sgst,
      igst,
      finalAmount,
    },
  };
}

// ---------------------------------------------------------------------------
// 7. SALARY / IN-HAND SALARY ESTIMATOR
// ---------------------------------------------------------------------------

export interface SalaryEstimatorInput {
  inputBasis: "annual" | "monthly";
  ctcAmount: string | number;
  basicSalary: string | number;
  hra: string | number;
  allowances: string | number;
  employerPfIncludedInCtc: boolean;
  employerPf: string | number;
  employeePf: string | number;
  professionalTax: string | number;
  incomeTaxTds: string | number;
  otherDeductions: string | number;
}

export interface SalaryEstimatorOutput {
  inputBasis: "annual" | "monthly";
  annualCtc: number;
  monthlyCtc: number;
  annualBasic: number;
  annualHra: number;
  annualAllowances: number;
  annualGrossSalary: number;
  monthlyGrossSalary: number;
  annualEmployerPf: number;
  annualEmployeePf: number;
  annualProfessionalTax: number;
  annualIncomeTaxTds: number;
  annualOtherDeductions: number;
  annualTotalDeductions: number;
  monthlyTotalDeductions: number;
  annualTakeHome: number;
  monthlyTakeHome: number;
  componentMismatchNote: string | null;
}

export function calculateSalaryEstimate(
  input: SalaryEstimatorInput,
): EverydayCalcResult<SalaryEstimatorOutput> {
  const errors: Record<string, string> = {};
  const factor = input.inputBasis === "monthly" ? 12 : 1;

  const parseNonNeg = (key: string, val: string | number, label: string, required = false): number => {
    if (!required && (val === "" || val === null || val === undefined)) return 0;
    const p = parseNumber(val);
    if (p.kind !== "ok" || p.value < 0) {
      errors[key] = `${label} must be 0 or higher.`;
      return 0;
    }
    if (p.value > 1e11) {
      errors[key] = `${label} exceeds supported limit.`;
      return 0;
    }
    return p.value;
  };

  const ctcRaw = parseNonNeg("ctcAmount", input.ctcAmount, "CTC / Gross Salary", true);
  if (parseNumber(input.ctcAmount).kind === "ok" && ctcRaw <= 0) {
    errors["ctcAmount"] = "Enter a CTC or salary amount greater than 0.";
  }

  const basicRaw = parseNonNeg("basicSalary", input.basicSalary, "Basic salary");
  const hraRaw = parseNonNeg("hra", input.hra, "HRA");
  const allowRaw = parseNonNeg("allowances", input.allowances, "Allowances");
  const empPfEmployerRaw = input.employerPfIncludedInCtc
    ? parseNonNeg("employerPf", input.employerPf, "Employer PF")
    : 0;
  const empPfEmployeeRaw = parseNonNeg("employeePf", input.employeePf, "Employee PF");
  const ptRaw = parseNonNeg("professionalTax", input.professionalTax, "Professional tax");
  const tdsRaw = parseNonNeg("incomeTaxTds", input.incomeTaxTds, "Estimated TDS / Income Tax");
  const otherDedRaw = parseNonNeg("otherDeductions", input.otherDeductions, "Other deductions");

  const annualCtc = round2(ctcRaw * factor);
  const annualBasic = round2(basicRaw * factor);
  const annualHra = round2(hraRaw * factor);
  const annualAllowances = round2(allowRaw * factor);
  const annualEmployerPf = round2(empPfEmployerRaw * factor);

  const earningsSum = round2(annualBasic + annualHra + annualAllowances);
  const annualGrossSalary =
    earningsSum > 0 ? earningsSum : round2(Math.max(0, annualCtc - annualEmployerPf));

  const annualEmployeePf = round2(empPfEmployeeRaw * factor);
  const annualProfessionalTax = round2(ptRaw * factor);
  const annualIncomeTaxTds = round2(tdsRaw * factor);
  const annualOtherDeductions = round2(otherDedRaw * factor);

  const annualTotalDeductions = round2(
    annualEmployeePf + annualProfessionalTax + annualIncomeTaxTds + annualOtherDeductions,
  );

  if (annualTotalDeductions > annualGrossSalary && Object.keys(errors).length === 0) {
    errors["otherDeductions"] =
      "Total deductions exceed estimated gross salary. Please check your deduction amounts.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const expectedGrossFromCtc = round2(Math.max(0, annualCtc - annualEmployerPf));
  let componentMismatchNote: string | null = null;
  if (earningsSum > 0 && Math.abs(earningsSum + annualEmployerPf - annualCtc) > 12) {
    componentMismatchNote = `Note: Sum of Basic + HRA + Allowances${
      input.employerPfIncludedInCtc ? " + Employer PF" : ""
    } differs from your entered CTC by ₹${Math.abs(
      round2(earningsSum + annualEmployerPf - annualCtc),
    ).toLocaleString("en-IN")}. Gross salary uses the sum of your entered earnings components (whereas implied CTC minus Employer PF is ₹${expectedGrossFromCtc.toLocaleString("en-IN")}).`;
  }

  const annualTakeHome = round2(Math.max(0, annualGrossSalary - annualTotalDeductions));

  return {
    ok: true,
    data: {
      inputBasis: input.inputBasis,
      annualCtc,
      monthlyCtc: round2(annualCtc / 12),
      annualBasic,
      annualHra,
      annualAllowances,
      annualGrossSalary,
      monthlyGrossSalary: round2(annualGrossSalary / 12),
      annualEmployerPf,
      annualEmployeePf,
      annualProfessionalTax,
      annualIncomeTaxTds,
      annualOtherDeductions,
      annualTotalDeductions,
      monthlyTotalDeductions: round2(annualTotalDeductions / 12),
      annualTakeHome,
      monthlyTakeHome: round2(annualTakeHome / 12),
      componentMismatchNote,
    },
  };
}

// ---------------------------------------------------------------------------
// 8. PERCENTAGE CALCULATOR (6 MODES)
// ---------------------------------------------------------------------------

export type PercentageMode =
  | "what_percent"
  | "percent_of"
  | "increase"
  | "decrease"
  | "difference"
  | "original_amount";

export interface PercentageInput {
  mode: PercentageMode;
  a: string | number;
  b: string | number;
  direction?: "increase" | "decrease"; // for original_amount mode
}

export interface PercentageOutput {
  mode: PercentageMode;
  resultValue: number;
  unit: "%" | "number";
  deltaValue?: number;
  formulaText: string;
  summaryText: string;
}

export function calculatePercentage(input: PercentageInput): EverydayCalcResult<PercentageOutput> {
  const errors: Record<string, string> = {};
  const aParsed = parseNumber(input.a);
  const bParsed = parseNumber(input.b);

  if (aParsed.kind !== "ok") errors["a"] = "Enter a valid first number.";
  if (bParsed.kind !== "ok") errors["b"] = "Enter a valid second number.";

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const a = aParsed.kind === "ok" ? aParsed.value : 0;
  const b = bParsed.kind === "ok" ? bParsed.value : 0;

  switch (input.mode) {
    case "what_percent": {
      if (b === 0) {
        return { ok: false, errors: { b: "Base amount (Y) cannot be 0 when computing percentage." } };
      }
      const res = round2((a / b) * 100);
      return {
        ok: true,
        data: {
          mode: input.mode,
          resultValue: res,
          unit: "%",
          formulaText: `(${a} ÷ ${b}) × 100 = ${res}%`,
          summaryText: `${a} is ${res}% of ${b}.`,
        },
      };
    }

    case "percent_of": {
      const res = round2((a / 100) * b);
      return {
        ok: true,
        data: {
          mode: input.mode,
          resultValue: res,
          unit: "number",
          formulaText: `(${a} ÷ 100) × ${b} = ${res}`,
          summaryText: `${a}% of ${b} equals ${res}.`,
        },
      };
    }

    case "increase": {
      // b% increase applied to a
      if (b < 0) {
        return { ok: false, errors: { b: "Increase percentage must be 0% or higher." } };
      }
      const delta = round2((a * b) / 100);
      const res = round2(a + delta);
      return {
        ok: true,
        data: {
          mode: input.mode,
          resultValue: res,
          unit: "number",
          deltaValue: delta,
          formulaText: `${a} + (${b}% × ${a}) = ${a} + ${delta} = ${res}`,
          summaryText: `${a} increased by ${b}% gives ${res} (+${delta}).`,
        },
      };
    }

    case "decrease": {
      if (b < 0) {
        return { ok: false, errors: { b: "Decrease percentage must be 0% or higher." } };
      }
      const delta = round2((a * b) / 100);
      const res = round2(a - delta);
      return {
        ok: true,
        data: {
          mode: input.mode,
          resultValue: res,
          unit: "number",
          deltaValue: delta,
          formulaText: `${a} - (${b}% × ${a}) = ${a} - ${delta} = ${res}`,
          summaryText: `${a} decreased by ${b}% gives ${res} (-${delta}).`,
        },
      };
    }

    case "difference": {
      if (a === 0 && b === 0) {
        return {
          ok: true,
          data: {
            mode: input.mode,
            resultValue: 0,
            unit: "%",
            deltaValue: 0,
            formulaText: "|0 - 0| ÷ ((|0| + |0|) ÷ 2) × 100 = 0%",
            summaryText: "Both values are equal (0% difference).",
          },
        };
      }
      const avgAbs = (Math.abs(a) + Math.abs(b)) / 2;
      if (avgAbs === 0) {
        return {
          ok: false,
          errors: { b: "Cannot compute symmetric percentage difference when average magnitude is 0." },
        };
      }
      const diff = Math.abs(a - b);
      const pctDiff = round2((diff / avgAbs) * 100);
      return {
        ok: true,
        data: {
          mode: input.mode,
          resultValue: pctDiff,
          unit: "%",
          deltaValue: round2(b - a),
          formulaText: `|${a} - ${b}| ÷ ((|${a}| + |${b}|) ÷ 2) × 100 = ${pctDiff}%`,
          summaryText: `Percentage difference between ${a} and ${b} is ${pctDiff}% (absolute gap ${round2(diff)}).`,
        },
      };
    }

    case "original_amount": {
      const dir = input.direction ?? "increase";
      if (b < 0) {
        return { ok: false, errors: { b: "Percentage change must be 0% or higher." } };
      }
      const denom = dir === "increase" ? 1 + b / 100 : 1 - b / 100;
      if (Math.abs(denom) < 1e-12) {
        return {
          ok: false,
          errors: { b: "Original amount is undefined for a 100% decrease (divisor becomes 0)." },
        };
      }
      const original = round2(a / denom);
      return {
        ok: true,
        data: {
          mode: input.mode,
          resultValue: original,
          unit: "number",
          deltaValue: round2(a - original),
          formulaText: `${a} ÷ (1 ${dir === "increase" ? "+" : "-"} ${b}/100) = ${original}`,
          summaryText: `If ${a} is the result after a ${b}% ${dir}, the original amount was ${original}.`,
        },
      };
    }
  }
}

// ---------------------------------------------------------------------------
// 9. DISCOUNT CALCULATOR
// ---------------------------------------------------------------------------

export interface DiscountInput {
  originalPrice: string | number;
  discountPercent: string | number;
  additionalDiscountPercent?: string | number;
}

export interface DiscountOutput {
  originalPrice: number;
  discountPercent: number;
  additionalDiscountPercent: number;
  firstDiscountAmount: number;
  priceAfterFirst: number;
  additionalDiscountAmount: number;
  totalDiscountAmount: number;
  effectiveDiscountPercent: number;
  finalPrice: number;
}

export function calculateDiscount(input: DiscountInput): EverydayCalcResult<DiscountOutput> {
  const errors: Record<string, string> = {};
  const pParsed = parseNumber(input.originalPrice);
  const d1Parsed = parseNumber(input.discountPercent);
  const d2Raw = input.additionalDiscountPercent === undefined || input.additionalDiscountPercent === ""
    ? 0
    : input.additionalDiscountPercent;
  const d2Parsed = parseNumber(d2Raw);

  if (pParsed.kind !== "ok" || pParsed.value < 0) {
    errors["originalPrice"] = "Original price must be 0 or higher.";
  }
  if (d1Parsed.kind !== "ok" || d1Parsed.value < 0 || d1Parsed.value > 100) {
    errors["discountPercent"] = "Discount percentage must be between 0% and 100%.";
  }
  if (d2Parsed.kind !== "ok" || d2Parsed.value < 0 || d2Parsed.value > 100) {
    errors["additionalDiscountPercent"] = "Additional discount must be between 0% and 100%.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const orig = pParsed.kind === "ok" ? pParsed.value : 0;
  const d1 = d1Parsed.kind === "ok" ? d1Parsed.value : 0;
  const d2 = d2Parsed.kind === "ok" ? d2Parsed.value : 0;

  const firstDiscountAmount = round2((orig * d1) / 100);
  const priceAfterFirst = round2(orig - firstDiscountAmount);
  const additionalDiscountAmount = round2((priceAfterFirst * d2) / 100);
  const finalPrice = round2(Math.max(0, priceAfterFirst - additionalDiscountAmount));
  const totalDiscountAmount = round2(orig - finalPrice);
  const effectiveDiscountPercent =
    orig > 0 ? round2((totalDiscountAmount / orig) * 100) : round2(100 - (100 - d1) * (1 - d2 / 100));

  return {
    ok: true,
    data: {
      originalPrice: round2(orig),
      discountPercent: d1,
      additionalDiscountPercent: d2,
      firstDiscountAmount,
      priceAfterFirst,
      additionalDiscountAmount,
      totalDiscountAmount,
      effectiveDiscountPercent,
      finalPrice,
    },
  };
}

// ---------------------------------------------------------------------------
// 14. FUEL COST CALCULATOR
// ---------------------------------------------------------------------------

export interface FuelCostInput {
  distanceKm: string | number;
  mileageKmPerLitre: string | number;
  fuelPricePerLitre: string | number;
  roundTrip?: boolean;
  passengers?: string | number;
}

export interface FuelCostOutput {
  effectiveDistanceKm: number;
  mileageKmPerLitre: number;
  fuelPricePerLitre: number;
  fuelRequiredLitres: number;
  totalFuelCost: number;
  costPerKm: number;
  passengers: number;
  costPerPerson: number;
}

export function calculateFuelCost(input: FuelCostInput): EverydayCalcResult<FuelCostOutput> {
  const errors: Record<string, string> = {};
  const dParsed = parseNumber(input.distanceKm);
  const mParsed = parseNumber(input.mileageKmPerLitre);
  const pParsed = parseNumber(input.fuelPricePerLitre);
  const paxParsed = parseNumber(input.passengers === undefined || input.passengers === "" ? 1 : input.passengers);

  if (dParsed.kind !== "ok" || dParsed.value <= 0) {
    errors["distanceKm"] = "Distance must be greater than 0 km.";
  }
  if (mParsed.kind !== "ok" || mParsed.value <= 0) {
    errors["mileageKmPerLitre"] = "Vehicle mileage must be greater than 0 km/L.";
  }
  if (pParsed.kind !== "ok" || pParsed.value < 0) {
    errors["fuelPricePerLitre"] = "Fuel price must be 0 or higher.";
  }
  if (paxParsed.kind !== "ok" || !Number.isInteger(paxParsed.value) || paxParsed.value < 1) {
    errors["passengers"] = "Passengers / split count must be a whole number >= 1.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const dist = (dParsed.kind === "ok" ? dParsed.value : 0) * (input.roundTrip ? 2 : 1);
  const mileage = mParsed.kind === "ok" ? mParsed.value : 1;
  const price = pParsed.kind === "ok" ? pParsed.value : 0;
  const passengers = paxParsed.kind === "ok" ? paxParsed.value : 1;

  const fuelRequiredLitres = round2(dist / mileage);
  const totalFuelCost = round2((dist / mileage) * price);
  const costPerKm = round2(price / mileage);
  const costPerPerson = round2(totalFuelCost / passengers);

  return {
    ok: true,
    data: {
      effectiveDistanceKm: round2(dist),
      mileageKmPerLitre: mileage,
      fuelPricePerLitre: round2(price),
      fuelRequiredLitres,
      totalFuelCost,
      costPerKm,
      passengers,
      costPerPerson,
    },
  };
}

// ---------------------------------------------------------------------------
// 15. ELECTRICITY CONSUMPTION CALCULATOR (MULTI-APPLIANCE)
// ---------------------------------------------------------------------------

export interface ApplianceEntryInput {
  id: string;
  name: string;
  wattage: string | number;
  quantity: string | number;
  hoursPerDay: string | number;
  days: string | number;
}

export interface ElectricityCalcInput {
  tariffPerKwh: string | number;
  appliances: ApplianceEntryInput[];
}

export interface ApplianceResultRow {
  id: string;
  name: string;
  wattage: number;
  quantity: number;
  hoursPerDay: number;
  days: number;
  unitsKwh: number;
  cost: number;
  sharePercent: number;
}

export interface ElectricityCalcOutput {
  tariffPerKwh: number;
  totalUnitsKwh: number;
  totalCost: number;
  averageDailyUnits: number;
  rows: ApplianceResultRow[];
}

export function calculateElectricityConsumption(
  input: ElectricityCalcInput,
): EverydayCalcResult<ElectricityCalcOutput> {
  const errors: Record<string, string> = {};
  const tariffParsed = parseNumber(input.tariffPerKwh);

  if (tariffParsed.kind !== "ok" || tariffParsed.value < 0) {
    errors["tariffPerKwh"] = "Electricity tariff must be 0 or higher.";
  }

  if (input.appliances.length === 0) {
    errors["appliances"] = "Add at least one appliance to calculate electricity consumption.";
  }

  const parsedRows: {
    id: string;
    name: string;
    wattage: number;
    quantity: number;
    hoursPerDay: number;
    days: number;
    unitsKwhRaw: number;
  }[] = [];

  input.appliances.forEach((row, idx) => {
    const w = parseNumber(row.wattage);
    const q = parseNumber(row.quantity);
    const h = parseNumber(row.hoursPerDay);
    const d = parseNumber(row.days);

    if (w.kind !== "ok" || w.value < 0) {
      errors[`row_${idx}_wattage`] = `Row ${idx + 1}: Wattage must be 0 or higher.`;
    }
    if (q.kind !== "ok" || !Number.isInteger(q.value) || q.value < 1) {
      errors[`row_${idx}_quantity`] = `Row ${idx + 1}: Quantity must be a whole number >= 1.`;
    }
    if (h.kind !== "ok" || h.value < 0 || h.value > 24) {
      errors[`row_${idx}_hoursPerDay`] = `Row ${idx + 1}: Daily hours must be between 0 and 24.`;
    }
    if (d.kind !== "ok" || d.value < 0 || d.value > 366) {
      errors[`row_${idx}_days`] = `Row ${idx + 1}: Days must be between 0 and 366.`;
    }

    if (w.kind === "ok" && q.kind === "ok" && h.kind === "ok" && d.kind === "ok") {
      const kwh = (w.value * q.value * h.value * d.value) / 1000;
      parsedRows.push({
        id: row.id,
        name: row.name.trim() || `Appliance ${idx + 1}`,
        wattage: w.value,
        quantity: q.value,
        hoursPerDay: h.value,
        days: d.value,
        unitsKwhRaw: kwh,
      });
    }
  });

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const tariff = tariffParsed.kind === "ok" ? tariffParsed.value : 0;
  const totalRawKwh = parsedRows.reduce((s, r) => s + r.unitsKwhRaw, 0);
  const totalUnitsKwh = round2(totalRawKwh);
  const totalCost = round2(totalRawKwh * tariff);
  const maxDays = Math.max(1, ...parsedRows.map((r) => r.days));

  const rows: ApplianceResultRow[] = parsedRows.map((r) => ({
    id: r.id,
    name: r.name,
    wattage: r.wattage,
    quantity: r.quantity,
    hoursPerDay: r.hoursPerDay,
    days: r.days,
    unitsKwh: round2(r.unitsKwhRaw),
    cost: round2(r.unitsKwhRaw * tariff),
    sharePercent: totalRawKwh > 0 ? round2((r.unitsKwhRaw / totalRawKwh) * 100) : 0,
  }));

  return {
    ok: true,
    data: {
      tariffPerKwh: round2(tariff),
      totalUnitsKwh,
      totalCost,
      averageDailyUnits: round2(totalRawKwh / maxDays),
      rows,
    },
  };
}
