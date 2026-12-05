import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { findAndReplaceText } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/find-and-replace")({
  head: () => ({
    meta: [
      { title: "Find and Replace — NEXORA" },
      {
        name: "description",
        content:
          "Search and replace text occurrences with live replacement count, case-sensitive matching, whole-word toggle, preview, and export.",
      },
      { property: "og:title", content: "Find and Replace — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: FindAndReplacePage,
});

function FindAndReplacePage() {
  const [sourceText, setSourceText] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);

  const result = useMemo(
    () => findAndReplaceText(sourceText, { findText, replaceText, caseSensitive, wholeWord }),
    [sourceText, findText, replaceText, caseSensitive, wholeWord],
  );

  function resetAll() {
    setSourceText("");
    setFindText("");
    setReplaceText("");
    setCaseSensitive(false);
    setWholeWord(false);
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Find and Replace"
      intro="Search for exact phrases or words across any text, see match counts live, preview replacements, and apply or download the updated text."
      onReset={resetAll}
      instructions={[
        "Paste your source text on the left.",
        "Enter the text to search for and the replacement value (leave Replace empty to delete matches).",
        "Review match counts and output preview on the right before copying or applying.",
      ]}
      limitations={[
        "Searches literal text safely (special regex characters like ., *, or ? are matched as plain characters).",
      ]}
    >
      <div className="space-y-5">
        <Panel title="Search & Replace Criteria">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label htmlFor="fr-find">Find Text</Label>
              <Input
                id="fr-find"
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                placeholder="Phrase or word to find..."
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="fr-replace">Replace With</Label>
              <Input
                id="fr-replace"
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                placeholder="Replacement text (optional)..."
                className="mt-1"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-5 text-xs font-medium text-foreground">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                  className="size-4 rounded border-border accent-brand"
                />
                <span>Case-sensitive match</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={wholeWord}
                  onChange={(e) => setWholeWord(e.target.checked)}
                  className="size-4 rounded border-border accent-brand"
                />
                <span>Match whole words only</span>
              </label>
            </div>

            <div className="text-xs font-semibold text-brand tabular-nums">
              {findText
                ? `${formatIntlNumber(result.matchCount, 0)} match${result.matchCount === 1 ? "" : "es"} found`
                : "Enter a search query to count matches"}
            </div>
          </div>
        </Panel>

        <CalcSummaryGrid
          cols={2}
          items={[
            {
              label: "Replacements Matched",
              value: formatIntlNumber(result.matchCount, 0),
              tone: result.matchCount > 0 ? "primary" : "muted",
            },
            {
              label: "Output Character Length",
              value: formatIntlNumber(Array.from(result.replacedText).length, 0),
            },
          ]}
        />

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title="Source Text"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!sourceText && !findText}>
                Reset
              </Button>
            }
          >
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              rows={10}
              aria-label="Find and replace source text"
              placeholder="Paste source text here..."
              className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title="Replaced Output Preview"
            action={
              <div className="flex flex-wrap gap-2">
                <CopyTextButton text={result.replacedText} disabled={!result.replacedText} />
                <DownloadTextButton
                  text={result.replacedText}
                  filename="replaced-text.txt"
                  disabled={!result.replacedText}
                />
              </div>
            }
          >
            <textarea
              readOnly
              value={result.replacedText}
              rows={10}
              aria-label="Replaced output preview"
              placeholder="Replaced preview will appear here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 text-sm leading-relaxed text-foreground outline-hidden"
            />
            <div className="mt-3 flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!findText || result.matchCount === 0}
                onClick={() => setSourceText(result.replacedText)}
              >
                Apply replacements to source
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
