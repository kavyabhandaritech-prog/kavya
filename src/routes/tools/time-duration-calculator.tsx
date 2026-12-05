import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatIntlNumber,
} from "@/components/nexora/calculator-ui";
import { calculateTimeDuration } from "@/lib/calc/date-time-calculators";

export const Route = createFileRoute("/tools/time-duration-calculator")({
  head: () => ({
    meta: [
      { title: "Time Duration Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Calculate exact hours, minutes, and decimal shift duration across same-day, overnight night shifts, or multi-day timestamps with break subtraction.",
      },
      { property: "og:title", content: "Time Duration Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TimeDurationPage,
});

function TimeDurationPage() {
  const [mode, setMode] = useState<"shift" | "datetime">("shift");
  const [startDate, setStartDate] = useState("2026-04-10");
  const [endDate, setEndDate] = useState("2026-04-11");
  const [startTime, setStartTime] = useState("22:00");
  const [endTime, setEndTime] = useState("06:30");
  const [breakMinutes, setBreakMinutes] = useState("30");
  const [assumeOvernightIfEarlier, setAssumeOvernightIfEarlier] = useState(true);

  const result = useMemo(
    () =>
      calculateTimeDuration({
        mode,
        startDate,
        endDate,
        startTime,
        endTime,
        breakMinutes,
        assumeOvernightIfEarlier,
      }),
    [mode, startDate, endDate, startTime, endTime, breakMinutes, assumeOvernightIfEarlier],
  );
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setMode("shift");
    setStartDate("2026-04-10");
    setEndDate("2026-04-11");
    setStartTime("22:00");
    setEndTime("06:30");
    setBreakMinutes("30");
    setAssumeOvernightIfEarlier(true);
  }

  return (
    <ToolShell
      category="Calculators"
      title="Time Duration Calculator"
      intro="Measure elapsed duration between two times or full timestamps, handling overnight shifts across midnight and unpaid breaks cleanly."
      onReset={resetAll}
      instructions={[
        "Choose Shift / Clock Time (automatic overnight wrap) or Full Date & Time for multi-day spans.",
        "Enter Start Time and End Time (and optional unpaid break minutes).",
        "Review hours/minutes/seconds plus decimal hours for timesheet billing.",
      ]}
      limitations={[
        "Does not adjust for Daylight Saving Time (DST) transitions since no timezone offset is assumed.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Time & Shift Inputs">
          <div className="space-y-4">
            <div>
              <span className="text-sm font-medium text-foreground">Mode</span>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 rounded-lg border border-border bg-secondary/40 p-1">
                {(
                  [
                    { id: "shift", label: "Shift / Daily Time" },
                    { id: "datetime", label: "Multi-Day Date + Time" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMode(m.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      mode === m.id
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {mode === "datetime" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <CalcField
                  id="td-sdate"
                  label="Start Date"
                  type="date"
                  inputMode="text"
                  value={startDate}
                  onChange={setStartDate}
                  error={errors["startDate"]}
                />
                <CalcField
                  id="td-edate"
                  label="End Date"
                  type="date"
                  inputMode="text"
                  value={endDate}
                  onChange={setEndDate}
                  error={errors["endDate"]}
                />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <CalcField
                id="td-stime"
                label="Start Time"
                type="time"
                inputMode="text"
                value={startTime}
                onChange={setStartTime}
                error={errors["startTime"]}
              />
              <CalcField
                id="td-etime"
                label="End Time"
                type="time"
                inputMode="text"
                value={endTime}
                onChange={setEndTime}
                error={errors["endTime"]}
              />
            </div>

            <CalcField
              id="td-break"
              label="Unpaid Break to Subtract (Minutes)"
              suffix="min"
              value={breakMinutes}
              onChange={setBreakMinutes}
              error={errors["breakMinutes"]}
              hint="Set to 0 if no break needs to be deducted."
            />

            {mode === "shift" && (
              <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={assumeOvernightIfEarlier}
                  onChange={(e) => setAssumeOvernightIfEarlier(e.target.checked)}
                  className="size-4 rounded border-border accent-brand"
                />
                <span>Treat End Time earlier than Start Time as next day (overnight shift)</span>
              </label>
            )}

            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset defaults
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Net Duration Summary">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Fix the highlighted time or break inputs to calculate duration.
            </p>
          ) : (
            <div className="space-y-5">
              {result.data.crossedMidnight && (
                <div className="rounded-lg border border-border bg-secondary/45 px-3.5 py-2 text-xs font-medium text-foreground">
                  Overnight span detected: crosses midnight into the next calendar day.
                </div>
              )}

              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Net Duration",
                    value: result.data.formattedSummary,
                    sublabel:
                      result.data.breakMinutesApplied > 0
                        ? `After ${result.data.breakMinutesApplied} min break`
                        : "Gross duration",
                    tone: "primary",
                  },
                  {
                    label: "Decimal Hours",
                    value: `${result.data.totalHoursDecimal.toFixed(2)} hrs`,
                    sublabel: "Useful for timesheets & payroll",
                  },
                  {
                    label: "Total Minutes",
                    value: `${formatIntlNumber(result.data.totalMinutes, 2)} min`,
                    sublabel: `${formatIntlNumber(result.data.totalSeconds, 0)} seconds`,
                  },
                ]}
              />

              <CalcFormulaBox
                formula="Net Duration = (End Timestamp − Start Timestamp) − Break Minutes"
                notes={[
                  `Gross shift time before breaks: ${Math.floor(result.data.grossSeconds / 3600)}h ${Math.floor((result.data.grossSeconds % 3600) / 60)}m.`,
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
