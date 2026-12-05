import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { sortTextLines, type TextSortMode } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/text-sorter")({
  head: () => ({
    meta: [
      { title: "Text Sorter — NEXORA" },
      {
        name: "description",
        content:
          "Sort multiline lists alphabetically, reverse-alphabetically, numerically, or by line length with optional duplicate removal and safe preview before applying.",
      },
      { property: "og:title", content: "Text Sorter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TextSorterPage,
});

const SORT_MODES: { id: TextSortMode; label: string }[] = [
  { id: "alpha_asc", label: "A → Z Alphabetical" },
  { id: "alpha_desc", label: "Z → A Reverse" },
  { id: "numeric_asc", label: "Numeric Low → High" },
  { id: "numeric_desc", label: "Numeric High → Low" },
  { id: "length_asc", label: "Length Shortest → Longest" },
];

function TextSorterPage() {
  const [sourceText, setSourceText] = useState("");
  const [mode, setMode] = useState<TextSortMode>("alpha_asc");
  const [removeDuplicates, setRemoveDuplicates] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [ignoreBlankLines, setIgnoreBlankLines] = useState(true);

  const result = useMemo(
    () => sortTextLines(sourceText, { mode, removeDuplicates, caseSensitive, ignoreBlankLines }),
    [sourceText, mode, removeDuplicates, caseSensitive, ignoreBlankLines],
  );

  function resetAll() {
    setSourceText("");
    setMode("alpha_asc");
    setRemoveDuplicates(false);
    setCaseSensitive(false);
    setIgnoreBlankLines(true);
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Text Sorter"
      intro="Sort lines alphabetically, reverse-alphabetically, numerically, or by length while keeping original input intact until you confirm changes."
      onReset={resetAll}
      instructions={[
        "Paste lines into Original Text on the left.",
        "Select sort order and optional duplicate/blank-line filters.",
        "Inspect the Sorted Preview on the right; copy/download directly or click Confirm & Apply to Overwrite Input.",
      ]}
      limitations={[
        "Numeric sort extracts leading signed decimal numbers (allowing optional ₹ or commas) and places non-numeric lines at the bottom.",
      ]}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sort order">
          {SORT_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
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

        <div className="flex flex-wrap gap-5 rounded-xl border border-border bg-card px-4 py-3 text-xs font-medium text-foreground">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={removeDuplicates}
              onChange={(e) => setRemoveDuplicates(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Remove duplicates</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Case-sensitive order</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={ignoreBlankLines}
              onChange={(e) => setIgnoreBlankLines(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Ignore blank lines</span>
          </label>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title="Original Text (Preserved)"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!sourceText}>
                Clear
              </Button>
            }
          >
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              rows={11}
              aria-label="Original unsorted text"
              placeholder="Paste lines to sort (one entry per line)..."
              className="w-full rounded-lg border border-input bg-background p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title="Sorted Preview"
            action={
              <div className="flex flex-wrap gap-2">
                <CopyTextButton text={result.sortedText} disabled={!result.sortedText} />
                <DownloadTextButton
                  text={result.sortedText}
                  filename="sorted-lines.txt"
                  disabled={!result.sortedText}
                />
              </div>
            }
          >
            <textarea
              readOnly
              value={result.sortedText}
              rows={11}
              aria-label="Sorted lines preview"
              placeholder="Sorted preview appears here without modifying your original input..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 font-mono text-xs leading-relaxed text-foreground outline-hidden"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">
                {result.lineCount} lines
                {result.removedDuplicatesCount > 0 ? ` · ${result.removedDuplicatesCount} duplicates removed` : ""}
                {result.nonNumericCount > 0 ? ` · ${result.nonNumericCount} non-numeric moved to end` : ""}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!sourceText || result.sortedText === sourceText}
                onClick={() => setSourceText(result.sortedText)}
              >
                Confirm &amp; Apply to Input
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
