import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Download, FileUp, GripVertical, Trash2 } from "lucide-react";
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
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/image-to-pdf")({
  head: () => ({
    meta: [
      { title: "Image to PDF — NEXORA" },
      {
        name: "description",
        content: "Convert JPG, PNG, and WebP images into a multi-page PDF locally with drag-and-drop sorting and A4/Letter sizing.",
      },
      { property: "og:title", content: "Image to PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: ImageToPdfPage,
});

interface QueuedImage {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  width: number;
  height: number;
  previewUrl: string;
}

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

function ImageToPdfPage() {
  const [images, setImages] = useState<QueuedImage[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [pageSize, setPageSize] = useState<"a4" | "letter" | "legal" | "fit">("a4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [marginPt, setMarginPt] = useState<number>(24);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ bytes: Uint8Array; pageCount: number } | null>(null);

  useEffect(() => {
    return () => {
      images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    };
  }, [images]);

  async function handleFiles(files: File[]) {
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText("Loading image previews...");
    try {
      const { decodeBrowserImageFile } = await import("@/lib/image-browser");
      const added: QueuedImage[] = [];
      for (const f of files) {
        if (!/\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name) && !f.type.startsWith("image/")) {
          setError(`Skipped "${f.name}" — upload JPG, PNG, or WebP images.`);
          continue;
        }
        try {
          const decoded = await decodeBrowserImageFile(f, MAX_IMAGE_BYTES);
          added.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            file: f,
            name: f.name,
            sizeBytes: f.size,
            width: decoded.width,
            height: decoded.height,
            previewUrl: decoded.objectUrl,
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : `Could not open "${f.name}".`);
        }
      }
      if (added.length > 0) setImages((prev) => [...prev, ...added]);
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function moveImage(from: number, to: number) {
    if (to < 0 || to >= images.length || from === to) return;
    setResult(null);
    setImages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(from, 1);
      if (item) copy.splice(to, 0, item);
      return copy;
    });
  }

  function removeImage(id: string) {
    setResult(null);
    setImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.id !== id);
    });
  }

  async function buildPdf() {
    if (images.length === 0) return;
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText(`Embedding ${images.length} images into PDF...`);
    try {
      const { convertImageFileForPdf } = await import("@/lib/image-browser");
      const { imagesToPdf } = await import("@/lib/calc/pdf-tools");

      const prepared = [];
      for (const item of images) {
        prepared.push(await convertImageFileForPdf(item.file));
      }
      const res = await imagesToPdf(prepared, { pageSize, orientation, marginPt });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult({ bytes: res.bytes, pageCount: res.pageCount });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate PDF from images.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    setImages([]);
    setResult(null);
    setError(null);
    setProgressText("");
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Image to PDF"
      intro="Combine JPG, PNG, and WebP photos into a clean A4, Letter, Legal, or image-sized PDF locally in your browser."
      onReset={resetAll}
      instructions={[
        "Drop or select one or more JPG, PNG, or WebP images.",
        "Drag thumbnails or use Up/Down arrows to set page order, then choose page size and orientation.",
        "Click Generate PDF to inspect the output size and download.",
      ]}
      limitations={[
        "WebP images are automatically decoded via browser Canvas to PNG before embedding in PDF.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Images">
          <FileDropZone
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            multiple
            label="Drop JPG, PNG, or WebP images here or click to browse"
            hint="Multiple images supported · Max 25 MB per image · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} />
        </Panel>

        {images.length > 0 && (
          <Panel title={`2. Page Order & Settings (${images.length} images)`}>
            <div className="mb-5 grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="i2p-size">Page Size</Label>
                <select
                  id="i2p-size"
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as typeof pageSize)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="a4">A4 (210 x 297 mm)</option>
                  <option value="letter">US Letter (8.5 x 11 in)</option>
                  <option value="legal">Legal (8.5 x 14 in)</option>
                  <option value="fit">Fit to Exact Image Size</option>
                </select>
              </div>
              <div>
                <Label htmlFor="i2p-orient">Orientation</Label>
                <select
                  id="i2p-orient"
                  disabled={pageSize === "fit"}
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as typeof orientation)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
              <div>
                <Label htmlFor="i2p-margin">Margin</Label>
                <select
                  id="i2p-margin"
                  disabled={pageSize === "fit"}
                  value={marginPt}
                  onChange={(e) => setMarginPt(Number(e.target.value))}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value={0}>No margin (full bleed)</option>
                  <option value={18}>Narrow (6 mm)</option>
                  <option value={24}>Standard (8.5 mm)</option>
                  <option value={42}>Wide (15 mm)</option>
                </select>
              </div>
            </div>

            <ul className="space-y-2">
              {images.map((item, idx) => (
                <li
                  key={item.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveImage(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className="flex items-center gap-3 rounded-lg border border-border bg-secondary/30 p-2.5 text-sm"
                >
                  <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" />
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="size-12 shrink-0 rounded border border-border bg-white object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">{item.name}</p>
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {item.width}x{item.height} px · {formatFileBytes(item.sizeBytes)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={idx === 0 || busy}
                      onClick={() => moveImage(idx, idx - 1)}
                      aria-label="Move image up"
                    >
                      <ArrowUp className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={idx === images.length - 1 || busy}
                      onClick={() => moveImage(idx, idx + 1)}
                      aria-label="Move image down"
                    >
                      <ArrowDown className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-destructive hover:text-destructive"
                      disabled={busy}
                      onClick={() => removeImage(item.id)}
                      aria-label="Remove image"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <ActionFooterBar>
              <Button type="button" disabled={busy} onClick={buildPdf}>
                <FileUp /> Generate PDF ({images.length} {images.length === 1 ? "page" : "pages"})
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Generated PDF">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>PDF created successfully.</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Total Pages", value: String(result.pageCount), accent: "brand" },
                { label: "Output Size", value: formatFileBytes(result.bytes.byteLength), accent: "success" },
                { label: "Page Format", value: pageSize.toUpperCase() },
              ]}
            />
            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(result.bytes)], { type: "application/pdf" }),
                    "images-combined.pdf",
                  )
                }
              >
                <Download /> Download PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
