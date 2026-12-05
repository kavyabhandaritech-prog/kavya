import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { reverseText, type TextReverseMode } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/text-reverser")({
  head: () => ({
    meta: [
      { title: "Text Reverser — NEXORA" },
      {
        name: "description",
        content:
          "Reverse character order, word order per line, or line sequence safely with full Unicode support.",
      },
      { property: "og:title", content: "Text Reverser — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TextReverserPage,
});

const REVERSE_MODES: { id: TextReverseMode; label: string }[] = [
  { id: "characters", label: "Reverse Characters" },
  { id: "words", label: "Reverse Words (Per Line)" },
  { id: "lines", label: "Reverse Line Order" },
];

function TextReverserPage() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<TextReverseMode>("characters");

  const output = useMemo(() => reverseText(text, mode), [text, mode]);

  function resetAll() {
    setText("");
    setMode("characters");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Text Reverser"
      intro="Flip text backwards by individual characters, word order on each line, or line order from bottom to top."
      onReset={resetAll}
      instructions={[
        "Paste or type text on the left.",
        "Pick Reverse Characters, Reverse Words, or Reverse Line Order.",
        "Copy or download the reversed output.",
      ]}
      limitations={[
        "Character reversal handles multi-byte Unicode symbols safely without splitting surrogate pairs.",
      ]}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Text reverse mode">
          {REVERSE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === m.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title="Source Text"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!text}>
                Clear
              </Button>
            }
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              aria-label="Text to reverse"
              placeholder="Enter text or multiple lines..."
              className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title="Reversed Output"
            action={
              <div className="flex flex-wrap gap-2">
                <CopyTextButton text={output} disabled={!output} />
                <DownloadTextButton text={output} filename="reversed-text.txt" disabled={!output} />
              </div>
            }
          >
            <textarea
              readOnly
              value={output}
              rows={10}
              aria-label="Reversed text output"
              placeholder="Reversed text appears here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 text-sm leading-relaxed text-foreground outline-hidden"
            />
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
