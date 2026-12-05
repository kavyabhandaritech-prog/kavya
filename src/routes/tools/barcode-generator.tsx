import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CopyTextButton } from "@/components/nexora/text-tool-ui";
import { BARCODE_FORMATS, validateBarcodeInput, type BarcodeFormatId } from "@/lib/calc/generators";
import { renderBarcodeSvgString, svgStringToPngBlob } from "@/lib/qr-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/barcode-generator")({
  head: () => ({
    meta: [
      { title: "Barcode Generator — NEXORA" },
      {
        name: "description",
        content:
          "Generate Code 128, Code 39, EAN-13, EAN-8, UPC-A, and ITF-14 barcodes with GS1 check-digit validation and PNG/SVG download.",
      },
      { property: "og:title", content: "Barcode Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: BarcodeGeneratorPage,
});

function BarcodeGeneratorPage() {
  const [format, setFormat] = useState<BarcodeFormatId>("CODE128");
  const [value, setValue] = useState("NEXORA-2026-01");
  const [barWidth, setBarWidth] = useState(2);
  const [barHeight, setBarHeight] = useState(84);
  const [lineColor, setLineColor] = useState("#0f172a");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [displayValue, setDisplayValue] = useState(true);
  const [svgString, setSvgString] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const formatMeta = useMemo(
    () => BARCODE_FORMATS.find((f) => f.id === format) ?? BARCODE_FORMATS[0]!,
    [format],
  );
  const validation = useMemo(() => validateBarcodeInput(format, value), [format, value]);

  useEffect(() => {
    let cancelled = false;
    if (!validation.ok) {
      setSvgString(null);
      setRenderError(null);
      return;
    }

    renderBarcodeSvgString({
      value: validation.data.normalizedValue,
      format,
      lineColor,
      background: bgColor,
      displayValue,
      height: barHeight,
      width: barWidth,
    })
      .then((svg) => {
        if (!cancelled) {
          setSvgString(svg);
          setRenderError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSvgString(null);
          setRenderError(err instanceof Error ? err.message : "Could not generate barcode.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [validation, format, lineColor, bgColor, displayValue, barHeight, barWidth]);

  function handleFormatChange(nextFormat: BarcodeFormatId) {
    setFormat(nextFormat);
    const meta = BARCODE_FORMATS.find((f) => f.id === nextFormat);
    if (meta) setValue(meta.example);
  }

  function resetAll() {
    setFormat("CODE128");
    setValue("NEXORA-2026-01");
    setBarWidth(2);
    setBarHeight(84);
    setLineColor("#0f172a");
    setBgColor("#ffffff");
    setDisplayValue(true);
  }

  function downloadSvg() {
    if (!svgString) return;
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    downloadBlob(blob, `barcode-${format.toLowerCase()}.svg`);
  }

  async function downloadPng() {
    if (!svgString) return;
    const blob = await svgStringToPngBlob(svgString, 2);
    downloadBlob(blob, `barcode-${format.toLowerCase()}.png`);
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="Barcode Generator"
      intro="Generate standard 1D barcodes (Code 128, EAN-13, EAN-8, UPC-A, Code 39, ITF-14) with live GS1 check-digit validation and PNG/SVG download."
      onReset={resetAll}
      instructions={[
        "Choose a barcode symbology (Code 128 for flexible SKUs/IDs, or EAN-13 / UPC-A for retail labels).",
        "Enter your value — for EAN/UPC/ITF-14, omit the final digit to let the tool calculate the exact GS1 Mod-10 check digit.",
        "Adjust bar width, height, or label visibility and download crisp SVG or PNG files.",
      ]}
      limitations={[
        "Retail EAN-13 / UPC-A prefixes must be officially licensed via GS1 before commercial retail distribution.",
        "Always print with a dark foreground on a bright white background and preserve quiet-zone margins for scanner reliability.",
      ]}
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel
            title="Barcode Settings"
            action={
              <Button type="button" size="sm" variant="outline" onClick={() => setValue(formatMeta.example)}>
                Load example
              </Button>
            }
          >
            <div className="space-y-4">
              <div>
                <Label htmlFor="barcode-format">Barcode Format</Label>
                <select
                  id="barcode-format"
                  value={format}
                  onChange={(e) => handleFormatChange(e.target.value as BarcodeFormatId)}
                  className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                >
                  {BARCODE_FORMATS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">{formatMeta.hint}</p>
              </div>

              <div>
                <Label htmlFor="barcode-value">Barcode Value</Label>
                <Input
                  id="barcode-value"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={formatMeta.example}
                  className="mt-1.5 font-mono"
                />
                {!validation.ok && <FieldError msg={validation.errors["value"]} />}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="bc-width" className="text-xs">
                    Bar Thickness ({barWidth}px)
                  </Label>
                  <input
                    id="bc-width"
                    type="range"
                    min={1}
                    max={4}
                    step={0.5}
                    value={barWidth}
                    onChange={(e) => setBarWidth(Number(e.target.value))}
                    className="mt-2 w-full accent-brand"
                  />
                </div>
                <div>
                  <Label htmlFor="bc-height" className="text-xs">
                    Bar Height ({barHeight}px)
                  </Label>
                  <input
                    id="bc-height"
                    type="range"
                    min={40}
                    max={140}
                    step={4}
                    value={barHeight}
                    onChange={(e) => setBarHeight(Number(e.target.value))}
                    className="mt-2 w-full accent-brand"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="bc-line" className="text-xs">
                    Bar Color
                  </Label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id="bc-line"
                      type="color"
                      value={lineColor}
                      onChange={(e) => setLineColor(e.target.value)}
                      className="h-8 w-10 cursor-pointer rounded border border-border bg-card p-0.5"
                    />
                    <span className="font-mono text-xs text-muted-foreground">{lineColor}</span>
                  </div>
                </div>
                <div>
                  <Label htmlFor="bc-bg" className="text-xs">
                    Background
                  </Label>
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      id="bc-bg"
                      type="color"
                      value={bgColor}
                      onChange={(e) => setBgColor(e.target.value)}
                      className="h-8 w-10 cursor-pointer rounded border border-border bg-card p-0.5"
                    />
                    <span className="font-mono text-xs text-muted-foreground">{bgColor}</span>
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={displayValue}
                  onChange={(e) => setDisplayValue(e.target.checked)}
                  className="size-4 accent-brand"
                />
                <span>Display human-readable text below bars</span>
              </label>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <Panel title="Barcode Preview & Download">
            {!validation.ok ? (
              <div className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-10 text-center text-sm text-muted-foreground">
                Enter a valid {formatMeta.label} value on the left to preview your barcode.
              </div>
            ) : renderError ? (
              <p role="alert" className="text-sm text-destructive">
                {renderError}
              </p>
            ) : svgString ? (
              <div className="space-y-5">
                <div className="flex flex-col items-center gap-4">
                  <div className="max-w-full overflow-x-auto rounded-xl border border-border bg-white p-4 shadow-2xs">
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`}
                      alt={`Barcode ${validation.data.normalizedValue}`}
                      className="h-auto max-w-full"
                    />
                  </div>

                  <div className="flex flex-wrap justify-center gap-2">
                    <Button type="button" size="sm" onClick={downloadPng}>
                      <Download className="size-3.5" /> Download PNG
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={downloadSvg}>
                      <Download className="size-3.5" /> Download SVG
                    </Button>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-secondary/25 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Encoded Value (with Check Digit if applicable)
                    </span>
                    <CopyTextButton text={validation.data.normalizedValue} label="Copy value" />
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-semibold text-foreground">
                    {validation.data.normalizedValue}
                  </p>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-muted-foreground">Rendering barcode...</div>
            )}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
