/**
 * @file criticReview.js
 * @description AI critic reviewer: prompts for a Gemini model, topic (dropdown or
 * custom input), and review style checkboxes, generates a critical review with Gemini,
 * then creates and opens a formatted note under `-reports/-critics`.
 */

import {
  alert,
  createNote,
  deleteNote,
  generateContentWithRetry,
  insertNoteContent,
  openNote,
  prompt,
  requireApiKey,
  setStatus
} from "../api/index.js";
import {
  AI_DISCLAIMER,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_TOPIC,
  ERROR_MESSAGE_MAX_LENGTH,
  GEMINI_FLASH_LITE_CHAIN,
  PLUGIN_NAME,
  STATUS_MESSAGES,
  TAG_CRITIC_REPORTS,
  buildCriticPrompt,
  buildInputNotices,
  buildModelOptions,
  buildTopicInputs,
  resolveModel,
  resolveTopic
} from "../constants.js";
import { buildNoteTitle, formatStamp } from "../utils/datetime.js";
import { normalizePromptResult, toBoolean } from "../utils/coerce.js";
import { escapeMarkdownInline, sanitizeInline } from "../utils/security.js";

/**
 * Alerts the user about a failure, sanitizing the upstream message first.
 *
 * @param {object} app - Amplenote API object.
 * @param {string} summary - Fixed, trusted lead-in describing what failed.
 * @param {any} err - Caught error.
 * @returns {Promise<void>}
 */
async function alertFailure(app, summary, err) {
  const detail = sanitizeInline(err?.message, ERROR_MESSAGE_MAX_LENGTH);
  await alert(app, detail ? `${summary}\n\n${detail}` : summary, { preface: PLUGIN_NAME });
}

/**
 * Collects the model, topic (dropdown or custom), and review style flags from the user.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<{ model: string, topic: string, keepSimple: boolean, brainStorm: boolean, multiLevel: boolean, notices: string[] } | null>}
 */
async function collectOptions(app) {
  const inputs = [
    {
      label: "Gemini Model variants",
      type: "select",
      options: buildModelOptions(),
      value: DEFAULT_GEMINI_MODEL
    },
    ...buildTopicInputs(),
    { label: "Keep It Simple (Default: Extensive!)", type: "checkbox" },
    { label: "Brainstorm the Details", type: "checkbox" },
    { label: "Multi-level Explanation", type: "checkbox" }
  ];

  const result = await prompt(app, AI_DISCLAIMER, { inputs });
  const values = normalizePromptResult(result, inputs);
  if (!values) return null;

  // Values are positional; `normalizePromptResult` also supports label-keyed object results.
  const [model, selectedTopic, customTopic, keepSimple, brainStorm, multiLevel] = values;
  return {
    model: resolveModel(model),
    topic: resolveTopic(selectedTopic, customTopic),
    keepSimple: toBoolean(keepSimple),
    brainStorm: toBoolean(brainStorm),
    multiLevel: toBoolean(multiLevel),
    notices: buildInputNotices(customTopic)
  };
}

/**
 * Formats the generated critic review body with a compact metadata footer.
 *
 * @param {string} body - Generated markdown critique.
 * @param {object} [meta={}] - Metadata for the footer.
 * @param {string} [meta.topic] - Resolved topic name.
 * @param {string} [meta.model] - Model label used for generation.
 * @param {string} [meta.stamp] - Timestamp string (`YYMMDD_HHMMSS`).
 * @param {boolean} [meta.keepSimple=false] - Whether Keep It Simple was selected.
 * @param {boolean} [meta.brainStorm=false] - Whether Brainstorm the Details was selected.
 * @param {boolean} [meta.multiLevel=false] - Whether Multi-level Explanation was selected.
 * @returns {string} - Complete markdown note content.
 */
function formatCriticNote(body, meta = {}) {
  const {
    topic = DEFAULT_TOPIC,
    model = DEFAULT_GEMINI_MODEL,
    stamp = "",
    keepSimple = false,
    brainStorm = false,
    multiLevel = false
  } = meta ?? {};
  const cleanBody = String(body ?? "").trim();
  const metadata = [
    `> Topic: ${escapeMarkdownInline(topic)}.`,
    `> When: Reviewer_Critic_${stamp}.`,
    `> Model: ${escapeMarkdownInline(model)}.`,
    `> Keep It Simple: ${keepSimple}.`,
    `> Brainstorm the Details: ${brainStorm}.`,
    `> Multi-level Explanation: ${multiLevel}.`
  ].join("\n");

  return `${cleanBody}\n\n${metadata}`;
}

/**
 * Entry point for the `AI Critic Reviewer` app option. Wraps the flow in a final
 * safety net so a rejected `app.alert` (or any unexpected error) never escapes as
 * an unhandled rejection from the host handler.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<void>}
 */
export async function runCriticReview(app) {
  try {
    await runCriticReviewFlow(app);
  } catch (err) {
    try {
      await alertFailure(app, "Critic review could not complete.", err);
    } catch {
      // The alert itself failed; there is nothing else we can surface safely.
    }
  }
}

/**
 * Generates a critical review with Gemini and writes it into a new note under `-reports/-critics`.
 *
 * @param {object} app - Amplenote API object.
 * @returns {Promise<void>}
 */
async function runCriticReviewFlow(app) {
  const apiKey = await requireApiKey(app);
  if (!apiKey) return;

  let options;
  try {
    options = await collectOptions(app);
  } catch (err) {
    await alertFailure(app, "Could not read your critic review options.", err);
    return;
  }

  if (!options) {
    await alert(app, STATUS_MESSAGES.cancelled, { preface: PLUGIN_NAME });
    return;
  }

  if (options.notices.length) {
    await alert(app, options.notices.join("\n"), { preface: PLUGIN_NAME });
  }
  setStatus(app, "Generating your critic review note…");

  let generated;
  try {
    const models = [options.model, ...GEMINI_FLASH_LITE_CHAIN.filter((m) => m !== options.model)];
    generated = await generateContentWithRetry({
      apiKey,
      models,
      prompt: buildCriticPrompt(options)
    });
  } catch (err) {
    setStatus(app, "");
    await alertFailure(app, "Critic review generation failed.", err);
    return;
  }

  const { text, modelUsed } = generated;
  const modelLabel = modelUsed === options.model ? modelUsed : `${modelUsed} (fallback from ${options.model})`;

  const now = new Date();
  const stamp = formatStamp(now);
  const title = buildNoteTitle(options.topic, DEFAULT_TOPIC, now);
  const markdown = formatCriticNote(text, {
    topic: options.topic,
    model: modelLabel,
    stamp,
    keepSimple: options.keepSimple,
    brainStorm: options.brainStorm,
    multiLevel: options.multiLevel
  });

  setStatus(app, "Saving your critic review note…");

  let uuid;
  try {
    uuid = await createNote(app, title, [TAG_CRITIC_REPORTS]);
    if (typeof uuid !== "string" || !uuid.trim()) {
      throw new Error("Note creation returned no UUID.");
    }
    await insertNoteContent(app, uuid, markdown);
  } catch (err) {
    setStatus(app, "");
    let summary = "Could not create the critic review note.";
    if (uuid) {
      summary = `Could not write the critic review into the new note (${uuid}).`;
      try {
        const deleted = await deleteNote(app, uuid);
        summary +=
          deleted === false ? " An empty note may have been left behind." : " The empty note was removed.";
      } catch {
        summary += " An empty note may have been left behind.";
      }
    }
    await alertFailure(app, summary, err);
    return;
  }

  setStatus(app, "");

  try {
    await openNote(app, uuid);
  } catch (err) {
    await alertFailure(app, "Critic review saved, but the note could not be opened.", err);
    return;
  }

  await alert(app, STATUS_MESSAGES.completed, { preface: PLUGIN_NAME });
}
