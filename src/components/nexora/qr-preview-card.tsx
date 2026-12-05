import { useEffect, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel } from "@/components/toolkit/tool-shell";
import { CopyTextButton } from "@/components/nexora/text-tool-ui";
import { dataUrlToPngBlob, renderQrCodeOutputs } from "@/lib/qr-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export function QrCodeWorkspace({
  payload,
  payloadLabel = "Encoded Payload",
  downloadPrefix,
  allowSvgDownload = true,
  allowColorAndSize = true,
  notice,
  emptyHint,
}: {
  payload: string | null;
  payloadLabel?: string | undefined;
  downloadPrefix: string;
  allowSvgDownload?: boolean | undefined;
  allowColorAndSize?: boolean | undefined;
  notice?: ReactNode | undefined;
  emptyHint: string;
}) {
  const [size, setSize] = useState(280);
  const [fgColor, setFgColor] = useState("#0f172a");
  const [bgColor, setBgColor] = useState("#ffffff");
  const [ecl, setEcl] = useState<"M" | "Q" | "H">("M");
  const [rendered, setRendered] = useState<{ svg: string; png: string } | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!payload) {
      setRendered(null);
      setRenderError(null);
      return;
    }

    renderQrCodeOutputs(payload, {
      size,
      fgColor,
      bgColor,
      errorCorrectionLevel: ecl,
    })
      .then((res) => {
        if (!cancelled) {
          setRendered({ svg: res.svgString, png: res.pngDataUrl });
          setRenderError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRendered(null);
          setRenderError(err instanceof Error ? err.message : "Could not generate QR code.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [payload, size, fgColor, bgColor, ecl]);

  function downloadPng() {
    if (!rendered) return;
    downloadBlob(dataUrlToPngBlob(rendered.png), `${downloadPrefix}.png`);
  }

  function downloadSvg() {
    if (!rendered) return;
    const blob = new Blob([rendered.svg], { type: "image/svg+xml;charset=utf-8" });
    downloadBlob(blob, `${downloadPrefix}.svg`);
  }

  return (
    <Panel title="QR Preview & Download">
      {notice && <div className="mb-4">{notice}</div>}

      {!payload ? (
        <div className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-10 text-center text-sm text-muted-foreground">
          {emptyHint}
        </div>
      ) : (
        <div className="space-y-5">
          {allowColorAndSize && (
            <div className="grid gap-3 rounded-lg border border-border bg-secondary/30 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="qr-size" className="text-xs">
                  Size ({size} px)
                </Label>
                <input
                  id="qr-size"
                  type="range"
                  min={160}
                  max={512}
                  step={16}
                  value={size}
                  onChange={(e) => setSize(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                />
              </div>

              <div>
                <Label htmlFor="qr-fg" className="text-xs">
                  Foreground
                </Label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="qr-fg"
                    type="color"
                    value={fgColor}
                    onChange={(e) => setFgColor(e.target.value)}
                    className="h-8 w-10 cursor-pointer rounded border border-border bg-card p-0.5"
                  />
                  <span className="font-mono text-xs text-muted-foreground">{fgColor}</span>
                </div>
              </div>

              <div>
                <Label htmlFor="qr-bg" className="text-xs">
                  Background
                </Label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    id="qr-bg"
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="h-8 w-10 cursor-pointer rounded border border-border bg-card p-0.5"
                  />
                  <span className="font-mono text-xs text-muted-foreground">{bgColor}</span>
                </div>
              </div>

              <div>
                <Label htmlFor="qr-ecl" className="text-xs">
                  Error Correction
                </Label>
                <select
                  id="qr-ecl"
                  value={ecl}
                  onChange={(e) => setEcl(e.target.value as "M" | "Q" | "H")}
                  className="mt-1 h-8 w-full rounded border border-input bg-background px-2 text-xs text-foreground"
                >
                  <option value="M">Medium (15%)</option>
                  <option value="Q">Quartile (25%)</option>
                  <option value="H">High (30%)</option>
                </select>
              </div>
            </div>
          )}

          {renderError ? (
            <p role="alert" className="text-sm text-destructive">
              {renderError}
            </p>
          ) : rendered ? (
            <div className="flex flex-col items-center gap-4">
              <div className="rounded-xl border border-border bg-white p-3 shadow-2xs">
                <img
                  src={rendered.png}
                  alt="Generated QR Code preview"
                  width={Math.min(280, size)}
                  height={Math.min(280, size)}
                  className="h-auto max-w-full"
                />
              </div>

              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" size="sm" onClick={downloadPng}>
                  <Download className="size-3.5" /> Download PNG
                </Button>
                {allowSvgDownload && (
                  <Button type="button" size="sm" variant="outline" onClick={downloadSvg}>
                    <Download className="size-3.5" /> Download SVG
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-muted-foreground">Rendering QR code...</div>
          )}

          <div className="rounded-lg border border-border bg-secondary/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {payloadLabel}
              </span>
              <CopyTextButton text={payload} label="Copy payload" />
            </div>
            <p className="mt-1.5 break-all font-mono text-xs text-foreground">{payload}</p>
          </div>
        </div>
      )}
    </Panel>
  );
}
