import { createFileRoute } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, Panel, ToolShell } from "@/components/toolkit/tool-shell";
import { QrCodeWorkspace } from "@/components/nexora/qr-preview-card";
import { buildWifiQrPayload, type WifiSecurityType } from "@/lib/calc/generators";

export const Route = createFileRoute("/tools/wifi-qr-generator")({
  head: () => ({
    meta: [
      { title: "Wi-Fi QR Generator — NEXORA" },
      {
        name: "description",
        content:
          "Create printable Wi-Fi QR codes (WPA/WPA2/WPA3, WEP, or Open) in your browser so guests connect without typing passwords.",
      },
      { property: "og:title", content: "Wi-Fi QR Generator — NEXORA" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: WifiQrGeneratorPage,
});

function WifiQrGeneratorPage() {
  const [ssid, setSsid] = useState("");
  const [security, setSecurity] = useState<WifiSecurityType>("WPA");
  const [password, setPassword] = useState("");
  const [hidden, setHidden] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const validation = useMemo(
    () => buildWifiQrPayload({ ssid, password, security, hidden }),
    [ssid, password, security, hidden],
  );

  function resetAll() {
    setSsid("");
    setSecurity("WPA");
    setPassword("");
    setHidden(false);
    setShowPassword(false);
  }

  return (
    <ToolShell
      category="QR & Generators"
      title="Wi-Fi QR Generator"
      intro="Generate a standard WIFI: QR code so visitors, clients, or family can join your Wi-Fi network with one camera scan."
      onReset={resetAll}
      instructions={[
        "Enter the exact Wi-Fi Network Name (SSID) — capitalization matters.",
        "Choose your router's security mode (most modern routers use WPA/WPA2/WPA3).",
        "Enter the Wi-Fi password and download the QR code as PNG or SVG to print or display.",
      ]}
      limitations={[
        "Everything runs locally in browser memory — your Wi-Fi credentials are never uploaded or saved.",
        "Remember that anyone who scans or reads a printed Wi-Fi QR code can extract the password embedded inside it.",
      ]}
    >
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Panel title="Network Configuration">
            <div className="space-y-4">
              <div>
                <Label htmlFor="wifi-ssid">Network Name (SSID)</Label>
                <Input
                  id="wifi-ssid"
                  value={ssid}
                  onChange={(e) => setSsid(e.target.value)}
                  placeholder="Office_Guest_5G"
                  className="mt-1.5"
                />
                {!validation.ok && ssid.trim() !== "" && <FieldError msg={validation.errors["ssid"]} />}
              </div>

              <div>
                <Label htmlFor="wifi-security">Security Type</Label>
                <select
                  id="wifi-security"
                  value={security}
                  onChange={(e) => setSecurity(e.target.value as WifiSecurityType)}
                  className="mt-1.5 h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP (Legacy)</option>
                  <option value="nopass">Open (No Password)</option>
                </select>
              </div>

              {security !== "nopass" && (
                <div>
                  <Label htmlFor="wifi-pass">Wi-Fi Password</Label>
                  <div className="mt-1.5 flex gap-2">
                    <Input
                      id="wifi-pass"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter Wi-Fi password"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                  </div>
                  {!validation.ok && (password.length > 0 || ssid.trim() !== "") && (
                    <FieldError msg={validation.errors["password"]} />
                  )}
                </div>
              )}

              <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={hidden}
                  onChange={(e) => setHidden(e.target.checked)}
                  className="size-4 accent-brand"
                />
                <span>Hidden SSID network</span>
              </label>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <QrCodeWorkspace
            payload={validation.ok ? validation.data.payload : null}
            payloadLabel="Standard Wi-Fi QR Payload"
            downloadPrefix="wifi-qr"
            emptyHint="Enter your Wi-Fi network name and password on the left to generate a scannable Wi-Fi QR code."
          />
        </div>
      </div>
    </ToolShell>
  );
}
