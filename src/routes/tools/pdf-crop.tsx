import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Crop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { PdfPageGrid, usePdfWithThumbnails } from "@/components/nexora/pdf-page-grid";
import { MM_TO_PT, suggestedName, type CropMarginsMm } from "@/lib/calc/pdf-tools";

export const Route = createFileRoute("/tools/pdf-crop")({
  head: () => ({
    meta: [
      { title: "Crop PDF — NEXORA" },
      {
        name: "description",
        content:
          "Crop PDF pages by trimming margins in millimetres. Preview the crop and download, all in your browser.",
      },
      { property: "og:title", content: "Crop PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: CropPdfPage,
});

const THUMB_SCALE = 0.5;
const SIDES: (keyof CropMarginsMm)[] = ["top", "right", "bottom", "left"];

function CropPdfPage() {
  const { pdf, busy, error, progress, load, setError, reset } = usePdfWithThumbnails({
    scale: THUMB_SCALE,
  });
  const [margins, setMargins] = useState<CropMarginsMm>({
    top: 10,
    right: 10,
    bottom: 10,
    left: 10,
  });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<Uint8Array | null>(null);

  function toggle(n: number) {
    setResult(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  const previewPage = selected.size > 0 ? Math.min(...selected) : 1;
  const thumb = pdf?.thumbs.find((t) => t.pageNumber === previewPage);
  // Thumbnail pixels = page points × THUMB_SCALE, so a margin in mm maps to a % of the thumbnail.
  const pct = (mm: number, sizePx: number) =>
    Math.min(50, Math.max(0, ((mm * MM_TO_PT * THUMB_SCALE) / sizePx) * 100));

  async function run() {
    if (!pdf) return;
    setWorking(true);
    setError(null);
    try {
      const { cropPdf } = await import("@/lib/calc/pdf-tools");
      const res = await cropPdf(
        pdf.bytes,
        margins,
        selected.size > 0 ? [...selected] : "all",
        pdf.name,
      );
      if (!res.ok) return setError(res.error);
      setResult(res.bytes);
    } finally {
      setWorking(false);
    }
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Crop PDF"
      intro="Trim the margins off PDF pages. Set how much to cut from each side, check the preview, then download. Everything runs in your browser."
      onReset={() => {
        reset();
        setSelected(new Set());
        setResult(null);
      }}
      instructions={[
        "Upload a PDF.",
        "Enter how many millimetres to cut from the top, right, bottom and left. The shaded area in the preview is removed.",
        "Leave all pages unselected to crop every page, or click pages to crop only those.",
        "Click Crop PDF, set the file name, and download.",
      ]}
      limitations={[
        "Cropping hides the trimmed area (it sets the page's crop box); the content is not deleted from the file.",
        "Margins apply to the page as stored, before any rotation.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept="application/pdf,.pdf"
            label="Drop a PDF here or click to browse"
            hint="Up to 60 MB · Processed locally"
            disabled={busy}
            onFiles={load}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar
            busy={busy || working}
            text={progress || (working ? "Cropping..." : "")}
          />
        </Panel>

        {pdf && (
          <Panel title="2. Set margins to crop (mm)">
            <div className="grid gap-6 md:grid-cols-[1fr_auto]">
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {SIDES.map((side) => (
                    <div key={side} className="space-y-1">
                      <Label htmlFor={`crop-${side}`} className="capitalize">
                        {side}
                      </Label>
                      <Input
                        id={`crop-${side}`}
                        type="number"
                        min={0}
                        step={1}
                        value={margins[side]}
                        onChange={(e) => {
                          setResult(null);
                          setMargins((m) => ({
                            ...m,
                            [side]: Math.max(0, Number(e.target.value) || 0),
                          }));
                        }}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {[0, 5, 10, 20].map((v) => (
                    <Button
                      key={v}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setResult(null);
                        setMargins({ top: v, right: v, bottom: v, left: v });
                      }}
                    >
                      All {v} mm
                    </Button>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">
                  Applies to{" "}
                  {selected.size > 0
                    ? `${selected.size} selected page${selected.size === 1 ? "" : "s"}`
                    : `all ${pdf.pageCount} pages`}
                  . Click pages below to choose.
                </p>
              </div>
              {thumb && (
                <figure className="mx-auto w-48">
                  <div
                    className="relative overflow-hidden rounded border bg-white"
                    data-testid="crop-preview"
                  >
                    <img
                      src={thumb.dataUrl}
                      alt={`Page ${previewPage} preview`}
                      className="block w-full"
                    />
                    <div className="pointer-events-none absolute inset-0">
                      <div
                        className="absolute inset-x-0 top-0 bg-foreground/40"
                        style={{ height: `${pct(margins.top, thumb.height)}%` }}
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 bg-foreground/40"
                        style={{ height: `${pct(margins.bottom, thumb.height)}%` }}
                      />
                      <div
                        className="absolute inset-y-0 left-0 bg-foreground/40"
                        style={{ width: `${pct(margins.left, thumb.width)}%` }}
                      />
                      <div
                        className="absolute inset-y-0 right-0 bg-foreground/40"
                        style={{ width: `${pct(margins.right, thumb.width)}%` }}
                      />
                    </div>
                  </div>
                  <figcaption className="mt-1 text-center text-xs text-muted-foreground">
                    Preview: page {previewPage}
                  </figcaption>
                </figure>
              )}
            </div>
            <div className="mt-6">
              <PdfPageGrid pdf={pdf} selected={selected} onToggle={toggle} />
            </div>
            <ActionFooterBar>
              <Button type="button" disabled={working} onClick={run}>
                <Crop /> Crop PDF
              </Button>
            </ActionFooterBar>
            {result && (
              <DownloadBar
                data={result}
                defaultName={suggestedName(pdf.name, "cropped")}
                ext="pdf"
              />
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
