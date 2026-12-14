// Shared pieces for page-level PDF tools: load a PDF with page thumbnails, and a clickable page grid.
import { useState, type ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";

export interface LoadedPdf {
  name: string;
  bytes: Uint8Array;
  pageCount: number;
  thumbs: { pageNumber: number; dataUrl: string; width: number; height: number }[];
}

const MAX_PDF_BYTES = 60 * 1024 * 1024;

/** Reads a PDF in the browser and renders page thumbnails. Nothing is uploaded. */
export function usePdfWithThumbnails(options: { scale?: number; maxPages?: number } = {}) {
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("");

  async function load(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setPdf(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf")
      return setError(`"${f.name}" is not a PDF file.`);
    if (f.size === 0) return setError(`"${f.name}" is empty.`);
    if (f.size > MAX_PDF_BYTES) return setError(`"${f.name}" is larger than 60 MB.`);
    setBusy(true);
    setProgress("Reading PDF and drawing pages...");
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const [{ loadPdfSafely }, { renderPdfThumbnails }] = await Promise.all([
        import("@/lib/calc/pdf-tools"),
        import("@/lib/pdf-browser"),
      ]);
      const loaded = await loadPdfSafely(bytes, f.name);
      if (!loaded.ok) return setError(loaded.message);
      const { thumbnails } = await renderPdfThumbnails(bytes.slice(), f.name, {
        scale: options.scale ?? 0.35,
        maxPages: options.maxPages ?? 200,
        onProgress: (done, total) => setProgress(`Drawing page ${done} of ${total}...`),
      });
      setPdf({ name: f.name, bytes, pageCount: loaded.pageCount, thumbs: thumbnails });
    } catch {
      setError("Couldn't read this PDF. If it's password-protected, unlock it first.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return { pdf, busy, error, progress, load, setError, reset: () => setPdf(null) };
}

/** Grid of page thumbnails. Clicking toggles selection; `overlay` draws extra UI per page. */
export function PdfPageGrid({
  pdf,
  selected,
  onToggle,
  rotationFor,
  overlay,
  selectedTone = "brand",
}: {
  pdf: LoadedPdf;
  selected: Set<number>;
  onToggle: (page: number) => void;
  rotationFor?: (page: number) => number;
  overlay?: (page: number) => ReactNode;
  selectedTone?: "brand" | "destructive";
}) {
  const ring =
    selectedTone === "destructive"
      ? "border-destructive ring-2 ring-destructive/40"
      : "border-brand ring-2 ring-brand/40";
  return (
    <ul
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
      data-testid="page-grid"
    >
      {Array.from({ length: pdf.pageCount }, (_, i) => i + 1).map((n) => {
        const thumb = pdf.thumbs[n - 1];
        const isSel = selected.has(n);
        const rot = rotationFor?.(n) ?? 0;
        return (
          <li key={n} className="relative">
            <button
              type="button"
              onClick={() => onToggle(n)}
              aria-pressed={isSel}
              aria-label={`Page ${n}`}
              className={`flex w-full flex-col items-center gap-1.5 rounded-lg border bg-card p-2 transition ${isSel ? ring : "border-border hover:border-foreground/30"}`}
            >
              <div className="grid aspect-square w-full place-items-center overflow-hidden">
                {thumb ? (
                  <img
                    src={thumb.dataUrl}
                    alt=""
                    className={`max-h-full max-w-full border border-border bg-white shadow-sm transition-transform ${isSel && selectedTone === "destructive" ? "opacity-40" : ""}`}
                    style={{ transform: `rotate(${rot}deg)` }}
                  />
                ) : (
                  <span className="text-xs text-muted-foreground">No preview</span>
                )}
              </div>
              <span className="text-xs font-medium tabular-nums text-muted-foreground">
                Page {n}
              </span>
            </button>
            {isSel && (
              <CheckCircle2
                className={`absolute right-2 top-2 size-5 rounded-full bg-card ${selectedTone === "destructive" ? "text-destructive" : "text-brand"}`}
              />
            )}
            {overlay?.(n)}
          </li>
        );
      })}
    </ul>
  );
}
