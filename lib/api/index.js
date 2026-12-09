/**
 * @file index.js
 * @description Barrel exports for API client modules (`amplenote` and `gemini`).
 */

export {
  alert,
  createNote,
  deleteNote,
  getApiKey,
  insertNoteContent,
  openNote,
  prompt,
  requireApiKey,
  setStatus
} from "./amplenote.js";
export {
  GeminiError,
  describeError,
  extractText,
  generateContent,
  generateContentWithRetry,
  isRetryable,
  warrantsModelFallback
} from "./gemini.js";
