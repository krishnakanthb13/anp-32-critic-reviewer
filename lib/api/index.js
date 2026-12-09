/**
 * @file index.js
 * @description Barrel exports for API client modules (`amplenote` and `gemini`).
 */

export { alert, createNote, getApiKey, insertNoteContent, openNote, prompt, requireApiKey } from "./amplenote.js";
export {
  GeminiError,
  describeError,
  extractText,
  generateContent,
  generateContentWithRetry,
  isRetryable,
  warrantsModelFallback
} from "./gemini.js";
