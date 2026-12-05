import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatIntlNumber,
} from "@/components/nexora/calculator-ui";
import { calculateDateDifference } from "@/lib/calc/date-time-calculators";

export const Route = createFileRoute("/tools/date-difference-calculator")({
  head: () => ({
    meta: [
      { title: "Date Difference Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Count days, weeks, months, years, and business working days between two dates with custom weekend and holiday exclusions.",
      },
      { property: "og:title", content: "Date Difference Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DateDifferencePage,
});

const WEEKDAYS = [
  { day: 0, label: "Sun" },
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
];

function DateDifferencePage() {
  const [startDate, setStartDate] = useState("2026-01-01");
  const [endDate, setEndDate] = useState("2026-03-31");
  const [inclusiveEndDate, setInclusiveEndDate] = useState(true);
  const [weekendDays, setWeekendDays] = useState<number[]>([0, 6]);
  const [holidaysText, setHolidaysText] = useState("2026-01-26");

  const result = useMemo(
    () =>
      calculateDateDifference({
        startDate,
        endDate,
        inclusiveEndDate,
        weekendDays,
        holidaysText,
      }),
    [startDate, endDate, inclusiveEndDate, weekendDays, holidaysText],
  );
  const errors = result.ok ? {} : result.errors;

  function toggleWeekendDay(day: number) {
    setWeekendDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort(),
    );
  }

  function swapDates() {
    setStartDate(endDate);
    setEndDate(startDate);
  }

  function resetAll() {
    setStartDate("2026-01-01");
    setEndDate("2026-03-31");
    setInclusiveEndDate(true);
    setWeekendDays([0, 6]);
    setHolidaysText("2026-01-26");
  }

  return (
    <ToolShell
      category="Calculators"
      title="Date Difference Calculator"
      intro="Measure total days, weeks, calendar years/months/days, and working business days between two dates while optionally excluding weekends and holidays."
      onReset={resetAll}
      instructions={[
        "Choose Start Date and End Date (toggle Inclusive End Date if both boundary dates count).",
        "Select which days of the week count as weekends (e.g. Sun only or Sat & Sun).",
        "Optionally enter custom holiday dates (YYYY-MM-DD, separated by commas or newlines) to subtract from working days.",
      ]}
      limitations={[
        "Custom holidays must be entered explicitly in YYYY-MM-DD format; no fixed public-holiday list is assumed because gazetted holidays vary by state and institution.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Date Range & Working-Day Rules">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <CalcField
                id="dd-start"
                label="Start Date"
                type="date"
                inputMode="text"
                value={startDate}
                onChange={setStartDate}
                error={errors["startDate"]}
              />
              <CalcField
                id="dd-end"
                label="End Date"
                type="date"
                inputMode="text"
                value={endDate}
                onChange={setEndDate}
                error={errors["endDate"]}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={inclusiveEndDate}
                  onChange={(e) => setInclusiveEndDate(e.target.checked)}
                  className="size-4 rounded border-border accent-brand"
                />
                <span>Include End Date (+1 day)</span>
              </label>

              <Button type="button" variant="ghost" size="sm" onClick={swapDates}>
                <ArrowLeftRight className="size-3.5" /> Swap dates
              </Button>
            </div>

            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                Exclude Weekends
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w) => {
                  const active = weekendDays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() => toggleWeekendDay(w.day)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-brand bg-brand-soft text-brand-soft-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="dd-holidays" className="text-sm font-medium text-foreground">
                Custom Holidays to Exclude (Optional)
              </label>
              <textarea
                id="dd-holidays"
                rows={2}
                value={holidaysText}
                onChange={(e) => setHolidaysText(e.target.value)}
                placeholder="e.g. 2026-01-26, 2026-08-15"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs text-foreground outline-hidden focus:border-brand"
              />
              {errors["holidaysText"] && (
                <p role="alert" className="mt-1 text-xs text-destructive">
                  {errors["holidaysText"]}
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Enter YYYY-MM-DD dates separated by commas, spaces, or new lines.
              </p>
            </div>

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Date Span Summary">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter valid calendar dates with End Date on or after Start Date to inspect counts.
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Total Days",
                    value: `${formatIntlNumber(result.data.totalDays, 0)} days`,
                    sublabel: result.data.inclusiveEndDate
                      ? "Inclusive of end date"
                      : "Exclusive difference",
                    tone: "primary",
                  },
                  {
                    label: "Weeks Breakdown",
                    value: `${formatIntlNumber(result.data.weeks, 0)}w ${result.data.remainingDays}d`,
                    sublabel: `${result.data.calendarYears}y ${result.data.calendarMonths}m ${result.data.calendarDays}d`,
                  },
                  {
                    label: "Working Days",
                    value: `${formatIntlNumber(result.data.workingDays, 0)} days`,
                    sublabel: `${result.data.weekendDaysCount} weekend + ${result.data.excludedHolidaysCount} holiday(s) excluded`,
                    tone: "success",
                  },
                ]}
              />

              <CalcFormulaBox
                title="Calendar & Working-Day Method"
                formula="Working Days = Total Days in Span − Weekend Days − Unique Non-Weekend Holidays"
                notes={[
                  `Calendar equivalent: ${result.data.calendarYears} year(s), ${result.data.calendarMonths} month(s), ${result.data.calendarDays} day(s).`,
                  "Holidays that fall on an already-excluded weekend day are not double-subtracted.",
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
