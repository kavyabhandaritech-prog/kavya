import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { CATEGORIES, TOOLS, searchTools, suggestToolsForFileName } from "@/lib/tools-catalog";
import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for /, /tools, informational routes, all Phase 2 routes, and all 10 existing CA routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const paths = [
      "/",
      "/tools",
      "/about",
      "/contact",
      "/privacy",
      "/terms",
      "/disclaimer",
      "/tools/pdf-merger",
      "/tools/pdf-splitter",
      "/tools/pdf-compressor",
      "/tools/pdf-page-manager",
      "/tools/pdf-to-image",
      "/tools/image-to-pdf",
      "/tools/pdf-watermark",
      "/tools/pdf-page-numbering",
      "/tools/pdf-text-extractor",
      "/tools/word-to-pdf",
      "/tools/pdf-to-word",
      "/tools/pdf-protection",
      "/tools/pdf-remove-pages",
      "/tools/pdf-rotate",
      "/tools/pdf-crop",
      "/tools/pdf-to-excel",
      "/tools/excel-to-pdf",
      "/tools/pdf-unlock",
      "/tools/pdf-edit",
      "/tools/image-compressor",
      "/tools/image-resizer",
      "/tools/image-cropper",
      "/tools/image-format-converter",
      "/tools/passport-photo-sheet",
      "/tools/image-inspector",
      "/tools/emi-calculator",
      "/tools/loan-amortization-calculator",
      "/tools/sip-calculator",
      "/tools/fixed-deposit-calculator",
      "/tools/recurring-deposit-calculator",
      "/tools/gst-calculator",
      "/tools/salary-in-hand-estimator",
      "/tools/percentage-calculator",
      "/tools/discount-calculator",
      "/tools/age-calculator",
      "/tools/date-difference-calculator",
      "/tools/time-duration-calculator",
      "/tools/unit-converter",
      "/tools/fuel-cost-calculator",
      "/tools/electricity-consumption-calculator",
      "/tools/word-counter",
      "/tools/character-counter",
      "/tools/sentence-counter",
      "/tools/text-case-converter",
      "/tools/remove-duplicate-lines",
      "/tools/remove-extra-spaces",
      "/tools/text-comparison",
      "/tools/text-sorter",
      "/tools/find-and-replace",
      "/tools/url-encoder-decoder",
      "/tools/base64-encoder-decoder",
      "/tools/text-reverser",
      "/tools/website-qr-generator",
      "/tools/upi-qr-generator",
      "/tools/wifi-qr-generator",
      "/tools/email-qr-generator",
      "/tools/phone-qr-generator",
      "/tools/text-qr-generator",
      "/tools/barcode-generator",
      "/tools/random-password-generator",
      "/tools/financial-ratio-calculator",
      "/tools/gst-interest-calculator",
      "/tools/excel-data-cleaner",
      "/tools/finance-checker",
      "/tools/schedule-iii-converter",
      "/tools/income-tax-calculator",
      "/tools/tds-interest-late-fee",
      "/tools/gst-invoice-validator",
      "/tools/gstr2b-reconciliation",
      "/tools/trial-balance-ledger-scrutiny",
      "/tools/bank-statement-pdf-to-excel",
      "/tools/pdf-merge-split-compress",
    ];
    for (const path of paths) {
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    }
  });
});

describe("NEXORA tools catalog, intent search & file suggestions", () => {
  it("contains all 7 NEXORA platform categories and maps every live tool cleanly", () => {
    expect(CATEGORIES).toEqual([
      "PDF & Documents",
      "Images & Media",
      "Calculators",
      "Excel & Data",
      "Text & Writing",
      "QR & Generators",
      "Professional & Accounting Tools",
    ]);
    expect(TOOLS.length).toBe(72);
    expect(TOOLS.filter((t) => t.category === "PDF & Documents").length).toBeGreaterThanOrEqual(20);
    expect(TOOLS.filter((t) => t.category === "Calculators").length).toBe(15);
    expect(TOOLS.filter((t) => t.category === "Text & Writing").length).toBe(12);
    expect(TOOLS.filter((t) => t.category === "QR & Generators").length).toBe(8);
    for (const tool of TOOLS) {
      expect(CATEGORIES).toContain(tool.category);
    }
  });

  it("resolves natural-language intent queries across PDF, Image, Calculators, Text, QR/Generators, Excel, and CA utilities", () => {
    expect(searchTools("reduce PDF size")[0]?.to).toBe("/tools/pdf-compressor");
    expect(searchTools("convert pdf to word")[0]?.to).toBe("/tools/pdf-to-word");
    expect(searchTools("add password to pdf")[0]?.to).toBe("/tools/pdf-protection");
    expect(searchTools("remove password from pdf")[0]?.to).toBe("/tools/pdf-unlock");
    expect(searchTools("delete pages from pdf")[0]?.to).toBe("/tools/pdf-remove-pages");
    expect(searchTools("rotate pdf pages")[0]?.to).toBe("/tools/pdf-rotate");
    expect(searchTools("crop pdf margins")[0]?.to).toBe("/tools/pdf-crop");
    expect(searchTools("convert pdf to excel")[0]?.to).toBe("/tools/pdf-to-excel");
    expect(searchTools("convert excel to pdf")[0]?.to).toBe("/tools/excel-to-pdf");
    expect(searchTools("add text to pdf")[0]?.to).toBe("/tools/pdf-edit");
    expect(searchTools("reduce image file size")[0]?.to).toBe("/tools/image-compressor");
    expect(searchTools("make printable passport photo sheet")[0]?.to).toBe(
      "/tools/passport-photo-sheet",
    );
    expect(searchTools("calculate loan emi")[0]?.to).toBe("/tools/emi-calculator");
    expect(searchTools("overnight shift duration calculator")[0]?.to).toBe(
      "/tools/time-duration-calculator",
    );
    expect(searchTools("celsius to fahrenheit")[0]?.to).toBe("/tools/unit-converter");
    expect(searchTools("word counter")[0]?.to).toBe("/tools/word-counter");
    expect(searchTools("upi qr")[0]?.to).toBe("/tools/upi-qr-generator");
    expect(searchTools("wifi qr")[0]?.to).toBe("/tools/wifi-qr-generator");
    expect(searchTools("password generator")[0]?.to).toBe("/tools/random-password-generator");
    expect(searchTools("barcode")[0]?.to).toBe("/tools/barcode-generator");
    expect(searchTools("remove repeated Excel entries")[0]?.to).toBe("/tools/excel-data-cleaner");
    expect(searchTools("compare two spreadsheets")[0]?.to).toBe("/tools/gstr2b-reconciliation");
    expect(searchTools("check gstin number")[0]?.to).toBe("/tools/gst-invoice-validator");
    expect(searchTools("check balance sheet tallies")[0]?.to).toBe("/tools/finance-checker");
    expect(searchTools("convert balance sheet to schedule iii")[0]?.to).toBe(
      "/tools/schedule-iii-converter",
    );
  });

  it("suggests only matching live tools for PDF, DOCX, Image, Excel, CSV, and none for unsupported files", () => {
    const pdf = suggestToolsForFileName("hdfc-apr-2025.PDF");
    expect(pdf.fileKind).toBe("PDF");
    expect(pdf.tools.map((t) => t.to)).toContain("/tools/pdf-merger");
    expect(pdf.tools.map((t) => t.to)).toContain("/tools/bank-statement-pdf-to-excel");

    const docx = suggestToolsForFileName("contract-draft.docx");
    expect(docx.fileKind).toBe("Word");
    expect(docx.tools.map((t) => t.to)).toEqual(["/tools/word-to-pdf"]);

    const img = suggestToolsForFileName("passport-photo.png");
    expect(img.fileKind).toBe("Image");
    expect(img.tools.map((t) => t.to)).toContain("/tools/image-compressor");
    expect(img.tools.map((t) => t.to)).toContain("/tools/image-to-pdf");
    expect(img.tools.map((t) => t.to)).toContain("/tools/passport-photo-sheet");

    const excel = suggestToolsForFileName("GSTR2B_Mar25.xlsx");
    expect(excel.fileKind).toBe("Excel");
    expect(excel.tools.map((t) => t.to)).toContain("/tools/gstr2b-reconciliation");
    expect(excel.tools.map((t) => t.to)).toContain("/tools/excel-data-cleaner");
    expect(excel.tools.map((t) => t.to)).toContain("/tools/finance-checker");

    const csv = suggestToolsForFileName("ledger-export.csv");
    expect(csv.fileKind).toBe("CSV");
    expect(csv.tools.length).toBeGreaterThan(0);

    const unsupported = suggestToolsForFileName("archive.exe");
    expect(unsupported.fileKind).toBe("Unsupported");
    expect(unsupported.tools).toEqual([]);
  });
});
