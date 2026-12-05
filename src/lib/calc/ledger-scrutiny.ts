import { dateToIsoLocal, formatINR, parseIsoDate, parseNumber, round2 } from "./numbers";
import { normalizeFlexibleDate } from "./gst-reconciliation";

export type ScrutinyMode = "trial_balance" | "ledger_vouchers";
export type WeekendRule = "sat_sun" | "sunday_only";

export type ScrutinyFieldKey =
  | "accountName"
  | "groupName"
  | "date"
  | "voucherNo"
  | "voucherType"
  | "particulars"
  | "paymentMode"
  | "debit"
  | "credit"
  | "balance"
  | "drCr";

export type ScrutinyColumnMapping = Record<ScrutinyFieldKey, number>;

export interface ScrutinyThresholds {
  balanceTolerance: number;
  highValueThreshold: number;
  roundMinAmount: number;
  roundDivisor: number;
  sec40a3Threshold: number;
  weekendRule: WeekendRule;
}

export const DEFAULT_TB_THRESHOLDS: ScrutinyThresholds = {
  balanceTolerance: 1,
  highValueThreshold: 500_000,
  roundMinAmount: 50_000,
  roundDivisor: 5_000,
  sec40a3Threshold: 10_000,
  weekendRule: "sat_sun",
};

export const DEFAULT_LEDGER_THRESHOLDS: ScrutinyThresholds = {
  balanceTolerance: 1,
  highValueThreshold: 100_000,
  roundMinAmount: 10_000,
  roundDivisor: 1_000,
  sec40a3Threshold: 10_000,
  weekendRule: "sat_sun",
};

export type ExceptionRule =
  | "trial_balance_diff"
  | "negative_cash_bank"
  | "unusual_balance_sign"
  | "duplicate_account"
  | "duplicate_voucher"
  | "weekend_transaction"
  | "cash_40a3_screen"
  | "cash_269st_screen"
  | "round_figure"
  | "high_value"
  | "data_issue";

export type ExceptionSeverity = "High" | "Medium" | "Review";

export interface ScrutinyException {
  id: string;
  rowNum: number;
  rule: ExceptionRule;
  ruleLabel: string;
  severity: ExceptionSeverity;
  date: string;
  voucherNo: string;
  accountName: string;
  particulars: string;
  debit: number;
  credit: number;
  reason: string;
}

export interface ScrutinyRowNormalized {
  rowNum: number;
  accountName: string;
  groupName: string;
  dateIso: string | null;
  dateRaw: string;
  voucherNo: string;
  voucherType: string;
  particulars: string;
  paymentMode: string;
  debit: number;
  credit: number;
  netSigned: number; // +ve = Debit, -ve = Credit
  parseErrors: string[];
}

export interface ScrutinySummary {
  mode: ScrutinyMode;
  rowsScanned: number;
  totalDebit: number;
  totalCredit: number;
  difference: number;
  isBalanced: boolean;
  voucherChecksApplied: boolean;
  countsByRule: Record<ExceptionRule, number>;
  totalExceptions: number;
}

export interface ScrutinyResult {
  summary: ScrutinySummary;
  exceptions: ScrutinyException[];
  notes: string[];
}

export const SCRUTINY_FIELD_META: {
  key: ScrutinyFieldKey;
  label: string;
  modes: ScrutinyMode[];
}[] = [
  { key: "accountName", label: "Account / Party Ledger Name", modes: ["trial_balance", "ledger_vouchers"] },
  { key: "groupName", label: "Group / Category", modes: ["trial_balance", "ledger_vouchers"] },
  { key: "date", label: "Transaction Date", modes: ["ledger_vouchers"] },
  { key: "voucherNo", label: "Voucher / Document No", modes: ["ledger_vouchers"] },
  { key: "voucherType", label: "Voucher Type (Payment/Journal/Receipt)", modes: ["ledger_vouchers"] },
  { key: "particulars", label: "Particulars / Narration", modes: ["ledger_vouchers"] },
  { key: "paymentMode", label: "Payment Mode (Cash / Bank / NEFT)", modes: ["ledger_vouchers"] },
  { key: "debit", label: "Debit Amount", modes: ["trial_balance", "ledger_vouchers"] },
  { key: "credit", label: "Credit Amount", modes: ["trial_balance", "ledger_vouchers"] },
  { key: "balance", label: "Closing / Net Amount (if single column)", modes: ["trial_balance", "ledger_vouchers"] },
  { key: "drCr", label: "Dr / Cr Indicator (if single column)", modes: ["trial_balance", "ledger_vouchers"] },
];

const ALIASES: Record<ScrutinyFieldKey, string[]> = {
  accountName: ["accountname", "ledgername", "partyname", "account", "ledger", "head", "particulars"],
  groupName: ["groupname", "accountgroup", "primarygroup", "category", "group", "nature"],
  date: ["voucherdate", "txndate", "transactiondate", "postingdate", "date"],
  voucherNo: ["voucherno", "vouchernumber", "vchno", "docno", "documentno", "refno", "billno"],
  voucherType: ["vouchertype", "vchtype", "txntype", "entrytype", "type"],
  particulars: ["narration", "description", "remarks", "particulars", "memo"],
  paymentMode: ["paymentmode", "mode", "instrument", "cashbank", "settlementmode"],
  debit: ["debitamount", "debitamt", "closingdebit", "debit", "dr"],
  credit: ["creditamount", "creditamt", "closingcredit", "credit", "cr"],
  balance: ["closingbalance", "netbalance", "balance", "amount", "amt", "value"],
  drCr: ["drcr", "debitorcredit", "balancetype", "sign"],
};

function normHeader(v: unknown): string {
  return String(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function detectScrutinyHeaderRow(rows: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, 15);
  for (let i = 0; i < limit; i++) {
    const row = rows[i] ?? [];
    const normed = row.map(normHeader).filter(Boolean);
    if (normed.length < 2) continue;
    let score = 0;
    for (const key of Object.keys(ALIASES) as ScrutinyFieldKey[]) {
      const list = ALIASES[key];
      if (normed.some((cell) => list.some((a) => cell === a || (a.length >= 4 && cell.includes(a))))) {
        score += key === "accountName" || key === "debit" || key === "credit" || key === "date" ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function detectScrutinyColumns(headers: string[]): ScrutinyColumnMapping {
  const normed = headers.map(normHeader);
  const used = new Set<number>();

  const find = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = normed.findIndex((h, i) => !used.has(i) && h === a);
      if (idx !== -1) {
        used.add(idx);
        return idx;
      }
    }
    for (const a of aliases) {
      if (a.length < 4) continue;
      const idx = normed.findIndex((h, i) => !used.has(i) && h.includes(a));
      if (idx !== -1) {
        used.add(idx);
        return idx;
      }
    }
    return -1;
  };

  return {
    date: find(ALIASES.date),
    voucherNo: find(ALIASES.voucherNo),
    voucherType: find(ALIASES.voucherType),
    debit: find(ALIASES.debit),
    credit: find(ALIASES.credit),
    balance: find(ALIASES.balance),
    drCr: find(ALIASES.drCr),
    paymentMode: find(ALIASES.paymentMode),
    groupName: find(ALIASES.groupName),
    accountName: find(ALIASES.accountName),
    particulars: find(ALIASES.particulars),
  };
}

export function suggestScrutinyMode(mapping: ScrutinyColumnMapping): ScrutinyMode {
  if (mapping.date !== -1 || mapping.voucherNo !== -1 || mapping.voucherType !== -1) {
    return "ledger_vouchers";
  }
  return "trial_balance";
}

function isCashAccountText(text: string): boolean {
  const s = text.toLowerCase();
  if (/\bcash\s*credit\b|\bcc\s*a\/c\b|\boverdraft\b/.test(s)) return false;
  return /\bcash\b|\bpetty\s*cash\b|\bcash[\s-]*in[\s-]*hand\b/.test(s);
}

function isBankAccountText(text: string): boolean {
  const s = text.toLowerCase();
  return /\bbank\b|\bhdfc\b|\bicici\b|\bsbi\b|\baxis\b|\bkotak\b|\bcurrent\s*a\/?c\b|\bod\s*a\/?c\b|\bcc\s*a\/?c\b|\boverdraft\b/.test(s);
}

function isNonCashMode(text: string): boolean {
  const s = text.toLowerCase();
  return /\b(neft|rtgs|imps|upi|cheque|chq|dd|draft|card|netbanking|bank\s*transfer|ecs|nach)\b/.test(s);
}

function isReceiptOrIncomeVoucher(row: ScrutinyRowNormalized): boolean {
  const vch = row.voucherType.trim().toLowerCase();
  if (/\b(receipt|rcpt|sales)\b/.test(vch) && !/\b(payment|pmt|purchase|expense)\b/.test(vch)) return true;
  if (vch === "" && row.credit > 0 && row.debit === 0 && /\b(collection|received|receipt|sales)\b/i.test(row.particulars)) {
    return true;
  }
  return false;
}

function isCashTransaction(row: ScrutinyRowNormalized): boolean {
  const mode = row.paymentMode.trim().toLowerCase();
  const vch = row.voucherType.trim().toLowerCase();
  const combined = `${row.accountName} ${row.particulars} ${mode} ${vch}`.toLowerCase();
  if (isNonCashMode(mode) || (mode !== "" && !/\bcash\b/.test(mode))) return false;
  if (isNonCashMode(combined) && !/\bby\s*cash\b|\bcash\s*paid\b|\bpetty\s*cash\b|\bcash\s*collection\b|\bcash\s*received\b/.test(combined)) return false;

  return (
    /\bcash\b/.test(mode) ||
    /\bcash\s*(payment|paid|receipt|received|voucher|petty)\b/.test(vch) ||
    /\b(by\s*cash|to\s*cash|cash\s*paid|cash\s*collection|cash\s*received|petty\s*cash|cash\s*in\s*hand|cash\s*a\/?c)\b/.test(combined)
  );
}

function isCashPaymentTransaction(row: ScrutinyRowNormalized): boolean {
  if (isReceiptOrIncomeVoucher(row)) return false;
  return isCashTransaction(row);
}

function isCashReceiptTransaction(row: ScrutinyRowNormalized): boolean {
  if (!isReceiptOrIncomeVoucher(row)) return false;
  return isCashTransaction(row);
}

const ASSET_OR_EXPENSE_RE = /\b(asset|machinery|furniture|computer|vehicle|debtor|receivable|sundry\s*debtor|inventory|stock|prepaid|advance\s*to\s*supplier|salary|wages|rent\s*expense|electricity|travelling|printing|stationery|repairs|purchase|freight|commission\s*paid|interest\s*paid)\b/i;
const LIABILITY_OR_INCOME_RE = /\b(capital|reserve|surplus|creditor|payable|sundry\s*creditor|loan|borrowing|secured\s*loan|unsecured\s*loan|provision|duties\s*&\s*taxes|tds\s*payable|gst\s*payable|output\s*gst|sales|revenue|turnover|income|interest\s*received|commission\s*received)\b/i;
const SUSPENSE_RE = /\b(suspense|difference\s*in\s*opening|diff\.?\s*in\s*opening|unreconciled)\b/i;

function isRoundAmount(amt: number, minAmount: number, divisor: number): boolean {
  if (amt < minAmount || divisor <= 0) return false;
  const rem = Math.abs(amt % divisor);
  return rem < 1e-6 || Math.abs(rem - divisor) < 1e-6;
}

export function extractAndNormalizeScrutinyRows(
  rows: unknown[][],
  headerRowIdx: number,
  mapping: ScrutinyColumnMapping,
  mode: ScrutinyMode,
): ScrutinyRowNormalized[] {
  const out: ScrutinyRowNormalized[] = [];
  const strAt = (r: unknown[], idx: number): string => {
    if (idx < 0) return "";
    const v = r[idx];
    if (v instanceof Date) return dateToIsoLocal(v) ?? "";
    return v === null || v === undefined ? "" : String(v).trim();
  };

  for (let i = headerRowIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => c === null || c === undefined || String(c).trim() === "")) continue;

    const accountName = strAt(r, mapping.accountName);
    const particulars = strAt(r, mapping.particulars);
    const groupName = strAt(r, mapping.groupName);
    const voucherNo = strAt(r, mapping.voucherNo);
    const voucherType = strAt(r, mapping.voucherType);
    const paymentMode = strAt(r, mapping.paymentMode);
    const dateRaw = strAt(r, mapping.date);

    const leadText = `${accountName} ${particulars}`.trim().toLowerCase();
    if (
      leadText === "total" ||
      leadText.startsWith("total ") ||
      leadText.startsWith("total:") ||
      leadText.startsWith("sub total") ||
      leadText.startsWith("subtotal") ||
      leadText.startsWith("grand total") ||
      leadText === "closing balance"
    ) continue;

    const parseErrors: string[] = [];
    let dateIso: string | null = null;
    if (mode === "ledger_vouchers" && mapping.date >= 0) {
      if (!dateRaw) {
        parseErrors.push("Transaction date is blank.");
      } else {
        dateIso = normalizeFlexibleDate(r[mapping.date]);
        if (!dateIso) parseErrors.push(`Unrecognized date "${dateRaw}".`);
      }
    }

    let debit = 0;
    let credit = 0;

    if (mapping.debit >= 0 || mapping.credit >= 0) {
      const pDr = mapping.debit >= 0 ? parseNumber(r[mapping.debit]) : ({ kind: "blank" } as const);
      const pCr = mapping.credit >= 0 ? parseNumber(r[mapping.credit]) : ({ kind: "blank" } as const);
      if (pDr.kind === "invalid") parseErrors.push(`Invalid Debit value "${String(r[mapping.debit])}".`);
      else if (pDr.kind === "ok") debit = round2(pDr.value);

      if (pCr.kind === "invalid") parseErrors.push(`Invalid Credit value "${String(r[mapping.credit])}".`);
      else if (pCr.kind === "ok") credit = round2(pCr.value);

      // Handle negative numbers entered inside Debit or Credit columns
      if (debit < 0) {
        credit = round2(credit + Math.abs(debit));
        debit = 0;
      }
      if (credit < 0) {
        debit = round2(debit + Math.abs(credit));
        credit = 0;
      }
    } else if (mapping.balance >= 0) {
      const pBal = parseNumber(r[mapping.balance]);
      if (pBal.kind === "invalid") {
        parseErrors.push(`Invalid Amount/Balance "${String(r[mapping.balance])}".`);
      } else if (pBal.kind === "ok") {
        const ind = strAt(r, mapping.drCr).toLowerCase();
        if (ind.startsWith("c")) {
          credit = round2(Math.abs(pBal.value));
        } else if (ind.startsWith("d")) {
          debit = round2(Math.abs(pBal.value));
        } else if (pBal.value < 0) {
          credit = round2(Math.abs(pBal.value));
        } else {
          debit = round2(pBal.value);
        }
      }
    }

    const netSigned = round2(debit - credit);

    out.push({
      rowNum: i + 1,
      accountName,
      groupName,
      dateIso,
      dateRaw,
      voucherNo,
      voucherType,
      particulars,
      paymentMode,
      debit,
      credit,
      netSigned,
      parseErrors,
    });
  }
  return out;
}

export function runLedgerScrutiny(
  rows: ScrutinyRowNormalized[],
  mode: ScrutinyMode,
  thresholds: ScrutinyThresholds,
): ScrutinyResult {
  const exceptions: ScrutinyException[] = [];
  let seq = 1;
  const addEx = (ex: Omit<ScrutinyException, "id">) => {
    exceptions.push({ id: `EX-${seq++}`, ...ex });
  };

  let totalDebit = 0;
  let totalCredit = 0;
  for (const r of rows) {
    totalDebit = round2(totalDebit + r.debit);
    totalCredit = round2(totalCredit + r.credit);
  }
  const difference = round2(totalDebit - totalCredit);
  const tol = Math.max(0, thresholds.balanceTolerance);
  const isBalanced = Math.abs(difference) <= tol;

  if (!isBalanced && mode === "trial_balance") {
    addEx({
      rowNum: 0,
      rule: "trial_balance_diff",
      ruleLabel: "Trial Balance Out of Balance",
      severity: "High",
      date: "",
      voucherNo: "",
      accountName: "Trial Balance Total",
      particulars: `Total Debit ₹${formatINR(totalDebit)} vs Total Credit ₹${formatINR(totalCredit)}`,
      debit: totalDebit,
      credit: totalCredit,
      reason: `Total Debits and Credits differ by ₹${formatINR(Math.abs(difference))} (exceeds tolerance of ₹${formatINR(tol)}). Check for missing ledgers, wrong column signs, or Suspense/Opening difference.`,
    });
  }

  const seenAccounts = new Map<string, number>();
  const voucherGroups = new Map<string, ScrutinyRowNormalized[]>();
  const sameDayCashPayments = new Map<string, { total: number; rows: ScrutinyRowNormalized[] }>();

  for (const r of rows) {
    for (const err of r.parseErrors) {
      addEx({
        rowNum: r.rowNum,
        rule: "data_issue",
        ruleLabel: "Data / Format Issue",
        severity: "Medium",
        date: r.dateIso ?? r.dateRaw,
        voucherNo: r.voucherNo,
        accountName: r.accountName,
        particulars: r.particulars,
        debit: r.debit,
        credit: r.credit,
        reason: err,
      });
    }

    const combinedName = `${r.accountName} ${r.groupName}`.trim();
    const absAmt = round2(Math.max(r.debit, r.credit));

    if (mode === "trial_balance") {
      // Duplicate ledger account names
      const accKey = r.accountName.trim().toLowerCase();
      if (accKey) {
        const prevRow = seenAccounts.get(accKey);
        if (prevRow !== undefined) {
          addEx({
            rowNum: r.rowNum,
            rule: "duplicate_account",
            ruleLabel: "Duplicate Account in Trial Balance",
            severity: "Medium",
            date: "",
            voucherNo: "",
            accountName: r.accountName,
            particulars: r.groupName,
            debit: r.debit,
            credit: r.credit,
            reason: `Account "${r.accountName}" appears multiple times (first seen on row ${prevRow}). Verify whether balances are duplicated or split across groups.`,
          });
        } else {
          seenAccounts.set(accKey, r.rowNum);
        }
      }

      // Negative Cash & Bank balances (Credit closing balance on Cash / Bank)
      if (r.netSigned < 0) {
        if (isCashAccountText(combinedName)) {
          addEx({
            rowNum: r.rowNum,
            rule: "negative_cash_bank",
            ruleLabel: "Negative Cash Balance",
            severity: "High",
            date: "",
            voucherNo: "",
            accountName: r.accountName,
            particulars: r.groupName,
            debit: r.debit,
            credit: r.credit,
            reason: `Cash ledger shows a credit (negative) balance of ₹${formatINR(Math.abs(r.netSigned))}. Cash-in-hand cannot normally be negative — review for unrecorded receipts or posting date errors.`,
          });
        } else if (isBankAccountText(combinedName)) {
          addEx({
            rowNum: r.rowNum,
            rule: "negative_cash_bank",
            ruleLabel: "Credit / Overdrawn Bank Balance",
            severity: "Medium",
            date: "",
            voucherNo: "",
            accountName: r.accountName,
            particulars: r.groupName,
            debit: r.debit,
            credit: r.credit,
            reason: `Bank ledger shows a credit balance of ₹${formatINR(Math.abs(r.netSigned))}. Confirm whether this is an authorised Bank Overdraft/CC facility or an unpresented-cheque / BRS timing difference.`,
          });
        }
      }

      // Suspense / Unreconciled or Unusual Dr/Cr Balances
      if (SUSPENSE_RE.test(combinedName) && Math.abs(r.netSigned) > 0) {
        addEx({
          rowNum: r.rowNum,
          rule: "unusual_balance_sign",
          ruleLabel: "Non-Zero Suspense / Difference Account",
          severity: "High",
          date: "",
          voucherNo: "",
          accountName: r.accountName,
          particulars: r.groupName,
          debit: r.debit,
          credit: r.credit,
          reason: `Suspense or difference account carries an unresolved balance of ₹${formatINR(Math.abs(r.netSigned))}. Clear or investigate prior to financial statement finalisation.`,
        });
      } else if (r.netSigned < 0 && ASSET_OR_EXPENSE_RE.test(combinedName) && !LIABILITY_OR_INCOME_RE.test(combinedName)) {
        addEx({
          rowNum: r.rowNum,
          rule: "unusual_balance_sign",
          ruleLabel: "Unusual Credit Balance in Asset / Expense",
          severity: "Medium",
          date: "",
          voucherNo: "",
          accountName: r.accountName,
          particulars: r.groupName,
          debit: r.debit,
          credit: r.credit,
          reason: `Account appears to be an asset or expense head (${r.accountName}) but carries a credit balance of ₹${formatINR(Math.abs(r.netSigned))}. Verify for excess provisions, credit notes, or misclassified advances.`,
        });
      } else if (r.netSigned > 0 && LIABILITY_OR_INCOME_RE.test(combinedName) && !ASSET_OR_EXPENSE_RE.test(combinedName)) {
        addEx({
          rowNum: r.rowNum,
          rule: "unusual_balance_sign",
          ruleLabel: "Unusual Debit Balance in Liability / Income",
          severity: "Medium",
          date: "",
          voucherNo: "",
          accountName: r.accountName,
          particulars: r.groupName,
          debit: r.debit,
          credit: r.credit,
          reason: `Account appears to be a liability, capital, or income head (${r.accountName}) but carries a debit balance of ₹${formatINR(r.netSigned)}. Verify for debit-balance creditors/advances or reversals.`,
        });
      }
    }

    // Ledger / Voucher-only checks
    if (mode === "ledger_vouchers") {
      // Duplicate voucher tracking
      if (r.voucherNo.trim() !== "") {
        const vKey = `${r.voucherType.trim().toUpperCase()}::${r.voucherNo.trim().toUpperCase()}`;
        const list = voucherGroups.get(vKey);
        if (list) list.push(r);
        else voucherGroups.set(vKey, [r]);
      }

      // Weekend transaction check (using UTC day number from YYYY-MM-DD)
      if (r.dateIso) {
        const dayNum = parseIsoDate(r.dateIso);
        if (dayNum !== null) {
          const dow = new Date(dayNum * 86_400_000).getUTCDay(); // 0 = Sun, 6 = Sat
          const isSunday = dow === 0;
          const isSaturday = dow === 6;
          if (isSunday || (thresholds.weekendRule === "sat_sun" && isSaturday)) {
            const dayName = isSunday ? "Sunday" : "Saturday";
            addEx({
              rowNum: r.rowNum,
              rule: "weekend_transaction",
              ruleLabel: "Weekend-Dated Transaction",
              severity: "Review",
              date: r.dateIso,
              voucherNo: r.voucherNo,
              accountName: r.accountName,
              particulars: r.particulars,
              debit: r.debit,
              credit: r.credit,
              reason: `Transaction dated ${r.dateIso} falls on a ${dayName}. Verify authorization and supporting evidence for non-working-day entry.`,
            });
          }
        }
      }

      // High-value cash payment & Section 40A(3) screening (payments/expenditure only)
      if (isCashPaymentTransaction(r) && absAmt > 0) {
        const outflowAmt = r.debit > 0 ? r.debit : r.credit;
        if (outflowAmt > thresholds.sec40a3Threshold) {
          addEx({
            rowNum: r.rowNum,
            rule: "cash_40a3_screen",
            ruleLabel: "Potential Sec 40A(3) Cash Payment Screen",
            severity: "High",
            date: r.dateIso ?? r.dateRaw,
            voucherNo: r.voucherNo,
            accountName: r.accountName,
            particulars: r.particulars,
            debit: r.debit,
            credit: r.credit,
            reason: `Cash payment of ₹${formatINR(outflowAmt)} exceeds the configured threshold of ₹${formatINR(thresholds.sec40a3Threshold)}. Potential exception for audit review (verify revenue expenditure u/s 40A(3), Rule 6DD exceptions, or ₹35,000 goods-carriage limit).`,
          });
        }
        // Track same-day aggregate per party/account
        if (r.dateIso && r.accountName.trim()) {
          const aggKey = `${r.dateIso}::${r.accountName.trim().toLowerCase()}`;
          const cur = sameDayCashPayments.get(aggKey);
          if (cur) {
            cur.total = round2(cur.total + outflowAmt);
            cur.rows.push(r);
          } else {
            sameDayCashPayments.set(aggKey, { total: outflowAmt, rows: [r] });
          }
        }
      } else if (isCashReceiptTransaction(r) && absAmt >= 200_000) {
        addEx({
          rowNum: r.rowNum,
          rule: "cash_269st_screen",
          ruleLabel: "Potential Sec 269ST Cash Receipt Screen",
          severity: "High",
          date: r.dateIso ?? r.dateRaw,
          voucherNo: r.voucherNo,
          accountName: r.accountName,
          particulars: r.particulars,
          debit: r.debit,
          credit: r.credit,
          reason: `Cash receipt of ₹${formatINR(absAmt)} meets or exceeds ₹2,00,000. Potential exception for audit review under Section 269ST.`,
        });
      }

      // Negative balance indicator inside cash/bank ledger line (e.g., cash closing column negative or explicit negative cash)
      if (isCashAccountText(combinedName) && r.credit > 0 && r.debit === 0 && r.particulars.toLowerCase().includes("negative")) {
        addEx({
          rowNum: r.rowNum,
          rule: "negative_cash_bank",
          ruleLabel: "Cash Balance Review",
          severity: "High",
          date: r.dateIso ?? r.dateRaw,
          voucherNo: r.voucherNo,
          accountName: r.accountName,
          particulars: r.particulars,
          debit: r.debit,
          credit: r.credit,
          reason: `Cash entry flagged for balance verification.`,
        });
      }
    }

    // Round-figure check (Both modes)
    if (isRoundAmount(absAmt, thresholds.roundMinAmount, thresholds.roundDivisor)) {
      addEx({
        rowNum: r.rowNum,
        rule: "round_figure",
        ruleLabel: "Unusual Round-Figure Amount",
        severity: "Review",
        date: r.dateIso ?? r.dateRaw,
        voucherNo: r.voucherNo,
        accountName: r.accountName,
        particulars: r.particulars,
        debit: r.debit,
        credit: r.credit,
        reason: `Amount ₹${formatINR(absAmt)} is an exact multiple of ₹${formatINR(thresholds.roundDivisor, 0)} (and ≥ ₹${formatINR(thresholds.roundMinAmount, 0)}). Round figures can indicate estimates, ad-hoc provisions, or round-sum transfers needing voucher verification.`,
      });
    }

    // High-value threshold check (Both modes)
    if (absAmt >= thresholds.highValueThreshold && thresholds.highValueThreshold > 0) {
      addEx({
        rowNum: r.rowNum,
        rule: "high_value",
        ruleLabel: "High-Value Exception",
        severity: "Review",
        date: r.dateIso ?? r.dateRaw,
        voucherNo: r.voucherNo,
        accountName: r.accountName,
        particulars: r.particulars,
        debit: r.debit,
        credit: r.credit,
        reason: `Amount ₹${formatINR(absAmt)} meets or exceeds the configured high-value audit threshold of ₹${formatINR(thresholds.highValueThreshold, 0)}. Select for substantive vouching/confirmation.`,
      });
    }
  }

  // Post-pass: Duplicate voucher numbers (Ledger mode)
  if (mode === "ledger_vouchers") {
    for (const [, list] of voucherGroups.entries()) {
      if (list.length <= 1) continue;
      const distinctDates = new Set(list.map((x) => x.dateIso ?? x.dateRaw)).size;
      const lineKeys = new Set(list.map((x) => `${x.accountName.toLowerCase()}::${x.debit}::${x.credit}`));
      const hasExactDupLines = lineKeys.size < list.length;

      for (const item of list) {
        const detail = hasExactDupLines
          ? "Identical ledger/amount lines share this voucher number — high likelihood of duplicate posting."
          : distinctDates > 1
            ? "Same voucher number appears across different dates — verify numbering sequence."
            : "Multiple rows share this voucher number on the same date (verify whether multi-leg journal entry or duplicate voucher).";

        addEx({
          rowNum: item.rowNum,
          rule: "duplicate_voucher",
          ruleLabel: "Duplicate Voucher Number",
          severity: hasExactDupLines || distinctDates > 1 ? "High" : "Review",
          date: item.dateIso ?? item.dateRaw,
          voucherNo: item.voucherNo,
          accountName: item.accountName,
          particulars: item.particulars,
          debit: item.debit,
          credit: item.credit,
          reason: `Voucher "${item.voucherNo}" appears ${list.length} times. ${detail}`,
        });
      }
    }

    // Post-pass: Same-day aggregate cash payments exceeding Sec 40A(3) threshold (where individual entries were <= threshold)
    for (const [, grp] of sameDayCashPayments.entries()) {
      if (grp.rows.length > 1 && grp.total > thresholds.sec40a3Threshold) {
        const allIndividualBelow = grp.rows.every((x) => Math.max(x.debit, x.credit) <= thresholds.sec40a3Threshold);
        if (allIndividualBelow) {
          const first = grp.rows[0]!;
          addEx({
            rowNum: first.rowNum,
            rule: "cash_40a3_screen",
            ruleLabel: "Same-Day Aggregate Cash Payment (40A(3) Screen)",
            severity: "High",
            date: first.dateIso ?? first.dateRaw,
            voucherNo: grp.rows.map((x) => x.voucherNo).filter(Boolean).join(", "),
            accountName: first.accountName,
            particulars: `${grp.rows.length} split cash entries on same day`,
            debit: grp.total,
            credit: 0,
            reason: `Aggregate cash-indicated entries to "${first.accountName}" on ${first.dateIso} total ₹${formatINR(grp.total)} across ${grp.rows.length} rows, exceeding ₹${formatINR(thresholds.sec40a3Threshold)}. Potential split-payment exception requiring review u/s 40A(3).`,
          });
        }
      }
    }
  }

  const countsByRule: Record<ExceptionRule, number> = {
    trial_balance_diff: 0,
    negative_cash_bank: 0,
    unusual_balance_sign: 0,
    duplicate_account: 0,
    duplicate_voucher: 0,
    weekend_transaction: 0,
    cash_40a3_screen: 0,
    cash_269st_screen: 0,
    round_figure: 0,
    high_value: 0,
    data_issue: 0,
  };
  for (const ex of exceptions) countsByRule[ex.rule] += 1;

  const notes: string[] = [];
  if (mode === "trial_balance") {
    notes.push("Trial Balance mode: Voucher-level checks (duplicate voucher numbers, weekend dates, and Section 40A(3) cash payment screening) are not run because a Trial Balance summarizes closing balances rather than individual transactions.");
  } else {
    notes.push("Ledger / Voucher mode: A single-party ledger extract will naturally show a Debit/Credit difference equal to closing balance, whereas a complete Day Book / Journal Register should balance.");
  }
  notes.push("All flags indicate potential exceptions for professional audit review — they are not confirmed legal or tax violations.");

  return {
    summary: {
      mode,
      rowsScanned: rows.length,
      totalDebit,
      totalCredit,
      difference,
      isBalanced,
      voucherChecksApplied: mode === "ledger_vouchers",
      countsByRule,
      totalExceptions: exceptions.length,
    },
    exceptions,
    notes,
  };
}

export const SAMPLE_TB_ROWS: (string | number)[][] = [
  ["Account Name", "Group", "Debit", "Credit"],
  ["Cash in Hand", "Cash-in-Hand", 0, 12500],
  ["HDFC Bank Current A/c", "Bank Accounts", 0, 145000],
  ["Sundry Debtors - Trade", "Current Assets", 650000, 0],
  ["Office Equipment", "Fixed Assets", 240000, 0],
  ["Suspense Account", "Current Liabilities", 0, 35000],
  ["Sundry Creditors", "Current Liabilities", 0, 380000],
  ["Sales Revenue", "Direct Incomes", 0, 1200000],
  ["Rent Expense", "Indirect Expenses", 150000, 0],
  ["Purchases", "Direct Expenses", 720000, 0],
  ["Capital Account", "Capital Account", 10000, 0],
];

export const SAMPLE_LEDGER_ROWS: (string | number)[][] = [
  ["Date", "Voucher No", "Voucher Type", "Account Name", "Particulars", "Payment Mode", "Debit", "Credit"],
  ["2024-05-05", "PMT-101", "Payment", "Ramesh Transport", "By Cash freight charges paid", "Cash", 18500, 0],
  ["2024-05-08", "PMT-102", "Payment", "Office Stationery Mart", "By Cash printing & paper", "Cash", 6000, 0],
  ["2024-05-08", "PMT-103", "Payment", "Office Stationery Mart", "By Cash toner & folders", "Cash", 5500, 0],
  ["2024-05-12", "JV-204", "Journal", "Consultant Fees", "Provision for audit advisory", "Journal", 50000, 0],
  ["2024-05-15", "PMT-104", "Payment", "Apex Machineries Ltd", "Machinery advance via NEFT", "NEFT", 250000, 0],
  ["2024-05-15", "PMT-104", "Payment", "Apex Machineries Ltd", "Machinery advance via NEFT", "NEFT", 250000, 0],
  ["2024-05-19", "REC-088", "Receipt", "Alpha Traders", "Sunday cash collection", "Cash", 0, 25000],
];
