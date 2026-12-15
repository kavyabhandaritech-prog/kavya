import {
  AlignLeft,
  ArrowLeftRight,
  ArrowUpDown,
  Binary,
  Briefcase,
  Calculator,
  Calendar,
  CalendarDays,
  CaseSensitive,
  Clock,
  Crop,
  Eraser,
  FileCheck,
  FileCode2,
  FileDiff,
  FileImage,
  FileKey2,
  FileSearch2,
  FileSpreadsheet,
  FileText,
  FileType2,
  FileUp,
  FileX2,
  Files,
  Fuel,
  GitCompareArrows,
  Globe,
  Grid2x2,
  Hash,
  Image as ImageIcon,
  ImageDown,
  IndianRupee,
  KeyRound,
  Landmark,
  LayoutGrid,
  Link2,
  LockOpen,
  ListChecks,
  ListX,
  Mail,
  MessageSquare,
  Minimize2,
  PencilLine,
  Percent,
  Phone,
  PiggyBank,
  QrCode,
  ReceiptIndianRupee,
  RefreshCw,
  Replace,
  RotateCcw,
  RotateCw,
  ScanBarcode,
  Scaling,
  Scissors,
  ShieldCheck,
  Stamp,
  Table2,
  Tag,
  TrendingUp,
  Type,
  Wallet,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";

export const CATEGORIES = [
  "PDF & Documents",
  "Images & Media",
  "Calculators",
  "Excel & Data",
  "Text & Writing",
  "QR & Generators",
  "Professional & Accounting Tools",
] as const;

export type ToolCategory = (typeof CATEGORIES)[number];
export type AcceptedFileKind = "pdf" | "excel" | "csv" | "image" | "docx";

export interface CategoryMeta {
  id: ToolCategory;
  shortTitle: string;
  description: string;
  icon: LucideIcon;
  phaseNote?: string;
}

export const CATEGORY_META: CategoryMeta[] = [
  {
    id: "PDF & Documents",
    shortTitle: "PDF & Documents",
    description:
      "Merge, split, compress, manage pages, watermark, number, convert Word/Images, extract text, and protect PDFs.",
    icon: FileText,
  },
  {
    id: "Images & Media",
    shortTitle: "Images & Media",
    description:
      "Compress, resize, crop, convert JPG/PNG/WebP formats, inspect metadata, and build passport photo sheets.",
    icon: ImageIcon,
  },
  {
    id: "Calculators",
    shortTitle: "Calculators",
    description:
      "Loan EMI, amortization, SIP, FD/RD, GST, salary estimator, percentage, discount, age, date/time, unit, fuel, and electricity calculators.",
    icon: Calculator,
  },
  {
    id: "Excel & Data",
    shortTitle: "Excel & Data",
    description: "Clean messy spreadsheets, remove duplicates, and preserve leading zeros.",
    icon: FileSpreadsheet,
  },
  {
    id: "Text & Writing",
    shortTitle: "Text & Writing",
    description:
      "Word, character & sentence counters, case converter, duplicate & space cleaners, text comparison, sorting, find & replace, URL, Base64, and reverser.",
    icon: Type,
  },
  {
    id: "QR & Generators",
    shortTitle: "QR & Generators",
    description:
      "Website, UPI, Wi-Fi, email, phone & text QR codes, 1D barcodes, and Web Crypto random password generation.",
    icon: QrCode,
  },
  {
    id: "Professional & Accounting Tools",
    shortTitle: "Professional Tools",
    description: "Bank PDF conversion, GSTR-2B reconciliation, GST/TDS interest, tax, and audit.",
    icon: Briefcase,
  },
];

export type ToolRoutePath =
  | "/tools/pdf-merger"
  | "/tools/pdf-splitter"
  | "/tools/pdf-compressor"
  | "/tools/pdf-page-manager"
  | "/tools/pdf-to-image"
  | "/tools/image-to-pdf"
  | "/tools/pdf-watermark"
  | "/tools/pdf-page-numbering"
  | "/tools/pdf-text-extractor"
  | "/tools/word-to-pdf"
  | "/tools/pdf-to-word"
  | "/tools/pdf-protection"
  | "/tools/pdf-remove-pages"
  | "/tools/pdf-rotate"
  | "/tools/pdf-crop"
  | "/tools/pdf-to-excel"
  | "/tools/excel-to-pdf"
  | "/tools/pdf-unlock"
  | "/tools/pdf-edit"
  | "/tools/pdf-merge-split-compress"
  | "/tools/image-compressor"
  | "/tools/image-resizer"
  | "/tools/image-cropper"
  | "/tools/image-format-converter"
  | "/tools/passport-photo-sheet"
  | "/tools/image-inspector"
  | "/tools/emi-calculator"
  | "/tools/loan-amortization-calculator"
  | "/tools/sip-calculator"
  | "/tools/fixed-deposit-calculator"
  | "/tools/recurring-deposit-calculator"
  | "/tools/gst-calculator"
  | "/tools/salary-in-hand-estimator"
  | "/tools/percentage-calculator"
  | "/tools/discount-calculator"
  | "/tools/age-calculator"
  | "/tools/date-difference-calculator"
  | "/tools/time-duration-calculator"
  | "/tools/unit-converter"
  | "/tools/fuel-cost-calculator"
  | "/tools/electricity-consumption-calculator"
  | "/tools/word-counter"
  | "/tools/character-counter"
  | "/tools/sentence-counter"
  | "/tools/text-case-converter"
  | "/tools/remove-duplicate-lines"
  | "/tools/remove-extra-spaces"
  | "/tools/text-comparison"
  | "/tools/text-sorter"
  | "/tools/find-and-replace"
  | "/tools/url-encoder-decoder"
  | "/tools/base64-encoder-decoder"
  | "/tools/text-reverser"
  | "/tools/website-qr-generator"
  | "/tools/upi-qr-generator"
  | "/tools/wifi-qr-generator"
  | "/tools/email-qr-generator"
  | "/tools/phone-qr-generator"
  | "/tools/text-qr-generator"
  | "/tools/barcode-generator"
  | "/tools/random-password-generator"
  | "/tools/excel-data-cleaner"
  | "/tools/finance-checker"
  | "/tools/schedule-iii-converter"
  | "/tools/bank-statement-pdf-to-excel"
  | "/tools/gstr2b-reconciliation"
  | "/tools/gst-invoice-validator"
  | "/tools/tds-interest-late-fee"
  | "/tools/financial-ratio-calculator"
  | "/tools/income-tax-calculator"
  | "/tools/gst-interest-calculator"
  | "/tools/trial-balance-ledger-scrutiny";

export interface ToolCatalogItem {
  to: ToolRoutePath;
  title: string;
  shortLabel: string;
  category: ToolCategory;
  icon: LucideIcon;
  desc: string;
  accepts?: AcceptedFileKind[];
  keywords?: string[];
  intentPhrases?: string[];
  popular?: boolean;
}

export const TOOLS: ToolCatalogItem[] = [
  // PART A — PDF UTILITIES (12 Dedicated Tools + Preserved Unified Centre)
  {
    to: "/tools/pdf-merger",
    title: "PDF Merger",
    shortLabel: "PDF Merger",
    category: "PDF & Documents",
    icon: Files,
    desc: "Upload multiple PDFs, drag-and-drop to reorder, inspect file sizes, and merge cleanly into one document.",
    accepts: ["pdf"],
    popular: true,
    keywords: ["pdf", "merge", "combine", "join", "reorder", "drag"],
    intentPhrases: ["combine pdf files", "join multiple pdfs", "merge pdf in order"],
  },
  {
    to: "/tools/pdf-splitter",
    title: "PDF Splitter",
    shortLabel: "PDF Splitter",
    category: "PDF & Documents",
    icon: Scissors,
    desc: "Split one PDF by custom page ranges, extract selected pages, export separate files, or download a ZIP bundle.",
    accepts: ["pdf"],
    popular: true,
    keywords: ["pdf", "split", "extract", "pages", "range", "zip", "separate"],
    intentPhrases: ["split pdf into separate pages", "extract selected pages from pdf"],
  },
  {
    to: "/tools/pdf-compressor",
    title: "PDF Compressor",
    shortLabel: "PDF Compressor",
    category: "PDF & Documents",
    icon: Minimize2,
    desc: "Optimize or re-encode heavy PDFs with original vs compressed size comparison and honest savings reporting.",
    accepts: ["pdf"],
    popular: true,
    keywords: ["pdf", "compress", "reduce", "size", "shrink", "optimize"],
    intentPhrases: ["reduce pdf size", "shrink pdf file size", "compress large pdf"],
  },
  {
    to: "/tools/pdf-page-manager",
    title: "PDF Page Manager",
    shortLabel: "PDF Page Manager",
    category: "PDF & Documents",
    icon: LayoutGrid,
    desc: "View page thumbnails, select pages, drag-and-drop to reorder, rotate 90°/180°, or delete pages before export.",
    accepts: ["pdf"],
    keywords: ["pdf", "pages", "thumbnails", "rotate", "reorder", "delete pages", "organize"],
    intentPhrases: ["rearrange pdf pages", "reorder pdf pages", "organize pdf pages"],
  },
  {
    to: "/tools/pdf-to-image",
    title: "PDF to Image",
    shortLabel: "PDF to Image",
    category: "PDF & Documents",
    icon: FileImage,
    desc: "Render selected PDF pages into PNG or JPG images at 72–300 DPI with individual and ZIP downloads.",
    accepts: ["pdf"],
    keywords: ["pdf", "png", "jpg", "jpeg", "image", "dpi", "render", "convert", "zip"],
    intentPhrases: ["convert pdf pages to jpg", "save pdf as png images"],
  },
  {
    to: "/tools/image-to-pdf",
    title: "Image to PDF",
    shortLabel: "Image to PDF",
    category: "PDF & Documents",
    icon: FileUp,
    desc: "Combine JPG, PNG, and WebP images with previews, drag-and-drop sorting, A4/Letter/Legal sizing, and orientation.",
    accepts: ["image"],
    popular: true,
    keywords: ["image", "jpg", "png", "webp", "pdf", "a4", "portrait", "landscape", "convert"],
    intentPhrases: ["convert photos to pdf", "jpg to pdf", "combine images into one pdf"],
  },
  {
    to: "/tools/pdf-watermark",
    title: "PDF Watermark",
    shortLabel: "PDF Watermark",
    category: "PDF & Documents",
    icon: Stamp,
    desc: "Stamp custom text watermarks across PDF pages with font size, opacity, color, position controls, and live preview.",
    accepts: ["pdf"],
    keywords: ["pdf", "watermark", "stamp", "confidential", "draft", "opacity", "text"],
    intentPhrases: ["add confidential watermark to pdf", "stamp text on pdf pages"],
  },
  {
    to: "/tools/pdf-page-numbering",
    title: "PDF Page Numbering",
    shortLabel: "PDF Page Numbering",
    category: "PDF & Documents",
    icon: Hash,
    desc: "Insert page numbers in top or bottom corners, choose starting number and font size, or skip the cover page.",
    accepts: ["pdf"],
    keywords: ["pdf", "page numbers", "numbering", "footer", "header", "exclude first page"],
    intentPhrases: ["add page numbers to pdf", "number pdf pages skipping cover"],
  },
  {
    to: "/tools/pdf-text-extractor",
    title: "PDF Text Extractor",
    shortLabel: "PDF Text Extractor",
    category: "PDF & Documents",
    icon: FileType2,
    desc: "Extract selectable text page by page, copy to clipboard, download .txt, and detect scanned pages needing OCR.",
    accepts: ["pdf"],
    keywords: ["pdf", "text", "extract", "txt", "copy", "ocr", "selectable"],
    intentPhrases: ["extract text from pdf", "convert pdf to txt file"],
  },
  {
    to: "/tools/word-to-pdf",
    title: "Word to PDF",
    shortLabel: "Word to PDF",
    category: "PDF & Documents",
    icon: FileCheck,
    desc: "Convert .docx Word documents into clean A4 or Letter PDFs locally, preserving headings, lists, tables, and images.",
    accepts: ["docx"],
    popular: true,
    keywords: ["word", "docx", "pdf", "document", "convert"],
    intentPhrases: ["convert docx to pdf", "word document to pdf"],
  },
  {
    to: "/tools/pdf-to-word",
    title: "PDF to Word",
    shortLabel: "PDF to Word",
    category: "PDF & Documents",
    icon: FileCode2,
    desc: "Extract selectable paragraphs and headings from PDF into an editable .docx file with clear layout-preservation notes.",
    accepts: ["pdf"],
    keywords: ["pdf", "word", "docx", "editable", "convert", "document"],
    intentPhrases: ["convert pdf to word", "pdf to editable docx"],
  },
  {
    to: "/tools/pdf-protection",
    title: "PDF Protection",
    shortLabel: "PDF Protection",
    category: "PDF & Documents",
    icon: FileKey2,
    desc: "Protect PDFs locally with an open password, owner permissions (print/copy/modify), and clear compatibility notes.",
    accepts: ["pdf"],
    keywords: ["pdf", "password", "protect", "encrypt", "lock", "security", "permissions"],
    intentPhrases: ["add password to pdf", "lock pdf with password"],
  },
  {
    to: "/tools/pdf-remove-pages",
    title: "Remove PDF Pages",
    shortLabel: "Remove Pages",
    category: "PDF & Documents",
    icon: FileX2,
    desc: "Click pages in a thumbnail grid to delete them from a PDF, or type page ranges. Download the trimmed file.",
    accepts: ["pdf"],
    keywords: ["pdf", "remove", "delete", "pages", "drop", "blank page"],
    intentPhrases: ["delete pages from pdf", "remove pages from pdf", "remove blank page from pdf"],
  },
  {
    to: "/tools/pdf-rotate",
    title: "Rotate PDF",
    shortLabel: "Rotate PDF",
    category: "PDF & Documents",
    icon: RotateCw,
    desc: "Rotate single pages or the whole PDF by 90°, 180° or 270° with a live page preview.",
    accepts: ["pdf"],
    keywords: ["pdf", "rotate", "turn", "landscape", "sideways", "upside down"],
    intentPhrases: ["rotate pdf pages", "turn pdf page sideways"],
  },
  {
    to: "/tools/pdf-crop",
    title: "Crop PDF",
    shortLabel: "Crop PDF",
    category: "PDF & Documents",
    icon: Crop,
    desc: "Trim PDF page margins in millimetres on all or selected pages, with a shaded crop preview.",
    accepts: ["pdf"],
    keywords: ["pdf", "crop", "trim", "margins", "cut edges"],
    intentPhrases: ["crop pdf margins", "trim white edges of pdf"],
  },
  {
    to: "/tools/pdf-to-excel",
    title: "PDF to Excel",
    shortLabel: "PDF to Excel",
    category: "PDF & Documents",
    icon: Table2,
    desc: "Extract tables from any text PDF into an Excel workbook, one sheet per page, with amounts stored as numbers.",
    accepts: ["pdf"],
    keywords: ["pdf", "excel", "xlsx", "table", "extract", "convert", "spreadsheet"],
    intentPhrases: ["convert pdf to excel", "extract table from pdf"],
  },
  {
    to: "/tools/excel-to-pdf",
    title: "Excel to PDF",
    shortLabel: "Excel to PDF",
    category: "PDF & Documents",
    icon: FileSpreadsheet,
    desc: "Turn Excel or CSV sheets into a paginated PDF table with gridlines, repeated headers and fit-to-width.",
    accepts: ["excel", "csv"],
    keywords: ["excel", "xlsx", "csv", "pdf", "convert", "print", "sheet"],
    intentPhrases: ["convert excel to pdf", "save spreadsheet as pdf"],
  },
  {
    to: "/tools/pdf-unlock",
    title: "Unlock PDF",
    shortLabel: "Unlock PDF",
    category: "PDF & Documents",
    icon: LockOpen,
    desc: "Remove the password and print/copy restrictions from a PDF you have the password for.",
    accepts: ["pdf"],
    keywords: ["pdf", "unlock", "remove password", "decrypt", "unprotect", "restrictions"],
    intentPhrases: ["remove password from pdf", "unlock pdf"],
  },
  {
    to: "/tools/pdf-edit",
    title: "Edit PDF",
    shortLabel: "Edit PDF",
    category: "PDF & Documents",
    icon: PencilLine,
    desc: "Add text, highlights, boxes and freehand drawing to PDF pages, then save a new PDF.",
    accepts: ["pdf"],
    keywords: ["pdf", "edit", "annotate", "highlight", "draw", "sign", "add text"],
    intentPhrases: ["add text to pdf", "highlight pdf", "draw on pdf"],
  },
  {
    to: "/tools/pdf-merge-split-compress",
    title: "PDF Merge, Split & Compress",
    shortLabel: "PDF All-in-One Centre",
    category: "PDF & Documents",
    icon: Files,
    desc: "All-in-one workspace to merge, split, extract, rotate, reorder, and compress PDFs without switching tabs.",
    accepts: ["pdf"],
    keywords: ["pdf", "merge", "split", "compress", "rotate", "reorder", "extract", "all in one"],
    intentPhrases: ["all in one pdf workstation"],
  },

  // PART B — IMAGE UTILITIES (6 Dedicated Tools)
  {
    to: "/tools/image-compressor",
    title: "Image Compressor",
    shortLabel: "Image Compressor",
    category: "Images & Media",
    icon: ImageDown,
    desc: "Compress up to 20 JPG, PNG, WebP, GIF or AVIF images at once with presets, WebP/JPG conversion, metadata removal, before/after slider and ZIP download.",
    accepts: ["image"],
    popular: true,
    keywords: [
      "image",
      "compress",
      "jpg",
      "png",
      "webp",
      "gif",
      "avif",
      "reduce",
      "size",
      "quality",
      "bulk",
      "batch",
      "exif",
      "metadata",
      "zip",
    ],
    intentPhrases: ["reduce image file size", "compress photo under 100kb", "shrink jpg size"],
  },
  {
    to: "/tools/image-resizer",
    title: "Image Resizer",
    shortLabel: "Image Resizer",
    category: "Images & Media",
    icon: Scaling,
    desc: "Resize photos by exact pixel width and height, lock aspect ratio, or apply social, HD, and print presets.",
    accepts: ["image"],
    keywords: ["image", "resize", "pixels", "width", "height", "aspect ratio", "dimensions"],
    intentPhrases: ["resize photo in pixels", "change image width and height"],
  },
  {
    to: "/tools/image-cropper",
    title: "Image Cropper",
    shortLabel: "Image Cropper",
    category: "Images & Media",
    icon: Crop,
    desc: "Interactive drag-and-resize crop box on desktop or touch screens with free crop and aspect ratio presets.",
    accepts: ["image"],
    keywords: ["image", "crop", "cut", "trim", "aspect ratio", "1:1", "16:9", "square"],
    intentPhrases: ["crop photo online", "cut image to square aspect ratio"],
  },
  {
    to: "/tools/image-format-converter",
    title: "Image Format Converter",
    shortLabel: "Format Converter",
    category: "Images & Media",
    icon: RefreshCw,
    desc: "Convert between JPG, PNG, and WebP cleanly with live preview and browser WebP encoding support.",
    accepts: ["image"],
    keywords: ["image", "convert", "jpg to png", "png to jpg", "webp", "format"],
    intentPhrases: ["convert png to jpg", "webp to png", "jpg to webp"],
  },
  {
    to: "/tools/passport-photo-sheet",
    title: "Passport Photo Sheet Maker",
    shortLabel: "Passport Photo Sheet",
    category: "Images & Media",
    icon: Grid2x2,
    desc: "Arrange custom-sized ID/passport photos on 4x6, A4, 5x7, or A5 paper with configurable gaps and PDF/image export.",
    accepts: ["image"],
    popular: true,
    keywords: [
      "passport",
      "photo",
      "sheet",
      "printable",
      "4x6",
      "a4",
      "id photo",
      "visa",
      "copies",
    ],
    intentPhrases: ["make printable passport photo sheet", "multiple passport photos on 4x6 or a4"],
  },
  {
    to: "/tools/image-inspector",
    title: "Image Format Inspector",
    shortLabel: "Image Inspector",
    category: "Images & Media",
    icon: FileSearch2,
    desc: "Inspect real image format signature, pixel dimensions, aspect ratio, file size, transparency, and print DPI estimates.",
    accepts: ["image"],
    keywords: [
      "image",
      "inspect",
      "dimensions",
      "width",
      "height",
      "aspect ratio",
      "dpi",
      "resolution",
      "format",
    ],
    intentPhrases: ["check image dimensions and resolution", "inspect photo file size and dpi"],
  },

  // PHASE 3A — CALCULATORS (15 Everyday Financial, Tax, Date/Time & Utility Calculators)
  {
    to: "/tools/emi-calculator",
    title: "EMI Calculator",
    shortLabel: "EMI Calculator",
    category: "Calculators",
    icon: Calculator,
    desc: "Calculate monthly loan EMI, total interest, principal-vs-interest split, and export the repayment schedule to CSV.",
    popular: true,
    keywords: ["emi", "loan", "home loan", "car loan", "interest", "repayment", "schedule", "csv"],
    intentPhrases: ["calculate loan emi", "monthly emi schedule", "download emi csv"],
  },
  {
    to: "/tools/loan-amortization-calculator",
    title: "Loan Amortization Calculator",
    shortLabel: "Loan Amortization",
    category: "Calculators",
    icon: Landmark,
    desc: "Model extra monthly payments and lump-sum prepayments to see remaining tenure, outstanding principal, and interest saved.",
    keywords: [
      "amortization",
      "prepayment",
      "extra payment",
      "loan payoff",
      "principal",
      "interest saved",
    ],
    intentPhrases: ["calculate loan prepayment savings", "extra emi payoff tenure"],
  },
  {
    to: "/tools/sip-calculator",
    title: "SIP Calculator",
    shortLabel: "SIP Calculator",
    category: "Calculators",
    icon: TrendingUp,
    desc: "Project Systematic Investment Plan wealth accumulation with invested-vs-returns breakdown and year-by-year chart.",
    popular: true,
    keywords: ["sip", "mutual fund", "investment", "wealth", "compound", "returns", "future value"],
    intentPhrases: ["calculate sip returns", "monthly mutual fund sip future value"],
  },
  {
    to: "/tools/fixed-deposit-calculator",
    title: "Fixed Deposit Calculator",
    shortLabel: "FD Calculator",
    category: "Calculators",
    icon: PiggyBank,
    desc: "Compute FD maturity amount, interest earned, and effective yield with editable rates and quarterly/monthly/yearly compounding.",
    keywords: [
      "fd",
      "fixed deposit",
      "maturity",
      "interest",
      "quarterly compounding",
      "term deposit",
    ],
    intentPhrases: ["calculate fixed deposit maturity", "fd interest calculator"],
  },
  {
    to: "/tools/recurring-deposit-calculator",
    title: "Recurring Deposit Calculator",
    shortLabel: "RD Calculator",
    category: "Calculators",
    icon: PiggyBank,
    desc: "Estimate Recurring Deposit total invested, compounded interest, and maturity amount with transparent compounding assumptions.",
    keywords: ["rd", "recurring deposit", "monthly deposit", "maturity", "compounding"],
    intentPhrases: ["calculate recurring deposit maturity", "rd interest calculator"],
  },
  {
    to: "/tools/gst-calculator",
    title: "GST Calculator",
    shortLabel: "GST Calculator",
    category: "Calculators",
    icon: Percent,
    desc: "Add GST to a base amount or remove GST from an inclusive price with CGST, SGST, and IGST splits and custom rates.",
    popular: true,
    keywords: ["gst", "cgst", "sgst", "igst", "inclusive", "exclusive", "tax rate", "invoice"],
    intentPhrases: ["add or remove gst", "calculate cgst sgst igst", "reverse gst from total"],
  },
  {
    to: "/tools/salary-in-hand-estimator",
    title: "Salary / In-Hand Salary Estimator",
    shortLabel: "In-Hand Salary",
    category: "Calculators",
    icon: Wallet,
    desc: "Estimate monthly and annual gross pay and take-home salary from custom CTC components, PF, professional tax, and TDS.",
    popular: true,
    keywords: [
      "salary",
      "ctc",
      "in hand",
      "take home",
      "pf",
      "hra",
      "basic",
      "professional tax",
      "tds",
    ],
    intentPhrases: ["estimate in hand salary from ctc", "monthly take home pay calculator"],
  },
  {
    to: "/tools/percentage-calculator",
    title: "Percentage Calculator",
    shortLabel: "Percentage Calculator",
    category: "Calculators",
    icon: Percent,
    desc: "Six percentage modes: find percentage, % of amount, % increase, % decrease, % difference, and reverse original amount.",
    keywords: ["percentage", "percent", "increase", "decrease", "difference", "reverse percentage"],
    intentPhrases: ["find percentage of number", "calculate percentage increase or decrease"],
  },
  {
    to: "/tools/discount-calculator",
    title: "Discount Calculator",
    shortLabel: "Discount Calculator",
    category: "Calculators",
    icon: Tag,
    desc: "Calculate sale price, savings amount, and true effective rate with optional sequential extra coupon discounts.",
    keywords: ["discount", "sale price", "savings", "coupon", "additional discount", "mrp"],
    intentPhrases: ["calculate discount price", "stacked discount calculator"],
  },
  {
    to: "/tools/age-calculator",
    title: "Age Calculator",
    shortLabel: "Age Calculator",
    category: "Calculators",
    icon: Calendar,
    desc: "Calculate exact age in years, months, and days, total days lived, and next birthday countdown for any date.",
    keywords: ["age", "birthday", "dob", "date of birth", "days lived", "countdown"],
    intentPhrases: ["calculate exact age from date of birth", "next birthday countdown"],
  },
  {
    to: "/tools/date-difference-calculator",
    title: "Date Difference Calculator",
    shortLabel: "Date Difference",
    category: "Calculators",
    icon: CalendarDays,
    desc: "Count total days, weeks, calendar years/months/days, and working business days with weekend and holiday exclusions.",
    keywords: [
      "date difference",
      "days between dates",
      "working days",
      "business days",
      "weekends",
      "holidays",
    ],
    intentPhrases: ["days between two dates", "calculate working days excluding weekends"],
  },
  {
    to: "/tools/time-duration-calculator",
    title: "Time Duration Calculator",
    shortLabel: "Time Duration",
    category: "Calculators",
    icon: Clock,
    desc: "Compute hours, minutes, and decimal shift totals between start and end times, handling overnight shifts and breaks.",
    keywords: [
      "time duration",
      "hours worked",
      "shift",
      "overnight",
      "timesheet",
      "break",
      "elapsed time",
    ],
    intentPhrases: ["calculate hours between two times", "overnight shift duration calculator"],
  },
  {
    to: "/tools/unit-converter",
    title: "Unit Converter",
    shortLabel: "Unit Converter",
    category: "Calculators",
    icon: ArrowLeftRight,
    desc: "Convert accurately across Length, Weight, Temperature, Area, Volume, Speed, Time, and Data Storage (SI & Binary).",
    popular: true,
    keywords: [
      "unit converter",
      "length",
      "weight",
      "temperature",
      "area",
      "volume",
      "speed",
      "data",
      "kg",
      "sqft",
    ],
    intentPhrases: ["convert units", "km to miles", "celsius to fahrenheit", "square feet to acre"],
  },
  {
    to: "/tools/fuel-cost-calculator",
    title: "Fuel Cost Calculator",
    shortLabel: "Fuel Cost",
    category: "Calculators",
    icon: Fuel,
    desc: "Estimate fuel required in litres, total trip fuel expense, cost per km, and per-person split for road journeys.",
    keywords: ["fuel", "petrol", "diesel", "mileage", "trip cost", "cost per km"],
    intentPhrases: ["calculate trip fuel cost", "petrol expense calculator"],
  },
  {
    to: "/tools/electricity-consumption-calculator",
    title: "Electricity Consumption Calculator",
    shortLabel: "Electricity Cost",
    category: "Calculators",
    icon: Zap,
    desc: "Sum kilowatt-hour (kWh) energy usage and flat-tariff cost across multiple household or office appliances.",
    keywords: [
      "electricity",
      "kwh",
      "units",
      "wattage",
      "power",
      "bill estimator",
      "tariff",
      "appliances",
    ],
    intentPhrases: ["calculate electricity units consumed", "appliance kwh bill estimator"],
  },

  // PHASE 4A — TEXT & WRITING UTILITIES (12 Dedicated Tools)
  {
    to: "/tools/word-counter",
    title: "Word Counter",
    shortLabel: "Word Counter",
    category: "Text & Writing",
    icon: AlignLeft,
    desc: "Live counts of words, characters with/without spaces, sentences, paragraphs, and reading time with Unicode support.",
    popular: true,
    keywords: ["word counter", "words", "reading time", "characters", "paragraphs", "sentences"],
    intentPhrases: ["count words in text", "estimate reading time"],
  },
  {
    to: "/tools/character-counter",
    title: "Character Counter",
    shortLabel: "Character Counter",
    category: "Text & Writing",
    icon: Hash,
    desc: "Count total characters, characters without spaces, UTF-8 bytes, and remaining characters against custom or social limits.",
    keywords: [
      "character counter",
      "character limit",
      "length",
      "meta description",
      "twitter",
      "instagram",
    ],
    intentPhrases: ["check character count limit", "characters excluding spaces"],
  },
  {
    to: "/tools/sentence-counter",
    title: "Sentence Counter",
    shortLabel: "Sentence Counter",
    category: "Text & Writing",
    icon: Type,
    desc: "Count sentences, words, paragraphs, and average words per sentence while protecting common abbreviations and decimals.",
    keywords: [
      "sentence counter",
      "sentences",
      "punctuation",
      "abbreviations",
      "words per sentence",
    ],
    intentPhrases: ["count sentences in paragraph"],
  },
  {
    to: "/tools/text-case-converter",
    title: "Text Case Converter",
    shortLabel: "Case Converter",
    category: "Text & Writing",
    icon: CaseSensitive,
    desc: "Convert text between UPPERCASE, lowercase, Title Case, Sentence case, Capitalise Each Word, and Toggle Case.",
    popular: true,
    keywords: [
      "case converter",
      "uppercase",
      "lowercase",
      "title case",
      "sentence case",
      "toggle case",
    ],
    intentPhrases: ["convert text to uppercase or lowercase", "title case converter"],
  },
  {
    to: "/tools/remove-duplicate-lines",
    title: "Remove Duplicate Lines",
    shortLabel: "Deduplicate Lines",
    category: "Text & Writing",
    icon: ListX,
    desc: "Detect and remove repeated lines while preserving first occurrences, with case-sensitivity toggle and preview.",
    keywords: ["duplicate lines", "dedupe", "unique lines", "multiline", "list cleaner"],
    intentPhrases: ["remove repeated lines from list", "keep unique lines"],
  },
  {
    to: "/tools/remove-extra-spaces",
    title: "Remove Extra Spaces",
    shortLabel: "Remove Spaces",
    category: "Text & Writing",
    icon: Eraser,
    desc: "Trim leading/trailing whitespace, collapse repeated spaces, and clean blank lines while optionally preserving line breaks.",
    keywords: ["extra spaces", "trim whitespace", "blank lines", "clean formatting"],
    intentPhrases: ["remove multiple spaces from text", "clean blank lines"],
  },
  {
    to: "/tools/text-comparison",
    title: "Text Comparison",
    shortLabel: "Text Diff",
    category: "Text & Writing",
    icon: FileDiff,
    desc: "Compare two text blocks side by side to highlight added, removed, modified, and unchanged lines clearly.",
    keywords: ["diff", "compare text", "side by side", "additions", "removals", "changes"],
    intentPhrases: ["compare two texts side by side", "find differences between two drafts"],
  },
  {
    to: "/tools/text-sorter",
    title: "Text Sorter",
    shortLabel: "Text Sorter",
    category: "Text & Writing",
    icon: ArrowUpDown,
    desc: "Sort lines alphabetically, reverse alphabetically, numerically, or by length with safe preview before modifying input.",
    keywords: ["sort lines", "alphabetical", "numerical sort", "reverse sort", "dedupe"],
    intentPhrases: ["sort lines alphabetically", "sort list numerically"],
  },
  {
    to: "/tools/find-and-replace",
    title: "Find and Replace",
    shortLabel: "Find & Replace",
    category: "Text & Writing",
    icon: Replace,
    desc: "Search text phrases with live replacement count, case-sensitive or whole-word matching, and preview before applying.",
    keywords: ["find", "replace", "search text", "bulk replace", "case sensitive"],
    intentPhrases: ["find and replace words in text"],
  },
  {
    to: "/tools/url-encoder-decoder",
    title: "URL Encoder & Decoder",
    shortLabel: "URL Encode / Decode",
    category: "Text & Writing",
    icon: Link2,
    desc: "Encode query parameters or decode percent-encoded URLs safely with UTF-8 support and malformed sequence checks.",
    keywords: [
      "url encode",
      "url decode",
      "percent encoding",
      "encodeuricomponent",
      "query string",
    ],
    intentPhrases: ["encode or decode url parameters"],
  },
  {
    to: "/tools/base64-encoder-decoder",
    title: "Base64 Encoder & Decoder",
    shortLabel: "Base64 Encode / Decode",
    category: "Text & Writing",
    icon: Binary,
    desc: "Convert UTF-8 text to Base64 or validate and decode Base64 strings back to text in your browser.",
    keywords: ["base64", "encode", "decode", "utf8", "ascii"],
    intentPhrases: ["convert text to base64", "decode base64 string"],
  },
  {
    to: "/tools/text-reverser",
    title: "Text Reverser",
    shortLabel: "Text Reverser",
    category: "Text & Writing",
    icon: RotateCcw,
    desc: "Reverse character sequence, word order per line, or line order cleanly with full Unicode support.",
    keywords: ["reverse text", "backwards text", "reverse words", "reverse lines"],
    intentPhrases: ["reverse text characters or lines"],
  },

  // PHASE 4B — QR CODES, BARCODES & PASSWORD GENERATOR (8 Dedicated Tools)
  {
    to: "/tools/website-qr-generator",
    title: "Website QR Generator",
    shortLabel: "Website QR",
    category: "QR & Generators",
    icon: Globe,
    desc: "Generate scannable QR codes for http:// and https:// URLs with custom colors, sizing, and PNG/SVG export.",
    popular: true,
    keywords: ["qr", "website qr", "url qr", "link qr", "svg", "png"],
    intentPhrases: ["generate qr code for website link", "url to qr code"],
  },
  {
    to: "/tools/upi-qr-generator",
    title: "UPI QR Generator",
    shortLabel: "UPI QR",
    category: "QR & Generators",
    icon: IndianRupee,
    desc: "Format NPCI upi://pay QR codes locally with optional fixed INR amount and note (unverified recipient formatting).",
    popular: true,
    keywords: ["upi qr", "payment qr", "vpa", "npci", "bharat qr", "gpay", "phonepe"],
    intentPhrases: ["create upi qr code for invoice", "generate upi payment qr"],
  },
  {
    to: "/tools/wifi-qr-generator",
    title: "Wi-Fi QR Generator",
    shortLabel: "Wi-Fi QR",
    category: "QR & Generators",
    icon: Wifi,
    desc: "Create standard WPA/WPA2/WPA3, WEP, or Open Wi-Fi QR codes locally so guests connect without typing passwords.",
    keywords: ["wifi qr", "ssid", "wpa", "guest wifi", "network qr"],
    intentPhrases: ["make wifi qr code for guests", "share wifi with qr code"],
  },
  {
    to: "/tools/email-qr-generator",
    title: "Email QR Generator",
    shortLabel: "Email QR",
    category: "QR & Generators",
    icon: Mail,
    desc: "Create mailto: QR codes with recipient email, optional subject line, and draft body in PNG or SVG format.",
    keywords: ["email qr", "mailto", "contact qr", "support qr"],
    intentPhrases: ["generate qr code that sends email"],
  },
  {
    to: "/tools/phone-qr-generator",
    title: "Phone Number QR Generator",
    shortLabel: "Phone QR",
    category: "QR & Generators",
    icon: Phone,
    desc: "Generate E.164 international tel: QR codes with country calling code validation and PNG/SVG downloads.",
    keywords: ["phone qr", "tel qr", "call qr", "mobile qr", "e164"],
    intentPhrases: ["generate qr code for phone number"],
  },
  {
    to: "/tools/text-qr-generator",
    title: "Text QR Generator",
    shortLabel: "Text QR",
    category: "QR & Generators",
    icon: MessageSquare,
    desc: "Encode plain text notes, codes, serial numbers, or Unicode messages into crisp PNG or SVG QR codes.",
    keywords: ["text qr", "plain text qr", "message qr", "serial qr"],
    intentPhrases: ["convert plain text to qr code"],
  },
  {
    to: "/tools/barcode-generator",
    title: "Barcode Generator",
    shortLabel: "Barcode Generator",
    category: "QR & Generators",
    icon: ScanBarcode,
    desc: "Generate Code 128, EAN-13, EAN-8, UPC-A, Code 39, and ITF-14 barcodes with GS1 check digits and PNG/SVG export.",
    popular: true,
    keywords: ["barcode", "code 128", "ean 13", "ean 8", "upc", "itf 14", "sku", "retail barcode"],
    intentPhrases: ["generate ean 13 barcode", "create code 128 sku barcode"],
  },
  {
    to: "/tools/random-password-generator",
    title: "Random Password Generator",
    shortLabel: "Password Generator",
    category: "QR & Generators",
    icon: KeyRound,
    desc: "Generate unbiased CSPRNG passwords using Web Crypto (crypto.getRandomValues) with zero storage or transmission.",
    popular: true,
    keywords: ["password generator", "random password", "strong password", "csprng", "entropy"],
    intentPhrases: ["generate strong random password", "create secure password locally"],
  },

  // EXCEL & DATA TOOLS
  {
    to: "/tools/excel-data-cleaner",
    title: "Excel Data Cleaner",
    shortLabel: "Excel Data Cleaner",
    category: "Excel & Data",
    icon: FileSpreadsheet,
    desc: "Trim extra spaces, remove blank or duplicate rows, fix text numbers, and export clean multi-sheet Excel.",
    accepts: ["excel", "csv"],
    popular: true,
    keywords: [
      "excel",
      "xlsx",
      "csv",
      "clean",
      "duplicate",
      "trim",
      "numbers",
      "spreadsheet",
      "blank rows",
    ],
    intentPhrases: [
      "remove repeated excel entries",
      "remove duplicate rows",
      "clean spreadsheet",
      "delete blank rows in excel",
      "fix numbers stored as text",
    ],
  },
  {
    to: "/tools/finance-checker",
    title: "Finance Checker",
    shortLabel: "Finance Checker",
    category: "Excel & Data",
    icon: ListChecks,
    desc: "Check that the balance sheet tallies, P&L ties to capital and schedules tie to the BS, with a green/red Excel report.",
    accepts: ["excel"],
    keywords: [
      "finance checker",
      "balance sheet",
      "tally",
      "final accounts",
      "profit and loss",
      "capital account",
      "schedule",
      "depreciation",
      "debtors",
      "creditors",
    ],
    intentPhrases: [
      "check balance sheet tallies",
      "check if balance sheet matches",
      "verify final accounts",
      "match profit with capital account",
      "check schedules match balance sheet",
    ],
  },
  {
    to: "/tools/schedule-iii-converter",
    title: "Schedule III Converter",
    shortLabel: "Schedule III Converter",
    category: "Excel & Data",
    icon: FileSpreadsheet,
    desc: "Convert a proprietor balance sheet into Companies Act Schedule III (Division I) format with linked notes to accounts.",
    accepts: ["excel"],
    keywords: [
      "schedule iii",
      "schedule 3",
      "companies act",
      "company format",
      "pvt ltd",
      "balance sheet",
      "notes to accounts",
    ],
    intentPhrases: [
      "convert balance sheet to schedule iii",
      "proprietor balance sheet to company format",
      "schedule 3 balance sheet format",
    ],
  },

  // PROFESSIONAL & ACCOUNTING TOOLS (Preserved Existing Tools)
  {
    to: "/tools/bank-statement-pdf-to-excel",
    title: "Bank Statement PDF to Excel",
    shortLabel: "Bank PDF to Excel",
    category: "Professional & Accounting Tools",
    icon: FileUp,
    desc: "Extract bank statement PDFs into structured Excel or CSV with running-balance reconciliation and OCR flags.",
    accepts: ["pdf"],
    popular: true,
    keywords: [
      "bank",
      "statement",
      "pdf",
      "excel",
      "csv",
      "sbi",
      "hdfc",
      "icici",
      "axis",
      "kotak",
      "ocr",
      "reconcile",
    ],
    intentPhrases: [
      "convert bank statement pdf to excel",
      "bank pdf to csv",
      "extract bank transactions",
    ],
  },
  {
    to: "/tools/gstr2b-reconciliation",
    title: "GSTR-2B vs Purchase Register Reconciliation",
    shortLabel: "GSTR-2B Reconciliation",
    category: "Professional & Accounting Tools",
    icon: GitCompareArrows,
    desc: "Compare two spreadsheets — GSTR-2B and Purchase Register — by GSTIN and invoice number with mismatch report.",
    accepts: ["excel", "csv"],
    popular: true,
    keywords: [
      "gst",
      "gstr2b",
      "2b",
      "purchase register",
      "reconcile",
      "itc",
      "excel",
      "csv",
      "mismatch",
      "compare",
    ],
    intentPhrases: ["compare two spreadsheets", "match gstr 2b with books", "find itc mismatch"],
  },
  {
    to: "/tools/gst-invoice-validator",
    title: "GST Invoice & GSTIN Validator",
    shortLabel: "GSTIN Validator",
    category: "Professional & Accounting Tools",
    icon: ShieldCheck,
    desc: "Verify 15-digit GSTIN checksums, intra/inter-state tax rules, and duplicates in single or bulk Excel mode.",
    accepts: ["excel", "csv"],
    popular: true,
    keywords: [
      "gstin",
      "checksum",
      "invoice",
      "validator",
      "cgst",
      "sgst",
      "igst",
      "bulk",
      "verify",
    ],
    intentPhrases: ["check gstin number", "verify gst number", "validate gst invoices"],
  },
  {
    to: "/tools/income-tax-calculator",
    title: "Income Tax Old vs New Regime Calculator",
    shortLabel: "Income Tax Calculator",
    category: "Professional & Accounting Tools",
    icon: IndianRupee,
    desc: "Compare Old vs New tax regimes across FY 2024-25 to Tax Year 2026-27 with slab workings and Excel export.",
    popular: true,
    keywords: [
      "income tax",
      "old regime",
      "new regime",
      "87a",
      "surcharge",
      "slab",
      "salary",
      "tax",
    ],
    intentPhrases: ["calculate income tax", "old vs new tax regime", "salary tax calculation"],
  },
  {
    to: "/tools/tds-interest-late-fee",
    title: "TDS Interest & Late Fee Calculator",
    shortLabel: "TDS Interest & 234E",
    category: "Professional & Accounting Tools",
    icon: ReceiptIndianRupee,
    desc: "Calculate Section 201(1A) interest (1% / 1.5% p.m.) and Section 234E late fee with downloadable Excel workings.",
    keywords: ["tds", "201", "234e", "late fee", "interest", "challan", "traces"],
    intentPhrases: ["calculate tds interest", "234e late fee calculator"],
  },
  {
    to: "/tools/gst-interest-calculator",
    title: "GST Interest Calculator",
    shortLabel: "GST Interest",
    category: "Professional & Accounting Tools",
    icon: Percent,
    desc: "Compute Section 50 interest on delayed GST cash payment and excess ITC with day-count workings.",
    keywords: ["gst", "section 50", "interest", "gstr3b", "itc", "due date", "delayed payment"],
    intentPhrases: ["calculate gst late interest", "section 50 interest calculation"],
  },
  {
    to: "/tools/financial-ratio-calculator",
    title: "Financial Ratio Calculator",
    shortLabel: "Financial Ratios",
    category: "Professional & Accounting Tools",
    icon: Calculator,
    desc: "Compute liquidity, solvency, profitability, and efficiency ratios with formulas and an Excel report.",
    keywords: [
      "ratios",
      "current ratio",
      "debt equity",
      "roe",
      "balance sheet",
      "profitability",
      "quick ratio",
    ],
    intentPhrases: ["calculate financial ratios", "balance sheet ratio analysis"],
  },
  {
    to: "/tools/trial-balance-ledger-scrutiny",
    title: "Trial Balance & Ledger Scrutiny Helper",
    shortLabel: "TB & Ledger Scrutiny",
    category: "Professional & Accounting Tools",
    icon: FileSearch2,
    desc: "Screen Trial Balances and Ledgers for Dr/Cr mismatch, negative cash, weekend entries, and cash limits.",
    accepts: ["excel", "csv"],
    keywords: [
      "trial balance",
      "ledger",
      "scrutiny",
      "audit",
      "40a3",
      "269st",
      "cash",
      "duplicate voucher",
      "weekend",
    ],
    intentPhrases: [
      "audit trial balance",
      "find duplicate vouchers in ledger",
      "check cash payments 40a3",
    ],
  },
];

export function searchTools(query: string, category: string = "All"): ToolCatalogItem[] {
  const q = query.trim().toLowerCase();
  const matches = TOOLS.filter((tool) => category === "All" || tool.category === category);
  if (!q) return matches;

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: { tool: ToolCatalogItem; score: number }[] = [];

  for (const tool of matches) {
    const titleLower = tool.title.toLowerCase();
    const shortLower = tool.shortLabel.toLowerCase();
    const descLower = tool.desc.toLowerCase();
    const catLower = tool.category.toLowerCase();
    const keywordsStr = (tool.keywords ?? []).join(" ").toLowerCase();
    const intentStr = (tool.intentPhrases ?? []).join(" ").toLowerCase();
    const haystack = `${titleLower} ${shortLower} ${descLower} ${catLower} ${keywordsStr} ${intentStr}`;

    let score = 0;
    if (titleLower === q || shortLower === q) score += 100;
    else if (titleLower.includes(q) || shortLower.includes(q)) score += 60;
    if (intentStr.includes(q)) score += 50;
    if (keywordsStr.includes(q)) score += 40;
    if (descLower.includes(q) || catLower.includes(q)) score += 20;

    const allTokensMatch = tokens.every((tok) => haystack.includes(tok));
    if (score === 0 && allTokensMatch) {
      score += 15 + tokens.length * 3;
    } else if (score === 0 && tokens.length >= 2) {
      const hitCount = tokens.filter((tok) => haystack.includes(tok)).length;
      if (hitCount >= Math.ceil(tokens.length * 0.65)) {
        score += hitCount * 4;
      }
    }

    if (score > 0) scored.push({ tool, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.tool);
}

export type DetectedFileKind = "PDF" | "Excel" | "CSV" | "Image" | "Word" | "Unsupported";

export interface FileSuggestionResult {
  fileKind: DetectedFileKind;
  extension: string;
  tools: ToolCatalogItem[];
  note: string;
}

export function detectFileKind(fileName: string): {
  fileKind: DetectedFileKind;
  extension: string;
} {
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  const extension = dotIdx >= 0 ? lower.slice(dotIdx) : "";
  if (extension === ".pdf") return { fileKind: "PDF", extension };
  if (extension === ".xlsx" || extension === ".xls") return { fileKind: "Excel", extension };
  if (extension === ".csv") return { fileKind: "CSV", extension };
  if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".bmp"].includes(extension)) {
    return { fileKind: "Image", extension };
  }
  if (extension === ".docx") return { fileKind: "Word", extension };
  return { fileKind: "Unsupported", extension };
}

export function suggestToolsForFileName(fileName: string): FileSuggestionResult {
  const { fileKind, extension } = detectFileKind(fileName);
  if (fileKind === "Unsupported") {
    return {
      fileKind,
      extension,
      tools: [],
      note: "Matches .pdf, .docx, .jpg, .png, .webp, .xlsx, .xls, and .csv files to live tools.",
    };
  }
  const acceptKey: AcceptedFileKind =
    fileKind === "PDF"
      ? "pdf"
      : fileKind === "Excel"
        ? "excel"
        : fileKind === "CSV"
          ? "csv"
          : fileKind === "Image"
            ? "image"
            : "docx";
  const tools = TOOLS.filter((t) => t.accepts?.includes(acceptKey));
  return {
    fileKind,
    extension,
    tools,
    note: `${fileKind} file identified locally (not processed yet). Choose a tool below to open and upload it.`,
  };
}
