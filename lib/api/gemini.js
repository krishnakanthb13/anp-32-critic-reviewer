/**
 * @file gemini.js
 * @description Google Gemini REST client (generativelanguage.googleapis.com).
 * Builds the request, applies a timeout, normalizes candidate/error shapes,
 * flags truncated generations, and retries transient failures across a Flash Lite
 * fallback chain under a bounded overall deadline.
 */

import {
  ERROR_MESSAGE_MAX_LENGTH,
  GEMINI_BASE_URL,
  GEMINI_FLASH_LITE_CHAIN,
  GEMINI_MAX_OUTPUT_TOKENS,
  GEMINI_MAX_RETRY_DELAY_MS,
  GEMINI_RETRY_ATTEMPTS,
  GEMINI_RETRY_DELAY_MS,
  GEMINI_SAFETY_SETTINGS,
  GEMINI_TEMPERATURE,
  GEMINI_TIMEOUT_MS,
  GEMINI_TOTAL_TIMEOUT_MS
} from "../constants.js";
import { assertHttpsUrl, assertSecureResponseUrl, sanitizeInline } from "../utils/security.js";

const RETRYABLE_STATUSES = new Set([0, 429, 500, 502, 503, 504]);
const TRUNCATION_REASONS = new Set(["MAX_TOKENS", "SAFETY", "RECITATION"]);

/**
 * Error carrying the HTTP status so callers can decide whether a retry is worthwhile.
 */
export class GeminiError extends Error {
  /**
   * @param {string} message - User-facing message.
   * @param {number} status - HTTP status code (0 for network/timeout failures).
   * @param {boolean} [retryable] - Explicit retry override; when omitted the status decides.
   */
  constructor(message, status, retryable) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
    this.retryable = retryable;
  }
}

/**
 * Parses a `Retry-After` header (seconds or HTTP date) into a bounded delay in ms.
 *
 * @param {any} value - Raw `Retry-After` header value.
 * @returns {number|undefined} - Delay in milliseconds, or undefined when absent/invalid.
 */
export function parseRetryAfter(value) {
  if (typeof value !== "string" || !value.trim()) return undefined;

  const trimmed = value.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) {
    if (seconds <= 0) return 0;
    return Math.min(seconds * 1000, GEMINI_MAX_RETRY_DELAY_MS);
  }

  const dateMs = Date.parse(trimmed);
  if (Number.isNaN(dateMs)) return undefined;
  return Math.min(Math.max(0, dateMs - Date.now()), GEMINI_MAX_RETRY_DELAY_MS);
}

/**
 * Whether a failed attempt should be retried.
 *
 * @param {unknown} err - Caught error.
 * @returns {boolean} - True for overload, throttling, network, or empty-response failures.
 */
export function isRetryable(err) {
  if (!(err instanceof GeminiError)) return false;
  return err.retryable === undefined ? RETRYABLE_STATUSES.has(err.status) : err.retryable;
}

/**
 * Whether a failed attempt should advance to the next model in the chain instead
 * of retrying (unknown, retired, or unsupported model ids).
 *
 * @param {unknown} err - Caught error.
 * @returns {boolean} - True when another model might succeed.
 */
export function warrantsModelFallback(err) {
  if (!(err instanceof GeminiError)) return false;
  if (err.status === 404) return true;
  return err.status === 400 && /not found|not supported/i.test(err.message);
}

/**
 * Extracts the concatenated text from a `generateContent` response, joining every
 * text part (responses may be split across parts) and skipping thought summaries.
 *
 * @param {object} data - Parsed API response.
 * @returns {string} - The text content, or an empty string when absent.
 */
export function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts
    .filter((part) => typeof part?.text === "string" && part?.thought !== true)
    .map((part) => part.text)
    .join("")
    .trim();
}

/**
 * Turns a failed Gemini response into a readable error message.
 *
 * @param {number} status - HTTP status code.
 * @param {object|null} data - Parsed response body, when available.
 * @returns {string} - A user-facing error message.
 */
export function describeError(status, data) {
  const apiMessage = sanitizeInline(data?.error?.message, ERROR_MESSAGE_MAX_LENGTH);
  const blocked = sanitizeInline(data?.promptFeedback?.blockReason, ERROR_MESSAGE_MAX_LENGTH);

  // A concrete block reason is more actionable than a generic status message.
  if (blocked) {
    return `Gemini blocked this request (${blocked}). Try a different topic.`;
  }
  if (status === 401 || status === 403) {
    return 'Gemini rejected the API key. Check the "Gemini API Key" setting in the plugin note.';
  }
  if (status === 429) {
    return "Gemini rate limit reached. Wait a moment or switch to a model with a higher free-tier limit.";
  }
  if (apiMessage) {
    return `Gemini error ${status}: ${apiMessage}`;
  }
  return `Gemini request failed with status ${status}.`;
}

/**
 * Appends a visible note when Gemini stopped before finishing, so a partial
 * generation is never saved as though it were complete.
 *
 * @param {string} text - Extracted response text.
 * @param {string} finishReason - Candidate finish reason.
 * @returns {string} - Text, with a truncation note when applicable.
 */
function applyFinishReason(text, finishReason) {
  if (!text || !TRUNCATION_REASONS.has(finishReason)) return text;

  const note =
    finishReason === "MAX_TOKENS"
      ? "_Note: Gemini stopped early after hitting the output token limit, so this review may be incomplete._"
      : `_Note: Gemini stopped this response early (${finishReason}), so this review may be incomplete._`;

  return `${text}\n\n> ${note}`;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function timeoutError(timeoutMs) {
  return new GeminiError(
    `Gemini did not respond within ${Math.round(timeoutMs / 1000)}s. Try again or pick a faster model.`,
    504
  );
}

/**
 * Rejects `promise` if it does not settle within `timeoutMs`. Used to bound the
 * response body read when the host does not honor an abort signal mid-body.
 *
 * @template T
 * @param {Promise<T>} promise - Work to bound.
 * @param {number} timeoutMs - Maximum wait in milliseconds.
 * @param {() => Error} onTimeout - Error factory invoked on timeout.
 * @returns {Promise<T>} - The resolved value.
 */
function withTimeout(promise, timeoutMs, onTimeout) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(onTimeout()), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function classifyEmptyResponse(data) {
  const reason = sanitizeInline(data?.candidates?.[0]?.finishReason, ERROR_MESSAGE_MAX_LENGTH);

  if (reason === "MAX_TOKENS") {
    return {
      message: "Gemini hit the output token limit before finishing. Try again or pick a model with a larger budget.",
      retryable: false
    };
  }
  if (reason === "SAFETY" || reason === "RECITATION") {
    return {
      message: `Gemini blocked this response (${reason}). Try a different topic.`,
      retryable: false
    };
  }
  return {
    message: "Gemini returned an empty response. Try again, or use a different topic or model.",
    retryable: true
  };
}

/**
 * Posts a prompt to Gemini once, for a single model.
 *
 * @param {object} params - Request parameters.
 * @param {string} params.apiKey - Google Generative Language API key.
 * @param {string} params.model - Model id, e.g. `gemini-3.1-flash-lite`.
 * @param {string} params.prompt - Prompt text.
 * @param {number} [params.maxOutputTokens=GEMINI_MAX_OUTPUT_TOKENS] - Output token ceiling.
 * @param {number} [params.temperature=GEMINI_TEMPERATURE] - Sampling temperature.
 * @param {number} [params.timeoutMs=GEMINI_TIMEOUT_MS] - Abort timeout in milliseconds.
 * @returns {Promise<string>} - Generated text (with a truncation note when cut short).
 * @throws {GeminiError} - On invalid parameters, network failure, timeout, or API rejection.
 */
export async function generateContent({
  apiKey,
  model,
  prompt,
  maxOutputTokens = GEMINI_MAX_OUTPUT_TOKENS,
  temperature = GEMINI_TEMPERATURE,
  timeoutMs = GEMINI_TIMEOUT_MS
}) {
  if (!apiKey) {
    throw new GeminiError('No Gemini API key configured. Add a "Gemini API Key" setting to the plugin note.', 401);
  }
  if (typeof model !== "string" || !model.trim()) {
    throw new GeminiError("No Gemini model specified.", 400);
  }
  if (typeof prompt !== "string" || !prompt.trim()) {
    throw new GeminiError("No prompt provided for Gemini generation.", 400);
  }

  const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;
  assertHttpsUrl(url);

  const generationConfig = { temperature, maxOutputTokens };
  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : GEMINI_TIMEOUT_MS;
  const startedAt = Date.now();

  let controller = null;
  let timer = null;

  try {
    if (typeof AbortController === "function") {
      controller = new AbortController();
      timer = setTimeout(() => controller.abort(), safeTimeoutMs);
    }

    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        redirect: "follow",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          safetySettings: GEMINI_SAFETY_SETTINGS,
          generationConfig
        }),
        signal: controller ? controller.signal : undefined
      });
    } catch (err) {
      if (err?.name === "AbortError") throw timeoutError(safeTimeoutMs);
      const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
      throw new GeminiError(detail ? `Could not reach Gemini: ${detail}` : "Could not reach Gemini.", 0);
    }

    try {
      assertSecureResponseUrl(response);
    } catch (err) {
      throw new GeminiError(err.message, 0, false);
    }

    let data = null;
    try {
      const remaining = Math.max(1, safeTimeoutMs - (Date.now() - startedAt));
      data = await withTimeout(response.json(), remaining, () => timeoutError(safeTimeoutMs));
    } catch (err) {
      if (err?.name === "AbortError") throw timeoutError(safeTimeoutMs);
      if (err instanceof GeminiError) throw err;
      data = null;
    }

    if (!response.ok) {
      const error = new GeminiError(describeError(response.status, data), response.status);
      if (response.status === 429) {
        const retryAfterMs = parseRetryAfter(response.headers?.get?.("retry-after"));
        if (retryAfterMs !== undefined) error.retryAfterMs = retryAfterMs;
      }
      throw error;
    }

    if (data?.promptFeedback?.blockReason) {
      throw new GeminiError(describeError(response.status, data), response.status);
    }

    const text = extractText(data);
    if (!text) {
      const { message, retryable } = classifyEmptyResponse(data);
      throw new GeminiError(message, response.status, retryable);
    }

    return applyFinishReason(text, data?.candidates?.[0]?.finishReason);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Generates content, retrying transient failures and falling back through a model chain
 * under a total deadline so the user is never left waiting indefinitely.
 *
 * @param {object} params - Request parameters, plus chain overrides.
 * @param {string[]} [params.models=GEMINI_FLASH_LITE_CHAIN] - Ordered model ids to try.
 * @param {number} [params.attempts=GEMINI_RETRY_ATTEMPTS] - Attempts per model.
 * @param {number} [params.retryDelayMs=GEMINI_RETRY_DELAY_MS] - Base delay between attempts.
 * @param {number} [params.totalTimeoutMs=GEMINI_TOTAL_TIMEOUT_MS] - Overall deadline across all models.
 * @returns {Promise<{ text: string, modelUsed: string }>} - Generated text and the model that produced it.
 * @throws {GeminiError} - Last error, annotated with the models attempted.
 */
export async function generateContentWithRetry({
  models = GEMINI_FLASH_LITE_CHAIN,
  attempts = GEMINI_RETRY_ATTEMPTS,
  retryDelayMs = GEMINI_RETRY_DELAY_MS,
  totalTimeoutMs = GEMINI_TOTAL_TIMEOUT_MS,
  ...params
}) {
  if (!Array.isArray(models) || !models.length) {
    throw new GeminiError("No Gemini models configured.", 0);
  }

  const perAttemptTimeoutMs =
    Number.isFinite(params.timeoutMs) && params.timeoutMs > 0 ? params.timeoutMs : GEMINI_TIMEOUT_MS;
  const effectiveTotalMs =
    Number.isFinite(totalTimeoutMs) && totalTimeoutMs > 0 ? totalTimeoutMs : GEMINI_TOTAL_TIMEOUT_MS;
  const deadline = Date.now() + effectiveTotalMs;

  let lastError = null;
  let deadlineHit = false;

  for (const model of models) {
    if (deadlineHit) break;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        lastError = new GeminiError(
          `Gemini did not respond within ${Math.round(effectiveTotalMs / 1000)}s across all models.`,
          504
        );
        deadlineHit = true;
        break;
      }

      try {
        const text = await generateContent({
          ...params,
          model,
          timeoutMs: Math.min(perAttemptTimeoutMs, remaining)
        });
        return { text, modelUsed: model };
      } catch (err) {
        lastError = err;

        if (warrantsModelFallback(err) || err.status === 504) break;
        if (!isRetryable(err)) throw err;

        if (attempt < attempts) {
          const retryAfterMs = Number.isFinite(err?.retryAfterMs) ? err.retryAfterMs : 0;
          const wait = Math.min(Math.max(retryDelayMs * attempt, retryAfterMs), GEMINI_MAX_RETRY_DELAY_MS);
          await delay(wait);
        }
      }
    }
  }

  const tried = models.join(", ");
  throw new GeminiError(
    `${lastError?.message || "Gemini request failed."} (Tried: ${tried}.)`,
    lastError?.status ?? 503
  );
}
