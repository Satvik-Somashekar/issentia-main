/**
 * header.js — the fixed header's two states.
 *
 * The header is transparent over the opening film and gains a blurred paper
 * backdrop once the reel is behind it. The switch is driven by an
 * IntersectionObserver watching a throwaway sentinel at the top of the
 * document — never a scroll listener, which would fire on every frame and do
 * layout reads in the middle of scrolling.
 */
export function initHeader(header) {
  if (!header) return;

  const sentinel = document.createElement("div");
  sentinel.setAttribute("aria-hidden", "true");
  sentinel.style.cssText =
    "position:absolute;top:0;left:0;width:1px;height:70vh;pointer-events:none;";
  document.body.appendChild(sentinel);

  new IntersectionObserver(function (entries) {
    header.classList.toggle("is-stuck", !entries[0].isIntersecting);
  }, { threshold: 0 }).observe(sentinel);
}
