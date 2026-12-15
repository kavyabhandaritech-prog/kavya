import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Eye, EyeOff, Unlock } from "lucide-react";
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
import { suggestedName } from "@/lib/calc/pdf-tools";

export const Route = createFileRoute("/tools/pdf-unlock")({
  head: () => ({
    meta: [
      { title: "Unlock PDF — NEXORA" },
      {
        name: "description",
        content:
          "Remove the password and print/copy restrictions from a PDF you have the password for. Runs in your browser.",
      },
      { property: "og:title", content: "Unlock PDF — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: UnlockPdfPage,
});

const MAX_FILE_BYTES = 60 * 1024 * 1024;

function UnlockPdfPage() {
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    bytes: Uint8Array;
    pageCount: number;
    hadOpenPassword: boolean;
  } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setResult(null);
    setFile(null);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf")
      return setError(`"${f.name}" is not a PDF file.`);
    if (f.size === 0) return setError(`"${f.name}" is empty.`);
    if (f.size > MAX_FILE_BYTES) return setError(`"${f.name}" is larger than 60 MB.`);
    const bytes = new Uint8Array(await f.arrayBuffer());
    const { isPdfEncrypted } = await import("@/lib/calc/pdf-unlock");
    if (!(await isPdfEncrypted(bytes)))
      return setError(`"${f.name}" is not password-protected, so there is nothing to unlock.`);
    setFile({ name: f.name, bytes });
  }

  async function run() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const { unlockPdf } = await import("@/lib/calc/pdf-unlock");
      const res = await unlockPdf(file.bytes, password, file.name);
      if (!res.ok) return setError(res.error);
      setResult(res);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ToolShell
      category="PDF & Documents"
      title="Unlock PDF"
      intro="Remove the open password and the print, copy and edit restrictions from a PDF. You need the password; the file is decrypted in your browser and never uploaded."
      onReset={() => {
        setFile(null);
        setPassword("");
        setResult(null);
        setError(null);
      }}
      instructions={[
        "Upload the protected PDF.",
        "Enter its password. Files that only restrict printing or copying can be unlocked with the box left empty.",
        "Click Unlock PDF, set the file name, and download a copy that opens without a password.",
      ]}
      limitations={[
        "This tool does not guess or crack passwords. Only unlock files you own or are allowed to change.",
        "Supports standard PDF encryption (RC4 40/128-bit, AES-128 and AES-256).",
      ]}
    >
      <div className="space-y-6">
        <Panel title="1. Upload protected PDF">
          <FileDropZone
            accept="application/pdf,.pdf"
            label="Drop a PDF here or click to browse"
            hint="Up to 60 MB · Processed locally"
            disabled={busy}
            onFiles={handleFiles}
          />
          {file && (
            <p className="mt-3 text-sm text-muted-foreground">{file.name} · password-protected</p>
          )}
          <ToolErrorAlert message={error} />
          <ProcessingStatusBar busy={busy} text={busy ? "Decrypting..." : ""} />
        </Panel>

        {file && (
          <Panel title="2. Enter password">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run();
              }}
            >
              <Label htmlFor="unlock-password">PDF password</Label>
              <div className="mt-1 flex max-w-sm gap-2">
                <Input
                  id="unlock-password"
                  type={show ? "text" : "password"}
                  autoComplete="off"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setResult(null);
                  }}
                  placeholder="Leave empty if it opens without one"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={show ? "Hide password" : "Show password"}
                  onClick={() => setShow((s) => !s)}
                >
                  {show ? <EyeOff /> : <Eye />}
                </Button>
              </div>
              <ActionFooterBar>
                <Button type="submit" disabled={busy}>
                  <Unlock /> Unlock PDF
                </Button>
              </ActionFooterBar>
            </form>
            {result && (
              <>
                <p className="mt-4 text-sm text-success">
                  Unlocked {result.pageCount} {result.pageCount === 1 ? "page" : "pages"}.{" "}
                  {result.hadOpenPassword
                    ? "The open password and restrictions were removed."
                    : "Print, copy and edit restrictions were removed."}
                </p>
                <DownloadBar
                  data={result.bytes}
                  defaultName={suggestedName(file.name, "unlocked")}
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
