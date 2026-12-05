import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  CalcField,
  CalcFormulaBox,
  CalcSummaryGrid,
  formatIntlNumber,
} from "@/components/nexora/calculator-ui";
import { calculateAge } from "@/lib/calc/date-time-calculators";
import { dateToIsoLocal, formatIsoForDisplay } from "@/lib/calc/numbers";

export const Route = createFileRoute("/tools/age-calculator")({
  head: () => ({
    meta: [
      { title: "Age Calculator — NEXORA" },
      {
        name: "description",
        content:
          "Calculate exact calendar age in years, months, and days, total days lived, and next birthday countdown.",
      },
      { property: "og:title", content: "Age Calculator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: AgeCalculatorPage,
});

const DEFAULT_DOB = "1998-06-15";

function AgeCalculatorPage() {
  const [birthDate, setBirthDate] = useState(DEFAULT_DOB);
  const [asOfDate, setAsOfDate] = useState("2026-12-05");
  const [asOfTouched, setAsOfTouched] = useState(false);

  useEffect(() => {
    if (!asOfTouched) {
      const today = dateToIsoLocal(new Date());
      if (today) setAsOfDate(today);
    }
  }, [asOfTouched]);

  const result = useMemo(
    () => calculateAge({ birthDate, asOfDate }),
    [birthDate, asOfDate],
  );
  const errors = result.ok ? {} : result.errors;

  function resetAll() {
    setBirthDate(DEFAULT_DOB);
    setAsOfTouched(false);
    const today = dateToIsoLocal(new Date());
    if (today) setAsOfDate(today);
  }

  return (
    <ToolShell
      category="Calculators"
      title="Age Calculator"
      intro="Calculate exact chronological age in years, months, and days, along with total days lived and a countdown to the next birthday."
      onReset={resetAll}
      instructions={[
        "Select or enter the Date of Birth.",
        "Keep today's date or choose any historical or future Calculation Date.",
        "Review exact years/months/days, total days lived, and days remaining until the next birthday.",
      ]}
      limitations={[
        "Uses exact Gregorian calendar month lengths including leap-year rules.",
        "For February 29 birthdays, non-leap years count toward Feb 28 with a clear note shown.",
      ]}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Dates">
          <div className="space-y-4">
            <CalcField
              id="age-dob"
              label="Date of Birth"
              type="date"
              inputMode="text"
              value={birthDate}
              onChange={setBirthDate}
              error={errors["birthDate"]}
            />

            <CalcField
              id="age-asof"
              label="Calculate Age On Date"
              type="date"
              inputMode="text"
              value={asOfDate}
              onChange={(v) => {
                setAsOfTouched(true);
                setAsOfDate(v);
              }}
              error={errors["asOfDate"]}
              hint="Defaults to today's local date automatically."
            />

            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" onClick={resetAll}>
                Reset to today
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title="Age Breakdown">
          {!result.ok ? (
            <p className="text-sm text-muted-foreground">
              Enter valid calendar dates (where Calculation Date is on or after Date of Birth).
            </p>
          ) : (
            <div className="space-y-5">
              <CalcSummaryGrid
                cols={3}
                items={[
                  {
                    label: "Exact Age",
                    value: `${result.data.years}y ${result.data.months}m ${result.data.days}d`,
                    sublabel: `${result.data.years} years, ${result.data.months} months, ${result.data.days} days`,
                    tone: "primary",
                  },
                  {
                    label: "Total Days Lived",
                    value: formatIntlNumber(result.data.totalDaysLived, 0),
                    sublabel: `${formatIntlNumber(result.data.totalWeeks, 0)} weeks, ${result.data.remainingDaysAfterWeeks} days`,
                  },
                  {
                    label: "Next Birthday Countdown",
                    value: `${formatIntlNumber(result.data.daysUntilNextBirthday, 0)} days`,
                    sublabel: `Turning ${result.data.nextAgeTurning} on ${formatIsoForDisplay(result.data.nextBirthdayIso)}`,
                    tone: "success",
                  },
                ]}
              />

              {result.data.feb29Note && (
                <div className="rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                  {result.data.feb29Note}
                </div>
              )}

              <CalcFormulaBox
                title="Additional Equivalents & Method"
                formula="Calendar Age = Borrow exact days from preceding calendar month when End Day < Birth Day"
                notes={[
                  `Approx. ${formatIntlNumber(result.data.totalMonthsApprox, 0)} completed months and ${result.data.days} extra days.`,
                  `Total hours lived (whole-day basis): ~${formatIntlNumber(result.data.totalDaysLived * 24, 0)} hours.`,
                ]}
              />
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
