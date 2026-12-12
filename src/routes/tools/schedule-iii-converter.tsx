import { createFileRoute } from "@tanstack/react-router";
import { Fragment, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { formatAmount } from "@/lib/calc/finance-checker";
import {
  buildSchedule3Sheets,
  convertToSchedule3,
  HEAD_LABELS,
  headTotal,
  LAYOUT,
  schedule3FileName,
  sectionTotal,
  type Schedule3Result,
} from "@/lib/calc/schedule3";
import { downloadBlob } from "@/lib/xlsx-export";
import { readWorkbookGrids } from "@/lib/xlsx-read";
import { buildStyledWorkbook } from "@/lib/xlsx-styled";

export const Route = createFileRoute("/tools/schedule-iii-converter")({
  head: () => ({
    meta: [
      { title: "Schedule III Converter — NEXORA" },
      {
        name: "description",
        content:
          "Convert a proprietor balance sheet into the Schedule III (Division I) company format with linked notes to accounts.",
      },
      { property: "og:title", content: "Schedule III Converter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Schedule3Page,
});

function Schedule3Page() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; result: Schedule3Result } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load(f: File) {
    setError(null);
    setFile(null);
    if (!/\.(xlsx|xlsm|xls)$/i.test(f.name))
      return setError("Please choose an .xlsx, .xlsm or .xls file.");
    if (f.size > 10 * 1024 * 1024) return setError("File is larger than 10 MB.");
    try {
      const book = await readWorkbookGrids(f);
      setFile({ name: f.name, result: convertToSchedule3(book) });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't read this file.");
    }
  }

  async function download() {
    if (!file) return;
    const entity = file.name.replace(/\.(xlsx|xlsm|xls)$/i, "");
    downloadBlob(
      await buildStyledWorkbook(buildSchedule3Sheets(file.result, entity)),
      schedule3FileName(file.name),
    );
  }

  const r = file?.result;
  return (
    <ToolShell
      category="Excel & Data"
      title="Schedule III Converter"
      intro="Upload a proprietor's final accounts workbook and get the balance sheet in the Companies Act 2013 Schedule III (Division I) format, with notes to accounts linked by formula. Files are processed in your browser."
      onReset={() => {
        setFile(null);
        setError(null);
      }}
      instructions={[
        "Upload a workbook with sheets BS, PL, CAPITAL, DEP ACC and LIST. The BS should be in T-format with a 'Liabilities … Assets' header row.",
        "Review the converted figures and any warnings below.",
        "Download the Excel file: a Balance Sheet sheet whose amounts link to the Notes sheet.",
      ]}
      limitations={[
        "Lines are grouped by keyword (loans, creditors, stock, debtors, cash…). Check the notes and move anything misclassified.",
        "Capital is split into share capital (opening + introduced) and reserves and surplus (profit less drawings).",
        "Authorised capital, MSME split and ageing of payables/receivables aren't in proprietor books, so add those by hand.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <Panel title="1. Upload workbook">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void load(f);
            }}
            className="flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-6 text-sm hover:bg-secondary"
          >
            <Upload className="size-6 text-muted-foreground" />
            <span className="font-medium">{file ? file.name : "Click or drop .xlsx"}</span>
            <span className="text-xs text-muted-foreground">Max 10 MB</span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xlsm,.xls"
            className="hidden"
            data-testid="file-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void load(f);
              e.target.value = "";
            }}
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {error}
            </p>
          )}
          {r && r.warnings.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 rounded-lg bg-amber-50 p-3 pl-6 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {r.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={`Balance Sheet${r?.asAt ? ` as at ${r.asAt}` : ""}`}
          action={
            r && (
              <Button onClick={() => void download()}>
                <Download /> Download Schedule III Excel
              </Button>
            )
          }
        >
          {!r ? (
            <p className="text-sm text-muted-foreground">
              Upload a workbook to see the converted balance sheet.
            </p>
          ) : (
            <table className="w-full text-sm" data-testid="schedule3-table">
              <tbody>
                {LAYOUT.map((section, si) => (
                  <SectionRows key={section.section} r={r} si={si as 0 | 1} />
                ))}
              </tbody>
            </table>
          )}
          {r && <p className="mt-3 text-xs text-muted-foreground">All amounts in Rs.</p>}
        </Panel>
      </div>
    </ToolShell>
  );
}

function SectionRows({ r, si }: { r: Schedule3Result; si: 0 | 1 }) {
  const section = LAYOUT[si]!;
  return (
    <>
      <tr>
        <td colSpan={2} className="pt-4 font-semibold text-foreground">
          {section.section}
        </td>
      </tr>
      {section.groups.map((g) => (
        <Fragment key={g.title}>
          <tr>
            <td colSpan={2} className="pt-2 text-xs font-semibold text-muted-foreground">
              {g.title}
            </td>
          </tr>
          {g.heads.map((h) => (
            <tr key={h} className="border-t border-border">
              <td className="py-1 pl-4">{HEAD_LABELS[h]}</td>
              <td className="py-1 text-right tabular-nums">{formatAmount(headTotal(r, h))}</td>
            </tr>
          ))}
        </Fragment>
      ))}
      <tr className="border-t-2 border-foreground/30 font-semibold">
        <td className="py-1.5">TOTAL</td>
        <td className="py-1.5 text-right tabular-nums">{formatAmount(sectionTotal(r, si))}</td>
      </tr>
    </>
  );
}
