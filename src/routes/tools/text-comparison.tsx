import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { compareTexts } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/text-comparison")({
  head: () => ({
    meta: [
      { title: "Text Comparison — NEXORA" },
      {
        name: "description",
        content:
          "Compare two text blocks side by side to highlight added, removed, modified, and unchanged lines locally in your browser.",
      },
      { property: "og:title", content: "Text Comparison — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TextComparisonPage,
});

function TextComparisonPage() {
  const [leftText, setLeftText] = useState("");
  const [rightText, setRightText] = useState("");
  const [onlyChanges, setOnlyChanges] = useState(false);

  const diff = useMemo(() => compareTexts(leftText, rightText), [leftText, rightText]);
  const visibleRows = useMemo(
    () => (onlyChanges ? diff.rows.filter((r) => r.kind !== "equal") : diff.rows),
    [diff.rows, onlyChanges],
  );

  function swapInputs() {
    setLeftText(rightText);
    setRightText(leftText);
  }

  function resetAll() {
    setLeftText("");
    setRightText("");
    setOnlyChanges(false);
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Text Comparison"
      intro="Compare two versions of text line by line in a clear side-by-side diff highlighting additions, removals, modifications, and unchanged sections."
      onReset={resetAll}
      instructions={[
        "Paste Original Text on the left and Modified Text on the right.",
        "Review color- and symbol-coded side-by-side differences below (+ Added, - Removed, ~ Modified).",
        "Toggle Show only changes to jump straight to edits on long files.",
      ]}
      limitations={[
        "Exact line-by-line Longest Common Subsequence diffing supports up to 1,500 lines per side to keep browser rendering smooth.",
      ]}
    >
      <div className="space-y-5">
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Original Text">
            <textarea
              value={leftText}
              onChange={(e) => setLeftText(e.target.value)}
              rows={9}
              aria-label="Original text input"
              placeholder="Paste original text or draft..."
              className="w-full rounded-lg border border-input bg-background p-3 font-mono text-xs leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>

          <Panel
            title="Modified Text"
            action={
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={swapInputs}>
                  <ArrowLeftRight className="size-3.5" /> Swap
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={resetAll}
                  disabled={!leftText && !rightText}
                >
                  Clear
                </Button>
              </div>
            }
          >
            <textarea
              value={rightText}
              onChange={(e) => setRightText(e.target.value)}
              rows={9}
              aria-label="Modified text input"
              placeholder="Paste updated text to compare..."
              className="w-full rounded-lg border border-input bg-background p-3 font-mono text-xs leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
            />
          </Panel>
        </div>

        {(leftText !== "" || rightText !== "") && (
          <>
            <CalcSummaryGrid
              cols={4}
              items={[
                { label: "Added Lines (+)", value: formatIntlNumber(diff.addedCount, 0), tone: "success" },
                { label: "Removed Lines (-)", value: formatIntlNumber(diff.removedCount, 0), tone: "muted" },
                { label: "Modified Pairs (~)", value: formatIntlNumber(diff.modifiedCount, 0), tone: "primary" },
                { label: "Unchanged Lines", value: formatIntlNumber(diff.unchangedCount, 0) },
              ]}
            />

            {diff.truncatedNote && (
              <div className="rounded-lg border border-border bg-warning/50 px-3.5 py-2.5 text-xs text-warning-foreground">
                {diff.truncatedNote}
              </div>
            )}

            <Panel
              title="Side-by-Side Comparison"
              action={
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={onlyChanges}
                    onChange={(e) => setOnlyChanges(e.target.checked)}
                    className="size-4 rounded border-border accent-brand"
                  />
                  <span>Show only changes</span>
                </label>
              }
            >
              {visibleRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No differences found — both texts match identically.</p>
              ) : (
                <div className="max-h-[460px] overflow-auto rounded-lg border border-border">
                  <table className="w-full min-w-[680px] border-collapse font-mono text-xs tabular-nums">
                    <thead className="sticky top-0 bg-secondary text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="w-12 px-2 py-2 text-right">#</th>
                        <th className="w-8 px-1 py-2 text-center">Op</th>
                        <th className="w-1/2 px-3 py-2">Original</th>
                        <th className="w-12 px-2 py-2 text-right">#</th>
                        <th className="w-8 px-1 py-2 text-center">Op</th>
                        <th className="w-1/2 px-3 py-2">Modified</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border bg-card">
                      {visibleRows.map((row, idx) => {
                        const leftCls =
                          row.kind === "removed" || row.kind === "modified"
                            ? "bg-destructive/10 text-foreground"
                            : "";
                        const rightCls =
                          row.kind === "added" || row.kind === "modified"
                            ? "bg-success/10 text-foreground"
                            : "";

                        return (
                          <tr key={idx} className="align-top">
                            <td className={`px-2 py-1 text-right text-muted-foreground ${leftCls}`}>
                              {row.leftLineNumber ?? ""}
                            </td>
                            <td className={`px-1 py-1 text-center font-semibold ${leftCls}`}>
                              {row.kind === "removed" ? "−" : row.kind === "modified" ? "~" : ""}
                            </td>
                            <td className={`whitespace-pre-wrap break-all px-3 py-1 ${leftCls}`}>
                              {row.leftText}
                            </td>
                            <td className={`border-l border-border px-2 py-1 text-right text-muted-foreground ${rightCls}`}>
                              {row.rightLineNumber ?? ""}
                            </td>
                            <td className={`px-1 py-1 text-center font-semibold ${rightCls}`}>
                              {row.kind === "added" ? "+" : row.kind === "modified" ? "~" : ""}
                            </td>
                            <td className={`whitespace-pre-wrap break-all px-3 py-1 ${rightCls}`}>
                              {row.rightText}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </>
        )}
      </div>
    </ToolShell>
  );
}
