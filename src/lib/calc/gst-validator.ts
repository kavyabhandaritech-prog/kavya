import { parseIsoDate, parseNumber, round2 } from "./numbers";

const GSTIN_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const GST_STATES: Record<string, string> = {
  "01": "Jammu & Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman & Diu (Merged)",
  "26": "Dadra & Nagar Haveli and Daman & Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh (Pre-bifurcation)",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman & Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
  "97": "Other Territory",
  "99": "Centre Jurisdiction",
};

export interface GstinValidation {
  valid: boolean;
  normalized: string;
  stateCode?: string;
  stateName?: string;
  pan?: string;
  checksumExpected?: string;
  error?: string;
}

export function computeGstinChecksum(first14: string): string | null {
  if (first14.length !== 14) return null;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARS.indexOf(first14[i]!);
    if (codePoint === -1) return null;
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  const checkPoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkPoint] ?? null;
}

export function validateGstin(raw: string): GstinValidation {
  const normalized = raw.trim().toUpperCase();
  if (!normalized) return { valid: false, normalized, error: "GSTIN is blank." };
  if (normalized.length !== 15) {
    return { valid: false, normalized, error: `Must be 15 characters (got ${normalized.length}).` };
  }
  if (!GSTIN_RE.test(normalized)) {
    return { valid: false, normalized, error: "Invalid GSTIN structure (check PAN/entity/Z characters)." };
  }
  const stateCode = normalized.slice(0, 2);
  const stateName = GST_STATES[stateCode];
  if (!stateName) {
    return { valid: false, normalized, stateCode, error: `Unknown GST state code "${stateCode}".` };
  }
  const expected = computeGstinChecksum(normalized.slice(0, 14));
  if (!expected || normalized[14] !== expected) {
    return {
      valid: false,
      normalized,
      stateCode,
      stateName,
      pan: normalized.slice(2, 12),
      ...(expected !== null && { checksumExpected: expected }),
      error: `Checksum mismatch (15th char is "${normalized[14]}", expected "${expected ?? "?"}").`,
    };
  }
  return {
    valid: true,
    normalized,
    stateCode,
    stateName,
    pan: normalized.slice(2, 12),
    checksumExpected: expected,
  };
}

const INV_MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};

/** Normalizes YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, or DD-MMM-YYYY into YYYY-MM-DD if valid. */
export function normalizeInvoiceDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (parseIsoDate(s) !== null) return s;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
    return parseIsoDate(iso) !== null ? iso : null;
  }
  const dMonY = /^(\d{1,2})[\s/-]([a-zA-Z]{3,4})[\s/-](\d{2,4})$/.exec(s);
  if (dMonY) {
    const mo = INV_MONTHS[dMonY[2]!.toLowerCase()];
    if (!mo) return null;
    const year = dMonY[3]!.length === 2 ? `20${dMonY[3]}` : dMonY[3]!;
    const iso = `${year}-${mo}-${dMonY[1]!.padStart(2, "0")}`;
    return parseIsoDate(iso) !== null ? iso : null;
  }
  return null;
}

export interface InvoiceRowInput {
  rowNum: number;
  supplierGstin: string;
  recipientGstin: string;
  placeOfSupplyState?: string;
  invoiceNo: string;
  invoiceDate: string;
  taxableValue: string | number;
  gstRate?: string | number;
  cgst: string | number;
  sgst: string | number;
  igst: string | number;
  cess?: string | number;
}

export interface InvoiceValidationResult {
  rowNum: number;
  supplierGstin: string;
  recipientGstin: string;
  supplierStateCode?: string;
  posStateCode?: string;
  supplyType?: "intra" | "inter";
  invoiceNo: string;
  invoiceDate: string;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  expectedTax: number;
  actualTax: number;
  invoiceTotal: number;
  status: "valid" | "warning" | "error";
  errors: string[];
  warnings: string[];
}

export function parseTolerance(raw: string): number | null {
  const s = raw.trim();
  if (s === "") return 1;
  const p = parseNumber(s);
  if (p.kind !== "ok" || p.value < 0) return null;
  return p.value;
}

/** Resolves "27", "27-Maharashtra", or "Maharashtra" into a 2-digit GST state code if recognized. */
export function normalizePosState(raw: string | undefined): string | undefined {
  const s = (raw ?? "").trim();
  if (!s) return undefined;
  const codeMatch = /^(\d{1,2})\b/.exec(s);
  if (codeMatch) {
    const code = codeMatch[1]!.padStart(2, "0");
    if (GST_STATES[code]) return code;
  }
  const lower = s.toLowerCase();
  for (const [code, name] of Object.entries(GST_STATES)) {
    if (name.toLowerCase() === lower) return code;
  }
  return undefined;
}

function readNum(v: unknown, label: string, errors: string[], required = false): number {
  const p = parseNumber(v);
  if (p.kind === "blank") {
    if (required) errors.push(`${label} is blank.`);
    return 0;
  }
  if (p.kind === "invalid") {
    errors.push(`${label} is not a valid number.`);
    return 0;
  }
  if (p.value < 0) {
    errors.push(`${label} cannot be negative.`);
    return 0;
  }
  return p.value;
}

export function validateInvoiceRow(row: InvoiceRowInput, tolerance = 1): InvoiceValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const sup = validateGstin(row.supplierGstin);
  if (!sup.valid) errors.push(`Supplier GSTIN: ${sup.error}`);

  const recTrim = row.recipientGstin.trim().toUpperCase();
  let recState: string | undefined;
  if (recTrim !== "") {
    const rec = validateGstin(recTrim);
    if (!rec.valid) errors.push(`Recipient GSTIN: ${rec.error}`);
    else recState = rec.stateCode;
  } else {
    warnings.push("Recipient GSTIN blank (treated as B2C).");
  }

  const rawPos = (row.placeOfSupplyState ?? "").trim();
  const parsedPos = normalizePosState(rawPos);
  if (rawPos !== "" && !parsedPos) {
    errors.push(`Unrecognized Place of Supply "${rawPos}". Use a 2-digit GST state code or state name.`);
  }
  const effectivePos = parsedPos ?? recState;

  const invNo = row.invoiceNo.trim();
  if (!invNo) errors.push("Invoice number is blank.");
  else if (invNo.length > 16) warnings.push("Invoice number exceeds 16 characters (GST Rule 46 limit).");

  const normDate = normalizeInvoiceDate(row.invoiceDate);
  if (!normDate) errors.push("Invalid invoice date (use YYYY-MM-DD, DD/MM/YYYY, or DD-MMM-YYYY).");

  const taxableValue = readNum(row.taxableValue, "Taxable value", errors, true);
  if (taxableValue === 0 && errors.every((e) => !e.startsWith("Taxable value"))) {
    warnings.push("Taxable value is zero.");
  }

  const rateBlank = row.gstRate === undefined || String(row.gstRate).trim() === "";
  const explicitGstRate = rateBlank ? 0 : readNum(row.gstRate, "GST rate", errors, false);
  if (!rateBlank && explicitGstRate > 28) warnings.push(`Unusual GST rate (${explicitGstRate}%).`);

  const cgst = readNum(row.cgst, "CGST", errors, false);
  const sgst = readNum(row.sgst, "SGST", errors, false);
  const igst = readNum(row.igst, "IGST", errors, false);
  const cess = readNum(row.cess ?? 0, "Cess", errors, false);

  let supplyType: "intra" | "inter" | undefined;
  if (sup.valid && sup.stateCode && effectivePos) {
    if (sup.stateCode === effectivePos) {
      supplyType = "intra";
      if (igst > 0) errors.push("Intra-state supply: IGST should be 0 (charge CGST + SGST).");
    } else {
      supplyType = "inter";
      if (cgst > 0 || sgst > 0) errors.push("Inter-state supply: CGST/SGST should be 0 (charge IGST).");
    }
  } else if (igst > 0 && (cgst > 0 || sgst > 0)) {
    errors.push("Simultaneous IGST and CGST/SGST charged on the same invoice.");
  }

  if (Math.abs(cgst - sgst) > 0.05) {
    errors.push(`CGST (₹${cgst.toFixed(2)}) and SGST (₹${sgst.toFixed(2)}) must be equal.`);
  }

  const actualTax = round2(cgst + sgst + igst);
  const gstRate = rateBlank
    ? (taxableValue > 0 ? round2((actualTax / taxableValue) * 100) : 0)
    : explicitGstRate;
  const expectedTax = rateBlank ? actualTax : round2((taxableValue * explicitGstRate) / 100);

  if (rateBlank && taxableValue > 0) {
    warnings.push(`GST Rate % blank/omitted — using implied rate (${gstRate}%).`);
  }

  const safeTolerance = Math.max(0, tolerance);
  if (!rateBlank && Math.abs(actualTax - expectedTax) > safeTolerance) {
    errors.push(
      `Tax mismatch: expected ₹${expectedTax.toFixed(2)} (${explicitGstRate}% of ₹${taxableValue.toFixed(2)}), found ₹${actualTax.toFixed(2)}.`,
    );
  }

  const status: InvoiceValidationResult["status"] =
    errors.length > 0 ? "error" : warnings.length > 0 ? "warning" : "valid";

  return {
    rowNum: row.rowNum,
    supplierGstin: sup.normalized,
    recipientGstin: recTrim,
    ...(sup.stateCode ? { supplierStateCode: sup.stateCode } : {}),
    ...(effectivePos ? { posStateCode: effectivePos } : {}),
    ...(supplyType ? { supplyType } : {}),
    invoiceNo: invNo,
    invoiceDate: normDate ?? row.invoiceDate,
    taxableValue,
    gstRate,
    cgst,
    sgst,
    igst,
    cess,
    expectedTax,
    actualTax,
    invoiceTotal: round2(taxableValue + actualTax + cess),
    status,
    errors,
    warnings,
  };
}

export function validateInvoiceBatch(rows: InvoiceRowInput[], tolerance = 1): InvoiceValidationResult[] {
  const results = rows.map((r) => validateInvoiceRow(r, tolerance));
  const seen = new Map<string, number>();
  for (const res of results) {
    if (!res.supplierGstin || !res.invoiceNo) continue;
    const key = `${res.supplierGstin}::${res.invoiceNo.toUpperCase()}`;
    const firstRow = seen.get(key);
    if (firstRow !== undefined) {
      res.errors.push(`Duplicate invoice "${res.invoiceNo}" for supplier (first seen in row ${firstRow}).`);
      res.status = "error";
    } else {
      seen.set(key, res.rowNum);
    }
  }
  return results;
}

export const SAMPLE_BULK_TEMPLATE_ROWS: (string | number)[][] = [
  ["Supplier GSTIN", "Recipient GSTIN", "Place of Supply", "Invoice No", "Invoice Date", "Taxable Value", "GST Rate %", "CGST", "SGST", "IGST", "Cess"],
  ["27AAPFU0939F1ZV", "27AAACA5600B1Z5", "27", "INV-001", "2024-05-12", 100000, 18, 9000, 9000, 0, 0],
  ["27AAPFU0939F1ZV", "29AAACA5600B1Z1", "29", "INV-002", "2024-05-14", 50000, 18, 4500, 4500, 0, 0],
  ["27AAPFU0939F1ZX", "27AAACA5600B1Z5", "27", "INV-003", "2024-05-15", 25000, 12, 1500, 1500, 0, 0],
  ["27AAPFU0939F1ZV", "27AAACA5600B1Z5", "27", "INV-001", "2024-05-18", 10000, 18, 900, 900, 0, 0],
];
