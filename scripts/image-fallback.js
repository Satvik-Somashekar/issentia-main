/**
 * image-fallback.js — honest failure state for every image slot.
 *
 * If a photograph fails to load, its frame says so rather than leaving a
 * silent empty box that looks like a layout bug. The films use the same
 * contract via `.is-missing` on their stage (see scrub-film.js).
 *
 * Bound once, on the live HTMLCollection of images, so it covers every slot
 * without a per-image attribute in the markup.
 */
export function initImageFallback() {
  Array.prototype.forEach.call(document.images, function (img) {
    img.addEventListener("error", function () {
      const host = img.closest(".frame") || img.closest(".plate");
      if (host) host.classList.add("is-missing");
    });
  });
}
