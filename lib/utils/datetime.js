/**
 * @file datetime.js
 * @description Pure date/time formatting helpers for critic review note names and metadata.
 */

import { DEFAULT_TOPIC } from "../constants.js";
import { trimText } from "./security.js";

const pad = (value) => String(value).padStart(2, "0");

/**
 * Builds a compact `YYMMDD_HHMMSS` stamp used in generated note titles and metadata.
 * Falls back to the current time if `date` is not a valid `Date`.
 *
 * @param {Date} [date=new Date()] - The moment to stamp.
 * @returns {string} - The stamp, e.g. `261209_100000`.
 */
export function formatStamp(date = new Date()) {
  const validDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const yymmdd = `${pad(validDate.getFullYear() % 100)}${pad(validDate.getMonth() + 1)}${pad(validDate.getDate())}`;
  const hhmmss = `${pad(validDate.getHours())}${pad(validDate.getMinutes())}${pad(validDate.getSeconds())}`;
  return `${yymmdd}_${hhmmss}`;
}

/**
 * Builds the note title for AI-generated critic reviews: `<Topic> — <stamp>`.
 *
 * @param {string} topic - The topic supplied by the user (may be empty).
 * @param {string} [fallback=DEFAULT_TOPIC] - Title used when the topic is blank.
 * @param {Date} [date=new Date()] - The moment to stamp.
 * @returns {string} - The composed note title.
 */
export function buildNoteTitle(topic, fallback = DEFAULT_TOPIC, date = new Date()) {
  const subject = trimText(topic) || trimText(fallback) || DEFAULT_TOPIC;
  return `${subject} — ${formatStamp(date)}`;
}
