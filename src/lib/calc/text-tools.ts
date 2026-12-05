// Pure TypeScript text analysis, manipulation, diffing, and encoding utilities.
// Handles Unicode / Hindi Devanagari / surrogate pairs safely.

const ABBREVIATIONS = new Set([
  "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "rev", "hon",
  "vs", "etc", "eg", "e.g", "ie", "i.e", "rs", "no", "nos", "fig",
  "pvt", "ltd", "inc", "co", "corp", "dept", "est", "approx", "jan",
  "feb", "mar", "apr", "aug", "sept", "sep", "oct", "nov", "dec",
]);

function splitSentencesInternal(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Temporarily protect decimal numbers (e.g. 12.50) and common abbreviations
  const PLACEHOLDER_DOT = "\uE000";
  let masked = trimmed.replace(/(\d)\.(\d)/g, `$1${PLACEHOLDER_DOT}$2`);

  // Protect mid-sentence ellipses (e.g. "Wait... is that right?")
  masked = masked.replace(
    /\.{3}(?=\s+[\p{Ll}])/gu,
    `${PLACEHOLDER_DOT}${PLACEHOLDER_DOT}${PLACEHOLDER_DOT}`,
  );

  // Protect dotted abbreviations like e.g., i.e., U.S.A., Mr., Dr., Rs.
  masked = masked.replace(/\b([A-Za-z]{1,6})\./g, (full, word: string) => {
    if (ABBREVIATIONS.has(word.toLowerCase()) || word.length === 1) {
      return `${word}${PLACEHOLDER_DOT}`;
    }
    return full;
  });

  // Split on sentence-ending punctuation (. ! ? or Hindi । ॥) followed by whitespace or end
  const rawParts = masked
    .split(/(?<=[.!?।॥]+)\s+|\n{2,}/g)
    .map((s) => s.replaceAll(PLACEHOLDER_DOT, ".").trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));

  return rawParts;
}

export function countCodepoints(text: string): number {
  return Array.from(text).length;
}

export function countWordsUnicode(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter((tok) => /[\p{L}\p{N}]/u.test(tok)).length;
}

export function countParagraphs(text: string): number {
  if (!text.trim()) return 0;
  return text.split(/\r?\n+/).filter((line) => line.trim().length > 0).length;
}

export interface TextStatsOutput {
  words: number;
  charactersWithSpaces: number;
  charactersWithoutSpaces: number;
  sentences: number;
  sentenceList: string[];
  paragraphs: number;
  lines: number;
  utf8Bytes: number;
  readingTimeSeconds: number;
  readingTimeLabel: string;
  avgWordsPerSentence: number;
}

export function analyzeText(text: string): TextStatsOutput {
  const words = countWordsUnicode(text);
  const charactersWithSpaces = countCodepoints(text);
  const charactersWithoutSpaces = countCodepoints(text.replace(/\s+/g, ""));
  const sentenceList = splitSentencesInternal(text);
  const sentences = sentenceList.length;
  const paragraphs = countParagraphs(text);
  const lines = text === "" ? 0 : text.split(/\r?\n/).length;
  const utf8Bytes = new TextEncoder().encode(text).length;

  const readingTimeSeconds = words === 0 ? 0 : Math.max(1, Math.ceil((words / 200) * 60));
  const mins = Math.floor(readingTimeSeconds / 60);
  const secs = readingTimeSeconds % 60;
  const readingTimeLabel =
    words === 0
      ? "0 sec"
      : mins === 0
        ? `${secs} sec`
        : secs === 0
          ? `${mins} min`
          : `${mins} min ${secs} sec`;

  const avgWordsPerSentence = sentences > 0 ? Number((words / sentences).toFixed(1)) : 0;

  return {
    words,
    charactersWithSpaces,
    charactersWithoutSpaces,
    sentences,
    sentenceList,
    paragraphs,
    lines,
    utf8Bytes,
    readingTimeSeconds,
    readingTimeLabel,
    avgWordsPerSentence,
  };
}

// ---------------------------------------------------------------------------
// 4. TEXT CASE CONVERTER
// ---------------------------------------------------------------------------

export type TextCaseMode =
  | "upper"
  | "lower"
  | "title"
  | "sentence"
  | "capitalize_words"
  | "toggle";

const MINOR_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "from", "if",
  "in", "into", "nor", "of", "on", "or", "per", "the", "to", "via", "with",
]);

export function convertTextCase(text: string, mode: TextCaseMode): string {
  if (!text) return "";

  switch (mode) {
    case "upper":
      return text.toLocaleUpperCase();
    case "lower":
      return text.toLocaleLowerCase();
    case "capitalize_words":
      return text
        .toLocaleLowerCase()
        .replace(/(^|\s)([\p{L}\p{N}])/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase());
    case "title": {
      const tokens = text.toLocaleLowerCase().split(/(\s+)/);
      const wordIndices = tokens
        .map((t, idx) => ({ t, idx }))
        .filter((x) => !/^\s+$/.test(x.t) && x.t.length > 0);
      const firstWordIdx = wordIndices[0]?.idx ?? -1;
      const lastWordIdx = wordIndices.at(-1)?.idx ?? -1;

      return tokens
        .map((tok, idx) => {
          if (!tok || /^\s+$/.test(tok)) return tok;
          const clean = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
          if (idx !== firstWordIdx && idx !== lastWordIdx && MINOR_WORDS.has(clean)) {
            return tok;
          }
          return tok.replace(/^([^\p{L}\p{N}]*)([\p{L}\p{N}])/u, (_, lead: string, ch: string) => lead + ch.toLocaleUpperCase());
        })
        .join("");
    }
    case "sentence": {
      const lower = text.toLocaleLowerCase();
      return lower.replace(
        /(^|[.!?।॥]\s+|\n+)([^\p{L}\p{N}\n]*[\p{L}])/gu,
        (_, prefix: string, start: string) => {
          const chars = Array.from(start);
          const last = chars.pop() ?? "";
          return prefix + chars.join("") + last.toLocaleUpperCase();
        },
      );
    }
    case "toggle":
      return Array.from(text)
        .map((ch) => {
          const up = ch.toLocaleUpperCase();
          const low = ch.toLocaleLowerCase();
          if (ch === up && ch !== low) return low;
          if (ch === low && ch !== up) return up;
          return ch;
        })
        .join("");
  }
}

// ---------------------------------------------------------------------------
// 5. REMOVE DUPLICATE LINES
// ---------------------------------------------------------------------------

export interface DeduplicateLinesOptions {
  caseSensitive: boolean;
  trimComparison: boolean;
  removeBlankLines: boolean;
}

export interface DeduplicateLinesResult {
  cleanedText: string;
  originalLineCount: number;
  keptLineCount: number;
  removedCount: number;
  duplicateSamples: string[];
}

export function deduplicateLines(
  text: string,
  options: DeduplicateLinesOptions,
): DeduplicateLinesResult {
  if (text === "") {
    return {
      cleanedText: "",
      originalLineCount: 0,
      keptLineCount: 0,
      removedCount: 0,
      duplicateSamples: [],
    };
  }

  const lines = text.split(/\r?\n/);
  const seen = new Set<string>();
  const kept: string[] = [];
  const duplicateSamples: string[] = [];
  let removedCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (options.removeBlankLines && trimmed === "") {
      removedCount++;
      continue;
    }

    let key = options.trimComparison ? trimmed : line;
    if (!options.caseSensitive) key = key.toLocaleLowerCase();

    if (seen.has(key)) {
      removedCount++;
      if (duplicateSamples.length < 25) {
        duplicateSamples.push(line || "(blank line)");
      }
    } else {
      seen.add(key);
      kept.push(options.trimComparison ? trimmed : line);
    }
  }

  return {
    cleanedText: kept.join("\n"),
    originalLineCount: lines.length,
    keptLineCount: kept.length,
    removedCount,
    duplicateSamples,
  };
}

// ---------------------------------------------------------------------------
// 6. REMOVE EXTRA SPACES
// ---------------------------------------------------------------------------

export interface CleanSpacesOptions {
  trimLines: boolean;
  collapseInlineSpaces: boolean;
  removeBlankLines: boolean;
  preserveLineBreaks: boolean;
}

export interface CleanSpacesResult {
  cleanedText: string;
  originalLength: number;
  cleanedLength: number;
  charactersRemoved: number;
}

export function cleanExtraSpaces(text: string, options: CleanSpacesOptions): CleanSpacesResult {
  if (!text) {
    return { cleanedText: "", originalLength: 0, cleanedLength: 0, charactersRemoved: 0 };
  }

  let lines = text.replace(/\r\n/g, "\n").split("\n");

  lines = lines.map((line) => {
    let cur = line;
    if (options.collapseInlineSpaces) {
      cur = cur.replace(/[ \t\u00A0]+/g, " ");
    }
    if (options.trimLines) {
      cur = cur.trim();
    }
    return cur;
  });

  if (options.removeBlankLines) {
    lines = lines.filter((l) => l.trim().length > 0);
  }

  let out: string;
  if (!options.preserveLineBreaks) {
    out = lines.filter((l) => l.length > 0).join(" ");
    if (options.collapseInlineSpaces) out = out.replace(/[ \t]+/g, " ");
    if (options.trimLines) out = out.trim();
  } else {
    out = lines.join("\n");
  }

  const originalLength = countCodepoints(text);
  const cleanedLength = countCodepoints(out);

  return {
    cleanedText: out,
    originalLength,
    cleanedLength,
    charactersRemoved: Math.max(0, originalLength - cleanedLength),
  };
}

// ---------------------------------------------------------------------------
// 7. TEXT COMPARISON (SIDE-BY-SIDE LCS DIFF)
// ---------------------------------------------------------------------------

export type DiffRowKind = "equal" | "removed" | "added" | "modified";

export interface SideBySideDiffRow {
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
  kind: DiffRowKind;
}

export interface TextDiffResult {
  rows: SideBySideDiffRow[];
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
  truncatedNote: string | null;
}

export function compareTexts(leftRaw: string, rightRaw: string): TextDiffResult {
  const leftLines = leftRaw === "" ? [] : leftRaw.replace(/\r\n/g, "\n").split("\n");
  const rightLines = rightRaw === "" ? [] : rightRaw.replace(/\r\n/g, "\n").split("\n");

  // Guard memory/CPU for huge files (cap exact O(N*M) DP matrix at 1,500 lines per side)
  const MAX_DP_LINES = 1500;
  let truncatedNote: string | null = null;
  let a = leftLines;
  let b = rightLines;

  if (leftLines.length > MAX_DP_LINES || rightLines.length > MAX_DP_LINES) {
    a = leftLines.slice(0, MAX_DP_LINES);
    b = rightLines.slice(0, MAX_DP_LINES);
    truncatedNote = `Comparison capped at first ${MAX_DP_LINES.toLocaleString()} lines per side to keep browser diffing responsive.`;
  }

  const m = a.length;
  const n = b.length;

  // Flat Int32Array DP table for speed & low GC overhead
  const width = n + 1;
  const dp = new Int32Array((m + 1) * width);
  for (let i = m - 1; i >= 0; i--) {
    const ai = a[i];
    for (let j = n - 1; j >= 0; j--) {
      if (ai === b[j]) {
        dp[i * width + j] = (dp[(i + 1) * width + (j + 1)] ?? 0) + 1;
      } else {
        const down = dp[(i + 1) * width + j] ?? 0;
        const right = dp[i * width + (j + 1)] ?? 0;
        dp[i * width + j] = down >= right ? down : right;
      }
    }
  }

  type Op = { type: "equal" | "del" | "ins"; leftIdx?: number; rightIdx?: number };
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({ type: "equal", leftIdx: i, rightIdx: j });
      i++;
      j++;
    } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + (j + 1)] ?? 0)) {
      ops.push({ type: "del", leftIdx: i });
      i++;
    } else {
      ops.push({ type: "ins", rightIdx: j });
      j++;
    }
  }
  while (i < m) {
    ops.push({ type: "del", leftIdx: i });
    i++;
  }
  while (j < n) {
    ops.push({ type: "ins", rightIdx: j });
    j++;
  }

  // Pair adjacent del/ins runs as "modified" rows for clean side-by-side display
  const rows: SideBySideDiffRow[] = [];
  let addedCount = 0;
  let removedCount = 0;
  let modifiedCount = 0;
  let unchangedCount = 0;

  let k = 0;
  while (k < ops.length) {
    const op = ops[k]!;
    if (op.type === "equal") {
      unchangedCount++;
      rows.push({
        leftLineNumber: op.leftIdx! + 1,
        rightLineNumber: op.rightIdx! + 1,
        leftText: a[op.leftIdx!] ?? "",
        rightText: b[op.rightIdx!] ?? "",
        kind: "equal",
      });
      k++;
      continue;
    }

    const dels: number[] = [];
    const ins: number[] = [];
    while (k < ops.length && ops[k]!.type !== "equal") {
      if (ops[k]!.type === "del") dels.push(ops[k]!.leftIdx!);
      else ins.push(ops[k]!.rightIdx!);
      k++;
    }

    const maxPair = Math.max(dels.length, ins.length);
    for (let p = 0; p < maxPair; p++) {
      const li = dels[p];
      const ri = ins[p];
      if (li !== undefined && ri !== undefined) {
        modifiedCount++;
        rows.push({
          leftLineNumber: li + 1,
          rightLineNumber: ri + 1,
          leftText: a[li] ?? "",
          rightText: b[ri] ?? "",
          kind: "modified",
        });
      } else if (li !== undefined) {
        removedCount++;
        rows.push({
          leftLineNumber: li + 1,
          rightLineNumber: null,
          leftText: a[li] ?? "",
          rightText: "",
          kind: "removed",
        });
      } else if (ri !== undefined) {
        addedCount++;
        rows.push({
          leftLineNumber: null,
          rightLineNumber: ri + 1,
          leftText: "",
          rightText: b[ri] ?? "",
          kind: "added",
        });
      }
    }
  }

  return {
    rows,
    addedCount,
    removedCount,
    modifiedCount,
    unchangedCount,
    truncatedNote,
  };
}

// ---------------------------------------------------------------------------
// 8. TEXT SORTER
// ---------------------------------------------------------------------------

export type TextSortMode = "alpha_asc" | "alpha_desc" | "numeric_asc" | "numeric_desc" | "length_asc";

export interface TextSortOptions {
  mode: TextSortMode;
  removeDuplicates: boolean;
  caseSensitive: boolean;
  ignoreBlankLines: boolean;
}

export interface TextSortResult {
  sortedText: string;
  lineCount: number;
  removedDuplicatesCount: number;
  nonNumericCount: number;
}

export function sortTextLines(text: string, options: TextSortOptions): TextSortResult {
  if (text === "") {
    return { sortedText: "", lineCount: 0, removedDuplicatesCount: 0, nonNumericCount: 0 };
  }

  let lines = text.replace(/\r\n/g, "\n").split("\n");
  if (options.ignoreBlankLines) {
    lines = lines.filter((l) => l.trim().length > 0);
  }

  let removedDuplicatesCount = 0;
  if (options.removeDuplicates) {
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const line of lines) {
      const key = options.caseSensitive ? line : line.toLocaleLowerCase();
      if (seen.has(key)) removedDuplicatesCount++;
      else {
        seen.add(key);
        deduped.push(line);
      }
    }
    lines = deduped;
  }

  let nonNumericCount = 0;
  const extractLeadingNumber = (s: string): number | null => {
    const cleaned = s.trim().replace(/[₹,]/g, "");
    const m = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(cleaned);
    if (!m) return null;
    const v = Number(m[0]);
    return Number.isFinite(v) ? v : null;
  };

  if (options.mode === "numeric_asc" || options.mode === "numeric_desc") {
    nonNumericCount = lines.filter((l) => extractLeadingNumber(l) === null).length;
  }

  const collator = new Intl.Collator(undefined, {
    sensitivity: options.caseSensitive ? "variant" : "accent",
    numeric: false,
  });

  const sorted = [...lines].sort((a, b) => {
    switch (options.mode) {
      case "alpha_asc":
        return collator.compare(a, b);
      case "alpha_desc":
        return collator.compare(b, a);
      case "length_asc":
        return countCodepoints(a) - countCodepoints(b) || collator.compare(a, b);
      case "numeric_asc":
      case "numeric_desc": {
        const na = extractLeadingNumber(a);
        const nb = extractLeadingNumber(b);
        if (na === null && nb === null) return collator.compare(a, b);
        if (na === null) return 1;
        if (nb === null) return -1;
        const diff = options.mode === "numeric_asc" ? na - nb : nb - na;
        return diff !== 0 ? diff : collator.compare(a, b);
      }
    }
  });

  return {
    sortedText: sorted.join("\n"),
    lineCount: sorted.length,
    removedDuplicatesCount,
    nonNumericCount,
  };
}

// ---------------------------------------------------------------------------
// 9. FIND AND REPLACE
// ---------------------------------------------------------------------------

export interface FindReplaceOptions {
  findText: string;
  replaceText: string;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface FindReplaceResult {
  replacedText: string;
  matchCount: number;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function findAndReplaceText(
  source: string,
  options: FindReplaceOptions,
): FindReplaceResult {
  if (!source || !options.findText) {
    return { replacedText: source, matchCount: 0 };
  }

  const escaped = escapeRegExp(options.findText);
  const pattern = options.wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped;
  const flags = options.caseSensitive ? "gu" : "giu";
  const regex = new RegExp(pattern, flags);

  let matchCount = 0;
  const replacedText = source.replace(regex, () => {
    matchCount++;
    return options.replaceText;
  });

  return { replacedText, matchCount };
}

// ---------------------------------------------------------------------------
// 10. URL ENCODER & DECODER
// ---------------------------------------------------------------------------

export function encodeUrlText(
  input: string,
  scope: "component" | "full_uri" = "component",
): { ok: true; output: string } | { ok: false; error: string } {
  try {
    const output = scope === "component" ? encodeURIComponent(input) : encodeURI(input);
    return { ok: true, output };
  } catch {
    return { ok: false, error: "Input contains invalid Unicode characters that could not be URL-encoded." };
  }
}

export function decodeUrlText(
  input: string,
  scope: "component" | "full_uri" = "component",
): { ok: true; output: string } | { ok: false; error: string } {
  try {
    const normalized = scope === "component" ? input.replace(/\+/g, "%20") : input;
    const output = scope === "component" ? decodeURIComponent(normalized) : decodeURI(normalized);
    return { ok: true, output };
  } catch {
    return {
      ok: false,
      error: "Invalid percent-encoding detected (for example, an incomplete or invalid % sequence).",
    };
  }
}

// ---------------------------------------------------------------------------
// 11. BASE64 ENCODER & DECODER (UTF-8 SAFE)
// ---------------------------------------------------------------------------

export function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function decodeBase64Utf8(
  input: string,
): { ok: true; output: string; byteCount: number } | { ok: false; error: string } {
  const cleaned = input.replace(/\s+/g, "");
  if (cleaned === "") {
    return { ok: true, output: "", byteCount: 0 };
  }

  // Normalize URL-safe Base64 if present
  const normalized = cleaned.replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
    return {
      ok: false,
      error: "Invalid Base64 string: must contain valid Base64 characters and have length divisible by 4.",
    };
  }

  try {
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const output = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, output, byteCount: bytes.length };
  } catch {
    return {
      ok: false,
      error: "Could not decode Base64 as valid UTF-8 text. Check for missing padding or binary data.",
    };
  }
}

// ---------------------------------------------------------------------------
// 12. TEXT REVERSER
// ---------------------------------------------------------------------------

export type TextReverseMode = "characters" | "words" | "lines";

export function reverseText(text: string, mode: TextReverseMode): string {
  if (!text) return "";

  switch (mode) {
    case "characters":
      return Array.from(text).reverse().join("");
    case "words":
      return text
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => line.trim().split(/\s+/).filter(Boolean).reverse().join(" "))
        .join("\n");
    case "lines":
      return text.replace(/\r\n/g, "\n").split("\n").reverse().join("\n");
  }
}
