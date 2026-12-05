import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { CopyTextButton } from "@/components/nexora/text-tool-ui";
import { analyzeText } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/sentence-counter")({
  head: () => ({
    meta: [
      { title: "Sentence Counter — NEXORA" },
      {
        name: "description",
        content:
          "Count sentences, words, paragraphs, and average sentence length while respecting abbreviations, decimals, and multilingual punctuation.",
      },
      { property: "og:title", content: "Sentence Counter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SentenceCounterPage,
});

function SentenceCounterPage() {
  const [text, setText] = useState("");
  const stats = useMemo(() => analyzeText(text), [text]);

  function resetAll() {
    setText("");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Sentence Counter"
      intro="Count sentences, words, and paragraphs accurately while handling common abbreviations, decimal numbers, ellipses, and Hindi punctuation."
      onReset={resetAll}
      instructions={[
        "Paste or type your paragraph or article below.",
        "Review sentence, word, and paragraph counts along with average words per sentence.",
        "Inspect the detected sentence breakdown below to verify punctuation boundaries.",
      ]}
      limitations={[
        "Protects common abbreviations (Mr., Dr., Rs., e.g., i.e., No., Pvt., Ltd.) and decimal figures from false sentence splits; unusual domain-specific abbreviations may still be counted as sentence breaks.",
      ]}
    >
      <div className="space-y-5">
        <CalcSummaryGrid
          cols={4}
          items={[
            { label: "Sentences", value: formatIntlNumber(stats.sentences, 0), tone: "primary" },
            { label: "Words", value: formatIntlNumber(stats.words, 0) },
            { label: "Paragraphs", value: formatIntlNumber(stats.paragraphs, 0) },
            {
              label: "Avg Words / Sentence",
              value: stats.avgWordsPerSentence.toFixed(1),
            },
          ]}
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)]">
          <Panel
            title="Source Text"
            action={
              <div className="flex gap-2">
                <CopyTextButton text={text} disabled={!text} />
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
              aria-label="Sentence counter input"
              placeholder="Paste sentences here (supports ., !, ?, …, decimals like 12.50, abbreviations like Dr. / Rs., and Hindi ।)..."
              className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel title="Detected Sentences Preview">
            {stats.sentenceList.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Sentences will appear numbered here as soon as you enter text.
              </p>
            ) : (
              <ol className="max-h-80 list-decimal space-y-2 overflow-auto pl-5 text-xs leading-relaxed text-foreground">
                {stats.sentenceList.slice(0, 150).map((s, idx) => (
                  <li key={idx} className="rounded border border-border/60 bg-secondary/25 px-2.5 py-1.5">
                    {s}
                  </li>
                ))}
                {stats.sentenceList.length > 150 && (
                  <li className="list-none text-muted-foreground">
                    Showing first 150 of {formatIntlNumber(stats.sentenceList.length, 0)} sentences.
                  </li>
                )}
              </ol>
            )}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
