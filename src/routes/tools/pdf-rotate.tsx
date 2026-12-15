import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { PdfPageGrid, usePdfWithThumbnails } from "@/components/nexora/pdf-page-grid";
import { suggestedName } from "@/lib/calc/pdf-tools";

export const Route = createFileRoute("/tools/pdf-rotate")({
  head: () => ({
    meta: [
      { title: "Rotate PDF — NEXORA" },
      {
        name: "description",
        content:
          "Rotate single PDF pages or the whole document by 90, 180 or 270 degrees, in your browser.",
      },
      { property: "og:title", content: "Rotate PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: RotatePdfPage,
});

const ANGLES = [90, 180, 270] as const;

function RotatePdfPage() {
  const { pdf, busy, error, progress, load, setError, reset } = usePdfWithThumbnails();
  const [rotations, setRotations] = useState<Record<number, number>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<Uint8Array | null>(null);

  const rotatedCount = Object.values(rotations).filter((d) => d % 360 !== 0).length;

  function addRotation(pages: number[], delta: number) {
    setResult(null);
    setRotations((prev) => {
      const next = { ...prev };
      for (const p of pages) next[p] = ((((next[p] ?? 0) + delta) % 360) + 360) % 360;
      return next;
    });
  }

  function toggle(n: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  const allPages = pdf ? Array.from({ length: pdf.pageCount }, (_, i) => i + 1) : [];
  const targets = selected.size > 0 ? [...selected] : allPages;

  async function run() {
    if (!pdf) return;
    setWorking(true);
    setError(null);
    try {
      const { rotatePdfPages } = await import("@/lib/calc/pdf-tools");
      const res = await rotatePdfPages(pdf.bytes, rotations, pdf.name);
      if (!res.ok) return setError(res.error);
      setResult(res.bytes);
    } finally {
      setWorking(false);
    }
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Rotate PDF"
      intro="Turn individual pages or every page by 90°, 180° or 270°. Rotation happens in your browser; nothing is uploaded."
      onReset={() => {
        reset();
        setRotations({});
        setSelected(new Set());
        setResult(null);
      }}
      instructions={[
        "Upload a PDF.",
        "Use the arrows under a page to rotate just that page, or select pages and use the buttons above the grid.",
        "With no pages selected, the buttons rotate every page.",
        "Click Apply rotation, set the file name, and download.",
      ]}
      limitations={["Password-protected PDFs must be unlocked first."]}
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
            text={progress || (working ? "Rotating pages..." : "")}
          />
        </Panel>

        {pdf && (
          <Panel title={`2. Rotate pages (${rotatedCount} of ${pdf.pageCount} changed)`}>
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">
                Rotate {selected.size > 0 ? `${selected.size} selected` : "all pages"}:
              </span>
              {ANGLES.map((a) => (
                <Button
                  key={a}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => addRotation(targets, a)}
                >
                  <RotateCw /> {a}°
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setRotations({});
                  setResult(null);
                }}
              >
                Reset rotation
              </Button>
              {selected.size > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelected(new Set())}
                >
                  Clear selection
                </Button>
              )}
            </div>
            <PdfPageGrid
              pdf={pdf}
              selected={selected}
              onToggle={toggle}
              rotationFor={(n) => rotations[n] ?? 0}
              overlay={(n) => (
                <div className="mt-1 flex justify-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={`Rotate page ${n} left`}
                    onClick={() => addRotation([n], 270)}
                  >
                    <RotateCcw className="size-4" />
                  </Button>
                  <span className="self-center text-xs tabular-nums text-muted-foreground">
                    {rotations[n] ?? 0}°
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={`Rotate page ${n} right`}
                    onClick={() => addRotation([n], 90)}
                  >
                    <RotateCw className="size-4" />
                  </Button>
                </div>
              )}
            />
            <ActionFooterBar>
              <Button type="button" disabled={rotatedCount === 0 || working} onClick={run}>
                <RotateCw /> Apply rotation
              </Button>
            </ActionFooterBar>
            {result && (
              <DownloadBar
                data={result}
                defaultName={suggestedName(pdf.name, "rotated")}
                ext="pdf"
              />
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
