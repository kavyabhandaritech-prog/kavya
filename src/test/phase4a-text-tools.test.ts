import { describe, expect, it } from "vitest";
import {
  analyzeText,
  cleanExtraSpaces,
  compareTexts,
  convertTextCase,
  decodeBase64Utf8,
  decodeUrlText,
  deduplicateLines,
  encodeBase64Utf8,
  encodeUrlText,
  findAndReplaceText,
  reverseText,
  sortTextLines,
} from "@/lib/calc/text-tools";

describe("Phase 4 Batch 4A — Text Utilities", () => {
  it("Word, Character, and Sentence Counters handle empty input, abbreviations, decimals, and Hindi Unicode", () => {
    const empty = analyzeText("");
    expect(empty.words).toBe(0);
    expect(empty.charactersWithSpaces).toBe(0);
    expect(empty.sentences).toBe(0);
    expect(empty.paragraphs).toBe(0);

    const sample = "Dr. Sharma paid Rs. 12.50 today. Wait... is that right?\nनमस्ते दुनिया। यह दूसरा वाक्य है!";
    const stats = analyzeText(sample);
    expect(stats.words).toBe(16);
    expect(stats.paragraphs).toBe(2);
    expect(stats.sentences).toBe(4);
    expect(stats.charactersWithoutSpaces).toBeLessThan(stats.charactersWithSpaces);
    expect(stats.readingTimeSeconds).toBeGreaterThanOrEqual(1);
  });

  it("Text Case Converter converts all 6 modes accurately including Unicode", () => {
    expect(convertTextCase("hello world", "upper")).toBe("HELLO WORLD");
    expect(convertTextCase("HELLO WORLD", "lower")).toBe("hello world");
    expect(convertTextCase("the lord of the rings", "title")).toBe("The Lord of the Rings");
    expect(convertTextCase("first sentence. second sentence!", "sentence")).toBe(
      "First sentence. Second sentence!",
    );
    expect(convertTextCase("a quick test", "capitalize_words")).toBe("A Quick Test");
    expect(convertTextCase("AbC 12!", "toggle")).toBe("aBc 12!");
  });

  it("Remove Duplicate Lines preserves first occurrence and respects case-sensitivity", () => {
    const src = "Apple\nbanana\napple\nBanana\n\nCherry\napple";
    const ci = deduplicateLines(src, {
      caseSensitive: false,
      trimComparison: true,
      removeBlankLines: true,
    });
    expect(ci.cleanedText).toBe("Apple\nbanana\nCherry");
    expect(ci.removedCount).toBe(4);

    const cs = deduplicateLines(src, {
      caseSensitive: true,
      trimComparison: true,
      removeBlankLines: false,
    });
    expect(cs.cleanedText).toBe("Apple\nbanana\napple\nBanana\n\nCherry");
    expect(cs.removedCount).toBe(1);
  });

  it("Remove Extra Spaces trims lines, collapses spaces/tabs, and preserves/removes breaks", () => {
    const src = "  Hello   world \t!  \n\n   Second   line   ";
    const keepBreaks = cleanExtraSpaces(src, {
      trimLines: true,
      collapseInlineSpaces: true,
      removeBlankLines: true,
      preserveLineBreaks: true,
    });
    expect(keepBreaks.cleanedText).toBe("Hello world !\nSecond line");

    const singleLine = cleanExtraSpaces(src, {
      trimLines: true,
      collapseInlineSpaces: true,
      removeBlankLines: true,
      preserveLineBreaks: false,
    });
    expect(singleLine.cleanedText).toBe("Hello world ! Second line");
  });

  it("Text Comparison highlights additions, removals, modifications, and unchanged lines", () => {
    const diff = compareTexts("line 1\nold line\nline 3", "line 1\nnew line\nline 3\nadded line");
    expect(diff.unchangedCount).toBe(2);
    expect(diff.modifiedCount).toBe(1);
    expect(diff.addedCount).toBe(1);
    expect(diff.removedCount).toBe(0);

    const longA = Array.from({ length: 1600 }, (_, i) => `row ${i}`).join("\n");
    const longB = Array.from({ length: 1600 }, (_, i) => (i === 5 ? "edited" : `row ${i}`)).join("\n");
    const longDiff = compareTexts(longA, longB);
    expect(longDiff.truncatedNote).toBeTruthy();
    expect(longDiff.modifiedCount).toBe(1);
  });

  it("Text Sorter handles alphabetical, reverse, numeric, and duplicate removal without mutating input", () => {
    const src = "₹1,200\n25\n100\n25\nApple";
    const numAsc = sortTextLines(src, {
      mode: "numeric_asc",
      removeDuplicates: true,
      caseSensitive: false,
      ignoreBlankLines: true,
    });
    expect(numAsc.sortedText).toBe("25\n100\n₹1,200\nApple");
    expect(numAsc.removedDuplicatesCount).toBe(1);
    expect(numAsc.nonNumericCount).toBe(1);

    const alphaDesc = sortTextLines("Mango\nApple\nBanana", {
      mode: "alpha_desc",
      removeDuplicates: false,
      caseSensitive: false,
      ignoreBlankLines: true,
    });
    expect(alphaDesc.sortedText).toBe("Mango\nBanana\nApple");
  });

  it("Find and Replace handles regex metacharacters safely, counts matches, and respects case", () => {
    const res = findAndReplaceText("Pay Rs. 100.00 or rs. 200", {
      findText: "Rs.",
      replaceText: "INR",
      caseSensitive: true,
      wholeWord: false,
    });
    expect(res.matchCount).toBe(1);
    expect(res.replacedText).toBe("Pay INR 100.00 or rs. 200");

    const ci = findAndReplaceText("Tax tax taxation", {
      findText: "tax",
      replaceText: "GST",
      caseSensitive: false,
      wholeWord: true,
    });
    expect(ci.matchCount).toBe(2);
    expect(ci.replacedText).toBe("GST GST taxation");
  });

  it("URL and Base64 tools round-trip Hindi/Unicode safely and reject malformed inputs", () => {
    const phrase = "नमस्ते NEXORA & Co. + 18% GST 🚀";
    const urlEnc = encodeUrlText(phrase, "component");
    expect(urlEnc.ok).toBe(true);
    if (urlEnc.ok) {
      const urlDec = decodeUrlText(urlEnc.output, "component");
      expect(urlDec).toEqual({ ok: true, output: phrase });
    }
    expect(decodeUrlText("%E0%A4%ZZ").ok).toBe(false);

    const b64 = encodeBase64Utf8(phrase);
    const b64Dec = decodeBase64Utf8(b64);
    expect(b64Dec.ok && b64Dec.output).toBe(phrase);
    expect(decodeBase64Utf8("not-valid-b64!").ok).toBe(false);
    expect(decodeBase64Utf8("abc").ok).toBe(false);
  });

  it("Text Reverser reverses grapheme/Unicode characters, words per line, and line order cleanly", () => {
    expect(reverseText("Hello 🌍", "characters")).toBe("🌍 olleH");
    expect(reverseText("one two three\nfour five", "words")).toBe("three two one\nfive four");
    expect(reverseText("first\nsecond\nthird", "lines")).toBe("third\nsecond\nfirst");
  });
});
