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
 * NOTHING HERE MAY DEPEND ON requestAnimationFrame ALONE.
 * That rule is written in blood. rAF does not run in a backgrounded tab, in an
 * occluded or offscreen embed, or in several webviews — and when a scheduled
 * callback is dropped rather than run, any state that was set *before* the call
 * and cleared *inside* it stays set for good. The old loop gated scheduling on
 * `if (!rafId)` and cleared `rafId` at the top of the callback, so one dropped
 * frame left `rafId` permanently non-zero, `request()` permanently refused to
 * schedule, and the film froze on whatever frame it was showing — for the rest
 * of the page's life, with scrolling doing nothing. That is the "stuck on a
 * frame" bug. The loop below therefore has three independent ways to advance:
 *
 *   1. rAF, while it is running — the smooth path, and the only one that eases
 *   2. a watchdog timer, if a scheduled rAF has not fired in WATCHDOG_MS —
 *      timers are merely throttled in a hidden tab, never stopped, so this
 *      keeps the film tracking scroll even where rAF is dead
 *   3. `visibilitychange`, which resyncs and re-primes on the way back
 *
 * `sync()` is idempotent and every path funnels into it, so the three can
 * overlap freely and the worst case is a redundant seek to a frame already
 * being shown.
 *
 * options:
 *   section  the tall element whose scroll range maps to the clip
 *   video    the <video> to drive
 *   stage    the sticky child; used for the in-view check and failure state
 *   reduce   true when the reader prefers reduced motion (no scrubbing)
 *   defer    wait for window load before pulling the file down
 *   fps      source frame rate; sets the snap threshold. The two films do NOT
 *            share one: the reel is 24fps and the entrance is 10fps, and a
 *            threshold half a 24fps frame wide on a 10fps film just means the
 *            ease runs five extra iterations to land on a frame it was already
 *            showing. Defaults to 24.
 */
export function scrubFilm(options) {
  var section = options.section;
  var video   = options.video;
  var stage   = options.stage;
  var reduce  = options.reduce;
  var defer   = options.defer;
  if (!section || !video || !stage) return;

  var FPS = options.fps || 24;      /* source rate; sets the snap threshold */
  var HALF_FRAME = 0.5 / FPS;
  var EASE = 0.32;                  /* 0 = never moves, 1 = no smoothing */

  /* How long a scheduled frame may go unserviced before the timer takes over.
     Comfortably longer than a slow frame (so it never fights rAF on a healthy
     page) and far shorter than a reader notices a stopped film. */
  var WATCHDOG_MS = 250;

  var applied = -1, duration = 0;
  /* `queued` is the scheduling gate, NOT `rafId`. It is cleared by whichever
     path services the frame — the callback, the watchdog, or a visibility
     change — so a dropped rAF callback can never wedge it. `rafId` is kept
     only so a pending frame can be cancelled. */
  var queued = false, rafId = 0, watchdogId = 0;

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

  /* Whether the film is worth driving at all — measured from the rect on the
     spot, NOT cached from an IntersectionObserver.

     This used to be an observer flag, and it was the second half of the freeze.
     An IO callback is delivered during "update the rendering", the same step
     that runs rAF, so a hidden or occluded tab does not deliver it either. The
     flag would go false while the section was genuinely off screen, the tab
     would lose its rendering step before the observer could ever say otherwise,
     and the flag stayed false — so the loop refused to schedule and the film
     was frozen with no way back. Reading the rect costs one layout query that
     `progress()` is making anyway, and it cannot go stale.

     Fails OPEN when the viewport cannot be measured: an unmeasurable viewport
     is the situation where a wrong answer is unrecoverable, so guess "yes". */
  function onScreen() {
    var vh = window.innerHeight || document.documentElement.clientHeight;
    if (!vh) return true;
    var r = section.getBoundingClientRect();
    return r.bottom > 0 && r.top < vh;
  }

  /* Move the film one increment toward where the scroll says it should be.
     `ease` false snaps straight to the target instead of easing — the watchdog
     and the visibility handler use that, because by the time either of them is
     running there has been a visible gap and the honest thing is to land on the
     right frame at once rather than ease from a stale one.

     Returns true while there is still distance left to cover, which is what
     decides whether another frame is worth scheduling. */
  function sync(ease) {
    if (!duration) return false;

    var target = progress() * duration;
    var delta = target - applied;

    if (Math.abs(delta) < HALF_FRAME) {
      /* Close enough that easing further would seek to the same frame.
         Land on it exactly and stop burning frames. */
      if (applied !== target) {
        applied = target;
        seek(applied);
      }
      return false;
    }

    applied = ease ? applied + delta * EASE : target;
    seek(applied);
    return ease;
  }

  /* Every write to currentTime goes through here. Assigning it while the
     element is mid-seek is legal — the pending seek is simply retargeted — but
     a seek to the frame already showing is pure decode work, so identical
     writes are dropped. */
  var lastSought = -1;
  function seek(t) {
    if (t === lastSought) return;
    lastSought = t;
    video.currentTime = t;
  }

  function clearWatchdog() {
    if (watchdogId) { clearTimeout(watchdogId); watchdogId = 0; }
  }

  function frame() {
    rafId = 0;
    queued = false;
    clearWatchdog();
    if (sync(true)) request();
  }

  /* The watchdog fired, so the rAF we scheduled never ran. Service the frame
     from the timer instead and leave the gate open: if rAF is dead for good
     (hidden tab, occluded embed) every later scroll still lands here, and the
     film keeps tracking rather than freezing. */
  function timeout() {
    watchdogId = 0;
    queued = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (sync(false)) request();
  }

  function request() {
    if (queued || !duration || !onScreen()) return;
    queued = true;
    rafId = requestAnimationFrame(frame);
    clearWatchdog();
    watchdogId = setTimeout(timeout, WATCHDOG_MS);
  }

  /* Drop everything in flight and put the film exactly where the scroll is,
     with no easing. Used on the way back from a hidden tab and on resize. */
  function resync() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    clearWatchdog();
    queued = false;
    lastSought = -1;               /* force the seek even if the value matches */
    sync(false);
  }

  function start() {
    duration = video.duration;
    if (!duration || !isFinite(duration)) { duration = 0; return; }
    applied = progress() * duration;
    seek(applied);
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

  /* Coming back to the tab is the other half of the freeze.
     Chrome and Safari both suspend the decoder of a hidden, paused, muted
     video, and a suspended decoder accepts a `currentTime` write without ever
     painting it — so the film returns showing the frame it left on while its
     own currentTime says otherwise. Priming again is what wakes it; `resync()`
     then puts it where the scroll actually is, because the reader may well have
     scrolled the page while the tab was in the background. */
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || !duration) return;
    primed = false;
    prime();
    resync();
    request();
  });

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

  /* Scrolling clear of the film tears down whatever is in flight, so an
     offscreen section is not holding a frame open. It is an optimisation only:
     `onScreen()` in `request()` is the real gate, and it is measured rather
     than remembered, so this observer never failing to report costs nothing but
     one wasted frame. Nothing that matters is gated on it — see the note on
     `onScreen()` above, and the one in ARCHITECTURE.md about not putting an
     IntersectionObserver in the path of anything load-bearing. */
  new IntersectionObserver(function (entries) {
    if (entries[0].isIntersecting) {
      request();
    } else {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      clearWatchdog();
      queued = false;
    }
  }, { threshold: 0 }).observe(stage);

  window.addEventListener("scroll", request, { passive: true });
  /* A resize moves the whole mapping from scroll position to frame — the
     sticky's travel is derived from the viewport — so the film is put back on
     the right frame outright rather than eased toward it from the old one.
     Mobile toolbar collapse fires this constantly, and `resync()` is cheap
     when nothing actually moved: the seek is dropped as a duplicate. */
  window.addEventListener("resize", function () { resync(); request(); });
}
