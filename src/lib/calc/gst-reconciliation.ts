import { dateToIsoLocal, parseIsoDate, parseNumber, round2 } from "./numbers";
import { validateGstin } from "./gst-validator";

export type ReconDocCategory = "invoice" | "credit_note" | "debit_note" | "amendment" | "unknown";

export type ReconFieldKey =
  | "gstin"
  | "supplierName"
  | "invoiceNo"
  | "invoiceDate"
  | "docType"
  | "reverseCharge"
  | "itcAvailability"
  | "taxableValue"
  | "igst"
  | "cgst"
  | "sgst"
  | "cess";

export type ReconColumnMapping = Record<ReconFieldKey, number>;

export interface RawReconRecord {
  rowNum: number;
  sheetName: string;
  gstin: string;
  supplierName: string;
  invoiceNo: string;
  invoiceDate: string;
  docTypeRaw: string;
  reverseChargeRaw: string;
  itcAvailabilityRaw: string;
  taxableValueRaw: unknown;
  igstRaw: unknown;
  cgstRaw: unknown;
  sgstRaw: unknown;
  cessRaw: unknown;
}

export interface NormalizedReconRecord {
  rowNum: number;
  sheetName: string;
  gstin: string;
  gstinValid: boolean;
  supplierName: string;
  invoiceNoRaw: string;
  invoiceNoExact: string;
  invoiceNoLoose: string;
  invoiceDate: string;
  docCategory: ReconDocCategory;
  docTypeRaw: string;
  reverseCharge: boolean;
  itcAvailability: "yes" | "no" | "unspecified";
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  totalTax: number;
  parseIssues: string[];
  reviewFlags: string[];
}

export type ReconStatus =
  | "exact_match"
  | "taxable_mismatch"
  | "tax_mismatch"
  | "only_in_books"
  | "only_in_2b"
  | "duplicate"
  | "possible_variation"
  | "review_required";

export interface ReconMatchItem {
  id: string;
  status: ReconStatus;
  supplierGstin: string;
  supplierName: string;
  invoiceNo: string;
  books?: NormalizedReconRecord;
  gstr2b?: NormalizedReconRecord;
  diffTaxable: number;
  diffIgst: number;
  diffCgst: number;
  diffSgst: number;
  diffCess: number;
  diffTotalTax: number;
  reasons: string[];
  reviewNotes: string[];
}

export interface ReconTotals {
  count: number;
  taxableValue: number;
  igst: number;
  cgst: number;
  sgst: number;
  cess: number;
  totalTax: number;
}

export interface ReconSummary {
  booksTotals: ReconTotals;
  gstr2bTotals: ReconTotals;
  counts: Record<ReconStatus, number>;
  totalItems: number;
}

export interface ReconResult {
  items: ReconMatchItem[];
  summary: ReconSummary;
}

export const RECON_FIELD_LABELS: { key: ReconFieldKey; label: string; required: boolean }[] = [
  { key: "gstin", label: "Supplier GSTIN", required: true },
  { key: "invoiceNo", label: "Invoice / Note Number", required: true },
  { key: "taxableValue", label: "Taxable Value", required: true },
  { key: "invoiceDate", label: "Invoice / Note Date", required: false },
  { key: "supplierName", label: "Supplier / Party Name", required: false },
  { key: "igst", label: "IGST", required: false },
  { key: "cgst", label: "CGST", required: false },
  { key: "sgst", label: "SGST / UTGST", required: false },
  { key: "cess", label: "Cess", required: false },
  { key: "docType", label: "Document / Note Type", required: false },
  { key: "reverseCharge", label: "Reverse Charge (RCM)", required: false },
  { key: "itcAvailability", label: "ITC Availability (2B)", required: false },
];

const HEADER_ALIASES: Record<ReconFieldKey, string[]> = {
  gstin: ["gstinofsupplier", "suppliergstin", "gstinuin", "vendorgstin", "partygstin", "sellergstin", "gstin"],
  supplierName: ["tradelegalname", "legalname", "tradename", "suppliername", "vendorname", "partyname", "nameofsupplier", "particulars"],
  invoiceNo: ["invoicenumber", "invoiceno", "notenumber", "noteno", "documentno", "docno", "billno", "invno", "voucherno"],
  invoiceDate: ["invoicedate", "notedate", "documentdate", "docdate", "billdate", "invdate", "date"],
  docType: ["invoicetype", "notetype", "documenttype", "doctype", "vouchertype", "supplytype"],
  reverseCharge: ["supplyattractreversecharge", "reversecharge", "attractsreversecharge", "rcm", "isrcm"],
  itcAvailability: ["itcavailability", "itceligible", "eligibility"],
  taxableValue: ["taxablevalue", "taxableamount", "taxableamt", "assessablevalue", "taxable"],
  igst: ["integratedtax", "igstamount", "igstamt", "igst"],
  cgst: ["centraltax", "cgstamount", "cgstamt", "cgst"],
  sgst: ["stateuttax", "statetax", "sgstutgst", "sgstamount", "sgstamt", "sgst", "utgst"],
  cess: ["cessamount", "cessamt", "cess"],
};

function normHeader(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Scans the first 15 rows to locate the true header row (common in GSTR-2B portal Excel exports
 * which place title/period banners and multi-row headers above table data).
 */
export function detectHeaderRowIndex(rows: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, 15);
  for (let i = 0; i < limit; i++) {
    const row = rows[i] ?? [];
    const normed = row.map(normHeader).filter(Boolean);
    if (normed.length < 2) continue;
    let score = 0;
    for (const key of Object.keys(HEADER_ALIASES) as ReconFieldKey[]) {
      const aliases = HEADER_ALIASES[key];
      if (normed.some((cell) => aliases.some((a) => cell === a || (a.length >= 4 && cell.includes(a))))) {
        score += key === "gstin" || key === "invoiceNo" || key === "taxableValue" ? 3 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function isGstr2bTransactionSheet(sheetName: string): boolean {
  const s = sheetName.trim().toLowerCase();
  return s === "b2b" || s === "b2ba" || s === "cdnr" || s === "cdnra";
}

export function detectReconColumns(headers: string[]): ReconColumnMapping {
  const normed = headers.map(normHeader);
  const used = new Set<number>();

  const findMatch = (aliases: string[]): number => {
    for (const alias of aliases) {
      const exact = normed.findIndex((h, i) => !used.has(i) && h === alias);
      if (exact !== -1) {
        used.add(exact);
        return exact;
      }
    }
    for (const alias of aliases) {
      if (alias.length < 4) continue;
      const partial = normed.findIndex((h, i) => !used.has(i) && h.includes(alias));
      if (partial !== -1) {
        used.add(partial);
        return partial;
      }
    }
    return -1;
  };

  return {
    gstin: findMatch(HEADER_ALIASES.gstin),
    invoiceNo: findMatch(HEADER_ALIASES.invoiceNo),
    taxableValue: findMatch(HEADER_ALIASES.taxableValue),
    igst: findMatch(HEADER_ALIASES.igst),
    cgst: findMatch(HEADER_ALIASES.cgst),
    sgst: findMatch(HEADER_ALIASES.sgst),
    cess: findMatch(HEADER_ALIASES.cess),
    invoiceDate: findMatch(HEADER_ALIASES.invoiceDate),
    supplierName: findMatch(HEADER_ALIASES.supplierName),
    docType: findMatch(HEADER_ALIASES.docType),
    reverseCharge: findMatch(HEADER_ALIASES.reverseCharge),
    itcAvailability: findMatch(HEADER_ALIASES.itcAvailability),
  };
}

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};

/** Normalizes YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD-MMM-YYYY, or Date into YYYY-MM-DD. */
export function normalizeFlexibleDate(raw: unknown): string | null {
  if (raw instanceof Date) return dateToIsoLocal(raw);
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (parseIsoDate(s) !== null) return s;

  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(s);
  if (dmy) {
    const year = dmy[3]!.length === 2 ? `20${dmy[3]}` : dmy[3]!;
    const iso = `${year}-${dmy[2]!.padStart(2, "0")}-${dmy[1]!.padStart(2, "0")}`;
    return parseIsoDate(iso) !== null ? iso : null;
  }

  const dMonY = /^(\d{1,2})[\s/-]([a-zA-Z]{3,4})[\s/-](\d{2,4})$/.exec(s);
  if (dMonY) {
    const mo = MONTHS[dMonY[2]!.toLowerCase()];
    if (!mo) return null;
    const year = dMonY[3]!.length === 2 ? `20${dMonY[3]}` : dMonY[3]!;
    const iso = `${year}-${mo}-${dMonY[1]!.padStart(2, "0")}`;
    return parseIsoDate(iso) !== null ? iso : null;
  }
  return null;
}

export function normalizeInvoiceNoExact(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Strips separators and leading zeros on digit runs (e.g. "INV-0045/24" -> "INV4524")
 * strictly for flagging possible invoice number variations — never auto-merged as exact match.
 */
export function normalizeInvoiceNoLoose(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\d+/g, (digits) => String(Number(digits)))
    .replace(/[^A-Z0-9]/g, "");
}

function classifyDocCategory(docTypeRaw: string, sheetName: string, taxable: number): ReconDocCategory {
  const dt = docTypeRaw.trim().toLowerCase();
  const sh = sheetName.trim().toLowerCase();
  if (sh.includes("b2ba") || sh.includes("cdna") || sh.includes("cdnra") || dt.includes("amend")) {
    return "amendment";
  }
  if (dt === "c" || dt === "cn" || dt === "cr" || dt.includes("credit")) {
    return "credit_note";
  }
  if (dt === "d" || dt === "dn" || dt === "dr" || dt.includes("debit")) {
    return "debit_note";
  }
  if (sh.includes("cdn") && !dt.includes("debit")) {
    return "credit_note";
  }
  if (taxable < 0) {
    return "credit_note";
  }
  if (!dt || dt === "r" || dt === "regular" || dt.includes("b2b") || dt.includes("inv") || dt.includes("bill") || dt.includes("sez") || dt.includes("de")) {
    return "invoice";
  }
  return "unknown";
}

function parseBoolFlag(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  return s === "y" || s === "yes" || s === "true" || s === "1" || s === "rcm";
}

export function extractRecordsFromRows(
  rows: unknown[][],
  headerRowIdx: number,
  mapping: ReconColumnMapping,
  sheetName: string,
): RawReconRecord[] {
  const out: RawReconRecord[] = [];
  const strAt = (r: unknown[], idx: number): string => {
    if (idx < 0) return "";
    const v = r[idx];
    if (v instanceof Date) return dateToIsoLocal(v) ?? "";
    return v === null || v === undefined ? "" : String(v).trim();
  };

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => c === null || c === undefined || String(c).trim() === "")) continue;
    const gstin = strAt(r, mapping.gstin);
    const invNo = strAt(r, mapping.invoiceNo);
    const firstCells = `${gstin} ${invNo} ${strAt(r, mapping.supplierName)}`.trim().toLowerCase();
    // Skip summary/total rows commonly appended at the bottom of GSTR-2B or Tally exports
    if (
      firstCells === "total" ||
      firstCells.includes("grand total") ||
      firstCells.startsWith("total ") ||
      firstCells.startsWith("total:") ||
      firstCells.startsWith("sub total") ||
      firstCells.startsWith("subtotal")
    ) continue;

    out.push({
      rowNum: i + 1,
      sheetName,
      gstin,
      supplierName: strAt(r, mapping.supplierName),
      invoiceNo: invNo,
      invoiceDate: strAt(r, mapping.invoiceDate),
      docTypeRaw: strAt(r, mapping.docType),
      reverseChargeRaw: strAt(r, mapping.reverseCharge),
      itcAvailabilityRaw: strAt(r, mapping.itcAvailability),
      taxableValueRaw: mapping.taxableValue >= 0 ? r[mapping.taxableValue] : "",
      igstRaw: mapping.igst >= 0 ? r[mapping.igst] : 0,
      cgstRaw: mapping.cgst >= 0 ? r[mapping.cgst] : 0,
      sgstRaw: mapping.sgst >= 0 ? r[mapping.sgst] : 0,
      cessRaw: mapping.cess >= 0 ? r[mapping.cess] : 0,
    });
  }
  return out;
}

export function normalizeReconRecord(raw: RawReconRecord): NormalizedReconRecord {
  const parseIssues: string[] = [];
  const reviewFlags: string[] = [];

  const gstin = raw.gstin.trim().toUpperCase().replace(/\s+/g, "");
  const gstinCheck = gstin ? validateGstin(gstin) : null;
  const gstinValid = gstinCheck?.valid ?? false;
  if (!gstin) parseIssues.push("Missing supplier GSTIN.");
  else if (!gstinValid) reviewFlags.push(`Supplier GSTIN warning: ${gstinCheck?.error ?? "invalid"}`);

  const invoiceNoRaw = raw.invoiceNo.trim();
  const invoiceNoExact = normalizeInvoiceNoExact(invoiceNoRaw);
  const invoiceNoLoose = normalizeInvoiceNoLoose(invoiceNoRaw);
  if (!invoiceNoExact) parseIssues.push("Missing invoice/document number.");

  const normDate = raw.invoiceDate.trim() ? normalizeFlexibleDate(raw.invoiceDate) : "";
  if (raw.invoiceDate.trim() && !normDate) {
    reviewFlags.push(`Unparsed date "${raw.invoiceDate}".`);
  }

  const readAmt = (val: unknown, label: string, required: boolean): number => {
    const p = parseNumber(val);
    if (p.kind === "blank") {
      if (required) parseIssues.push(`Missing ${label}.`);
      return 0;
    }
    if (p.kind === "invalid") {
      parseIssues.push(`Invalid ${label} "${String(val)}".`);
      return 0;
    }
    return round2(p.value);
  };

  const taxableValue = readAmt(raw.taxableValueRaw, "Taxable Value", true);
  const igst = readAmt(raw.igstRaw, "IGST", false);
  const cgst = readAmt(raw.cgstRaw, "CGST", false);
  const sgst = readAmt(raw.sgstRaw, "SGST", false);
  const cess = readAmt(raw.cessRaw, "Cess", false);
  const totalTax = round2(igst + cgst + sgst + cess);

  const docCategory = classifyDocCategory(raw.docTypeRaw, raw.sheetName, taxableValue);
  const reverseCharge = parseBoolFlag(raw.reverseChargeRaw);
  const itcRaw = raw.itcAvailabilityRaw.trim().toLowerCase();
  const itcAvailability: NormalizedReconRecord["itcAvailability"] =
    itcRaw === "no" || itcRaw === "n" || itcRaw === "ineligible"
      ? "no"
      : itcRaw === "yes" || itcRaw === "y" || itcRaw === "eligible"
        ? "yes"
        : "unspecified";

  if (docCategory === "amendment") {
    reviewFlags.push("Amendment entry (B2BA/CDNA) — verify original and revised document manually.");
  } else if (docCategory === "credit_note") {
    reviewFlags.push("Credit Note — verify sign convention and ITC reversal impact.");
  } else if (docCategory === "debit_note") {
    reviewFlags.push("Debit Note — verify original invoice reference.");
  } else if (docCategory === "unknown") {
    reviewFlags.push(`Unrecognized document type "${raw.docTypeRaw}" — verify classification.`);
  }

  if (reverseCharge) {
    reviewFlags.push("Reverse Charge (RCM) marked Yes — verify tax discharge under Sec 9(3)/9(4) separately.");
  }
  if (itcAvailability === "no") {
    reviewFlags.push("GSTR-2B ITC Availability marked 'No' — review reason before claiming credit.");
  }

  return {
    rowNum: raw.rowNum,
    sheetName: raw.sheetName,
    gstin,
    gstinValid,
    supplierName: raw.supplierName.trim(),
    invoiceNoRaw,
    invoiceNoExact,
    invoiceNoLoose,
    invoiceDate: normDate ?? raw.invoiceDate.trim(),
    docCategory,
    docTypeRaw: raw.docTypeRaw.trim(),
    reverseCharge,
    itcAvailability,
    taxableValue,
    igst,
    cgst,
    sgst,
    cess,
    totalTax,
    parseIssues,
    reviewFlags,
  };
}

function emptyTotals(): ReconTotals {
  return { count: 0, taxableValue: 0, igst: 0, cgst: 0, sgst: 0, cess: 0, totalTax: 0 };
}

function addToTotals(t: ReconTotals, r: NormalizedReconRecord) {
  const sign = r.docCategory === "credit_note" && r.taxableValue > 0 ? -1 : 1;
  t.count += 1;
  t.taxableValue = round2(t.taxableValue + sign * r.taxableValue);
  t.igst = round2(t.igst + sign * r.igst);
  t.cgst = round2(t.cgst + sign * r.cgst);
  t.sgst = round2(t.sgst + sign * r.sgst);
  t.cess = round2(t.cess + sign * r.cess);
  t.totalTax = round2(t.totalTax + sign * r.totalTax);
}

function groupByExactKey(records: NormalizedReconRecord[]): {
  unique: Map<string, NormalizedReconRecord>;
  duplicates: NormalizedReconRecord[];
  unkeyable: NormalizedReconRecord[];
} {
  const buckets = new Map<string, NormalizedReconRecord[]>();
  const unkeyable: NormalizedReconRecord[] = [];
  for (const r of records) {
    if (!r.gstin || !r.invoiceNoExact || r.parseIssues.length > 0 || r.docCategory === "amendment" || r.docCategory === "unknown") {
      unkeyable.push(r);
      continue;
    }
    const key = `${r.gstin}::${r.docCategory}::${r.invoiceNoExact}`;
    const arr = buckets.get(key);
    if (arr) arr.push(r);
    else buckets.set(key, [r]);
  }
  const unique = new Map<string, NormalizedReconRecord>();
  const duplicates: NormalizedReconRecord[] = [];
  for (const [k, list] of buckets.entries()) {
    if (list.length === 1) {
      unique.set(k, list[0]!);
    } else {
      duplicates.push(...list);
    }
  }
  return { unique, duplicates, unkeyable };
}

/**
 * Reconciles Purchase Register rows against GSTR-2B rows with configurable rounding tolerance (₹).
 * Compares absolute magnitudes when a credit note is positive in GSTR-2B and negative in books,
 * while flagging sign/category differences for professional review.
 */
export function reconcileGstr2b(
  booksRaw: RawReconRecord[],
  gstr2bRaw: RawReconRecord[],
  tolerance = 1,
): ReconResult {
  const tol = Math.max(0, tolerance);
  const booksNorm = booksRaw.map(normalizeReconRecord);
  const g2bNorm = gstr2bRaw.map(normalizeReconRecord);

  const booksTotals = emptyTotals();
  const gstr2bTotals = emptyTotals();
  booksNorm.forEach((r) => addToTotals(booksTotals, r));
  g2bNorm.forEach((r) => addToTotals(gstr2bTotals, r));

  const bSplit = groupByExactKey(booksNorm);
  const gSplit = groupByExactKey(g2bNorm);

  const items: ReconMatchItem[] = [];
  let seq = 1;
  const nextId = () => `R-${seq++}`;

  const unmatchedBooks: NormalizedReconRecord[] = [];
  const matchedG2bKeys = new Set<string>();

  // 1. Exact key matching (GSTIN + DocCategory + Normalized Invoice No)
  for (const [key, b] of bSplit.unique.entries()) {
    const g = gSplit.unique.get(key);
    if (!g) {
      unmatchedBooks.push(b);
      continue;
    }
    matchedG2bKeys.add(key);

    // For Credit Notes, books often store negative values while GSTR-2B CDNR stores positive values
    const compareMag = b.docCategory === "credit_note" && ((b.taxableValue < 0 && g.taxableValue > 0) || (b.taxableValue > 0 && g.taxableValue < 0));
    const bTaxable = compareMag ? Math.abs(b.taxableValue) : b.taxableValue;
    const bIgst = compareMag ? Math.abs(b.igst) : b.igst;
    const bCgst = compareMag ? Math.abs(b.cgst) : b.cgst;
    const bSgst = compareMag ? Math.abs(b.sgst) : b.sgst;
    const bCess = compareMag ? Math.abs(b.cess) : b.cess;
    const bTotalTax = compareMag ? Math.abs(b.totalTax) : b.totalTax;

    const diffTaxable = round2(bTaxable - g.taxableValue);
    const diffIgst = round2(bIgst - g.igst);
    const diffCgst = round2(bCgst - g.cgst);
    const diffSgst = round2(bSgst - g.sgst);
    const diffCess = round2(bCess - g.cess);
    const diffTotalTax = round2(bTotalTax - g.totalTax);

    const taxableMismatch = Math.abs(diffTaxable) > tol;
    const taxHeadMismatch =
      Math.abs(diffIgst) > tol ||
      Math.abs(diffCgst) > tol ||
      Math.abs(diffSgst) > tol ||
      Math.abs(diffCess) > tol ||
      Math.abs(diffTotalTax) > tol;

    const reasons: string[] = [];
    const reviewNotes: string[] = [...b.reviewFlags, ...g.reviewFlags];
    if (b.reverseCharge !== g.reverseCharge) {
      reviewNotes.push("Reverse charge flag differs between Purchase Register and GSTR-2B.");
    }
    if (compareMag) {
      reviewNotes.push("Credit note sign differs (negative in books vs positive in 2B); compared on absolute value.");
    }

    let status: ReconStatus = "exact_match";
    if (taxableMismatch) {
      status = "taxable_mismatch";
      reasons.push(`Taxable value differs by ₹${diffTaxable.toFixed(2)}`);
      if (taxHeadMismatch) reasons.push(`Total tax differs by ₹${diffTotalTax.toFixed(2)}`);
    } else if (taxHeadMismatch) {
      status = "tax_mismatch";
      if (Math.abs(diffIgst) > tol) reasons.push(`IGST differs by ₹${diffIgst.toFixed(2)}`);
      if (Math.abs(diffCgst) > tol) reasons.push(`CGST differs by ₹${diffCgst.toFixed(2)}`);
      if (Math.abs(diffSgst) > tol) reasons.push(`SGST differs by ₹${diffSgst.toFixed(2)}`);
      if (Math.abs(diffCess) > tol) reasons.push(`Cess differs by ₹${diffCess.toFixed(2)}`);
    } else {
      reasons.push("GSTIN, invoice number, taxable value and taxes agree within tolerance.");
    }

    items.push({
      id: nextId(),
      status,
      supplierGstin: b.gstin,
      supplierName: b.supplierName || g.supplierName,
      invoiceNo: b.invoiceNoRaw || g.invoiceNoRaw,
      books: b,
      gstr2b: g,
      diffTaxable,
      diffIgst,
      diffCgst,
      diffSgst,
      diffCess,
      diffTotalTax,
      reasons,
      reviewNotes: Array.from(new Set(reviewNotes)),
    });
  }

  const unmatchedG2b: NormalizedReconRecord[] = [];
  for (const [key, g] of gSplit.unique.entries()) {
    if (!matchedG2bKeys.has(key)) unmatchedG2b.push(g);
  }

  // 2. Detect Possible Invoice Number Variations among remaining unmatched Books & 2B records
  const usedG2bIndices = new Set<number>();
  const stillUnmatchedBooks: NormalizedReconRecord[] = [];

  for (const b of unmatchedBooks) {
    let candidateIdx = -1;
    let variationReason = "";
    for (let i = 0; i < unmatchedG2b.length; i++) {
      if (usedG2bIndices.has(i)) continue;
      const g = unmatchedG2b[i]!;
      if (b.gstin !== g.gstin) continue;

      if (b.docCategory === g.docCategory && b.invoiceNoLoose && b.invoiceNoLoose === g.invoiceNoLoose) {
        candidateIdx = i;
        variationReason = `Invoice numbers differ in formatting/zeros ("${b.invoiceNoRaw}" in books vs "${g.invoiceNoRaw}" in 2B).`;
        break;
      }
      if (b.docCategory !== g.docCategory && b.invoiceNoExact === g.invoiceNoExact) {
        candidateIdx = i;
        variationReason = `Same GSTIN and invoice number "${b.invoiceNoRaw}", but document types differ (${b.docCategory} in books vs ${g.docCategory} in 2B).`;
        break;
      }
    }

    if (candidateIdx !== -1) {
      usedG2bIndices.add(candidateIdx);
      const g = unmatchedG2b[candidateIdx]!;
      const compareMag =
        b.docCategory === "credit_note" &&
        g.docCategory === "credit_note" &&
        ((b.taxableValue < 0 && g.taxableValue > 0) || (b.taxableValue > 0 && g.taxableValue < 0));
      const bTaxable = compareMag ? Math.abs(b.taxableValue) : b.taxableValue;
      const bIgst = compareMag ? Math.abs(b.igst) : b.igst;
      const bCgst = compareMag ? Math.abs(b.cgst) : b.cgst;
      const bSgst = compareMag ? Math.abs(b.sgst) : b.sgst;
      const bCess = compareMag ? Math.abs(b.cess) : b.cess;
      const bTotalTax = compareMag ? Math.abs(b.totalTax) : b.totalTax;

      const diffTaxable = round2(bTaxable - g.taxableValue);
      const diffIgst = round2(bIgst - g.igst);
      const diffCgst = round2(bCgst - g.cgst);
      const diffSgst = round2(bSgst - g.sgst);
      const diffCess = round2(bCess - g.cess);
      const diffTotalTax = round2(bTotalTax - g.totalTax);
      const isCategoryConflict = b.docCategory !== g.docCategory;
      const notes = [...b.reviewFlags, ...g.reviewFlags];
      if (compareMag) {
        notes.push("Credit note sign differs (negative in books vs positive in 2B); compared on absolute value.");
      }
      notes.push("Confirm match manually before relying on reconciliation.");

      items.push({
        id: nextId(),
        status: isCategoryConflict ? "review_required" : "possible_variation",
        supplierGstin: b.gstin,
        supplierName: b.supplierName || g.supplierName,
        invoiceNo: `${b.invoiceNoRaw} / ${g.invoiceNoRaw}`,
        books: b,
        gstr2b: g,
        diffTaxable,
        diffIgst,
        diffCgst,
        diffSgst,
        diffCess,
        diffTotalTax,
        reasons: [variationReason],
        reviewNotes: Array.from(new Set(notes)),
      });
    } else {
      stillUnmatchedBooks.push(b);
    }
  }

  for (const b of stillUnmatchedBooks) {
    items.push({
      id: nextId(),
      status: "only_in_books",
      supplierGstin: b.gstin,
      supplierName: b.supplierName,
      invoiceNo: b.invoiceNoRaw,
      books: b,
      diffTaxable: b.taxableValue,
      diffIgst: b.igst,
      diffCgst: b.cgst,
      diffSgst: b.sgst,
      diffCess: b.cess,
      diffTotalTax: b.totalTax,
      reasons: ["Present in Purchase Register, not found in GSTR-2B."],
      reviewNotes: b.reviewFlags,
    });
  }

  for (let i = 0; i < unmatchedG2b.length; i++) {
    if (usedG2bIndices.has(i)) continue;
    const g = unmatchedG2b[i]!;
    items.push({
      id: nextId(),
      status: "only_in_2b",
      supplierGstin: g.gstin,
      supplierName: g.supplierName,
      invoiceNo: g.invoiceNoRaw,
      gstr2b: g,
      diffTaxable: round2(-g.taxableValue),
      diffIgst: round2(-g.igst),
      diffCgst: round2(-g.cgst),
      diffSgst: round2(-g.sgst),
      diffCess: round2(-g.cess),
      diffTotalTax: round2(-g.totalTax),
      reasons: ["Present in GSTR-2B, not found in Purchase Register."],
      reviewNotes: g.reviewFlags,
    });
  }

  // 3. Duplicates in Books and GSTR-2B
  for (const b of bSplit.duplicates) {
    items.push({
      id: nextId(),
      status: "duplicate",
      supplierGstin: b.gstin,
      supplierName: b.supplierName,
      invoiceNo: b.invoiceNoRaw,
      books: b,
      diffTaxable: b.taxableValue,
      diffIgst: b.igst,
      diffCgst: b.cgst,
      diffSgst: b.sgst,
      diffCess: b.cess,
      diffTotalTax: b.totalTax,
      reasons: [`Duplicate in Purchase Register (row ${b.rowNum}): multiple entries with same GSTIN and invoice number.`],
      reviewNotes: b.reviewFlags,
    });
  }
  for (const g of gSplit.duplicates) {
    items.push({
      id: nextId(),
      status: "duplicate",
      supplierGstin: g.gstin,
      supplierName: g.supplierName,
      invoiceNo: g.invoiceNoRaw,
      gstr2b: g,
      diffTaxable: round2(-g.taxableValue),
      diffIgst: round2(-g.igst),
      diffCgst: round2(-g.cgst),
      diffSgst: round2(-g.sgst),
      diffCess: round2(-g.cess),
      diffTotalTax: round2(-g.totalTax),
      reasons: [`Duplicate in GSTR-2B (row ${g.rowNum}): multiple entries with same GSTIN and invoice number.`],
      reviewNotes: g.reviewFlags,
    });
  }

  // 4. Unkeyable / Amendments / Incomplete records flagged for manual review
  for (const b of bSplit.unkeyable) {
    items.push({
      id: nextId(),
      status: "review_required",
      supplierGstin: b.gstin || "(Missing)",
      supplierName: b.supplierName,
      invoiceNo: b.invoiceNoRaw || "(Missing)",
      books: b,
      diffTaxable: b.taxableValue,
      diffIgst: b.igst,
      diffCgst: b.cgst,
      diffSgst: b.sgst,
      diffCess: b.cess,
      diffTotalTax: b.totalTax,
      reasons: [...b.parseIssues, ...b.reviewFlags],
      reviewNotes: ["Purchase Register row requires manual review before matching."],
    });
  }
  for (const g of gSplit.unkeyable) {
    items.push({
      id: nextId(),
      status: "review_required",
      supplierGstin: g.gstin || "(Missing)",
      supplierName: g.supplierName,
      invoiceNo: g.invoiceNoRaw || "(Missing)",
      gstr2b: g,
      diffTaxable: round2(-g.taxableValue),
      diffIgst: round2(-g.igst),
      diffCgst: round2(-g.cgst),
      diffSgst: round2(-g.sgst),
      diffCess: round2(-g.cess),
      diffTotalTax: round2(-g.totalTax),
      reasons: [...g.parseIssues, ...g.reviewFlags],
      reviewNotes: ["GSTR-2B row requires manual review before matching."],
    });
  }

  const counts: Record<ReconStatus, number> = {
    exact_match: 0,
    taxable_mismatch: 0,
    tax_mismatch: 0,
    only_in_books: 0,
    only_in_2b: 0,
    duplicate: 0,
    possible_variation: 0,
    review_required: 0,
  };
  for (const item of items) counts[item.status] += 1;

  return {
    items,
    summary: {
      booksTotals,
      gstr2bTotals,
      counts,
      totalItems: items.length,
    },
  };
}

export const SAMPLE_GSTR2B_ROWS: (string | number)[][] = [
  ["GSTIN of supplier", "Trade/Legal name", "Invoice number", "Invoice Date", "Invoice Type", "Supply Attract Reverse Charge", "ITC Availability", "Taxable Value", "Integrated Tax", "Central Tax", "State/UT Tax", "Cess"],
  ["27AAPFU0939F1ZV", "Alpha Industrial Supplies", "INV-2024-001", "12-May-2024", "Regular", "No", "Yes", 100000, 0, 9000, 9000, 0],
  ["29AAACA5600B1Z1", "Southern Logistics Pvt Ltd", "SL/24/0089", "14-May-2024", "Regular", "No", "Yes", 50000, 9000, 0, 0, 0],
  ["27AAACA5600B1Z5", "Metro Office Solutions", "MOS-102", "18-May-2024", "Regular", "No", "Yes", 40000, 0, 3600, 3600, 0],
  ["27AABCU9603R1ZM", "Apex Legal Advisors", "ALA/045", "20-May-2024", "Regular", "Yes", "Yes", 25000, 0, 2250, 2250, 0],
  ["27AADCB2230M1Z2", "Bright Packaging Co", "BP-778", "22-May-2024", "Regular", "No", "Yes", 30000, 0, 2700, 2700, 0],
  ["27AAPFU0939F1ZV", "Alpha Industrial Supplies", "CN-2024-01", "25-May-2024", "Credit Note", "No", "Yes", 10000, 0, 900, 900, 0],
];

export const SAMPLE_PURCHASE_ROWS: (string | number)[][] = [
  ["Supplier GSTIN", "Party Name", "Bill No", "Bill Date", "Doc Type", "RCM", "Taxable Value", "IGST", "CGST", "SGST", "Cess"],
  ["27AAPFU0939F1ZV", "Alpha Industrial Supplies", "INV-2024-001", "2024-05-12", "Invoice", "No", 100000, 0, 9000, 9000, 0],
  ["29AAACA5600B1Z1", "Southern Logistics Pvt Ltd", "SL-24-89", "2024-05-14", "Invoice", "No", 50000, 9000, 0, 0, 0],
  ["27AAACA5600B1Z5", "Metro Office Solutions", "MOS-102", "2024-05-18", "Invoice", "No", 42000, 0, 3780, 3780, 0],
  ["27AABCU9603R1ZM", "Apex Legal Advisors", "ALA/045", "2024-05-20", "Invoice", "Yes", 25000, 0, 2250, 2250, 0],
  ["27AAACR5055K1Z1", "Zenith Stationery Mart", "ZSM-501", "2024-05-23", "Invoice", "No", 15000, 0, 1350, 1350, 0],
  ["27AAPFU0939F1ZV", "Alpha Industrial Supplies", "CN-2024-01", "2024-05-25", "Credit Note", "No", -10000, 0, -900, -900, 0],
];
