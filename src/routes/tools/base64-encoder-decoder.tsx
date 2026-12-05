import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { ToolErrorAlert } from "@/components/nexora/tool-ux";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { decodeBase64Utf8, encodeBase64Utf8 } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/base64-encoder-decoder")({
  head: () => ({
    meta: [
      { title: "Base64 Encoder & Decoder — NEXORA" },
      {
        name: "description",
        content:
          "UTF-8 safe Base64 encoder and decoder with strict validation and Unicode/Hindi support.",
      },
      { property: "og:title", content: "Base64 Encoder & Decoder — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Base64Page,
});

function Base64Page() {
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [input, setInput] = useState("");

  const result = useMemo(() => {
    if (mode === "encode") {
      return { ok: true as const, output: input ? encodeBase64Utf8(input) : "" };
    }
    return decodeBase64Utf8(input);
  }, [input, mode]);

  function swapDirection() {
    if (!result.ok || !result.output) return;
    setInput(result.output);
    setMode((m) => (m === "encode" ? "decode" : "encode"));
  }

  function resetAll() {
    setInput("");
    setMode("encode");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Base64 Encoder & Decoder"
      intro="Encode UTF-8 text (including Hindi, symbols, and emojis) into Base64 or decode and validate Base64 strings back to readable text."
      onReset={resetAll}
      instructions={[
        "Choose Encode to Base64 or Decode from Base64.",
        "Enter text or paste a Base64 string (standard or URL-safe).",
        "Copy or download the converted result.",
      ]}
      limitations={[
        "Base64 is a plain text encoding format, NOT encryption. Anyone can decode Base64 immediately — never use it to hide passwords or confidential secrets.",
      ]}
    >
      <div className="space-y-5">
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg border border-border bg-warning/50 px-3.5 py-2.5 text-xs text-warning-foreground"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>Encoding, Not Encryption:</strong> Base64 transforms text into ASCII characters for transport compatibility. It provides <strong>no security or secrecy</strong>.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-lg border border-border bg-secondary/40 p-1">
            {(
              [
                { id: "encode", label: "Encode Text → Base64" },
                { id: "decode", label: "Decode Base64 → Text" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  mode === m.id
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title={mode === "encode" ? "Plain UTF-8 Text" : "Base64 String"}
            action={
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!input}>
                Clear
              </Button>
            }
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={9}
              aria-label="Base64 tool input"
              placeholder={
                mode === "encode"
                  ? "Enter any plain text, JSON, or Unicode string..."
                  : "Paste valid Base64 string (e.g. SGVsbG8gd29ybGQ=)..."
              }
              className="w-full rounded-lg border border-input bg-background p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title={mode === "encode" ? "Base64 Output" : "Decoded UTF-8 Text"}
            action={
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!result.ok || !result.output}
                  onClick={swapDirection}
                >
                  <ArrowLeftRight className="size-3.5" /> Flip
                </Button>
                <CopyTextButton text={result.ok ? result.output : ""} disabled={!result.ok || !result.output} />
                <DownloadTextButton
                  text={result.ok ? result.output : ""}
                  filename={mode === "encode" ? "encoded-base64.txt" : "decoded-text.txt"}
                  disabled={!result.ok || !result.output}
                />
              </div>
            }
          >
            <textarea
              readOnly
              value={result.ok ? result.output : ""}
              rows={9}
              aria-label="Base64 tool output"
              placeholder="Converted result appears here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden"
            />
            {!result.ok && <ToolErrorAlert message={result.error} />}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
