import { dayNumberToIso, daysInMonth, isLeapYear, parseIsoDate, round2 } from "./numbers";

export type DateCalcResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: Record<string, string> };

function splitIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const n = parseIsoDate(iso);
  if (n === null) return null;
  const parts = iso.trim().split("-");
  return {
    year: Number(parts[0]),
    month: Number(parts[1]),
    day: Number(parts[2]),
  };
}

/** Computes exact calendar difference (years, months, days) where fromDay <= toDay. */
export function computeCalendarYmdDiff(
  fromIso: string,
  toIso: string,
): { years: number; months: number; days: number } {
  const start = splitIsoParts(fromIso)!;
  const end = splitIsoParts(toIso)!;

  let years = end.year - start.year;
  let months = end.month - start.month;
  let days = end.day - start.day;

  if (days < 0) {
    months -= 1;
    // Days in the month immediately preceding end.month in end.year
    const prevMonth = end.month === 1 ? 12 : end.month - 1;
    const prevMonthYear = end.month === 1 ? end.year - 1 : end.year;
    days += daysInMonth(prevMonthYear, prevMonth);
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return { years, months, days };
}

// ---------------------------------------------------------------------------
// 10. AGE CALCULATOR
// ---------------------------------------------------------------------------

export interface AgeCalcInput {
  birthDate: string;
  asOfDate: string;
}

export interface AgeCalcOutput {
  years: number;
  months: number;
  days: number;
  totalDaysLived: number;
  totalWeeks: number;
  remainingDaysAfterWeeks: number;
  totalMonthsApprox: number;
  nextBirthdayIso: string;
  daysUntilNextBirthday: number;
  nextAgeTurning: number;
  bornOnFeb29: boolean;
  feb29Note: string | null;
}

export function calculateAge(input: AgeCalcInput): DateCalcResult<AgeCalcOutput> {
  const errors: Record<string, string> = {};
  const dobNum = parseIsoDate(input.birthDate);
  const asOfNum = parseIsoDate(input.asOfDate);

  if (dobNum === null) {
    errors["birthDate"] = "Enter a valid calendar date of birth.";
  }
  if (asOfNum === null) {
    errors["asOfDate"] = "Enter a valid calendar calculation date.";
  }
  if (dobNum !== null && asOfNum !== null && dobNum > asOfNum) {
    errors["asOfDate"] = "Calculation date cannot be earlier than the date of birth.";
  }

  if (Object.keys(errors).length > 0 || dobNum === null || asOfNum === null) {
    return { ok: false, errors };
  }

  const dob = splitIsoParts(input.birthDate)!;
  const asOf = splitIsoParts(input.asOfDate)!;
  const ymd = computeCalendarYmdDiff(input.birthDate, input.asOfDate);

  const totalDaysLived = Math.round(asOfNum - dobNum);
  const totalWeeks = Math.floor(totalDaysLived / 7);
  const remainingDaysAfterWeeks = totalDaysLived % 7;
  const totalMonthsApprox = ymd.years * 12 + ymd.months;

  // Compute next birthday occurrence (if Feb 29 in non-leap year, observe Mar 1 unless target year is leap)
  const bornOnFeb29 = dob.month === 2 && dob.day === 29;
  const candidateDayForYear = (yr: number): number => {
    if (!bornOnFeb29) return dob.day;
    return isLeapYear(yr) ? 29 : 28;
  };

  let nextYear = asOf.year;
  let nextDay = candidateDayForYear(nextYear);
  let nextBdayIso = `${String(nextYear).padStart(4, "0")}-${String(dob.month).padStart(2, "0")}-${String(nextDay).padStart(2, "0")}`;
  let nextBdayNum = parseIsoDate(nextBdayIso)!;

  if (nextBdayNum <= asOfNum) {
    nextYear += 1;
    nextDay = candidateDayForYear(nextYear);
    nextBdayIso = `${String(nextYear).padStart(4, "0")}-${String(dob.month).padStart(2, "0")}-${String(nextDay).padStart(2, "0")}`;
    nextBdayNum = parseIsoDate(nextBdayIso)!;
  }

  const daysUntilNextBirthday = Math.round(nextBdayNum - asOfNum);
  const nextAgeTurning = nextYear - dob.year;
  const feb29Note = bornOnFeb29
    ? `Born on Feb 29: non-leap years use Feb 28 for annual countdown (${nextYear} ${isLeapYear(nextYear) ? "is a leap year — Feb 29" : "is not a leap year"}).`
    : null;

  return {
    ok: true,
    data: {
      years: ymd.years,
      months: ymd.months,
      days: ymd.days,
      totalDaysLived,
      totalWeeks,
      remainingDaysAfterWeeks,
      totalMonthsApprox,
      nextBirthdayIso: nextBdayIso,
      daysUntilNextBirthday,
      nextAgeTurning,
      bornOnFeb29,
      feb29Note,
    },
  };
}

// ---------------------------------------------------------------------------
// 11. DATE DIFFERENCE CALCULATOR
// ---------------------------------------------------------------------------

export interface DateDifferenceInput {
  startDate: string;
  endDate: string;
  inclusiveEndDate?: boolean;
  /** 0 = Sunday .. 6 = Saturday */
  weekendDays?: number[];
  /** Raw text of YYYY-MM-DD holiday dates separated by commas, spaces, or newlines */
  holidaysText?: string;
}

export interface DateDifferenceOutput {
  startDate: string;
  endDate: string;
  totalDays: number;
  weeks: number;
  remainingDays: number;
  calendarYears: number;
  calendarMonths: number;
  calendarDays: number;
  workingDays: number;
  weekendDaysCount: number;
  excludedHolidaysCount: number;
  inclusiveEndDate: boolean;
}

export function calculateDateDifference(
  input: DateDifferenceInput,
): DateCalcResult<DateDifferenceOutput> {
  const errors: Record<string, string> = {};
  const startNum = parseIsoDate(input.startDate);
  const endNum = parseIsoDate(input.endDate);

  if (startNum === null) errors["startDate"] = "Enter a valid start date.";
  if (endNum === null) errors["endDate"] = "Enter a valid end date.";

  if (startNum !== null && endNum !== null && endNum < startNum) {
    errors["endDate"] = "End date cannot be earlier than start date.";
  }

  // Parse holidays
  const holidaySet = new Set<number>();
  const invalidHolidays: string[] = [];
  if (input.holidaysText && input.holidaysText.trim() !== "") {
    const tokens = input.holidaysText
      .split(/[\s,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    for (const tok of tokens) {
      const hn = parseIsoDate(tok);
      if (hn === null) invalidHolidays.push(tok);
      else holidaySet.add(hn);
    }
    if (invalidHolidays.length > 0) {
      errors["holidaysText"] = `Invalid holiday date(s): ${invalidHolidays.slice(0, 3).join(", ")}. Use YYYY-MM-DD.`;
    }
  }

  if (Object.keys(errors).length > 0 || startNum === null || endNum === null) {
    return { ok: false, errors };
  }

  const inclusive = Boolean(input.inclusiveEndDate);
  const weekendSet = new Set(input.weekendDays ?? [0, 6]);
  const rawSpan = Math.round(endNum - startNum);
  const totalDays = inclusive ? rawSpan + 1 : rawSpan;
  const weeks = Math.floor(totalDays / 7);
  const remainingDays = totalDays % 7;

  // For calendar breakdown, use exclusive difference or +1 day if inclusive
  const endForYmd = inclusive ? dayNumberToIso(endNum + 1) : input.endDate;
  const ymd = computeCalendarYmdDiff(input.startDate, endForYmd);

  // Working days loop: check [startNum, inclusive ? endNum : endNum - 1]
  // Guard huge spans (> 400 years = ~146,000 days)
  const loopEnd = inclusive ? endNum : endNum - 1;
  let workingDays = 0;
  let weekendDaysCount = 0;
  let excludedHolidaysCount = 0;

  if (loopEnd - startNum <= 150_000) {
    for (let d = startNum; d <= loopEnd; d++) {
      const dow = new Date(d * 86_400_000).getUTCDay();
      if (weekendSet.has(dow)) {
        weekendDaysCount++;
      } else if (holidaySet.has(d)) {
        excludedHolidaysCount++;
      } else {
        workingDays++;
      }
    }
  }

  return {
    ok: true,
    data: {
      startDate: input.startDate,
      endDate: input.endDate,
      totalDays,
      weeks,
      remainingDays,
      calendarYears: ymd.years,
      calendarMonths: ymd.months,
      calendarDays: ymd.days,
      workingDays,
      weekendDaysCount,
      excludedHolidaysCount,
      inclusiveEndDate: inclusive,
    },
  };
}

// ---------------------------------------------------------------------------
// 12. TIME DURATION CALCULATOR (MULTI-DAY + OVERNIGHT SHIFTS)
// ---------------------------------------------------------------------------

export interface TimeDurationInput {
  mode: "shift" | "datetime";
  startDate?: string;
  endDate?: string;
  startTime: string; // HH:MM or HH:MM:SS
  endTime: string;
  breakMinutes?: string | number;
  assumeOvernightIfEarlier?: boolean;
}

export interface TimeDurationOutput {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalHoursDecimal: number;
  totalMinutes: number;
  totalSeconds: number;
  grossSeconds: number;
  breakMinutesApplied: number;
  crossedMidnight: boolean;
  formattedSummary: string;
}

function parseTimeToSeconds(timeStr: string): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = m[3] ? Number(m[3]) : 0;
  if (h < 0 || h > 23 || min < 0 || min > 59 || s < 0 || s > 59) return null;
  return h * 3600 + min * 60 + s;
}

export function calculateTimeDuration(
  input: TimeDurationInput,
): DateCalcResult<TimeDurationOutput> {
  const errors: Record<string, string> = {};
  const startSec = parseTimeToSeconds(input.startTime);
  const endSec = parseTimeToSeconds(input.endTime);

  if (startSec === null) errors["startTime"] = "Enter a valid start time (HH:MM).";
  if (endSec === null) errors["endTime"] = "Enter a valid end time (HH:MM).";

  const breakVal =
    input.breakMinutes === undefined || String(input.breakMinutes).trim() === ""
      ? 0
      : Number(input.breakMinutes);
  if (!Number.isFinite(breakVal) || breakVal < 0 || breakVal > 24 * 60) {
    errors["breakMinutes"] = "Break duration must be between 0 and 1,440 minutes.";
  }

  let startEpochSec = 0;
  let endEpochSec = 0;
  let crossedMidnight = false;

  if (input.mode === "datetime") {
    const sd = parseIsoDate(input.startDate);
    const ed = parseIsoDate(input.endDate);
    if (sd === null) errors["startDate"] = "Enter a valid start date.";
    if (ed === null) errors["endDate"] = "Enter a valid end date.";

    if (sd !== null && ed !== null && startSec !== null && endSec !== null) {
      startEpochSec = sd * 86400 + startSec;
      endEpochSec = ed * 86400 + endSec;
      if (endEpochSec < startEpochSec) {
        errors["endTime"] = "End date & time cannot be earlier than start date & time.";
      }
      crossedMidnight = ed > sd;
    }
  } else if (startSec !== null && endSec !== null) {
    startEpochSec = startSec;
    if (endSec < startSec && (input.assumeOvernightIfEarlier ?? true)) {
      endEpochSec = endSec + 86400;
      crossedMidnight = true;
    } else if (endSec < startSec) {
      errors["endTime"] = "End time is earlier than start time. Enable overnight shift handling.";
    } else {
      endEpochSec = endSec;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const grossSeconds = endEpochSec - startEpochSec;
  const breakSec = Math.round(breakVal * 60);
  if (breakSec > grossSeconds) {
    return {
      ok: false,
      errors: {
        breakMinutes: "Break duration cannot exceed the total shift duration.",
      },
    };
  }

  const netSeconds = grossSeconds - breakSec;
  const days = Math.floor(netSeconds / 86400);
  const remAfterDays = netSeconds % 86400;
  const hours = Math.floor(remAfterDays / 3600);
  const remAfterHours = remAfterDays % 3600;
  const minutes = Math.floor(remAfterHours / 60);
  const seconds = remAfterHours % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  parts.push(`${hours}h`, `${minutes}m`);
  if (seconds > 0) parts.push(`${seconds}s`);

  return {
    ok: true,
    data: {
      days,
      hours,
      minutes,
      seconds,
      totalHoursDecimal: round2(netSeconds / 3600),
      totalMinutes: round2(netSeconds / 60),
      totalSeconds: netSeconds,
      grossSeconds,
      breakMinutesApplied: round2(breakVal),
      crossedMidnight,
      formattedSummary: parts.join(" "),
    },
  };
}
