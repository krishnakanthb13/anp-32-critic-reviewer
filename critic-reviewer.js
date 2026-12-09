/**
 * @file critic-reviewer.js
 * @description Amplenote Plugin: Critic Reviewer (anp-32-critic-reviewer)
 * Generates an AI critical review & devil's advocate note powered by Gemini.
 */

import { runCriticReview } from "./lib/features/criticReview.js";

const plugin = {
  appOption: {
    "AI Critic Reviewer": runCriticReview
  }
};

export default plugin;
