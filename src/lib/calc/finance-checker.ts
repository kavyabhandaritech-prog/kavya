// Financial statement checker: TypeScript port of finance-tool/check_financials.py.
// Pure logic only (no DOM, no file IO). Both versions read finance-tool/config.json,
// so labels and sheet aliases stay in one place.
import rawConfig from "../../../finance-tool/config.json";
import type { CellStyle, StyledCell, StyledSheet } from "@/lib/xlsx-styled";

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];
/** Sheets in workbook order: sheet name -> grid (row 0 / col 0 = Excel A1). */
export type WorkbookGrids = { name: string; grid: Grid }[];

export type LabelSpec = string | { label: string; occurrence?: number; pick?: Pick };
export type Pick = "first" | "last";
export interface SideSpec {
  sheet: string;
  labels: LabelSpec[];
  pick?: Pick;
}
export interface CheckSpec {
  category?: string;
  name: string;
  compare_abs?: boolean;
  left: SideSpec;
  right: SideSpec;
}
export interface FinanceCheckConfig {
  tolerance: number;
  sheets: Record<string, string[]>;
  checks: CheckSpec[];
}

export const DEFAULT_CONFIG = rawConfig as unknown as FinanceCheckConfig;

export type CheckStatus = "PASS" | "FAIL" | "NOT FOUND" | "SKIPPED";

export interface FoundValue {
  value: number;
  sheet: string;
  cell: string;
  label: string;
}

export interface CheckResult {
  index: number;
  category: string;
  name: string;
  left: FoundValue | null;
  right: FoundValue | null;
  leftSource: string;
  rightSource: string;
  difference: number | null;
  status: CheckStatus;
  note: string;
}

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------
/** Lower-case a label and strip punctuation and ledger prefixes (To/By/Add/Less). */
export function normalizeLabel(text: unknown): string {
  let s = String(text).toLowerCase().replace(/&/g, " and ");
  s = s.replace(/[/'.’]/g, ""); // a/c -> ac, c/d -> cd, proprietor's -> proprietors
  s = s
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return s.replace(/^(to|by|add|less)\b\s*/, "").trim();
}

/** Convert a cell to a number. Handles '1,23,456.00', '(500)', '₹ 500 Dr', '500 Cr'. */
export function cellToNumber(value: Cell | undefined): number | null {
  if (value === null || value === undefined || typeof value === "boolean") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  let s = value.trim();
  if (!s) return null;
  let neg = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/\b(dr|cr)\.?$/i, "");
  s = s.replace(/₹/g, "").replace(/Rs\.?/g, "").replace(/,/g, "").trim();
  if (s.startsWith("-")) {
    neg = !neg;
    s = s.slice(1).trim();
  }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return neg ? -n : n;
}

function isLabel(value: Cell | undefined): boolean {
  return (
    value !== null &&
    value !== undefined &&
    String(value).trim() !== "" &&
    cellToNumber(value) === null
  );
}

export function columnLetter(index0: number): string {
  let n = index0 + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** '*' is a wildcard; everything else must match the normalised cell text exactly. */
function labelMatcher(label: string): (text: string) => boolean {
  if (!label.includes("*")) {
    const want = normalizeLabel(label);
    return (text) => text === want;
  }
  const parts = label.split("*").map((p) => (p.trim() ? normalizeLabel(p) : ""));
  const re = new RegExp(
    "^" + parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$",
  );
  return (text) => re.test(text);
}

// ---------------------------------------------------------------------------
// Workbook lookups
// ---------------------------------------------------------------------------
export function findSheet(book: WorkbookGrids, aliases: string[]): string | null {
  const names = book.map((s) => ({ norm: normalizeLabel(s.name), name: s.name }));
  const wanted = aliases.map(normalizeLabel);
  for (const w of wanted) {
    const hit = names.find((n) => n.norm === w);
    if (hit) return hit.name;
  }
  for (const w of wanted) {
    const hit = names.find(
      (n) => n.norm.startsWith(w + " ") || (w.length > 3 && n.norm.includes(w)),
    );
    if (hit) return hit.name;
  }
  return null;
}

/** Numbers to the right of a label, stopping at the next text label in the row. */
function numbersRightOf(row: Cell[], c: number): { col: number; value: number }[] {
  const out: { col: number; value: number }[] = [];
  for (let cc = c + 1; cc < row.length; cc++) {
    const v = row[cc];
    if (isLabel(v)) break;
    const n = cellToNumber(v);
    if (n !== null) out.push({ col: cc, value: n });
  }
  return out;
}

export function findValue(
  grid: Grid,
  sheet: string,
  labels: LabelSpec[],
  defaultPick: Pick = "first",
): FoundValue | null {
  for (const raw of labels) {
    const spec = typeof raw === "string" ? { label: raw } : raw;
    const matches = labelMatcher(spec.label);
    const occurrence = spec.occurrence ?? 1;
    const pick = spec.pick ?? defaultPick;
    let hits = 0;
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r] ?? [];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (!isLabel(cell) || !matches(normalizeLabel(cell))) continue;
        const nums = numbersRightOf(row, c);
        if (nums.length === 0) continue;
        hits++;
        if (hits < occurrence) continue;
        const chosen = pick === "last" ? nums[nums.length - 1]! : nums[0]!;
        return {
          value: chosen.value,
          sheet,
          cell: `${columnLetter(chosen.col)}${r + 1}`,
          label: String(cell).trim(),
        };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------
const round2 = (n: number) => Math.round(n * 100) / 100;

export function runFinanceChecks(
  book: WorkbookGrids,
  config: FinanceCheckConfig = DEFAULT_CONFIG,
  tolerance: number = config.tolerance,
): CheckResult[] {
  const grids = new Map(book.map((s) => [s.name, s.grid]));
  return config.checks.map((check, i) => {
    const result: CheckResult = {
      index: i + 1,
      category: check.category ?? "",
      name: check.name,
      left: null,
      right: null,
      leftSource: "",
      rightSource: "",
      difference: null,
      status: "PASS",
      note: "",
    };
    const missingSheets: string[] = [];
    const missingValues: string[] = [];
    for (const side of ["left", "right"] as const) {
      const spec = check[side];
      const sheet = findSheet(book, config.sheets[spec.sheet] ?? [spec.sheet]);
      if (sheet === null) {
        missingSheets.push(spec.sheet);
        continue;
      }
      const found = findValue(grids.get(sheet) ?? [], sheet, spec.labels, spec.pick ?? "first");
      const sourceKey = side === "left" ? "leftSource" : "rightSource";
      if (!found) {
        missingValues.push(`'${sheet}'`);
        result[sourceKey] = `${sheet}!?`;
        continue;
      }
      result[side] = found;
      result[sourceKey] = `${found.sheet}!${found.cell} (${found.label})`;
    }

    if (missingSheets.length) {
      result.status = "SKIPPED";
      result.note = "Sheet not in workbook: " + [...new Set(missingSheets)].sort().join(", ");
    } else if (missingValues.length || !result.left || !result.right) {
      result.status = "NOT FOUND";
      result.note = `Could not find a matching label with a number in ${missingValues.join(", ")}. The label used in this file isn't in the checker's list yet.`;
    } else {
      let a = result.left.value;
      let b = result.right.value;
      if (check.compare_abs) {
        a = Math.abs(a);
        b = Math.abs(b);
      }
      const diff = round2(a - b);
      result.difference = diff === 0 ? 0 : diff; // avoid -0
      if (Math.abs(diff) <= tolerance) {
        result.status = "PASS";
      } else {
        result.status = "FAIL";
        result.note = `Off by ${formatAmount(diff)} (tolerance ${formatAmount(tolerance)})`;
      }
    }
    return result;
  });
}

export function formatAmount(n: number): string {
  return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface CheckSummary {
  pass: number;
  fail: number;
  notFound: number;
  skipped: number;
  overall: "ALL CHECKS PASSED" | "ISSUES FOUND" | "PASSED (some checks skipped)";
}

export function summarizeChecks(results: CheckResult[]): CheckSummary {
  const count = (s: CheckStatus) => results.filter((r) => r.status === s).length;
  const pass = count("PASS");
  const fail = count("FAIL");
  const notFound = count("NOT FOUND");
  const skipped = count("SKIPPED");
  const overall =
    pass === results.length
      ? "ALL CHECKS PASSED"
      : fail || notFound
        ? "ISSUES FOUND"
        : "PASSED (some checks skipped)";
  return { pass, fail, notFound, skipped, overall };
}

// ---------------------------------------------------------------------------
// Report layout (same as the Python report): plain data + a style key per cell.
// The browser-side writer turns style keys into Excel formatting.
// ---------------------------------------------------------------------------
export const STATUS_COLORS: Record<CheckStatus, { fill: string; font: string }> = {
  PASS: { fill: "C6EFCE", font: "006100" },
  FAIL: { fill: "FFC7CE", font: "9C0006" },
  "NOT FOUND": { fill: "FFEB9C", font: "9C5700" },
  SKIPPED: { fill: "EDEDED", font: "595959" },
};

export const STATUS_MEANINGS: Record<CheckStatus, string> = {
  PASS: "Both figures found and agree within the tolerance.",
  FAIL: "Both figures found but they differ by more than the tolerance.",
  "NOT FOUND": "Sheet exists but the label/number was not located.",
  SKIPPED: "The workbook has no sheet of that type, so the check was not run.",
};

export const REPORT_COLUMNS = [
  { header: "#", width: 5 },
  { header: "Category", width: 18 },
  { header: "Check", width: 42 },
  { header: "Left source", width: 32 },
  { header: "Left value", width: 16 },
  { header: "Right source", width: 32 },
  { header: "Right value", width: 16 },
  { header: "Difference", width: 14 },
  { header: "Status", width: 12 },
  { header: "Note", width: 48 },
] as const;

/** Rows above the results table; the table header sits on the next row. */
export const REPORT_HEADER_ROWS = 6;

export function reportFileName(sourceName: string): string {
  return sourceName.replace(/\.(xlsx|xlsm|xls)$/i, "") + "_check_report.xlsx";
}

const AMOUNT_FORMAT = "#,##0.00;(#,##0.00);-";

/** Lays out the "Report" and "Legend" sheets of the downloadable report. */
export function buildReportSheets(
  results: CheckResult[],
  meta: { sourceName: string; runAt: Date; tolerance: number },
): StyledSheet[] {
  const summary = summarizeChecks(results);
  const overallStatus: CheckStatus = summary.overall === "ISSUES FOUND" ? "FAIL" : "PASS";
  const runAt = meta.runAt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const text = (v: string, s?: CellStyle): StyledCell => (s ? { v, s } : { v });

  const rows: StyledCell[][] = [
    [text("Financial Statement Check Report", { bold: true, size: 14 })],
    [text(`Source file: ${meta.sourceName}`)],
    [text(`Run at: ${runAt}    Tolerance: ${formatAmount(meta.tolerance)}`)],
    [
      text(
        `Pass: ${summary.pass}   Fail: ${summary.fail}   Not found: ${summary.notFound}   Skipped: ${summary.skipped}`,
      ),
    ],
    [
      text(summary.overall, {
        bold: true,
        fill: STATUS_COLORS[overallStatus].fill,
        color: STATUS_COLORS[overallStatus].font,
      }),
    ],
    [],
    REPORT_COLUMNS.map((c) =>
      text(c.header, {
        bold: true,
        color: "FFFFFF",
        fill: "305496",
        align: "center",
        wrap: true,
        border: true,
      }),
    ),
  ];
  for (const r of results) {
    const { fill, font } = STATUS_COLORS[r.status];
    const base: CellStyle = { fill, border: true, wrap: true };
    const num: CellStyle = { fill, border: true, numFmt: AMOUNT_FORMAT };
    rows.push([
      { v: r.index, s: base },
      { v: r.category, s: base },
      { v: r.name, s: base },
      { v: r.leftSource, s: base },
      { v: r.left?.value ?? null, s: num },
      { v: r.rightSource, s: base },
      { v: r.right?.value ?? null, s: num },
      { v: r.difference, s: num },
      { v: r.status, s: { fill, border: true, bold: true, color: font, align: "center" } },
      { v: r.note, s: base },
    ]);
  }

  const legendRows: StyledCell[][] = [
    [text("Status", { bold: true }), text("Meaning", { bold: true })],
  ];
  for (const status of Object.keys(STATUS_MEANINGS) as CheckStatus[]) {
    const { fill, font } = STATUS_COLORS[status];
    legendRows.push([
      text(status, { bold: true, fill, color: font }),
      text(STATUS_MEANINGS[status]),
    ]);
  }

  return [
    {
      name: "Report",
      rows,
      widths: REPORT_COLUMNS.map((c) => c.width),
      merges: ["A5:C5"],
      freezeRows: REPORT_HEADER_ROWS + 1,
    },
    { name: "Legend", rows: legendRows, widths: [14, 80] },
  ];
}
