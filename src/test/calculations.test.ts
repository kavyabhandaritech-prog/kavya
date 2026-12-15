import { describe, expect, it } from "vitest";
import { dateToIsoLocal, parseIsoDate, parseNumber } from "@/lib/calc/numbers";
import {
  computeRatio,
  EMPTY_INPUTS,
  RATIOS,
  SAMPLE_INPUTS,
  validateRatioInputs,
} from "@/lib/calc/ratios";
import {
  computeInterest,
  daysOfDelay,
  defaultDueDate,
  getGstFyMeta,
  GST_RETURN_SCHEMES,
  periodsForFY,
  validateEntry,
} from "@/lib/calc/gst-interest";
import { cleanGrid, DEFAULT_OPTIONS } from "@/lib/calc/excel-clean";
import {
  computeIncomeTax,
  EMPTY_TAX_FIELDS,
  getTaxPeriodMeta,
  validateTaxFields,
} from "@/lib/calc/income-tax";
import {
  computeLateFee234E,
  computeTdsInterest,
  countTdsMonths,
  defaultReturnDueDate,
  defaultTdsDueDate,
  validateTdsEntry,
} from "@/lib/calc/tds-interest";
import {
  computeGstinChecksum,
  normalizeInvoiceDate,
  normalizePosState,
  parseTolerance,
  validateGstin,
  validateInvoiceBatch,
  validateInvoiceRow,
} from "@/lib/calc/gst-validator";
import {
  detectHeaderRowIndex,
  detectReconColumns,
  extractRecordsFromRows,
  isGstr2bTransactionSheet,
  normalizeFlexibleDate,
  reconcileGstr2b,
  SAMPLE_GSTR2B_ROWS,
  SAMPLE_PURCHASE_ROWS,
} from "@/lib/calc/gst-reconciliation";
import {
  DEFAULT_LEDGER_THRESHOLDS,
  DEFAULT_TB_THRESHOLDS,
  detectScrutinyColumns,
  extractAndNormalizeScrutinyRows,
  runLedgerScrutiny,
  SAMPLE_LEDGER_ROWS,
  SAMPLE_TB_ROWS,
  suggestScrutinyMode,
} from "@/lib/calc/ledger-scrutiny";
import {
  buildBankStatementCsv,
  normalizeBankDate,
  parseBankStatementLines,
  reconcileBankTransactions,
  SAMPLE_BANK_STATEMENT_LINES,
} from "@/lib/calc/bank-statement";
import {
  buildFixedSplitRanges,
  compressPdfLossless,
  createSampleBankStatementPdf,
  createSampleMultiPagePdf,
  evaluateCompressionResult,
  loadPdfSafely,
  mergePdfBuffers,
  parsePageRanges,
  reorderAndRotatePdf,
  splitOrExtractPdf,
} from "@/lib/calc/pdf-tools";
import { buildWorkbook } from "@/lib/xlsx-export";
import {
  buildReportSheets,
  cellToNumber,
  DEFAULT_CONFIG,
  findSheet,
  findValue,
  normalizeLabel,
  reportFileName,
  runFinanceChecks,
  summarizeChecks,
  type Grid,
  type WorkbookGrids,
} from "@/lib/calc/finance-checker";
import { buildStyledWorkbookBytes } from "@/lib/xlsx-styled";
import {
  computeImagePlacement,
  imagesToPdf,
  PDF_MARGIN_PRESETS,
  sanitizePdfFileName,
} from "@/lib/calc/pdf-tools";
import { pdfImageMaxSide } from "@/lib/calc/image-tools";
import { PDFDocument } from "pdf-lib";
import {
  buildSchedule3Sheets,
  reportingDates,
  classifyAsset,
  classifyLiability,
  convertToSchedule3,
  headTotal,
  sectionTotal,
} from "@/lib/calc/schedule3";

const r = (id: string) => RATIOS.find((x) => x.id === id)!;

describe("number parsing", () => {
  it("handles Indian grouping, ₹ and brackets", () => {
    expect(parseNumber("1,00,000")).toEqual({ kind: "ok", value: 100000 });
    expect(parseNumber("₹ 2,500.50")).toEqual({ kind: "ok", value: 2500.5 });
    expect(parseNumber("(500)")).toEqual({ kind: "ok", value: -500 });
    expect(parseNumber("0")).toEqual({ kind: "ok", value: 0 });
  });
  it("treats blanks as blank and junk as invalid", () => {
    expect(parseNumber("   ").kind).toBe("blank");
    expect(parseNumber("12abc").kind).toBe("invalid");
    expect(parseNumber("--5").kind).toBe("invalid");
  });
});

describe("dates", () => {
  it("rejects impossible dates", () => {
    expect(parseIsoDate("2024-02-30")).toBeNull();
    expect(parseIsoDate("2023-02-29")).toBeNull();
    expect(parseIsoDate("2024-13-01")).toBeNull();
    expect(parseIsoDate("20-05-2024")).toBeNull();
    expect(parseIsoDate("")).toBeNull();
    expect(parseIsoDate("2024-02-29")).not.toBeNull();
  });
  it("formats local Date objects without UTC day-shift", () => {
    expect(dateToIsoLocal(new Date(2024, 4, 12, 0, 0, 0))).toBe("2024-05-12");
    expect(dateToIsoLocal(new Date("invalid"))).toBeNull();
  });
});

describe("financial ratios", () => {
  const { values } = validateRatioInputs(SAMPLE_INPUTS);
  it("computes sample ratios correctly", () => {
    const v = (id: string) => {
      const res = computeRatio(r(id), values);
      return res.status === "ok" ? res.value : NaN;
    };
    expect(v("current")).toBeCloseTo(1.7);
    expect(v("quick")).toBeCloseTo(1.1);
    expect(v("cash")).toBeCloseTo(0.3);
    expect(v("de")).toBeCloseTo(0.5454545);
    expect(v("icr")).toBeCloseTo(7);
    expect(v("gpm")).toBeCloseTo(30);
    expect(v("npm")).toBeCloseTo(8);
    expect(v("roe")).toBeCloseTo(21.818181);
    expect(v("it")).toBeCloseTo(7);
    expect(v("idays")).toBeCloseTo(52.142857);
    expect(v("dso")).toBeCloseTo(30.416666);
  });
  it("zero denominator is not calculable, not Infinity", () => {
    const { values: z } = validateRatioInputs({
      ...SAMPLE_INPUTS,
      currentLiabilities: "0",
      financeCost: "0",
    });
    expect(computeRatio(r("current"), z).status).toBe("undefined");
    expect(computeRatio(r("icr"), z).status).toBe("undefined");
  });
  it("blank fields mark ratio as missing", () => {
    const { values: b } = validateRatioInputs(EMPTY_INPUTS);
    expect(computeRatio(r("current"), b).status).toBe("missing");
  });
  it("rejects negative assets but allows a loss", () => {
    const res = validateRatioInputs({ ...SAMPLE_INPUTS, currentAssets: "-5", pat: "-100" });
    expect(res.errors.currentAssets).toBeDefined();
    expect(res.errors.pat).toBeUndefined();
    expect(res.values.pat).toBe(-100);
  });
  it("negative equity flags ROE and D/E as not meaningful", () => {
    const { values: n } = validateRatioInputs({ ...SAMPLE_INPUTS, equity: "-100000" });
    expect(computeRatio(r("roe"), n).status).toBe("not-meaningful");
    expect(computeRatio(r("de"), n).status).toBe("not-meaningful");
  });
  it("invalid text is an error", () => {
    expect(validateRatioInputs({ ...SAMPLE_INPUTS, revenue: "abc" }).errors.revenue).toBeDefined();
  });
});

describe("GST interest", () => {
  it("builds FY periods Apr–Mar", () => {
    const p = periodsForFY(2024);
    expect(p[0]).toBe("2024-04");
    expect(p[11]).toBe("2025-03");
  });
  it("default due date is the chosen day of the next month, rolling over the year", () => {
    expect(defaultDueDate("2024-04", 20)).toBe("2024-05-20");
    expect(defaultDueDate("2024-12", 20)).toBe("2025-01-20");
    expect(defaultDueDate("2024-01", 31)).toBe("2024-02-29");
  });
  it("counts days from day after due date to payment date inclusive", () => {
    expect(daysOfDelay("2024-05-20", "2024-05-21")).toBe(1);
    expect(daysOfDelay("2024-05-20", "2024-05-20")).toBe(0);
    expect(daysOfDelay("2024-05-20", "2024-05-10")).toBe(0);
    expect(daysOfDelay("2024-02-20", "2024-03-20")).toBe(29); // leap year Feb
    expect(daysOfDelay("2024-05-20", "2025-05-20")).toBe(365);
  });
  it("computes interest = amount × rate × days / basis", () => {
    const w = computeInterest(
      {
        id: "1",
        period: "2024-04",
        type: "delayed",
        amount: 100000,
        startDate: "2024-05-20",
        endDate: "2024-06-19",
        startSource: "schedule",
      },
      { ratePayment: 18, rateItc: 24, dayBasis: 365 },
    );
    expect(w.days).toBe(30);
    expect(w.interest).toBeCloseTo(1479.45, 2);
    const itc = computeInterest(
      { ...w.entry, type: "itc" },
      { ratePayment: 18, rateItc: 24, dayBasis: 365 },
    );
    expect(itc.interest).toBeCloseTo(1972.6, 2);
  });
  it("validates zero, negative, blank and invalid inputs", () => {
    expect(
      validateEntry({ amount: "0", endDate: "2024-06-01", startDate: "2024-05-20" }).errors.amount,
    ).toBeDefined();
    expect(
      validateEntry({ amount: "-10", endDate: "2024-06-01", startDate: "2024-05-20" }).errors
        .amount,
    ).toBeDefined();
    expect(
      validateEntry({ amount: "", endDate: "2024-06-01", startDate: "2024-05-20" }).errors.amount,
    ).toBeDefined();
    expect(
      validateEntry({ amount: "100", endDate: "2024-02-30", startDate: "2024-01-20" }).errors
        .endDate,
    ).toBeDefined();
    expect(
      validateEntry({ amount: "100", endDate: "2024-05-01", startDate: "2024-05-20" }).errors
        .endDate,
    ).toBeDefined();
    expect(
      validateEntry({ amount: "1,000", endDate: "2024-06-01", startDate: "2024-05-20" }).amount,
    ).toBe(1000);
    expect(
      validateEntry({ amount: "Rs. 2,500", endDate: "2024-06-01", startDate: "2024-05-20" }).amount,
    ).toBe(2500);
    expect(
      validateEntry({ amount: "(500)", endDate: "2024-06-01", startDate: "2024-05-20" }).errors
        .amount,
    ).toBeDefined();
  });
});

describe("Excel cleaner", () => {
  const grid = [
    ["name ", "amount", "", "amount"],
    ["  Ravi  Kumar ", "₹1,200", null, "(50)"],
    [null, "", "", null],
    ["ravi kumar", "1200", null, "-50"],
    ["Asha", "001234", null, 0],
  ];
  it("cleans and reports before/after counts", () => {
    const { grid: out, stats } = cleanGrid(grid, DEFAULT_OPTIONS);
    expect(stats.before.dataRows).toBe(4);
    expect(stats.emptyRowsRemoved).toBe(1);
    expect(stats.emptyColsRemoved).toBe(1);
    expect(stats.duplicatesRemoved).toBe(1);
    expect(stats.after.dataRows).toBe(2);
    expect(out[0]).toEqual(["Name", "Amount", "Amount (2)"]);
    expect(out[1]).toEqual(["Ravi Kumar", 1200, -50]);
    expect(out[2]).toEqual(["Asha", "001234", 0]); // leading zero kept, real zero kept
  });
  it("does nothing destructive with all options off", () => {
    const off = {
      trim: false,
      removeEmptyRows: false,
      removeEmptyCols: false,
      removeDuplicates: false,
      convertNumbers: false,
      tidyHeaders: false,
    };
    expect(cleanGrid(grid, off).stats.after.dataRows).toBe(4);
  });
});

describe("Income Tax Old vs New Regime", () => {
  it("applies 87A rebate to make FY 2025-26 New Regime zero up to ₹12.75L salaried", () => {
    const res = computeIncomeTax({
      fy: "2025-26",
      ageGroup: "below60",
      salaried: true,
      salaryIncome: 1_275_000,
      otherIncome: 0,
      hraExemption: 0,
      sec80C: 0,
      sec80CCD1B: 0,
      sec80CCD2: 0,
      sec80D: 0,
      sec24b: 0,
      otherDeductions: 0,
    });
    expect(res.newRegime.taxableIncome).toBe(1_200_000);
    expect(res.newRegime.totalTax).toBe(0);
    expect(res.recommended).toBe("new");
  });

  it("applies marginal relief just above ₹12L taxable income in FY 2025-26 New Regime", () => {
    const res = computeIncomeTax({
      fy: "2025-26",
      ageGroup: "below60",
      salaried: false,
      salaryIncome: 0,
      otherIncome: 1_210_000,
      hraExemption: 0,
      sec80C: 0,
      sec80CCD1B: 0,
      sec80CCD2: 0,
      sec80D: 0,
      sec24b: 0,
      otherDeductions: 0,
    });
    expect(res.newRegime.taxAfterRebate).toBe(10_000);
    expect(res.newRegime.totalTax).toBe(10_400);
  });

  it("rejects negative inputs in validation", () => {
    const v = validateTaxFields({ ...EMPTY_TAX_FIELDS, salaryIncome: "-500" });
    expect(v.errors.salaryIncome).toBeDefined();
  });

  it("supports Tax Year 2026-27 under Income-tax Act, 2025 without AY 2027-28 label", () => {
    const meta = getTaxPeriodMeta("2026-27");
    expect(meta.actName).toBe("Income-tax Act, 2025");
    expect(meta.periodLabel).toBe("Tax Year 2026-27");
    expect(meta.periodLabel).not.toContain("AY");
    expect(meta.stdDeductionSection).toBe("Sec 19");
    expect(meta.rebateSection).toBe("Sec 156");

    const res = computeIncomeTax({
      fy: "2026-27",
      ageGroup: "below60",
      salaried: true,
      salaryIncome: 1_275_000,
      otherIncome: 0,
      hraExemption: 0,
      sec80C: 0,
      sec80CCD1B: 0,
      sec80CCD2: 0,
      sec80D: 0,
      sec24b: 0,
      otherDeductions: 0,
    });
    expect(res.meta.actName).toBe("Income-tax Act, 2025");
    expect(res.newRegime.standardDeduction).toBe(75_000);
    expect(res.newRegime.taxableIncome).toBe(1_200_000);
    expect(res.newRegime.rebate87A).toBe(60_000);
    expect(res.newRegime.totalTax).toBe(0);
  });
});

describe("TDS Interest & Section 234E Late Fee", () => {
  it("computes default due dates including March 30 April rule", () => {
    expect(defaultTdsDueDate("2024-05-15")).toBe("2024-06-07");
    expect(defaultTdsDueDate("2025-03-20")).toBe("2025-04-30");
    expect(defaultReturnDueDate(2024, "Q4")).toBe("2025-05-31");
  });

  it("computes 1.5% p.m. from date of deduction when paid after due date (TRACES method)", () => {
    expect(countTdsMonths("2024-05-15", "2024-06-10", "traces")).toBe(2);
    const w = computeTdsInterest({
      id: "1",
      section: "194C",
      tdsAmount: 10_000,
      deductibleDate: "2024-05-15",
      deductionDate: "2024-05-15",
      dueDate: "2024-06-07",
      paymentDate: "2024-06-10",
      monthMethod: "traces",
    });
    expect(w.lateDeductionMonths).toBe(0);
    expect(w.latePaymentMonths).toBe(2);
    expect(w.totalInterest).toBe(300);
  });

  it("returns 0 late payment interest if paid on or before due date", () => {
    const w = computeTdsInterest({
      id: "2",
      section: "194J",
      tdsAmount: 10_000,
      deductibleDate: "2024-05-15",
      deductionDate: "2024-05-15",
      dueDate: "2024-06-07",
      paymentDate: "2024-06-07",
      monthMethod: "traces",
    });
    expect(w.totalInterest).toBe(0);
    expect(
      validateTdsEntry({
        tdsAmount: "0",
        deductibleDate: "2024-05-01",
        deductionDate: "2024-05-01",
        dueDate: "2024-06-07",
        paymentDate: "2024-06-07",
      }).errors.tdsAmount,
    ).toBeDefined();
  });

  it("caps Section 234E fee at total TDS amount and rejects negative TDS", () => {
    const r1 = computeLateFee234E(5_000, "2024-07-31", "2024-09-19"); // 50 days * 200 = 10,000 -> capped at 5,000
    expect(r1?.delayDays).toBe(50);
    expect(r1?.lateFee234E).toBe(5_000);
    expect(r1?.cappedByTds).toBe(true);
    expect(computeLateFee234E(-100, "2024-07-31", "2024-09-19")).toBeNull();
  });
});

describe("GST Invoice & GSTIN Validator", () => {
  it("validates official GSTIN checksum and catches tampered 15th char", () => {
    expect(computeGstinChecksum("27AAPFU0939F1Z")).toBe("V");
    expect(validateGstin("27AAPFU0939F1ZV").valid).toBe(true);
    expect(validateGstin("27AAPFU0939F1ZX").valid).toBe(false);
    expect(validateGstin("98AAPFU0939F1ZV").valid).toBe(false); // invalid state code
  });

  it("catches inter-state CGST/SGST error and duplicate invoices", () => {
    const interState = validateInvoiceRow({
      rowNum: 2,
      supplierGstin: "27AAPFU0939F1ZV",
      recipientGstin: "29AAPFU0939F1Z" + computeGstinChecksum("29AAPFU0939F1Z")!,
      invoiceNo: "INV-1",
      invoiceDate: "2024-05-12",
      taxableValue: 10000,
      gstRate: 18,
      cgst: 900,
      sgst: 900,
      igst: 0,
    });
    expect(interState.status).toBe("error");
    expect(interState.errors.some((e) => e.includes("Inter-state"))).toBe(true);

    const batch = validateInvoiceBatch([
      {
        rowNum: 2,
        supplierGstin: "27AAPFU0939F1ZV",
        recipientGstin: "27AAPFU0939F1ZV",
        invoiceNo: "INV-10",
        invoiceDate: "2024-05-12",
        taxableValue: 10000,
        gstRate: 18,
        cgst: 900,
        sgst: 900,
        igst: 0,
      },
      {
        rowNum: 3,
        supplierGstin: "27AAPFU0939F1ZV",
        recipientGstin: "27AAPFU0939F1ZV",
        invoiceNo: "inv-10",
        invoiceDate: "2024-05-15",
        taxableValue: 5000,
        gstRate: 18,
        cgst: 450,
        sgst: 450,
        igst: 0,
      },
    ]);
    expect(batch[0]?.status).toBe("valid");
    expect(batch[1]?.status).toBe("error");
    expect(batch[1]?.errors.some((e) => e.includes("Duplicate invoice"))).toBe(true);
  });

  it("respects exact 0 tolerance and Place of Supply overrides", () => {
    expect(parseTolerance("0")).toBe(0);
    expect(parseTolerance("")).toBe(1);
    expect(parseTolerance("-1")).toBeNull();
    expect(normalizePosState("Karnataka")).toBe("29");
    expect(normalizePosState("29")).toBe("29");

    const exactZeroTol = validateInvoiceRow(
      {
        rowNum: 1,
        supplierGstin: "27AAPFU0939F1ZV",
        recipientGstin: "27AAACA5600B1Z5",
        invoiceNo: "INV-Z1",
        invoiceDate: "2024-05-12",
        taxableValue: 10000,
        gstRate: 18,
        cgst: 900.2,
        sgst: 900.2,
        igst: 0,
      },
      0,
    );
    expect(exactZeroTol.status).toBe("error");

    const b2cInterStatePos = validateInvoiceRow({
      rowNum: 2,
      supplierGstin: "27AAPFU0939F1ZV",
      recipientGstin: "",
      placeOfSupplyState: "Karnataka",
      invoiceNo: "INV-POS-1",
      invoiceDate: "2024-05-12",
      taxableValue: 10000,
      gstRate: 18,
      cgst: 0,
      sgst: 0,
      igst: 1800,
    });
    expect(b2cInterStatePos.status).toBe("warning"); // B2C warning only, no POS error
    expect(b2cInterStatePos.supplyType).toBe("inter");
    expect(b2cInterStatePos.posStateCode).toBe("29");
  });
});

describe("GSTR-2B vs Purchase Register Reconciliation", () => {
  it("normalizes flexible GST portal and Indian date formats", () => {
    expect(normalizeFlexibleDate("12-May-2024")).toBe("2024-05-12");
    expect(normalizeFlexibleDate("14/05/2024")).toBe("2024-05-14");
    expect(normalizeFlexibleDate("2024-05-20")).toBe("2024-05-20");
    expect(normalizeFlexibleDate("31-Feb-2024")).toBeNull();
  });

  it("detects banner-offset headers and reconciles sample 2B vs Purchase Register accurately", () => {
    const g2bWithBanner = [["GSTR-2B B2B Statement"], ["Period: May 2024"], ...SAMPLE_GSTR2B_ROWS];
    const hdrIdx = detectHeaderRowIndex(g2bWithBanner);
    expect(hdrIdx).toBe(2);
    const g2bMap = detectReconColumns((g2bWithBanner[hdrIdx] ?? []).map(String));
    const booksMap = detectReconColumns(SAMPLE_PURCHASE_ROWS[0]!.map(String));

    const g2bRecs = extractRecordsFromRows(g2bWithBanner, hdrIdx, g2bMap, "B2B");
    const bookRecs = extractRecordsFromRows(SAMPLE_PURCHASE_ROWS, 0, booksMap, "Purchase Register");
    const res = reconcileGstr2b(bookRecs, g2bRecs, 1);

    expect(res.summary.counts.exact_match).toBe(3); // INV-2024-001, ALA/045 (RCM), CN-2024-01
    expect(res.summary.counts.possible_variation).toBe(1); // SL/24/0089 vs SL-24-89
    expect(res.summary.counts.taxable_mismatch).toBe(1); // MOS-102 (40k vs 42k)
    expect(res.summary.counts.only_in_books).toBe(1); // ZSM-501
    expect(res.summary.counts.only_in_2b).toBe(1); // BP-778

    const rcmItem = res.items.find((i) => i.invoiceNo === "ALA/045");
    expect(rcmItem?.reviewNotes.some((n) => n.includes("Reverse Charge"))).toBe(true);
    const cnItem = res.items.find((i) => i.invoiceNo === "CN-2024-01");
    expect(cnItem?.status).toBe("exact_match");
    expect(cnItem?.reviewNotes.some((n) => n.includes("Credit Note"))).toBe(true);
  });

  it("flags tax-head mismatch, duplicates, B2BA amendments and missing GSTINs for review", () => {
    const books = [
      {
        rowNum: 2,
        sheetName: "Books",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "A",
        invoiceNo: "INV-1",
        invoiceDate: "2024-05-01",
        docTypeRaw: "Invoice",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "",
        taxableValueRaw: 10000,
        igstRaw: 1800,
        cgstRaw: 0,
        sgstRaw: 0,
        cessRaw: 0,
      },
      {
        rowNum: 3,
        sheetName: "Books",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "A",
        invoiceNo: "DUP-1",
        invoiceDate: "2024-05-02",
        docTypeRaw: "Invoice",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "",
        taxableValueRaw: 5000,
        igstRaw: 0,
        cgstRaw: 450,
        sgstRaw: 450,
        cessRaw: 0,
      },
      {
        rowNum: 4,
        sheetName: "Books",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "A",
        invoiceNo: "dup-1",
        invoiceDate: "2024-05-02",
        docTypeRaw: "Invoice",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "",
        taxableValueRaw: 5000,
        igstRaw: 0,
        cgstRaw: 450,
        sgstRaw: 450,
        cessRaw: 0,
      },
      {
        rowNum: 5,
        sheetName: "Books",
        gstin: "",
        supplierName: "Missing",
        invoiceNo: "INV-9",
        invoiceDate: "2024-05-03",
        docTypeRaw: "Invoice",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "",
        taxableValueRaw: 2000,
        igstRaw: 0,
        cgstRaw: 180,
        sgstRaw: 180,
        cessRaw: 0,
      },
    ];
    const g2b = [
      {
        rowNum: 2,
        sheetName: "B2B",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "A",
        invoiceNo: "INV-1",
        invoiceDate: "2024-05-01",
        docTypeRaw: "Regular",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "Yes",
        taxableValueRaw: 10000,
        igstRaw: 0,
        cgstRaw: 900,
        sgstRaw: 900,
        cessRaw: 0,
      },
      {
        rowNum: 3,
        sheetName: "B2BA",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "A",
        invoiceNo: "INV-2",
        invoiceDate: "2024-05-04",
        docTypeRaw: "Amended",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "Yes",
        taxableValueRaw: 8000,
        igstRaw: 0,
        cgstRaw: 720,
        sgstRaw: 720,
        cessRaw: 0,
      },
    ];
    const res = reconcileGstr2b(books, g2b, 0);
    expect(res.summary.counts.tax_mismatch).toBe(1);
    expect(res.summary.counts.duplicate).toBe(2);
    expect(res.summary.counts.review_required).toBe(2); // blank GSTIN + B2BA amendment
  });
});

describe("Trial Balance & Ledger Scrutiny Helper", () => {
  it("detects Trial Balance out-of-balance, negative cash/bank, suspense and unusual signs without running voucher checks", () => {
    const map = detectScrutinyColumns(SAMPLE_TB_ROWS[0]!.map(String));
    expect(suggestScrutinyMode(map)).toBe("trial_balance");
    const rows = extractAndNormalizeScrutinyRows(SAMPLE_TB_ROWS, 0, map, "trial_balance");
    const res = runLedgerScrutiny(rows, "trial_balance", DEFAULT_TB_THRESHOLDS);

    expect(res.summary.voucherChecksApplied).toBe(false);
    expect(res.summary.isBalanced).toBe(false);
    expect(res.summary.countsByRule.trial_balance_diff).toBe(1);
    expect(res.summary.countsByRule.negative_cash_bank).toBe(2); // Cash in Hand Cr & HDFC Bank Cr
    expect(res.summary.countsByRule.unusual_balance_sign).toBeGreaterThanOrEqual(2); // Suspense + Capital Dr
    expect(res.summary.countsByRule.weekend_transaction).toBe(0);
    expect(res.summary.countsByRule.cash_40a3_screen).toBe(0);
  });

  it("detects duplicate vouchers, weekend dates, single and split Sec 40A(3) cash payments, and round figures in Ledger mode", () => {
    const map = detectScrutinyColumns(SAMPLE_LEDGER_ROWS[0]!.map(String));
    expect(suggestScrutinyMode(map)).toBe("ledger_vouchers");
    const rows = extractAndNormalizeScrutinyRows(SAMPLE_LEDGER_ROWS, 0, map, "ledger_vouchers");
    const res = runLedgerScrutiny(rows, "ledger_vouchers", DEFAULT_LEDGER_THRESHOLDS);

    expect(res.summary.voucherChecksApplied).toBe(true);
    expect(res.summary.countsByRule.duplicate_voucher).toBe(2); // PMT-104 twice
    // 2024-05-05 (Sun), 2024-05-12 (Sun), 2024-05-19 (Sun) -> 3 Sunday transactions
    expect(res.summary.countsByRule.weekend_transaction).toBe(3);
    // Single cash expenditure > 10k (PMT-101 18,500) + same-day split Office Stationery Mart (6,000 + 5,500 = 11,500);
    // Cash receipt REC-088 (25,000) is NOT expenditure u/s 40A(3) and is checked under 269ST instead.
    expect(res.summary.countsByRule.cash_40a3_screen).toBe(2);
    expect(res.summary.countsByRule.round_figure).toBeGreaterThanOrEqual(3);
    expect(res.summary.countsByRule.high_value).toBe(2); // 250,000 twice

    const cashReceiptFlag = res.exceptions.find(
      (e) => e.voucherNo === "REC-088" && e.rule === "cash_40a3_screen",
    );
    expect(cashReceiptFlag).toBeUndefined();

    // Ensure NEFT payment is NOT flagged as 40A(3) cash
    const neftCashFlag = res.exceptions.find(
      (e) => e.voucherNo === "PMT-104" && e.rule === "cash_40a3_screen",
    );
    expect(neftCashFlag).toBeUndefined();
  });

  it("flags blank/invalid dates and respects Sunday-only weekend configuration", () => {
    const badRows = [
      ["Date", "Voucher No", "Account", "Debit", "Credit"],
      ["", "V-1", "Travel", 5000, 0],
      ["2024-05-11", "V-2", "Travel", 5000, 0], // Saturday
      ["2024-05-12", "V-3", "Travel", "abc", 0], // Sunday + invalid debit
    ];
    const map = detectScrutinyColumns(badRows[0]!.map(String));
    const norm = extractAndNormalizeScrutinyRows(badRows, 0, map, "ledger_vouchers");
    const sunOnly = runLedgerScrutiny(norm, "ledger_vouchers", {
      ...DEFAULT_LEDGER_THRESHOLDS,
      weekendRule: "sunday_only",
    });
    expect(sunOnly.summary.countsByRule.weekend_transaction).toBe(1); // Only 2024-05-12 Sunday, not Saturday
    expect(sunOnly.summary.countsByRule.data_issue).toBe(2); // blank date + "abc" debit
  });
});

describe("Bank Statement PDF to Excel", () => {
  it("normalizes Indian bank dates and rejects invalid calendar dates", () => {
    expect(normalizeBankDate("05/04/2025")).toBe("2025-04-05");
    expect(normalizeBankDate("14-Apr-2025")).toBe("2025-04-14");
    expect(normalizeBankDate("29 Feb 2024")).toBe("2024-02-29");
    expect(normalizeBankDate("31/02/2025")).toBeNull();
    expect(normalizeBankDate("29/02/2025")).toBeNull();
  });

  it("extracts multi-page sample transactions, reconciles opening/closing balances, and flags OCR rows", () => {
    const res = parseBankStatementLines(SAMPLE_BANK_STATEMENT_LINES, { bankFormat: "hdfc" });
    expect(res.metadata.pagesProcessed).toBe(2);
    expect(res.metadata.ocrPagesCount).toBe(1);
    expect(res.metadata.openingBalancePrinted).toBe(250000);
    expect(res.metadata.closingBalancePrinted).toBe(324830);
    expect(res.transactions).toHaveLength(5);

    expect(res.summary.totalCredit).toBe(130000);
    expect(res.summary.totalDebit).toBe(55170);
    expect(res.summary.expectedClosingBalance).toBe(324830);
    expect(res.summary.closingDifference).toBe(0);
    expect(res.summary.mathReconciles).toBe(true);
    expect(res.summary.sequenceBreakCount).toBe(0);
    // Low-confidence OCR row (confidence 64 < 75) should be flagged for manual review
    expect(res.summary.uncertainCount).toBe(1);
    expect(res.transactions[4]!.uncertain).toBe(true);
    expect(res.transactions[4]!.source).toBe("ocr");
  });

  it("detects running balance breaks, handles wrapped narrations, and recalculates after manual edit", () => {
    const res = parseBankStatementLines([
      { page: 1, text: "Opening Balance: 10,000.00" },
      { page: 1, text: "01/04/2025 NEFT CR-CUSTOMER A 5,000.00 Cr 15,000.00" },
      { page: 1, text: "INV NO 101 AND 102" }, // wrapped narration line
      { page: 1, text: "02/04/2025 CHQ PAID-VENDOR B 2,000.00 Dr 11,500.00" }, // wrong balance (expected 13,000)
      { page: 1, text: "Closing Balance: 13,000.00" },
    ]);

    expect(res.transactions).toHaveLength(2);
    expect(res.transactions[0]!.narration).toContain("INV NO 101 AND 102");
    expect(res.summary.sequenceBreakCount).toBe(1);
    expect(res.summary.mathReconciles).toBe(false);
    expect(res.transactions[1]!.balanceMismatch).toBe(true);
    expect(res.transactions[1]!.expectedBalance).toBe(13000);

    // Fix the balance manually like a user editing inline
    const fixedRows = res.transactions.map((t, i) => (i === 1 ? { ...t, balance: 13000 } : t));
    const rechecked = reconcileBankTransactions(fixedRows, {
      openingBalancePrinted: 10000,
      closingBalancePrinted: 13000,
    });
    expect(rechecked.summary.sequenceBreakCount).toBe(0);
    expect(rechecked.summary.mathReconciles).toBe(true);
  });

  it("never invents missing values and builds a BOM UTF-8 CSV", () => {
    const bad = parseBankStatementLines([
      { page: 1, text: "05/04/2025 UNREADABLE LINE WITHOUT AMOUNTS" },
    ]);
    expect(bad.transactions).toHaveLength(1);
    expect(bad.transactions[0]!.debit).toBeNull();
    expect(bad.transactions[0]!.credit).toBeNull();
    expect(bad.transactions[0]!.balance).toBeNull();
    expect(bad.transactions[0]!.uncertain).toBe(true);

    const csv = buildBankStatementCsv(bad.transactions);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Needs Review");
  });
});

describe("PDF Merge, Split and Compress", () => {
  it("parses valid page ranges and rejects out-of-bounds or descending ranges", () => {
    expect(parsePageRanges("1-3, 5", 6)).toEqual({
      ok: true,
      groups: [[0, 1, 2, 4]],
      flatPages: [0, 1, 2, 4],
    });
    expect(parsePageRanges("1-2; 4-5", 5)).toEqual({
      ok: true,
      groups: [
        [0, 1],
        [3, 4],
      ],
      flatPages: [0, 1, 3, 4],
    });
    expect(parsePageRanges("4-2", 5).ok).toBe(false);
    expect(parsePageRanges("1-7", 5).ok).toBe(false);
    expect(parsePageRanges("", 5).ok).toBe(false);
    expect(buildFixedSplitRanges(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
  });

  it("evaluates compression honestly without falsely claiming target met", () => {
    const failedTarget = evaluateCompressionResult(1_000_000, 600_000, 400_000);
    expect(failedTarget.shrank).toBe(true);
    expect(failedTarget.targetMet).toBe(false);
    expect(failedTarget.honestSummary).toContain("did NOT reach the target");

    const grew = evaluateCompressionResult(50_000, 58_000, null);
    expect(grew.shrank).toBe(false);
    expect(grew.honestSummary).toContain("larger than the original");

    const metTarget = evaluateCompressionResult(1_000_000, 350_000, 400_000);
    expect(metTarget.targetMet).toBe(true);
  });

  it("merges, splits, reorders, rotates, and safely rejects corrupted PDFs in memory", async () => {
    const pdfA = await createSampleMultiPagePdf("Doc A", 2);
    const pdfB = await createSampleMultiPagePdf("Doc B", 3);

    const merged = await mergePdfBuffers([
      { name: "a.pdf", bytes: pdfA },
      { name: "b.pdf", bytes: pdfB },
    ]);
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(merged.totalPages).toBe(5);

    const split = await splitOrExtractPdf(
      merged.bytes,
      [
        [0, 1],
        [2, 3, 4],
      ],
      "combined.pdf",
    );
    expect(split.ok).toBe(true);
    if (!split.ok) return;
    expect(split.files).toHaveLength(2);
    expect(split.files[0]!.pageCount).toBe(2);
    expect(split.files[1]!.pageCount).toBe(3);

    // Reorder reversed first 2 pages and rotate page 1 by 90 degrees
    const rotated = await reorderAndRotatePdf(merged.bytes, [
      { originalIndex: 1, rotateDeltaDeg: 90 },
      { originalIndex: 0, rotateDeltaDeg: 180 },
    ]);
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;
    expect(rotated.pageCount).toBe(2);

    const loadedRotated = await loadPdfSafely(rotated.bytes, "rotated.pdf");
    expect(loadedRotated.ok).toBe(true);
    if (loadedRotated.ok) {
      expect(loadedRotated.doc.getPage(0).getRotation().angle).toBe(90);
      expect(loadedRotated.doc.getPage(1).getRotation().angle).toBe(180);
    }

    const lossless = await compressPdfLossless(merged.bytes, null, "merged.pdf");
    expect(lossless.ok).toBe(true);

    // Corrupted bytes rejected cleanly
    const corrupt = await loadPdfSafely(new Uint8Array([1, 2, 3, 4]), "bad.pdf");
    expect(corrupt.ok).toBe(false);

    // Sample bank statement PDF generator produces valid readable PDF bytes
    const sampleBankPdf = await createSampleBankStatementPdf();
    const loadedBank = await loadPdfSafely(sampleBankPdf, "sample-bank.pdf");
    expect(loadedBank.ok).toBe(true);
    if (loadedBank.ok) expect(loadedBank.pageCount).toBe(2);

    // Reject empty 0-byte PDF and genuine 0-page PDF cleanly
    const loadedZeroByte = await loadPdfSafely(new Uint8Array(0), "zero.pdf");
    expect(loadedZeroByte.ok).toBe(false);

    const zeroPagePdf = new TextEncoder().encode(
      `%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj\nxref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \ntrailer << /Size 3 /Root 1 0 R >>\nstartxref\n110\n%%EOF`,
    );
    const loadedEmpty = await loadPdfSafely(zeroPagePdf, "empty.pdf");
    expect(loadedEmpty.ok).toBe(false);

    // Negative rotation normalization (-90 deg -> 270 deg)
    const negRot = await reorderAndRotatePdf(pdfA, [{ originalIndex: 0, rotateDeltaDeg: -90 }]);
    expect(negRot.ok).toBe(true);
    if (negRot.ok) {
      const checkDoc = await loadPdfSafely(negRot.bytes, "neg-rot.pdf");
      expect(checkDoc.ok).toBe(true);
      if (checkDoc.ok) expect(checkDoc.doc.getPage(0).getRotation().angle).toBe(270);
    }
  });
});

describe("Phase 3 Reliability Audit Edge Cases & Roundtrips", () => {
  it("flags negative quick assets in Financial Ratios when inventory exceeds current assets", () => {
    const res = validateRatioInputs({
      ...SAMPLE_INPUTS,
      currentAssets: "200000",
      inventory: "250000",
    });
    expect(res.warnings.some((w) => w.includes("quick assets are negative"))).toBe(true);
  });

  it("distinguishes historical vs current FY metadata and presets in GST Interest", () => {
    expect(getGstFyMeta(2017).isHistorical).toBe(true);
    expect(getGstFyMeta(2017).classificationLabel).toContain("Historical");
    expect(getGstFyMeta(2020).isHistorical).toBe(true);
    expect(getGstFyMeta(2025).isHistorical).toBe(false);
    expect(getGstFyMeta(2025).classificationLabel).toContain("Current");
    expect(GST_RETURN_SCHEMES.map((s) => s.dueDay)).toEqual([20, 22, 24, null]);
  });

  it("preserves phone numbers, 12+ digit numeric IDs as text, and cleans 2,000 rows fast in Excel Cleaner", () => {
    const { grid, stats } = cleanGrid(
      [
        ["party", "aadhaar", "phone", "amount"],
        ["Alpha", "123456789012", "+919876543210", "₹4,500"],
        ["Beta", "00123456789012", "4200000000001234", "-100.50"],
      ],
      DEFAULT_OPTIONS,
    );
    expect(grid[1]).toEqual(["Alpha", "123456789012", "+919876543210", 4500]);
    expect(grid[2]).toEqual(["Beta", "00123456789012", "4200000000001234", -100.5]);
    expect(stats.numbersConverted).toBe(2);

    const largeGrid = [["Party", "Amount"]];
    for (let i = 0; i < 2000; i++) {
      largeGrid.push([`Party ${i}`, `₹${i + 1},000`]);
    }
    const largeRes = cleanGrid(largeGrid, DEFAULT_OPTIONS);
    expect(largeRes.stats.after.dataRows).toBe(2000);
    expect(largeRes.stats.numbersConverted).toBe(2000);
  });

  it("enforces salaried requirement for 80CCD(2)/HRA, clamps displayed deductions, and applies Sec 288B rounding in Income Tax", () => {
    const nonSalaried = computeIncomeTax({
      fy: "2025-26",
      ageGroup: "below60",
      salaried: false,
      salaryIncome: 0,
      otherIncome: 1_500_000,
      hraExemption: 120_000,
      sec80C: 150_000,
      sec80CCD1B: 0,
      sec80CCD2: 80_000,
      sec80D: 0,
      sec24b: 0,
      otherDeductions: 0,
    });
    expect(nonSalaried.newRegime.chapter6ADeductions).toBe(0);
    expect(nonSalaried.oldRegime.chapter6ADeductions).toBe(150_000);
    expect(nonSalaried.oldRegime.totalTax % 10).toBe(0);

    const clamped = computeIncomeTax({
      fy: "2025-26",
      ageGroup: "below60",
      salaried: true,
      salaryIncome: 200_000,
      otherIncome: 0,
      hraExemption: 150_000,
      sec80C: 150_000,
      sec80CCD1B: 50_000,
      sec80CCD2: 50_000,
      sec80D: 25_000,
      sec24b: 200_000,
      otherDeductions: 0,
    });
    expect(
      clamped.oldRegime.grossIncome -
        clamped.oldRegime.standardDeduction -
        clamped.oldRegime.chapter6ADeductions,
    ).toBe(clamped.oldRegime.taxableIncome);
    expect(
      clamped.newRegime.grossIncome -
        clamped.newRegime.standardDeduction -
        clamped.newRegime.chapter6ADeductions,
    ).toBe(clamped.newRegime.taxableIncome);
  });

  it("caps Section 234E late fee at ₹0 when total TDS deducted is ₹0", () => {
    const zeroTdsFee = computeLateFee234E(0, "2024-07-31", "2024-08-20");
    expect(zeroTdsFee).not.toBeNull();
    expect(zeroTdsFee?.delayDays).toBe(20);
    expect(zeroTdsFee?.lateFee234E).toBe(0);
    expect(zeroTdsFee?.cappedByTds).toBe(true);
  });

  it("handles DD-MMM-YYYY dates, omitted GST rates, and simultaneous IGST+CGST without POS in GST Validator", () => {
    expect(normalizeInvoiceDate("12-May-2024")).toBe("2024-05-12");

    const omittedRate = validateInvoiceRow({
      rowNum: 1,
      supplierGstin: "27AAPFU0939F1ZV",
      recipientGstin: "27AAPFU0939F1ZV",
      invoiceNo: "INV-NORATE",
      invoiceDate: "12-May-2024",
      taxableValue: 10000,
      cgst: 900,
      sgst: 900,
      igst: 0,
    });
    expect(omittedRate.gstRate).toBe(18);
    expect(omittedRate.status).toBe("warning");
    expect(omittedRate.errors).toHaveLength(0);

    const mixedHeadsNoPos = validateInvoiceRow({
      rowNum: 2,
      supplierGstin: "27AAPFU0939F1ZV",
      recipientGstin: "",
      invoiceNo: "INV-MIXED",
      invoiceDate: "2024-05-12",
      taxableValue: 10000,
      gstRate: 18,
      cgst: 900,
      sgst: 0,
      igst: 900,
    });
    expect(mixedHeadsNoPos.status).toBe("error");
    expect(mixedHeadsNoPos.errors.some((e) => e.includes("Simultaneous IGST and CGST/SGST"))).toBe(
      true,
    );
  });

  it("supports multi-sheet 2B identification, padded Total skipping, credit-note variations, and 1,500-row recon", () => {
    expect(isGstr2bTransactionSheet("B2B")).toBe(true);
    expect(isGstr2bTransactionSheet("CDNR")).toBe(true);
    expect(isGstr2bTransactionSheet("Summary")).toBe(false);

    const rowsWithTotal = [
      ["GSTIN", "Invoice No", "Invoice Date", "Taxable Value", "IGST", "CGST", "SGST"],
      ["27AAPFU0939F1ZV", "INV-1", "2024-05-10", 10000, 0, 900, 900],
      ["  Total ", "", "", 10000, 0, 900, 900],
    ];
    const map = detectReconColumns(rowsWithTotal[0]!.map(String));
    const extracted = extractRecordsFromRows(rowsWithTotal, 0, map, "B2B");
    expect(extracted).toHaveLength(1);

    // Credit note with loose invoice no match (CN/24/01 vs CN-24-01) and negative book sign
    const cnBooks = [
      {
        rowNum: 2,
        sheetName: "Books",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "S",
        invoiceNo: "CN/24/01",
        invoiceDate: "2024-05-10",
        docTypeRaw: "Credit Note",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "",
        taxableValueRaw: -5000,
        igstRaw: -900,
        cgstRaw: 0,
        sgstRaw: 0,
        cessRaw: 0,
      },
    ];
    const cn2b = [
      {
        rowNum: 2,
        sheetName: "CDNR",
        gstin: "27AAPFU0939F1ZV",
        supplierName: "S",
        invoiceNo: "CN-24-01",
        invoiceDate: "2024-05-10",
        docTypeRaw: "Credit Note",
        reverseChargeRaw: "",
        itcAvailabilityRaw: "Yes",
        taxableValueRaw: 5000,
        igstRaw: 900,
        cgstRaw: 0,
        sgstRaw: 0,
        cessRaw: 0,
      },
    ];
    const cnRes = reconcileGstr2b(cnBooks, cn2b, 1);
    expect(cnRes.summary.counts.possible_variation).toBe(1);
    expect(cnRes.items[0]!.diffTaxable).toBe(0);

    // 1,500-row performance test
    const bulkBooks = Array.from({ length: 1500 }, (_, i) => ({
      rowNum: i + 2,
      sheetName: "Books",
      gstin: "27AAPFU0939F1ZV",
      supplierName: "Bulk Supplier",
      invoiceNo: `INV-${i + 1}`,
      invoiceDate: "2024-05-01",
      docTypeRaw: "Invoice",
      reverseChargeRaw: "",
      itcAvailabilityRaw: "",
      taxableValueRaw: 1000,
      igstRaw: 180,
      cgstRaw: 0,
      sgstRaw: 0,
      cessRaw: 0,
    }));
    const bulkRes = reconcileGstr2b(bulkBooks, bulkBooks, 1);
    expect(bulkRes.summary.counts.exact_match).toBe(1500);
  });

  it("flags Sec 269ST cash receipts >= ₹2,00,000 and skips ledger subtotal rows cleanly", () => {
    const ledgerRows = [
      [
        "Date",
        "Voucher No",
        "Voucher Type",
        "Account",
        "Particulars",
        "Payment Mode",
        "Debit",
        "Credit",
      ],
      [
        "2024-05-10",
        "REC-501",
        "Receipt",
        "Customer X",
        "Cash received from customer",
        "Cash",
        0,
        250000,
      ],
      ["", "", "", "Sub Total", "", "", 0, 250000],
    ];
    const map = detectScrutinyColumns(ledgerRows[0]!.map(String));
    const norm = extractAndNormalizeScrutinyRows(ledgerRows, 0, map, "ledger_vouchers");
    expect(norm).toHaveLength(1);
    const res = runLedgerScrutiny(norm, "ledger_vouchers", DEFAULT_LEDGER_THRESHOLDS);
    expect(res.summary.countsByRule.cash_269st_screen).toBe(1);
    expect(res.summary.countsByRule.cash_40a3_screen).toBe(0);
  });

  it("parses positional Dr/Cr bank columns (Kotak/HDFC zero opposite columns) and standalone Dr/Cr fallback", () => {
    const lines = [
      {
        page: 1,
        text: "Date Description Amount Dr/Cr Balance",
        tokens: [
          { x: 20, text: "Date" },
          { x: 100, text: "Description" },
          { x: 320, text: "Amount" },
          { x: 380, text: "Dr/Cr" },
          { x: 450, text: "Balance" },
        ],
      },
      {
        page: 1,
        text: "01/04/2025 Opening Receipt 5,000.00 Cr 15,000.00",
        tokens: [
          { x: 20, text: "01/04/2025" },
          { x: 100, text: "Opening Receipt" },
          { x: 320, text: "5,000.00" },
          { x: 380, text: "Cr" },
          { x: 450, text: "15,000.00" },
        ],
      },
      {
        page: 1,
        text: "02/04/2025 Vendor Transfer 2,000.00 Dr 13,000.00",
      },
    ];
    const parsed = parseBankStatementLines(lines, { bankFormat: "kotak" });
    expect(parsed.transactions).toHaveLength(2);
    expect(parsed.transactions[0]!.credit).toBe(5000);
    expect(parsed.transactions[0]!.debit).toBeNull();
    expect(parsed.transactions[1]!.debit).toBe(2000);
    expect(parsed.transactions[1]!.balance).toBe(13000);
  });

  it("round-trips multi-sheet Excel workbooks via buildWorkbook without truncating numbers or data", async () => {
    const XLSX = await import("xlsx");
    const blob = await buildWorkbook([
      {
        name: "VeryLongWorksheetNameExceeding31Chars",
        widths: [20, 15],
        rows: [
          ["Party", "Amount"],
          ["Shree Enterprises", 125430.5],
          ["Aadhaar ID", "123456789012"],
        ],
      },
    ]);
    const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const wb = XLSX.read(new Uint8Array(buf), { type: "array" });
    expect(wb.SheetNames).toHaveLength(1);
    expect(wb.SheetNames[0]!.length).toBeLessThanOrEqual(31);
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, {
      header: 1,
    });
    expect(sheetRows[1]).toEqual(["Shree Enterprises", 125430.5]);
    expect(sheetRows[2]).toEqual(["Aadhaar ID", "123456789012"]);
  });
});

// Same proprietor-style layout as finance-tool/make_sample.py (T-format BS, ledger-style capital).
function sampleFinanceBook(broken: boolean): WorkbookGrids {
  const bs: Grid = [
    ["BALANCE SHEET AS AT 31-03-2026"],
    ["Liabilities", "Amount", "Assets", "Amount"],
    [
      "Capital",
      broken ? 580000 : 590000,
      "Fixed Assets (as per schedule)",
      broken ? 260000 : 250000,
    ],
    ["Loan from bank", 200000, "Closing stock", broken ? 150000 : 160000],
    ["Sundry Creditors", 60000, "Sundry Debtors", broken ? 105000 : 100000],
    [null, null, "Cash and bank", 340000],
    ["TOTAL", broken ? 840000 : 850000, "TOTAL", broken ? 855000 : 850000],
  ];
  const pl: Grid = [
    ["PROFIT AND LOSS ACCOUNT"],
    ["Particulars", "Amount", "Particulars", "Amount"],
    ["To Salaries", 240000, "By Gross Profit", 600000],
    ["To Rent", 120000, "By Interest received", 10000],
    ["To Depreciation", 50000, null, null],
    ["To Office expenses", 30000, null, null],
    ["To Net Profit", 170000, null, null],
    ["Total", 610000, "Total", 610000],
  ];
  const capital: Grid = [
    ["CAPITAL ACCOUNT"],
    ["Particulars", "Amount", "Particulars", "Amount"],
    ["To Drawings", 80000, "By Balance b/d", 500000],
    ["To Balance c/d", 590000, "By Net Profit", 170000],
    ["Total", 670000, "Total", 670000],
  ];
  const dep: Grid = [
    ["DEPRECIATION SCHEDULE"],
    ["Asset", "Rate", "Opening WDV", "Additions", "Depreciation", "Closing WDV"],
    ["Furniture", 0.1, 150000, 0, 15000, 135000],
    ["Computers", 0.4, 50000, 0, 20000, 30000],
    ["Vehicle", 0.15, 100000, 0, 15000, 85000],
    ["Total", null, 300000, 0, 50000, 250000],
  ];
  const list: Grid = [
    ["LIST OF SUNDRY DEBTORS"],
    ["ABC Traders", 45000],
    ["XYZ Stores", 30000],
    ["PQR & Co", 25000],
    ["Total Debtors", 100000],
    [],
    ["LIST OF SUNDRY CREDITORS"],
    ["Supplier One", 40000],
    ["Supplier Two", 20000],
    ["Total Creditors", 60000],
  ];
  return [
    { name: "BS", grid: bs },
    { name: "PL", grid: pl },
    { name: "CAPITAL", grid: capital },
    { name: "DEP ACC", grid: dep },
    { name: "LIST", grid: list },
  ];
}

describe("Finance Checker", () => {
  it("normalises ledger labels and parses Indian-formatted amounts", () => {
    expect(normalizeLabel("To Balance c/d")).toBe("balance cd");
    expect(normalizeLabel("Proprietor's Capital A/c")).toBe("proprietors capital ac");
    expect(normalizeLabel("Add: Net Profit")).toBe("net profit");
    expect(normalizeLabel("P & L")).toBe("p and l");
    expect(cellToNumber("1,23,456.00")).toBe(123456);
    expect(cellToNumber("(500)")).toBe(-500);
    expect(cellToNumber("₹ 2,000 Dr")).toBe(2000);
    expect(cellToNumber("Rs. 300 Cr")).toBe(300);
    expect(cellToNumber("-45")).toBe(-45);
    expect(cellToNumber("abc")).toBeNull();
    expect(cellToNumber("NaN")).toBeNull();
    expect(cellToNumber(true)).toBeNull();
  });

  it("matches sheet names loosely", () => {
    const book: WorkbookGrids = [
      { name: "Balance Sheet 2026", grid: [] },
      { name: "Dep Acc", grid: [] },
      { name: "P&L", grid: [] },
    ];
    expect(findSheet(book, ["bs", "balance sheet"])).toBe("Balance Sheet 2026");
    expect(findSheet(book, ["dep acc"])).toBe("Dep Acc");
    expect(findSheet(book, ["pl", "p&l"])).toBe("P&L");
    expect(findSheet(book, ["capital"])).toBeNull();
  });

  it("reads the number beside a label without crossing into the other side of a T-format sheet", () => {
    const grid: Grid = [
      ["Loan", null, "Sundry Debtors", 30000],
      ["Capital", 400000, 450000, "Fixed Assets", 300000],
      ["Fixed assets (as per schedule)", 99],
      ["Total", 1, "Total", 2],
    ];
    expect(findValue(grid, "BS", ["loan"])).toBeNull();
    expect(findValue(grid, "BS", ["capital"])).toMatchObject({ value: 400000, cell: "B2" });
    expect(findValue(grid, "BS", ["capital"], "last")).toMatchObject({ value: 450000, cell: "C2" });
    expect(findValue(grid, "BS", ["fixed assets"])?.value).toBe(300000);
    expect(findValue(grid, "BS", ["*as per schedule*"])?.value).toBe(99);
    expect(findValue(grid, "BS", [{ label: "total", occurrence: 2 }])).toMatchObject({
      value: 2,
      cell: "D4",
    });
  });

  it("passes every check on a set of accounts that ties up", () => {
    const results = runFinanceChecks(sampleFinanceBook(false));
    expect(results.map((r) => r.status)).toEqual(["PASS", "PASS", "PASS", "PASS", "PASS", "PASS"]);
    expect(results[0]).toMatchObject({
      leftSource: "BS!B7 (TOTAL)",
      rightSource: "BS!D7 (TOTAL)",
      difference: 0,
    });
    expect(results[2]?.leftSource).toBe("CAPITAL!B4 (To Balance c/d)");
    expect(results[3]?.leftSource).toBe("DEP ACC!F6 (Total)");
    expect(summarizeChecks(results).overall).toBe("ALL CHECKS PASSED");
  });

  it("flags each planted mismatch with the right difference", () => {
    const results = runFinanceChecks(sampleFinanceBook(true));
    expect(results.map((r) => [r.status, r.difference])).toEqual([
      ["FAIL", -15000],
      ["PASS", 0],
      ["FAIL", 10000],
      ["FAIL", -10000],
      ["FAIL", -5000],
      ["PASS", 0],
    ]);
    expect(results[0]?.note).toBe("Off by -15,000.00 (tolerance 1.00)");
    expect(summarizeChecks(results)).toMatchObject({ pass: 2, fail: 4, overall: "ISSUES FOUND" });
  });

  it("treats differences within the tolerance as a pass", () => {
    const book = sampleFinanceBook(false);
    book[0]!.grid[6] = ["TOTAL", 850000.6, "TOTAL", 850000];
    expect(runFinanceChecks(book)[0]?.status).toBe("PASS");
    expect(runFinanceChecks(book, DEFAULT_CONFIG, 0.5)[0]?.status).toBe("FAIL");
  });

  it("compares a net loss by absolute value and skips or flags missing data", () => {
    const book = sampleFinanceBook(false).filter((s) => s.name !== "LIST");
    book[1]!.grid[6] = ["To Net Loss", -20000];
    book[2]!.grid[3] = ["To Balance c/d", 590000, "By Net Loss", 20000];
    book[3]!.grid = [["Nothing useful here"]];
    const results = runFinanceChecks(book);
    expect(results[1]?.status).toBe("PASS");
    expect(results[3]?.status).toBe("NOT FOUND");
    expect(results[3]?.rightSource).toBe("BS!D3 (Fixed Assets (as per schedule))");
    expect(results[4]).toMatchObject({ status: "SKIPPED", note: "Sheet not in workbook: list" });
    expect(summarizeChecks(results).overall).toBe("ISSUES FOUND");
  });

  it("builds a colour-coded report workbook with one row per check", async () => {
    const results = runFinanceChecks(sampleFinanceBook(true));
    const sheets = buildReportSheets(results, {
      sourceName: "accounts.xlsx",
      runAt: new Date(2026, 2, 31, 10, 0),
      tolerance: 1,
    });
    expect(sheets.map((s) => s.name)).toEqual(["Report", "Legend"]);
    const report = sheets[0]!;
    expect(report.rows[6]?.map((c) => c.v)).toEqual([
      "#",
      "Category",
      "Check",
      "Left source",
      "Left value",
      "Right source",
      "Right value",
      "Difference",
      "Status",
      "Note",
    ]);
    expect(report.rows[7]?.[8]).toMatchObject({
      v: "FAIL",
      s: { fill: "FFC7CE", color: "9C0006" },
    });
    expect(report.rows[8]?.[8]).toMatchObject({ v: "PASS", s: { fill: "C6EFCE" } });
    expect(report.rows[4]?.[0]?.v).toBe("ISSUES FOUND");
    expect(reportFileName("FY26 Accounts.xlsx")).toBe("FY26 Accounts_check_report.xlsx");

    const bytes = await buildStyledWorkbookBytes(sheets);
    const XLSX = await import("xlsx");
    const wb = XLSX.read(bytes, { type: "array" });
    expect(wb.SheetNames).toEqual(["Report", "Legend"]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets["Report"]!, {
      header: 1,
      defval: null,
    });
    expect(rows[7]?.slice(0, 9)).toEqual([
      1,
      "Balance Sheet",
      "Liabilities total = Assets total",
      "BS!B7 (TOTAL)",
      840000,
      "BS!D7 (TOTAL)",
      855000,
      -15000,
      "FAIL",
    ]);

    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(bytes);
    const styles = await zip.file("xl/styles.xml")!.async("string");
    expect(styles).toContain('rgb="FFFFC7CE"');
    expect(styles).toContain('rgb="FFC6EFCE"');
  });
});

describe("Schedule III Converter", () => {
  it("classifies proprietor BS lines into Schedule III heads", () => {
    expect(classifyLiability("Loan from bank")).toBe("ltBorrowings");
    expect(classifyLiability("Bank Overdraft")).toBe("stBorrowings");
    expect(classifyLiability("Sundry Creditors")).toBe("tradePayables");
    expect(classifyLiability("Provision for tax")).toBe("stProvisions");
    expect(classifyLiability("Outstanding expenses")).toBe("otherCL");
    expect(classifyAsset("Fixed Assets (as per schedule)")).toBe("ppe");
    expect(classifyAsset("Closing stock")).toBe("inventories");
    expect(classifyAsset("Sundry Debtors")).toBe("receivables");
    expect(classifyAsset("Cash and bank")).toBe("cash");
    expect(classifyAsset("Security deposit")).toBe("ltLoans");
    expect(classifyAsset("Prepaid expenses")).toBe("otherCA");
  });

  it("converts the sample proprietor books and keeps the totals tallied", () => {
    const r = convertToSchedule3(sampleFinanceBook(false));
    expect(r.asAt).toBe("31-03-2026");
    expect(r.warnings).toEqual([]);
    expect(headTotal(r, "shareCapital")).toBe(500000);
    expect(headTotal(r, "reserves")).toBe(90000); // 170000 profit - 80000 drawings
    expect(headTotal(r, "ltBorrowings")).toBe(200000);
    expect(headTotal(r, "tradePayables")).toBe(60000);
    expect(r.heads.ppe.map((i) => i.label)).toEqual(["Furniture", "Computers", "Vehicle"]);
    expect(headTotal(r, "ppe")).toBe(250000);
    expect(sectionTotal(r, 0)).toBe(850000);
    expect(sectionTotal(r, 1)).toBe(850000);
  });

  it("warns when the source books don't tie", () => {
    const r = convertToSchedule3(sampleFinanceBook(true));
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(() => convertToSchedule3([{ name: "Sheet1", grid: [] }])).toThrow(/balance sheet/i);
  });

  it("links balance sheet amounts to note totals by formula", async () => {
    const sheets = buildSchedule3Sheets(
      convertToSchedule3(sampleFinanceBook(false)),
      "Demo Traders",
    );
    const bs = sheets[0]!.rows;
    const shareCap = bs.find((row) => String(row[0]?.v).includes("Share capital"))!;
    expect(shareCap[1]?.v).toBe(1);
    expect(shareCap[2]?.f).toMatch(/^Notes!C\d+$/);
    const notes = sheets[1]!.rows;
    const ref = Number(shareCap[2]!.f!.slice(7));
    expect(notes[ref - 1]?.[2]).toMatchObject({
      v: 500000,
      f: expect.stringMatching(/^SUM\(C\d+:C\d+\)$/),
    });
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await buildStyledWorkbookBytes(sheets), {
      type: "array",
      cellFormula: true,
    });
    expect(wb.SheetNames).toEqual(["Balance Sheet", "Notes"]);
    expect(bs[3]?.[0]?.v).toBe("BALANCE SHEET AS AT 31 MARCH 2026");
    expect(bs[5]?.map((c) => c.v)).toEqual([
      "Particulars",
      "Note No.",
      "31 March 2026 (₹)",
      "31 March 2025 (₹)",
    ]);
    const check = bs.find((row) => String(row[0]?.v).startsWith("BALANCE CHECK"))!;
    expect(check[2]?.v).toBe(0);
    expect(bs.some((row) => String(row[0]?.v).includes("Deferred tax liabilities (net)"))).toBe(
      true,
    );
    expect(reportingDates("31/3/26")).toEqual({
      current: "31 March 2026",
      previous: "31 March 2025",
    });
    expect(reportingDates("")).toBeNull();
  });
});

describe("Image to PDF options", () => {
  const box = { x: 10, y: 10, width: 200, height: 100 };

  it("places images for fit, fill and original size", () => {
    expect(computeImagePlacement(400, 400, box, "contain")).toMatchObject({
      x: 60,
      y: 10,
      width: 100,
      height: 100,
    });
    expect(computeImagePlacement(400, 400, box, "cover")).toMatchObject({
      x: 10,
      y: -40,
      width: 200,
      height: 200,
    });
    expect(computeImagePlacement(80, 40, box, "original")).toMatchObject({
      width: 60,
      height: 30,
      scaledDown: false,
    });
    expect(computeImagePlacement(4000, 1000, box, "original")).toMatchObject({
      width: 200,
      height: 50,
      scaledDown: true,
    });
  });

  it("cleans file names and maps margins and quality", () => {
    expect(sanitizePdfFileName("My scans/March?.pdf")).toBe("My scans-March.pdf");
    expect(sanitizePdfFileName("   ")).toBe("images-combined.pdf");
    expect(PDF_MARGIN_PRESETS).toEqual({ none: 0, small: 18, medium: 36, large: 72 });
    expect(pdfImageMaxSide(1)).toBe(Number.POSITIVE_INFINITY);
    expect(pdfImageMaxSide(0.3)).toBe(1000);
    expect(pdfImageMaxSide(0.65)).toBeGreaterThan(pdfImageMaxSide(0.3));
  });

  it("builds Letter landscape pages in every fit mode", async () => {
    // 1x1 white PNG
    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==",
      ),
      (c) => c.charCodeAt(0),
    );
    for (const fit of ["contain", "cover", "original"] as const) {
      const res = await imagesToPdf([{ name: "a.png", mime: "image/png", bytes }], {
        pageSize: "letter",
        orientation: "landscape",
        marginPt: 36,
        fit,
      });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const doc = await PDFDocument.load(res.bytes);
      expect(doc.getPage(0).getSize()).toEqual({ width: 792, height: 612 });
    }
  });
});

describe("PDF page tools (remove, rotate, crop)", () => {
  it("removes chosen pages and refuses to remove all", async () => {
    const { createSampleMultiPagePdf: make, removePdfPages } = await import("@/lib/calc/pdf-tools");
    const pdf = await make("Remove", 5);
    const res = await removePdfPages(pdf, [2, 4, 4, 9]);
    expect(res.ok && res.pageCount).toBe(3);
    const all = await removePdfPages(pdf, [1, 2, 3, 4, 5]);
    expect(all.ok).toBe(false);
    expect((await removePdfPages(pdf, [])).ok).toBe(false);
  });

  it("adds rotation per page and wraps at 360", async () => {
    const { createSampleMultiPagePdf: make, rotatePdfPages } = await import("@/lib/calc/pdf-tools");
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await make("Rotate", 3);
    const once = await rotatePdfPages(pdf, { 1: 90, 3: 270 });
    expect(once.ok).toBe(true);
    if (!once.ok) return;
    const twice = await rotatePdfPages(once.bytes, { 1: 270, 2: 180 });
    if (!twice.ok) throw new Error(twice.error);
    const doc = await PDFDocument.load(twice.bytes);
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 180, 270]);
    expect((await rotatePdfPages(pdf, { 1: 360 })).ok).toBe(false);
  });

  it("crops by mm margins on selected pages only and rejects oversize margins", async () => {
    const {
      createSampleMultiPagePdf: make,
      cropPdf,
      MM_TO_PT,
    } = await import("@/lib/calc/pdf-tools");
    const { PDFDocument } = await import("pdf-lib");
    const pdf = await make("Crop", 2);
    const before = (await PDFDocument.load(pdf)).getPage(0).getCropBox();
    const res = await cropPdf(pdf, { top: 10, right: 0, bottom: 20, left: 5 }, [2]);
    if (!res.ok) throw new Error(res.error);
    const doc = await PDFDocument.load(res.bytes);
    expect(doc.getPage(0).getCropBox()).toEqual(before);
    const box = doc.getPage(1).getCropBox();
    expect(box.x).toBeCloseTo(before.x + 5 * MM_TO_PT, 3);
    expect(box.y).toBeCloseTo(before.y + 20 * MM_TO_PT, 3);
    expect(box.height).toBeCloseTo(before.height - 30 * MM_TO_PT, 3);
    expect((await cropPdf(pdf, { top: 200, right: 0, bottom: 200, left: 0 }, "all")).ok).toBe(
      false,
    );
    expect((await cropPdf(pdf, { top: 0, right: 0, bottom: 0, left: 0 }, "all")).ok).toBe(false);
  });

  it("sanitises download names and builds suggested names", async () => {
    const { sanitizeDownloadName, suggestedName } = await import("@/lib/calc/pdf-tools");
    expect(sanitizeDownloadName("  my/report:v2.pdf ", "pdf", "x")).toBe("my-report-v2.pdf");
    expect(sanitizeDownloadName("", "xlsx", "tables")).toBe("tables.xlsx");
    expect(suggestedName("Invoice March.pdf", "rotated")).toBe("Invoice March-rotated");
  });
});

describe("PDF ⇄ Excel tables", () => {
  it("parses Indian and bracketed amounts but keeps codes and dates as text", async () => {
    const { parseTableNumber } = await import("@/lib/calc/pdf-table");
    expect(parseTableNumber("1,23,456.78")).toBe(123456.78);
    expect(parseTableNumber("(500)")).toBe(-500);
    expect(parseTableNumber("-1,000.00")).toBe(-1000);
    expect(parseTableNumber("₹ 2,500")).toBe(2500);
    expect(parseTableNumber("750.00 Cr")).toBe(750);
    expect(parseTableNumber("00123")).toBeNull();
    expect(parseTableNumber("01/04/2025")).toBeNull();
    expect(parseTableNumber("Rent")).toBeNull();
  });

  it("rebuilds rows and right-aligned amount columns from positioned text", async () => {
    const { pdfTextToTable } = await import("@/lib/calc/pdf-table");
    const t = (x: number, y: number, text: string) => ({ x, y, w: text.length * 5, h: 10, text });
    const rows = pdfTextToTable([
      t(50, 700, "Date"),
      t(150, 700, "Particulars"),
      t(400, 700, "Amount"),
      t(50, 680, "01-04-2025"),
      t(150, 680, "Office"),
      t(185, 680, "rent"),
      t(405, 680, "12,000"),
      t(50, 660, "02-04-2025"),
      t(150, 660, "Tea"),
      t(420, 660, "150"),
    ]);
    expect(rows).toEqual([
      ["Date", "Particulars", "Amount"],
      ["01-04-2025", "Office rent", 12000],
      ["02-04-2025", "Tea", 150],
    ]);
  });

  it("draws sheets into a paginated PDF and maps ₹ to Rs.", async () => {
    const { sheetsToPdf, toWinAnsiSafe } = await import("@/lib/calc/pdf-table");
    expect(toWinAnsiSafe("₹ 500 – ok")).toBe("Rs. 500 - ok");
    const rows = [
      ["Name", "Amount"],
      ...Array.from({ length: 150 }, (_, i) => [`Row ${i + 1}`, "₹ 1,000"]),
    ];
    const res = await sheetsToPdf([{ name: "Data", rows, numericCols: new Set([1]) }], {
      pageSize: "A4",
      orientation: "portrait",
      gridlines: true,
      fitToWidth: true,
      repeatHeader: true,
    });
    if (!res.ok) throw new Error(res.error);
    expect(res.pageCount).toBeGreaterThan(1);
    expect(
      (
        await sheetsToPdf([{ name: "Empty", rows: [["", ""]] }], {
          pageSize: "A4",
          orientation: "portrait",
          gridlines: true,
          fitToWidth: true,
          repeatHeader: true,
        })
      ).ok,
    ).toBe(false);
  });
});

describe("Edit PDF and Unlock PDF", () => {
  it("maps view coordinates to PDF space for every page rotation", async () => {
    const { viewToPdfPoint, viewSize } = await import("@/lib/calc/pdf-edit");
    const box = { x: 0, y: 0, width: 600, height: 800 };
    expect(viewToPdfPoint(10, 20, { box, rotation: 0 })).toEqual({ x: 10, y: 780 });
    expect(viewToPdfPoint(10, 20, { box, rotation: 90 })).toEqual({ x: 20, y: 10 });
    expect(viewToPdfPoint(10, 20, { box, rotation: 180 })).toEqual({ x: 590, y: 20 });
    expect(viewToPdfPoint(10, 20, { box, rotation: 270 })).toEqual({ x: 580, y: 790 });
    expect(viewSize({ box, rotation: 90 })).toEqual({ width: 800, height: 600 });
    expect(
      viewToPdfPoint(0, 0, { box: { x: 30, y: 40, width: 100, height: 100 }, rotation: 0 }),
    ).toEqual({ x: 30, y: 140 });
  });

  it("flattens text, highlight, box and ink edits into the PDF", async () => {
    const { createSampleMultiPagePdf: make } = await import("@/lib/calc/pdf-tools");
    const { applyPdfEdits } = await import("@/lib/calc/pdf-edit");
    const pdf = await make("Edit", 2);
    expect((await applyPdfEdits(pdf, [])).ok).toBe(false);
    const res = await applyPdfEdits(pdf, [
      { kind: "text", page: 1, x: 50, y: 50, text: "Approved ₹ 500", size: 14, color: "#dc2626" },
      { kind: "highlight", page: 1, x: 40, y: 100, w: 200, h: 20, color: "#facc15" },
      { kind: "box", page: 2, x: 40, y: 100, w: 200, h: 80, color: "#2563eb", width: 2 },
      {
        kind: "ink",
        page: 2,
        points: [
          [10, 10],
          [20, 30],
          [40, 35],
        ],
        color: "#111827",
        width: 2,
      },
    ]);
    if (!res.ok) throw new Error(res.error);
    expect(res.pageCount).toBe(2);
    expect(res.bytes.byteLength).toBeGreaterThan(pdf.byteLength);
  });

  it("unlocks password and owner-only PDFs, and rejects wrong passwords", async () => {
    const { PDFDocument, StandardFonts } = await import("@cantoo/pdf-lib");
    const { unlockPdf, isPdfEncrypted } = await import("@/lib/calc/pdf-unlock");
    const build = async (userPassword: string) => {
      const d = await PDFDocument.create();
      d.addPage().drawText("Secret", {
        x: 50,
        y: 700,
        font: await d.embedFont(StandardFonts.Helvetica),
      });
      d.encrypt({ userPassword, ownerPassword: "owner-pw" });
      return d.save();
    };
    const locked = await build("open-pw");
    expect(await isPdfEncrypted(locked)).toBe(true);
    const wrong = await unlockPdf(locked, "nope");
    expect(wrong.ok).toBe(false);
    expect(!wrong.ok && wrong.needsPassword).toBe(true);
    const ok = await unlockPdf(locked, "open-pw");
    if (!ok.ok) throw new Error(ok.error);
    expect(ok.hadOpenPassword).toBe(true);
    expect(await isPdfEncrypted(ok.bytes)).toBe(false);

    const ownerOnly = await unlockPdf(await build(""), "");
    expect(ownerOnly.ok && !ownerOnly.hadOpenPassword).toBe(true);

    const { createSampleMultiPagePdf: make } = await import("@/lib/calc/pdf-tools");
    expect((await unlockPdf(await make("Plain", 1), "")).ok).toBe(false);
  });
});

describe("Image Compressor helpers", () => {
  // Minimal JPEG: SOI, APP1 Exif (little-endian IFD0 with Make, Orientation=6, GPS pointer), SOS, EOI.
  function jpegWithExif(): Uint8Array {
    const tiff = [0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00];
    const entry = (tag: number, type: number, count: number, value: number[]) => [
      tag & 255,
      tag >> 8,
      type,
      0,
      count,
      0,
      0,
      0,
      ...value,
    ];
    const ifd = [
      3,
      0,
      ...entry(0x010f, 2, 4, [0x41, 0x42, 0x43, 0]),
      ...entry(0x0112, 3, 1, [6, 0, 0, 0]),
      ...entry(0x8825, 4, 1, [0, 0, 0, 0]),
      0,
      0,
      0,
      0,
    ];
    const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, ...ifd];
    const len = payload.length + 2;
    return new Uint8Array([
      0xff,
      0xd8,
      0xff,
      0xe1,
      len >> 8,
      len & 255,
      ...payload,
      0xff,
      0xda,
      0x00,
      0x02,
      0xff,
      0xd9,
    ]);
  }

  it("detects formats from bytes, including AVIF and GIF", async () => {
    const { detectImageFormat } = await import("@/lib/calc/image-compress");
    const enc = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("JPEG");
    expect(detectImageFormat(new Uint8Array([0x89, ...enc("PNG\r\n\x1a\n")]))).toBe("PNG");
    expect(detectImageFormat(new Uint8Array([...enc("RIFF"), 0, 0, 0, 0, ...enc("WEBP")]))).toBe(
      "WebP",
    );
    expect(detectImageFormat(new Uint8Array(enc("GIF89a")))).toBe("GIF");
    expect(detectImageFormat(new Uint8Array([0, 0, 0, 0x1c, ...enc("ftypavif")]))).toBe("AVIF");
    expect(detectImageFormat(new Uint8Array(enc("hello world!")))).toBeNull();
  });

  it("validates count, type and the 25 MB limit", async () => {
    const { validateImageUpload, MAX_IMAGE_BYTES } = await import("@/lib/calc/image-compress");
    expect(validateImageUpload("a.JPG", 1000, 0)).toBeNull();
    expect(validateImageUpload("a.avif", 1000, 19)).toBeNull();
    expect(validateImageUpload("a.jpg", 1000, 20)).toMatch(/up to 20/);
    expect(validateImageUpload("a.bmp", 1000, 0)).toMatch(/not a JPG/);
    expect(validateImageUpload("a.png", MAX_IMAGE_BYTES + 1, 0)).toMatch(/25 MB/);
    expect(validateImageUpload("a.png", 0, 0)).toMatch(/empty/);
  });

  it("chooses encodable output formats", async () => {
    const { chooseOutputMime, isSameFormat } = await import("@/lib/calc/image-compress");
    expect(chooseOutputMime("JPEG", "keep", true)).toBe("image/jpeg");
    expect(chooseOutputMime("GIF", "keep", true)).toBe("image/png");
    expect(chooseOutputMime("AVIF", "keep", true)).toBe("image/webp");
    expect(chooseOutputMime("AVIF", "keep", false)).toBe("image/jpeg");
    expect(chooseOutputMime("PNG", "webp", false)).toBe("image/jpeg");
    expect(chooseOutputMime("PNG", "jpeg", true)).toBe("image/jpeg");
    expect(isSameFormat("PNG", "image/png")).toBe(true);
    expect(isSameFormat("GIF", "image/png")).toBe(false);
  });

  it("computes savings, totals and unique output names", async () => {
    const { savingsPercent, totals, outputFileName } = await import("@/lib/calc/image-compress");
    expect(savingsPercent(1000, 250)).toBe(75);
    expect(savingsPercent(1000, 1100)).toBe(-10);
    expect(
      totals([
        { original: 1000, output: 400 },
        { original: 3000, output: 600 },
      ]),
    ).toEqual({ original: 4000, output: 1000, saved: 3000, percent: 75 });
    const taken = new Set<string>();
    expect(outputFileName("photo.jpeg", "webp", taken)).toBe("photo-compressed.webp");
    expect(outputFileName("Photo.png", "webp", taken)).toBe("Photo-compressed-2.webp");
  });

  it("reads GPS/camera EXIF and copies it with orientation reset", async () => {
    const { inspectJpegExif, copyJpegExif } = await import("@/lib/calc/image-compress");
    const src = jpegWithExif();
    expect(inspectJpegExif(src)).toEqual({ hasExif: true, hasGps: true, hasCamera: true });
    const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xff, 0xd9]);
    expect(inspectJpegExif(plain).hasExif).toBe(false);
    const merged = copyJpegExif(src, plain);
    expect(merged.length).toBe(plain.length + (src.length - 8));
    expect(inspectJpegExif(merged)).toEqual({ hasExif: true, hasGps: true, hasCamera: true });
    // orientation value (entry 2, value offset) is now 1
    const tiffStart = 2 + 10;
    const orientationValue = tiffStart + 8 + 2 + 12 + 8;
    expect(merged[orientationValue]).toBe(1);
    expect(src[orientationValue]).toBe(6);
  });
});

describe("Image Compressor PNG quality", () => {
  it("maps quality to palette size", async () => {
    const { pngColorsForQuality } = await import("@/lib/calc/image-compress");
    expect(pngColorsForQuality(100)).toBeNull();
    expect(pngColorsForQuality(95)).toBeNull();
    expect(pngColorsForQuality(94)).toBe(256);
    expect(pngColorsForQuality(75)).toBe(127);
    expect(pngColorsForQuality(50)).toBe(51);
    expect(pngColorsForQuality(1)).toBe(8);
  });

  it("quantises to a palette and writes a valid indexed PNG with transparency", async () => {
    const { quantizeRgba, encodeIndexedPng, crc32 } = await import("@/lib/calc/image-compress");
    const zlib = await import("node:zlib");
    expect(crc32(new TextEncoder().encode("IEND"))).toBe(0xae426082);
    const w = 4;
    const h = 2;
    // red, red, blue, transparent / green x3, blue
    const px = new Uint8Array([
      255, 0, 0, 255, 250, 2, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0, 0, 255, 0, 255, 0, 250, 0, 255, 0,
      255, 0, 255, 0, 0, 255, 255,
    ]);
    const { palette, indices } = quantizeRgba(px, 4);
    expect(palette.length / 4).toBe(4);
    expect(indices[0]).toBe(indices[1]); // near-identical reds share an entry
    expect(indices[2]).toBe(indices[7]);
    expect(palette[indices[3]! * 4 + 3]).toBe(0); // transparent stays transparent
    const png = await encodeIndexedPng(
      w,
      h,
      palette,
      indices,
      (raw) => new Uint8Array(zlib.deflateSync(raw)),
    );
    expect(Array.from(png.subarray(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const text = new TextDecoder("latin1").decode(png);
    expect(text).toContain("PLTE");
    expect(text).toContain("tRNS");
    // IDAT round-trips to one filter byte + 4 indices per row
    const idatAt = text.indexOf("IDAT");
    const len = new DataView(png.buffer, png.byteOffset).getUint32(idatAt - 4);
    const raw = zlib.inflateSync(png.subarray(idatAt + 4, idatAt + 4 + len));
    expect(Array.from(raw)).toEqual([0, ...indices.subarray(0, 4), 0, ...indices.subarray(4, 8)]);
  });
});

describe("Image Compressor keep-original rule", () => {
  it("returns the original only when re-encoding doesn't help and metadata may stay", async () => {
    const { shouldKeepOriginal } = await import("@/lib/calc/image-compress");
    const base = {
      source: "GIF" as const,
      mode: "keep" as const,
      outMime: "image/png" as const,
      outSize: 2000,
      originalSize: 1000,
      mustStrip: false,
    };
    expect(shouldKeepOriginal(base)).toBe(true);
    expect(shouldKeepOriginal({ ...base, outSize: 900 })).toBe(false);
    expect(shouldKeepOriginal({ ...base, mode: "webp", outMime: "image/webp" })).toBe(false);
    expect(
      shouldKeepOriginal({ ...base, source: "JPEG", mode: "jpeg", outMime: "image/jpeg" }),
    ).toBe(true);
    expect(
      shouldKeepOriginal({
        ...base,
        source: "JPEG",
        mode: "keep",
        outMime: "image/jpeg",
        mustStrip: true,
      }),
    ).toBe(false);
  });
});
