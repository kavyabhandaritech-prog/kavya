import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { QrCodeWorkspace } from "@/components/nexora/qr-preview-card";
import { buildEmailQrPayload } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/email-qr-generator")({
  head: () => ({
    meta: [
      { title: "Email QR Generator — NEXORA" },
      {
        name: "description",
        content:
          "Generate a mailto: QR code with pre-filled recipient email, optional subject line, and message body in your browser.",
      },
      { property: "og:title", content: "Email QR Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: EmailQrGeneratorPage,
});

function EmailQrGeneratorPage() {
  const [email, setEmail] = useState("support@example.com");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");

  const validation = useMemo(() => buildEmailQrPayload({ email, subject, message }), [email, subject, message]);

  function resetAll() {
    setEmail("support@example.com");
    setSubject("");
    setMessage("");
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="Email QR Generator"
      intro="Create a scannable mailto: QR code that opens the user's email app with your address, optional subject, and draft body pre-filled."
      onReset={resetAll}
      instructions={[
        "Enter the recipient email address.",
        "Optionally add a default subject line and short starter message.",
        "Download the QR image in PNG or SVG format for brochures, business cards, or help desks.",
      ]}
      limitations={[
        "Very long pre-filled email bodies create denser QR codes that are harder to scan on small print.",
        "Opens whichever default email client is configured on the scanner's device.",
      ]}
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel title="Email Details">
            <div className="space-y-4">
              <div>
                <Label htmlFor="qr-email-to">Recipient Email Address</Label>
                <Input
                  id="qr-email-to"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="office@example.com"
                  className="mt-1.5"
                />
                {!validation.ok && <FieldError msg={validation.errors["email"]} />}
              </div>

              <div>
                <Label htmlFor="qr-email-subject">Subject Line (optional)</Label>
                <Input
                  id="qr-email-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Inquiry regarding services"
                  className="mt-1.5"
                />
              </div>

              <div>
                <Label htmlFor="qr-email-body">Message Body (optional)</Label>
                <textarea
                  id="qr-email-body"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Hello, I would like to request..."
                  className="mt-1.5 w-full rounded-lg border border-input bg-background p-3 text-sm text-foreground outline-hidden placeholder:text-muted-foreground focus:border-brand"
                />
              </div>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <QrCodeWorkspace
            payload={validation.ok ? validation.data.uri : null}
            payloadLabel="Mailto URI"
            downloadPrefix="email-qr"
            emptyHint="Enter a valid recipient email address on the left to generate the QR code."
          />
        </div>
      </div>
    </ToolShell>
  );
}
