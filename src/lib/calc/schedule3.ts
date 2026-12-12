// Converts a proprietor-style balance sheet (BS, PL, CAPITAL, DEP ACC, LIST sheets)
// into the Companies Act 2013 Schedule III, Division I balance sheet with linked notes.
// Pure logic: parsing + classification + sheet layout. The browser writes the file.
import {
  cellToNumber,
  findSheet,
  findValue,
  normalizeLabel,
  type Grid,
  type WorkbookGrids,
} from "@/lib/calc/finance-checker";
import type { CellStyle, StyledCell, StyledSheet } from "@/lib/xlsx-styled";

export type HeadId =
  | "shareCapital"
  | "reserves"
  | "ltBorrowings"
  | "stBorrowings"
  | "tradePayables"
  | "otherCL"
  | "stProvisions"
  | "ppe"
  | "ncInvestments"
  | "ltLoans"
  | "inventories"
  | "receivables"
  | "cash"
  | "stLoans"
  | "otherCA";

export interface LineItem {
  label: string;
  amount: number;
}

export interface Schedule3Result {
  asAt: string; // e.g. "31-03-2026", or "" if not found
  heads: Record<HeadId, LineItem[]>;
  sourceLiabilities: number; // TOTAL on the proprietor BS, if found
  sourceAssets: number;
  warnings: string[];
}

export const HEAD_LABELS: Record<HeadId, string> = {
  shareCapital: "Share capital",
  reserves: "Reserves and surplus",
  ltBorrowings: "Long-term borrowings",
  stBorrowings: "Short-term borrowings",
  tradePayables: "Trade payables",
  otherCL: "Other current liabilities",
  stProvisions: "Short-term provisions",
  ppe: "Property, Plant and Equipment",
  ncInvestments: "Non-current investments",
  ltLoans: "Long-term loans and advances",
  inventories: "Inventories",
  receivables: "Trade receivables",
  cash: "Cash and cash equivalents",
  stLoans: "Short-term loans and advances",
  otherCA: "Other current assets",
};

/** Schedule III layout: section → group → heads, in statutory order. */
export const LAYOUT: { section: string; groups: { title: string; heads: HeadId[] }[] }[] = [
  {
    section: "I. EQUITY AND LIABILITIES",
    groups: [
      { title: "(1) Shareholders' funds", heads: ["shareCapital", "reserves"] },
      { title: "(2) Non-current liabilities", heads: ["ltBorrowings"] },
      {
        title: "(3) Current liabilities",
        heads: ["stBorrowings", "tradePayables", "otherCL", "stProvisions"],
      },
    ],
  },
  {
    section: "II. ASSETS",
    groups: [
      { title: "(1) Non-current assets", heads: ["ppe", "ncInvestments", "ltLoans"] },
      {
        title: "(2) Current assets",
        heads: ["inventories", "receivables", "cash", "stLoans", "otherCA"],
      },
    ],
  },
];

const has = (t: string, ...words: string[]) => words.some((w) => new RegExp(`\\b${w}\\b`).test(t));

/** Proprietor BS line → Schedule III head, by keyword. */
export function classifyLiability(label: string): HeadId {
  const t = normalizeLabel(label);
  if (has(t, "overdraft", "od", "cash credit", "cc")) return "stBorrowings";
  if (has(t, "loans?", "borrowings?")) return "ltBorrowings";
  if (has(t, "creditors?", "payables?", "suppliers?")) return "tradePayables";
  if (has(t, "provisions?")) return "stProvisions";
  return "otherCL";
}

export function classifyAsset(label: string): HeadId {
  const t = normalizeLabel(label);
  if (
    has(
      t,
      "fixed assets?",
      "furniture",
      "machinery",
      "plant",
      "vehicles?",
      "computers?",
      "building",
      "land",
    )
  )
    return "ppe";
  if (has(t, "investments?")) return "ncInvestments";
  if (has(t, "security deposits?", "deposits?")) return "ltLoans";
  if (has(t, "stock", "inventory", "inventories")) return "inventories";
  if (has(t, "debtors?", "receivables?")) return "receivables";
  if (has(t, "cash", "bank", "balance with bank")) return "cash";
  if (has(t, "loans?", "advances?")) return "stLoans";
  return "otherCA";
}

const isCapitalLine = (t: string) =>
  has(
    t,
    "capital",
    "drawings?",
    "net profit",
    "net loss",
    "opening balance",
    "balance bd",
    "balance cd",
  );

/** Reads one side of a T-format sheet: label + last number before the next label. */
function readSide(
  grid: Grid,
  fromRow: number,
  c0: number,
  c1: number,
): { items: LineItem[]; total: number } {
  const items: LineItem[] = [];
  let total = 0;
  for (let r = fromRow; r < grid.length; r++) {
    const row = grid[r] ?? [];
    let label: string | null = null;
    let amount: number | null = null;
    for (let c = c0; c < Math.min(c1, row.length); c++) {
      const v = row[c];
      const n = cellToNumber(v);
      if (n !== null) {
        if (label !== null) amount = n;
      } else if (v !== null && String(v).trim() !== "") {
        if (label !== null) break;
        label = String(v).trim();
      }
    }
    if (label === null || amount === null) continue;
    if (/^(grand )?total$/.test(normalizeLabel(label))) {
      total = amount;
      break;
    }
    items.push({ label, amount });
  }
  return { items, total };
}

const emptyHeads = (): Record<HeadId, LineItem[]> =>
  Object.fromEntries(Object.keys(HEAD_LABELS).map((k) => [k, []])) as unknown as Record<
    HeadId,
    LineItem[]
  >;

export function convertToSchedule3(book: WorkbookGrids): Schedule3Result {
  const bsName = findSheet(book, ["bs", "balance sheet", "balancesheet"]);
  if (!bsName) throw new Error("No balance sheet found. Name the sheet BS or Balance Sheet.");
  const grid = book.find((s) => s.name === bsName)!.grid;
  const sheetGrid = (aliases: string[]) => {
    const n = findSheet(book, aliases);
    return n ? { name: n, grid: book.find((s) => s.name === n)!.grid } : null;
  };

  // Header row with "Liabilities" ... "Assets" splits the T-format into two sides.
  let headerRow = -1;
  let assetsCol = -1;
  for (let r = 0; r < grid.length && headerRow < 0; r++) {
    const row = grid[r] ?? [];
    const li = row.findIndex((v) => typeof v === "string" && /^liabilit/.test(normalizeLabel(v)));
    const ai = row.findIndex(
      (v, i) =>
        i > li && typeof v === "string" && /^(property and )?assets?\b/.test(normalizeLabel(v)),
    );
    if (li >= 0 && ai > li) {
      headerRow = r;
      assetsCol = ai;
    }
  }
  if (headerRow < 0)
    throw new Error("Couldn't find a 'Liabilities … Assets' header row in the BS sheet.");

  const width = Math.max(...grid.map((r) => r.length));
  const liab = readSide(grid, headerRow + 1, 0, assetsCol);
  const assets = readSide(grid, headerRow + 1, assetsCol, width);
  const heads = emptyHeads();
  const warnings: string[] = [];

  // Capital: split into share capital (opening + introduced) and surplus (profit − drawings).
  const capitalOnBs = liab.items.filter((i) => isCapitalLine(normalizeLabel(i.label)));
  const bsCapital =
    findValue(
      grid,
      bsName,
      ["capital", "capital account", "capital ac", "proprietors capital", "capital*"],
      "last",
    )?.value ?? capitalOnBs.reduce((s, i) => s + i.amount, 0);
  const cap = sheetGrid(["capital", "capital account", "capital a/c"]);
  if (cap) {
    const get = (labels: string[]) => findValue(cap.grid, cap.name, labels)?.value ?? 0;
    const opening = get(["balance bd", "opening balance", "balance brought down"]);
    const introduced = get(["capital introduced", "additional capital", "fresh capital"]);
    const profit = get(["net profit", "net profit*", "profit for the year"]);
    const loss = get(["net loss", "net loss*", "loss for the year"]);
    const drawings = get(["drawings", "drawing", "drawings*"]);
    heads.shareCapital.push({ label: "Opening capital", amount: opening });
    if (introduced)
      heads.shareCapital.push({ label: "Capital introduced during the year", amount: introduced });
    if (profit) heads.reserves.push({ label: "Surplus: profit for the year", amount: profit });
    if (loss) heads.reserves.push({ label: "Surplus: loss for the year", amount: -Math.abs(loss) });
    if (drawings) heads.reserves.push({ label: "Less: Drawings", amount: -Math.abs(drawings) });
    const closing = opening + introduced + profit - Math.abs(loss) - Math.abs(drawings);
    if (Math.abs(closing - bsCapital) > 1) {
      warnings.push(
        `Capital account works out to ${closing.toFixed(2)} but the BS shows ${bsCapital.toFixed(2)}; difference shown under Reserves and surplus.`,
      );
      heads.reserves.push({
        label: "Difference with capital on balance sheet",
        amount: bsCapital - closing,
      });
    }
  } else {
    heads.shareCapital.push({ label: "Proprietor's capital", amount: bsCapital });
    warnings.push("No CAPITAL sheet: the whole capital is shown as share capital.");
  }

  for (const i of liab.items)
    if (!isCapitalLine(normalizeLabel(i.label))) heads[classifyLiability(i.label)].push(i);
  for (const i of assets.items) heads[classifyAsset(i.label)].push(i);

  // PPE note: use the depreciation schedule's asset-wise closing WDV when it agrees with the BS.
  const dep = sheetGrid(["dep acc", "dep", "depreciation", "fa schedule"]);
  const ppeTotal = heads.ppe.reduce((s, i) => s + i.amount, 0);
  if (dep) {
    const rows: LineItem[] = [];
    for (const row of dep.grid) {
      const label = row[0];
      const nums = row.map(cellToNumber).filter((n): n is number => n !== null);
      if (typeof label !== "string" || nums.length < 2 || /total/i.test(label)) continue;
      rows.push({ label: label.trim(), amount: nums[nums.length - 1]! });
    }
    const depTotal = rows.reduce((s, i) => s + i.amount, 0);
    if (rows.length && Math.abs(depTotal - ppeTotal) <= 1) heads.ppe = rows;
    else if (rows.length)
      warnings.push(
        `Depreciation schedule closing WDV (${depTotal.toFixed(2)}) differs from fixed assets on the BS (${ppeTotal.toFixed(2)}); BS figure used.`,
      );
  }

  const title = grid
    .slice(0, headerRow)
    .flat()
    .find((v) => typeof v === "string" && /\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/.test(v));
  const asAt =
    typeof title === "string" ? (title.match(/\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/)?.[0] ?? "") : "";

  const totE = sumHeads(heads, LAYOUT[0]!);
  const totA = sumHeads(heads, LAYOUT[1]!);
  if (Math.abs(totE - totA) > 1)
    warnings.push(
      `Converted balance sheet doesn't tally: Equity & Liabilities ${totE.toFixed(2)} vs Assets ${totA.toFixed(2)}.`,
    );
  if (liab.total && Math.abs(liab.total - totE) > 1)
    warnings.push(
      `Equity & Liabilities (${totE.toFixed(2)}) differ from the source BS total (${liab.total.toFixed(2)}).`,
    );

  return { asAt, heads, sourceLiabilities: liab.total, sourceAssets: assets.total, warnings };
}

const sumItems = (items: LineItem[]) => items.reduce((s, i) => s + i.amount, 0);
function sumHeads(heads: Record<HeadId, LineItem[]>, section: (typeof LAYOUT)[number]): number {
  return section.groups.flatMap((g) => g.heads).reduce((s, h) => s + sumItems(heads[h]), 0);
}
export const headTotal = (r: Schedule3Result, h: HeadId) => sumItems(r.heads[h]);
export const sectionTotal = (r: Schedule3Result, i: 0 | 1) => sumHeads(r.heads, LAYOUT[i]!);

// ---------------------------------------------------------------------------
// Excel layout: "Balance Sheet" with note numbers and amounts linked to "Notes".
// ---------------------------------------------------------------------------
const RS = "#,##0.00;(#,##0.00);-";
const bold: CellStyle = { bold: true };
const amt: CellStyle = { numFmt: RS };
const amtBold: CellStyle = { numFmt: RS, bold: true, border: true };

export function buildSchedule3Sheets(r: Schedule3Result, entity: string): StyledSheet[] {
  // Notes first, so the balance sheet can point at each note's total cell.
  const notes: StyledCell[][] = [
    [{ v: `${entity}: Notes to Accounts`, s: { bold: true, size: 14 } }],
    [{ v: "(All amounts in Rs)" }],
  ];
  const noteRef = new Map<HeadId, { no: number; cell: string; total: number }>();
  let no = 0;
  for (const section of LAYOUT)
    for (const g of section.groups)
      for (const h of g.heads) {
        const items = r.heads[h];
        if (!items.length) continue;
        no++;
        notes.push([]);
        notes.push([
          { v: `Note ${no}`, s: bold },
          { v: HEAD_LABELS[h], s: bold },
          { v: "Amount (Rs)", s: { bold: true, align: "right" } },
        ]);
        const first = notes.length + 1;
        for (const i of items) notes.push([{ v: null }, { v: i.label }, { v: i.amount, s: amt }]);
        const last = notes.length;
        const total = sumItems(items);
        notes.push([
          { v: null },
          { v: "Total", s: bold },
          { v: total, f: `SUM(C${first}:C${last})`, s: amtBold },
        ]);
        noteRef.set(h, { no, cell: `C${notes.length}`, total });
      }

  const bs: StyledCell[][] = [
    [{ v: entity, s: { bold: true, size: 14 } }],
    [{ v: `Balance Sheet${r.asAt ? ` as at ${r.asAt}` : ""}`, s: bold }],
    [{ v: "(Schedule III, Division I, Companies Act 2013) — All amounts in Rs" }],
    [],
    [
      { v: "Particulars", s: { bold: true, fill: "305496", color: "FFFFFF" } },
      { v: "Note No.", s: { bold: true, fill: "305496", color: "FFFFFF", align: "center" } },
      { v: "Amount (Rs)", s: { bold: true, fill: "305496", color: "FFFFFF", align: "right" } },
    ],
  ];
  const totalRows: number[] = [];
  LAYOUT.forEach((section, si) => {
    bs.push([{ v: section.section, s: bold }]);
    const first = bs.length + 1;
    for (const g of section.groups) {
      bs.push([{ v: g.title, s: bold }]);
      g.heads.forEach((h, hi) => {
        const ref = noteRef.get(h);
        const label = `    (${String.fromCharCode(97 + hi)}) ${HEAD_LABELS[h]}`;
        bs.push([
          { v: label },
          { v: ref ? ref.no : null, s: { align: "center" } },
          ref ? { v: ref.total, f: `Notes!${ref.cell}`, s: amt } : { v: 0, s: amt },
        ]);
      });
    }
    const last = bs.length;
    bs.push([
      { v: "TOTAL", s: bold },
      { v: null },
      { v: sectionTotal(r, si as 0 | 1), f: `SUM(C${first}:C${last})`, s: amtBold },
    ]);
    totalRows.push(bs.length);
    bs.push([]);
  });
  bs.push([
    { v: "Difference (should be nil)", s: { color: "595959" } },
    { v: null },
    { v: sectionTotal(r, 0) - sectionTotal(r, 1), f: `C${totalRows[0]}-C${totalRows[1]}`, s: amt },
  ]);
  bs.push([]);
  bs.push([{ v: "See accompanying notes forming part of the financial statements." }]);

  return [
    { name: "Balance Sheet", rows: bs, widths: [52, 10, 18], freezeRows: 5 },
    { name: "Notes", rows: notes, widths: [10, 50, 18] },
  ];
}

export function schedule3FileName(source: string): string {
  return source.replace(/\.(xlsx|xlsm|xls)$/i, "") + "_Schedule_III.xlsx";
}
