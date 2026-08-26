/**
 * scrub-film.js — the scroll-scrubbed film engine.
 *
 * Drives both films on the page. Neither is ever played: each one's frame is a
 * pure function of how far the reader is through its section, so scrolling
 * down runs it forward, scrolling up runs it backward, and stopping holds the
 * frame exactly where you stopped.
 *
 * Two details make this smooth rather than janky:
 *   - both assets are encoded all-intra (every frame a keyframe), so a seek is
 *     a single frame decode instead of a decode from the last keyframe. See
 *     REBUILD-VIDEO.md — re-encoding with a normal GOP breaks the feel.
 *   - the applied time eases toward the target rather than snapping, which
 *     absorbs trackpad and momentum jitter. It still lands on the exact frame:
 *     the ease snaps once it is within half a frame.
 *
 * options:
 *   section  the tall element whose scroll range maps to the clip
 *   video    the <video> to drive
 *   stage    the sticky child; used for the in-view check and failure state
 *   reduce   true when the reader prefers reduced motion (no scrubbing)
 *   defer    wait for window load before pulling the file down
 */
export function scrubFilm(options) {
  var section = options.section;
  var video   = options.video;
  var stage   = options.stage;
  var reduce  = options.reduce;
  var defer   = options.defer;
  if (!section || !video || !stage) return;

  var FPS = 24;                     /* source rate; sets the snap threshold */
  var HALF_FRAME = 0.5 / FPS;
  var EASE = 0.32;                  /* 0 = never moves, 1 = no smoothing */

  var applied = -1, duration = 0, rafId = 0;
  /* Starts true on purpose. The observer below only ever turns this OFF, so if
     it never reports, the scrub still runs. Gating it the other way round meant
     one missed callback froze the film for good. Fail open, not closed. */
  var inView = true;

  /* 0 -> 1 across the distance the sticky stays pinned. Read live, so it
     survives resizes and mobile toolbar collapse with nothing cached. */
  function progress() {
    /* innerHeight can read 0 in embedded/backgrounded contexts, which would
       make travel negative and silently freeze the film on frame 0. */
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var travel = section.offsetHeight - vh;
    if (travel <= 0) return 0;
    var p = -section.getBoundingClientRect().top / travel;
    return p < 0 ? 0 : (p > 1 ? 1 : p);
  }

  function step() {
    rafId = 0;
    if (!duration) return;

    var target = progress() * duration;
    var delta = target - applied;

    if (Math.abs(delta) < HALF_FRAME) {
      /* Close enough that easing further would seek to the same frame.
         Land on it exactly and stop burning frames. */
      if (applied !== target) {
        applied = target;
        video.currentTime = applied;
      }
      return;
    }

    applied += delta * EASE;
    video.currentTime = applied;
    if (inView) rafId = requestAnimationFrame(step);
  }

  function request() {
    if (!rafId && inView && duration) rafId = requestAnimationFrame(step);
  }

  function start() {
    duration = video.duration;
    if (!duration || !isFinite(duration)) { duration = 0; return; }
    applied = progress() * duration;
    video.currentTime = applied;
    request();
  }

  /* Honest failure state, same contract the image frames use. */
  var flagMissing = function () { stage.classList.add("is-missing"); };
  video.addEventListener("error", flagMissing);
  Array.prototype.forEach.call(video.querySelectorAll("source"), function (src) {
    src.addEventListener("error", function () {
      if (video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) flagMissing();
    });
  });

  if (reduce) {
    /* No scrubbing — the section is unpinned in this mode, so the film simply
       rests on its first frame. */
    video.pause();
    return;
  }

  video.muted = true;
  video.pause();

  /* Safari will not paint a seeked frame on a video whose decoder has never
     been started. A play/pause the moment metadata lands primes it; the
     first touch is a second chance if that was refused. */
  var primed = false;
  function prime() {
    if (primed) return;
    primed = true;
    var attempt = video.play();
    /* Pause in the SAME tick. Waiting on the promise would let the film run
       until it resolved. The promise then rejects with AbortError, which is
       exactly what we want and is not an error worth surfacing. */
    video.pause();
    if (attempt && typeof attempt.catch === "function") { attempt.catch(function () {}); }
  }

  /* The scrub needs the whole file buffered or seeking stalls mid-drag, but
     two films at once is 5 MB. The hero loads immediately; the second waits
     until the reader is within about a screen and a half of it. */
  var loadStarted = false;
  function beginLoad() {
    if (loadStarted) return;
    loadStarted = true;
    video.preload = "auto";
    video.load();
  }

  if (video.readyState >= 1) { prime(); start(); }
  video.addEventListener("loadedmetadata", function () { prime(); start(); });
  /* readyState 1 means duration is known but no frame has been decoded, so a
     seek made then can land without painting. Once there is frame data, put
     the film back where the scroll actually is. */
  video.addEventListener("loadeddata", function () { prime(); start(); });
  window.addEventListener("touchstart", prime, { once: true, passive: true });

  /* The reel loads at once — it is the first thing on screen.
     A deferred film starts its download when the reader gets within about a
     screen and a half of it, which on a phone is the difference between a 3.5
     MB first load and a 3.5 MB one nobody waits for.
     This was once gated on an IntersectionObserver alone, and a single missed
     callback left the film unloaded and unscrubbable forever. So the proximity
     check is a HINT, not a gate: a timer runs alongside it and loads the film
     regardless once the page has been up long enough. Whichever fires first
     wins, beginLoad() is idempotent, and nothing can leave the film dead. */
  var DEFER_FALLBACK_MS = 9000;

  if (defer) {
    var proximity = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      proximity.disconnect();
      beginLoad();
    }, { rootMargin: "150% 0px 150% 0px", threshold: 0 });
    proximity.observe(stage);

    var armFallback = function () {
      setTimeout(function () { proximity.disconnect(); beginLoad(); }, DEFER_FALLBACK_MS);
    };
    if (document.readyState === "complete") armFallback();
    else window.addEventListener("load", armFallback, { once: true });
  } else {
    beginLoad();
  }

  /* Only run the loop while the film is actually on screen. */
  new IntersectionObserver(function (entries) {
    inView = entries[0].isIntersecting;
    if (inView) request();
    else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }, { threshold: 0 }).observe(stage);

  window.addEventListener("scroll", request, { passive: true });
  window.addEventListener("resize", request);
}
