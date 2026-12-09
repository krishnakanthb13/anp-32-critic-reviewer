import { DEFAULT_TOPIC } from "../lib/constants.js";
import { buildNoteTitle, formatStamp } from "../lib/utils/datetime.js";
import { normalizePromptResult, toBoolean } from "../lib/utils/coerce.js";
import { assertHttpsUrl, assertSecureResponseUrl, sanitizeInline, trimText } from "../lib/utils/security.js";

describe("utils/security — sanitizeInline & trimText", () => {
  test("Happy Path: collapses whitespace and trims", () => {
    expect(sanitizeInline("  hello   world \n next  ")).toBe("hello world next");
    expect(trimText("  abc  ")).toBe("abc");
  });

  test("Edge Cases: handles non-strings, zero maxLength, and truncation", () => {
    expect(sanitizeInline(null)).toBe("");
    expect(sanitizeInline(123)).toBe("");
    expect(sanitizeInline("hello", 0)).toBe("");
    expect(sanitizeInline("abcdef", 4)).toBe("abc…");
    expect(trimText(undefined)).toBe("");
  });

  test("Security: strips invisible and control characters", () => {
    expect(sanitizeInline("a\u200Bb\u0007c\u202Ed")).toBe("ab c d");
  });

  test("Edge Cases: counts code points, so astral characters are not over-truncated", () => {
    const emoji = "😀".repeat(150);
    expect(sanitizeInline(emoji, 200)).toBe(emoji);

    const truncated = sanitizeInline(emoji, 100);
    expect(Array.from(truncated).length).toBeLessThanOrEqual(100);
    expect(truncated.endsWith("…")).toBe(true);
  });
});

describe("utils/security — assertHttpsUrl & assertSecureResponseUrl", () => {
  test("Happy Path: allows https URLs and responses without url", () => {
    expect(() => assertHttpsUrl("https://generativelanguage.googleapis.com/v1beta")).not.toThrow();
    expect(() => assertSecureResponseUrl({ url: "https://generativelanguage.googleapis.com/v1beta" })).not.toThrow();
    expect(() => assertSecureResponseUrl({})).not.toThrow();
  });

  test("Error Handling: rejects non-https or malformed URLs", () => {
    expect(() => assertHttpsUrl("http://example.com")).toThrow("insecure");
    expect(() => assertHttpsUrl("not-a-url")).toThrow("malformed");
    expect(() => assertSecureResponseUrl({ url: "http://example.com" })).toThrow("insecure");
    expect(() => assertSecureResponseUrl({ url: "not-a-url" })).toThrow("malformed");
  });
});

describe("utils/coerce — toBoolean", () => {
  test("Happy Path: preserves real booleans and numbers", () => {
    expect(toBoolean(true)).toBe(true);
    expect(toBoolean(false)).toBe(false);
    expect(toBoolean(1)).toBe(true);
    expect(toBoolean(0)).toBe(false);
  });

  test("Edge Cases: parses string checkboxes without the Boolean('false') trap", () => {
    expect(toBoolean("false")).toBe(false);
    expect(toBoolean("0")).toBe(false);
    expect(toBoolean("off")).toBe(false);
    expect(toBoolean("")).toBe(false);
    expect(toBoolean("true")).toBe(true);
    expect(toBoolean("on")).toBe(true);
    expect(toBoolean("  checked  ")).toBe(true);
  });

  test("Edge Cases: treats an unknown non-empty label as checked", () => {
    expect(toBoolean("Keep It Simple (Default: Extensive!)")).toBe(true);
    expect(toBoolean(undefined)).toBe(false);
    expect(toBoolean(null)).toBe(false);
  });
});

describe("utils/coerce — normalizePromptResult", () => {
  const inputs = [
    { label: "Model" },
    { label: "Topic" },
    { label: "Keep" }
  ];

  test("Happy Path: passes arrays through and returns null on cancel", () => {
    const values = ["a", "b", true];
    expect(normalizePromptResult(values, inputs)).toBe(values);
    expect(normalizePromptResult(null, inputs)).toBeNull();
    expect(normalizePromptResult(undefined, inputs)).toBeNull();
  });

  test("Edge Cases: reads label-keyed objects by label, then by index", () => {
    expect(normalizePromptResult({ Model: "m", Topic: "t", Keep: true }, inputs)).toEqual(["m", "t", true]);
    expect(normalizePromptResult({ 0: "m", 1: "t", 2: false }, inputs)).toEqual(["m", "t", false]);
  });

  test("Edge Cases: wraps a lone primitive answer", () => {
    expect(normalizePromptResult(true, [{ label: "Only" }])).toEqual([true]);
  });
});

describe("utils/datetime — formatStamp & buildNoteTitle", () => {
  test("Happy Path: formats deterministic timestamp and note title", () => {
    const date = new Date(2026, 11, 9, 10, 5, 7);
    expect(formatStamp(date)).toBe("261209_100507");
    expect(buildNoteTitle("Electric Vehicles", DEFAULT_TOPIC, date)).toBe("Electric Vehicles — 261209_100507");
  });

  test("Edge Cases: falls back for blank topic and invalid Date", () => {
    const date = new Date(2026, 11, 9, 10, 5, 7);
    expect(buildNoteTitle("   ", DEFAULT_TOPIC, date)).toBe(`${DEFAULT_TOPIC} — 261209_100507`);
    expect(formatStamp(new Date("invalid"))).toMatch(/^\d{6}_\d{6}$/);
  });
});
