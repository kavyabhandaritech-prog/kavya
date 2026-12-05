import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Download, Eye, EyeOff, FileKey2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

export const Route = createFileRoute("/tools/pdf-protection")({
  head: () => ({
    meta: [
      { title: "PDF Protection (Password Lock) — NEXORA" },
      {
        name: "description",
        content: "Add password encryption and viewing/printing permissions to PDF files locally in your browser.",
      },
      { property: "og:title", content: "PDF Protection — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PdfProtectionPage,
});

const MAX_FILE_BYTES = 45 * 1024 * 1024;

function PdfProtectionPage() {
  const [pdfFile, setPdfFile] = useState<{ name: string; bytes: Uint8Array; pageCount: number } | null>(null);
  const [userPassword, setUserPassword] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    fileName: string;
    pageCount: number;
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
    if (f.size === 0 || f.size > MAX_FILE_BYTES) {
      setError(f.size === 0 ? `"${f.name}" is empty.` : `"${f.name}" exceeds 45 MB limit.`);
      return;
    }

    setBusy(true);
    setProgressText("Validating PDF...");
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

  async function applyProtection() {
    if (!pdfFile) return;
    setError(null);
    setResult(null);
    if (!userPassword && !ownerPassword) {
      setError("Enter an open password (or owner permissions password) before encrypting.");
      return;
    }

    setBusy(true);
    setProgressText("Encrypting PDF streams & strings locally...");
    try {
      const { protectPdfBuffer } = await import("@/lib/calc/pdf-protect");
      const res = await protectPdfBuffer(
        pdfFile.bytes,
        {
          userPassword,
          ownerPassword,
          permissions: { allowPrinting, allowCopying, allowModifying },
        },
        pdfFile.name,
      );
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const base = pdfFile.name.replace(/\.pdf$/i, "");
      setResult({
        bytes: res.bytes,
        fileName: `${base}-protected.pdf`,
        pageCount: res.pageCount,
      });
    } catch {
      setError("Could not encrypt this PDF file.");
    } finally {
      setBusy(false);
      setProgressText("");
    }
  }

  function resetAll() {
    setPdfFile(null);
    setUserPassword("");
    setOwnerPassword("");
    setResult(null);
    setError(null);
    setProgressText("");
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="PDF Protection"
      intro="Encrypt PDF documents locally with an open password and usage permission flags without uploading sensitive files."
      onReset={resetAll}
      instructions={[
        "Upload an unprotected PDF file (up to 45 MB).",
        "Set an Open Password (required whenever someone opens the PDF) and/or an Owner Password to enforce Print/Copy/Edit permissions.",
        "Click Protect PDF and download the encrypted document. Keep your password safely recorded—NEXORA never stores it.",
      ]}
      limitations={[
        "Uses ISO 32000-1 Standard Security Handler RC4 128-bit encryption (broadly supported in Chrome, Edge, Adobe Acrobat, macOS Preview, and mobile PDF viewers). Some strict enterprise policies prefer AES-256.",
        "This tool only adds authorized password protection; it does not unlock or bypass existing passwords on locked PDFs.",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload Unprotected PDF">
          <FileDropZone
            accept=".pdf,application/pdf"
            label="Drop a PDF file here or click to browse"
            hint="Single unprotected .pdf up to 45 MB · Encrypted locally in browser"
            disabled={busy}
            onFiles={handleFiles}
          />
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={progressText} />
        </Panel>

        {pdfFile && (
          <Panel
            title="2. Password & Permission Settings"
            action={
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {pdfFile.name} · {pdfFile.pageCount} pages
              </span>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="prot-user">Open Password (User Password)</Label>
                <div className="relative mt-1">
                  <Input
                    id="prot-user"
                    type={showPasswords ? "text" : "password"}
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    placeholder="Required to open & view PDF"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPasswords ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>
              <div>
                <Label htmlFor="prot-owner">Owner Password (Optional)</Label>
                <Input
                  id="prot-owner"
                  type={showPasswords ? "text" : "password"}
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder="Defaults to Open Password if blank"
                  className="mt-1"
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-5 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowPrinting}
                  onChange={(e) => setAllowPrinting(e.target.checked)}
                  className="size-4 accent-brand"
                />
                <span>Allow printing</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowCopying}
                  onChange={(e) => setAllowCopying(e.target.checked)}
                  className="size-4 accent-brand"
                />
                <span>Allow copying text/images</span>
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={allowModifying}
                  onChange={(e) => setAllowModifying(e.target.checked)}
                  className="size-4 accent-brand"
                />
                <span>Allow editing/annotations</span>
              </label>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-secondary/35 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0 text-brand" />
              <span>
                Note: Password recovery is not possible once encrypted. Store your password safely before sharing or deleting the original copy.
              </span>
            </div>

            <ActionFooterBar>
              <Button type="button" disabled={busy || (!userPassword && !ownerPassword)} onClick={applyProtection}>
                <FileKey2 /> Protect PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}

        {result && (
          <Panel title="3. Protected PDF Ready">
            <div className="mb-4 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              <span>PDF encrypted with RC4 128-bit Standard Security Handler.</span>
            </div>
            <ResultMetricStrip
              items={[
                { label: "Protected Pages", value: String(result.pageCount), accent: "brand" },
                { label: "Encrypted File Size", value: formatFileBytes(result.bytes.byteLength), accent: "success" },
                { label: "Standard", value: "RC4-128 (PDF V2/R3)" },
              ]}
            />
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
                <Download /> Download Protected PDF
              </Button>
            </ActionFooterBar>
          </Panel>
        )}
      </div>
    </ToolShell>
  );
}
