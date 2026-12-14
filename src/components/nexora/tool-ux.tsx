import { useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Download, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatFileBytes } from "@/lib/calc/numbers-format";
import { sanitizeDownloadName } from "@/lib/calc/pdf-tools";
import { downloadBlob } from "@/lib/xlsx-export";

interface FileDropZoneProps {
  accept: string;
  multiple?: boolean;
  label: string;
  hint: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  actionButtonLabel?: string;
  onActionButtonClick?: () => void;
}

export function FileDropZone({
  accept,
  multiple = false,
  label,
  hint,
  disabled = false,
  onFiles,
}: FileDropZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function dispatchFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    onFiles(multiple ? arr : [arr[0]!]);
  }

  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) dispatchFiles(e.dataTransfer.files);
        }}
        className={`flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
          dragging
            ? "border-brand bg-brand-soft/60 text-foreground"
            : "border-border bg-secondary/35 text-muted-foreground hover:border-foreground/35 hover:bg-secondary/60 hover:text-foreground"
        }`}
      >
        <span className="grid size-10 place-items-center rounded-lg bg-card text-brand shadow-2xs">
          <Upload className="size-5" />
        </span>
        <span className="text-sm font-medium text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          dispatchFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export function ToolErrorAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mt-4 flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

export function ProcessingStatusBar({
  busy,
  text,
  percent,
}: {
  busy: boolean;
  text: string;
  percent?: number | null;
}) {
  if (!busy) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-4 rounded-lg border border-border bg-secondary/50 px-3.5 py-2.5"
    >
      <div className="flex items-center justify-between gap-3 text-xs font-medium text-foreground">
        <span className="inline-flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin text-brand" />
          <span>{text || "Processing locally in browser..."}</span>
        </span>
        {percent !== null && percent !== undefined && (
          <span className="font-mono tabular-nums text-muted-foreground">{percent}%</span>
        )}
      </div>
      {percent !== null && percent !== undefined && (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
          <div
            className="h-full bg-brand transition-all duration-150"
            style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function ResultMetricStrip({
  items,
}: {
  items: { label: string; value: string; accent?: "brand" | "success" | "warning" }[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5"
        >
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            {item.label}
          </div>
          <div
            className={`mt-1 font-display text-lg font-bold tabular-nums ${
              item.accent === "success"
                ? "text-success"
                : item.accent === "warning"
                  ? "text-warning-foreground"
                  : item.accent === "brand"
                    ? "text-brand"
                    : "text-foreground"
            }`}
          >
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}

export function ActionFooterBar({ children }: { children: ReactNode }) {
  return <div className="mt-4 flex flex-wrap items-center gap-2.5">{children}</div>;
}

const DOWNLOAD_MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
  png: "image/png",
};

/**
 * Standard result footer for file tools: editable file name, output size (and before/after
 * when originalBytes is given), and a download button that shows the name and size.
 */
export function DownloadBar({
  data,
  defaultName,
  ext,
  originalBytes,
}: {
  data: Uint8Array | Blob;
  defaultName: string;
  ext: "pdf" | "docx" | "xlsx" | "zip" | "png";
  originalBytes?: number | undefined;
}) {
  const [name, setName] = useState(defaultName);
  const [lastDefault, setLastDefault] = useState(defaultName);
  if (lastDefault !== defaultName) {
    setLastDefault(defaultName);
    setName(defaultName);
  }
  const size = data instanceof Blob ? data.size : data.byteLength;
  const finalName = sanitizeDownloadName(name, ext, defaultName || "download");
  const saved = originalBytes ? 1 - size / originalBytes : null;

  function download() {
    const blob =
      data instanceof Blob
        ? data
        : new Blob([new Uint8Array(data)], {
            type: DOWNLOAD_MIME[ext] ?? "application/octet-stream",
          });
    downloadBlob(blob, finalName);
  }

  return (
    <div
      className="mt-4 w-full rounded-lg border border-border bg-secondary/30 p-3"
      data-testid="download-bar"
    >
      <label className="text-xs font-medium text-muted-foreground" htmlFor="download-name">
        File name
      </label>
      <div className="mt-1 flex items-center gap-1.5">
        <input
          id="download-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
        />
        <span className="text-sm text-muted-foreground">.{ext}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm tabular-nums text-muted-foreground">
          {originalBytes ? (
            <>
              {formatFileBytes(originalBytes)} →{" "}
              <span className="font-semibold text-foreground">{formatFileBytes(size)}</span>
              {saved !== null && (
                <span className={saved > 0 ? "ml-2 text-success" : "ml-2"}>
                  {saved > 0 ? `${Math.round(saved * 100)}% smaller` : "no reduction"}
                </span>
              )}
            </>
          ) : (
            <>
              Output size:{" "}
              <span className="font-semibold text-foreground">{formatFileBytes(size)}</span>
            </>
          )}
        </p>
        <Button type="button" onClick={download}>
          <Download /> Download {finalName} ({formatFileBytes(size)})
        </Button>
      </div>
    </div>
  );
}
