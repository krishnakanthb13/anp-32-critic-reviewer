/**
 * @file gemini.js
 * @description Google Gemini REST client (generativelanguage.googleapis.com).
 * Builds the request, applies a timeout, normalizes candidate/error shapes,
 * and retries transient failures across a Flash Lite fallback chain.
 */

import {
  ERROR_MESSAGE_MAX_LENGTH,
  GEMINI_BASE_URL,
  GEMINI_FLASH_LITE_CHAIN,
  GEMINI_MAX_OUTPUT_TOKENS,
  GEMINI_RETRY_ATTEMPTS,
  GEMINI_RETRY_DELAY_MS,
  GEMINI_SAFETY_SETTINGS,
  GEMINI_TEMPERATURE,
  GEMINI_TIMEOUT_MS
} from "../constants.js";
import { assertSecureResponseUrl, sanitizeInline } from "../utils/security.js";

const RETRYABLE_STATUSES = new Set([0, 429, 500, 502, 503, 504]);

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

  if (status === 401 || status === 403) {
    return 'Gemini rejected the API key. Check the "Gemini API Key" setting in the plugin note.';
  }
  if (status === 429) {
    return "Gemini rate limit reached. Wait a moment or switch to a model with a higher free-tier limit.";
  }
  if (blocked) {
    return `Gemini blocked this request (${blocked}). Try a different topic.`;
  }
  if (apiMessage) {
    return `Gemini error ${status}: ${apiMessage}`;
  }
  return `Gemini request failed with status ${status}.`;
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
 * @returns {Promise<string>} - Generated text.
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
  const generationConfig = { temperature, maxOutputTokens };

  const safeTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : GEMINI_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), safeTimeoutMs);

  try {
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          safetySettings: GEMINI_SAFETY_SETTINGS,
          generationConfig
        }),
        signal: controller.signal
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
      data = await response.json();
    } catch (err) {
      if (err?.name === "AbortError") throw timeoutError(safeTimeoutMs);
      data = null;
    }

    if (!response.ok) {
      throw new GeminiError(describeError(response.status, data), response.status);
    }

    if (data?.promptFeedback?.blockReason) {
      throw new GeminiError(describeError(response.status, data), response.status);
    }

    const text = extractText(data);
    if (!text) {
      const { message, retryable } = classifyEmptyResponse(data);
      throw new GeminiError(message, response.status, retryable);
    }

    return text;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generates content, retrying transient failures and falling back through a model chain.
 *
 * @param {object} params - Request parameters, plus chain overrides.
 * @param {string[]} [params.models=GEMINI_FLASH_LITE_CHAIN] - Ordered model ids to try.
 * @param {number} [params.attempts=GEMINI_RETRY_ATTEMPTS] - Attempts per model.
 * @param {number} [params.retryDelayMs=GEMINI_RETRY_DELAY_MS] - Base delay between attempts.
 * @returns {Promise<{ text: string, modelUsed: string }>} - Generated text and the model that produced it.
 * @throws {GeminiError} - Last error, annotated with the models attempted.
 */
export async function generateContentWithRetry({
  models = GEMINI_FLASH_LITE_CHAIN,
  attempts = GEMINI_RETRY_ATTEMPTS,
  retryDelayMs = GEMINI_RETRY_DELAY_MS,
  ...params
}) {
  if (!Array.isArray(models) || !models.length) {
    throw new GeminiError("No Gemini models configured.", 0);
  }

  let lastError = null;

  for (const model of models) {
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const text = await generateContent({ ...params, model });
        return { text, modelUsed: model };
      } catch (err) {
        lastError = err;

        if (warrantsModelFallback(err)) break;
        if (!isRetryable(err)) throw err;

        if (attempt < attempts) {
          await delay(retryDelayMs * attempt);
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
