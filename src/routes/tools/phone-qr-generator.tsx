import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { QrCodeWorkspace } from "@/components/nexora/qr-preview-card";
import { buildPhoneQrPayload } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/phone-qr-generator")({
  head: () => ({
    meta: [
      { title: "Phone Number QR Generator — NEXORA" },
      {
        name: "description",
        content:
          "Generate a standard tel: QR code with international country code formatting in PNG or SVG for instant one-scan dialing.",
      },
      { property: "og:title", content: "Phone Number QR Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: PhoneQrGeneratorPage,
});

const COUNTRY_PRESETS = [
  { label: "India (+91)", code: "+91" },
  { label: "US / Canada (+1)", code: "+1" },
  { label: "UK (+44)", code: "+44" },
  { label: "UAE (+971)", code: "+971" },
  { label: "Singapore (+65)", code: "+65" },
];

function PhoneQrGeneratorPage() {
  const [countryCode, setCountryCode] = useState("+91");
  const [phoneNumber, setPhoneNumber] = useState("9876543210");

  const validation = useMemo(
    () => buildPhoneQrPayload({ countryCode, phoneNumber }),
    [countryCode, phoneNumber],
  );

  function resetAll() {
    setCountryCode("+91");
    setPhoneNumber("9876543210");
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="Phone Number QR Generator"
      intro="Create a scannable tel: QR code in international E.164 format so customers or contacts can dial your number immediately."
      onReset={resetAll}
      instructions={[
        "Select or enter the international country calling code (such as +91 for India or +1 for US).",
        "Type the mobile or landline digits without leading zeros.",
        "Download the PNG or SVG QR code for business cards, storefronts, or receipts.",
      ]}
      limitations={[
        "Follows E.164 international limits (maximum 15 digits including country code).",
        "Formatting is validated locally; the tool does not verify whether a phone number is currently active.",
      ]}
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel title="Phone Number">
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {COUNTRY_PRESETS.map((preset) => (
                  <Button
                    key={preset.code}
                    type="button"
                    size="sm"
                    variant={countryCode === preset.code ? "default" : "outline"}
                    onClick={() => setCountryCode(preset.code)}
                  >
                    {preset.label}
                  </Button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="qr-cc">Country Code</Label>
                  <Input
                    id="qr-cc"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    placeholder="+91"
                    className="mt-1.5"
                  />
                  {!validation.ok && <FieldError msg={validation.errors["countryCode"]} />}
                </div>

                <div className="sm:col-span-2">
                  <Label htmlFor="qr-phone">Phone Digits</Label>
                  <Input
                    id="qr-phone"
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="9876543210"
                    className="mt-1.5"
                  />
                  {!validation.ok && <FieldError msg={validation.errors["phoneNumber"]} />}
                </div>
              </div>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <QrCodeWorkspace
            payload={validation.ok ? validation.data.uri : null}
            payloadLabel="E.164 Telephone URI"
            downloadPrefix="phone-qr"
            emptyHint="Enter a valid country calling code and phone number on the left to preview the QR code."
          />
        </div>
      </div>
    </ToolShell>
  );
}
