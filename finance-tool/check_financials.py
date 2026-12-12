#!/usr/bin/env python3
"""
Financial statement checker.

Reads every Excel workbook in input/, runs the checks defined in config.json
(balance sheet tallies, P&L ties to capital, schedules tie to the balance
sheet) and writes a colour-coded Excel report per workbook to output/.

    python check_financials.py                 # uses ./input, ./output, ./config.json
    python check_financials.py --input X --output Y --config Z --tolerance 1

Exit code: 0 = every check passed, 1 = at least one FAIL / NOT FOUND, 2 = no input files.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import re
import sys
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import pandas as pd
from openpyxl import load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent
EXCEL_EXTS = {".xlsx", ".xlsm"}

# Status -> (fill colour, font colour)
STATUS_STYLE = {
    "PASS": ("C6EFCE", "006100"),       # green
    "FAIL": ("FFC7CE", "9C0006"),       # red
    "NOT FOUND": ("FFEB9C", "9C5700"),  # amber: sheet exists but value could not be located
    "SKIPPED": ("EDEDED", "595959"),    # grey: sheet not in this workbook
}


# --------------------------------------------------------------------------- #
# Parsing helpers
# --------------------------------------------------------------------------- #
_LEADING_WORDS = re.compile(r"^(to|by|add|less)\b\s*")


def normalize(text: str) -> str:
    """Lower-case a label and strip punctuation, ledger prefixes (To/By/Add/Less)."""
    s = str(text).lower().replace("&", " and ")
    s = re.sub(r"[/'.’]", "", s)          # a/c -> ac, c/d -> cd, proprietor's -> proprietors
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = _LEADING_WORDS.sub("", s).strip()
    return s


def to_number(value) -> float | None:
    """Convert a cell to a number. Handles '1,23,456.00', '(500)', '₹ 500 Dr', '500 Cr'."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).strip()
    if not s:
        return None
    neg = False
    if s.startswith("(") and s.endswith(")"):
        neg, s = True, s[1:-1]
    s = re.sub(r"(?i)\b(dr|cr)\.?$", "", s)
    s = s.replace("₹", "").replace("Rs.", "").replace("Rs", "").replace(",", "").strip()
    if s.startswith("-"):
        neg, s = not neg, s[1:].strip()
    try:
        num = float(s)
    except ValueError:
        return None
    return -num if neg else num


def is_label(value) -> bool:
    return value is not None and str(value).strip() != "" and to_number(value) is None


# --------------------------------------------------------------------------- #
# Workbook access
# --------------------------------------------------------------------------- #
@dataclass
class Found:
    value: float
    sheet: str
    cell: str
    label: str


class Workbook:
    def __init__(self, path: Path):
        # data_only=True returns the values Excel last calculated for formulas.
        wb = load_workbook(path, data_only=True, read_only=True)
        self.grids: dict[str, pd.DataFrame] = {}
        for ws in wb.worksheets:
            rows = list(ws.iter_rows(min_row=1, min_col=1, values_only=True))
            self.grids[ws.title] = pd.DataFrame(rows)
        wb.close()

    def find_sheet(self, aliases: list[str]) -> str | None:
        names = {normalize(n): n for n in self.grids}
        wanted = [normalize(a) for a in aliases]
        for w in wanted:                    # exact name first
            if w in names:
                return names[w]
        for w in wanted:                    # then a name that starts with / contains the alias
            for n_norm, n in names.items():
                if n_norm.startswith(w + " ") or (len(w) > 3 and w in n_norm):
                    return n
        return None

    def find_value(self, sheet: str, labels: list, default_pick: str = "first") -> Found | None:
        grid = self.grids[sheet]
        for spec in labels:
            if isinstance(spec, str):
                spec = {"label": spec}
            # '*' is a wildcard; each piece around it is normalised like the cell text.
            pattern = "*".join(normalize(part) if part.strip() else "" for part in spec["label"].split("*"))
            occurrence = int(spec.get("occurrence", 1))
            pick = spec.get("pick", default_pick)
            hits = 0
            for r in range(grid.shape[0]):
                for c in range(grid.shape[1]):
                    cell = grid.iat[r, c]
                    if not is_label(cell):
                        continue
                    text = normalize(cell)
                    if not (text == pattern or ("*" in pattern and fnmatch.fnmatch(text, pattern))):
                        continue
                    nums = self._numbers_right_of(grid, r, c)
                    if not nums:
                        continue
                    hits += 1
                    if hits < occurrence:
                        continue
                    col, val = nums[-1] if pick == "last" else nums[0]
                    return Found(val, sheet, f"{get_column_letter(col + 1)}{r + 1}", str(cell).strip())
        return None

    @staticmethod
    def _numbers_right_of(grid: pd.DataFrame, r: int, c: int) -> list[tuple[int, float]]:
        """Numbers to the right of a label, stopping at the next text label in the row."""
        out = []
        for cc in range(c + 1, grid.shape[1]):
            v = grid.iat[r, cc]
            if is_label(v):
                break
            n = to_number(v)
            if n is not None and not pd.isna(n):
                out.append((cc, n))
        return out


# --------------------------------------------------------------------------- #
# Checks
# --------------------------------------------------------------------------- #
def run_checks(wb: Workbook, config: dict, tolerance: float) -> pd.DataFrame:
    rows = []
    for i, check in enumerate(config["checks"], start=1):
        row = {
            "#": i,
            "Category": check.get("category", ""),
            "Check": check["name"],
            "Left source": "",
            "Left value": None,
            "Right source": "",
            "Right value": None,
            "Difference": None,
            "Status": "",
            "Note": "",
        }
        sides = {}
        missing_sheets, missing_values = [], []
        for side in ("left", "right"):
            spec = check[side]
            aliases = config["sheets"].get(spec["sheet"], [spec["sheet"]])
            sheet = wb.find_sheet(aliases)
            if sheet is None:
                missing_sheets.append(spec["sheet"])
                continue
            found = wb.find_value(sheet, spec["labels"], spec.get("pick", "first"))
            if found is None:
                missing_values.append(f"'{sheet}'")
                row[f"{side.title()} source"] = f"{sheet}!?"
                continue
            sides[side] = found
            row[f"{side.title()} source"] = f"{found.sheet}!{found.cell} ({found.label})"
            row[f"{side.title()} value"] = found.value

        if missing_sheets:
            row["Status"] = "SKIPPED"
            row["Note"] = "Sheet not in workbook: " + ", ".join(sorted(set(missing_sheets)))
        elif missing_values:
            row["Status"] = "NOT FOUND"
            row["Note"] = ("Could not find a matching label with a number in " + ", ".join(missing_values)
                           + ". Add the label used in your file to config.json.")
        else:
            a, b = sides["left"].value, sides["right"].value
            if check.get("compare_abs"):
                a, b = abs(a), abs(b)
            diff = round(a - b, 2)
            row["Difference"] = diff
            if abs(diff) <= tolerance:
                row["Status"] = "PASS"
            else:
                row["Status"] = "FAIL"
                row["Note"] = f"Off by {diff:,.2f} (tolerance {tolerance:,.2f})"
        rows.append(row)
    return pd.DataFrame(rows)


# --------------------------------------------------------------------------- #
# Report
# --------------------------------------------------------------------------- #
def write_report(results: pd.DataFrame, source: Path, out_path: Path, tolerance: float) -> None:
    header_rows = 6
    with pd.ExcelWriter(out_path, engine="openpyxl") as writer:
        results.to_excel(writer, sheet_name="Report", index=False, startrow=header_rows)
        ws = writer.sheets["Report"]

        counts = results["Status"].value_counts()
        overall = "ALL CHECKS PASSED" if counts.get("PASS", 0) == len(results) else (
            "ISSUES FOUND" if counts.get("FAIL", 0) or counts.get("NOT FOUND", 0) else "PASSED (some checks skipped)")
        overall_status = "PASS" if overall.startswith(("ALL", "PASSED")) else "FAIL"

        ws["A1"] = "Financial Statement Check Report"
        ws["A1"].font = Font(bold=True, size=14)
        ws["A2"] = f"Source file: {source.name}"
        ws["A3"] = f"Run at: {datetime.now():%d-%b-%Y %H:%M}    Tolerance: {tolerance:,.2f}"
        ws["A4"] = ("Pass: {p}   Fail: {f}   Not found: {n}   Skipped: {s}".format(
            p=counts.get("PASS", 0), f=counts.get("FAIL", 0),
            n=counts.get("NOT FOUND", 0), s=counts.get("SKIPPED", 0)))
        ws["A5"] = overall
        fill, font = STATUS_STYLE[overall_status]
        ws["A5"].fill = PatternFill("solid", fgColor=fill)
        ws["A5"].font = Font(bold=True, color=font)
        ws.merge_cells(start_row=5, start_column=1, end_row=5, end_column=3)

        thin = Side(style="thin", color="BFBFBF")
        border = Border(left=thin, right=thin, top=thin, bottom=thin)
        head_row = header_rows + 1
        for cell in ws[head_row]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="305496")
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            cell.border = border

        cols = list(results.columns)
        num_cols = {cols.index(c) + 1 for c in ("Left value", "Right value", "Difference")}
        status_col = cols.index("Status") + 1
        for r in range(head_row + 1, head_row + 1 + len(results)):
            status = ws.cell(row=r, column=status_col).value
            fill, font = STATUS_STYLE.get(status, ("FFFFFF", "000000"))
            for c in range(1, len(cols) + 1):
                cell = ws.cell(row=r, column=c)
                cell.fill = PatternFill("solid", fgColor=fill)
                cell.border = border
                cell.alignment = Alignment(vertical="top", wrap_text=True)
                if c in num_cols:
                    cell.number_format = "#,##0.00;(#,##0.00);-"
                if c == status_col:
                    cell.font = Font(bold=True, color=font)
                    cell.alignment = Alignment(horizontal="center", vertical="top")

        widths = {"#": 5, "Category": 18, "Check": 42, "Left source": 32, "Left value": 16,
                  "Right source": 32, "Right value": 16, "Difference": 14, "Status": 12, "Note": 48}
        for idx, name in enumerate(cols, start=1):
            ws.column_dimensions[get_column_letter(idx)].width = widths.get(name, 15)
        ws.freeze_panes = ws.cell(row=head_row + 1, column=1)

        legend = writer.book.create_sheet("Legend")
        legend.append(["Status", "Meaning"])
        meanings = {
            "PASS": "Both figures found and agree within the tolerance.",
            "FAIL": "Both figures found but they differ by more than the tolerance.",
            "NOT FOUND": "Sheet exists but the label/number was not located. Update config.json labels.",
            "SKIPPED": "The workbook has no sheet of that type, so the check was not run.",
        }
        for status, text in meanings.items():
            legend.append([status, text])
            fill, font = STATUS_STYLE[status]
            legend.cell(row=legend.max_row, column=1).fill = PatternFill("solid", fgColor=fill)
            legend.cell(row=legend.max_row, column=1).font = Font(bold=True, color=font)
        legend["A1"].font = legend["B1"].font = Font(bold=True)
        legend.column_dimensions["A"].width = 14
        legend.column_dimensions["B"].width = 80


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main() -> int:
    ap = argparse.ArgumentParser(description="Check Excel financial statements and write a colour-coded report.")
    ap.add_argument("--input", type=Path, default=HERE / "input", help="folder with Excel files (default: input/)")
    ap.add_argument("--output", type=Path, default=HERE / "output", help="folder for reports (default: output/)")
    ap.add_argument("--config", type=Path, default=HERE / "config.json", help="checks config (default: config.json)")
    ap.add_argument("--tolerance", type=float, help="allowed rounding difference (overrides config)")
    args = ap.parse_args()

    config = json.loads(args.config.read_text(encoding="utf-8"))
    tolerance = args.tolerance if args.tolerance is not None else float(config.get("tolerance", 1.0))

    files = sorted(p for p in args.input.glob("*")
                   if p.suffix.lower() in EXCEL_EXTS and not p.name.startswith("~$"))
    if not files:
        print(f"No .xlsx/.xlsm files found in {args.input}")
        return 2
    args.output.mkdir(parents=True, exist_ok=True)

    any_issue = False
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    for path in files:
        print(f"\n== {path.name}")
        try:
            wb = Workbook(path)
        except Exception as exc:  # unreadable / corrupt file
            print(f"   ERROR: could not open file: {exc}")
            any_issue = True
            continue
        results = run_checks(wb, config, tolerance)
        for _, row in results.iterrows():
            print(f"   [{row['Status']:^9}] {row['Check']}" + (f"  -> {row['Note']}" if row["Note"] else ""))
        out_path = args.output / f"{path.stem}_check_report_{stamp}.xlsx"
        write_report(results, path, out_path, tolerance)
        print(f"   Report: {out_path}")
        any_issue |= results["Status"].isin(["FAIL", "NOT FOUND"]).any()

    return 1 if any_issue else 0


if __name__ == "__main__":
    sys.exit(main())
