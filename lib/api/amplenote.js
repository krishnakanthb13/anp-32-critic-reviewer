/**
 * @file amplenote.js
 * @description Thin wrappers around the Amplenote `app.*` interface. This is the
 * only module besides the entry point that may touch `app`.
 */

import { PLUGIN_NAME, SETTING_API_KEY } from "../constants.js";

const MISSING_API_KEY_MESSAGE =
  'No Gemini API key found. Add a "Gemini API Key" setting to this plugin note (get one at https://aistudio.google.com/app/apikey), then try again.';

/**
 * Reads the Gemini API key from the plugin settings.
 *
 * @param {object} app - Amplenote API object.
 * @returns {string} - The trimmed key, or an empty string when unset or not a string.
 */
export function getApiKey(app) {
  const value = app?.settings?.[SETTING_API_KEY];
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Reads the API key, alerting the user once when it is missing.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<string|null>} - The key, or null after alerting when unset.
 */
export async function requireApiKey(app) {
  const apiKey = getApiKey(app);
  if (apiKey) return apiKey;

  await alert(app, MISSING_API_KEY_MESSAGE, { preface: PLUGIN_NAME });
  return null;
}

/**
 * Ensures an Amplenote `app` method exists before invoking it.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} method - Method name on `app`.
 * @returns {Function} - Bound or callable method reference.
 * @throws {Error} - When `app` or `app[method]` is missing.
 */
function requireAppMethod(app, method) {
  if (typeof app?.[method] !== "function") {
    throw new Error(`Amplenote API method "app.${method}" is unavailable.`);
  }
  return app[method].bind(app);
}

/**
 * Shows a message to the user.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} message - Message body.
 * @param {object} [options] - Extra `app.alert` options.
 * @returns {Promise<any>} - Selected action value, or null when dismissed.
 */
export async function alert(app, message, options = {}) {
  return requireAppMethod(app, "alert")(message, options);
}

export function setStatus(app, message) {
  const setStatusFn = app?.context?.setStatus;
  if (typeof setStatusFn !== "function") return;
  try {
    setStatusFn.call(app.context, message);
  } catch {
    // Status is purely cosmetic; ignore failures.
  }
}

/**
 * Prompts the user with input fields.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} message - Prompt message.
 * @param {object} options - `app.prompt` options including `inputs`.
 * @returns {Promise<any>} - Collected values, or null when cancelled.
 */
export async function prompt(app, message, options) {
  return requireAppMethod(app, "prompt")(message, options);
}

/**
 * Creates a note with the given name and tags.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} name - Note title.
 * @param {string[]} tags - Tags to apply.
 * @returns {Promise<string>} - UUID of the new note.
 */
export async function createNote(app, name, tags) {
  return requireAppMethod(app, "createNote")(name, tags);
}

/**
 * Validates that a note UUID is a non-empty string before calling note APIs.
 *
 * @param {string} uuid - Candidate note UUID.
 * @param {string} action - Action label for error context.
 * @returns {string} - Trimmed note UUID.
 * @throws {Error} - When the UUID is missing or blank.
 */
function assertNoteUuid(uuid, action) {
  const trimmed = typeof uuid === "string" ? uuid.trim() : "";
  if (!trimmed) {
    throw new Error(`Cannot ${action}: missing note UUID.`);
  }
  return trimmed;
}

/**
 * Appends markdown content to an existing note.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} uuid - Target note UUID.
 * @param {string} content - Markdown to insert.
 * @returns {Promise<void>}
 * @throws {Error} - When `uuid` is missing or blank.
 */
export async function insertNoteContent(app, uuid, content) {
  const safeUuid = assertNoteUuid(uuid, "insert note content");
  return requireAppMethod(app, "insertNoteContent")({ uuid: safeUuid }, content, { atEnd: true });
}

export async function deleteNote(app, uuid) {
  const safeUuid = assertNoteUuid(uuid, "delete note");
  return requireAppMethod(app, "deleteNote")({ uuid: safeUuid });
}

/**
 * Navigates the client to the given note.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} uuid - Target note UUID.
 * @returns {Promise<void>}
 * @throws {Error} - When `uuid` is missing or blank, or navigation is declined.
 */
export async function openNote(app, uuid) {
  const safeUuid = assertNoteUuid(uuid, "open note");
  const navigated = await requireAppMethod(app, "navigate")(`https://www.amplenote.com/notes/${encodeURIComponent(safeUuid)}`);
  if (navigated === false) {
    throw new Error("Amplenote declined to navigate to the note.");
  }
}
