import { daysInMonth, dayNumberToIso, parseIsoDate, parseNumber, round2 } from "./numbers";

/** Periods are "YYYY-MM". A financial year "2024" means Apr 2024 – Mar 2025. */
export function periodsForFY(fyStartYear: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12) + 1;
    const y = i < 9 ? fyStartYear : fyStartYear + 1;
    out.push(`${y}-${String(m).padStart(2, "0")}`);
  }
  return out;
}

export function periodLabel(p: string): string {
  const [y, m] = p.split("-").map(Number);
  const d = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, 1));
  return d.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}

/**
 * Default due date for a tax period: the given day of the following month.
 * If the day does not exist in that month (e.g. 31 in a 30-day month), the last day is used.
 */
export function defaultDueDate(period: string, dueDay: number): string {
  const [y, m] = period.split("-").map(Number);
  let ny = y ?? 2000;
  let nm = (m ?? 1) + 1;
  if (nm === 13) { nm = 1; ny += 1; }
  const day = Math.min(Math.max(1, Math.floor(dueDay)), daysInMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export interface GstFyMeta {
  fyStartYear: number;
  label: string;
  isHistorical: boolean;
  classificationLabel: string;
  advisoryNote: string;
}

/**
 * Distinguishes historical GST financial years from current/recent years without
 * fabricating statutory extension notifications. Current reference year is FY 2025-26+.
 */
export function getGstFyMeta(fyStartYear: number): GstFyMeta {
  const label = `FY ${fyStartYear}-${String(fyStartYear + 1).slice(2)}`;
  const isHistorical = fyStartYear <= 2024;
  if (fyStartYear === 2017) {
    return {
      fyStartYear,
      label,
      isHistorical: true,
      classificationLabel: "Historical FY (GST rollout year · Jul 2017–Mar 2018)",
      advisoryNote:
        "GST launched on 1 July 2017; Apr–Jun 2017 rows are pre-GST. Historical CBIC staggered due-date extensions, Sec 50(1) net-cash proviso, and Sec 50(3) 18% retrospective rate may apply — override individual due dates below.",
    };
  }
  if (isHistorical) {
    return {
      fyStartYear,
      label,
      isHistorical: true,
      classificationLabel: "Historical Financial Year",
      advisoryNote:
        "Historical periods (including COVID-19/amnesty/portal-outage waivers in 2019–21) often carried notified due-date extensions or conditional interest waivers. Enter the notified date in the Due Date Schedule below.",
    };
  }
  return {
    fyStartYear,
    label,
    isHistorical: false,
    classificationLabel: "Current / Active Financial Year",
    advisoryNote:
      "Uses standard 20th / 22nd / 24th following-month return due dates unless overridden for an individual month in the schedule.",
  };
}

export const GST_RETURN_SCHEMES = [
  { id: "monthly_20", label: "GSTR-3B Monthly (20th)", dueDay: 20 },
  { id: "qrmp_22", label: "QRMP Category X States (22nd)", dueDay: 22 },
  { id: "qrmp_24", label: "QRMP Category Y States (24th)", dueDay: 24 },
  { id: "custom", label: "Custom Due Day", dueDay: null },
] as const;

export type InterestType = "delayed" | "itc";

export interface InterestEntryInput {
  id: string;
  period: string;
  type: InterestType;
  amount: number;
  /** Date tax was paid (delayed) or ITC was reversed/paid back (itc). */
  endDate: string;
  /** Start of the interest period: the due date for delayed payment, or date of utilisation for ITC. */
  startDate: string;
  startSource: "schedule" | "override";
}

export interface InterestSettings {
  ratePayment: number;
  rateItc: number;
  dayBasis: 365 | 366;
}

export interface InterestWorking {
  entry: InterestEntryInput;
  rate: number;
  days: number;
  interestExact: number;
  interest: number;
  formula: string;
  note: string;
}

/**
 * Days of delay = end date − start date. Interest runs from the day after the due date
 * up to and including the payment date, which is the same count.
 * Example: due 20 May, paid 21 May => 1 day.
 */
export function daysOfDelay(startIso: string, endIso: string): number | null {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (s === null || e === null) return null;
  return Math.max(0, e - s);
}

export function computeInterest(entry: InterestEntryInput, settings: InterestSettings): InterestWorking {
  const rate = entry.type === "delayed" ? settings.ratePayment : settings.rateItc;
  const days = daysOfDelay(entry.startDate, entry.endDate) ?? 0;
  const interestExact = (entry.amount * rate * days) / (100 * settings.dayBasis);
  const interest = round2(interestExact);
  const s = parseIsoDate(entry.startDate);
  const from = s === null ? entry.startDate : dayNumberToIso(s + 1);
  const amt = entry.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const formula = `₹${amt} × ${rate}% × ${days} ÷ ${settings.dayBasis} = ₹${interest.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const note = days === 0
    ? "Paid on or before the start date — no interest."
    : `Interest for ${days} day${days === 1 ? "" : "s"}, from ${from} to ${entry.endDate} (both inclusive).`;
  return { entry, rate, days, interestExact, interest, formula, note };
}

export interface EntryValidation {
  errors: Partial<Record<"amount" | "endDate" | "startDate", string>>;
}

export function validateEntry(fields: { amount: string; endDate: string; startDate: string }): EntryValidation & { amount?: number } {
  const errors: EntryValidation["errors"] = {};
  let amount: number | undefined;
  const p = parseNumber(fields.amount);
  if (p.kind === "blank") errors.amount = "Enter the tax amount.";
  else if (p.kind === "invalid") errors.amount = "Enter a valid number.";
  else if (p.value < 0) errors.amount = "Amount cannot be negative.";
  else if (p.value === 0) errors.amount = "Amount must be more than zero.";
  else amount = p.value;
  if (fields.endDate === "") errors.endDate = "Enter the payment / reversal date.";
  else if (parseIsoDate(fields.endDate) === null) errors.endDate = "Enter a real date (YYYY-MM-DD).";
  if (parseIsoDate(fields.startDate) === null) errors.startDate = "Enter a real date (YYYY-MM-DD).";
  if (!errors.endDate && !errors.startDate) {
    const s = parseIsoDate(fields.startDate)!;
    const e = parseIsoDate(fields.endDate)!;
    if (e < s) errors.endDate = "This date is before the start date; no interest would arise. Check the dates.";
  }
  return amount === undefined ? { errors } : { errors, amount };
}

export function validateRate(raw: string): string | null {
  if (raw.trim() === "") return "Enter a rate.";
  const n = Number(raw);
  if (!Number.isFinite(n)) return "Enter a number.";
  if (n < 0) return "Rate cannot be negative.";
  if (n > 100) return "Rate looks too high.";
  return null;
}
