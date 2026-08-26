/**
 * story.js — the sticky visual stage and its narrative beats.
 *
 * On desktop the story is a two-column read: a photograph pinned on the left,
 * five beats scrolling past on the right. The beat crossing the middle band of
 * the viewport decides which photograph is showing and how far the sage
 * progress rule has advanced.
 *
 * On mobile the stage is hidden by CSS and each beat carries its own image, so
 * this still runs but drives nothing visible except the `.is-live` class.
 *
 * Three of the five slots hold a film rather than a photograph. This module
 * does not know that: it reports the live beat through `onLive` and the films
 * are somebody else's problem (scripts/story-clips.js).
 */
export function initStory({ reduce, onLive }) {
  const beats    = Array.from(document.querySelectorAll(".beat"));
  const plates   = Array.from(document.querySelectorAll(".plate"));
  const progress = document.getElementById("progress");
  if (!beats.length) return;

  let live = -1;

  function setLive(i) {
    if (i === live) return;
    live = i;
    beats.forEach(function (b, n) { b.classList.toggle("is-live", n === i); });
    plates.forEach(function (p, n) { p.classList.toggle("is-live", n === i); });
    if (progress) {
      progress.style.transform = "scaleY(" + ((i + 1) / beats.length) + ")";
    }
    /* Handed out rather than read back off the DOM: three of the visual slots
       are films, and whoever owns them needs to know which beat won without
       ever querying for this module's elements. */
    if (onLive) onLive(i);
  }

  const beatObserver = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) setLive(Number(entry.target.dataset.beat));
    });
  }, { rootMargin: "-45% 0px -45% 0px", threshold: 0 });

  beats.forEach(function (b) { beatObserver.observe(b); });
  setLive(0);

  if (reduce) {
    beatObserver.disconnect();
    beats.forEach(function (b) { b.classList.add("is-live"); });
  }
}
