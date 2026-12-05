// Shared number and date parsing used by every tool. Pure functions, no browser APIs.

export type ParsedNumber =
  | { kind: "blank" }
  | { kind: "ok"; value: number }
  | { kind: "invalid"; raw: string };

/**
 * Parses user-typed or spreadsheet numbers: "1,00,000", "₹ 2,500.50", "(500)" => -500,
 * "-1,200", "1200 Dr" is NOT accepted (ambiguous). Blank / whitespace => blank.
 */
export function parseNumber(input: unknown): ParsedNumber {
  if (input === null || input === undefined) return { kind: "blank" };
  if (typeof input === "number") {
    return Number.isFinite(input) ? { kind: "ok", value: input } : { kind: "invalid", raw: String(input) };
  }
  const raw = String(input);
  let s = raw.trim();
  if (s === "") return { kind: "blank" };
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/₹|rs\.?|inr/gi, "").replace(/[\s,]/g, "");
  if (s.startsWith("-")) {
    if (negative) return { kind: "invalid", raw };
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return { kind: "invalid", raw };
  const v = Number(s);
  if (!Number.isFinite(v)) return { kind: "invalid", raw };
  return { kind: "ok", value: negative ? -v : v };
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Validates a YYYY-MM-DD calendar date (rejects 2024-02-30, 2023-02-29, etc). Returns day number (UTC days since epoch). */
export function parseIsoDate(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = ISO.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return null;
  if (d > daysInMonth(y, mo)) return null;
  return Date.UTC(y, mo - 1, d) / 86_400_000;
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function dayNumberToIso(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

export function formatIsoForDisplay(iso: string): string {
  const n = parseIsoDate(iso);
  if (n === null) return iso;
  const d = new Date(n * 86_400_000);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function formatINR(v: number, decimals = 2): string {
  return v.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Round half away from zero to 2 decimals, avoiding binary drift (1.005 -> 1.01). */
export function round2(v: number): number {
  const sign = v < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(v) * 100 + 1e-9)) / 100;
}

/**
 * Formats a JS Date (such as one produced by SheetJS cellDates: true in local time)
 * as YYYY-MM-DD using local calendar components to avoid UTC midnight day-shifts.
 */
export function dateToIsoLocal(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

