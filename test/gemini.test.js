import { jest } from "@jest/globals";
import { GEMINI_MAX_RETRY_DELAY_MS } from "../lib/constants.js";
import {
  GeminiError,
  describeError,
  extractText,
  generateContent,
  generateContentWithRetry,
  isRetryable,
  parseRetryAfter,
  warrantsModelFallback
} from "../lib/api/gemini.js";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

function mockFetchResponse({ ok = true, status = 200, url = "https://generativelanguage.googleapis.com/v1beta", body = {} }) {
  global.fetch = jest.fn().mockResolvedValue({
    ok,
    status,
    url,
    json: jest.fn().mockResolvedValue(body)
  });
}

describe("gemini API — pure helpers", () => {
  test("Happy Path: extractText joins non-thought text parts", () => {
    const data = {
      candidates: [
        {
          content: {
            parts: [{ text: "thought", thought: true }, { text: "Part 1 " }, { text: "Part 2" }]
          }
        }
      ]
    };
    expect(extractText(data)).toBe("Part 1 Part 2");
  });

  test("Edge Cases: isRetryable and warrantsModelFallback classify GeminiError", () => {
    expect(isRetryable(new GeminiError("rate limit", 429))).toBe(true);
    expect(isRetryable(new GeminiError("bad request", 400))).toBe(false);
    expect(isRetryable(new Error("generic"))).toBe(false);

    expect(warrantsModelFallback(new GeminiError("not found", 404))).toBe(true);
    expect(warrantsModelFallback(new GeminiError("Model not supported", 400))).toBe(true);
    expect(warrantsModelFallback(new GeminiError("bad key", 401))).toBe(false);
  });

  test("Error Handling: describeError maps status codes and promptFeedback", () => {
    expect(describeError(401, null)).toContain("Gemini API Key");
    expect(describeError(429, null)).toContain("rate limit");
    expect(describeError(400, { promptFeedback: { blockReason: "SAFETY" } })).toContain("SAFETY");
    expect(describeError(500, { error: { message: "Internal" } })).toBe("Gemini error 500: Internal");
  });

  test("Error Handling: a block reason wins over a 403 auth message", () => {
    const message = describeError(403, { promptFeedback: { blockReason: "SAFETY" } });
    expect(message).toContain("blocked");
    expect(message).not.toContain("API key");
  });

  test("Edge Cases: parseRetryAfter handles seconds, dates, and garbage", () => {
    expect(parseRetryAfter("2")).toBe(2000);
    expect(parseRetryAfter("0")).toBe(0);
    expect(parseRetryAfter("9999")).toBe(GEMINI_MAX_RETRY_DELAY_MS);
    expect(parseRetryAfter("not-a-date")).toBeUndefined();
    expect(parseRetryAfter("")).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});

describe("gemini API — generateContent & generateContentWithRetry", () => {
  test("Happy Path: posts to Gemini with x-goog-api-key header and returns text", async () => {
    mockFetchResponse({
      body: { candidates: [{ content: { parts: [{ text: "Critique body" }] } }] }
    });

    const text = await generateContent({
      apiKey: "key-123",
      model: "gemini-3.1-flash-lite",
      prompt: "Analyze remote work"
    });

    expect(text).toBe("Critique body");
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toContain("gemini-3.1-flash-lite:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("key-123");
  });

  test("Data integrity: partial text with MAX_TOKENS is not saved silently", async () => {
    mockFetchResponse({
      body: {
        candidates: [
          { finishReason: "MAX_TOKENS", content: { parts: [{ text: "Partial critique" }] } }
        ]
      }
    });

    const text = await generateContent({ apiKey: "k", model: "m", prompt: "p" });
    expect(text).toContain("Partial critique");
    expect(text).toMatch(/output token limit/i);
  });

  test("Error Handling: rejects missing apiKey, model, or prompt before fetch", async () => {
    global.fetch = jest.fn();
    await expect(generateContent({ apiKey: "", model: "m", prompt: "p" })).rejects.toThrow("No Gemini API key");
    await expect(generateContent({ apiKey: "k", model: "", prompt: "p" })).rejects.toThrow("No Gemini model");
    await expect(generateContent({ apiKey: "k", model: "m", prompt: "" })).rejects.toThrow("No prompt");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("Error Handling: maps an aborted fetch to a timeout error", async () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    global.fetch = jest.fn().mockRejectedValue(abort);

    await expect(generateContent({ apiKey: "k", model: "m", prompt: "p" })).rejects.toThrow(/did not respond/i);
  });

  test("Error Handling: bounds a stalled response body read", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      url: "https://generativelanguage.googleapis.com/v1beta",
      json: () => new Promise(() => {})
    });

    await expect(
      generateContent({ apiKey: "k", model: "m", prompt: "p", timeoutMs: 5 })
    ).rejects.toThrow(/did not respond/i);
  });

  test("Error Handling / Regression: falls back to second model on 404", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({ error: { message: "not found" } })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({
          candidates: [{ content: { parts: [{ text: "Fallback critique" }] } }]
        })
      });

    const result = await generateContentWithRetry({
      apiKey: "key-123",
      models: ["gemini-missing", "gemini-3.1-flash-lite"],
      prompt: "Analyze AI",
      retryDelayMs: 1
    });

    expect(result).toEqual({ text: "Fallback critique", modelUsed: "gemini-3.1-flash-lite" });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test("Retry: retries a transient 500 and then succeeds", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({ error: { message: "overloaded" } })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({
          candidates: [{ content: { parts: [{ text: "Recovered critique" }] } }]
        })
      });

    const result = await generateContentWithRetry({
      apiKey: "k",
      models: ["gemini-3.1-flash-lite"],
      prompt: "p",
      attempts: 2,
      retryDelayMs: 1
    });

    expect(result).toEqual({ text: "Recovered critique", modelUsed: "gemini-3.1-flash-lite" });
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  test("Retry: an empty response retries and can fall to the next model", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({ candidates: [{ content: { parts: [] } }] })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({ candidates: [{ content: { parts: [] } }] })
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        url: "https://generativelanguage.googleapis.com/v1beta",
        json: jest.fn().mockResolvedValue({
          candidates: [{ content: { parts: [{ text: "Second model" }] } }]
        })
      });

    const result = await generateContentWithRetry({
      apiKey: "k",
      models: ["gemini-a", "gemini-b"],
      prompt: "p",
      attempts: 2,
      retryDelayMs: 1
    });

    expect(result).toEqual({ text: "Second model", modelUsed: "gemini-b" });
  });
});
