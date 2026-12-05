import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { QrCodeWorkspace } from "@/components/nexora/qr-preview-card";
import { formatIntlNumber } from "@/components/nexora/calculator-ui";
import { validateTextQrPayload } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/text-qr-generator")({
  head: () => ({
    meta: [
      { title: "Text QR Generator — NEXORA" },
      {
        name: "description",
        content:
          "Encode plain text notes, codes, serial numbers, or Unicode messages into downloadable PNG and SVG QR codes.",
      },
      { property: "og:title", content: "Text QR Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TextQrGeneratorPage,
});

function TextQrGeneratorPage() {
  const [text, setText] = useState("NEXORA — Everything Useful. One Place.");
  const validation = useMemo(() => validateTextQrPayload(text), [text]);
  const byteCount = useMemo(() => new TextEncoder().encode(text).length, [text]);

  function resetAll() {
    setText("NEXORA — Everything Useful. One Place.");
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="Text QR Generator"
      intro="Encode plain text messages, coupons, serial numbers, or Unicode text directly into a downloadable PNG or SVG QR code."
      onReset={resetAll}
      instructions={[
        "Enter or paste any plain text up to 2,900 UTF-8 bytes.",
        "Customize size, color contrast, and error correction level if needed.",
        "Download the QR image as PNG or SVG for documents, packaging, or labels.",
      ]}
      limitations={[
        "Exceeding ~2,900 UTF-8 bytes surpasses standard QR Code capacity.",
        "Shorter text creates larger QR modules that scan much faster on low-resolution printers and older phone cameras.",
      ]}
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel
            title="Plain Text Content"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={() => setText("")} disabled={!text}>
                Clear
              </Button>
            }
          >
            <div>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={9}
                aria-label="Text to encode as QR code"
                placeholder="Enter text, serial code, address, or short note..."
                className="w-full rounded-lg border border-input bg-background p-3.5 text-sm leading-relaxed text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
              />
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>{formatIntlNumber(byteCount, 0)} / 2,900 UTF-8 bytes</span>
                <span>{formatIntlNumber(Array.from(text).length, 0)} characters</span>
              </div>
              {!validation.ok && <FieldError msg={validation.errors["text"]} />}
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <QrCodeWorkspace
            payload={validation.ok ? validation.data.text : null}
            payloadLabel="Encoded Plain Text"
            downloadPrefix="text-qr"
            emptyHint="Type plain text on the left to preview and download its QR code."
          />
        </div>
      </div>
    </ToolShell>
  );
}
