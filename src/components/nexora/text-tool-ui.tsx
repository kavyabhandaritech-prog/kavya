import { useState } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/lib/xlsx-export";

export function CopyTextButton({
  text,
  label = "Copy",
  disabled = false,
}: {
  text: string;
  label?: string;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback hidden textarea copy
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } finally {
        ta.remove();
      }
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled || !text}
      onClick={handleCopy}
    >
      {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      <span>{copied ? "Copied" : label}</span>
    </Button>
  );
}

export function DownloadTextButton({
  text,
  filename,
  label = "Download .txt",
  disabled = false,
}: {
  text: string;
  filename: string;
  label?: string;
  disabled?: boolean;
}) {
  function handleDownload() {
    if (!text) return;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    downloadBlob(blob, filename);
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled || !text}
      onClick={handleDownload}
    >
      <Download className="size-3.5" />
      <span>{label}</span>
    </Button>
  );
}
