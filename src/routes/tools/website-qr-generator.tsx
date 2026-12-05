import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { QrCodeWorkspace } from "@/components/nexora/qr-preview-card";
import { buildWebsiteQrPayload } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/website-qr-generator")({
  head: () => ({
    meta: [
      { title: "Website QR Generator — NEXORA" },
      {
        name: "description",
        content:
          "Generate high-resolution QR codes for website URLs locally in your browser. Customize colors and download PNG or SVG.",
      },
      { property: "og:title", content: "Website QR Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: WebsiteQrGeneratorPage,
});

function WebsiteQrGeneratorPage() {
  const [urlInput, setUrlInput] = useState("https://example.com");
  const validation = useMemo(() => buildWebsiteQrPayload(urlInput), [urlInput]);

  function resetAll() {
    setUrlInput("https://example.com");
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="Website QR Generator"
      intro="Turn any https:// or http:// website link into a clean, scannable QR code in PNG or SVG format right in your browser."
      onReset={resetAll}
      instructions={[
        "Enter the full website URL (https:// is added automatically if omitted).",
        "Adjust size, foreground/background colors, or error correction if printing on posters or cards.",
        "Download the crisp PNG image or scalable SVG vector for print and web.",
      ]}
      limitations={[
        "Only safe http:// and https:// web URLs are accepted.",
        "Always test-scan custom-colored QR codes with your phone camera before mass printing, keeping high contrast between foreground and background.",
      ]}
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel
            title="Website URL"
            action={
              <Button type="button" size="sm" variant="ghost" onClick={() => setUrlInput("")} disabled={!urlInput}>
                Clear
              </Button>
            }
          >
            <div className="space-y-4">
              <div>
                <Label htmlFor="website-url">Destination URL</Label>
                <Input
                  id="website-url"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://yourwebsite.com/page"
                  className="mt-1.5"
                />
                {!validation.ok && <FieldError msg={validation.errors["url"]} />}
              </div>

              <div className="flex flex-wrap gap-2">
                <span className="self-center text-xs text-muted-foreground">Examples:</span>
                {["https://example.com", "https://incometax.gov.in", "https://gst.gov.in"].map((sample) => (
                  <Button
                    key={sample}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setUrlInput(sample)}
                  >
                    {sample.replace(/^https:\/\//, "")}
                  </Button>
                ))}
              </div>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <QrCodeWorkspace
            payload={validation.ok ? validation.data.url : null}
            payloadLabel="Encoded Website URL"
            downloadPrefix="website-qr"
            emptyHint="Enter a valid website URL on the left to generate its QR code."
          />
        </div>
      </div>
    </ToolShell>
  );
}
