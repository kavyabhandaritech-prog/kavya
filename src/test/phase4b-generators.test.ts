import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import {
  buildEmailQrPayload,
  buildPhoneQrPayload,
  buildUpiQrPayload,
  buildWebsiteQrPayload,
  buildWifiQrPayload,
  generateSecurePasswords,
  validateBarcodeInput,
  validateTextQrPayload,
} from "@/lib/calc/generators";

describe("Phase 4B QR payload builders & real QR matrix output", () => {
  it("builds valid website URLs and rejects unsafe or invalid URLs", async () => {
    const ok = buildWebsiteQrPayload("example.com/invoice?id=1");
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.data.url).toBe("https://example.com/invoice?id=1");
      const svg = await QRCode.toString(ok.data.url, { type: "svg" });
      expect(svg).toContain("<svg");
      expect(svg).toContain("<path");
    }

    expect(buildWebsiteQrPayload("").ok).toBe(false);
    expect(buildWebsiteQrPayload("javascript:alert(1)").ok).toBe(false);
    expect(buildWebsiteQrPayload("not_a_domain").ok).toBe(false);
  });

  it("formats NPCI UPI URIs accurately and blocks invalid UPI inputs", async () => {
    const res = buildUpiQrPayload({
      upiId: "demo.business@okaxis",
      payeeName: "Demo Traders",
      amount: "500.5",
      note: "Invoice 101",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.uri).toBe("upi://pay?pa=demo.business%40okaxis&pn=Demo%20Traders&am=500.50&tn=Invoice%20101&cu=INR");
      const png = await QRCode.toBuffer(res.data.uri);
      expect(png.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
    }

    expect(buildUpiQrPayload({ upiId: "bad-upi", payeeName: "A" }).ok).toBe(false);
    expect(buildUpiQrPayload({ upiId: "a@okaxis", payeeName: "A", amount: "-10" }).ok).toBe(false);
    expect(buildUpiQrPayload({ upiId: "a@okaxis", payeeName: "A", amount: "200000" }).ok).toBe(false);
  });

  it("escapes Wi-Fi QR payloads and validates security rules", () => {
    const wpa = buildWifiQrPayload({
      ssid: "Office;Net:5G",
      password: "Pass,word\\123",
      security: "WPA",
      hidden: true,
    });
    expect(wpa.ok).toBe(true);
    if (wpa.ok) {
      expect(wpa.data.payload).toBe("WIFI:T:WPA;S:Office\\;Net\\:5G;P:Pass\\,word\\\\123;H:true;;");
      const qr = QRCode.create(wpa.data.payload);
      expect(qr.modules.size).toBeGreaterThanOrEqual(21);
    }

    const open = buildWifiQrPayload({ ssid: "CafeFree", password: "", security: "nopass", hidden: false });
    expect(open.ok).toBe(true);
    if (open.ok) {
      expect(open.data.payload).toBe("WIFI:T:nopass;S:CafeFree;H:false;;");
    }

    expect(buildWifiQrPayload({ ssid: "Cafe", password: "short", security: "WPA", hidden: false }).ok).toBe(false);
    expect(buildWifiQrPayload({ ssid: "", password: "password123", security: "WPA", hidden: false }).ok).toBe(false);
  });

  it("builds mailto, E.164 phone, and plain Unicode text QR payloads", async () => {
    const mail = buildEmailQrPayload({
      email: "office@example.com",
      subject: "Tax Filing",
      message: "Hello Team",
    });
    expect(mail.ok).toBe(true);
    if (mail.ok) {
      expect(mail.data.uri).toBe("mailto:office@example.com?subject=Tax%20Filing&body=Hello%20Team");
    }
    expect(buildEmailQrPayload({ email: "invalid-email" }).ok).toBe(false);

    const phone = buildPhoneQrPayload({ countryCode: "+91", phoneNumber: "98765-43210" });
    expect(phone.ok).toBe(true);
    if (phone.ok) {
      expect(phone.data.uri).toBe("tel:+919876543210");
    }
    expect(buildPhoneQrPayload({ countryCode: "+91", phoneNumber: "123" }).ok).toBe(false);

    const txt = validateTextQrPayload("नमस्ते NEXORA 2026");
    expect(txt.ok).toBe(true);
    if (txt.ok) {
      const svg = await QRCode.toString(txt.data.text, { type: "svg" });
      expect(svg).toContain("<svg");
    }
    expect(validateTextQrPayload("   ").ok).toBe(false);
    expect(validateTextQrPayload("a".repeat(2901)).ok).toBe(false);
  });
});

describe("Phase 4B barcode validation & GS1 check digits", () => {
  it("computes and validates GS1 Mod-10 check digits for EAN-13, EAN-8, UPC-A, ITF-14", () => {
    const ean13Auto = validateBarcodeInput("EAN13", "890123456789");
    expect(ean13Auto.ok).toBe(true);
    if (ean13Auto.ok) expect(ean13Auto.data.normalizedValue).toBe("8901234567890");

    expect(validateBarcodeInput("EAN13", "8901234567890").ok).toBe(true);
    expect(validateBarcodeInput("EAN13", "8901234567899").ok).toBe(false);

    const ean8Auto = validateBarcodeInput("EAN8", "9638507");
    expect(ean8Auto.ok).toBe(true);
    if (ean8Auto.ok) expect(ean8Auto.data.normalizedValue).toBe("96385074");

    const upcAuto = validateBarcodeInput("UPC", "01234567890");
    expect(upcAuto.ok).toBe(true);
    if (upcAuto.ok) expect(upcAuto.data.normalizedValue).toBe("012345678905");

    const itfAuto = validateBarcodeInput("ITF14", "1001234567890");
    expect(itfAuto.ok).toBe(true);
    if (itfAuto.ok) expect(itfAuto.data.normalizedValue).toBe("10012345678902");
  });

  it("validates CODE128 and CODE39 character sets cleanly", () => {
    expect(validateBarcodeInput("CODE128", "NEXORA-2026-01").ok).toBe(true);
    expect(validateBarcodeInput("CODE128", "हिंदी").ok).toBe(false);

    const c39 = validateBarcodeInput("CODE39", "inv-2026-a");
    expect(c39.ok).toBe(true);
    if (c39.ok) expect(c39.data.normalizedValue).toBe("INV-2026-A");
    expect(validateBarcodeInput("CODE39", "INV@2026").ok).toBe(false);
  });
});

describe("Phase 4B CSPRNG password generator", () => {
  it("generates unbiased passwords matching selected character classes and ambiguity exclusion", () => {
    const res = generateSecurePasswords({
      length: 20,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
      excludeAmbiguous: true,
      count: 6,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.passwords).toHaveLength(6);
      expect(res.data.entropyBits).toBeGreaterThan(100);
      for (const pw of res.data.passwords) {
        expect(pw.length).toBe(20);
        expect(/[A-Z]/.test(pw)).toBe(true);
        expect(/[a-z]/.test(pw)).toBe(true);
        expect(/[0-9]/.test(pw)).toBe(true);
        expect(/[!@#$%^&*()\-_=+[\]{};:,.<>?]/.test(pw)).toBe(true);
        expect(/[0Oo1lI|]/.test(pw)).toBe(false);
      }
      // Verify unique outputs across batch
      expect(new Set(res.data.passwords).size).toBe(6);
    }

    expect(
      generateSecurePasswords({
        length: 12,
        uppercase: false,
        lowercase: false,
        numbers: false,
        symbols: false,
        excludeAmbiguous: false,
        count: 1,
      }).ok,
    ).toBe(false);
  });
});
