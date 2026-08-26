/**
 * env.js — one-line environment facts the rest of the scripts share.
 *
 * Read once at startup rather than per module, so every feature agrees on the
 * same answer for a given page load.
 */

/** True when the reader has asked the OS to reduce motion. */
export const prefersReducedMotion =
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
