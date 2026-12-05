// Pure TypeScript payload builders, validators, and CSPRNG password generator for Batch 4B.

export type GenValidation<T> = { ok: true; data: T } | { ok: false; errors: Record<string, string> };

// ---------------------------------------------------------------------------
// 13. WEBSITE QR PAYLOAD
// ---------------------------------------------------------------------------

export function buildWebsiteQrPayload(rawUrl: string): GenValidation<{ url: string }> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, errors: { url: "Enter a website URL to encode." } };
  }
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return {
      ok: false,
      errors: { url: "Unsafe URL scheme rejected. Use https:// or http:// URLs only." },
    };
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { ok: false, errors: { url: "Only http:// and https:// URLs are supported." } };
    }
    const host = parsed.hostname;
    if (!host || (!host.includes(".") && host !== "localhost")) {
      return {
        ok: false,
        errors: { url: "Enter a valid website domain (for example, https://example.com)." },
      };
    }
    return { ok: true, data: { url: parsed.toString() } };
  } catch {
    return {
      ok: false,
      errors: { url: "Invalid URL format. Check for spaces or unsupported characters." },
    };
  }
}

// ---------------------------------------------------------------------------
// 14. UPI QR PAYLOAD (NPCI URI)
// ---------------------------------------------------------------------------

export interface UpiQrInput {
  upiId: string;
  payeeName: string;
  amount?: string;
  note?: string;
}

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;

export function buildUpiQrPayload(input: UpiQrInput): GenValidation<{ uri: string; amountNumeric: number | null }> {
  const errors: Record<string, string> = {};
  const upiId = input.upiId.trim();
  const payeeName = input.payeeName.trim();
  const amountStr = (input.amount ?? "").trim();
  const note = (input.note ?? "").trim();

  if (!upiId) {
    errors["upiId"] = "Enter a valid UPI ID (for example, business@okaxis).";
  } else if (!UPI_ID_REGEX.test(upiId) || upiId.includes("..") || upiId.startsWith(".") || upiId.endsWith(".")) {
    errors["upiId"] = "Invalid UPI ID format. Expected <handle>@<psp> without spaces.";
  }

  if (!payeeName) {
    errors["payeeName"] = "Enter the payee or merchant name.";
  } else if (payeeName.length > 99) {
    errors["payeeName"] = "Payee name should be 99 characters or fewer.";
  }

  let amountNumeric: number | null = null;
  if (amountStr !== "") {
    const num = Number(amountStr.replace(/,/g, ""));
    if (!Number.isFinite(num) || num <= 0) {
      errors["amount"] = "Optional amount must be greater than ₹0.";
    } else if (num > 100000) {
      errors["amount"] = "Single P2P/QR amount typically cannot exceed ₹1,00,000.";
    } else {
      amountNumeric = Number(num.toFixed(2));
    }
  }

  if (note.length > 80) {
    errors["note"] = "Transaction note must be 80 characters or fewer.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const parts = [
    `pa=${encodeURIComponent(upiId)}`,
    `pn=${encodeURIComponent(payeeName)}`,
    ...(amountNumeric !== null ? [`am=${amountNumeric.toFixed(2)}`] : []),
    ...(note ? [`tn=${encodeURIComponent(note)}`] : []),
    `cu=INR`,
  ];

  return {
    ok: true,
    data: {
      uri: `upi://pay?${parts.join("&")}`,
      amountNumeric,
    },
  };
}

// ---------------------------------------------------------------------------
// 15. WI-FI QR PAYLOAD
// ---------------------------------------------------------------------------

export type WifiSecurityType = "WPA" | "WEP" | "nopass";

export interface WifiQrInput {
  ssid: string;
  password: string;
  security: WifiSecurityType;
  hidden: boolean;
}

function escapeWifiField(val: string): string {
  return val.replace(/([\\;,:"])/g, "\\$1");
}

export function buildWifiQrPayload(input: WifiQrInput): GenValidation<{ payload: string }> {
  const errors: Record<string, string> = {};
  const ssid = input.ssid.trim();

  if (!ssid) {
    errors["ssid"] = "Enter the Wi-Fi network name (SSID).";
  } else if (new TextEncoder().encode(ssid).length > 32) {
    errors["ssid"] = "Wi-Fi SSID cannot exceed 32 UTF-8 bytes.";
  }

  if (input.security !== "nopass" && input.password.length === 0) {
    errors["password"] = "Enter the Wi-Fi password or select Open (No Password).";
  } else if (input.security === "WPA" && input.password.length > 0 && input.password.length < 8) {
    errors["password"] = "WPA/WPA2/WPA3 passwords must be at least 8 characters.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const escapedSsid = escapeWifiField(ssid);
  const escapedPass = input.security === "nopass" ? "" : escapeWifiField(input.password);
  const hiddenFlag = input.hidden ? "true" : "false";

  const payload =
    input.security === "nopass"
      ? `WIFI:T:nopass;S:${escapedSsid};H:${hiddenFlag};;`
      : `WIFI:T:${input.security};S:${escapedSsid};P:${escapedPass};H:${hiddenFlag};;`;

  return { ok: true, data: { payload } };
}

// ---------------------------------------------------------------------------
// 16. EMAIL QR PAYLOAD
// ---------------------------------------------------------------------------

export interface EmailQrInput {
  email: string;
  subject?: string;
  message?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function buildEmailQrPayload(input: EmailQrInput): GenValidation<{ uri: string }> {
  const errors: Record<string, string> = {};
  const email = input.email.trim();
  const subject = (input.subject ?? "").trim();
  const message = (input.message ?? "").trim();

  if (!email) {
    errors["email"] = "Enter a recipient email address.";
  } else if (!EMAIL_REGEX.test(email)) {
    errors["email"] = "Enter a valid email address (for example, office@example.com).";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const queryParts: string[] = [];
  if (subject) queryParts.push(`subject=${encodeURIComponent(subject)}`);
  if (message) queryParts.push(`body=${encodeURIComponent(message)}`);

  const uri = queryParts.length > 0 ? `mailto:${email}?${queryParts.join("&")}` : `mailto:${email}`;
  return { ok: true, data: { uri } };
}

// ---------------------------------------------------------------------------
// 17. PHONE NUMBER QR PAYLOAD
// ---------------------------------------------------------------------------

export interface PhoneQrInput {
  countryCode: string;
  phoneNumber: string;
}

export function buildPhoneQrPayload(input: PhoneQrInput): GenValidation<{ uri: string; e164: string }> {
  const errors: Record<string, string> = {};
  const ccDigits = input.countryCode.replace(/[^\d]/g, "");
  const phoneDigits = input.phoneNumber.replace(/[^\d]/g, "");

  if (!ccDigits || ccDigits.length > 4) {
    errors["countryCode"] = "Enter a valid country calling code (e.g. +91 or +1).";
  }

  if (!phoneDigits) {
    errors["phoneNumber"] = "Enter a phone number.";
  } else if (phoneDigits.length < 5 || phoneDigits.length > 15) {
    errors["phoneNumber"] = "Phone number should contain 5 to 15 digits.";
  } else if (ccDigits.length + phoneDigits.length > 15) {
    errors["phoneNumber"] = "International E.164 phone numbers cannot exceed 15 total digits.";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const e164 = `+${ccDigits}${phoneDigits}`;
  return { ok: true, data: { uri: `tel:${e164}`, e164 } };
}

// ---------------------------------------------------------------------------
// 18. TEXT QR PAYLOAD VALIDATOR
// ---------------------------------------------------------------------------

export function validateTextQrPayload(text: string): GenValidation<{ text: string; byteCount: number }> {
  const byteCount = new TextEncoder().encode(text).length;
  if (!text.trim()) {
    return { ok: false, errors: { text: "Enter text content to generate a QR code." } };
  }
  if (byteCount > 2900) {
    return {
      ok: false,
      errors: {
        text: `Text is ${byteCount} UTF-8 bytes, exceeding reliable QR Code capacity (~2,900 bytes). Shorten the text and try again.`,
      },
    };
  }
  return { ok: true, data: { text, byteCount } };
}

// ---------------------------------------------------------------------------
// 19. BARCODE VALIDATOR
// ---------------------------------------------------------------------------

export type BarcodeFormatId = "CODE128" | "CODE39" | "EAN13" | "EAN8" | "UPC" | "ITF14";

export interface BarcodeFormatMeta {
  id: BarcodeFormatId;
  label: string;
  hint: string;
  example: string;
}

export const BARCODE_FORMATS: BarcodeFormatMeta[] = [
  {
    id: "CODE128",
    label: "Code 128 (Alphanumeric)",
    hint: "Supports printable ASCII text (letters, digits, symbols), 1–80 characters.",
    example: "NEXORA-2026-01",
  },
  {
    id: "EAN13",
    label: "EAN-13 (Retail 13-digit)",
    hint: "Enter 12 digits (check digit auto-computed) or 13 digits with valid GS1 check digit.",
    example: "8901234567890",
  },
  {
    id: "EAN8",
    label: "EAN-8 (Compact 8-digit)",
    hint: "Enter 7 digits (auto check digit) or 8 digits with valid GS1 check digit.",
    example: "96385074",
  },
  {
    id: "UPC",
    label: "UPC-A (12-digit Retail)",
    hint: "Enter 11 digits (auto check digit) or 12 digits with valid UPC check digit.",
    example: "012345678905",
  },
  {
    id: "CODE39",
    label: "Code 39 (Inventory / IDs)",
    hint: "Supports A–Z, 0–9, space, and - . $ / + % (1–40 characters).",
    example: "INV-2026-A",
  },
  {
    id: "ITF14",
    label: "ITF-14 (Shipping Cartons)",
    hint: "Enter 13 digits (auto check digit) or 14 digits with valid check digit.",
    example: "10012345678902",
  },
];

function computeGs1CheckDigit(digits: string): number {
  let sum = 0;
  // Standard GS1 Mod-10 right-to-left alternating weights 3, 1
  for (let i = 0; i < digits.length; i++) {
    const d = Number(digits[digits.length - 1 - i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

export function validateBarcodeInput(
  format: BarcodeFormatId,
  rawValue: string,
): GenValidation<{ normalizedValue: string }> {
  const val = rawValue.trim();
  if (!val) {
    return { ok: false, errors: { value: "Enter a barcode value to generate." } };
  }

  switch (format) {
    case "CODE128": {
      if (val.length > 80) {
        return { ok: false, errors: { value: "Code 128 supports up to 80 characters for reliable scanning." } };
      }
      if (!/^[\x20-\x7E]+$/.test(val)) {
        return {
          ok: false,
          errors: { value: "Code 128 supports printable ASCII characters only (no non-ASCII/emoji)." },
        };
      }
      return { ok: true, data: { normalizedValue: val } };
    }

    case "CODE39": {
      const upper = val.toUpperCase();
      if (upper.length > 40) {
        return { ok: false, errors: { value: "Code 39 supports up to 40 characters." } };
      }
      if (!/^[0-9A-Z\-. $/+%]+$/.test(upper)) {
        return {
          ok: false,
          errors: { value: "Code 39 allows only A-Z, 0-9, space, and - . $ / + %" },
        };
      }
      return { ok: true, data: { normalizedValue: upper } };
    }

    case "EAN13": {
      if (!/^\d+$/.test(val)) return { ok: false, errors: { value: "EAN-13 accepts digits 0-9 only." } };
      if (val.length === 12) {
        return { ok: true, data: { normalizedValue: `${val}${computeGs1CheckDigit(val)}` } };
      }
      if (val.length === 13) {
        const expected = computeGs1CheckDigit(val.slice(0, 12));
        if (Number(val[12]) !== expected) {
          return {
            ok: false,
            errors: { value: `Invalid EAN-13 check digit (expected ${expected} at position 13).` },
          };
        }
        return { ok: true, data: { normalizedValue: val } };
      }
      return { ok: false, errors: { value: "EAN-13 requires 12 digits (or 13 digits with check digit)." } };
    }

    case "EAN8": {
      if (!/^\d+$/.test(val)) return { ok: false, errors: { value: "EAN-8 accepts digits 0-9 only." } };
      if (val.length === 7) {
        return { ok: true, data: { normalizedValue: `${val}${computeGs1CheckDigit(val)}` } };
      }
      if (val.length === 8) {
        const expected = computeGs1CheckDigit(val.slice(0, 7));
        if (Number(val[7]) !== expected) {
          return {
            ok: false,
            errors: { value: `Invalid EAN-8 check digit (expected ${expected} at position 8).` },
          };
        }
        return { ok: true, data: { normalizedValue: val } };
      }
      return { ok: false, errors: { value: "EAN-8 requires 7 digits (or 8 digits with check digit)." } };
    }

    case "UPC": {
      if (!/^\d+$/.test(val)) return { ok: false, errors: { value: "UPC-A accepts digits 0-9 only." } };
      if (val.length === 11) {
        return { ok: true, data: { normalizedValue: `${val}${computeGs1CheckDigit(val)}` } };
      }
      if (val.length === 12) {
        const expected = computeGs1CheckDigit(val.slice(0, 11));
        if (Number(val[11]) !== expected) {
          return {
            ok: false,
            errors: { value: `Invalid UPC-A check digit (expected ${expected} at position 12).` },
          };
        }
        return { ok: true, data: { normalizedValue: val } };
      }
      return { ok: false, errors: { value: "UPC-A requires 11 digits (or 12 digits with check digit)." } };
    }

    case "ITF14": {
      if (!/^\d+$/.test(val)) return { ok: false, errors: { value: "ITF-14 accepts digits 0-9 only." } };
      if (val.length === 13) {
        return { ok: true, data: { normalizedValue: `${val}${computeGs1CheckDigit(val)}` } };
      }
      if (val.length === 14) {
        const expected = computeGs1CheckDigit(val.slice(0, 13));
        if (Number(val[13]) !== expected) {
          return {
            ok: false,
            errors: { value: `Invalid ITF-14 check digit (expected ${expected} at position 14).` },
          };
        }
        return { ok: true, data: { normalizedValue: val } };
      }
      return { ok: false, errors: { value: "ITF-14 requires 13 digits (or 14 digits with check digit)." } };
    }
  }
}

// ---------------------------------------------------------------------------
// 20. CRYPTOGRAPHICALLY SECURE RANDOM PASSWORD GENERATOR
// ---------------------------------------------------------------------------

export interface PasswordGenOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  count: number;
}

export interface PasswordGenOutput {
  passwords: string[];
  poolSize: number;
  entropyBits: number;
}

const AMBIGUOUS = new Set(["0", "O", "o", "1", "l", "I", "|"]);
const UPPER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER_CHARS = "abcdefghijklmnopqrstuvwxyz";
const NUMBER_CHARS = "0123456789";
const SYMBOL_CHARS = "!@#$%^&*()-_=+[]{};:,.<>?";

/** Rejection-sampled unbiased CSPRNG integer in [0, maxExclusive). */
function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.getRandomValues) {
    throw new Error("Cryptographically secure random generator (Web Crypto API) is unavailable.");
  }
  const range = 0x1_0000_0000;
  const limit = range - (range % maxExclusive);
  const buf = new Uint32Array(1);
  while (true) {
    cryptoApi.getRandomValues(buf);
    const val = buf[0]!;
    if (val < limit) return val % maxExclusive;
  }
}

export function generateSecurePasswords(opts: PasswordGenOptions): GenValidation<PasswordGenOutput> {
  const errors: Record<string, string> = {};

  if (!Number.isInteger(opts.length) || opts.length < 4 || opts.length > 128) {
    errors["length"] = "Password length must be a whole number between 4 and 128.";
  }
  if (!Number.isInteger(opts.count) || opts.count < 1 || opts.count > 20) {
    errors["count"] = "Quantity must be between 1 and 20 passwords.";
  }

  const filterAmbiguous = (s: string) =>
    opts.excludeAmbiguous
      ? Array.from(s)
          .filter((ch) => !AMBIGUOUS.has(ch))
          .join("")
      : s;

  const groups: string[] = [];
  if (opts.uppercase) groups.push(filterAmbiguous(UPPER_CHARS));
  if (opts.lowercase) groups.push(filterAmbiguous(LOWER_CHARS));
  if (opts.numbers) groups.push(filterAmbiguous(NUMBER_CHARS));
  if (opts.symbols) groups.push(filterAmbiguous(SYMBOL_CHARS));

  const activeGroups = groups.filter((g) => g.length > 0);
  if (activeGroups.length === 0) {
    errors["charset"] = "Select at least one character type (uppercase, lowercase, numbers, or symbols).";
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const combinedPool = activeGroups.join("");
  const poolSize = combinedPool.length;
  const entropyBits = Number((opts.length * Math.log2(poolSize)).toFixed(1));

  const passwords: string[] = [];
  for (let p = 0; p < opts.count; p++) {
    const chars: string[] = [];
    // Guarantee at least one character from each active class if length allows
    const mandatoryCount = Math.min(opts.length, activeGroups.length);
    for (let g = 0; g < mandatoryCount; g++) {
      const grp = activeGroups[g]!;
      chars.push(grp[secureRandomInt(grp.length)]!);
    }
    while (chars.length < opts.length) {
      chars.push(combinedPool[secureRandomInt(poolSize)]!);
    }
    // Cryptographic Fisher-Yates shuffle
    for (let i = chars.length - 1; i > 0; i--) {
      const j = secureRandomInt(i + 1);
      const tmp = chars[i]!;
      chars[i] = chars[j]!;
      chars[j] = tmp;
    }
    passwords.push(chars.join(""));
  }

  return {
    ok: true,
    data: { passwords, poolSize, entropyBits },
  };
}
