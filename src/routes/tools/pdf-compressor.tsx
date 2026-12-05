import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Download, Info, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import type { CompressionEvaluation } from "@/lib/calc/pdf-tools";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/pdf-compressor")({
  head: () => ({
    meta: [
      { title: "PDF Compressor — NEXORA" },
      {
        name: "description",
        content: "Compress PDF files locally in your browser with honest file size reduction metrics and quality options.",
      },
      { property: "og:title", content: "PDF Compressor — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfCompressorPage,
});

type CompressPreset = "lossless" | "balanced" | "strong";
const MAX_FILE_BYTES = 60 * 1024 * 1024;

function PdfCompressorPage() {
  const [pdfFile, setPdfFile] = useState<{
    name: string;
    bytes: Uint8Array;
    pageCount: number;
  } | null>(null);
  const [preset, setPreset] = useState<CompressPreset>("balanced");
  const [qualityPct, setQualityPct] = useState(72);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    evaluation: CompressionEvaluation;
  } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setResult(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") {
      setError(`"${f.name}" is not a .pdf file.`);
      return;
    }
    if (f.size === 0) {
      setError(`"${f.name}" is empty (0 bytes).`);
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      setError(`"${f.name}" exceeds the 60 MB browser safety limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Inspecting PDF...");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const { loadPdfSafely } = await import("@/lib/calc/pdf-tools");
      const loaded = await loadPdfSafely(bytes, f.name);
      if (!loaded.ok) {
        setError(loaded.message);
        return;
      }
      setPdfFile({ name: f.name, bytes, pageCount: loaded.pageCount });
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  async function runCompress() {
    if (!pdfFile) return;
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressPct(5);
    const base = pdfFile.name.replace(/\.pdf$/i, "");

    try {
      if (preset === "lossless") {
        setProgressText("Rebuilding compressed PDF object streams...");
        const { compressPdfLossless } = await import("@/lib/calc/pdf-tools");
        const res = await compressPdfLossless(pdfFile.bytes, null, pdfFile.name);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        setResult({
          bytes: res.bytes,
          fileName: `${base}-optimized.pdf`,
          evaluation: res.evaluation,
        });
      } else {
        const { compressPdfRasterized } = await import("@/lib/pdf-browser");
        const dpiScale = preset === "balanced" ? 1.4 : 1.0;
        const jpegQuality = Math.max(0.3, Math.min(0.95, qualityPct / 100));
        const res = await compressPdfRasterized(pdfFile.bytes, pdfFile.name, {
          dpiScale,
          jpegQuality,
          targetBytes: null,
          onProgress: (done, total) => {
            setProgressText(`Compressing page ${done} of ${total}...`);
            setProgressPct(total > 0 ? Math.round((done / total) * 100) : null);
          },
        });
        setResult({
          bytes: res.bytes,
          fileName: `${base}-compressed.pdf`,
          evaluation: res.evaluation,
        });
      }
    } catch {
      setError("Compression failed for this PDF. Try Lossless mode or verify the file.");
    } finally {
      setBusy(false);
      setProgressText("");
      setProgressPct(null);
    }
  }

  function resetAll() {
    setPdfFile(null);
    setResult(null);
    setError(null);
    setProgressText("");
    setProgressPct(null);
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Compressor"
      intro="Reduce PDF file size locally in your browser with lossless stream optimization or calibrated scan re-encoding."
      onReset={resetAll}
      instructions={[
        "Upload a PDF file (up to 60 MB).",
        "Select Lossless Optimization (preserves vector text) or Balanced/Strong Compression (re-encodes pages for heavy scanned PDFs).",
        "Click Compress PDF to check the exact output size and percentage saved before downloading.",
      ]}
      limitations={[
        "PDFs that already contain compressed text or optimized JPEG images may see minimal reduction in Lossless mode, or could grow if rasterized at high quality.",
        "Balanced and Strong modes rasterize pages to JPEG images, which removes selectable text in the compressed copy.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single .pdf up to 60 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} percent={progressPct} />
        </Panel>

        {pdfFile && (
          <Panel
            title="2. Compression Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfFile.name} · {pdfFile.pageCount} pages · Original: {formatFileBytes(pdfFile.bytes.byteLength)}
              </span>
            }
          >
            <div className="grid gap-3 md:grid-cols-3">
              {(
                [
                  {
                    id: "lossless",
                    title: "Lossless Stream Optimize",
                    desc: "Keeps crisp text & vectors selectable. Best for digital/text PDFs.",
                  },
                  {
                    id: "balanced",
                    title: "Balanced (~100 DPI)",
                    desc: "Good readability for scanned invoices, forms & bank PDFs.",
                  },
                  {
                    id: "strong",
                    title: "Strong (~72 DPI)",
                    desc: "Smallest scan output for quick email & portal uploads.",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setPreset(opt.id);
                    setQualityPct(opt.id === "balanced" ? 72 : 52);
                  }}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    preset === opt.id
                      ? "border-brand bg-brand-soft/50"
                      : "border-border bg-secondary/30 hover:border-foreground/30"
                  }`}
                >
                  <p className="text-sm font-semibold text-foreground">{opt.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{opt.desc}</p>
                </button>
              ))}
            </div>

            {preset !== "lossless" && (
              <div className="mt-4 max-w-md">
                <div className="flex items-center justify-between">
                  <Label htmlFor="pdf-jpg-quality">Image Quality</Label>
                  <span className="font-mono text-xs font-semibold tabular-nums">{qualityPct}%</span>
                </div>
                <input
                  id="pdf-jpg-quality"
                  type="range"
                  min={35}
                  max={90}
                  step={1}
                  value={qualityPct}
                  onChange={(e) => setQualityPct(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                />
              </div>
            )}

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={runCompress}>
                <Minimize2 /> Compress PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Compression Result">
            <ResultMetricStrip
              items={[
                { label: "Original Size", value: formatFileBytes(result.evaluation.originalBytes) },
                {
                  label: "Compressed Size",
                  value: formatFileBytes(result.evaluation.compressedBytes),
                  accent: result.evaluation.shrank ? "success" : "warning",
                },
                {
                  label: "Change",
                  value: result.evaluation.shrank
                    ? `${result.evaluation.savedPercent}% saved`
                    : "No reduction",
                  accent: result.evaluation.shrank ? "brand" : "warning",
                },
              ]}
            />

            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-border bg-secondary/40 px-3.5 py-2.5 text-xs text-foreground">
              {result.evaluation.shrank ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
              )}
              <div>
                <p>{result.evaluation.honestSummary}</p>
                {!result.evaluation.shrank && (
                  <p className="mt-1 text-muted-foreground">
                    If this PDF already contains compressed images or compact fonts, browser re-encoding cannot shrink it further without lowering DPI/quality. Keep your original file if it is smaller.
                  </p>
                )}
              </div>
            </div>

            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }),
                    result.fileName,
                  )
                }
              >
                <Download /> Download {result.fileName}
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
