import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  DownloadBar,
  FileDropZone,
  ProcessingStatusBar,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { PdfPageGrid, usePdfWithThumbnails } from "@/components/nexora/pdf-page-grid";
import { parsePageRanges, suggestedName } from "@/lib/calc/pdf-tools";

export const Route = createFileRoute("/tools/pdf-remove-pages")({
  head: () => ({
    meta: [
      { title: "Remove PDF Pages — NEXORA" },
      {
        name: "description",
        content: "Delete pages from a PDF by clicking them in a page grid. Works in your browser.",
      },
      { property: "og:title", content: "Remove PDF Pages — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: RemovePagesPage,
});

function RemovePagesPage() {
  const { pdf, busy, error, progress, load, setError, reset } = usePdfWithThumbnails();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [rangeText, setRangeText] = useState("");
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<{ bytes: Uint8Array; pageCount: number } | null>(null);

  function toggle(n: number) {
    setResult(null);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  function selectFromText() {
    if (!pdf) return;
    const parsed = parsePageRanges(rangeText, pdf.pageCount);
    if (!parsed.ok) return setError(parsed.error);
    setError(null);
    setResult(null);
    setSelected(new Set(parsed.flatPages.map((i) => i + 1)));
  }

  async function run() {
    if (!pdf) return;
    setWorking(true);
    setError(null);
    try {
      const { removePdfPages } = await import("@/lib/calc/pdf-tools");
      const res = await removePdfPages(pdf.bytes, [...selected], pdf.name);
      if (!res.ok) return setError(res.error);
      setResult(res);
    } finally {
      setWorking(false);
    }
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Remove PDF Pages"
      intro="Click the pages you want to delete, then download the PDF without them. Files are processed in your browser and never uploaded."
      onReset={() => {
        reset();
        setSelected(new Set());
        setResult(null);
        setRangeText("");
      }}
      instructions={[
        "Upload a PDF. Every page is shown as a thumbnail.",
        "Click pages to mark them for removal (they turn red), or type pages such as 2, 5-7 and click Select.",
        "Click Remove pages, set the file name, and download.",
      ]}
      limitations={[
        "Password-protected PDFs must be unlocked first.",
        "At least one page must remain.",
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
            text={progress || (working ? "Removing pages..." : "")}
          />
        </Panel>

        {pdf && (
          <Panel
            title={`2. Select pages to remove (${selected.size} of ${pdf.pageCount})`}
            action={
              <div className="flex items-center gap-2">
                <Input
                  className="h-8 w-40"
                  placeholder="e.g. 2, 5-7"
                  value={rangeText}
                  onChange={(e) => setRangeText(e.target.value)}
                  aria-label="Pages to remove"
                />
                <Button type="button" size="sm" variant="outline" onClick={selectFromText}>
                  Select
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelected(new Set())}
                >
                  Clear
                </Button>
              </div>
            }
          >
            <PdfPageGrid
              pdf={pdf}
              selected={selected}
              onToggle={toggle}
              selectedTone="destructive"
            />
            <ActionFooterBar>
              <Button
                type="button"
                variant="destructive"
                disabled={selected.size === 0 || working}
                onClick={run}
              >
                <Trash2 /> Remove {selected.size} {selected.size === 1 ? "page" : "pages"}
              </Button>
            </ActionFooterBar>
            {result && (
              <>
                <p className="mt-4 text-sm text-success">
                  Done: {pdf.pageCount} pages → {result.pageCount} pages.
                </p>
                <DownloadBar
                  data={result.bytes}
                  defaultName={suggestedName(pdf.name, "pages-removed")}
                  ext="pdf"
                />
              </>
            )}
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
