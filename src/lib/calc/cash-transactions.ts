// Cash transaction checker for Sec 269SS / 269T (Form 3CD clause 31). Pure functions.
// Reads a Tally cash book export (Date, Particulars, Vch Type, Vch No., Debit, Credit).
import {
  cellToNumber,
  normalizeLabel,
  type Cell,
  type Grid,
  type WorkbookGrids,
} from "./finance-checker";
import { formatIsoForDisplay, round2 } from "./numbers";
import type { StyledSheet } from "@/lib/xlsx-styled";

export const DEFAULT_CASH_LIMIT = 20000;

/** Ledger names that look like loans or deposits (taken or given). */
export const LOAN_PATTERN =
  /\b(loans?|deposits?|unsecured|borrow\w*|lend\w*|advance from|advance to|ods?|overdraft|repay\w*)\b/;

export interface CashEntry {
  row: number; // 1-based Excel row
  date: string | null; // YYYY-MM-DD
  particulars: string;
  vchType: string;
  vchNo: string;
  receipt: number; // cash in (Debit)
  payment: number; // cash out (Credit)
}

export type CashFlag =
  "LOAN_TAKEN" | "LOAN_REPAID_GIVEN" | "RECEIPT_ABOVE_LIMIT" | "PAYMENT_ABOVE_LIMIT";

export const FLAG_INFO: Record<CashFlag, { label: string; clause: string }> = {
  LOAN_TAKEN: { label: "Cash loan/deposit taken", clause: "Sec 269SS · 3CD Cl. 31(a)" },
  LOAN_REPAID_GIVEN: {
    label: "Cash loan/deposit repaid or given",
    clause: "Sec 269T · 3CD Cl. 31(d)",
  },
  RECEIPT_ABOVE_LIMIT: {
    label: "Cash receipt at or above limit",
    clause: "Sec 269SS/269ST · 3CD Cl. 31",
  },
  PAYMENT_ABOVE_LIMIT: {
    label: "Cash payment at or above limit",
    clause: "Sec 269T/40A(3) · 3CD Cl. 31/21",
  },
};

export interface FlaggedEntry extends CashEntry {
  flags: CashFlag[];
}

export interface CashCheckResult {
  entries: CashEntry[];
  flagged: FlaggedEntry[];
  totals: { receipts: number; payments: number };
  counts: Record<CashFlag, number>;
  skippedContra: number;
  sheet: string | null;
  warnings: string[];
}

interface Cols {
  date: number;
  particulars: number;
  vchType: number;
  vchNo: number;
  debit: number;
  credit: number;
}

function headerCols(row: Cell[]): Cols | null {
  const c: Cols = { date: -1, particulars: -1, vchType: -1, vchNo: -1, debit: -1, credit: -1 };
  row.forEach((cell, i) => {
    const h = normalizeLabel(cell ?? "");
    const set = (k: keyof Cols) => {
      if (c[k] < 0) c[k] = i;
    };
    if (h === "date") set("date");
    else if (/^particulars|^ledger|^account|^narration/.test(h)) set("particulars");
    else if (/vch type|voucher type|vchtype/.test(h)) set("vchType");
    else if (/vch no|voucher no|vchno|ref no/.test(h)) set("vchNo");
    else if (/^debit|^receipts?|^dr\b|inward/.test(h)) set("debit");
    else if (/^credit|^payments?|^cr\b|outward/.test(h)) set("credit");
  });
  return c.particulars >= 0 && c.debit >= 0 && c.credit >= 0 ? c : null;
}

function toIso(v: Cell | undefined): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    // Excel serial date
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) {
    const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
    return `${y}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  }
  const mon = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  m = /^(\d{1,2})[\s-]([a-z]{3})[a-z]*[\s-](\d{2,4})$/i.exec(s);
  if (m) {
    const mi = mon.indexOf(m[2]!.toLowerCase());
    if (mi >= 0) {
      const y = m[3]!.length === 2 ? `20${m[3]}` : m[3]!;
      return `${y}-${String(mi + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
    }
  }
  return null;
}

export function extractCashEntries(grid: Grid): { entries: CashEntry[]; found: boolean } {
  let hi = -1;
  let cols: Cols | null = null;
  for (let i = 0; i < Math.min(grid.length, 40); i++) {
    cols = headerCols(grid[i] ?? []);
    if (cols) {
      hi = i;
      break;
    }
  }
  if (!cols) return { entries: [], found: false };
  const entries: CashEntry[] = [];
  let lastDate: string | null = null;
  for (let r = hi + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const particulars = String(row[cols.particulars] ?? "").trim();
    const p = normalizeLabel(particulars);
    if (cols.date >= 0) lastDate = toIso(row[cols.date]) ?? lastDate;
    if (/^(opening|closing) balance|^(grand )?total|^carried over|^brought forward/.test(p))
      continue;
    const receipt = Math.abs(cellToNumber(row[cols.debit]) ?? 0);
    const payment = Math.abs(cellToNumber(row[cols.credit]) ?? 0);
    if (!receipt && !payment) continue; // narration line
    entries.push({
      row: r + 1,
      date: lastDate,
      particulars: particulars.replace(/^(to|by)\s+/i, ""),
      vchType: cols.vchType >= 0 ? String(row[cols.vchType] ?? "").trim() : "",
      vchNo: cols.vchNo >= 0 ? String(row[cols.vchNo] ?? "").trim() : "",
      receipt,
      payment,
    });
  }
  return { entries, found: true };
}

export function checkCashBook(book: WorkbookGrids, limit = DEFAULT_CASH_LIMIT): CashCheckResult {
  const warnings: string[] = [];
  let sheet: string | null = null;
  let entries: CashEntry[] = [];
  for (const s of book) {
    const r = extractCashEntries(s.grid);
    if (r.found && r.entries.length) {
      sheet = s.name;
      entries = r.entries;
      break;
    }
  }
  if (!sheet)
    warnings.push(
      "No sheet with Particulars, Debit and Credit columns was found. Export the Cash book from Tally in Excel format.",
    );
  const counts: Record<CashFlag, number> = {
    LOAN_TAKEN: 0,
    LOAN_REPAID_GIVEN: 0,
    RECEIPT_ABOVE_LIMIT: 0,
    PAYMENT_ABOVE_LIMIT: 0,
  };
  const flagged: FlaggedEntry[] = [];
  let skippedContra = 0;
  let receipts = 0;
  let payments = 0;
  for (const e of entries) {
    receipts += e.receipt;
    payments += e.payment;
    // Contra = cash deposited into / withdrawn from own bank: not a 269SS/269T transaction.
    if (/contra/i.test(e.vchType)) {
      skippedContra++;
      continue;
    }
    const flags: CashFlag[] = [];
    const isLoan = LOAN_PATTERN.test(normalizeLabel(e.particulars));
    if (isLoan && e.receipt > 0) flags.push("LOAN_TAKEN");
    if (isLoan && e.payment > 0) flags.push("LOAN_REPAID_GIVEN");
    if (!isLoan && e.receipt >= limit) flags.push("RECEIPT_ABOVE_LIMIT");
    if (!isLoan && e.payment >= limit) flags.push("PAYMENT_ABOVE_LIMIT");
    if (flags.length) {
      flags.forEach((f) => counts[f]++);
      flagged.push({ ...e, flags });
    }
  }
  return {
    entries,
    flagged,
    totals: { receipts: round2(receipts), payments: round2(payments) },
    counts,
    skippedContra,
    sheet,
    warnings,
  };
}

export function buildCashReportSheets(
  r: CashCheckResult,
  limit = DEFAULT_CASH_LIMIT,
): StyledSheet[] {
  const head = { bold: true, fill: "1F3864", color: "FFFFFF", border: true, wrap: true } as const;
  const b = { border: true } as const;
  const amt = { numFmt: "#,##0.00", border: true } as const;
  const rows: StyledSheet["rows"] = [
    [
      {
        v: "Cash Transactions — Sec 269SS / 269T (Form 3CD Clause 31)",
        s: { bold: true, size: 14 },
      },
    ],
    [
      {
        v: `Limit Rs ${limit.toLocaleString("en-IN")} (amounts at or above the limit are flagged). Cash loans and deposits are flagged at any amount. Contra entries skipped: ${r.skippedContra}.`,
      },
    ],
    [],
    [
      "Sl",
      "Date",
      "Particulars (party)",
      "Vch Type",
      "Vch No.",
      "Cash receipt",
      "Cash payment",
      "Flag",
      "Section / 3CD clause",
      "Source row",
    ].map((v) => ({ v, s: head })),
  ];
  r.flagged.forEach((e, i) => {
    rows.push([
      { v: i + 1, s: b },
      { v: e.date ? formatIsoForDisplay(e.date) : "", s: b },
      { v: e.particulars, s: b },
      { v: e.vchType, s: b },
      { v: e.vchNo, s: b },
      { v: e.receipt || null, s: amt },
      { v: e.payment || null, s: amt },
      {
        v: e.flags.map((f) => FLAG_INFO[f].label).join("; "),
        s: { ...b, fill: "FCE4D6", wrap: true },
      },
      { v: e.flags.map((f) => FLAG_INFO[f].clause).join("; "), s: { ...b, wrap: true } },
      { v: e.row, s: b },
    ]);
  });
  if (!r.flagged.length) rows.push([{ v: "No cash transactions flagged." }]);
  const summary: StyledSheet["rows"] = [
    [{ v: "Summary", s: { bold: true, size: 14 } }],
    [],
    [
      { v: "Check", s: head },
      { v: "Entries", s: head },
    ],
    ...(Object.keys(FLAG_INFO) as CashFlag[]).map((f) => [
      { v: `${FLAG_INFO[f].label} (${FLAG_INFO[f].clause})`, s: b },
      { v: r.counts[f], s: b },
    ]),
    [
      { v: "Total cash receipts", s: b },
      { v: r.totals.receipts, s: amt },
    ],
    [
      { v: "Total cash payments", s: b },
      { v: r.totals.payments, s: amt },
    ],
    [
      { v: "Contra entries skipped", s: b },
      { v: r.skippedContra, s: b },
    ],
    [],
    [{ v: "Verify each party's loan/deposit nature and PAN before reporting in Form 3CD." }],
  ];
  return [
    {
      name: "Flagged Entries",
      rows,
      widths: [5, 12, 36, 12, 10, 15, 15, 32, 30, 10],
      freezeRows: 4,
    },
    { name: "Summary", rows: summary, widths: [60, 16] },
  ];
}
