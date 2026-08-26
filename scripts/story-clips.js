/**
 * story-clips.js — the three films inside the story's visual slot.
 *
 * These are the opposite of the reel and the entrance. Those two are SCRUBBED:
 * never played, every frame a function of scroll, which is why they are encoded
 * all-intra. These three are simply PLAYED — ordinary encodes, looping, and the
 * only thing scroll decides is *which* one is running.
 *
 * One `.clip` is a self-contained surface: a video, a pointer that replaces the
 * arrow while you are over it, and two controls. There are six of them in the
 * document but only three can ever be laid out at once — the sticky stage is
 * desktop-only and each beat's own figure is mobile-only, so a clip that is
 * `display: none` is skipped entirely and never downloads its film.
 *
 * Three rules the browser imposes, and how they are met here:
 *
 *  - Autoplay is only allowed while muted. Every film therefore starts muted,
 *    and sound is opt-in through the control.
 *  - Unmuting is only allowed after a real gesture, which the control is.
 *  - `play()` returns a promise that can reject (a background tab, a policy
 *    that moved). Every call is caught; a rejection while unmuted falls back to
 *    muted rather than leaving a dead frame on screen.
 *
 * Sound is one flag for the whole page, not one per film: turn it on once and
 * the next film to come round is audible too, which is what a reader who asked
 * for sound means. Only the live film is ever unmuted.
 */

/* A pointer that can hover is the only one that has an arrow worth replacing. */
const FINE_POINTER = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

export function initStoryClips({ reduce }) {
  const roots = Array.from(document.querySelectorAll(".clip"));
  if (!roots.length) return { setLive: function () {} };

  const cursor = document.getElementById("clipCursor");
  const cursorLabel = cursor && cursor.querySelector(".clip-cursor__label");
  const useCursor = Boolean(cursor) && FINE_POINTER && !reduce;
  if (useCursor) document.documentElement.classList.add("has-clip-cursor");

  let soundOn = false;
  let live = -1;
  let hovering = null;

  const clips = roots.map(function (root) {
    return {
      root:  root,
      index: Number(root.dataset.clip),
      video: root.querySelector("video"),
      play:  root.querySelector("[data-clip-play]"),
      sound: root.querySelector("[data-clip-sound]"),
      /* Set when the reader pauses this film by hand. Scrolling away and back
         must not undo that: an explicit pause outranks the scroll position. */
      held:   false,
      loaded: false,
      /* Whether this clip is within reach of the viewport. The story names beat
         0 live the moment the page boots, and acting on that alone pulled a 3 MB
         film down before the reader had scrolled a pixel. See the observer at
         the foot of this file. */
      near:   false
    };
  });

  /* `display: none` has no offset parent. That single check is what keeps the
     desktop pair and the mobile pair from both loading their film. */
  function laidOut(c) { return c.video.offsetParent !== null; }

  function load(c) {
    if (c.loaded || !laidOut(c)) return;
    c.loaded = true;
    c.video.preload = "auto";
    c.video.load();
  }

  function start(c) {
    load(c);
    if (!c.loaded) return;
    c.video.muted = !(soundOn && c.index === live);
    const p = c.video.play();
    if (p && p.catch) {
      p.catch(function () {
        /* Almost always the unmuted-autoplay rule. Drop the sound rather than
           the film, and put the control back where it belongs. */
        if (!c.video.muted) {
          soundOn = false;
          c.video.muted = true;
          paint();
          const retry = c.video.play();
          if (retry && retry.catch) retry.catch(function () {});
        }
      });
    }
  }

  function stop(c) {
    if (!c.video.paused) c.video.pause();
  }

  /** Called by the story when a different beat takes the middle of the screen. */
  function setLive(i) {
    live = i;
    clips.forEach(function (c) {
      if (c.index === i && laidOut(c)) {
        if (!reduce && !c.held && c.near) start(c);
      } else {
        stop(c);
        c.video.muted = true;
        /* A film that has scrolled out of the way starts from the top next
           time, rather than resuming mid-sentence. */
        if (c.loaded && c.video.currentTime) c.video.currentTime = 0;
        c.held = false;
      }
    });
    paint();
  }

  function setSound(on) {
    soundOn = on;
    clips.forEach(function (c) {
      /* Only the copy that is actually on screen is ever unmuted. The pair
         share an index, and unmuting both would arm two identical soundtracks
         to play over each other the moment the layout flipped. */
      c.video.muted = !(soundOn && c.index === live && laidOut(c));
    });
    /* Asking for sound on a film you had paused means you want to hear it. */
    if (on) {
      const current = clips.filter(function (c) { return c.index === live && laidOut(c); })[0];
      if (current && current.video.paused) { current.held = false; start(current); }
    }
    paint();
  }

  function toggle(c) {
    if (c.video.paused) { c.held = false; start(c); }
    else { c.held = true; stop(c); }
    paint();
  }

  /* Every label in one place, so the buttons and the pointer can never disagree
     about what a click is going to do. */
  function paint() {
    clips.forEach(function (c) {
      const playing = !c.video.paused;
      c.root.classList.toggle("is-playing", playing);
      c.play.textContent = playing ? "Pause" : "Play";
      c.play.setAttribute("aria-label", (playing ? "Pause" : "Play") + " this film");
      c.sound.textContent = soundOn ? "Sound on" : "Sound off";
      c.sound.setAttribute("aria-pressed", soundOn ? "true" : "false");
      c.sound.setAttribute("aria-label", soundOn ? "Turn sound off" : "Turn sound on");
    });
    if (cursorLabel && hovering) {
      cursorLabel.textContent = hovering.video.paused ? "Play" : "Pause";
    }
  }

  function moveCursor(e) {
    cursor.style.setProperty("--cx", e.clientX + "px");
    cursor.style.setProperty("--cy", e.clientY + "px");
  }

  clips.forEach(function (c) {
    /* The whole picture is the play/pause target. The controls sit on top of it
       but are siblings, not children, so their clicks never reach this. */
    c.video.addEventListener("click", function () { toggle(c); });
    c.play.addEventListener("click", function () { toggle(c); });
    c.sound.addEventListener("click", function () { setSound(!soundOn); });

    /* The element's own events are the truth — a film can also stop because it
       ran out of buffer, or because the tab went away. */
    c.video.addEventListener("play", paint);
    c.video.addEventListener("pause", paint);
    c.video.addEventListener("error", function () {
      const host = c.root.closest(".plate") || c.root.closest(".frame");
      if (host) host.classList.add("is-missing");
    });

    if (!useCursor) return;

    c.video.addEventListener("pointerenter", function (e) {
      if (e.pointerType !== "mouse") return;
      hovering = c;
      moveCursor(e);
      paint();
      cursor.classList.add("is-on");
    });
    c.video.addEventListener("pointermove", moveCursor);
    c.video.addEventListener("pointerleave", function () {
      hovering = null;
      cursor.classList.remove("is-on");
    });
  });

  /* Nothing loads until it is worth loading. The story hands out a live beat
     at boot, long before the reader is anywhere near the story — this is what
     keeps that from costing a film's worth of bytes. The margin is generous on
     purpose: by the time a beat takes the middle of the screen its film should
     already be buffering, not starting.
     Note this observes the `.clip`, not the video, so the desktop copy and the
     mobile copy of the same beat are judged separately — and the one that is
     `display: none` never reports as intersecting at all. */
  let observerSpoke = false;

  const proximity = new IntersectionObserver(function (entries) {
    observerSpoke = true;
    entries.forEach(function (entry) {
      const c = clips.filter(function (x) { return x.root === entry.target; })[0];
      if (!c) return;
      c.near = entry.isIntersecting;
      /* Arriving late to the beat that is already live: start it now. */
      if (c.near && c.index === live && laidOut(c) && !reduce && !c.held) start(c);
    });
  }, { rootMargin: "100% 0px 100% 0px", threshold: 0 });
  clips.forEach(function (c) { proximity.observe(c.root); });

  /* Fail open. An observer that never reports would otherwise leave every film
     permanently unstarted — the exact failure that already cost this project
     the second scrubbed film once. An IntersectionObserver always delivers an
     initial callback, so in practice this timer finds `observerSpoke` true and
     does nothing; when it does not, the page falls back to the old behaviour of
     simply trusting the live beat. */
  setTimeout(function () {
    if (observerSpoke) return;
    clips.forEach(function (c) { c.near = true; });
    if (live >= 0) setLive(live);
  }, 6000);

  /* A hidden page does not run video. Chrome suspends a muted film the moment
     the tab goes to the background and does not resume it on the way back, so
     without this the reader returns to a still frame that says "Pause". */
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && live >= 0) setLive(live);
  });

  /* Which of a pair is laid out is a media query, and a media query can change
     under you — drag the window across the story's collapse point and the film
     that was running is suddenly the hidden one. Re-deciding on the breakpoint
     itself, rather than on every resize, keeps this to the two moments it can
     actually matter.
     !! 1025px is the far side of the `max-width: 1024px` block in
     styles/09-responsive.css that hides the sticky stage. Move one and you
     must move the other. !! */
  const wide = window.matchMedia("(min-width: 1025px)");
  const onBreakpoint = function () { if (live >= 0) setLive(live); };
  if (wide.addEventListener) wide.addEventListener("change", onBreakpoint);
  else wide.addListener(onBreakpoint);

  /* Nothing to point at once the window loses the pointer, and a chip left
     floating over the page after a scroll-away looks like a bug. */
  if (useCursor) {
    window.addEventListener("blur", function () {
      hovering = null;
      cursor.classList.remove("is-on");
    });
  }

  paint();
  return { setLive: setLive };
}
