import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { ToolErrorAlert } from "@/components/nexora/tool-ux";
import { CopyTextButton } from "@/components/nexora/text-tool-ui";
import { decodeUrlText, encodeUrlText } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/url-encoder-decoder")({
  head: () => ({
    meta: [
      { title: "URL Encoder & Decoder — NEXORA" },
      {
        name: "description",
        content:
          "Encode and decode URL query components or full URIs locally with UTF-8 Unicode support and malformed percent-encoding error handling.",
      },
      { property: "og:title", content: "URL Encoder & Decoder — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: UrlEncoderDecoderPage,
});

function UrlEncoderDecoderPage() {
  const [mode, setMode] = useState<"encode" | "decode">("encode");
  const [scope, setScope] = useState<"component" | "full_uri">("component");
  const [input, setInput] = useState("");

  const result = useMemo(
    () => (mode === "encode" ? encodeUrlText(input, scope) : decodeUrlText(input, scope)),
    [input, mode, scope],
  );

  function swapDirection() {
    if (!result.ok) return;
    const nextMode = mode === "encode" ? "decode" : "encode";
    setInput(result.output);
    setMode(nextMode);
  }

  function resetAll() {
    setInput("");
    setMode("encode");
    setScope("component");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="URL Encoder & Decoder"
      intro="Percent-encode query parameters or decode encoded URLs safely in your browser with full UTF-8 Unicode support."
      onReset={resetAll}
      instructions={[
        "Choose Encode or Decode mode.",
        "Select Component mode (encodeURIComponent — encodes :, /, ?, &) for query values, or Full URL mode (encodeURI) to preserve URL structure.",
        "Paste text or encoded URL strings to view live conversion.",
      ]}
      limitations={[
        "Malformed percent sequences such as incomplete '%E0%A' or non-hex '%ZZ' trigger a clear decoding error instead of silent corruption.",
      ]}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-lg border border-border bg-secondary/40 p-1">
            {(
              [
                { id: "encode", label: "Encode URL" },
                { id: "decode", label: "Decode URL" },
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

          <div className="flex rounded-lg border border-border bg-secondary/40 p-1">
            {(
              [
                { id: "component", label: "Query Component (encodeURIComponent)" },
                { id: "full_uri", label: "Full URL (encodeURI)" },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  scope === s.id
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title={mode === "encode" ? "Plain Text / URL Parameter" : "Percent-Encoded Input"}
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
              aria-label="URL input"
              placeholder={
                mode === "encode"
                  ? "Enter text or parameters (e.g. name=Aarav & Co + GST 18%)..."
                  : "Paste encoded string (e.g. name%3DAarav%20%26%20Co)..."
              }
              className="w-full rounded-lg border border-input bg-background p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title={mode === "encode" ? "Encoded Output" : "Decoded Text"}
            action={
              <div className="flex gap-2">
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
              </div>
            }
          >
            <textarea
              readOnly
              value={result.ok ? result.output : ""}
              rows={9}
              aria-label="URL output"
              placeholder="Converted output appears here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden"
            />
            {!result.ok && <ToolErrorAlert message={result.error} />}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
