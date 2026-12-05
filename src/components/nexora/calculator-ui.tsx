import { useState, type ReactNode } from "react";
import { Calculator } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/toolkit/tool-shell";

export function formatRupees(value: number, decimals = 2): string {
  const formatted = Math.abs(value).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return value < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatIntlNumber(value: number, decimals = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export function CalcField({
  id,
  label,
  value,
  onChange,
  hint,
  error,
  suffix,
  prefix,
  type = "text",
  inputMode = "decimal",
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  hint?: string | undefined;
  error?: string | undefined;
  suffix?: string | undefined;
  prefix?: string | undefined;
  type?: "text" | "date" | "time" | "number";
  inputMode?: "decimal" | "numeric" | "text";
  placeholder?: string | undefined;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative mt-1 flex items-center">
        {prefix && (
          <span className="pointer-events-none absolute left-3 text-xs font-medium text-muted-foreground">
            {prefix}
          </span>
        )}
        <Input
          id={id}
          type={type}
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value)}
          className={`tabular-nums ${prefix ? "pl-7" : ""} ${suffix ? "pr-14" : ""}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 text-xs font-medium text-muted-foreground">
            {suffix}
          </span>
        )}
      </div>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      <FieldError msg={error} />
    </div>
  );
}

export interface CalcMetricItem {
  label: string;
  value: string;
  sublabel?: string;
  tone?: "primary" | "default" | "success" | "muted";
}

export function CalcSummaryGrid({
  items,
  cols = 3,
}: {
  items: CalcMetricItem[];
  cols?: 2 | 3 | 4;
}) {
  const colCls =
    cols === 4
      ? "sm:grid-cols-2 lg:grid-cols-4"
      : cols === 2
        ? "sm:grid-cols-2"
        : "sm:grid-cols-3";

  return (
    <div className={`grid gap-3 ${colCls}`}>
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border border-border bg-secondary/35 px-3.5 py-3">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {item.label}
          </div>
          <div
            className={`mt-1 font-display text-lg font-bold tabular-nums sm:text-xl ${
              item.tone === "primary"
                ? "text-brand"
                : item.tone === "success"
                  ? "text-success"
                  : item.tone === "muted"
                    ? "text-muted-foreground"
                    : "text-foreground"
            }`}
          >
            {item.value}
          </div>
          {item.sublabel && (
            <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{item.sublabel}</div>
          )}
        </div>
      ))}
    </div>
  );
}

export function CalcSplitBar({
  primaryLabel,
  primaryPercent,
  primaryValueText,
  secondaryLabel,
  secondaryPercent,
  secondaryValueText,
}: {
  primaryLabel: string;
  primaryPercent: number;
  primaryValueText: string;
  secondaryLabel: string;
  secondaryPercent: number;
  secondaryValueText: string;
}) {
  const pWidth = Math.max(0, Math.min(100, primaryPercent));
  const sWidth = Math.max(0, Math.min(100, secondaryPercent));
  return (
    <div className="rounded-lg border border-border bg-card p-3.5">
      <div className="flex h-3 w-full overflow-hidden rounded-md bg-secondary">
        <div
          className="h-full bg-brand transition-[width] duration-200"
          style={{ width: `${pWidth}%` }}
          title={`${primaryLabel}: ${pWidth}%`}
        />
        <div
          className="h-full bg-foreground/25 transition-[width] duration-200"
          style={{ width: `${sWidth}%` }}
          title={`${secondaryLabel}: ${sWidth}%`}
        />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-xs bg-brand" aria-hidden="true" />
          <span className="font-medium text-foreground">{primaryLabel}</span>
          <span className="text-muted-foreground">
            {primaryValueText} ({pWidth.toFixed(1)}%)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-xs bg-foreground/25" aria-hidden="true" />
          <span className="font-medium text-foreground">{secondaryLabel}</span>
          <span className="text-muted-foreground">
            {secondaryValueText} ({sWidth.toFixed(1)}%)
          </span>
        </div>
      </div>
    </div>
  );
}

export function CalcFormulaBox({
  title = "Formula & Assumptions",
  formula,
  notes,
  children,
}: {
  title?: string | undefined;
  formula: string;
  notes?: string[] | undefined;
  children?: ReactNode | undefined;
}) {
  return (
    <div className="rounded-lg border border-border bg-secondary/25 p-3.5 text-xs leading-relaxed">
      <div className="flex items-center gap-1.5 font-semibold text-foreground">
        <Calculator className="size-3.5 text-brand" />
        <span>{title}</span>
      </div>
      <p className="mt-1.5 font-mono text-[11px] text-foreground tabular-nums">{formula}</p>
      {notes && notes.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
          {notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

export interface StackedGrowthBarPoint {
  label: string;
  baseValue: number;
  gainValue: number;
  totalValue: number;
}

export function StackedGrowthChart({
  data,
  baseLabel,
  gainLabel,
  formatVal,
}: {
  data: StackedGrowthBarPoint[];
  baseLabel: string;
  gainLabel: string;
  formatVal: (v: number) => string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (data.length === 0) return null;

  const maxTotal = Math.max(1, ...data.map((d) => d.totalValue));
  const chartW = 640;
  const chartH = 220;
  const padL = 12;
  const padR = 12;
  const padT = 16;
  const padB = 28;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const step = innerW / data.length;
  const barW = Math.max(4, Math.min(28, step * 0.68));
  const active = hoverIdx !== null ? data[hoverIdx] : data[data.length - 1];

  return (
    <div className="rounded-lg border border-border bg-card p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <span className="inline-block size-2.5 rounded-xs bg-foreground/25" aria-hidden="true" />
            {baseLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
            <span className="inline-block size-2.5 rounded-xs bg-brand" aria-hidden="true" />
            {gainLabel}
          </span>
        </div>
        {active && (
          <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {active.label}: Total {formatVal(active.totalValue)} ({baseLabel} {formatVal(active.baseValue)} +{" "}
            {gainLabel} {formatVal(active.gainValue)})
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="mt-2 h-48 w-full select-none"
        role="img"
        aria-label="Investment growth chart showing invested principal and estimated returns per year"
      >
        {/* Subtle horizontal baseline */}
        <line
          x1={padL}
          y1={chartH - padB}
          x2={chartW - padR}
          y2={chartH - padB}
          stroke="currentColor"
          className="text-border"
          strokeWidth={1}
        />

        {data.map((pt, idx) => {
          const x = padL + idx * step + (step - barW) / 2;
          const baseH = (pt.baseValue / maxTotal) * innerH;
          const totalH = (pt.totalValue / maxTotal) * innerH;
          const gainH = Math.max(0, totalH - baseH);
          const yBase = chartH - padB - baseH;
          const yGain = yBase - gainH;

          const showTick =
            data.length <= 12 || idx === 0 || idx === data.length - 1 || (idx + 1) % Math.ceil(data.length / 8) === 0;

          return (
            <g
              key={pt.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={yGain}
                width={barW}
                height={Math.max(1, gainH)}
                rx={1.5}
                className="fill-brand transition-opacity"
                opacity={hoverIdx === null || hoverIdx === idx ? 0.92 : 0.45}
              />
              <rect
                x={x}
                y={yBase}
                width={barW}
                height={Math.max(1, baseH)}
                rx={1.5}
                className="fill-foreground/25 transition-opacity"
                opacity={hoverIdx === null || hoverIdx === idx ? 0.9 : 0.45}
              />
              {showTick && (
                <text
                  x={x + barW / 2}
                  y={chartH - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground font-mono text-[10px]"
                >
                  {pt.label.replace("Year ", "Y")}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
