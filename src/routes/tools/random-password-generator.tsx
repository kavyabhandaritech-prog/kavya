import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { CalcSummaryGrid } from "@/components/nexora/calculator-ui";
import { CopyTextButton } from "@/components/nexora/text-tool-ui";
import { generateSecurePasswords } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/random-password-generator")({
  head: () => ({
    meta: [
      { title: "Random Password Generator — NEXORA" },
      {
        name: "description",
        content:
          "Generate strong, cryptographically random passwords locally using Web Crypto (crypto.getRandomValues). Zero storage or network transmission.",
      },
      { property: "og:title", content: "Random Password Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: RandomPasswordGeneratorPage,
});

function strengthLabel(bits: number): { label: string; tone: "default" | "success" | "primary" } {
  if (bits >= 80) return { label: "Very Strong", tone: "success" };
  if (bits >= 60) return { label: "Strong", tone: "primary" };
  if (bits >= 40) return { label: "Moderate", tone: "default" };
  return { label: "Weak — Increase Length", tone: "default" };
}

function RandomPasswordGeneratorPage() {
  const [length, setLength] = useState(16);
  const [count, setCount] = useState(5);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);
  const [nonce, setNonce] = useState(0);

  const result = useMemo(
    () =>
      generateSecurePasswords({
        length,
        uppercase,
        lowercase,
        numbers,
        symbols,
        excludeAmbiguous,
        count,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [length, count, uppercase, lowercase, numbers, symbols, excludeAmbiguous, nonce],
  );

  function resetAll() {
    setLength(16);
    setCount(5);
    setUppercase(true);
    setLowercase(true);
    setNumbers(true);
    setSymbols(true);
    setExcludeAmbiguous(false);
    setNonce((n) => n + 1);
  }

  const strength = result.ok ? strengthLabel(result.data.entropyBits) : null;

  return (
    <ToolShell
      category="QR & Generators"
      title="Random Password Generator"
      intro="Generate unbiased, cryptographically random passwords right inside your browser using Web Crypto (crypto.getRandomValues). Nothing is stored or sent anywhere."
      onReset={resetAll}
      instructions={[
        "Pick a password length (12–24+ characters recommended) and choose how many passwords to generate at once.",
        "Toggle uppercase, lowercase, numbers, symbols, and optionally exclude look-alike characters (0, O, o, 1, l, I, |).",
        "Click Regenerate anytime for a fresh batch and copy individual passwords or all at once.",
      ]}
      limitations={[
        "Passwords exist only in transient React state in your open tab and are never saved to localStorage, cookies, or any server.",
        "If all character types are unchecked or length is out of bounds (4–128), clear validation feedback is shown instead of weak output.",
      ]}
    >
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-border bg-secondary/40 px-4 py-3 text-xs leading-relaxed text-foreground">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
        <p className="text-muted-foreground">
          <strong className="text-foreground">Client-Side Cryptographic Privacy:</strong> Generated directly in
          memory using <code className="font-mono text-foreground">window.crypto.getRandomValues</code> with
          rejection sampling to eliminate modulo bias. Generated passwords are never saved or logged.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel title="Password Rules">
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="pw-length">Length ({length} characters)</Label>
                  <Input
                    id="pw-length-num"
                    type="number"
                    min={4}
                    max={128}
                    value={length}
                    onChange={(e) => setLength(Number(e.target.value) || 4)}
                    className="h-8 w-20 text-right tabular-nums"
                    aria-label="Password length number"
                  />
                </div>
                <input
                  id="pw-length"
                  type="range"
                  min={4}
                  max={64}
                  value={Math.min(64, Math.max(4, length))}
                  onChange={(e) => setLength(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                />
                {!result.ok && <FieldError msg={result.errors["length"]} />}
              </div>

              <div>
                <Label htmlFor="pw-count">How many passwords (1–20)</Label>
                <Input
                  id="pw-count"
                  type="number"
                  min={1}
                  max={20}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                  className="mt-1.5 w-28 tabular-nums"
                />
                {!result.ok && <FieldError msg={result.errors["count"]} />}
              </div>

              <div className="space-y-2.5 pt-1 text-sm">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={uppercase}
                    onChange={(e) => setUppercase(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>Uppercase letters (A–Z)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={lowercase}
                    onChange={(e) => setLowercase(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>Lowercase letters (a–z)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={numbers}
                    onChange={(e) => setNumbers(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>Numbers (0–9)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={symbols}
                    onChange={(e) => setSymbols(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>Symbols (!@#$%^&amp;*...)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 pt-1 text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={excludeAmbiguous}
                    onChange={(e) => setExcludeAmbiguous(e.target.checked)}
                    className="size-4 accent-brand"
                  />
                  <span>Exclude ambiguous characters (0, O, o, 1, l, I, |)</span>
                </label>
              </div>

              {!result.ok && <FieldError msg={result.errors["charset"]} />}

              <Button type="button" className="w-full" onClick={() => setNonce((n) => n + 1)}>
                <RefreshCw className="size-3.5" /> Regenerate Passwords
              </Button>
            </div>
          </Panel>
        </div>

        <div className="space-y-5 lg:col-span-7">
          {result.ok && strength && (
            <CalcSummaryGrid
              cols={3}
              items={[
                { label: "Estimated Strength", value: strength.label, tone: strength.tone },
                {
                  label: "Entropy",
                  value: `${result.data.entropyBits} bits`,
                  sublabel: `${result.data.poolSize} unique symbols in pool`,
                },
                { label: "Password Length", value: `${length} chars` },
              ]}
            />
          )}

          <Panel
            title="Generated Passwords"
            action={
              result.ok ? (
                <CopyTextButton text={result.data.passwords.join("\n")} label="Copy all" />
              ) : undefined
            }
          >
            {!result.ok ? (
              <div className="rounded-lg border border-dashed border-border bg-secondary/25 px-4 py-10 text-center text-sm text-muted-foreground">
                Select at least one character type on the left to generate secure passwords.
              </div>
            ) : (
              <div className="space-y-2.5">
                {result.data.passwords.map((pw, idx) => (
                  <div
                    key={`${idx}-${pw.slice(0, 6)}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/25 px-3.5 py-2.5"
                  >
                    <code className="break-all font-mono text-sm text-foreground">{pw}</code>
                    <CopyTextButton text={pw} label="Copy" />
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </ToolShell>
  );
}
