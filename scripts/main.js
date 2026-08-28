/**
 * main.js — the entry point. The only script the page loads directly.
 *
 * Everything else is a module with one job, imported here and handed the DOM
 * nodes it needs. Nothing below reaches across features: modules never query
 * for each other's elements, so a section can be deleted from index.html and
 * its module simply no-ops.
 *
 * Loaded as `<script type="module">`, which is deferred by default — this runs
 * after the document is parsed, so every getElementById below is safe.
 */
import { prefersReducedMotion as reduce } from "./env.js";
import { initHeader } from "./header.js";
import { initReelCaptions } from "./reel-captions.js";
import { scrubFilm } from "./scrub-film.js";
import { initStory } from "./story.js";
import { initStoryClips } from "./story-clips.js";
import { initImageFallback } from "./image-fallback.js";

initHeader(document.getElementById("header"));

const reel = document.getElementById("reel");

initReelCaptions({ reel, reduce });

/* The opening film. Loads immediately — it is the first thing on screen.
   `fps` is the encoded rate of the file, not a preference: it sets how close
   the scrub has to get before it stops easing and lands on the frame. Both
   values are fixed in REBUILD-VIDEO.md's ffmpeg recipes — change an encode's
   `fps=` filter and this must move with it. */
scrubFilm({
  section: reel,
  video:   document.getElementById("reelVideo"),
  stage:   document.getElementById("reelStage"),
  fps:     24,
  reduce
});

/* The entrance. Deferred only in the sense that it waits for the page to
   finish loading before pulling its file down — it is not gated on scroll
   position, because that gate could fail and leave the film dead. */
scrubFilm({
  section: document.getElementById("entrance"),
  video:   document.getElementById("entranceVideo"),
  stage:   document.getElementById("entranceStage"),
  fps:     10,
  reduce,
  defer: true
});

/* The story's visual column. Three of its five slots are films rather than
   photographs; the clips own playback and sound, and the story only tells them
   which beat is live. Wired here, so neither module knows about the other. */
const clips = initStoryClips({ reduce });

initStory({ reduce, onLive: clips.setLive });
initImageFallback();
