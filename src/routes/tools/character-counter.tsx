import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid, formatIntlNumber } from "@/components/nexora/calculator-ui";
import { CopyTextButton } from "@/components/nexora/text-tool-ui";
import { analyzeText } from "@/lib/calc/text-tools";

export const Route = createFileRoute("/tools/character-counter")({
  head: () => ({
    meta: [
      { title: "Character Counter — NEXORA" },
      {
        name: "description",
        content:
          "Count characters with and without spaces, UTF-8 byte size, and track remaining characters against custom or social media limits.",
      },
      { property: "og:title", content: "Character Counter — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: CharacterCounterPage,
});

const LIMIT_PRESETS = [
  { label: "X / Short Post (280)", limit: 280 },
  { label: "Meta Description (160)", limit: 160 },
  { label: "SEO Title (60)", limit: 60 },
  { label: "Instagram Caption (2,200)", limit: 2200 },
  { label: "LinkedIn Post (3,000)", limit: 3000 },
];

function CharacterCounterPage() {
  const [text, setText] = useState("");
  const [limitRaw, setLimitRaw] = useState("280");
  const stats = useMemo(() => analyzeText(text), [text]);

  const parsedLimit = Number(limitRaw);
  const validLimit =
    limitRaw.trim() !== "" && Number.isFinite(parsedLimit) && parsedLimit > 0
      ? Math.floor(parsedLimit)
      : null;
  const remaining = validLimit !== null ? validLimit - stats.charactersWithSpaces : null;

  function resetAll() {
    setText("");
    setLimitRaw("280");
  }

  return (
    <ToolShell
      category="Text & Writing"
      title="Character Counter"
      intro="Count characters with and without spaces, check UTF-8 byte length, and track remaining characters against custom or optional social limits."
      onReset={resetAll}
      instructions={[
        "Type or paste your text in the box below.",
        "Enter any custom character limit or select an optional platform preset.",
        "Monitor remaining characters and UTF-8 bytes immediately.",
      ]}
      limitations={[
        "Platform character limits are general reference lengths and may vary by account tier or platform updates.",
      ]}
    >
      <div className="space-y-5">
        <CalcSummaryGrid
          cols={4}
          items={[
            {
              label: "Total Characters",
              value: formatIntlNumber(stats.charactersWithSpaces, 0),
              sublabel: `${formatIntlNumber(stats.utf8Bytes, 0)} UTF-8 bytes`,
              tone: "primary",
            },
            {
              label: "Excluding Spaces",
              value: formatIntlNumber(stats.charactersWithoutSpaces, 0),
            },
            {
              label: "Remaining vs Limit",
              value:
                remaining === null
                  ? "—"
                  : remaining < 0
                    ? `${formatIntlNumber(Math.abs(remaining), 0)} over`
                    : `${formatIntlNumber(remaining, 0)} left`,
              sublabel: validLimit !== null ? `Limit: ${formatIntlNumber(validLimit, 0)}` : "Enter positive limit",
              tone: remaining !== null && remaining < 0 ? "muted" : "success",
            },
            {
              label: "Words / Lines",
              value: `${formatIntlNumber(stats.words, 0)}w / ${formatIntlNumber(stats.lines, 0)}L`,
            },
          ]}
        />

        <Panel
          title="Character Limit & Text"
          action={
            <div className="flex flex-wrap gap-2">
              <CopyTextButton text={text} disabled={!text} />
              <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={!text && limitRaw === "280"}>
                Reset
              </Button>
            </div>
          }
        >
          <div className="mb-4 grid gap-4 md:grid-cols-[200px_1fr] md:items-end">
            <div>
              <Label htmlFor="char-limit">Custom Limit</Label>
              <Input
                id="char-limit"
                inputMode="numeric"
                value={limitRaw}
                onChange={(e) => setLimitRaw(e.target.value)}
                aria-invalid={validLimit === null}
                className="mt-1 tabular-nums"
              />
              {validLimit === null && (
                <p role="alert" className="mt-1 text-xs text-destructive">
                  Enter a positive whole number limit.
                </p>
              )}
            </div>

            <div>
              <span className="text-xs font-medium text-muted-foreground">Optional Limit Presets:</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {LIMIT_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setLimitRaw(String(p.limit))}
                    className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      validLimit === p.limit
                        ? "border-brand bg-brand-soft text-brand-soft-foreground"
                        : "border-border bg-secondary/40 text-foreground hover:bg-secondary"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            aria-label="Character counter text input"
            placeholder="Type or paste your text to check exact length..."
            className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
          />

          {remaining !== null && remaining < 0 && (
            <p role="alert" className="mt-2 text-xs font-medium text-destructive">
              Text exceeds your {formatIntlNumber(validLimit!, 0)}-character limit by{" "}
              {formatIntlNumber(Math.abs(remaining), 0)} character(s).
            </p>
          )}
        </Panel>
      </div>
    </ToolShell>
  );
}
