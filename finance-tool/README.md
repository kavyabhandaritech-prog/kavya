# Finance Tool: Financial Statement Checker

Reads every Excel workbook in `input/`, checks that the statements tie up, and
writes a colour-coded Excel report for each workbook to `output/`.

| Colour | Status | Meaning |
|---|---|---|
| 🟩 Green | **PASS** | Both figures were found and agree within the tolerance |
| 🟥 Red | **FAIL** | Both figures were found but they differ |
| 🟨 Amber | **NOT FOUND** | The sheet exists but the figure couldn't be located (add your label to `config.json`) |
| ⬜ Grey | **SKIPPED** | The workbook has no sheet of that type (e.g. no `LIST` tab) |

## Checks

| Category | Check |
|---|---|
| Balance Sheet | Liabilities total = Assets total |
| P&L vs Capital | Net profit/loss in P&L = profit/loss credited in the Capital account |
| P&L vs Capital | Capital account closing balance (Balance c/d) = Capital in the BS |
| Schedules vs BS | Depreciation schedule closing WDV total = Fixed assets in the BS |
| Schedules vs BS | Debtors list total = Sundry debtors in the BS |
| Schedules vs BS | Creditors list total = Sundry creditors in the BS |

Differences up to ₹1 are treated as rounding (change `tolerance` in `config.json` or pass `--tolerance`).

## Web version

The same checks run in the web app as the **Finance Checker** tool
(Excel & Data → Finance Checker, at `/tools/finance-checker`). There you upload
a workbook in the browser and download the same colour-coded report. The web
tool is a TypeScript port in `src/lib/calc/finance-checker.ts`, and it reads
**this folder's `config.json`**. A label you add there applies to both the
script and the web tool once the app is rebuilt.

## Setup

You need Python 3.9 or newer.

```bash
cd finance-tool
pip install -r requirements.txt
```

## Usage

1. Copy your `.xlsx` / `.xlsm` workbooks into `input/`.
2. Run:

   ```bash
   python check_financials.py
   ```

3. Open the reports in `output/`, which are named `<workbook>_check_report_<date_time>.xlsx`.
   The **Report** sheet shows, for every check, the exact cell each figure was
   read from (e.g. `BS!B7 (TOTAL)`), both values, the difference and the status.

The console prints the same summary. The exit code is `0` when nothing failed,
`1` when any check is FAIL / NOT FOUND, and `2` when `input/` has no workbooks.

Options:

```bash
python check_financials.py --input path/to/files --output path/to/reports --config my_config.json --tolerance 10
```

### Try it with sample data

```bash
python make_sample.py
```

```bash
python check_financials.py
```

This creates `input/sample_ok.xlsx`, where every check passes, and
`input/sample_errors.xlsx`, which has four planted mistakes that show up red.

## Expected workbook layout

The tool is built for proprietor-style books with these tabs (names are matched
loosely, case-insensitive):

| Role | Sheet names recognised |
|---|---|
| Balance sheet | `BS`, `Balance Sheet` |
| Profit & loss | `PL`, `P&L`, `Profit and Loss`, `Trading & PL` |
| Capital account | `CAPITAL`, `Capital A/c` |
| Depreciation schedule | `DEP ACC`, `Depreciation`, `Fixed Assets` |
| Debtor/creditor lists | `LIST`, `Schedule` |

Figures are found **by label, not by fixed cell address**, so horizontal
(T-format) and vertical layouts both work. For each check the tool:

1. finds a cell whose text matches a label such as `Sundry Debtors` or `Total`,
   ignoring case, punctuation and `To` / `By` / `Add:` / `Less:` prefixes
   (so `To Balance c/d` matches `balance cd`);
2. takes the number to the right of it in the same row, stopping at the next
   text cell so it never reads across into the other side of a T-format sheet.
   With `"pick": "last"` it takes the last number before that point, which is
   useful for an outer-column total or the closing-WDV column of a depreciation
   schedule.

Numbers stored as text are handled too: `1,23,456.00`, `(500)`, `₹ 2,000 Dr`.

## Adapting to your files (`config.json`)

If a check comes back **NOT FOUND**, your workbook uses a label the config
doesn't know yet. Open `config.json` and add it to that check's `labels` list.
Labels are tried in order, and the first one that has a number wins.

```json
{
  "category": "Schedules vs BS",
  "name": "Debtors list total = Sundry debtors in BS",
  "left":  { "sheet": "list", "labels": ["total debtors", "total of debtors"] },
  "right": { "sheet": "bs", "pick": "last", "labels": ["sundry debtors", "trade receivables"] }
}
```

The label rules are:

- **Exact match** is the default: `"total"` matches only a cell that says *Total*,
  not *Total fixed assets*.
- **Wildcard**: `"fixed assets*"` matches *Fixed Assets (as per schedule)*.
- **Nth match**: `{"label": "total", "occurrence": 2}` uses the second *Total* on
  the sheet. In a T-format BS that's the assets-side total.
- Set `"compare_abs": true` on a check to ignore sign, e.g. a net loss shown as
  a positive number on both sides.
- Sheet keys (`bs`, `pl`, `capital`, `dep`, `list`) map to name aliases under `"sheets"`.

You can add new checks by appending entries to `"checks"`. Any two figures
anywhere in the workbook can be compared.

## Notes and limits

- Formulas are read using the **values Excel last saved**. If a workbook was
  produced by a script and never opened and saved in Excel, formula cells have no
  stored value. Open the file in Excel, save it, and run the tool again.
- Old `.xls` files aren't supported. Save them as `.xlsx` first.
- Files in `input/` and `output/` are git-ignored so client data isn't committed.
