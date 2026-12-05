import { createFileRoute } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { QrCodeWorkspace } from "@/components/nexora/qr-preview-card";
import { buildUpiQrPayload } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/upi-qr-generator")({
  head: () => ({
    meta: [
      { title: "UPI QR Generator — NEXORA" },
      {
        name: "description",
        content:
          "Create standard NPCI upi://pay QR codes locally in your browser with optional fixed amount and note. Does not verify recipients or process payments.",
      },
      { property: "og:title", content: "UPI QR Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: UpiQrGeneratorPage,
});

function UpiQrGeneratorPage() {
  const [upiId, setUpiId] = useState("");
  const [payeeName, setPayeeName] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const validation = useMemo(
    () => buildUpiQrPayload({ upiId, payeeName, amount, note }),
    [upiId, payeeName, amount, note],
  );

  function resetAll() {
    setUpiId("");
    setPayeeName("");
    setAmount("");
    setNote("");
  }

  function loadSample() {
    setUpiId("demo.business@okaxis");
    setPayeeName("Demo Traders");
    setAmount("500");
    setNote("Invoice INV-101");
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="UPI QR Generator"
      intro="Encode a standard NPCI upi://pay QR code locally for invoices or counter displays. Zero network calls, no login, and no payment processing."
      onReset={resetAll}
      instructions={[
        "Enter the recipient's UPI ID (VPA) and payee display name.",
        "Optionally specify a fixed INR amount and a short payment note or invoice reference.",
        "Download the PNG or SVG QR code and test-scan it in any UPI app before sharing or printing.",
      ]}
      limitations={[
        "This tool only formats the standard upi://pay text URI into a QR image. It does NOT verify the recipient name against bank/NPCI records.",
        "Never share or enter your UPI PIN, OTP, or bank password anywhere on this site — NEXORA never connects to payment networks or tracks transaction status.",
        "If an amount is pre-filled, some P2P apps enforce standard NPCI per-transaction limits (up to ₹1,00,000).",
      ]}
    >
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-foreground">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div>
          <p className="font-semibold">Unverified Recipient Formatting Notice</p>
          <p className="mt-0.5 text-muted-foreground">
            This QR code encodes the UPI ID and payee name exactly as typed and does{" "}
            <strong className="text-foreground">not verify recipient identity</strong> or bank ownership. We never
            process payments, never verify settlement success, and never ask for a UPI PIN or OTP.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel
            title="UPI Payment Details"
            action={
              <Button type="button" size="sm" variant="outline" onClick={loadSample}>
                Load example
              </Button>
            }
          >
            <div className="space-y-4">
              <div>
                <Label htmlFor="upi-id">Recipient UPI ID (VPA)</Label>
                <Input
                  id="upi-id"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="business@okaxis"
                  className="mt-1.5"
                />
                {!validation.ok && upiId.trim() !== "" && <FieldError msg={validation.errors["upiId"]} />}
              </div>

              <div>
                <Label htmlFor="payee-name">Payee / Merchant Name</Label>
                <Input
                  id="payee-name"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="Acme Services Pvt Ltd"
                  className="mt-1.5"
                />
                {!validation.ok && payeeName.trim() !== "" && <FieldError msg={validation.errors["payeeName"]} />}
              </div>

              <div>
                <Label htmlFor="upi-amount">Amount in INR (optional)</Label>
                <Input
                  id="upi-amount"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Leave blank for open amount"
                  className="mt-1.5"
                />
                {!validation.ok && amount.trim() !== "" && <FieldError msg={validation.errors["amount"]} />}
              </div>

              <div>
                <Label htmlFor="upi-note">Payment Note / Reference (optional)</Label>
                <Input
                  id="upi-note"
                  value={note}
                  maxLength={80}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Invoice #2026-042"
                  className="mt-1.5"
                />
                {!validation.ok && <FieldError msg={validation.errors["note"]} />}
              </div>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <QrCodeWorkspace
            payload={validation.ok ? validation.data.uri : null}
            payloadLabel="NPCI UPI URI"
            downloadPrefix="upi-payment-qr"
            emptyHint="Enter a valid UPI ID and payee name on the left to preview and download your UPI QR code."
          />
        </div>
      </div>
    </ToolShell>
  );
}
