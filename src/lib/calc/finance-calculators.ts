import { parseNumber, round2 } from "./numbers";

export type FinanceCalcResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Record<string, string> };

// ---------------------------------------------------------------------------
// 1. EMI CALCULATOR
// ---------------------------------------------------------------------------

export interface EmiInput {
  principal: string | number;
  annualRate: string | number;
  tenureValue: string | number;
  tenureUnit: "years" | "months";
}

export interface AmortizationRow {
  month: number;
  openingBalance: number;
  emiPaid: number;
  extraPaid: number;
  totalPaid: number;
  principalComponent: number;
  interestComponent: number;
  closingBalance: number;
  cumulativeInterest: number;
  cumulativePrincipal: number;
}

export interface EmiOutput {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  monthlyEmi: number;
  totalInterest: number;
  totalRepayment: number;
  principalPercent: number;
  interestPercent: number;
  schedule: AmortizationRow[];
}

export function calculateEmi(input: EmiInput): FinanceCalcResult<EmiOutput> {
  const errors: Record<string, string> = {};
  const pParsed = parseNumber(input.principal);
  const rParsed = parseNumber(input.annualRate);
  const tParsed = parseNumber(input.tenureValue);

  if (pParsed.kind !== "ok" || pParsed.value <= 0) {
    errors["principal"] = "Enter a valid loan amount greater than 0.";
  } else if (pParsed.value > 1e12) {
    errors["principal"] = "Loan amount exceeds supported limit (₹1,00,000 Cr).";
  }

  if (rParsed.kind !== "ok" || rParsed.value < 0) {
    errors["annualRate"] = "Enter a valid annual interest rate (0% or higher).";
  } else if (rParsed.value > 100) {
    errors["annualRate"] = "Annual interest rate cannot exceed 100%.";
  }

  let tenureMonths = 0;
  if (tParsed.kind !== "ok" || tParsed.value <= 0) {
    errors["tenureValue"] = "Enter a loan tenure greater than 0.";
  } else {
    const rawMonths = input.tenureUnit === "years" ? tParsed.value * 12 : tParsed.value;
    tenureMonths = Math.round(rawMonths);
    if (!Number.isFinite(rawMonths) || Math.abs(rawMonths - tenureMonths) > 0.01) {
      errors["tenureValue"] =
        input.tenureUnit === "months"
          ? "Tenure in months must be a whole number."
          : "Enter tenure in years that resolves to whole months.";
    } else if (tenureMonths < 1 || tenureMonths > 600) {
      errors["tenureValue"] = "Tenure must be between 1 month and 600 months (50 years).";
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const principal = pParsed.kind === "ok" ? pParsed.value : 0;
  const annualRate = rParsed.kind === "ok" ? rParsed.value : 0;
  const monthlyRate = annualRate / 12 / 100;

  let unroundedEmi: number;
  if (monthlyRate === 0) {
    unroundedEmi = principal / tenureMonths;
  } else {
    const factor = Math.pow(1 + monthlyRate, tenureMonths);
    unroundedEmi = (principal * monthlyRate * factor) / (factor - 1);
  }
  const monthlyEmi = round2(unroundedEmi);

  const schedule: AmortizationRow[] = [];
  let balance = principal;
  let cumulativeInterest = 0;
  let cumulativePrincipal = 0;

  for (let m = 1; m <= tenureMonths; m++) {
    const opening = balance;
    const interest = round2(opening * monthlyRate);
    let principalPart: number;
    let paidThisMonth: number;

    if (m === tenureMonths) {
      principalPart = round2(opening);
      paidThisMonth = round2(principalPart + interest);
    } else {
      principalPart = round2(Math.min(opening, unroundedEmi - opening * monthlyRate));
      paidThisMonth = round2(principalPart + interest);
    }

    const closing = round2(Math.max(0, opening - principalPart));
    cumulativeInterest = round2(cumulativeInterest + interest);
    cumulativePrincipal = round2(cumulativePrincipal + principalPart);

    schedule.push({
      month: m,
      openingBalance: round2(opening),
      emiPaid: paidThisMonth,
      extraPaid: 0,
      totalPaid: paidThisMonth,
      principalComponent: principalPart,
      interestComponent: interest,
      closingBalance: closing,
      cumulativeInterest,
      cumulativePrincipal,
    });

    balance = closing;
  }

  const totalInterest = cumulativeInterest;
  const totalRepayment = round2(principal + totalInterest);
  const principalPercent = totalRepayment > 0 ? round2((principal / totalRepayment) * 100) : 100;
  const interestPercent = round2(100 - principalPercent);

  return {
    ok: true,
    data: {
      principal: round2(principal),
      annualRate,
      tenureMonths,
      monthlyEmi,
      totalInterest,
      totalRepayment,
      principalPercent,
      interestPercent,
      schedule,
    },
  };
}

export function amortizationScheduleToCsv(rows: AmortizationRow[]): string {
  const header = [
    "Month",
    "Opening Balance",
    "Regular EMI",
    "Extra Payment",
    "Total Paid",
    "Principal Paid",
    "Interest Paid",
    "Closing Balance",
  ];
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.month,
        r.openingBalance.toFixed(2),
        r.emiPaid.toFixed(2),
        r.extraPaid.toFixed(2),
        r.totalPaid.toFixed(2),
        r.principalComponent.toFixed(2),
        r.interestComponent.toFixed(2),
        r.closingBalance.toFixed(2),
      ].join(","),
    ),
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 2. LOAN AMORTIZATION CALCULATOR (WITH EXTRA PAYMENTS)
// ---------------------------------------------------------------------------

export interface LoanAmortizationInput {
  principal: string | number;
  annualRate: string | number;
  tenureValue: string | number;
  tenureUnit: "years" | "months";
  extraMonthly: string | number;
  lumpSumAmount: string | number;
  lumpSumMonth: string | number;
  elapsedMonths: string | number;
}

export interface LoanAmortizationOutput {
  principal: number;
  annualRate: number;
  baseTenureMonths: number;
  actualTenureMonths: number;
  monthsSaved: number;
  scheduledEmi: number;
  effectiveMonthlyOutflow: number;
  baseTotalInterest: number;
  actualTotalInterest: number;
  totalInterestSaved: number;
  actualTotalRepayment: number;
  elapsedMonths: number;
  outstandingPrincipalAtElapsed: number;
  interestPaidToElapsed: number;
  principalPaidToElapsed: number;
  remainingTenureMonths: number;
  schedule: AmortizationRow[];
}

export function calculateLoanAmortization(
  input: LoanAmortizationInput,
): FinanceCalcResult<LoanAmortizationOutput> {
  const baseRes = calculateEmi({
    principal: input.principal,
    annualRate: input.annualRate,
    tenureValue: input.tenureValue,
    tenureUnit: input.tenureUnit,
  });

  const errors: Record<string, string> = baseRes.ok ? {} : { ...baseRes.errors };

  const extraParsed = parseNumber(input.extraMonthly === "" ? 0 : input.extraMonthly);
  if (extraParsed.kind !== "ok" || extraParsed.value < 0) {
    errors["extraMonthly"] = "Extra monthly payment must be 0 or higher.";
  }

  const lumpParsed = parseNumber(input.lumpSumAmount === "" ? 0 : input.lumpSumAmount);
  if (lumpParsed.kind !== "ok" || lumpParsed.value < 0) {
    errors["lumpSumAmount"] = "One-time prepayment must be 0 or higher.";
  }

  const lumpMonthParsed = parseNumber(input.lumpSumMonth === "" ? 1 : input.lumpSumMonth);
  if (
    lumpMonthParsed.kind !== "ok" ||
    !Number.isInteger(lumpMonthParsed.value) ||
    lumpMonthParsed.value < 1
  ) {
    errors["lumpSumMonth"] = "Prepayment month must be a positive whole number (e.g. 12).";
  }

  const elapsedParsed = parseNumber(input.elapsedMonths === "" ? 0 : input.elapsedMonths);
  if (
    elapsedParsed.kind !== "ok" ||
    !Number.isInteger(elapsedParsed.value) ||
    elapsedParsed.value < 0
  ) {
    errors["elapsedMonths"] = "Months elapsed must be 0 or a positive whole number.";
  }

  if (Object.keys(errors).length > 0 || !baseRes.ok) {
    return { ok: false, errors };
  }

  const base = baseRes.data;
  const extraMonthly = extraParsed.kind === "ok" ? extraParsed.value : 0;
  const lumpAmount = lumpParsed.kind === "ok" ? lumpParsed.value : 0;
  const lumpMonth = lumpMonthParsed.kind === "ok" ? lumpMonthParsed.value : 1;
  const elapsedRaw = elapsedParsed.kind === "ok" ? elapsedParsed.value : 0;

  if (lumpAmount > 0 && lumpMonth > base.tenureMonths) {
    return {
      ok: false,
      errors: {
        lumpSumMonth: `Prepayment month cannot exceed the base tenure (${base.tenureMonths} months).`,
      },
    };
  }

  const monthlyRate = base.annualRate / 12 / 100;
  const scheduledEmi = base.monthlyEmi;
  const schedule: AmortizationRow[] = [];

  let balance = base.principal;
  let cumulativeInterest = 0;
  let cumulativePrincipal = 0;

  for (let m = 1; m <= base.tenureMonths && balance > 0.004; m++) {
    const opening = balance;
    const interest = round2(opening * monthlyRate);
    const scheduledPrincipal = Math.max(0, round2(scheduledEmi - interest));
    const plannedExtra = extraMonthly + (m === lumpMonth ? lumpAmount : 0);

    let principalPart: number;
    let regularEmiPaid: number;
    let actualExtraPaid: number;

    if (m === base.tenureMonths || scheduledPrincipal + plannedExtra >= opening) {
      // Pay off remaining balance cleanly
      principalPart = round2(opening);
      const totalDue = round2(opening + interest);
      if (totalDue <= scheduledEmi) {
        regularEmiPaid = totalDue;
        actualExtraPaid = 0;
      } else {
        regularEmiPaid = scheduledEmi;
        actualExtraPaid = round2(totalDue - scheduledEmi);
      }
    } else {
      regularEmiPaid = scheduledEmi;
      actualExtraPaid = round2(plannedExtra);
      principalPart = round2(scheduledPrincipal + actualExtraPaid);
    }

    const totalPaid = round2(regularEmiPaid + actualExtraPaid);
    const closing = round2(Math.max(0, opening - principalPart));
    cumulativeInterest = round2(cumulativeInterest + interest);
    cumulativePrincipal = round2(cumulativePrincipal + principalPart);

    schedule.push({
      month: m,
      openingBalance: round2(opening),
      emiPaid: regularEmiPaid,
      extraPaid: actualExtraPaid,
      totalPaid,
      principalComponent: principalPart,
      interestComponent: interest,
      closingBalance: closing,
      cumulativeInterest,
      cumulativePrincipal,
    });

    balance = closing;
  }

  const actualTenureMonths = schedule.length;
  const monthsSaved = Math.max(0, base.tenureMonths - actualTenureMonths);
  const actualTotalInterest = cumulativeInterest;
  const totalInterestSaved = round2(Math.max(0, base.totalInterest - actualTotalInterest));
  const actualTotalRepayment = round2(base.principal + actualTotalInterest);

  const clampedElapsed = Math.min(elapsedRaw, actualTenureMonths);
  const elapsedRow = clampedElapsed > 0 ? schedule[clampedElapsed - 1] : undefined;
  const outstandingPrincipalAtElapsed = elapsedRow ? elapsedRow.closingBalance : base.principal;
  const interestPaidToElapsed = elapsedRow ? elapsedRow.cumulativeInterest : 0;
  const principalPaidToElapsed = elapsedRow ? elapsedRow.cumulativePrincipal : 0;
  const remainingTenureMonths = Math.max(0, actualTenureMonths - clampedElapsed);

  return {
    ok: true,
    data: {
      principal: base.principal,
      annualRate: base.annualRate,
      baseTenureMonths: base.tenureMonths,
      actualTenureMonths,
      monthsSaved,
      scheduledEmi,
      effectiveMonthlyOutflow: round2(scheduledEmi + extraMonthly),
      baseTotalInterest: base.totalInterest,
      actualTotalInterest,
      totalInterestSaved,
      actualTotalRepayment,
      elapsedMonths: clampedElapsed,
      outstandingPrincipalAtElapsed,
      interestPaidToElapsed,
      principalPaidToElapsed,
      remainingTenureMonths,
      schedule,
    },
  };
}

// ---------------------------------------------------------------------------
// 3. SIP CALCULATOR
// ---------------------------------------------------------------------------

export interface SipInput {
  monthlyInvestment: string | number;
  annualReturnRate: string | number;
  years: string | number;
  timing?: "beginning" | "end";
}

export interface SipYearlyPoint {
  year: number;
  invested: number;
  value: number;
  returns: number;
}

export interface SipOutput {
  monthlyInvestment: number;
  annualReturnRate: number;
  years: number;
  months: number;
  timing: "beginning" | "end";
  totalInvested: number;
  estimatedReturns: number;
  futureValue: number;
  investedPercent: number;
  returnsPercent: number;
  yearlyGrowth: SipYearlyPoint[];
}

export function calculateSip(input: SipInput): FinanceCalcResult<SipOutput> {
  const errors: Record<string, string> = {};
  const mParsed = parseNumber(input.monthlyInvestment);
  const rParsed = parseNumber(input.annualReturnRate);
  const yParsed = parseNumber(input.years);

  if (mParsed.kind !== "ok" || mParsed.value <= 0) {
    errors["monthlyInvestment"] = "Enter a monthly SIP investment greater than 0.";
  } else if (mParsed.value > 1e9) {
    errors["monthlyInvestment"] = "Monthly investment exceeds supported limit.";
  }

  if (rParsed.kind !== "ok" || rParsed.value < 0) {
    errors["annualReturnRate"] = "Expected return rate must be 0% or higher.";
  } else if (rParsed.value > 50) {
    errors["annualReturnRate"] = "Enter a realistic expected annual return (0% to 50%).";
  }

  if (yParsed.kind !== "ok" || yParsed.value <= 0 || !Number.isInteger(yParsed.value)) {
    errors["years"] = "Investment period must be a positive whole number of years.";
  } else if (yParsed.value > 60) {
    errors["years"] = "Investment period cannot exceed 60 years.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const p = mParsed.kind === "ok" ? mParsed.value : 0;
  const rAnnual = rParsed.kind === "ok" ? rParsed.value : 0;
  const years = yParsed.kind === "ok" ? yParsed.value : 1;
  const timing = input.timing ?? "beginning";
  const months = years * 12;
  const i = rAnnual / 12 / 100;

  const fvForMonths = (n: number): number => {
    if (i === 0) return p * n;
    const base = p * ((Math.pow(1 + i, n) - 1) / i);
    return timing === "beginning" ? base * (1 + i) : base;
  };

  const futureValue = round2(fvForMonths(months));
  const totalInvested = round2(p * months);
  const estimatedReturns = round2(Math.max(0, futureValue - totalInvested));
  const investedPercent = futureValue > 0 ? round2((totalInvested / futureValue) * 100) : 100;
  const returnsPercent = round2(Math.max(0, 100 - investedPercent));

  const yearlyGrowth: SipYearlyPoint[] = [];
  for (let yr = 1; yr <= years; yr++) {
    const inv = round2(p * yr * 12);
    const val = round2(fvForMonths(yr * 12));
    yearlyGrowth.push({
      year: yr,
      invested: inv,
      value: val,
      returns: round2(Math.max(0, val - inv)),
    });
  }

  return {
    ok: true,
    data: {
      monthlyInvestment: round2(p),
      annualReturnRate: rAnnual,
      years,
      months,
      timing,
      totalInvested,
      estimatedReturns,
      futureValue,
      investedPercent,
      returnsPercent,
      yearlyGrowth,
    },
  };
}

// ---------------------------------------------------------------------------
// 4. FIXED DEPOSIT CALCULATOR
// ---------------------------------------------------------------------------

export type FdCompounding = "quarterly" | "monthly" | "half_yearly" | "yearly" | "simple";

export interface FdInput {
  principal: string | number;
  annualRate: string | number;
  tenureValue: string | number;
  tenureUnit: "years" | "months" | "days";
  compounding: FdCompounding;
}

export interface FdBreakdownPoint {
  periodLabel: string;
  opening: number;
  interest: number;
  closing: number;
}

export interface FdOutput {
  principal: number;
  annualRate: number;
  tenureYears: number;
  compounding: FdCompounding;
  effectiveAnnualYield: number;
  maturityAmount: number;
  interestEarned: number;
  principalPercent: number;
  interestPercent: number;
  breakdown: FdBreakdownPoint[];
}

export function calculateFixedDeposit(input: FdInput): FinanceCalcResult<FdOutput> {
  const errors: Record<string, string> = {};
  const pParsed = parseNumber(input.principal);
  const rParsed = parseNumber(input.annualRate);
  const tParsed = parseNumber(input.tenureValue);

  if (pParsed.kind !== "ok" || pParsed.value <= 0) {
    errors["principal"] = "Enter a deposit principal greater than 0.";
  } else if (pParsed.value > 1e12) {
    errors["principal"] = "Principal exceeds supported calculation range.";
  }

  if (rParsed.kind !== "ok" || rParsed.value < 0) {
    errors["annualRate"] = "Interest rate must be 0% or higher.";
  } else if (rParsed.value > 50) {
    errors["annualRate"] = "Enter an annual FD interest rate between 0% and 50%.";
  }

  if (tParsed.kind !== "ok" || tParsed.value <= 0) {
    errors["tenureValue"] = "Enter a deposit tenure greater than 0.";
  } else {
    const yrs =
      input.tenureUnit === "years"
        ? tParsed.value
        : input.tenureUnit === "months"
          ? tParsed.value / 12
          : tParsed.value / 365;
    if (yrs > 50) {
      errors["tenureValue"] = "Deposit tenure cannot exceed 50 years.";
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const principal = pParsed.kind === "ok" ? pParsed.value : 0;
  const annualRate = rParsed.kind === "ok" ? rParsed.value : 0;
  const tRaw = tParsed.kind === "ok" ? tParsed.value : 1;
  const tenureYears =
    input.tenureUnit === "years"
      ? tRaw
      : input.tenureUnit === "months"
        ? tRaw / 12
        : tRaw / 365;

  const freqMap: Record<Exclude<FdCompounding, "simple">, number> = {
    monthly: 12,
    quarterly: 4,
    half_yearly: 2,
    yearly: 1,
  };

  const amountAtYears = (t: number): number => {
    const r = annualRate / 100;
    if (r === 0) return principal;
    if (input.compounding === "simple") {
      return principal * (1 + r * t);
    }
    const n = freqMap[input.compounding];
    return principal * Math.pow(1 + r / n, n * t);
  };

  const maturityAmount = round2(amountAtYears(tenureYears));
  const interestEarned = round2(Math.max(0, maturityAmount - principal));
  const principalPercent = maturityAmount > 0 ? round2((principal / maturityAmount) * 100) : 100;
  const interestPercent = round2(Math.max(0, 100 - principalPercent));

  const r = annualRate / 100;
  const effectiveAnnualYield =
    input.compounding === "simple" || r === 0
      ? annualRate
      : round2((Math.pow(1 + r / freqMap[input.compounding], freqMap[input.compounding]) - 1) * 100);

  // Build breakdown by whole years + partial final period
  const breakdown: FdBreakdownPoint[] = [];
  const fullYears = Math.floor(tenureYears);
  let prevClose = principal;
  for (let y = 1; y <= fullYears; y++) {
    const close = round2(amountAtYears(y));
    breakdown.push({
      periodLabel: `Year ${y}`,
      opening: round2(prevClose),
      interest: round2(close - prevClose),
      closing: close,
    });
    prevClose = close;
  }
  if (tenureYears > fullYears + 1e-6 || breakdown.length === 0) {
    const close = maturityAmount;
    breakdown.push({
      periodLabel:
        fullYears === 0
          ? input.tenureUnit === "days"
            ? `${tRaw} days`
            : input.tenureUnit === "months"
              ? `${tRaw} months`
              : `${tenureYears.toFixed(2)} yrs`
          : `Final partial period`,
      opening: round2(prevClose),
      interest: round2(close - prevClose),
      closing: close,
    });
  }

  return {
    ok: true,
    data: {
      principal: round2(principal),
      annualRate,
      tenureYears: Number(tenureYears.toFixed(4)),
      compounding: input.compounding,
      effectiveAnnualYield,
      maturityAmount,
      interestEarned,
      principalPercent,
      interestPercent,
      breakdown,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. RECURRING DEPOSIT CALCULATOR
// ---------------------------------------------------------------------------

export type RdCompounding = "quarterly" | "monthly";

export interface RdInput {
  monthlyDeposit: string | number;
  annualRate: string | number;
  tenureValue: string | number;
  tenureUnit: "months" | "years";
  compounding: RdCompounding;
}

export interface RdOutput {
  monthlyDeposit: number;
  annualRate: number;
  tenureMonths: number;
  compounding: RdCompounding;
  totalDeposited: number;
  estimatedInterest: number;
  maturityAmount: number;
  depositPercent: number;
  interestPercent: number;
}

export function calculateRecurringDeposit(input: RdInput): FinanceCalcResult<RdOutput> {
  const errors: Record<string, string> = {};
  const mParsed = parseNumber(input.monthlyDeposit);
  const rParsed = parseNumber(input.annualRate);
  const tParsed = parseNumber(input.tenureValue);

  if (mParsed.kind !== "ok" || mParsed.value <= 0) {
    errors["monthlyDeposit"] = "Enter a monthly deposit greater than 0.";
  } else if (mParsed.value > 1e9) {
    errors["monthlyDeposit"] = "Monthly deposit exceeds supported range.";
  }

  if (rParsed.kind !== "ok" || rParsed.value < 0) {
    errors["annualRate"] = "Interest rate must be 0% or higher.";
  } else if (rParsed.value > 50) {
    errors["annualRate"] = "Enter an annual RD rate between 0% and 50%.";
  }

  let tenureMonths = 0;
  if (tParsed.kind !== "ok" || tParsed.value <= 0) {
    errors["tenureValue"] = "Enter a deposit tenure greater than 0.";
  } else {
    const raw = input.tenureUnit === "years" ? tParsed.value * 12 : tParsed.value;
    tenureMonths = Math.round(raw);
    if (Math.abs(raw - tenureMonths) > 0.01) {
      errors["tenureValue"] = "Tenure must resolve to a whole number of months.";
    } else if (tenureMonths < 1 || tenureMonths > 360) {
      errors["tenureValue"] = "RD tenure must be between 1 and 360 months (30 years).";
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const m = mParsed.kind === "ok" ? mParsed.value : 0;
  const rAnnual = rParsed.kind === "ok" ? rParsed.value : 0;
  const r = rAnnual / 100;

  let maturityRaw = 0;
  if (r === 0) {
    maturityRaw = m * tenureMonths;
  } else if (input.compounding === "quarterly") {
    // Standard Indian Bank Quarterly Compounded RD formula per installment:
    // Each monthly deposit k (remaining months = tenureMonths - k + 1) compounds at R/400 for (remaining/3) quarters.
    const qRate = r / 4;
    for (let rem = 1; rem <= tenureMonths; rem++) {
      maturityRaw += m * Math.pow(1 + qRate, rem / 3);
    }
  } else {
    const mRate = r / 12;
    for (let rem = 1; rem <= tenureMonths; rem++) {
      maturityRaw += m * Math.pow(1 + mRate, rem);
    }
  }

  const totalDeposited = round2(m * tenureMonths);
  const maturityAmount = round2(maturityRaw);
  const estimatedInterest = round2(Math.max(0, maturityAmount - totalDeposited));
  const depositPercent = maturityAmount > 0 ? round2((totalDeposited / maturityAmount) * 100) : 100;
  const interestPercent = round2(Math.max(0, 100 - depositPercent));

  return {
    ok: true,
    data: {
      monthlyDeposit: round2(m),
      annualRate: rAnnual,
      tenureMonths,
      compounding: input.compounding,
      totalDeposited,
      estimatedInterest,
      maturityAmount,
      depositPercent,
      interestPercent,
    },
  };
}
