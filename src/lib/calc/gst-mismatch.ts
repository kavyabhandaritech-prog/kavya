// GSTR-1 vs GSTR-3B mismatch checker. Pure functions, no browser APIs.
// Reads any sheet with a header row holding "Taxable value" and tax columns
// (IGST / CGST / SGST / Cess, or a Rate column), sums by tax period, and compares.
import {
  cellToNumber,
  normalizeLabel,
  type Cell,
  type Grid,
  type WorkbookGrids,
} from "./finance-checker";
import { round2 } from "./numbers";
import type { StyledSheet } from "@/lib/xlsx-styled";

export const GST_HEADS = ["taxable", "igst", "cgst", "sgst", "cess"] as const;
export type GstHead = (typeof GST_HEADS)[number];
export type GstTotals = Record<GstHead, number>;

export const HEAD_LABELS: Record<GstHead | "tax", string> = {
  taxable: "Taxable value",
  igst: "IGST",
  cgst: "CGST",
  sgst: "SGST/UTGST",
  cess: "Cess",
  tax: "Total output tax",
};

export const DEFAULT_TOLERANCE = 10;

const zero = (): GstTotals => ({ taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0 });

interface Columns {
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  rate: number;
  period: number;
  noteType: number;
  label: number;
}

function headerColumns(row: Cell[]): Columns | null {
  const c: Columns = {
    taxable: -1,
    igst: -1,
    cgst: -1,
    sgst: -1,
    cess: -1,
    rate: -1,
    period: -1,
    noteType: -1,
    label: -1,
  };
  row.forEach((cell, i) => {
    const h = normalizeLabel(cell ?? "");
    if (!h) return;
    const set = (k: keyof Columns) => {
      if (c[k] < 0) c[k] = i;
    };
    if (/taxable/.test(h)) set("taxable");
    else if (/^igst|integrated/.test(h)) set("igst");
    else if (/^cgst|central/.test(h)) set("cgst");
    else if (/^sgst|^utgst|state|ut tax/.test(h)) set("sgst");
    else if (/cess/.test(h)) set("cess");
    else if (/^rate|tax rate/.test(h)) set("rate");
    else if (/period|month/.test(h)) set("period");
    else if (/note type|document type|doc type/.test(h)) set("noteType");
    else if (/nature|particular|description|details|table/.test(h)) set("label");
  });
  const hasTax = c.igst >= 0 || c.cgst >= 0 || c.sgst >= 0 || c.rate >= 0;
  return c.taxable >= 0 && hasTax ? c : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Normalise a period cell to YYYY-MM: "2024-04-30", "Apr-24", "April 2024", "042024", "04/2024". */
export function normalizePeriod(v: Cell | undefined): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  let m = /^(\d{4})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}`;
  m = /^(\d{2})[/-]?(\d{4})$/.exec(s);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${m[1]}`;
  m = /^([a-z]{3})[a-z]*[\s'-]*(\d{2}|\d{4})$/.exec(s);
  if (m) {
    const mi = MONTHS.indexOf(m[1]!);
    if (mi >= 0) {
      const y = m[2]!.length === 2 ? `20${m[2]}` : m[2]!;
      return `${y}-${String(mi + 1).padStart(2, "0")}`;
    }
  }
  return null;
}

// GSTR-3B table 3.1 rows that carry output tax on outward supplies.
const OUTWARD_3B = /outward taxable|zero rated|3 1 a|3 1 b|31a|31b/;
const NOT_OUTWARD = /nil rated|exempt|non gst|inward|reverse charge|itc|input/;

export interface ReturnSummary {
  byPeriod: Map<string, GstTotals>;
  sheetsUsed: string[];
  warnings: string[];
}

/**
 * Sum a return export by period. Credit-note sheets (cdnr/cdnur) and rows with note type "C" are subtracted.
 * For GSTR-3B, rows labelled as table 3.1 are filtered to outward taxable / zero-rated supplies.
 */
export function summarizeReturn(book: WorkbookGrids, kind: "GSTR-1" | "GSTR-3B"): ReturnSummary {
  const byPeriod = new Map<string, GstTotals>();
  const sheetsUsed: string[] = [];
  const warnings: string[] = [];
  let usedRate = false;
  for (const { name, grid } of book) {
    const sheetLower = name.toLowerCase();
    if (/help|readme|instruction|summary of|hsn|docs?$|^doc/.test(sheetLower) && kind === "GSTR-1")
      continue;
    const hi = findHeader(grid);
    if (hi < 0) continue;
    const cols = headerColumns(grid[hi]!)!;
    const creditSheet = /cdn|credit/.test(sheetLower);
    let used = false;
    for (let r = hi + 1; r < grid.length; r++) {
      const row = grid[r] ?? [];
      const text = normalizeLabel(row.filter((c) => typeof c === "string").join(" "));
      if (/^(grand )?total\b|\btotal$/.test(text)) continue;
      const taxable = cellToNumber(row[cols.taxable]);
      if (taxable === null) continue;
      if (kind === "GSTR-3B" && text) {
        const label = cols.label >= 0 ? normalizeLabel(row[cols.label] ?? "") : text;
        if (NOT_OUTWARD.test(label) && !OUTWARD_3B.test(label)) continue;
      }
      const num = (i: number) => (i >= 0 ? (cellToNumber(row[i]) ?? 0) : 0);
      const t: GstTotals = {
        taxable,
        igst: num(cols.igst),
        cgst: num(cols.cgst),
        sgst: num(cols.sgst),
        cess: num(cols.cess),
      };
      if (cols.igst < 0 && cols.cgst < 0 && cols.sgst < 0 && cols.rate >= 0) {
        // Offline-tool sheets carry only Rate: take tax as IGST-equivalent (head split unknown).
        t.igst = (taxable * num(cols.rate)) / 100;
        usedRate = true;
      }
      const noteC = cols.noteType >= 0 && /^c/i.test(String(row[cols.noteType] ?? "").trim());
      const sign = creditSheet || noteC ? -1 : 1;
      const period = (cols.period >= 0 && normalizePeriod(row[cols.period])) || "All";
      const acc = byPeriod.get(period) ?? zero();
      for (const h of GST_HEADS) acc[h] += sign * t[h];
      byPeriod.set(period, acc);
      used = true;
    }
    if (used) sheetsUsed.push(name);
  }
  if (!sheetsUsed.length)
    warnings.push(
      `${kind}: no sheet with a "Taxable value" column and IGST/CGST/SGST (or Rate) columns was found.`,
    );
  if (usedRate)
    warnings.push(
      `${kind}: some sheets have only a Rate column, so tax was computed as taxable × rate and shown under IGST. Compare the Total tax line.`,
    );
  return { byPeriod, sheetsUsed, warnings };
}

function findHeader(grid: Grid): number {
  const limit = Math.min(grid.length, 30);
  for (let i = 0; i < limit; i++) if (headerColumns(grid[i] ?? [])) return i;
  return -1;
}

export interface MismatchLine {
  period: string;
  head: GstHead | "tax";
  gstr1: number;
  gstr3b: number;
  diff: number; // GSTR-1 minus GSTR-3B
  flagged: boolean;
}

export interface MismatchResult {
  lines: MismatchLine[];
  flaggedCount: number;
  periods: string[];
  warnings: string[];
  sheets1: string[];
  sheets3b: string[];
}

const collapse = (m: Map<string, GstTotals>) => {
  const t = zero();
  for (const v of m.values()) for (const h of GST_HEADS) t[h] += v[h];
  return new Map([["All", t]]);
};

export function compareReturns(
  gstr1: WorkbookGrids,
  gstr3b: WorkbookGrids,
  tolerance = DEFAULT_TOLERANCE,
): MismatchResult {
  const a = summarizeReturn(gstr1, "GSTR-1");
  const b = summarizeReturn(gstr3b, "GSTR-3B");
  const warnings = [...a.warnings, ...b.warnings];
  let p1 = a.byPeriod;
  let p3 = b.byPeriod;
  // Compare month by month only when both files carry periods; otherwise compare totals.
  const monthly =
    ![...p1.keys()].includes("All") &&
    ![...p3.keys()].includes("All") &&
    p1.size > 0 &&
    p3.size > 0;
  if (!monthly) {
    if (p1.size > 1 || p3.size > 1)
      warnings.push(
        "Periods could not be matched in both files, so full-file totals are compared.",
      );
    p1 = collapse(p1);
    p3 = collapse(p3);
  }
  const periods = [...new Set([...p1.keys(), ...p3.keys()])].sort();
  const lines: MismatchLine[] = [];
  for (const period of periods) {
    const x = p1.get(period) ?? zero();
    const y = p3.get(period) ?? zero();
    const push = (head: GstHead | "tax", v1: number, v3: number) => {
      const diff = round2(v1 - v3);
      lines.push({
        period,
        head,
        gstr1: round2(v1),
        gstr3b: round2(v3),
        diff,
        flagged: Math.abs(diff) > tolerance,
      });
    };
    for (const h of GST_HEADS) push(h, x[h], y[h]);
    const tax = (t: GstTotals) => t.igst + t.cgst + t.sgst + t.cess;
    push("tax", tax(x), tax(y));
  }
  return {
    lines,
    flaggedCount: lines.filter((l) => l.flagged).length,
    periods,
    warnings,
    sheets1: a.sheetsUsed,
    sheets3b: b.sheetsUsed,
  };
}

export function periodLabel(p: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(p);
  if (!m) return p === "All" ? "Full file" : p;
  return `${MONTHS[Number(m[2]) - 1]!.replace(/^./, (c) => c.toUpperCase())}-${m[1]}`;
}

export function buildMismatchSheets(
  r: MismatchResult,
  tolerance = DEFAULT_TOLERANCE,
): StyledSheet[] {
  const head = { bold: true, fill: "1F3864", color: "FFFFFF", border: true } as const;
  const amt = { numFmt: "#,##0.00", border: true } as const;
  const rows: StyledSheet["rows"] = [
    [{ v: "GSTR-1 vs GSTR-3B Mismatch Report", s: { bold: true, size: 14 } }],
    [{ v: `Differences above Rs ${tolerance} are flagged. Difference = GSTR-1 minus GSTR-3B.` }],
    [],
    ["Period", "Head", "GSTR-1", "GSTR-3B", "Difference", "Status"].map((v) => ({ v, s: head })),
  ];
  for (const l of r.lines) {
    const st = l.flagged
      ? { fill: "F8CBAD", color: "9C0006", bold: true, border: true }
      : { fill: "C6EFCE", color: "006100", border: true };
    rows.push([
      { v: periodLabel(l.period), s: { border: true } },
      { v: HEAD_LABELS[l.head], s: { border: true, bold: l.head === "tax" } },
      { v: l.gstr1, s: amt },
      { v: l.gstr3b, s: amt },
      { v: l.diff, s: l.flagged ? { ...amt, color: "9C0006", bold: true } : amt },
      { v: l.flagged ? "MISMATCH" : "OK", s: st },
    ]);
  }
  rows.push([]);
  rows.push([{ v: `Sheets read from GSTR-1: ${r.sheets1.join(", ") || "none"}` }]);
  rows.push([{ v: `Sheets read from GSTR-3B: ${r.sheets3b.join(", ") || "none"}` }]);
  for (const w of r.warnings) rows.push([{ v: `Note: ${w}` }]);
  return [{ name: "Mismatch Report", rows, widths: [14, 20, 16, 16, 16, 12], freezeRows: 4 }];
}
