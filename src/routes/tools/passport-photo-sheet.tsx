import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Grid2x2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { computePassportSheetLayout, PASSPORT_PAPER_SPECS } from "@/lib/calc/image-tools";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { DecodedBrowserImage } from "@/lib/image-browser";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/passport-photo-sheet")({
  head: () => ({
    meta: [
      { title: "Passport Photo Sheet Maker — NEXORA" },
      {
        name: "description",
        content: "Arrange custom-sized ID or passport photos onto printable 4x6, A4, 5x7, or A5 sheets and export PDF or JPG.",
      },
      { property: "og:title", content: "Passport Photo Sheet Maker — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PassportPhotoSheetPage,
});

const EXAMPLE_PHOTO_SIZES = [
  { label: "35 x 45 mm (Common ICAO / India)", w: 35, h: 45 },
  { label: "51 x 51 mm (2 x 2 inch)", w: 50.8, h: 50.8 },
  { label: "35 x 35 mm (Square Form)", w: 35, h: 35 },
  { label: "25 x 35 mm (Stamp Size)", w: 25, h: 35 },
];

function PassportPhotoSheetPage() {
  const [source, setSource] = useState<DecodedBrowserImage | null>(null);
  const [photoWidthMm, setPhotoWidthMm] = useState("35");
  const [photoHeightMm, setPhotoHeightMm] = useState("45");
  const [paperId, setPaperId] = useState<"4x6" | "a4" | "5x7" | "a5">("4x6");
  const [gapMm, setGapMm] = useState("4");
  const [marginMm, setMarginMm] = useState("6");
  const [copiesInput, setCopiesInput] = useState("8");
  const [showCutMarks, setShowCutMarks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    imageBlob: Blob;
    imagePreviewUrl: string;
    pdfBytes: Uint8Array;
    imageWidthPx: number;
    imageHeightPx: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (source) URL.revokeObjectURL(source.objectUrl);
    };
  }, [source]);

  useEffect(() => {
    return () => {
      if (result) URL.revokeObjectURL(result.imagePreviewUrl);
    };
  }, [result]);

  const paper = PASSPORT_PAPER_SPECS.find((p) => p.id === paperId) ?? PASSPORT_PAPER_SPECS[0]!;
  const layout = useMemo(() => {
    return computePassportSheetLayout({
      paperWidthMm: paper.widthMm,
      paperHeightMm: paper.heightMm,
      photoWidthMm: Number(photoWidthMm) || 0,
      photoHeightMm: Number(photoHeightMm) || 0,
      gapMm: Math.max(0, Number(gapMm) || 0),
      marginMm: Math.max(0, Number(marginMm) || 0),
      requestedCopies: Math.max(1, Math.floor(Number(copiesInput) || 1)),
    });
  }, [paper, photoWidthMm, photoHeightMm, gapMm, marginMm, copiesInput]);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    if (result) {
      URL.revokeObjectURL(result.imagePreviewUrl);
      setResult(null);
    }
    if (source) {
      URL.revokeObjectURL(source.objectUrl);
      setSource(null);
    }
    if (!/\.(jpe?g|png|webp)$/i.test(f.name) && !f.type.startsWith("image/")) {
      setError(`"${f.name}" is not a JPG, PNG, or WebP photograph.`);
      return;
    }

    setBusy(true);
    try {
      const { decodeBrowserImageFile } = await import("@/lib/image-browser");
      const decoded = await decodeBrowserImageFile(f);
      setSource(decoded);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load photo.");
    } finally {
      setBusy(false);
    }
  }

  async function generateSheet() {
    if (!source) return;
    if ("error" in layout) {
      setError(layout.error);
      return;
    }
    setError(null);
    if (result) {
      URL.revokeObjectURL(result.imagePreviewUrl);
      setResult(null);
    }
    setBusy(true);
    try {
      const { renderPassportSheetOutputs } = await import("@/lib/image-browser");
      const out = await renderPassportSheetOutputs(source, layout, {
        showCutMarks,
        dpi: 300,
        imageMime: "image/jpeg",
      });
      setResult({
        imageBlob: out.imageBlob,
        imagePreviewUrl: URL.createObjectURL(out.imageBlob),
        pdfBytes: out.pdfBytes,
        imageWidthPx: out.imageWidthPx,
        imageHeightPx: out.imageHeightPx,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate printable sheet.");
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    if (source) URL.revokeObjectURL(source.objectUrl);
    if (result) URL.revokeObjectURL(result.imagePreviewUrl);
    setSource(null);
    setResult(null);
    setError(null);
  }

  return (
    <ToolShell
      category="Images & Media"
      title="Passport Photo Sheet Maker"
      intro="Arrange multiple copies of a photograph at exact custom millimetre dimensions onto 4x6, A4, 5x7, or A5 printable sheets."
      onReset={resetAll}
      instructions={[
        "Upload your photograph (JPG, PNG, or WebP).",
        "Enter the exact width & height in millimetres required by your application form (or pick a starter example), choose paper size, spacing, and copy count.",
        "Click Generate Printable Sheet, preview the layout, and export as 300 DPI JPG or exact-scale PDF.",
      ]}
      limitations={[
        "Government, visa, exam, and passport authorities specify different photo dimensions, head-height ratios, and background rules — always enter the exact dimensions stated in your official form.",
        "When printing the PDF, choose 'Actual Size' (100% scale) in printer settings so millimetre dimensions stay accurate.",
      ]}
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-xl border border-border bg-secondary/40 p-4 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0 text-brand" />
          <span>
            Form specifications vary across passport, visa, PAN, and exam portals. Starter dimensions below are common examples only — edit width and height in mm to match your exact requirement.
          </span>
        </div>

        <Panel title="1. Upload Photograph">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            label="Drop your photograph here or click to browse"
            hint="Supports JPG, PNG, WebP · Auto center-cropped cleanly to target aspect ratio"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text="Rendering 300 DPI printable sheet & PDF..." />
        </Panel>

        {source && (
          <Panel
            title="2. Dimensions, Paper & Grid Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Source: {source.width} x {source.height} px
              </span>
            }
          >
            <div className="mb-4 flex flex-wrap gap-1.5">
              {EXAMPLE_PHOTO_SIZES.map((ex) => (
                <Button
                  key={ex.label}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPhotoWidthMm(String(ex.w));
                    setPhotoHeightMm(String(ex.h));
                  }}
                >
                  {ex.label}
                </Button>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <Label htmlFor="pps-pw">Required Photo Width (mm)</Label>
                <Input
                  id="pps-pw"
                  type="number"
                  step="0.1"
                  value={photoWidthMm}
                  onChange={(e) => setPhotoWidthMm(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="pps-ph">Required Photo Height (mm)</Label>
                <Input
                  id="pps-ph"
                  type="number"
                  step="0.1"
                  value={photoHeightMm}
                  onChange={(e) => setPhotoHeightMm(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="pps-paper">Paper Sheet Size</Label>
                <select
                  id="pps-paper"
                  value={paperId}
                  onChange={(e) => setPaperId(e.target.value as typeof paperId)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {PASSPORT_PAPER_SPECS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="pps-gap">Photo Spacing / Gap (mm)</Label>
                <Input
                  id="pps-gap"
                  type="number"
                  min={0}
                  max={25}
                  step="0.5"
                  value={gapMm}
                  onChange={(e) => setGapMm(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="pps-margin">Sheet Outer Margin (mm)</Label>
                <Input
                  id="pps-margin"
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  value={marginMm}
                  onChange={(e) => setMarginMm(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
              <div>
                <Label htmlFor="pps-copies">
                  Copies (Max fit: {"error" in layout ? "—" : layout.maxCopies})
                </Label>
                <Input
                  id="pps-copies"
                  type="number"
                  min={1}
                  max={"error" in layout ? 50 : layout.maxCopies}
                  value={copiesInput}
                  onChange={(e) => setCopiesInput(e.target.value)}
                  className="mt-1 font-mono"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={showCutMarks}
                  onChange={(e) => setShowCutMarks(e.target.checked)}
                  className="size-4 accent-brand"
                />
                <span>Include light cut-guide borders around each photo</span>
              </label>

              {!("error" in layout) && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setCopiesInput(String(layout.maxCopies))}
                >
                  Fill Sheet ({layout.maxCopies} copies · {layout.cols}x{layout.rows})
                </Button>
              )}
            </div>

            {"error" in layout ? (
              <p className="mt-3 text-sm text-destructive">{layout.error}</p>
            ) : (
              <div className="mt-5 flex flex-col items-center rounded-xl border border-border bg-secondary/30 p-4">
                <p className="mb-2 font-mono text-xs text-muted-foreground tabular-nums">
                  Sheet Preview: {layout.copiesPlaced} photos ({layout.cols} cols x {layout.rows} rows) on {paper.widthMm} x {paper.heightMm} mm
                </p>
                <div
                  className="relative overflow-hidden rounded border border-border bg-white shadow-xs"
                  style={{
                    width: "220px",
                    aspectRatio: `${layout.paperWidthMm} / ${layout.paperHeightMm}`,
                  }}
                >
                  {layout.positionsMm.map((pos, idx) => (
                    <img
                      key={idx}
                      src={source.objectUrl}
                      alt={`Copy ${idx + 1}`}
                      className={`absolute object-cover ${showCutMarks ? "border border-slate-300" : ""}`}
                      style={{
                        left: `${(pos.xMm / layout.paperWidthMm) * 100}%`,
                        top: `${(pos.yMm / layout.paperHeightMm) * 100}%`,
                        width: `${(layout.photoWidthMm / layout.paperWidthMm) * 100}%`,
                        height: `${(layout.photoHeightMm / layout.paperHeightMm) * 100}%`,
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            <ActionFooterBar>
              <Button type="button" disabled={busy || "error" in layout} onClick={generateSheet}>
                <Grid2x2 /> Generate Printable Sheet
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Export Printable Sheet (PDF & 300 DPI JPG)">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>
                Sheet rendered at {result.imageWidthPx} x {result.imageHeightPx} px (300 DPI).
              </span>
            </div>
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <img
                src={result.imagePreviewUrl}
                alt="Printable passport sheet output"
                className="max-h-64 rounded-lg border border-border bg-white object-contain"
              />
              <div className="space-y-3">
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  PDF: {formatFileBytes(result.pdfBytes.byteLength)} · JPG: {formatFileBytes(result.imageBlob.size)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    onClick={() =>
                      downloadBlob(
                        new Blob([new Uint8Array(result.pdfBytes)], { type: "application/pdf" }),
                        `passport-sheet-${paperId}.pdf`,
                      )
                    }
                  >
                    <Download /> Download Printable PDF
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => downloadBlob(result.imageBlob, `passport-sheet-${paperId}.jpg`)}
                  >
                    <Download /> Download 300 DPI JPG
                  </Button>
                </div>
              </div>
            </div>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
