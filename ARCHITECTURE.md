# Issentia Events — project structure

A static site. No build step, no dependencies, no framework. Serve the folder
and it runs.

```bash
python3 -m http.server 4321
```

**It must be served over http, not opened as a file.** ES modules and video
range requests both need a real origin; `file://` will fail silently.

```
index.html            document structure only — no styles, no logic
styles/               9 stylesheets, applied in filename order
scripts/              8 ES modules, entered through main.js
assets/               five films and their posters
media-src/            the camera originals. NOT deployed — see REBUILD-VIDEO.md
ARCHITECTURE.md       this file
REBUILD-VIDEO.md      how the films are encoded, and why it matters
```

---

## index.html

Structure and copy, nothing else. It dropped from 57 KB to 16 KB when the
styles and logic moved out.

It holds one thing you might not expect: the olive sprig from the logo, as an
inline `<svg><symbol id="sprig">` near the top of `<body>`. It stays inline
because every copy of it is tinted with `currentColor` — header, hero, footer
and the section divider all use the same symbol at different sizes and colours,
which an external file cannot do as cleanly.

The four sections, in order:

| id | what it is |
|---|---|
| `#reel` | opening film, full-bleed, three cross-fading captions |
| `#intro` | the studio statement, on paper |
| `#entrance` | second film, full-bleed, one line of copy |
| `#story` | sticky visual + five narrative beats, then the closing block |

Three of the story's five visual slots are **films rather than photographs** —
beats 01, 03 and 05, in that order: `thotti`, `rave`, `reception`. Unlike the
reel and the entrance these are *played*, not scrubbed. See `story-clips.js`.

---

## styles/

Nine files. **They load in parallel but apply in filename order, and the
cascade depends on it.** The numbers are not decoration — do not reorder the
`<link>` tags.

| file | holds | why it is here |
|---|---|---|
| `01-tokens.css` | every custom property, light and dark | Single source of truth for colour, spacing, easing. Everything downstream only references these, so retheming happens in one file. |
| `02-base.css` | reset, `body`, `.wrap`, `.skip`, `.sr-only`, type scale, `.grain` | The primitives every section assumes. `.display`, `.lede`, `.eyebrow` and `.num` live here because they are used in four different sections. |
| `03-mark.css` | `.lockup`, `.sprig-rule` | The logo as a component. One lockup, scaled by a single `font-size` at each use. |
| `04-controls.css` | `.header`, `.btn`, `.link` | Chrome and interactive controls. Buttons sit next to the header because `.btn--quiet` only exists for the header's own transparent-over-film state. |
| `05-media.css` | `.frame`, `.plate`, `.is-missing` | Photograph treatment and the honest failure state. |
| `06-films.css` | `.reel` **and** `.film` | Both scrubbed films together — one engine, one sticky-stage pattern. They are treated oppositely on purpose: the reel is veiled and feathered into a near-watermark because the logotype sits on it; the entrance is shown completely clean, no gradient anywhere. |
| `07-sections.css` | `.intro`, `.story`, `.closing`, `.footer` | The paper sections between and after the films. |
| `08-motion.css` | entrance animations, `prefers-reduced-motion` | Must come after everything it overrides. The reduced-motion block unpins both films and collapses their scroll length. |
| `09-responsive.css` | tablet, mobile, touch | Last, because it overrides everything above. Two viewport breakpoints doing different jobs — 1024 collapses the LAYOUT's columns, 767 makes the TYPE and the full-bleed films phone-sized — plus a `pointer: coarse` block for hit areas, which is a question about the input device rather than the width. |

### The one thing to understand before editing `06-films.css`

Both films sit on a mid-grey studio backdrop (`#808080`–`#848487`) that has
nothing to do with the ivory page. Dropped in raw, each reads as a grey
rectangle pasted onto the paper.

The fix is the **inward feather** — four or five stacked background layers on
`.reel__scrim` / `.film__feather`, listed topmost first:

1. a bloom behind the copy, so type has a clean field
2. left/right ramp carrying both side edges fully to paper
3. top/bottom ramp doing the same vertically
4. an ellipse closing the four corners the ramps leave standing
5. a flat veil lifting whatever survives toward the page tone

Every stop is a theme token, so dark mode feathers to its own ground with no
second set of rules. `--paper-fade` is `--paper` at zero alpha; fading to the
bare `transparent` keyword risks a grey midpoint in older interpolation.

The veil is the blunt instrument — it dims subject and backdrop equally, so it
costs the most colour per unit of grey removed. The ramps and ellipse are aimed
where the grey actually is. Reach for those first.

### Why the two films are tuned oppositely

The reel's footage is a bright studio render on light grey, so it is washed
toward ivory and carries **ink** type — `--video-*` tokens, which follow the
theme.

The entrance is a candlelit courtyard and a flagship decor piece — the whole
point is to see it. **It has no feather, no veil and no bloom at all.** It runs
full-bleed and hard-edged, top and bottom, like a plate in a magazine, and the
copy stays readable on a `text-shadow`, which darkens only behind the glyphs
instead of across the picture. Its `--film-*` tokens deliberately do *not*
follow the theme: ivory type in both, because the footage is dark on either
ground.

So the rule is not "apply the mask to every film". It is: **mask a film only
when something has to sit legibly on top of it.** The reel carries the
logotype, so it is masked into near-invisibility. The entrance carries two
short lines, which a text shadow handles, so it is left alone.

---

## scripts/

Eight ES modules. `index.html` loads exactly one of them:

```html
<script type="module" src="scripts/main.js"></script>
```

`type="module"` is deferred by default, so this runs after the document is
parsed and every `getElementById` is safe.

| file | job |
|---|---|
| `main.js` | The entry point and the only place that touches the DOM to find things. It queries the elements and hands them to each feature. |
| `env.js` | Reads `prefers-reduced-motion` once so every feature agrees on the answer. |
| `header.js` | Toggles `.is-stuck` using an IntersectionObserver on a throwaway sentinel — never a scroll listener. |
| `scrub-film.js` | The scroll-scrub engine. Drives both films. The most important file here. |
| `reel-captions.js` | Decides which of the reel's three captions is live, from the `.reel__step` markers. |
| `story.js` | Drives the sticky visual and the sage progress rule from whichever beat is crossing the middle band, and reports the live beat through an `onLive` callback. |
| `story-clips.js` | The three films inside the story's visual slot. Owns playback, sound and the pointer that replaces the arrow over them. |
| `image-fallback.js` | Marks any photograph that fails to load, so a broken slot says so instead of looking like a layout bug. |

**Modules never reach across features.** None of them queries for another's
elements; everything arrives as an argument from `main.js`. Delete a section
from `index.html` and its module simply no-ops instead of throwing.

### story-clips.js

The exact opposite of `scrub-film.js`, and the difference is the whole design:

| | reel / entrance | story films |
|---|---|---|
| driven by | scroll position, frame by frame | the clock — they simply play |
| encode | all-intra, `-g 1` | ordinary, 2-second GOP |
| audio | stripped | kept; muted by default, opt-in |
| loops | no | yes |

`story.js` decides which beat is live and hands the index over; this module
turns that into "load and play exactly one film". Four things it is doing that
are not obvious from the outside:

- **Every film exists twice.** The sticky stage is desktop-only and each beat's
  own figure is mobile-only, so the markup carries a pair per film. The one that
  is `display: none` has no `offsetParent`, and that single check is what stops
  both halves of a pair from downloading the same 4 MB. The pair is re-decided
  on the **1025px** breakpoint — the far side of the `max-width: 1024px` block
  that hides the sticky stage — because a media query can change under you.
- **`preload="none"` until a film is live *and* within reach.** Being live is
  not enough on its own: the story names beat 0 live the moment the page boots,
  which used to pull `thotti.mp4` down — 4 MB — before the reader had scrolled a
  pixel. A second observer tracks whether each clip is within a viewport of the
  screen, and a film starts only when both are true. Nothing is fetched on a
  first load now; posters hold every frame until then.
- **Sound is one flag for the page, not one per film.** Turn it on and the next
  film to come round is audible too. Only the live, laid-out copy is ever
  unmuted — arming both halves of a pair would queue two identical soundtracks.
- **Being the live beat is not enough to keep playing.** `live` is a one-way
  handoff: `story.js` sets it from whichever beat crosses the middle band, and
  when no beat is in that band — the whole section scrolled past, or not reached
  yet — it simply leaves the last one set. So "is the live beat" never becomes
  false again, and a film that was playing when you left the story went on
  playing, audibly, at the top of the page. A third observer tracks whether each
  clip is genuinely **on screen** and stops and mutes it when it is not. Keep it
  separate from the within-reach observer above: that one reaches a whole
  viewport in each direction because it governs *downloading*, and a soundtrack
  must not carry nearly that far.
- **A hidden page does not play video.** Chrome suspends a muted film when the
  tab goes to the background and does not resume it on return, so a
  `visibilitychange` listener re-applies the live film. Without it the reader
  comes back to a still frame labelled "Pause".

An explicit pause outranks scroll: pause a film by hand and scrolling away and
back will not restart it.

The pointer is `#clipCursor`, a single element near the end of `index.html`. The
real cursor is set to `none` over a film and this follows it instead, reading
Play or Pause. Its position is a `translate` that is deliberately **not** in the
transition — an eased position lags the hand and reads as broken. It is only
armed for a fine pointer, and never under reduced motion.

### scrub-film.js

Neither film is ever played. Each one's frame is a pure function of scroll
position, so scrolling down runs it forward, scrolling up runs it backward, and
stopping holds the frame.

```
progress = -section.getBoundingClientRect().top / (section.offsetHeight - viewportHeight)
video.currentTime = progress * duration
```

Measured live on every frame, so resizes and mobile toolbar collapse can never
leave a stale number behind.

Three things in here are load-bearing and easy to break:

- **The assets must be all-intra.** Every frame a keyframe. A normal encode
  keyframes every second or two, and each seek then decodes forward from the
  last one — the scrub stutters and lags. See `REBUILD-VIDEO.md`.
- **Priming pauses in the same tick as `play()`.** Safari will not paint a
  seeked frame on a video whose decoder never started, so it needs one
  play/pause. Waiting on the play promise before pausing lets the film run free
  until it resolves — which is a bug that already happened once.
- **`preload` starts at `none`** in the markup and the script raises it to
  `auto`. Without JS there is no scrub at all, so nobody should pay several
  megabytes for a still frame; the poster is the fallback.
- **No IntersectionObserver is ever the only thing standing between a film and
  its bytes.** This bit once: the second film's download was gated on one, the
  callback never arrived, and the film sat unloaded and unscrubbable forever
  while the hero worked fine. An observer is allowed to make a film load
  *earlier* — the entrance now begins its download when the reader is within a
  screen and a half, which is worth 3.0 MB on a phone — but a timer runs beside
  it and loads the film regardless once the page has been up nine seconds.
  Whichever fires first wins and `beginLoad()` is idempotent, so a dead observer
  costs a delay, never the film. `inView` likewise starts `true`, so the
  observer can only ever *pause* the scrub loop, never prevent it. The story's
  clips carry the same belt-and-braces: an observer that never speaks at all is
  noticed after six seconds and the old trust-the-live-beat behaviour resumes.
  Fail open, not closed.

Two knobs worth knowing:

- `EASE` (currently `0.32`) — how hard the applied time is smoothed toward the
  scroll target. It absorbs trackpad and momentum jitter while still landing on
  the exact frame. It was `0.16`, which converged too slowly and read as the
  film lagging. Toward `1` is rawer and more literal.
- **Scrub length** is not in this file. The reel's is set by how many
  `.reel__step` elements exist; the entrance's is just `.film { height }`. Both
  are currently two viewports.

---

## Performance

Deliberately no bundler. The reasoning, with the actual numbers:

| | size |
|---|---|
| all CSS | ~32 KB (~7 KB gzipped) |
| all JS | ~13 KB |
| the films | ~24.5 MB across seven files; a first load fetches exactly one |

CSS and JS together are under 1% of what this page ships. Concatenating nine
stylesheets into one would save eight requests that HTTP/2 multiplexes anyway,
and would buy that with a build step you must remember to run — a real
footgun against a saving you cannot measure. The bottleneck here is video, and
that is already handled: a first load pulls the reel and nothing else — 2.9 MB
on a desktop, 1.3 MB on a phone. The entrance waits for proximity; each story
film waits until its beat is both live and within a viewport. `rave.mp4` and
`reception.mp4` — 7.9 MB between them — are never requested unless the reader
scrolls as far as beats 03 and 05, and most readers never do.

Splitting the files was itself the larger win. `index.html` went from 57 KB to
16 KB, and it is the one file re-downloaded on every visit; the styles and
scripts now cache independently of copy changes.

**What is actually optimised here**

- `assets/hero-poster.webp` is preloaded with `fetchpriority="high"`. It is the
  first paint, and the film that replaces it is fetched by script, so the
  browser cannot discover it early on its own. All five posters are WebP; the
  JPEG copies remain only because `og:image` faces social scrapers, which are
  the last audience that cannot be trusted with the format.
- **Phones get their own cut of both scrubbed films.** `hero-mobile.mp4` is the
  same all-intra encode at 1280x720 — 1.3 MB against 2.9 MB — and
  `entrance-mobile.mp4` is the entrance at 1080x720 — 3.0 MB against 5.1 MB.
  Both are selected by a `media` attribute on the `<source>`, so a phone never
  requests the full-size file. The reel sits under a ~56% paper veil at that
  size and the difference is not visible; the entrance is shown clean, but at
  72dvh and 150% width it is only ~590 CSS px across, so 1620 was three times
  what the screen could resolve. Together with the deferred loading above, a
  first load on a phone is **1.9 MB instead of 9.9 MB**.
- **The logotype font is subsetted.** Great Vibes sets exactly one word,
  `Issentia`, in three places. Its `latin` slice is 29,596 bytes; asking Google
  for `&text=Issentia` returns 2,464 bytes for the seven glyphs actually used
  (`Iaeinst`) — a 27 KB saving on a render-blocking font.
  **If the logotype wording ever changes, update `&text=` in `index.html` to
  match, or the new letters will silently fall back to the cursive stack.**
- The two scrubbed films are H.264 all-intra rather than WebM: VP9 all-intra
  came out around 3× larger, and one source keeps seek behaviour identical
  across browsers. The three story films are ordinary encodes — nothing seeks
  them, so all-intra would be several times the bytes for nothing.
- The story films are re-encoded down from their masters: 47 MB of source
  becomes 12 MB, and orientation is resolved at encode time so no browser has to
  be trusted to honour a rotation matrix. Two matrices on this site are wrong —
  `rave.mp4` and the upscaled entrance master both claim `rotation=-90` over
  footage that is already upright — so both are encoded with `-noautorotate`.
  See `REBUILD-VIDEO.md`.
- **Nothing is upscaled at encode time, but three sources now arrive upscaled.**
  These are different claims and the distinction is the whole point. Inventing
  pixels in `ffmpeg` only gives the encoder more to spend bytes on, and that
  remains banned. But the entrance, `thotti` and `reception` masters were run
  through an AI upscaler before they reached this repo, so the detail above the
  old native size is real — and the encodes were resized *up* to meet it
  (1080x720 to 1620x1080; 1260x718 to 1600x914). Checked by eye at display
  scale, the entrance at 1620 and CRF 31 beats 1080 at CRF 27 on both sharpness
  and file size. The old note here said the opposite, and it was correct for the
  master it was written against.
- **An upscaled master is not a web file.** The batch that produced the current
  ones came back as HEVC (which Chrome and Firefox will not decode), long-GOP
  (which breaks the all-intra scrub contract), 80 MB at 4K, without faststart,
  carrying a false rotation matrix, and with the generator's pillarbox and
  watermark restored — every one of which had already been solved in the file it
  replaced. `REBUILD-VIDEO.md` has the four checks that catch this.

### A consequence of splitting the files

Stylesheets are now separately cacheable, which is the point — but it means a
browser will happily serve you a stale one while you are editing. Hard-reload
(⌘⇧R) after CSS changes, or you will debug a file the page is not using.

**The remaining win**, if you want it: self-host all three faces with
`@font-face`. Google Fonts currently costs a third-party connection plus a CSS
round-trip before any text can render.
