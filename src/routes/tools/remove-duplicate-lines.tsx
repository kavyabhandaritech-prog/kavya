import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { deduplicateLines } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/remove-duplicate-lines")({
  head: () => ({
    meta: [
      { title: "Remove Duplicate Lines — NEXORA" },
      {
        name: "description",
        content:
          "Identify and remove repeated lines from multiline lists while preserving first occurrences, with case sensitivity and live preview.",
      },
      { property: "og:title", content: "Remove Duplicate Lines — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: RemoveDuplicateLinesPage,
});

function RemoveDuplicateLinesPage() {
  const [text, setText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [trimComparison, setTrimComparison] = useState(true);
  const [removeBlankLines, setRemoveBlankLines] = useState(true);

  const result = useMemo(
    () => deduplicateLines(text, { caseSensitive, trimComparison, removeBlankLines }),
    [text, caseSensitive, trimComparison, removeBlankLines],
  );

  function resetAll() {
    setText("");
    setCaseSensitive(true);
    setTrimComparison(true);
    setRemoveBlankLines(true);
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Remove Duplicate Lines"
      intro="Clean multiline lists by detecting repeated lines, preserving the first occurrence, previewing removed duplicates, and exporting clean text."
      onReset={resetAll}
      instructions={[
        "Paste your multiline list, CSV column, emails, or IDs into Source Lines.",
        "Toggle Case-Sensitive matching, Trim whitespace, or Remove blank lines as needed.",
        "Preview unique results and removed duplicates on the right, then Copy, Download .txt, or Apply to Input.",
      ]}
      limitations={[
        "Always keeps the very first appearance of a line and removes subsequent duplicates.",
      ]}
    >
      <div className="space-y-5">
        <CalcSummaryGrid
          cols={3}
          items={[
            { label: "Original Lines", value: formatIntlNumber(result.originalLineCount, 0) },
            {
              label: "Unique Kept Lines",
              value: formatIntlNumber(result.keptLineCount, 0),
              tone: "primary",
            },
            {
              label: "Duplicates / Blank Removed",
              value: formatIntlNumber(result.removedCount, 0),
              tone: result.removedCount > 0 ? "success" : "muted",
            },
          ]}
        />

        <div className="flex flex-wrap gap-5 rounded-xl border border-border bg-card px-4 py-3 text-xs font-medium text-foreground">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Case-sensitive matching</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={trimComparison}
              onChange={(e) => setTrimComparison(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Ignore leading/trailing spaces</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={removeBlankLines}
              onChange={(e) => setRemoveBlankLines(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Remove empty lines</span>
          </label>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title="Source Multiline Text"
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
              aria-label="Multiline text input"
              placeholder="Paste lines here (one item per line)..."
              className="w-full rounded-lg border border-input bg-background p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title="Cleaned Preview"
            action={
              <div className="flex flex-wrap gap-2">
                <CopyTextButton text={result.cleanedText} disabled={!result.cleanedText} />
                <DownloadTextButton
                  text={result.cleanedText}
                  filename="deduplicated-lines.txt"
                  disabled={!result.cleanedText}
                />
              </div>
            }
          >
            <textarea
              readOnly
              value={result.cleanedText}
              rows={11}
              aria-label="Cleaned text preview"
              placeholder="Unique lines will preview here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {result.duplicateSamples.length > 0
                  ? `Sample removed: ${result.duplicateSamples.slice(0, 3).join(", ")}`
                  : "Original input remains untouched until applied."}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!text || result.cleanedText === text}
                onClick={() => setText(result.cleanedText)}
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
