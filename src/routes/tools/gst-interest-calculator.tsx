import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Download, Info, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  computeInterest,
  defaultDueDate,
  getGstFyMeta,
  GST_RETURN_SCHEMES,
  periodLabel,
  periodsForFY,
  validateEntry,
  validateRate,
  type InterestEntryInput,
  type InterestType,
} from "@/lib/calc/gst-interest";
import { formatINR, formatIsoForDisplay, parseIsoDate } from "@/lib/calc/numbers";
import { buildWorkbook, downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/gst-interest-calculator")({
  head: () => ({
    meta: [
      { title: "GST Interest Calculator (Section 50) — NEXORA" },
      { name: "description", content: "Interest on late GST payment and excess ITC with editable rates, configurable due dates and transparent day-count workings." },
      { property: "og:title", content: "GST Interest Calculator — NEXORA" },
      { property: "og:description", content: "Section 50 interest with configurable due dates and full workings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GstPage,
});

const FY_YEARS = Array.from({ length: 12 }, (_, i) => 2017 + i);
const selectCls = "mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const TYPE_LABEL: Record<InterestType, string> = { delayed: "Delayed tax payment", itc: "Excess ITC utilised" };

type Stored = Omit<InterestEntryInput, "startDate"> & { overrideStart?: string };

function GstPage() {
  const [fy, setFy] = useState(2025);
  const [schemeId, setSchemeId] = useState<(typeof GST_RETURN_SCHEMES)[number]["id"]>("monthly_20");
  const [ratePay, setRatePay] = useState("18");
  const [rateItc, setRateItc] = useState("18");
  const [dueDay, setDueDay] = useState("20");
  const [basis, setBasis] = useState<365 | 366>(365);
  const [scheduleEdits, setScheduleEdits] = useState<Record<string, string>>({});
  const [entries, setEntries] = useState<Stored[]>([]);
  const [isSample, setIsSample] = useState(false);

  const fyMeta = getGstFyMeta(fy);
  const periods = periodsForFY(fy);
  const dueDayNum = Number(dueDay);
  const dueDayErr = !/^\d{1,2}$/.test(dueDay) || dueDayNum < 1 || dueDayNum > 31 ? "Enter a day from 1 to 31." : null;
  const dueFor = (p: string) => scheduleEdits[p] ?? defaultDueDate(p, dueDayErr ? 20 : dueDayNum);
  const invalidSchedulePeriods = periods.filter((p) => parseIsoDate(dueFor(p)) === null);

  const [form, setForm] = useState({ period: periods[0]!, type: "delayed" as InterestType, amount: "", endDate: "", overrideStart: "" });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const rateErrs = { pay: validateRate(ratePay), itc: validateRate(rateItc) };
  const settingsOk = !rateErrs.pay && !rateErrs.itc && !dueDayErr && invalidSchedulePeriods.length === 0;

  function onSchemeChange(id: (typeof GST_RETURN_SCHEMES)[number]["id"]) {
    setSchemeId(id);
    const found = GST_RETURN_SCHEMES.find((s) => s.id === id);
    if (found && found.dueDay !== null) {
      setDueDay(String(found.dueDay));
    }
  }

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const usingOverride = form.overrideStart.trim() !== "";
    const start = usingOverride ? form.overrideStart : dueFor(form.period);
    const v = validateEntry({ amount: form.amount, endDate: form.endDate, startDate: start });
    const errs: Record<string, string> = { ...v.errors };
    if (v.errors.startDate) {
      if (usingOverride) {
        errs["overrideStart"] = v.errors.startDate;
      } else {
        errs["scheduleStart"] = `Schedule due date for ${periodLabel(form.period)} is invalid. Fix it in the Due date schedule or enter an override date.`;
      }
      delete errs["startDate"];
    }
    setFormErrors(errs);
    if (Object.keys(errs).length || v.amount === undefined) return;
    const item: Stored = {
      id: crypto.randomUUID(),
      period: form.period,
      type: form.type,
      amount: v.amount,
      endDate: form.endDate,
      startSource: usingOverride ? "override" : "schedule",
    };
    if (usingOverride) item.overrideStart = form.overrideStart;
    setEntries([...entries, item]);
    setIsSample(false);
    setForm({ ...form, amount: "", endDate: "", overrideStart: "" });
  }

  function loadSample() {
    setFy(2024);
    setSchemeId("monthly_20");
    setDueDay("20");
    setRatePay("18");
    setRateItc("18");
    setBasis(365);
    setScheduleEdits({ "2024-04": "2024-05-22" });
    setForm({ period: "2024-04", type: "delayed", amount: "", endDate: "", overrideStart: "" });
    setFormErrors({});
    setEntries([
      {
        id: "sample-1",
        period: "2024-04",
        type: "delayed",
        amount: 125_000,
        endDate: "2024-06-10",
        startSource: "schedule",
      },
      {
        id: "sample-2",
        period: "2024-05",
        type: "itc",
        amount: 40_000,
        endDate: "2024-07-15",
        startSource: "override",
        overrideStart: "2024-06-20",
      },
    ]);
    setIsSample(true);
  }

  const settings = { ratePayment: Number(ratePay), rateItc: Number(rateItc), dayBasis: basis };
  const workings = useMemo(() => {
    if (!settingsOk) return [];
    return entries.map((s) =>
      computeInterest({ ...s, startDate: s.overrideStart ?? dueFor(s.period) }, settings),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, ratePay, rateItc, basis, dueDay, scheduleEdits, settingsOk]);
  const total = workings.reduce((a, w) => a + w.interest, 0);

  async function exportXlsx() {
    const rows = workings.map((w) => [
      periodLabel(w.entry.period),
      TYPE_LABEL[w.entry.type],
      w.entry.amount,
      w.entry.startDate,
      w.entry.startSource === "override" ? "Per-entry override" : scheduleEdits[w.entry.period] ? "Notified / Custom schedule" : "Default schedule day",
      w.entry.endDate,
      w.days,
      w.rate,
      basis,
      Number(w.interestExact.toFixed(4)),
      w.interest,
      w.formula,
    ]);
    const blob = await buildWorkbook([
      {
        name: "Interest workings",
        widths: [10, 22, 14, 12, 24, 12, 8, 8, 8, 14, 12, 50],
        rows: [
          ["Period", "Type", "Amount (₹)", "Start date", "Start date source", "Paid / reversed on", "Days", "Rate %", "Day basis", "Interest (exact)", "Interest (₹)", "Working"],
          ...rows,
          [],
          ["", "", "", "", "", "", "", "", "", "Total", Number(total.toFixed(2))],
        ],
      },
      {
        name: "Assumptions",
        widths: [40, 28],
        rows: [
          ["Financial year", fyMeta.label],
          ["Year classification", fyMeta.classificationLabel],
          ["Return category preset", GST_RETURN_SCHEMES.find((s) => s.id === schemeId)?.label ?? "Custom"],
          ["Rate on delayed payment % p.a.", Number(ratePay)],
          ["Rate on excess ITC % p.a.", Number(rateItc)],
          ["Default due day of following month", dueDayNum],
          ["Day count basis", basis],
          ["Days counted", "Day after start date up to and including payment date"],
          [],
          ["Period", "Due date used", "Edited?"],
          ...periods.map((p) => [periodLabel(p), dueFor(p), scheduleEdits[p] ? "Yes (notified/custom)" : "Default"]),
        ],
      },
    ]);
    downloadBlob(blob, `gst-interest-FY${fy}-${String(fy + 1).slice(2)}.xlsx`);
  }

  function resetAll() {
    setFy(2025);
    setSchemeId("monthly_20");
    setRatePay("18");
    setRateItc("18");
    setDueDay("20");
    setBasis(365);
    setScheduleEdits({});
    setEntries([]);
    setIsSample(false);
    setForm({ period: periodsForFY(2025)[0]!, type: "delayed", amount: "", endDate: "", overrideStart: "" });
    setFormErrors({});
  }

  return (
    <ToolShell
      category="Professional & Accounting Tools"
      title="GST Interest Calculator"
      intro="Interest under Section 50 of the CGST Act: on tax paid late in cash, and on ITC wrongly availed and utilised. Select any historical or active Financial Year and adjust due dates or rates to match applicable CBIC notifications."
      onReset={resetAll}
      instructions={[
        "Select the Financial Year and return scheme (Monthly 20th / QRMP 22nd or 24th / Custom) and confirm interest rates.",
        "Edit any individual month in the Due date schedule when CBIC issued a notified extension.",
        "Add delayed tax or excess ITC entries (or click Load sample) and download the Excel workings report.",
      ]}
      limitations={[
        "Historical extensions and waivers (e.g. COVID-19 staggered due dates or amnesty notifications) are not auto-guessed — apply the exact notified due date in the schedule.",
        "Section 50(3) excess ITC interest applies only where wrongly availed ITC is actually utilised; verify electronic credit ledger balances separately.",
      ]}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={loadSample}>
            <Play /> Load sample (demo)
          </Button>
          {isSample && (
            <span className="rounded-md bg-warning px-2.5 py-1 text-xs font-medium text-warning-foreground">
              Sample Data Loaded — For Demonstration Only
            </span>
          )}
        </div>
        <span
          className={`rounded-md px-2.5 py-1 text-xs font-medium ${
            fyMeta.isHistorical
              ? "bg-warning text-warning-foreground"
              : "bg-accent text-accent-foreground"
          }`}
        >
          {fyMeta.classificationLabel}
        </span>
      </div>

      <div className="mb-6 flex items-start gap-2 rounded-lg border border-border bg-secondary/50 p-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>
          <strong className="text-foreground">{fyMeta.label}:</strong> {fyMeta.advisoryNote}
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Assumptions">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="fy">Financial year</Label>
              <select
                id="fy"
                className={selectCls}
                value={fy}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  setFy(y);
                  setForm({ ...form, period: periodsForFY(y)[0]! });
                }}
              >
                {FY_YEARS.map((y) => (
                  <option key={y} value={y}>
                    FY {y}-{String(y + 1).slice(2)} {y <= 2024 ? "(Historical)" : "(Active)"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="basis">Day count basis</Label>
              <select id="basis" className={selectCls} value={basis} onChange={(e) => setBasis(Number(e.target.value) as 365 | 366)}>
                <option value={365}>365 days</option>
                <option value={366}>366 days</option>
              </select>
            </div>
            <div>
              <Label htmlFor="rp">Rate on delayed payment (% p.a.)</Label>
              <Input id="rp" className="mt-1 tabular-nums" inputMode="decimal" value={ratePay} onChange={(e) => setRatePay(e.target.value)} />
              <p className="mt-1 text-xs text-muted-foreground">Sec 50(1) — notified at 18%</p>
              <FieldError msg={rateErrs.pay ?? undefined} />
            </div>
            <div>
              <Label htmlFor="ri">Rate on excess ITC (% p.a.)</Label>
              <Input id="ri" className="mt-1 tabular-nums" inputMode="decimal" value={rateItc} onChange={(e) => setRateItc(e.target.value)} />
              <p className="mt-1 text-xs text-muted-foreground">Sec 50(3) — notified rate is 18% (retrospective w.e.f. Jul 2017); 24% statutory cap.</p>
              <FieldError msg={rateErrs.itc ?? undefined} />
            </div>
            <div>
              <Label htmlFor="scheme">Return scheme / due-day preset</Label>
              <select
                id="scheme"
                className={selectCls}
                value={schemeId}
                onChange={(e) => onSchemeChange(e.target.value as (typeof GST_RETURN_SCHEMES)[number]["id"])}
              >
                {GST_RETURN_SCHEMES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="dd">Default due day (following month)</Label>
              <Input
                id="dd"
                className="mt-1 tabular-nums"
                inputMode="numeric"
                value={dueDay}
                onChange={(e) => {
                  setDueDay(e.target.value);
                  setSchemeId("custom");
                }}
              />
              <FieldError msg={dueDayErr ?? undefined} />
            </div>
          </div>
        </Panel>

        <Panel
          title="Due date schedule (editable overrides)"
          action={
            Object.keys(scheduleEdits).length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setScheduleEdits({})}>
                Reset to default day
              </Button>
            )
          }
        >
          <p className="mb-3 text-xs text-muted-foreground">
            Edit any month to apply an extended notified due date. Entries without a manual override automatically pick up changes here.
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {periods.map((p) => {
              const val = dueFor(p);
              const bad = parseIsoDate(val) === null;
              return (
                <label key={p} className="text-xs">
                  <span className={scheduleEdits[p] ? "font-semibold text-success" : "text-muted-foreground"}>
                    {periodLabel(p)}
                    {scheduleEdits[p] ? " · notified/edited" : ""}
                  </span>
                  <Input
                    type="date"
                    aria-label={`Due date for ${periodLabel(p)}`}
                    value={val}
                    aria-invalid={bad}
                    className="mt-0.5 h-8 text-xs tabular-nums"
                    onChange={(e) => setScheduleEdits({ ...scheduleEdits, [p]: e.target.value })}
                  />
                </label>
              );
            })}
          </div>
          {invalidSchedulePeriods.length > 0 && (
            <FieldError msg={`Enter valid YYYY-MM-DD dates in the schedule for: ${invalidSchedulePeriods.map(periodLabel).join(", ")}.`} />
          )}
        </Panel>

        <Panel title="Add a late payment">
          <form onSubmit={addEntry} noValidate className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="period">Tax period</Label>
              <select id="period" className={selectCls} value={form.period} onChange={(e) => setForm({ ...form, period: e.target.value })}>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {periodLabel(p)}
                  </option>
                ))}
              </select>
              <FieldError msg={formErrors["scheduleStart"]} />
            </div>
            <div>
              <Label htmlFor="type">Type</Label>
              <select id="type" className={selectCls} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as InterestType })}>
                <option value="delayed">{TYPE_LABEL.delayed}</option>
                <option value="itc">{TYPE_LABEL.itc}</option>
              </select>
            </div>
            <div>
              <Label htmlFor="amt">Tax amount (₹)</Label>
              <Input
                id="amt"
                className="mt-1 tabular-nums"
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {form.type === "delayed" ? "Net cash tax paid late u/s 50(1)" : "ITC wrongly availed and utilised"}
              </p>
              <FieldError msg={formErrors["amount"]} />
            </div>
            <div>
              <Label htmlFor="end">Payment / reversal date</Label>
              <Input id="end" type="date" className="mt-1 tabular-nums" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              <FieldError msg={formErrors["endDate"]} />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="start">
                {form.type === "delayed" ? "Due date (optional per-entry override)" : "Date of utilisation (optional override)"}
              </Label>
              <Input
                id="start"
                type="date"
                className="mt-1 max-w-56 tabular-nums"
                value={form.overrideStart}
                onChange={(e) => setForm({ ...form, overrideStart: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted-foreground">Schedule date: {dueFor(form.period)}</p>
              <FieldError msg={formErrors["overrideStart"]} />
            </div>
            <div>
              <Button type="submit" disabled={!settingsOk}>
                Add entry
              </Button>
            </div>
          </form>
        </Panel>

        <Panel
          title="Interest computation"
          action={
            workings.length > 0 && (
              <Button size="sm" variant="outline" onClick={exportXlsx}>
                <Download /> Download Excel report
              </Button>
            )
          }
        >
          {!settingsOk ? (
            <p className="text-sm text-destructive">Fix the highlighted assumptions or due-date schedule entries to view the computation.</p>
          ) : workings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No entries yet. Add a late payment on the left or click Load sample above.</p>
          ) : (
            <div className="space-y-3">
              {workings.map((w) => (
                <div key={w.entry.id} className="rounded-lg border border-border p-3 text-sm" data-testid="interest-row">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">
                        {periodLabel(w.entry.period)} · {TYPE_LABEL[w.entry.type]}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {w.entry.type === "delayed" ? "Due" : "Utilised"} {formatIsoForDisplay(w.entry.startDate)}
                        {w.entry.startSource === "override"
                          ? " (override)"
                          : scheduleEdits[w.entry.period]
                            ? " (notified/edited)"
                            : ""}{" "}
                        → paid {formatIsoForDisplay(w.entry.endDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold tabular-nums text-primary">₹{formatINR(w.interest)}</span>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Remove entry"
                        onClick={() => {
                          setEntries(entries.filter((x) => x.id !== w.entry.id));
                          setIsSample(false);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 font-mono text-xs">{w.formula}</p>
                  <p className="text-xs text-muted-foreground">{w.note}</p>
                </div>
              ))}
              <div className="flex justify-between border-t border-border pt-3 font-semibold tabular-nums">
                <span>Total interest</span>
                <span data-testid="total-interest">₹{formatINR(total)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Formula: Amount × Rate × Days ÷ {basis}. Days run from the day after the start date up to and including the payment date. Each line is rounded to the paisa.
              </p>
            </div>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}

