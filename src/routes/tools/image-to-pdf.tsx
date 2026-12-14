import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileUp,
  GripVertical,
  Lock,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import {
  ActionFooterBar,
  FileDropZone,
  ProcessingStatusBar,
  ResultMetricStrip,
  ToolErrorAlert,
} from "@/components/nexora/tool-ux";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import {
  PDF_MARGIN_PRESETS,
  sanitizePdfFileName,
  type ImageFitMode,
  type PdfMarginPreset,
} from "@/lib/calc/pdf-tools";
import { downloadBlob } from "@/lib/xlsx-export";

export const Route = createFileRoute("/tools/image-to-pdf")({
  head: () => ({
    meta: [
      { title: "Image to PDF — NEXORA" },
      {
        name: "description",
        content:
          "Convert JPG, PNG, and WebP images into a PDF locally: reorder pages, pick size, fit, margins and quality, add a password, and preview before download.",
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
  const [margin, setMargin] = useState<PdfMarginPreset>("small");
  const [fit, setFit] = useState<ImageFitMode>("contain");
  const [quality, setQuality] = useState(1);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [fileName, setFileName] = useState("images-combined");
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    pages: { pageNumber: number; dataUrl: string; width: number; height: number }[];
    totalPages: number;
    download: Uint8Array;
    pageCount: number;
    protectedPdf: boolean;
  } | null>(null);

  // Any settings change makes the generated PDF stale.
  useEffect(
    () => setResult(null),
    [pageSize, orientation, margin, fit, quality, usePassword, password],
  );

  const passwordError =
    usePassword && password.length > 0 && password.length < 4
      ? "Use at least 4 characters."
      : usePassword && password2 && password !== password2
        ? "Passwords don't match."
        : null;
  const passwordReady = !usePassword || (password.length >= 4 && password === password2);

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
    if (images.length === 0 || !passwordReady) return;
    setError(null);
    setResult(null);
    setBusy(true);
    setProgressText(`Embedding ${images.length} images into PDF...`);
    try {
      const { convertImageFileForPdf } = await import("@/lib/image-browser");
      const { imagesToPdf } = await import("@/lib/calc/pdf-tools");

      const prepared = [];
      for (const item of images) {
        prepared.push(await convertImageFileForPdf(item.file, quality));
      }
      const res = await imagesToPdf(prepared, {
        pageSize,
        orientation,
        marginPt: PDF_MARGIN_PRESETS[margin],
        fit,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setProgressText("Rendering preview...");
      const { renderPdfThumbnails } = await import("@/lib/pdf-browser");
      // pdf.js may take ownership of the buffer it is given, so pass a copy.
      const preview = await renderPdfThumbnails(res.bytes.slice(), "images PDF", {
        scale: 1,
        maxPages: 30,
      });
      let download = res.bytes;
      if (usePassword) {
        setProgressText("Applying password...");
        const { protectPdfBuffer } = await import("@/lib/calc/pdf-protect");
        const locked = await protectPdfBuffer(res.bytes, { userPassword: password }, "images PDF");
        if (!locked.ok) {
          setError(locked.error);
          return;
        }
        download = locked.bytes;
      }
      setResult({
        pages: preview.thumbnails,
        totalPages: preview.totalPages,
        download,
        pageCount: res.pageCount,
        protectedPdf: usePassword,
      });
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
    setPassword("");
    setPassword2("");
    setUsePassword(false);
    setFileName("images-combined");
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Image to PDF"
      intro="Combine JPG, PNG, and WebP photos into one PDF in your browser. Reorder pages, choose page size, fit, margins and quality, add a password, and preview the PDF before you download it."
      onReset={resetAll}
      instructions={[
        "Drop or select one or more JPG, PNG, or WebP images.",
        "Drag thumbnails (or use the arrows) to set the page order, then choose page size, orientation, image fit, margins and quality.",
        "Optionally set a password and a file name, then click Generate PDF.",
        "Check the preview, then download. The button shows the file size.",
      ]}
      limitations={[
        "WebP images are converted to PNG before embedding. At full quality, JPG and PNG are embedded unchanged.",
        "Lower quality re-encodes images as JPEG and reduces very large photos, which shrinks the file a lot.",
        "The preview shows the PDF without its password; the downloaded file asks for the password when opened.",
        "Fill page crops the image edges to cover the page. Original size shrinks images that are larger than the page.",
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
            <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="i2p-size">Page size</Label>
                <select
                  id="i2p-size"
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as typeof pageSize)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="letter">Letter (8.5 × 11 in)</option>
                  <option value="legal">Legal (8.5 × 14 in)</option>
                  <option value="fit">Same as each image</option>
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
                <Label htmlFor="i2p-fit">Image fit</Label>
                <select
                  id="i2p-fit"
                  disabled={pageSize === "fit"}
                  value={fit}
                  onChange={(e) => setFit(e.target.value as ImageFitMode)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="contain">Fit to page</option>
                  <option value="cover">Fill page (crop edges)</option>
                  <option value="original">Original size</option>
                </select>
              </div>
              <div>
                <Label htmlFor="i2p-margin">Margin</Label>
                <select
                  id="i2p-margin"
                  disabled={pageSize === "fit"}
                  value={margin}
                  onChange={(e) => setMargin(e.target.value as PdfMarginPreset)}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-50"
                >
                  <option value="none">None</option>
                  <option value="small">Small (6 mm)</option>
                  <option value="medium">Medium (13 mm)</option>
                  <option value="large">Large (25 mm)</option>
                </select>
              </div>
            </div>

            <div className="mb-5 grid gap-5 md:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="i2p-quality">Compression</Label>
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    {quality >= 1 ? "Original quality" : `${Math.round(quality * 100)}% quality`}
                  </span>
                </div>
                <Slider
                  id="i2p-quality"
                  className="mt-3"
                  min={0.3}
                  max={1}
                  step={0.05}
                  value={[quality]}
                  onValueChange={(v) => setQuality(v[0] ?? 1)}
                  aria-label="Compression quality"
                />
                <div className="mt-1.5 flex justify-between text-xs text-muted-foreground">
                  <span>Small file</span>
                  <span>High quality</span>
                </div>
              </div>
              <div>
                <Label htmlFor="i2p-name">File name</Label>
                <div className="mt-1 flex items-center gap-1.5">
                  <Input
                    id="i2p-name"
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                    placeholder="images-combined"
                  />
                  <span className="text-sm text-muted-foreground">.pdf</span>
                </div>
              </div>
            </div>

            <div className="mb-5 rounded-lg border border-border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={usePassword}
                  onCheckedChange={(v) => setUsePassword(v === true)}
                />
                <Lock className="size-3.5" /> Protect the PDF with a password
              </label>
              {usePassword && (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-label="Password"
                  />
                  <Input
                    type="password"
                    autoComplete="new-password"
                    placeholder="Confirm password"
                    value={password2}
                    onChange={(e) => setPassword2(e.target.value)}
                    aria-label="Confirm password"
                  />
                  {passwordError && (
                    <p role="alert" className="text-xs text-destructive sm:col-span-2">
                      {passwordError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <p className="mb-2 text-xs text-muted-foreground">
              Drag to reorder pages. Page 1 is at the top.
            </p>
            <ul className="space-y-2">
              {images.map((item, idx) => (
                <li
                  key={item.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIdx(idx);
                  }}
                  onDragLeave={() => setDragOverIdx((cur) => (cur === idx ? null : cur))}
                  onDrop={() => {
                    if (dragIdx !== null) moveImage(dragIdx, idx);
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  className={`flex items-center gap-3 rounded-lg border p-2.5 text-sm transition-colors ${
                    dragOverIdx === idx && dragIdx !== idx
                      ? "border-primary bg-primary/10"
                      : "border-border bg-secondary/30"
                  } ${dragIdx === idx ? "opacity-50" : ""}`}
                >
                  <span className="w-5 shrink-0 text-center font-mono text-xs text-muted-foreground">
                    {idx + 1}
                  </span>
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
              <Button type="button" disabled={busy || !passwordReady} onClick={buildPdf}>
                <FileUp /> Generate PDF ({images.length} {images.length === 1 ? "page" : "pages"})
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Preview & download">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>PDF created{result.protectedPdf ? " and password-protected" : ""}.</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Pages", value: String(result.pageCount), accent: "brand" },
                {
                  label: "File size",
                  value: formatFileBytes(result.download.byteLength),
                  accent: "success",
                },
                {
                  label: "Page format",
                  value:
                    pageSize === "fit" ? "Image size" : `${pageSize.toUpperCase()} ${orientation}`,
                },
              ]}
            />
            <div
              className="mt-4 max-h-[75vh] space-y-4 overflow-y-auto rounded-lg border border-border bg-muted p-4"
              data-testid="pdf-preview"
            >
              {result.pages.map((pg) => (
                <figure
                  key={pg.pageNumber}
                  className="mx-auto"
                  style={{ maxWidth: Math.min(pg.width, 720) }}
                >
                  <img
                    src={pg.dataUrl}
                    alt={`Page ${pg.pageNumber}`}
                    className="w-full border border-border bg-white shadow-sm"
                    style={{ aspectRatio: `${pg.width} / ${pg.height}` }}
                  />
                  <figcaption className="mt-1 text-center text-xs text-muted-foreground">
                    Page {pg.pageNumber} of {result.totalPages}
                  </figcaption>
                </figure>
              ))}
              {result.totalPages > result.pages.length && (
                <p className="text-center text-xs text-muted-foreground">
                  Preview shows the first {result.pages.length} pages.
                </p>
              )}
            </div>
            {result.protectedPdf && (
              <p className="mt-2 text-xs text-muted-foreground">
                The preview is shown without the password. The downloaded file will ask for it.
              </p>
            )}
            <ActionFooterBar>
              <Button
                type="button"
                onClick={() =>
                  downloadBlob(
                    new Blob([new Uint8Array(result.download)], { type: "application/pdf" }),
                    sanitizePdfFileName(fileName),
                  )
                }
              >
                <Download /> Download {sanitizePdfFileName(fileName)} (
                {formatFileBytes(result.download.byteLength)})
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
