import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Download, FilePlus2, GripVertical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-merger")({
  head: () => ({
    meta: [
      { title: "PDF Merger — NEXORA" },
      {
        name: "description",
        content: "Merge multiple PDF files into one document locally in your browser with drag-and-drop reordering.",
      },
      { property: "og:title", content: "PDF Merger — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfMergerPage,
});

interface QueuedPdf {
  id: string;
  name: string;
  bytes: Uint8Array;
  pageCount: number;
}

const MAX_FILE_BYTES = 60 * 1024 * 1024;

function PdfMergerPage() {
  const [queue, setQueue] = useState<QueuedPdf[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    totalPages: number;
    inputCount: number;
  } | null>(null);

  async function handleFiles(files: File[]) {
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText("Validating PDF files...");
    try {
      const { loadPdfSafely } = await import("@/lib/calc/pdf-tools");
      const additions: QueuedPdf[] = [];
      for (const f of files) {
        if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
          setError(`"${f.name}" is not a .pdf file.`);
          continue;
        }
        if (f.size === 0) {
          setError(`"${f.name}" is empty (0 bytes).`);
          continue;
        }
        if (f.size > MAX_FILE_BYTES) {
          setError(`"${f.name}" exceeds the 60 MB browser safety limit.`);
          continue;
        }
        const bytes = new Uint8Array(await f.arrayBuffer());
        const loaded = await loadPdfSafely(bytes, f.name);
        if (!loaded.ok) {
          setError(loaded.message);
          continue;
        }
        additions.push({
          id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: f.name,
          bytes,
          pageCount: loaded.pageCount,
        });
      }
      if (additions.length > 0) setQueue((prev) => [...prev, ...additions]);
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function moveItem(from: number, to: number) {
    if (to < 0 || to >= queue.length || from === to) return;
    setResult(null);
    setQueue((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      if (item) copy.splice(to, 0, item);
      return copy;
    });
  }

  function removeItem(id: string) {
    setResult(null);
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }

  async function runMerge() {
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText(`Merging ${queue.length} PDF files...`);
    try {
      const { mergePdfBuffers } = await import("@/lib/calc/pdf-tools");
      const res = await mergePdfBuffers(queue.map((q) => ({ name: q.name, bytes: q.bytes })));
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult({
        bytes: res.bytes,
        fileName: "merged-document.pdf",
        totalPages: res.totalPages,
        inputCount: queue.length,
      });
    } catch {
      setError("Could not merge one or more selected PDFs.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    setQueue([]);
    setResult(null);
    setError(null);
    setProgressText("");
  }

  const totalInputBytes = queue.reduce((s, q) => s + q.bytes.byteLength, 0);
  const totalInputPages = queue.reduce((s, q) => s + q.pageCount, 0);

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Merger"
      intro="Combine multiple PDFs into a single document in your exact chosen order, processed 100% locally in your browser."
      onReset={resetAll}
      instructions={[
        "Drop or select 2 or more PDF files (up to 60 MB each).",
        "Drag rows or use the Up/Down arrows on mobile to set the exact page sequence.",
        "Click Merge PDFs, verify total page count and size, and download your merged PDF.",
      ]}
      limitations={[
        "Password-protected or corrupted PDFs cannot be merged until unlocked or repaired.",
        "All processing happens in browser memory; very large multi-hundred-MB merges may exceed mobile RAM.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF Files">
          <FileDropZone
            accept=".pdf,application/pdf"
            multiple
            label="Drop PDF files here or click to browse"
            hint="Supports multiple .pdf files · Max 60 MB per file · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} />
        </Panel>

        {queue.length > 0 && (
          <Panel
            title={`2. Reorder & Configure (${queue.length} files · ${totalInputPages} pages)`}
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                Total input: {formatFileBytes(totalInputBytes)}
              </span>
            }
          >
            <ul className="space-y-2">
              {queue.map((item, idx) => (
                <li
                  key={item.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveItem(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className="flex items-center gap-3 rounded-lg border border-border bg-secondary/35 px-3 py-2.5 text-sm"
                >
                  <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" />
                  <span className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">{item.name}</p>
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {item.pageCount} {item.pageCount === 1 ? "page" : "pages"} · {formatFileBytes(item.bytes.byteLength)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={idx === 0 || busy}
                      onClick={() => moveItem(idx, idx - 1)}
                      aria-label={`Move ${item.name} up`}
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={idx === queue.length - 1 || busy}
                      onClick={() => moveItem(idx, idx + 1)}
                      aria-label={`Move ${item.name} down`}
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-destructive hover:text-destructive"
                      disabled={busy}
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <ActionFooterBar>
              <Button type="button" disabled={queue.length < 2 || busy} onClick={runMerge}>
                <FilePlus2 /> Merge {queue.length} PDFs
              </Button>
              {queue.length < 2 && (
                <span className="text-xs text-muted-foreground">Add at least one more PDF to merge.</span>
              )}
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Merged Result">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>Merged successfully into {result.fileName}</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Input Files", value: String(result.inputCount) },
                { label: "Total Pages", value: String(result.totalPages), accent: "brand" },
                { label: "Output Size", value: formatFileBytes(result.bytes.byteLength), accent: "success" },
              ]}
            />
            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }), result.fileName)
                }
              >
                <Download /> Download Merged PDF
              </Button>
              <Button type="button" variant="outline" onClick={resetAll}>
                Start Over
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
