import { DEFAULT_TOPIC } from "../lib/constants.js";
import { buildNoteTitle, formatStamp } from "../lib/utils/datetime.js";
import { assertSecureResponseUrl, sanitizeInline, trimText } from "../lib/utils/security.js";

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
});

describe("utils/security — assertSecureResponseUrl", () => {
  test("Happy Path: allows https URLs and responses without url", () => {
    expect(() => assertSecureResponseUrl({ url: "https://generativelanguage.googleapis.com/v1beta" })).not.toThrow();
    expect(() => assertSecureResponseUrl({})).not.toThrow();
  });

  test("Error Handling: rejects non-https or malformed URLs", () => {
    expect(() => assertSecureResponseUrl({ url: "http://example.com" })).toThrow("insecure");
    expect(() => assertSecureResponseUrl({ url: "not-a-url" })).toThrow("malformed");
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
