import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { convertTextCase, type TextCaseMode } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/text-case-converter")({
  head: () => ({
    meta: [
      { title: "Text Case Converter — NEXORA" },
      {
        name: "description",
        content:
          "Convert text between UPPERCASE, lowercase, Title Case, Sentence case, Capitalise Each Word, and tOGGLE cASE locally.",
      },
      { property: "og:title", content: "Text Case Converter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TextCaseConverterPage,
});

const CASE_MODES: { id: TextCaseMode; label: string; desc: string }[] = [
  { id: "sentence", label: "Sentence case", desc: "Capitalizes start of sentences" },
  { id: "upper", label: "UPPERCASE", desc: "All letters capitalized" },
  { id: "lower", label: "lowercase", desc: "All letters lowercase" },
  { id: "title", label: "Title Case", desc: "Minor words stay lowercase" },
  { id: "capitalize_words", label: "Capitalise Each Word", desc: "Every word capitalized" },
  { id: "toggle", label: "tOGGLE cASE", desc: "Inverts current letter cases" },
];

function TextCaseConverterPage() {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<TextCaseMode>("sentence");

  const output = useMemo(() => convertTextCase(text, mode), [text, mode]);

  function resetAll() {
    setText("");
    setMode("sentence");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Text Case Converter"
      intro="Convert text cleanly between UPPERCASE, lowercase, Title Case, Sentence case, Capitalise Each Word, and Toggle Case."
      onReset={resetAll}
      instructions={[
        "Type or paste your text in the input pane.",
        "Click any of the 6 case options to preview converted output immediately.",
        "Copy the result or click Apply Output to Input to continue editing.",
      ]}
      limitations={[
        "Title Case follows standard English minor-word rules (for example, keeping 'of', 'and', 'the', 'in' lowercase except at the start or end).",
      ]}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Case conversion modes">
          {CASE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              title={m.desc}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
            title="Original Text"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!text}>
                Clear
              </Button>
            }
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={11}
              aria-label="Original text"
              placeholder="Paste or type text to convert case..."
              className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title={`Converted Output (${CASE_MODES.find((m) => m.id === mode)?.label})`}
            action={
              <div className="flex flex-wrap gap-2">
                <CopyTextButton text={output} disabled={!output} />
                <DownloadTextButton text={output} filename="converted-text.txt" disabled={!output} />
              </div>
            }
          >
            <textarea
              readOnly
              value={output}
              rows={11}
              aria-label="Converted text preview"
              placeholder="Converted text will appear here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 text-sm leading-relaxed text-foreground outline-hidden"
            />
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!output || output === text}
                onClick={() => setText(output)}
              >
                Apply to input
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
