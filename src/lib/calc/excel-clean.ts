import { parseNumber } from "./numbers";

export type Cell = string | number | boolean | null;
export type Grid = Cell[][];

export interface CleanOptions {
  trim: boolean;
  removeEmptyRows: boolean;
  removeEmptyCols: boolean;
  removeDuplicates: boolean;
  convertNumbers: boolean;
  tidyHeaders: boolean;
}

export const DEFAULT_OPTIONS: CleanOptions = {
  trim: true, removeEmptyRows: true, removeEmptyCols: true,
  removeDuplicates: true, convertNumbers: true, tidyHeaders: true,
};

export interface GridStats {
  dataRows: number;
  columns: number;
  blankCells: number;
  textNumbers: number;
}

export interface CleanStats {
  before: GridStats;
  after: GridStats;
  cellsTrimmed: number;
  emptyRowsRemoved: number;
  emptyColsRemoved: number;
  duplicatesRemoved: number;
  numbersConverted: number;
  headersChanged: number;
}

export function isBlank(c: Cell): boolean {
  return c === null || c === undefined || (typeof c === "string" && c.trim() === "");
}

function tryConvertibleNumeric(c: Cell): number | null {
  if (typeof c !== "string") return null;
  const trimmed = c.trim();
  if (trimmed === "") return null;
  // Preserve leading-zero codes (PINs, bank accounts), explicit +phone numbers, and >=12-digit IDs (Aadhaar, cards, UTRs)
  if (/^0\d/.test(trimmed) || trimmed.startsWith("+")) return null;
  const digitsOnly = trimmed.replace(/\D/g, "");
  if (digitsOnly.length >= 12) return null;
  const p = parseNumber(trimmed);
  if (p.kind !== "ok") return null;
  if (Math.abs(p.value) > Number.MAX_SAFE_INTEGER) return null;
  return p.value;
}

function looksNumericText(c: Cell): boolean {
  return tryConvertibleNumeric(c) !== null;
}

export function gridStats(grid: Grid): GridStats {
  const columns = grid.reduce((m, r) => Math.max(m, r.length), 0);
  let blankCells = 0, textNumbers = 0;
  const body = grid.slice(1);
  for (const row of body) {
    for (let i = 0; i < columns; i++) {
      const c = row[i] ?? null;
      if (isBlank(c)) blankCells++;
      else if (looksNumericText(c)) textNumbers++;
    }
  }
  return { dataRows: body.length, columns, blankCells, textNumbers };
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/(^|[\s_\-/])([a-z])/g, (_m, p: string, ch: string) => p + ch.toUpperCase());
}

/** First row is treated as the header row. */
export function cleanGrid(input: Grid, opt: CleanOptions): { grid: Grid; stats: CleanStats } {
  const before = gridStats(input);
  const width = before.columns;
  let grid: Grid = input.map((r) => Array.from({ length: width }, (_, i) => (r[i] === undefined ? null : r[i]!)));
  let cellsTrimmed = 0, emptyRowsRemoved = 0, emptyColsRemoved = 0, duplicatesRemoved = 0, numbersConverted = 0, headersChanged = 0;

  if (opt.trim) {
    grid = grid.map((r) => r.map((c) => {
      if (typeof c !== "string") return c;
      const t = c.replace(/[\u00a0\s]+/g, " ").trim();
      if (t !== c) cellsTrimmed++;
      return t === "" ? null : t;
    }));
  }

  if (opt.removeEmptyRows && grid.length > 1) {
    const [head, ...body] = grid;
    const kept = body.filter((r) => !r.every(isBlank));
    emptyRowsRemoved = body.length - kept.length;
    grid = [head!, ...kept];
  }

  if (opt.removeEmptyCols && grid.length > 0) {
    const keep: number[] = [];
    for (let i = 0; i < width; i++) {
      if (!grid.every((r) => isBlank(r[i] ?? null))) keep.push(i);
    }
    emptyColsRemoved = width - keep.length;
    grid = grid.map((r) => keep.map((i) => r[i] ?? null));
  }

  if (opt.convertNumbers && grid.length > 1) {
    grid = grid.map((r, ri) => ri === 0 ? r : r.map((c) => {
      const converted = tryConvertibleNumeric(c);
      if (converted !== null) {
        numbersConverted++;
        return converted;
      }
      return c;
    }));
  }

  if (opt.removeDuplicates && grid.length > 1) {
    const [head, ...body] = grid;
    const seen = new Set<string>();
    const kept: Grid = [];
    for (const r of body) {
      const key = JSON.stringify(r.map((c) => (typeof c === "string" ? c.trim().toLowerCase() : c)));
      if (seen.has(key)) { duplicatesRemoved++; continue; }
      seen.add(key);
      kept.push(r);
    }
    grid = [head!, ...kept];
  }

  if (opt.tidyHeaders && grid.length > 0) {
    const used = new Map<string, number>();
    grid[0] = grid[0]!.map((c, i) => {
      const orig = c === null ? "" : String(c);
      let name = orig.trim() === "" ? `Column ${i + 1}` : titleCase(orig.trim().replace(/\s+/g, " "));
      const lower = name.toLowerCase();
      const n = used.get(lower) ?? 0;
      used.set(lower, n + 1);
      if (n > 0) name = `${name} (${n + 1})`;
      if (name !== orig) headersChanged++;
      return name;
    });
  }

  return {
    grid,
    stats: { before, after: gridStats(grid), cellsTrimmed, emptyRowsRemoved, emptyColsRemoved, duplicatesRemoved, numbersConverted, headersChanged },
  };
}
