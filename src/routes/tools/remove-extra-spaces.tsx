import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { CopyTextButton, DownloadTextButton } from "@/components/nexora/text-tool-ui";
import { cleanExtraSpaces } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/remove-extra-spaces")({
  head: () => ({
    meta: [
      { title: "Remove Extra Spaces — NEXORA" },
      {
        name: "description",
        content:
          "Strip leading/trailing whitespace, collapse multiple spaces and tabs, and clean blank lines while optionally keeping line breaks.",
      },
      { property: "og:title", content: "Remove Extra Spaces — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: RemoveExtraSpacesPage,
});

function RemoveExtraSpacesPage() {
  const [text, setText] = useState("");
  const [trimLines, setTrimLines] = useState(true);
  const [collapseInlineSpaces, setCollapseInlineSpaces] = useState(true);
  const [removeBlankLines, setRemoveBlankLines] = useState(true);
  const [preserveLineBreaks, setPreserveLineBreaks] = useState(true);

  const result = useMemo(
    () =>
      cleanExtraSpaces(text, {
        trimLines,
        collapseInlineSpaces,
        removeBlankLines,
        preserveLineBreaks,
      }),
    [text, trimLines, collapseInlineSpaces, removeBlankLines, preserveLineBreaks],
  );

  function resetAll() {
    setText("");
    setTrimLines(true);
    setCollapseInlineSpaces(true);
    setRemoveBlankLines(true);
    setPreserveLineBreaks(true);
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Remove Extra Spaces"
      intro="Strip leading and trailing whitespace, collapse repeated spaces or tabs, and remove empty lines with optional line-break preservation."
      onReset={resetAll}
      instructions={[
        "Paste messy text copied from PDFs, emails, or documents on the left.",
        "Configure whitespace options such as Preserve line breaks.",
        "Copy or download the cleaned text from the right pane.",
      ]}
    >
      <div className="space-y-5">
        <CalcSummaryGrid
          cols={3}
          items={[
            { label: "Original Characters", value: formatIntlNumber(result.originalLength, 0) },
            { label: "Cleaned Characters", value: formatIntlNumber(result.cleanedLength, 0), tone: "primary" },
            {
              label: "Spaces / Lines Removed",
              value: formatIntlNumber(result.charactersRemoved, 0),
              tone: result.charactersRemoved > 0 ? "success" : "muted",
            },
          ]}
        />

        <div className="flex flex-wrap gap-5 rounded-xl border border-border bg-card px-4 py-3 text-xs font-medium text-foreground">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={trimLines}
              onChange={(e) => setTrimLines(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Trim leading &amp; trailing spaces</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={collapseInlineSpaces}
              onChange={(e) => setCollapseInlineSpaces(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Collapse repeated spaces &amp; tabs</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={removeBlankLines}
              onChange={(e) => setRemoveBlankLines(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Remove unnecessary blank lines</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={preserveLineBreaks}
              onChange={(e) => setPreserveLineBreaks(e.target.checked)}
              className="size-4 rounded border-border accent-brand"
            />
            <span>Preserve line breaks</span>
          </label>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel
            title="Input Text"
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
              aria-label="Text with extra spaces"
              placeholder="Paste text with double spaces, tabs, or blank lines..."
              className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title="Cleaned Output"
            action={
              <div className="flex flex-wrap gap-2">
                <CopyTextButton text={result.cleanedText} disabled={!result.cleanedText} />
                <DownloadTextButton
                  text={result.cleanedText}
                  filename="cleaned-spaces.txt"
                  disabled={!result.cleanedText}
                />
              </div>
            }
          >
            <textarea
              readOnly
              value={result.cleanedText}
              rows={11}
              aria-label="Cleaned text output"
              placeholder="Cleaned output appears here..."
              className="w-full rounded-lg border border-border bg-secondary/35 p-3.5 text-sm leading-relaxed text-foreground outline-hidden"
            />
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
