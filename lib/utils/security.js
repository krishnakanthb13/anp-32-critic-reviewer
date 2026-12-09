/**
 * @file security.js
 * @description Defensive helpers for untrusted input: single-line text sanitizing for
 * model/user payloads, and transport verification for followed redirects. No app.* calls.
 */

const INVISIBLE_CHARS = /[\u00AD\u061C\u180E\u200B\uFEFF]/g;
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001F\u007F-\u009F\u200E\u200F\u2028-\u202F\u2066-\u2069]/g;

/**
 * Collapses untrusted text onto a single line and caps its length.
 *
 * @param {any} value - Candidate text from an untrusted source.
 * @param {number} [maxLength=500] - Maximum characters kept before truncating.
 * @returns {string} - Single-line text, or an empty string for non-strings.
 */
export function sanitizeInline(value, maxLength = 500) {
  if (typeof value !== "string") return "";
  if (maxLength <= 0) return "";

  const cleaned = value.replace(INVISIBLE_CHARS, "").replace(UNSAFE_CHARS, " ").replace(/\s+/g, " ").trim();
  const codePoints = Array.from(cleaned);
  if (codePoints.length <= maxLength) return cleaned;

  const truncated = codePoints.slice(0, Math.max(0, maxLength - 1)).join("");
  return `${truncated.trimEnd()}…`;
}

/**
 * Safely trims a value that is expected to be a string.
 *
 * @param {any} value - Candidate string.
 * @returns {string} - The trimmed string, or an empty string for non-strings.
 */
export function trimText(value) {
  return typeof value === "string" ? value.trim() : "";
}

const MARKDOWN_SPECIAL_CHARS = /([\\`*_[\]()#!|~])/g;

/**
 * Neutralizes Markdown and HTML syntax in untrusted text before it is embedded in
 * note markdown. Collapses newlines first so a value can never start a new block.
 *
 * @param {any} value - Untrusted text.
 * @returns {string} - Single-line text with Markdown/HTML constructs escaped.
 */
export function escapeMarkdownInline(value) {
  if (typeof value !== "string") return "";

  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return "";

  return normalized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\\/g, "\\\\")
    .replace(MARKDOWN_SPECIAL_CHARS, "\\$1");
}

/**
 * Verifies that an outbound request URL is well-formed and uses `https:` before
 * the request is sent, so a misconfigured endpoint cannot downgrade transport.
 *
 * @param {string} url - The request URL about to be called.
 * @returns {void}
 * @throws {Error} - When the URL is malformed or not `https:`.
 */
export function assertHttpsUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Refusing to call the provider with a malformed URL.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Refusing to call the provider over an insecure (non-HTTPS) URL.");
  }
}

/**
 * Verifies that a followed redirect chain ended on `https:`. This is a post-fetch
 * defense-in-depth check: `fetch` has already followed redirects, so it can only
 * stop the body from being read from an insecure endpoint, not the redirect itself.
 *
 * @param {object} response - A `fetch` response.
 * @returns {void}
 * @throws {Error} - When the final URL is malformed or not `https:`.
 */
export function assertSecureResponseUrl(response) {
  const finalUrl = response?.url;
  if (typeof finalUrl !== "string" || !finalUrl) return;

  let protocol;
  try {
    protocol = new URL(finalUrl).protocol;
  } catch {
    throw new Error("The provider returned a response with a malformed URL.");
  }

  if (protocol !== "https:") {
    throw new Error("The provider redirected to an insecure (non-HTTPS) URL. Request blocked.");
  }
}
