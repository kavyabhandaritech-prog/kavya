#!/usr/bin/env python3
"""
Create two demo workbooks in input/ so you can try the checker:

  sample_ok.xlsx      - everything ties, every check should be green
  sample_errors.xlsx  - BS does not tally, capital/debtors/fixed assets differ

Layout mimics a proprietor's books: BS, PL, CAPITAL, DEP ACC, LIST sheets.
"""
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Font

HERE = Path(__file__).resolve().parent


def build(path: Path, broken: bool) -> None:
    wb = Workbook()

    # ---- P&L (horizontal) ---------------------------------------------------
    pl = wb.active
    pl.title = "PL"
    income = {"By Gross Profit": 600000, "By Interest received": 10000}
    expenses = {"To Salaries": 240000, "To Rent": 120000, "To Depreciation": 50000, "To Office expenses": 30000}
    net_profit = sum(income.values()) - sum(expenses.values())   # 170000
    debit = list(expenses.items()) + [("To Net Profit", net_profit)]
    credit = list(income.items())
    pl.append(["PROFIT AND LOSS ACCOUNT FOR THE YEAR ENDED 31-03-2026"])
    pl.append(["Particulars", "Amount", "Particulars", "Amount"])
    for i in range(max(len(debit), len(credit))):
        d = debit[i] if i < len(debit) else (None, None)
        c = credit[i] if i < len(credit) else (None, None)
        pl.append([*d, *c])
    total = sum(income.values())
    pl.append(["Total", total, "Total", total])

    # ---- Capital account (ledger style) ------------------------------------
    cap = wb.create_sheet("CAPITAL")
    opening, drawings = 500000, 80000
    closing = opening + net_profit - drawings           # 590000
    for row in [
        ["CAPITAL ACCOUNT"],
        ["Particulars", "Amount", "Particulars", "Amount"],
        ["To Drawings", drawings, "By Balance b/d", opening],
        ["To Balance c/d", closing, "By Net Profit", net_profit],
        ["Total", drawings + closing, "Total", opening + net_profit],
    ]:
        cap.append(row)

    # ---- Depreciation schedule ---------------------------------------------
    dep = wb.create_sheet("DEP ACC")
    dep.append(["DEPRECIATION SCHEDULE"])
    dep.append(["Asset", "Rate", "Opening WDV", "Additions", "Depreciation", "Closing WDV"])
    assets = [("Furniture", 0.10, 150000, 0), ("Computers", 0.40, 50000, 0), ("Vehicle", 0.15, 100000, 0)]
    tot = [0, 0, 0, 0]
    for name, rate, op, add in assets:
        d = round((op + add) * rate)
        cl = op + add - d
        dep.append([name, rate, op, add, d, cl])
        tot = [tot[0] + op, tot[1] + add, tot[2] + d, tot[3] + cl]
    dep.append(["Total", None, *tot])
    fixed_assets = tot[3]                                # 250000 (depreciation 50000)

    # ---- Debtors / creditors lists -----------------------------------------
    lst = wb.create_sheet("LIST")
    debtors = [("ABC Traders", 45000), ("XYZ Stores", 30000), ("PQR & Co", 25000)]
    creditors = [("Supplier One", 40000), ("Supplier Two", 20000)]
    lst.append(["LIST OF SUNDRY DEBTORS"])
    for n, a in debtors:
        lst.append([n, a])
    lst.append(["Total Debtors", sum(a for _, a in debtors)])
    lst.append([])
    lst.append(["LIST OF SUNDRY CREDITORS"])
    for n, a in creditors:
        lst.append([n, a])
    lst.append(["Total Creditors", sum(a for _, a in creditors)])

    # ---- Balance sheet (horizontal) ----------------------------------------
    bs = wb.create_sheet("BS", 0)
    sundry_debtors = 100000 if not broken else 105000
    bs_fixed = fixed_assets if not broken else 260000
    bs_capital = closing if not broken else 580000
    cash = 340000
    stock = 160000 if not broken else 150000
    loan = 200000
    creditors_total = 60000
    liab_total = bs_capital + loan + creditors_total
    asset_total = bs_fixed + stock + sundry_debtors + cash
    for row in [
        ["BALANCE SHEET AS AT 31-03-2026"],
        ["Liabilities", "Amount", "Assets", "Amount"],
        ["Capital", bs_capital, "Fixed Assets (as per schedule)", bs_fixed],
        ["Loan from bank", loan, "Closing stock", stock],
        ["Sundry Creditors", creditors_total, "Sundry Debtors", sundry_debtors],
        [None, None, "Cash and bank", cash],
        ["TOTAL", liab_total, "TOTAL", asset_total],
    ]:
        bs.append(row)

    for ws in wb.worksheets:
        ws["A1"].font = Font(bold=True)
        ws.column_dimensions["A"].width = 30
        ws.column_dimensions["C"].width = 30
    wb.save(path)


if __name__ == "__main__":
    (HERE / "input").mkdir(exist_ok=True)
    build(HERE / "input" / "sample_ok.xlsx", broken=False)
    build(HERE / "input" / "sample_errors.xlsx", broken=True)
    print("Created input/sample_ok.xlsx and input/sample_errors.xlsx")
