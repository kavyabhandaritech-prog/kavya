import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { analyzeText } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/word-counter")({
  head: () => ({
    meta: [
      { title: "Word Counter — NEXORA" },
      {
        name: "description",
        content:
          "Count words, characters with and without spaces, paragraphs, sentences, and reading time live in your browser.",
      },
      { property: "og:title", content: "Word Counter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: WordCounterPage,
});

function WordCounterPage() {
  const [text, setText] = useState("");
  const stats = useMemo(() => analyzeText(text), [text]);

  function resetAll() {
    setText("");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Word Counter"
      intro="Count words, characters (with and without spaces), sentences, paragraphs, and reading time live as you type or paste text."
      onReset={resetAll}
      instructions={[
        "Paste or type English, Hindi, or multilingual text into the editor below.",
        "Metrics update immediately on every keystroke with zero network calls.",
        "Copy or download your text as a UTF-8 .txt file whenever ready.",
      ]}
      limitations={[
        "Reading time uses a standard 200 words-per-minute silent reading pace.",
        "Supports Unicode scripts including Devanagari/Hindi and emojis without splitting multi-byte characters.",
      ]}
    >
      <div className="space-y-5">
        <CalcSummaryGrid
          cols={3}
          items={[
            { label: "Words", value: formatIntlNumber(stats.words, 0), tone: "primary" },
            {
              label: "Characters (With Spaces)",
              value: formatIntlNumber(stats.charactersWithSpaces, 0),
            },
            {
              label: "Characters (No Spaces)",
              value: formatIntlNumber(stats.charactersWithoutSpaces, 0),
            },
            { label: "Sentences", value: formatIntlNumber(stats.sentences, 0) },
            { label: "Paragraphs", value: formatIntlNumber(stats.paragraphs, 0) },
            {
              label: "Est. Reading Time",
              value: stats.readingTimeLabel,
              sublabel: "At 200 words/min",
              tone: "success",
            },
          ]}
        />

        <Panel
          title="Text Input"
          action={
            <div className="flex flex-wrap gap-2">
              <CopyTextButton text={text} disabled={!text} />
              <DownloadTextButton text={text} filename="text-document.txt" disabled={!text} />
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!text}>
                Clear
              </Button>
            </div>
          }
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={12}
            aria-label="Text to analyze"
            placeholder="Type or paste your text here..."
            className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
          />
          <p className="mt-2 text-xs text-muted-foreground tabular-nums">
            Total lines: {formatIntlNumber(stats.lines, 0)} · UTF-8 size: {formatIntlNumber(stats.utf8Bytes, 0)} bytes
          </p>
        </Panel>
      </div>
    </ToolShell>
  );
}
