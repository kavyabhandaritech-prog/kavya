import { daysInMonth, round2 } from "./numbers";

export type BankFormatPreset = "generic" | "sbi" | "hdfc" | "icici" | "axis" | "kotak";

export const BANK_FORMAT_OPTIONS: { id: BankFormatPreset; label: string; hint: string }[] = [
  { id: "generic", label: "Generic Auto-Detect (Recommended)", hint: "Detects headers & columns across most Indian bank PDFs" },
  { id: "sbi", label: "State Bank of India (SBI)", hint: "Txn Date, Description, Ref/Cheque, Debit, Credit, Balance" },
  { id: "hdfc", label: "HDFC Bank", hint: "Date, Narration, Chq./Ref.No., Withdrawal, Deposit, Closing Balance" },
  { id: "icici", label: "ICICI Bank", hint: "Transaction Date, Cheque No, Remarks, Withdrawal, Deposit, Balance" },
  { id: "axis", label: "Axis Bank", hint: "Tran Date, Chq No, Particulars, Debit, Credit, Balance" },
  { id: "kotak", label: "Kotak Mahindra Bank", hint: "Date, Description, Chq/Ref No., Debit/Credit or Dr/Cr, Balance" },
];

export interface PdfTextToken {
  x: number;
  text: string;
}

export interface StatementInputLine {
  page: number;
  text: string;
  tokens?: PdfTextToken[];
  source?: "pdf_text" | "ocr";
  ocrConfidence?: number; // 0..100
}

export interface ExtractedBankTransaction {
  id: string;
  page: number;
  date: string; // YYYY-MM-DD if valid, otherwise raw date string
  rawDate: string;
  valueDate: string;
  narration: string;
  refNo: string;
  debit: number | null;
  credit: number | null;
  balance: number | null;
  source: "pdf_text" | "ocr";
  ocrConfidence: number | null;
  uncertain: boolean;
  balanceMismatch: boolean;
  expectedBalance: number | null;
  reviewReasons: string[];
  reviewed: boolean;
}

export interface StatementMetadata {
  bankFormat: BankFormatPreset;
  accountHint: string;
  periodHint: string;
  openingBalancePrinted: number | null;
  closingBalancePrinted: number | null;
  pagesProcessed: number;
  ocrPagesCount: number;
}

export interface StatementSummary {
  transactionCount: number;
  openingBalanceEffective: number | null;
  openingBalanceSource: "printed" | "derived_row_1" | "missing";
  closingBalancePrinted: number | null;
  lastRowBalance: number | null;
  expectedClosingBalance: number | null;
  closingDifference: number | null;
  totalDebit: number;
  totalCredit: number;
  mathReconciles: boolean;
  sequenceBreakCount: number;
  uncertainCount: number;
  missingBalanceRows: number;
}

export interface ParsedBankStatement {
  metadata: StatementMetadata;
  transactions: ExtractedBankTransaction[];
  summary: StatementSummary;
  warnings: string[];
}

export interface ParseBankOptions {
  bankFormat?: BankFormatPreset;
  ocrConfidenceThreshold?: number;
  tolerance?: number;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function makeIsoIfValid(y: number, m: number, d: number): string | null {
  if (y < 1950 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if (d > daysInMonth(y, m)) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function expandTwoDigitYear(yy: number): number {
  return yy >= 80 ? 1900 + yy : 2000 + yy;
}

/** Parses common Indian bank statement date strings into YYYY-MM-DD, returning null if invalid. */
export function normalizeBankDate(raw: string): string | null {
  const s = raw.trim().replace(/,/g, " ");
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m) return makeIsoIfValid(Number(m[1]), Number(m[2]), Number(m[3]));

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return makeIsoIfValid(Number(m[3]), Number(m[2]), Number(m[1]));

  // DD/MM/YY or DD-MM-YY
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2})$/.exec(s);
  if (m) return makeIsoIfValid(expandTwoDigitYear(Number(m[3])), Number(m[2]), Number(m[1]));

  // DD MMM YYYY or DD-MMM-YYYY or DD MMM YY
  m = /^(\d{1,2})[-\s/]+([A-Za-z]{3,9})[-\s/,]+(\d{2,4})$/.exec(s);
  if (m) {
    const mon = MONTHS[m[2]!.toLowerCase()];
    if (!mon) return null;
    const rawY = Number(m[3]);
    const y = m[3]!.length === 2 ? expandTwoDigitYear(rawY) : rawY;
    return makeIsoIfValid(y, mon, Number(m[1]));
  }

  return null;
}

const DATE_PREFIX_RE =
  /^((?:\d{4}[-/]\d{1,2}[-/]\d{1,2})|(?:\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})|(?:\d{1,2}[-\s/]+[A-Za-z]{3,9}[-\s/]+\d{2,4}))(?=\s|$)/;

interface ParsedAmount {
  value: number;
  indicator: "Dr" | "Cr" | null;
}

function parseBankAmount(raw: string): ParsedAmount | null {
  let s = raw.trim();
  if (!s || s === "-" || s === "--" || /^nil$/i.test(s)) return null;

  let indicator: "Dr" | "Cr" | null = null;
  const indMatch = /\(?(cr|dr)\.?\)?$/i.exec(s);
  if (indMatch) {
    indicator = indMatch[1]!.toLowerCase() === "cr" ? "Cr" : "Dr";
    s = s.slice(0, indMatch.index).trim();
  }

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }

  s = s.replace(/₹|rs\.?|inr/gi, "").replace(/[\s,]/g, "");
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }

  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  return { value: round2(negative ? -num : num), indicator };
}

interface ColumnAnchors {
  valueDateX?: number;
  refX?: number;
  narrationX?: number;
  debitX?: number;
  creditX?: number;
  amountX?: number;
  drCrX?: number;
  balanceX?: number;
}

function detectHeaderAnchors(line: StatementInputLine, bankFormat: BankFormatPreset): ColumnAnchors | null {
  const lower = line.text.toLowerCase();
  const hasDate = /\b(txn\s*date|tran\s*date|transaction\s*date|value\s*date|date)\b/.test(lower);
  const hasBalance = /\b(closing\s*balance|balance|bal)\b/.test(lower);
  const hasMoneyCol = /\b(debit|withdrawal|withdrawals|dr\.?|credit|deposit|deposits|cr\.?|amount)\b/.test(lower);
  if (!hasDate || !hasBalance || !hasMoneyCol) return null;

  const anchors: ColumnAnchors = {};
  if (line.tokens && line.tokens.length > 0) {
    for (const tok of line.tokens) {
      const t = tok.text.toLowerCase().replace(/\s+/g, " ").trim();
      if (/value\s*(dt|date)/.test(t)) anchors.valueDateX = tok.x;
      else if (/chq|cheque|ref/.test(t)) anchors.refX = tok.x;
      else if (/narration|particulars|description|remarks/.test(t)) anchors.narrationX = tok.x;
      else if (/withdrawal|debit/.test(t) && bankFormat !== "kotak") anchors.debitX = tok.x;
      else if (/withdrawal|debit/.test(t) && !/credit/.test(t)) anchors.debitX = tok.x;
      else if (/deposit|credit/.test(t) && !/debit/.test(t)) anchors.creditX = tok.x;
      else if (/balance|closing\s*balance/.test(t)) anchors.balanceX = tok.x;
      else if (/^dr\s*\/\s*cr$|^(dr|cr)\s*indicator$/.test(t)) anchors.drCrX = tok.x;
      else if (/^amount|^withdrawal\s*\(dr\)\s*\/\s*deposit/.test(t)) anchors.amountX = tok.x;
    }
  }
  return anchors;
}

function isBoilerplateLine(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(t)) return true;
  if (/^\*{3,}|^-{5,}|^={5,}$/.test(t)) return true;
  if (/^(statement\s+of\s+account|computer\s+generated\s+statement|this\s+is\s+a\s+system\s+generated|end\s+of\s+statement|contents\s+of\s+this\s+statement)/i.test(t)) {
    return true;
  }
  if (/^(opening\s+balance|closing\s+balance|brought\s+forward|carried\s+forward|total\s+debit|total\s+credit|grand\s+total)/i.test(t)) {
    return true;
  }
  return false;
}

function extractRefNumberFromText(narration: string): { refNo: string; cleanedNarration: string } {
  const explicitChq = /\b(?:chq|cheque|ref|utr)(?:\s+no\.?)?[\s.:#-]*((?=[A-Z0-9/-]*\d)[A-Z0-9/-]{4,24})\b/i.exec(narration);
  if (explicitChq && explicitChq[1]) {
    return { refNo: explicitChq[1], cleanedNarration: narration };
  }
  const utr = /\b(UTR\w{6,22}|IMPS\/\d{6,16}|UPI\/\d{6,16}|NEFT[-/][A-Z0-9]{6,22}|RTGS[-/][A-Z0-9]{6,22})\b/i.exec(narration);
  if (utr && utr[1]) {
    return { refNo: utr[1], cleanedNarration: narration };
  }
  return { refNo: "", cleanedNarration: narration };
}

function classifySingleAmountDirection(
  amount: number,
  indicator: "Dr" | "Cr" | null,
  narration: string,
  rowBalance: number | null,
  prevBalance: number | null,
  tolerance: number,
): { debit: number | null; credit: number | null; uncertainReason?: string } {
  if (indicator === "Dr" || amount < 0) {
    return { debit: round2(Math.abs(amount)), credit: null };
  }
  if (indicator === "Cr") {
    return { debit: null, credit: round2(Math.abs(amount)) };
  }

  // Balance continuity check gives exact mathematical direction when prevBalance & rowBalance exist
  if (prevBalance !== null && rowBalance !== null) {
    const ifCredit = round2(prevBalance + amount);
    const ifDebit = round2(prevBalance - amount);
    const matchCredit = Math.abs(ifCredit - rowBalance) <= tolerance;
    const matchDebit = Math.abs(ifDebit - rowBalance) <= tolerance;
    if (matchCredit && !matchDebit) return { debit: null, credit: round2(amount) };
    if (matchDebit && !matchCredit) return { debit: round2(amount), credit: null };
  }

  // Fallback textual cues (marked for review if no balance verified it)
  const lower = narration.toLowerCase();
  if (/\b(neft\s*cr|rtgs\s*cr|by\s+|credit|deposit|interest\s+pd|int\.?\s*cr|refund)\b/.test(lower)) {
    return {
      debit: null,
      credit: round2(amount),
      ...(prevBalance !== null && rowBalance !== null ? {} : { uncertainReason: "Inferred Credit from narration keywords; please verify column" }),
    };
  }
  if (/\b(wdl|withdraw|to\s+|debit|charges|fee|atm|pos|chq\s*paid|emi|tax)\b/.test(lower)) {
    return {
      debit: round2(amount),
      credit: null,
      ...(prevBalance !== null && rowBalance !== null ? {} : { uncertainReason: "Inferred Debit from narration keywords; please verify column" }),
    };
  }

  return {
    debit: round2(amount),
    credit: null,
    uncertainReason: "Ambiguous Debit vs Credit side — verify against original PDF",
  };
}

function hasSuspiciousOcrArtifacts(text: string): boolean {
  return /[?~|]/.test(text) || /\b[0-9]+[OoIl][0-9]*\.[0-9]{2}\b/.test(text);
}

/**
 * Pure bank statement parser accepting lines extracted from PDF text coordinates or OCR.
 */
export function parseBankStatementLines(
  lines: StatementInputLine[],
  options: ParseBankOptions = {},
): ParsedBankStatement {
  const bankFormat: BankFormatPreset = options.bankFormat ?? "generic";
  const ocrThreshold = options.ocrConfidenceThreshold ?? 75;
  const tolerance = options.tolerance ?? 0.05;

  let accountHint = "";
  let periodHint = "";
  let openingBalancePrinted: number | null = null;
  let closingBalancePrinted: number | null = null;
  let anchors: ColumnAnchors | null = null;
  let maxPage = 0;
  const ocrPages = new Set<number>();
  const warnings: string[] = [];

  const transactions: ExtractedBankTransaction[] = [];
  let rowSeq = 1;

  for (const line of lines) {
    if (line.page > maxPage) maxPage = line.page;
    if (line.source === "ocr") ocrPages.add(line.page);

    const text = line.text.trim();
    if (!text) continue;

    // 1. Metadata & Opening / Closing balances
    if (!accountHint) {
      const accMatch = /\b(?:account\s*(?:no|number|#)|a\/c\s*no\.?)[:\s-]*([X*\d]{6,20})/i.exec(text);
      if (accMatch && accMatch[1]) accountHint = accMatch[1];
    }
    if (!periodHint) {
      const perMatch = /\b(?:statement\s*period|period|from)[:\s-]*(\d{1,2}[-/\s][A-Za-z0-9]{2,9}[-/\s]\d{2,4}\s*(?:to|-)\s*\d{1,2}[-/\s][A-Za-z0-9]{2,9}[-/\s]\d{2,4})/i.exec(text);
      if (perMatch && perMatch[1]) periodHint = perMatch[1];
    }

    const openMatch = /\b(?:opening\s+balance|b\/f|brought\s+forward)\b[^0-9(-]*([-+]?\(?₹?\s*[\d,]+(?:\.\d{1,2})?\)?\s*(?:cr|dr)?)/i.exec(text);
    if (openMatch && openMatch[1] && openingBalancePrinted === null) {
      const p = parseBankAmount(openMatch[1]);
      if (p) openingBalancePrinted = p.indicator === "Dr" ? -Math.abs(p.value) : p.value;
      continue;
    }

    const closeMatch = /\b(?:closing\s+balance|c\/f|carried\s+forward)\b[^0-9(-]*([-+]?\(?₹?\s*[\d,]+(?:\.\d{1,2})?\)?\s*(?:cr|dr)?)/i.exec(text);
    if (closeMatch && closeMatch[1]) {
      const p = parseBankAmount(closeMatch[1]);
      if (p) closingBalancePrinted = p.indicator === "Dr" ? -Math.abs(p.value) : p.value;
      // Do not consume if the line itself starts with a transaction date (rare footer row)
      if (!DATE_PREFIX_RE.test(text)) continue;
    }

    // 2. Detect table header row & X-anchors
    const headerAnchors = detectHeaderAnchors(line, bankFormat);
    if (headerAnchors) {
      anchors = headerAnchors;
      continue;
    }

    // 3. Check if line begins with a transaction date
    const dateMatch = DATE_PREFIX_RE.exec(text);
    if (!dateMatch) {
      // Continuation line of narration if we already have an active transaction and this isn't page furniture
      if (transactions.length > 0 && !isBoilerplateLine(text)) {
        const last = transactions[transactions.length - 1]!;
        if (last.page === line.page || text.length < 120) {
          last.narration = `${last.narration} ${text}`.trim();
          if (!last.refNo) {
            const refCheck = extractRefNumberFromText(last.narration);
            if (refCheck.refNo) last.refNo = refCheck.refNo;
          }
          if (line.source === "ocr" && (line.ocrConfidence ?? 100) < ocrThreshold) {
            last.uncertain = true;
            last.reviewReasons.push(`Low OCR confidence (${Math.round(line.ocrConfidence ?? 0)}%) on continuation line`);
          }
        }
      }
      continue;
    }

    const rawDate = dateMatch[1]!;
    const isoDate = normalizeBankDate(rawDate);
    const reviewReasons: string[] = [];
    if (!isoDate) {
      reviewReasons.push(`Unrecognized or invalid date "${rawDate}"`);
    }

    if (line.source === "ocr" && line.ocrConfidence !== undefined && line.ocrConfidence < ocrThreshold) {
      reviewReasons.push(`Low OCR confidence (${Math.round(line.ocrConfidence)}%)`);
    }
    if (line.source === "ocr" && hasSuspiciousOcrArtifacts(text)) {
      reviewReasons.push("Uncertain OCR characters detected; verify digits");
    }

    const prevTxn = transactions[transactions.length - 1];
    const prevBalance = prevTxn ? prevTxn.balance : openingBalancePrinted;

    let valueDate = "";
    let refNo = "";
    let narration = "";
    let debit: number | null = null;
    let credit: number | null = null;
    let balance: number | null = null;

    // 4A. Token coordinate extraction if X-anchors exist
    if (
      line.tokens &&
      line.tokens.length >= 3 &&
      anchors &&
      (anchors.debitX !== undefined || anchors.creditX !== undefined || anchors.amountX !== undefined || anchors.balanceX !== undefined)
    ) {
      const restTokens = line.tokens.slice(1); // skip leading Txn Date token
      const moneyCandidates: { x: number; text: string; parsed: ParsedAmount }[] = [];
      const textTokens: { x: number; text: string }[] = [];
      let rowDrCrIndicator: "Dr" | "Cr" | null = null;

      for (const tok of restTokens) {
        const trimmed = tok.text.trim();
        if (!trimmed) continue;
        // Check optional Value Date near valueDateX
        if (
          !valueDate &&
          anchors.valueDateX !== undefined &&
          Math.abs(tok.x - anchors.valueDateX) <= 35 &&
          DATE_PREFIX_RE.test(trimmed)
        ) {
          valueDate = normalizeBankDate(trimmed) ?? trimmed;
          continue;
        }
        // Check standalone Dr/Cr indicator token near drCrX (Kotak / Axis / SBI single-amount format)
        if (
          anchors.drCrX !== undefined &&
          Math.abs(tok.x - anchors.drCrX) <= 35 &&
          /^(cr|dr)\.?$/i.test(trimmed)
        ) {
          rowDrCrIndicator = /^cr/i.test(trimmed) ? "Cr" : "Dr";
          continue;
        }
        // Check optional Chq/Ref column
        if (
          !refNo &&
          anchors.refX !== undefined &&
          Math.abs(tok.x - anchors.refX) <= 45 &&
          !/^\d{1,3}(?:,\d{2,3})*\.\d{2}$/.test(trimmed)
        ) {
          refNo = trimmed === "-" ? "" : trimmed;
          continue;
        }

        const p = parseBankAmount(trimmed);
        const nearMoneyAnchor =
          (anchors.debitX !== undefined && Math.abs(tok.x - anchors.debitX) <= 65) ||
          (anchors.creditX !== undefined && Math.abs(tok.x - anchors.creditX) <= 65) ||
          (anchors.amountX !== undefined && Math.abs(tok.x - anchors.amountX) <= 65) ||
          (anchors.balanceX !== undefined && Math.abs(tok.x - anchors.balanceX) <= 75);

        if (p && (nearMoneyAnchor || /\.\d{2}/.test(trimmed))) {
          moneyCandidates.push({ x: tok.x, text: trimmed, parsed: p });
        } else {
          textTokens.push({ x: tok.x, text: trimmed });
        }
      }

      narration = textTokens.map((t) => t.text).join(" ").trim();
      // Pass 1: resolve balance first so single-amount direction check has rowBalance
      let pendingSingleAmount: ParsedAmount | null = null;
      for (const mc of moneyCandidates) {
        const distances: { col: "debit" | "credit" | "amount" | "balance"; dist: number }[] = [];
        if (anchors.debitX !== undefined) distances.push({ col: "debit", dist: Math.abs(mc.x - anchors.debitX) });
        if (anchors.creditX !== undefined) distances.push({ col: "credit", dist: Math.abs(mc.x - anchors.creditX) });
        if (anchors.amountX !== undefined) distances.push({ col: "amount", dist: Math.abs(mc.x - anchors.amountX) });
        if (anchors.balanceX !== undefined) distances.push({ col: "balance", dist: Math.abs(mc.x - anchors.balanceX) });
        distances.sort((a, b) => a.dist - b.dist);
        const nearest = distances[0]?.col;
        if (nearest === "balance") {
          balance = mc.parsed.indicator === "Dr" ? -Math.abs(mc.parsed.value) : mc.parsed.value;
        } else if (nearest === "debit") {
          debit = mc.parsed.value !== 0 ? Math.abs(mc.parsed.value) : null;
        } else if (nearest === "credit") {
          credit = mc.parsed.value !== 0 ? Math.abs(mc.parsed.value) : null;
        } else if (nearest === "amount") {
          pendingSingleAmount = mc.parsed;
        }
      }
      if (pendingSingleAmount) {
        const dir = classifySingleAmountDirection(
          pendingSingleAmount.value,
          pendingSingleAmount.indicator ?? rowDrCrIndicator,
          narration,
          balance,
          prevBalance,
          tolerance,
        );
        debit = dir.debit;
        credit = dir.credit;
        if (dir.uncertainReason) reviewReasons.push(dir.uncertainReason);
      }
    }

    // 4B. Text-based extraction fallback (for generic plain-text / OCR lines or when anchors weren't matched)
    if (debit === null && credit === null && balance === null) {
      let remainder = text.slice(rawDate.length).trim();

      // Optional second date at start of remainder (Value Date)
      const valMatch = DATE_PREFIX_RE.exec(remainder);
      if (valMatch && valMatch[1]) {
        valueDate = normalizeBankDate(valMatch[1]) ?? valMatch[1];
        remainder = remainder.slice(valMatch[1].length).trim();
      }

      // Extract trailing monetary amounts (decimal numbers like 1,25,000.00 with optional Cr/Dr or parentheses)
      const trailingAmounts: { raw: string; parsed: ParsedAmount }[] = [];
      let detachedIndicator: "Dr" | "Cr" | null = null;
      const trailingMoneyRe = /\s+(\(?[-+]?(?:₹|rs\.?|inr)?\s*\d[\d,]*\.\d{1,2}\)?(?:\s*\(?(?:cr|dr)\.?\)?)?)\s*$/i;
      let guard = 0;
      while (guard < 4) {
        const indOnly = /\s+\(?(cr|dr)\.?\)?\s*$/i.exec(remainder);
        if (indOnly && trailingAmounts.length === 1) {
          detachedIndicator = /^cr/i.test(indOnly[1]!) ? "Cr" : "Dr";
          remainder = remainder.slice(0, indOnly.index).trim();
        }
        const m = trailingMoneyRe.exec(remainder);
        if (!m || !m[1]) break;
        const p = parseBankAmount(m[1]);
        if (!p) break;
        const patched = p.indicator === null && detachedIndicator && trailingAmounts.length === 1
          ? { ...p, indicator: detachedIndicator }
          : p;
        if (patched.indicator && detachedIndicator) detachedIndicator = null;
        trailingAmounts.unshift({ raw: m[1], parsed: patched });
        remainder = remainder.slice(0, m.index).trim();
        guard++;
      }

      // Also check trailing Dr/Cr after stripping single amount (e.g. "1,500.00 Dr 23,500.00" fallback)
      const remDrCr = /\s+\(?(cr|dr)\.?\)?$/i.exec(remainder);
      if (trailingAmounts.length === 2 && remDrCr && trailingAmounts[0]!.parsed.indicator === null) {
        trailingAmounts[0]!.parsed.indicator = /^cr/i.test(remDrCr[1]!) ? "Cr" : "Dr";
        remainder = remainder.slice(0, remDrCr.index).trim();
      }

      narration = remainder.trim();

      if (trailingAmounts.length >= 3) {
        // Format: Debit, Credit, Balance (rare when one column is 0.00)
        const dAmt = trailingAmounts[trailingAmounts.length - 3]!.parsed;
        const cAmt = trailingAmounts[trailingAmounts.length - 2]!.parsed;
        const bAmt = trailingAmounts[trailingAmounts.length - 1]!.parsed;
        debit = dAmt.value !== 0 ? Math.abs(dAmt.value) : null;
        credit = cAmt.value !== 0 ? Math.abs(cAmt.value) : null;
        balance = bAmt.indicator === "Dr" ? -Math.abs(bAmt.value) : bAmt.value;
      } else if (trailingAmounts.length === 2) {
        const txnAmt = trailingAmounts[0]!.parsed;
        const balAmt = trailingAmounts[1]!.parsed;
        balance = balAmt.indicator === "Dr" ? -Math.abs(balAmt.value) : balAmt.value;
        const dir = classifySingleAmountDirection(
          txnAmt.value,
          txnAmt.indicator,
          narration,
          balance,
          prevBalance,
          tolerance,
        );
        debit = dir.debit;
        credit = dir.credit;
        if (dir.uncertainReason) reviewReasons.push(dir.uncertainReason);
      } else if (trailingAmounts.length === 1) {
        const onlyAmt = trailingAmounts[0]!.parsed;
        const dir = classifySingleAmountDirection(
          onlyAmt.value,
          onlyAmt.indicator,
          narration,
          null,
          prevBalance,
          tolerance,
        );
        debit = dir.debit;
        credit = dir.credit;
        reviewReasons.push("Running balance not detected on this row; verify amount and balance");
      } else {
        reviewReasons.push("No readable debit/credit/balance numbers found on this date line");
      }
    }

    if (!refNo && narration) {
      const refRes = extractRefNumberFromText(narration);
      refNo = refRes.refNo;
    }

    if (debit === null && credit === null) {
      reviewReasons.push("Transaction amount missing — please review PDF");
    }
    if (balance === null && !reviewReasons.some((r) => r.includes("balance"))) {
      reviewReasons.push("Row balance missing");
    }

    transactions.push({
      id: `txn-${rowSeq++}`,
      page: line.page,
      date: isoDate ?? rawDate,
      rawDate,
      valueDate,
      narration: narration || "(No narration extracted)",
      refNo,
      debit,
      credit,
      balance,
      source: line.source ?? "pdf_text",
      ocrConfidence: line.ocrConfidence ?? null,
      uncertain: reviewReasons.length > 0,
      balanceMismatch: false,
      expectedBalance: null,
      reviewReasons,
      reviewed: false,
    });
  }

  if (transactions.length === 0) {
    warnings.push("No dated transaction rows were detected. If this is a scanned image PDF, enable OCR mode and retry.");
  }
  if (ocrPages.size > 0) {
    warnings.push(`${ocrPages.size} page(s) required browser OCR. Always review OCR-extracted amounts and dates before importing into Tally/Excel.`);
  }

  const reconciled = reconcileBankTransactions(transactions, {
    openingBalancePrinted,
    closingBalancePrinted,
    tolerance,
  });

  return {
    metadata: {
      bankFormat,
      accountHint,
      periodHint,
      openingBalancePrinted,
      closingBalancePrinted,
      pagesProcessed: maxPage,
      ocrPagesCount: ocrPages.size,
    },
    transactions: reconciled.transactions,
    summary: reconciled.summary,
    warnings,
  };
}

/**
 * Re-computes running balance sequence checks and overall opening/closing reconciliation
 * whenever transactions or printed opening/closing balances are edited by the user.
 */
export function reconcileBankTransactions(
  rows: ExtractedBankTransaction[],
  opts: {
    openingBalancePrinted: number | null;
    closingBalancePrinted: number | null;
    tolerance?: number;
  },
): { transactions: ExtractedBankTransaction[]; summary: StatementSummary } {
  const tolerance = opts.tolerance ?? 0.05;
  let totalDebit = 0;
  let totalCredit = 0;
  let sequenceBreakCount = 0;
  let uncertainCount = 0;
  let missingBalanceRows = 0;

  let openingEffective: number | null = opts.openingBalancePrinted;
  let openingSource: StatementSummary["openingBalanceSource"] = opts.openingBalancePrinted !== null ? "printed" : "missing";

  if (openingEffective === null && rows.length > 0) {
    const first = rows[0]!;
    if (first.balance !== null) {
      openingEffective = round2(first.balance - (first.credit ?? 0) + (first.debit ?? 0));
      openingSource = "derived_row_1";
    }
  }

  let running: number | null = openingEffective;
  const updated: ExtractedBankTransaction[] = rows.map((row, idx) => {
    const debit = row.debit ?? 0;
    const credit = row.credit ?? 0;
    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);

    const reasons = row.reviewReasons.filter((r) => !r.startsWith("Running balance mismatch"));
    let expectedBalance: number | null = null;
    let balanceMismatch = false;

    if (running !== null) {
      expectedBalance = round2(running + credit - debit);
      if (row.balance !== null && idx > 0) {
        if (Math.abs(expectedBalance - row.balance) > tolerance) {
          balanceMismatch = true;
          sequenceBreakCount++;
          reasons.push(`Running balance mismatch: expected ${expectedBalance.toFixed(2)}, extracted ${row.balance.toFixed(2)}`);
        }
      } else if (row.balance !== null && idx === 0 && opts.openingBalancePrinted !== null) {
        if (Math.abs(expectedBalance - row.balance) > tolerance) {
          balanceMismatch = true;
          sequenceBreakCount++;
          reasons.push(`Opening + Row 1 mismatch: expected ${expectedBalance.toFixed(2)}, extracted ${row.balance.toFixed(2)}`);
        }
      }
      // Advance running balance using extracted row balance if available so downstream rows isolate the break
      running = row.balance !== null ? row.balance : expectedBalance;
    } else if (row.balance !== null) {
      running = row.balance;
    }

    if (row.balance === null) missingBalanceRows++;

    const uncertain = !row.reviewed && (reasons.length > 0 || !row.date || (row.debit === null && row.credit === null));
    if (uncertain || balanceMismatch) uncertainCount++;

    return {
      ...row,
      balanceMismatch,
      expectedBalance,
      reviewReasons: reasons,
      uncertain,
    };
  });

  const lastRowBalance = updated.length > 0 ? updated[updated.length - 1]!.balance : null;
  const targetClosing = opts.closingBalancePrinted ?? lastRowBalance;
  const expectedClosingBalance =
    openingEffective !== null ? round2(openingEffective + totalCredit - totalDebit) : null;
  const closingDifference =
    expectedClosingBalance !== null && targetClosing !== null
      ? round2(expectedClosingBalance - targetClosing)
      : null;

  const mathReconciles =
    updated.length > 0 &&
    openingEffective !== null &&
    targetClosing !== null &&
    closingDifference !== null &&
    Math.abs(closingDifference) <= tolerance &&
    sequenceBreakCount === 0;

  return {
    transactions: updated,
    summary: {
      transactionCount: updated.length,
      openingBalanceEffective: openingEffective,
      openingBalanceSource: openingSource,
      closingBalancePrinted: opts.closingBalancePrinted,
      lastRowBalance,
      expectedClosingBalance,
      closingDifference,
      totalDebit,
      totalCredit,
      mathReconciles,
      sequenceBreakCount,
      uncertainCount,
      missingBalanceRows,
    },
  };
}

function escapeCsvCell(val: string | number | null): string {
  if (val === null || val === undefined) return "";
  const s = String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Builds a UTF-8 CSV (with BOM) of extracted transactions ready for Excel / accounting software. */
export function buildBankStatementCsv(rows: ExtractedBankTransaction[]): string {
  const header = ["Date", "Value Date", "Narration / Particulars", "Cheque / Ref No", "Debit (INR)", "Credit (INR)", "Balance (INR)", "Source", "Status", "Review Notes"];
  const lines = [header.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    const status = r.balanceMismatch ? "Balance Mismatch" : r.uncertain ? "Needs Review" : r.reviewed ? "Reviewed" : "OK";
    lines.push(
      [
        r.date,
        r.valueDate,
        r.narration,
        r.refNo,
        r.debit !== null ? r.debit.toFixed(2) : "",
        r.credit !== null ? r.credit.toFixed(2) : "",
        r.balance !== null ? r.balance.toFixed(2) : "",
        r.source === "ocr" ? `OCR (${r.ocrConfidence ?? "?"}%)` : "PDF Text",
        status,
        r.reviewReasons.join("; "),
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n");
}

export const SAMPLE_BANK_STATEMENT_LINES: StatementInputLine[] = [
  { page: 1, text: "HDFC BANK LTD - STATEMENT OF ACCOUNT", source: "pdf_text" },
  { page: 1, text: "Account No: XXXX0048192045   Period: 01/04/2025 to 15/04/2025", source: "pdf_text" },
  { page: 1, text: "Opening Balance: 2,50,000.00 Cr", source: "pdf_text" },
  {
    page: 1,
    text: "Date Narration Chq./Ref.No. Withdrawal Deposit Closing Balance",
    source: "pdf_text",
    tokens: [
      { x: 40, text: "Date" },
      { x: 110, text: "Narration" },
      { x: 290, text: "Chq./Ref.No." },
      { x: 380, text: "Withdrawal" },
      { x: 455, text: "Deposit" },
      { x: 525, text: "Closing Balance" },
    ],
  },
  {
    page: 1,
    text: "02/04/2025 NEFT CR-AXIS0000123-BHARAT TRADERS UTR504029182 85,000.00 3,35,000.00",
    source: "pdf_text",
    tokens: [
      { x: 40, text: "02/04/2025" },
      { x: 110, text: "NEFT CR-AXIS0000123-BHARAT TRADERS" },
      { x: 290, text: "UTR504029182" },
      { x: 455, text: "85,000.00" },
      { x: 525, text: "3,35,000.00" },
    ],
  },
  {
    page: 1,
    text: "04/04/2025 CHQ PAID - OFFICE RENT APRIL CHQ004128 32,000.00 3,03,000.00",
    source: "pdf_text",
    tokens: [
      { x: 40, text: "04/04/2025" },
      { x: 110, text: "CHQ PAID - OFFICE RENT APRIL" },
      { x: 290, text: "CHQ004128" },
      { x: 380, text: "32,000.00" },
      { x: 525, text: "3,03,000.00" },
    ],
  },
  {
    page: 1,
    text: "07/04/2025 UPI/5098112233/CLOUD HOSTING INR 4,720.00 2,98,280.00",
    source: "pdf_text",
    tokens: [
      { x: 40, text: "07/04/2025" },
      { x: 110, text: "UPI/5098112233/CLOUD HOSTING INR" },
      { x: 290, text: "UPI5098112233" },
      { x: 380, text: "4,720.00" },
      { x: 525, text: "2,98,280.00" },
    ],
  },
  {
    page: 2,
    text: "Date Narration Chq./Ref.No. Withdrawal Deposit Closing Balance",
    source: "pdf_text",
    tokens: [
      { x: 40, text: "Date" },
      { x: 110, text: "Narration" },
      { x: 290, text: "Chq./Ref.No." },
      { x: 380, text: "Withdrawal" },
      { x: 455, text: "Deposit" },
      { x: 525, text: "Closing Balance" },
    ],
  },
  {
    page: 2,
    text: "10/04/2025 GST PMT-06 CHALLAN PAYMENT REF88776655 18,450.00 2,79,830.00",
    source: "pdf_text",
    tokens: [
      { x: 40, text: "10/04/2025" },
      { x: 110, text: "GST PMT-06 CHALLAN PAYMENT" },
      { x: 290, text: "REF88776655" },
      { x: 380, text: "18,450.00" },
      { x: 525, text: "2,79,830.00" },
    ],
  },
  {
    page: 2,
    text: "14/04/2025 IMPS/INWARD REMITTANCE CLIENT 45,000.00 3,24,830.00",
    source: "ocr",
    ocrConfidence: 64,
  },
  { page: 2, text: "Closing Balance: 3,24,830.00 Cr", source: "pdf_text" },
];
