// Browser-side workbook reader: every sheet as a grid anchored at A1. xlsx loads on demand.
import type { Cell, WorkbookGrids } from "@/lib/calc/finance-checker";
import { dateToIsoLocal } from "@/lib/calc/numbers";

export async function readWorkbookGrids(f: File): Promise<WorkbookGrids> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: true });
  const book: WorkbookGrids = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    const ref = ws?.["!ref"];
    if (!ws || !ref) {
      book.push({ name, grid: [] });
      continue;
    }
    // Always start at A1 so reported cell addresses match Excel.
    const range = XLSX.utils.decode_range(ref);
    range.s = { r: 0, c: 0 };
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: null,
      raw: true,
      blankrows: true,
      range,
    });
    const grid: Cell[][] = rows.map((r) =>
      r.map((c) =>
        c instanceof Date
          ? dateToIsoLocal(c)
          : typeof c === "string" || typeof c === "number" || typeof c === "boolean"
            ? c
            : null,
      ),
    );
    book.push({ name, grid });
  }
  return book;
}

export function checkExcelFile(f: File): string | null {
  if (!/\.(xlsx|xlsm|xls)$/i.test(f.name)) return "Please choose an .xlsx, .xlsm or .xls file.";
  if (f.size > 10 * 1024 * 1024) return "File is larger than 10 MB.";
  return null;
}
