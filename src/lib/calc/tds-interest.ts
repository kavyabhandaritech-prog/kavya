import { daysInMonth, parseIsoDate, parseNumber, round2 } from "./numbers";

export type MonthCountMethod = "traces" | "anniversary";

export interface TdsInterestEntry {
  id: string;
  section: string;
  tdsAmount: number;
  deductibleDate: string;
  deductionDate: string;
  dueDate: string;
  paymentDate: string;
  monthMethod: MonthCountMethod;
}

export interface TdsInterestWorking {
  entry: TdsInterestEntry;
  lateDeductionMonths: number;
  lateDeductionInterest: number;
  latePaymentMonths: number;
  latePaymentInterest: number;
  totalInterest: number;
  note: string;
}

/**
 * Default TDS deposit due date under Rule 30 (non-government deductors):
 * - For deductions in March: 30th April of the same year
 * - For April–February: 7th of the following month
 */
export function defaultTdsDueDate(deductionIso: string): string | null {
  if (parseIsoDate(deductionIso) === null) return null;
  const [yStr, mStr] = deductionIso.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (m === 3) return `${y}-04-30`;
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-07`;
}

/**
 * Counts "month or part of a month" for Sec 201(1A):
 * - "traces": Calendar-month method used by TRACES (every calendar month touched from start to end inclusive).
 * - "anniversary": Exact completed calendar months + 1 if extra days exist.
 */
export function countTdsMonths(startIso: string, endIso: string, method: MonthCountMethod): number {
  const sDay = parseIsoDate(startIso);
  const eDay = parseIsoDate(endIso);
  if (sDay === null || eDay === null || eDay <= sDay) return 0;

  const [sy, sm, sd] = startIso.split("-").map(Number) as [number, number, number];
  const [ey, em, ed] = endIso.split("-").map(Number) as [number, number, number];

  if (method === "traces") {
    return Math.max(1, (ey - sy) * 12 + (em - sm) + 1);
  }

  // Anniversary method: 15 May to 14 June = 1 month; 15 May to 15 June = 1 month; 15 May to 16 June = 2 months
  let wholeMonths = (ey - sy) * 12 + (em - sm);
  const clampedStartDay = Math.min(sd, daysInMonth(ey, em));
  if (ed < clampedStartDay) {
    wholeMonths -= 1;
    // Partial month remains
    return Math.max(1, wholeMonths + 1);
  }
  if (ed > clampedStartDay) {
    return Math.max(1, wholeMonths + 1);
  }
  return Math.max(1, wholeMonths);
}

export function computeTdsInterest(entry: TdsInterestEntry): TdsInterestWorking {
  const dedblDay = parseIsoDate(entry.deductibleDate);
  const dedDay = parseIsoDate(entry.deductionDate);
  const dueDay = parseIsoDate(entry.dueDate);
  const payDay = parseIsoDate(entry.paymentDate);

  let lateDeductionMonths = 0;
  if (dedblDay !== null && dedDay !== null && dedDay > dedblDay) {
    lateDeductionMonths = countTdsMonths(entry.deductibleDate, entry.deductionDate, entry.monthMethod);
  }
  const lateDeductionInterest = round2((entry.tdsAmount * 1 * lateDeductionMonths) / 100);

  let latePaymentMonths = 0;
  if (dedDay !== null && dueDay !== null && payDay !== null && payDay > dueDay) {
    // Under Sec 201(1A)(ii), once delayed beyond due date, interest runs from date of deduction to date of payment
    latePaymentMonths = countTdsMonths(entry.deductionDate, entry.paymentDate, entry.monthMethod);
  }
  const latePaymentInterest = round2((entry.tdsAmount * 1.5 * latePaymentMonths) / 100);

  const totalInterest = round2(lateDeductionInterest + latePaymentInterest);
  const notes: string[] = [];
  if (lateDeductionMonths > 0) {
    notes.push(`Sec 201(1A)(i): ${lateDeductionMonths} mo × 1% = ₹${lateDeductionInterest.toFixed(2)}`);
  }
  if (latePaymentMonths > 0) {
    notes.push(`Sec 201(1A)(ii): ${latePaymentMonths} mo × 1.5% = ₹${latePaymentInterest.toFixed(2)}`);
  }
  if (notes.length === 0) {
    notes.push("Deducted and deposited on time — no Section 201(1A) interest.");
  }

  return {
    entry,
    lateDeductionMonths,
    lateDeductionInterest,
    latePaymentMonths,
    latePaymentInterest,
    totalInterest,
    note: notes.join(" | "),
  };
}

export function validateTdsEntry(fields: {
  tdsAmount: string;
  deductibleDate: string;
  deductionDate: string;
  dueDate: string;
  paymentDate: string;
}): {
  tdsAmount?: number;
  errors: Partial<Record<"tdsAmount" | "deductibleDate" | "deductionDate" | "dueDate" | "paymentDate", string>>;
} {
  const errors: Partial<Record<"tdsAmount" | "deductibleDate" | "deductionDate" | "dueDate" | "paymentDate", string>> =
    {};
  let tdsAmount: number | undefined;

  const p = parseNumber(fields.tdsAmount);
  if (p.kind === "blank") errors.tdsAmount = "Enter the TDS amount.";
  else if (p.kind === "invalid") errors.tdsAmount = "Enter a valid number.";
  else if (p.value <= 0) errors.tdsAmount = "TDS amount must be greater than zero.";
  else tdsAmount = p.value;

  const d1 = parseIsoDate(fields.deductibleDate);
  const d2 = parseIsoDate(fields.deductionDate);
  const d3 = parseIsoDate(fields.dueDate);
  const d4 = parseIsoDate(fields.paymentDate);

  if (d1 === null) errors.deductibleDate = "Enter a valid date (YYYY-MM-DD).";
  if (d2 === null) errors.deductionDate = "Enter a valid date (YYYY-MM-DD).";
  if (d3 === null) errors.dueDate = "Enter a valid due date (YYYY-MM-DD).";
  if (d4 === null) errors.paymentDate = "Enter a valid payment date (YYYY-MM-DD).";

  if (d1 !== null && d2 !== null && d2 < d1) {
    errors.deductionDate = "Actual deduction date cannot be earlier than deductible date.";
  }
  if (d2 !== null && d4 !== null && d4 < d2) {
    errors.paymentDate = "Payment date cannot be earlier than deduction date.";
  }

  return tdsAmount === undefined ? { errors } : { errors, tdsAmount };
}

export type TdsQuarter = "Q1" | "Q2" | "Q3" | "Q4";

export function defaultReturnDueDate(fyStartYear: number, quarter: TdsQuarter): string {
  switch (quarter) {
    case "Q1":
      return `${fyStartYear}-07-31`;
    case "Q2":
      return `${fyStartYear}-10-31`;
    case "Q3":
      return `${fyStartYear + 1}-01-31`;
    case "Q4":
      return `${fyStartYear + 1}-05-31`;
  }
}

export interface LateFee234EResult {
  delayDays: number;
  uncappedFee: number;
  lateFee234E: number;
  cappedByTds: boolean;
  beyondOneYear271HRisk: boolean;
}

export function computeLateFee234E(
  totalTdsInReturn: number,
  dueDateIso: string,
  filingDateIso: string,
): LateFee234EResult | null {
  const due = parseIsoDate(dueDateIso);
  const filed = parseIsoDate(filingDateIso);
  if (due === null || filed === null || !Number.isFinite(totalTdsInReturn) || totalTdsInReturn < 0) return null;
  const delayDays = Math.max(0, filed - due);
  const uncappedFee = delayDays * 200;
  const lateFee234E = round2(Math.min(uncappedFee, totalTdsInReturn));
  return {
    delayDays,
    uncappedFee,
    lateFee234E,
    cappedByTds: uncappedFee > totalTdsInReturn,
    beyondOneYear271HRisk: delayDays > 365,
  };
}

export const SAMPLE_TDS_201_ENTRIES: Omit<TdsInterestEntry, "id" | "monthMethod">[] = [
  {
    section: "194J (Professional / Technical)",
    tdsAmount: 25_000,
    deductibleDate: "2024-05-10",
    deductionDate: "2024-06-05",
    dueDate: "2024-07-07",
    paymentDate: "2024-07-18",
  },
  {
    section: "194C (Contractor)",
    tdsAmount: 15_000,
    deductibleDate: "2024-05-15",
    deductionDate: "2024-05-15",
    dueDate: "2024-06-07",
    paymentDate: "2024-06-18",
  },
];

export const SAMPLE_TDS_234E = {
  fyStart: 2024,
  quarter: "Q1" as TdsQuarter,
  returnTdsTotal: "45000",
  returnDue: "2024-07-31",
  filingDate: "2024-08-20",
};

