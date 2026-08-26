/**
 * reel-captions.js — caption sequencing for the opening film.
 *
 * The reel stacks three captions in one grid cell and cross-fades between
 * them. Which one is live is decided by invisible `.reel__step` markers in the
 * scroll track: the step crossing the middle of the viewport owns the overlay.
 * Add or remove a step in the markup and the sequence follows — there are no
 * scroll offsets hard-coded here.
 *
 * Under reduced motion there is no sequencing: every caption is shown and
 * readable at once, because the section is unpinned in that mode.
 */
export function initReelCaptions({ reel, reduce }) {
  if (!reel) return;

  const caps  = Array.from(document.querySelectorAll(".cap"));
  const steps = Array.from(document.querySelectorAll(".reel__step"));
  let liveCap = -1;

  function setCap(i) {
    if (i === liveCap) return;
    liveCap = i;
    caps.forEach(function (c, n) {
      const on = n === i;
      c.classList.toggle("is-live", on);
      /* Keep the three stacked captions from all being announced at once. */
      if (on) c.removeAttribute("aria-hidden");
      else c.setAttribute("aria-hidden", "true");
    });
    reel.classList.toggle("is-past", i > 0);
  }

  if (!reduce && steps.length) {
    const stepObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) setCap(Number(entry.target.dataset.step));
      });
    }, { rootMargin: "-50% 0px -50% 0px", threshold: 0 });
    steps.forEach(function (s) { stepObserver.observe(s); });
    setCap(0);
  } else {
    caps.forEach(function (c) {
      c.classList.add("is-live");
      c.removeAttribute("aria-hidden");
    });
  }
}
