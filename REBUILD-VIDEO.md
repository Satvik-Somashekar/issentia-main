# Rebuilding the films

Everything in `assets/` is generated, not authored.

| output | source | role |
|---|---|---|
| `hero.mp4` + `hero-poster.jpg` | `loop-rev.mov` | the reel, full-bleed behind the logotype |
| `entrance.mp4` + `entrance-poster.jpg` | `entrance.mov` | the entrance, full-bleed |
| `thotti.mp4` + poster | `media-src/thotti.mp4` | story beat 01, in the sticky slot |
| `rave.mp4` + poster | `media-src/rave.mp4` | story beat 03, same slot |
| `reception.mp4` + poster | `media-src/reception.mov` | story beat 05, same slot |

**The first two are scrubbed. The last three are played.** Everything below the
next heading is about the scrubbed pair only; the story films have their own
section at the end and none of the all-intra rules apply to them.

## The one thing you must not change (the reel and the entrance)

Both films are **scrubbed by scroll**, never played. Each frame is a function
of how far you are through its section, so they run forward as you scroll down,
backward as you scroll up, and hold wherever you stop.

That means both must be encoded **all-intra — every frame a keyframe** (`-g 1`).
A normal encode places a keyframe every one or two seconds; to show any other
frame the browser must decode forward from the last one, and the scrub visibly
stutters and lags behind the scroll. Re-encode with a default GOP and these
sections will still "work" while feeling broken.

Neither is a boomerang. An earlier version of the reel looped and needed
forward+reversed to hide the cut. Scrubbing back up already plays a clip in
reverse, so a pre-reversed tail is dead weight.

## Rebuild

```bash
# the reel — 95 frames, 3.96s
ffmpeg -i ../loop-rev.mov -an -sn -dn \
  -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -g 1 -keyint_min 1 -bf 0 -crf 28 -preset slow -movflags +faststart \
  assets/hero.mp4 -y

# the entrance — 80 frames, 8s.
#
# Three things this filtergraph is doing, none optional:
#
#  crop=1080:720:100:0
#    The source is pillarboxed: 100px of black down each side, so the real
#    picture is 1080x720 inside a 1280x720 frame. The generator's "Veo"
#    watermark sits at x1200-1260 — inside the RIGHT BAR — so cropping the
#    bars removes the watermark too, with no need to cut into the picture.
#
#  fps=10
#    80 frames over the scrub's two viewports is ~18px per frame, matching the
#    reel. The source's 192 frames would be finer than the eye needs here and
#    cost more than twice the bytes, because all-intra pays per frame.
#
#  unsharp=5:5:1.1:5:5:0.0
#    The source is soft. Luma-only sharpening (chroma amount 0) avoids colour
#    fringing. 1.1 was chosen by eye: 1.6 starts to look crunchy on the petals.
#
# Note it is NOT upscaled. Tested at equal file size, encoding at native
# 1080x720 and letting the browser scale up beat pre-upscaling to 1620x1080 —
# fake pixels just give the encoder more to spend bytes on. Don't "improve"
# this by adding a scale filter.
ffmpeg -i ../entrance.mov -an -sn -dn \
  -vf "crop=1080:720:100:0,fps=10,unsharp=5:5:1.1:5:5:0.0" \
  -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -g 1 -keyint_min 1 -bf 0 -crf 27 -preset slow -movflags +faststart \
  assets/entrance.mp4 -y

# posters (first frame of each)
ffmpeg -i assets/hero.mp4    -frames:v 1 -q:v 4 assets/hero-poster.jpg -y
ffmpeg -i assets/entrance.mp4 -frames:v 1 -q:v 4 assets/entrance-poster.jpg -y
```

`-bf 0` drops B-frames, which only complicate seeking. Audio and any stray data
stream are stripped — both elements are `muted`, so a soundtrack is dead weight.

Container metadata lies about frame counts on these sources — `sun.mp4`
reported 240 for 82 real frames. Always count:

```bash
ffprobe -v error -select_streams v -count_frames \
  -show_entries stream=nb_read_frames -of csv=p=0 ../entrance.mov
```

**Source files live outside `assets/`.** That folder ships, so a 6.8 MB `.mov`
sitting in it would be deployed for nothing. Keep the scrubbed pair's sources
beside `../loop-rev.mov` and `../entrance.mov`, and the story films' originals
in `media-src/`, which is not deployed.

## Verifying

Every frame should report as `I`:

```bash
ffprobe -v error -select_streams v -show_entries frame=pict_type \
  -of csv=p=0 assets/entrance.mp4 | sort | uniq -c
```

Anything other than a single `I` row means that film will stutter.

## Why there is no WebM

VP9 all-intra came out around 3x the H.264 for the same footage, and a single
source keeps seek behaviour identical across browsers — which matters more here
than a few hundred KB. H.264 is universal, so nothing is lost.

## Current output

| file | size | notes |
|---|---|---|
| `hero.mp4` | 3.0 MB | 1920x1080, 95 frames, 3.96s, CRF 28 |
| `entrance.mp4` | 3.6 MB | 1080x720, 80 frames, 8s, CRF 27 |
| `hero-poster.jpg` | 100 KB | fallback with JS off or reduced motion |
| `entrance-poster.jpg` | 110 KB | same |

Only the reel loads up front. The entrance's download is deferred until the
reader is within about a screen and a half of it, so the page never pulls 5 MB
at once. Both are gated behind JS entirely — without it there is no scrub, and
the posters are the correct fallback.

The reel's CRF 28 looks soft in isolation and is invisible in place: it sits
under a ~56% paper veil. The entrance carries no veil, mask or gradient at all — it is shown clean, so
every bit of its detail is on screen. That is why it gets the lower CRF and why
the sharpening matters. Don't spend bytes on the reel without checking it on the page.

## Tuning the feel

In `index.html`:

- **Scrub length.** The reel is spread across however far it stays pinned, set
  by the number of `.reel__step` elements (three = two viewports, ~17px per
  frame). The entrance has no steps — nothing needs sequencing there — so its
  length is just `.film { height }` (300dvh = two viewports, ~20px per frame).
- **`EASE`** in `scrubFilm()` — how hard the applied time is smoothed toward the
  scroll target. `0.32` absorbs trackpad and momentum jitter while still
  settling on the exact frame in about 200ms. It was 0.16, which converged too
  slowly and read as the film lagging behind the scroll. Raise it toward `1`
  for a rawer, more literal 1:1 feel. It is shared by both films.
- **`--film-veil` / `--video-veil`** — how far each film is pushed toward the
  paper. These are the knobs that decide whether a film is a whisper or a
  statement. Keep them close to each other: both sections are full-bleed and
  read back to back, so a big gap between them breaks the continuity.


## The three story films

These are the other kind entirely. They sit in the story's sticky visual slot at
beats 01, 03 and 05, and they are **played** — looping, with sound the reader can
turn on. Nothing seeks them, so:

- **Do not encode these all-intra.** The reason the other two need it is
  seeking, and there is no seeking here. All-intra would cost several times the
  bytes and buy nothing.
- **Keep the audio.** The reel and the entrance strip it because both elements
  are permanently muted. These start muted, but the control unmutes them.
- **Bake in any rotation.** `rave.mp4` arrived as 720x1280 with a `rotation=-90`
  matrix — it is really landscape. `ffmpeg` autorotates by default, so the
  output is a true 1280x720 and no browser has to be trusted to read the
  matrix. Check any new source with `ffprobe -show_entries stream_side_data=rotation`.

```bash
common="-c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow \
  -movflags +faststart -c:a aac -b:a 96k -ac 2"

# beat 01 — 20.1s. Already modest at 1260x718, so it is left at native size.
ffmpeg -i media-src/thotti.mp4 -map 0:v:0 -map 0:a:0 -vf "fps=30" -crf 25 $common assets/thotti.mp4 -y

# beat 03 — 24.6s, the longest and the busiest. High-motion footage holds its
# bitrate against the quantiser, so this one needs CRF 30 to land anywhere
# sensible; at 26 it was 7.1 MB, more than the reel and the entrance together.
ffmpeg -i media-src/rave.mp4 -map 0:v:0 -map 0:a:0 -vf "fps=30" -crf 30 $common assets/rave.mp4 -y

# beat 05 — 14.8s. 1920x1080 is far more than a ~600px-wide plate can show, and
# the .mov also carries a data stream, which -map drops.
ffmpeg -i media-src/reception.mov -map 0:v:0 -map 0:a:0 \
  -vf "scale=1280:720:flags=lanczos,fps=30" -crf 25 $common assets/reception.mp4 -y

# posters — first frame, 900px wide is plenty for a plate this size
for n in thotti rave reception; do
  ffmpeg -i assets/$n.mp4 -frames:v 1 -vf "scale=900:-2" -q:v 5 assets/$n-poster.jpg -y
done
```

| file | source | output | duration |
|---|---|---|---|
| `thotti.mp4` | 3.4 MB | 3.1 MB | 20.1s, 1260x718 |
| `rave.mp4` | 7.4 MB | 4.7 MB | 24.6s, 1280x720 |
| `reception.mp4` | 21.6 MB | 2.2 MB | 14.8s, 1280x720 |

Only `thotti.mp4` is fetched on a first load. The other two are not requested at
all until their beat is live — `scripts/story-clips.js` raises `preload` from
`none`, and the posters (60–125 KB each) hold the frame until then.

All three are landscape going into the photographs' portrait 4:5 slot, so
`object-fit: cover` keeps roughly the middle half of the width. If you replace
one and its subject is off-centre, move the crop rather than the frame — there
is an `object-position` note in `styles/05-media.css`.
