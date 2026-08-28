# Rebuilding the films

Everything in `assets/` is generated, not authored.

| output | source | role |
|---|---|---|
| `hero.mp4` + `hero-poster.webp` | `loop-rev.mov` | the reel, full-bleed behind the logotype |
| `hero-mobile.mp4` | `loop-rev.mov` | the same reel at 720p, for phones |
| `entrance.mp4` + `entrance-poster.webp` | `media-src/entrance-upscaled.mp4` | the entrance, full-bleed |
| `entrance-mobile.mp4` | `media-src/entrance-upscaled.mp4` | the same entrance at 1080x720, for phones |
| `thotti.mp4` + poster | `media-src/thotti-upscaled.mp4` | story beat 01, in the sticky slot |
| `rave.mp4` + poster | `media-src/rave.mp4` | story beat 03, same slot |
| `reception.mp4` + poster | `media-src/reception-upscaled.mp4` | story beat 05, same slot |

### The `-upscaled` masters

Three sources — the entrance, `thotti` and `reception` — were run through an AI
upscaler and now live in `media-src/` as `*-upscaled.*`. They replace the older
`entrance.mov`, `media-src/thotti.mp4` and `media-src/reception.mov` as the
input to the encodes below; the originals are kept beside them because the
upscales are derived work and the camera files are not reproducible.

**Every one of them arrives in a state you cannot ship directly.** Read
"Reading a new master" before you point an encode at one.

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

## Reading a new master

An upscaler returns a *master*, not a web file, and it will happily undo work
that was already done to the footage. Run all four checks below on anything new
before writing an encode for it. Every one of them caught a real defect in the
batch that produced the current `-upscaled` files.

```bash
# 1. codec. HEVC does not play in Chrome or Firefox on most platforms.
#    entrance-upscaled.mp4 came back HEVC Main; shipped as-is, the section
#    would have been a dead black rectangle for the majority of visitors.
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name \
  -of csv=p=0 media-src/NEW.mp4

# 2. rotation matrix. entrance-upscaled.mp4 carries rotation=-90 over pixels
#    that are already upright — the same lie rave.mp4's matrix tells. ffmpeg
#    autorotates by default, so without -noautorotate the encode comes out on
#    its side. Look at a frame BOTH ways before deciding; the matrix is a
#    claim, not a fact.
ffprobe -v error -select_streams v:0 -show_entries stream_side_data=rotation \
  -of csv=p=0 media-src/NEW.mp4
ffmpeg -i media-src/NEW.mp4                -frames:v 1 /tmp/rotated.png -y
ffmpeg -noautorotate -i media-src/NEW.mp4  -frames:v 1 /tmp/asstored.png -y

# 3. bars and watermark. An upscaler works from whatever it was given, and it
#    was given the *generator's* output, not the cropped web file — so the
#    pillarbox and the "Veo" watermark sitting inside the right bar both came
#    back. cropdetect finds the real picture; check the number is a clean
#    multiple of the aspect you expect before trusting it.
ffmpeg -noautorotate -i media-src/NEW.mp4 -frames:v 40 \
  -vf cropdetect=24:2:0 -f null - 2>&1 | grep -o 'crop=[0-9:]*' | sort | uniq -c

# 4. frame count. Container metadata lies about this on these sources —
#    sun.mp4 reported 240 for 82 real frames. Always count.
ffprobe -v error -select_streams v -count_frames \
  -show_entries stream=nb_read_frames -of csv=p=0 media-src/NEW.mp4
```

The upscale is worth having: at the size the entrance is actually displayed the
new file resolves individual crystal strands where the old one had a smear. But
it is worth having *after* the four checks, not instead of them.

## Rebuild

```bash
# the reel — 95 frames, 3.96s
ffmpeg -i ../loop-rev.mov -an -sn -dn \
  -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -g 1 -keyint_min 1 -bf 0 -crf 28 -preset slow -movflags +faststart \
  assets/hero.mp4 -y

# the entrance — 80 frames, 8s, from the upscaled master.
#
# Four things this command is doing, none optional:
#
#  -noautorotate
#    The master claims rotation=-90 over pixels that are already upright. Drop
#    this flag and the entrance encodes on its side. Same lie rave.mp4 tells.
#
#  crop=3240:2160:300:0
#    The master is 3840x2160 and pillarboxed — the upscaler was fed the
#    generator's original, not the cropped web file, so 300px of black down
#    each side came back, and the "Veo" watermark came back with it, sitting
#    inside the RIGHT BAR. Cropping the bars removes the watermark too, with no
#    need to cut into the picture. 3240x2160 is exactly 3x the 1080x720 that
#    shipped before, so this is the identical framing at 3x the detail.
#    cropdetect reports 3238; use 3240, which is the true 3:2 the picture is.
#
#  scale=1620:1080
#    A real downscale of real pixels, which is the opposite of the note that
#    used to live here. That note was right for the old master: at 1080x720
#    native there was nothing above 1080x720 to have, so pre-upscaling to
#    1620x1080 only gave the encoder fake pixels to spend bytes on. The master
#    is now genuinely 3240x2160, and full-bleed on a ~1440px viewport the film
#    is displayed about 1440px wide — so 1080 was being stretched by the
#    browser. 1620 is the first size that isn't. Verified by eye at display
#    scale: 1620 at CRF 31 (5.1 MB) is visibly sharper than 1080 at CRF 27
#    (4.3 MB) — more resolution beats a lower quantiser here, and costs less.
#
#  fps=10
#    80 frames over the scrub's two viewports is ~18px per frame, matching the
#    reel. The master's 192 frames would be finer than the eye needs here and
#    cost more than twice the bytes, because all-intra pays per frame.
#
# There is no unsharp any more. The old master was soft and needed it; this one
# arrives sharpened by the upscaler, and a second pass on top goes crunchy on
# the petals immediately.
ffmpeg -noautorotate -i media-src/entrance-upscaled.mp4 -an -sn -dn \
  -vf "crop=3240:2160:300:0,scale=1620:1080:flags=lanczos,fps=10" \
  -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -g 1 -keyint_min 1 -bf 0 -crf 31 -preset slow -movflags +faststart \
  assets/entrance.mp4 -y

# the entrance again, for phones.
#
# Same split the reel uses, and for the same reason. On a phone .film__video is
# a 72dvh band at 150% width — about 590 CSS px — so 1620 is roughly three
# times what the screen resolves. This is the identical encode at the old
# native 1080x720 and CRF 30: 3.0 MB against 5.1 MB, which keeps a phone below
# what the *desktop* file cost before the upscale. index.html selects it with
# `media="(max-width: 767px)"` on the <source>. Still all-intra — it is scrubbed
# by the same code and every rule above applies to it too.
ffmpeg -noautorotate -i media-src/entrance-upscaled.mp4 -an -sn -dn \
  -vf "crop=3240:2160:300:0,scale=1080:720:flags=lanczos,fps=10" \
  -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -g 1 -keyint_min 1 -bf 0 -crf 30 -preset slow -movflags +faststart \
  assets/entrance-mobile.mp4 -y

# the reel again, for phones.
#
# On a phone the reel is a 62dvh band under a ~56% paper veil, dimmed further
# in dark mode. 1080p is spent on pixels nobody can see through that, so this
# is the identical encode at 720p and CRF 30: 1.4 MB against 2.9 MB.
# index.html selects it with `media="(max-width: 767px)"` on the <source>, so a
# phone never requests the full-size file. Still all-intra — it is scrubbed by
# the same code, and every rule above applies to it too.
ffmpeg -i ../loop-rev.mov -an -sn -dn \
  -vf "scale=1280:720:flags=lanczos" \
  -c:v libx264 -profile:v high -pix_fmt yuv420p \
  -g 1 -keyint_min 1 -bf 0 -crf 30 -preset slow -movflags +faststart \
  assets/hero-mobile.mp4 -y

# posters (first frame of each), WebP — roughly 25% off the JPEGs they replaced.
# ffmpeg's own WebP encoder is weaker than cwebp, so go via PNG.
#
# Take the poster from assets/, never from the master: the crop, the rotation
# and the colour must match the film the poster is standing in for, and only
# the encoded file has all three already resolved. One <video> takes one
# poster, so the entrance's is sized for the mobile cut (1080 wide) and the
# desktop file simply scales it up for the instant before the film arrives.
ffmpeg -i assets/hero.mp4     -frames:v 1 /tmp/hero-poster.png -y
ffmpeg -i assets/entrance.mp4 -frames:v 1 -vf "scale=1080:-2" /tmp/entrance-poster.png -y
cwebp -q 76 -m 6 /tmp/hero-poster.png     -o assets/hero-poster.webp
cwebp -q 76 -m 6 /tmp/entrance-poster.png -o assets/entrance-poster.webp
```

`assets/hero-poster.jpg` is kept as well, and only because `og:image` points at
it — social scrapers are the last audience that still cannot be relied on to
read WebP. Nothing on the page itself loads a JPEG.

`-bf 0` drops B-frames, which only complicate seeking. Audio and any stray data
stream are stripped — both elements are `muted`, so a soundtrack is dead weight.

**Source files live outside `assets/`.** That folder ships, so an 80 MB master
sitting in it would be deployed for nothing — and one was: the upscaled
entrance, thotti and reception masters arrived in `assets/` and are now in
`media-src/` under `*-upscaled.*`. Keep the reel's source beside
`../loop-rev.mov`, and everything else in `media-src/`, which is not deployed.

## Verifying

Four checks, all of which have caught a shipped defect at least once.

```bash
# 1. all-intra. Every frame of both scrubbed films must report as I.
for f in hero hero-mobile entrance entrance-mobile; do
  printf '%-20s ' "$f"
  ffprobe -v error -select_streams v -show_entries frame=pict_type \
    -of csv=p=0 assets/$f.mp4 | tr -d ',' | sort | uniq -c | tr '\n' ' '; echo
done

# 2. no rotation matrix on anything. Every line must come back empty — the
#    orientation is baked into the pixels, so no browser has to read a matrix
#    and none of them can disagree.
for f in entrance entrance-mobile thotti rave reception; do
  printf '%-20s ' "$f"
  ffprobe -v error -select_streams v:0 -show_entries stream_side_data=rotation \
    -of csv=p=0 assets/$f.mp4; echo
done

# 3. H.264, not HEVC. Chrome and Firefox will not decode HEVC on most
#    platforms, and an upscaler will hand you HEVC without being asked.
ffprobe -v error -select_streams v:0 -show_entries stream=codec_name \
  -of csv=p=0 assets/*.mp4

# 4. faststart. moov must be the FIRST atom printed, not the second — the
#    scrub seeks before the file has finished arriving, and a trailing moov
#    means nothing plays until the whole download completes.
for f in assets/*.mp4; do
  printf '%-32s %s\n' "$f" \
    "$(ffprobe -v trace -i "$f" 2>&1 | grep -oE "type:'(moov|mdat)'" | head -1)"
done
```

Container metadata lies about frame counts on these sources — `sun.mp4`
reported 240 for 82 real frames. Always count rather than trusting `nb_frames`:

```bash
ffprobe -v error -select_streams v -count_frames \
  -show_entries stream=nb_read_frames -of csv=p=0 media-src/entrance-upscaled.mp4
```

## Why there is no WebM

VP9 all-intra came out around 3x the H.264 for the same footage, and a single
source keeps seek behaviour identical across browsers — which matters more here
than a few hundred KB. H.264 is universal, so nothing is lost.

## Current output

| file | size | notes |
|---|---|---|
| `hero.mp4` | 2.9 MB | 1920x1080 (16:9), 95 frames, 3.96s, CRF 28 |
| `hero-mobile.mp4` | 1.3 MB | 1280x720, same 95 frames, CRF 30, phones only |
| `entrance.mp4` | 5.1 MB | 1620x1080 (3:2), 80 frames, 8s, CRF 31 |
| `entrance-mobile.mp4` | 3.0 MB | 1080x720, same 80 frames, CRF 30, phones only |
| `hero-poster.webp` | 52 KB | fallback with JS off or reduced motion |
| `entrance-poster.webp` | 103 KB | same; 1080x720, matching the mobile cut |

The entrance is the one file that grew: 3.6 MB to 5.1 MB, which is what the
upscale costs at a resolution the section can actually show. A phone never pays
it — `entrance-mobile.mp4` is 3.0 MB, *below* the old desktop file — so the
increase lands only where the bandwidth is.

Only the reel loads up front, and on a phone that is the 1.3 MB cut. The
entrance's download starts when the reader is within about a screen and a half
of it, with a nine-second timer running alongside so a missed observer callback
can never leave the film dead — see the note in `ARCHITECTURE.md` about not
gating anything that matters on an IntersectionObserver alone. Both films are
gated behind JS entirely — without it there is no scrub, and the posters are
the correct fallback.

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
- **Resolve orientation at encode time, but check the matrix before you trust
  it.** `rave.mp4` arrives as 720x1280 carrying `rotation=-90`, and that matrix
  is simply wrong: the pixels are already upright portrait. `ffmpeg` autorotates
  by default, which is what turned this film on its side — it shipped that way
  until it was caught on the page. It is now encoded with **`-noautorotate`** and
  stays a true 720x1280, so no browser has to read a matrix and none of them can
  disagree. See "Reading a new master" above; the upscaled entrance tells the
  same lie, and neither `thotti-upscaled` nor `reception-upscaled` does.
- **Hold each film's aspect ratio across a re-encode.** The 4:5 slot crops all
  three anyway, so a shifted aspect does not letterbox — it silently re-crops
  the shot, and the subject drifts out of frame. `thotti` was 1260x718 (1.755)
  and its upscaled master is 1892x1080 (1.752); scaling by width with `-2` on
  the height lands 1600x914 (1.751) and holds it. Check the number, don't
  assume the upscaler kept it.
- **Drop the frame rate back to 30.** Both upscaled masters came back at 60fps.
  Nothing on the page benefits — these are small, filtered, decorative loops —
  and it is close to twice the bytes.

```bash
common="-c:v libx264 -profile:v high -pix_fmt yuv420p -preset slow \
  -movflags +faststart -c:a aac -b:a 96k -ac 2"

# beat 01 — 20.1s, from the upscaled master (1892x1080, 60fps).
#
# 1600 wide, not the master's 1892 and not the 1260 that shipped before. After
# the 4:5 cover crop the sticky plate renders these films about 1250 CSS px
# wide, so 1280 was already being stretched on any retina screen and 1892 is
# past the point anyone can see. CRF 30 for the same reason rave gets it: this
# is busy drone footage that holds its bitrate against the quantiser.
ffmpeg -i media-src/thotti-upscaled.mp4 -map 0:v:0 -map 0:a:0 \
  -vf "scale=1600:-2:flags=lanczos,fps=30" -crf 30 $common assets/thotti.mp4 -y

# beat 03 — 24.6s, the longest and the busiest. Not upscaled; still the camera
# original. High-motion footage holds its bitrate against the quantiser, so
# this one needs CRF 30 to land anywhere sensible; at 26 it was 7.1 MB, more
# than the reel and the entrance together.
#
# -noautorotate is load-bearing: this source's rotation matrix lies (see the
# note above), and without it ffmpeg lays the film on its side. It is the only
# one of the three that is portrait.
ffmpeg -noautorotate -i media-src/rave.mp4 -map 0:v:0 -map 0:a:0 -vf "fps=30" -crf 30 $common assets/rave.mp4 -y

# beat 05 — 14.8s, from the upscaled master (1920x1080, 60fps). Same 1600-wide
# reasoning as beat 01; 16:9 divides cleanly, so this one lands on 1600x900.
# CRF 28 rather than 30 — a static interior at 15s is cheap, and this is the
# most detailed frame of the three.
ffmpeg -i media-src/reception-upscaled.mp4 -map 0:v:0 -map 0:a:0 \
  -vf "scale=1600:-2:flags=lanczos,fps=30" -crf 28 $common assets/reception.mp4 -y

# posters — first frame. 900px wide is plenty for a plate this size, but that
# is a *width*, and rave is portrait: 900 wide there is 900x1600, twice the
# pixels of the other two and a 232 KB poster. Size the portrait one by height
# instead, which lands it on the same pixel budget and the same ~110 KB.
for n in thotti reception; do
  ffmpeg -i assets/$n.mp4 -frames:v 1 -vf "scale=900:-2" /tmp/$n-poster.png -y
  cwebp -q 76 -m 6 /tmp/$n-poster.png -o assets/$n-poster.webp
done
ffmpeg -i assets/rave.mp4 -frames:v 1 -vf "scale=-2:900" /tmp/rave-poster.png -y
cwebp -q 76 -m 6 /tmp/rave-poster.png -o assets/rave-poster.webp
```

| file | source | output | duration | aspect |
|---|---|---|---|---|
| `thotti.mp4` | 23.5 MB upscaled | 4.2 MB | 20.1s, 1600x914 | 1.751 landscape |
| `rave.mp4` | 7.4 MB original | 4.4 MB | 24.6s, 720x1280 | 0.562 portrait |
| `reception.mp4` | 16.3 MB upscaled | 3.5 MB | 14.8s, 1600x900 | 1.778 landscape |

Two of the three grew — 3.1 to 4.2 MB and 2.2 to 3.5 MB — and that is the whole
cost of the upscale showing up. It is spent on a plate that renders about
1250 CSS px wide, so it is on screen rather than thrown away, and only ever one
film at a time pays it.

**None of the three is fetched on a first load.** A film is requested only once
its beat is both live *and* within a viewport of the screen — being live alone
is not enough, because the story names beat 0 live the moment the page boots and
that used to cost 3 MB before the reader had scrolled. `scripts/story-clips.js`
raises `preload` from `none` at that point, and the posters (63–106 KB each,
WebP) hold the frame until then.

**Each poster is cut from the film it stands in for, after encoding**, so its
aspect matches to three decimal places and the swap from poster to first frame
does not shift the crop. Re-cut all three whenever a film is re-encoded — a
poster left over from a previous version is the one mismatch nothing else on
the page will catch for you.

None of the three matches the photographs' portrait 4:5 slot, so all three are
cropped by `object-fit: cover`: the two landscape films keep roughly the middle
half of their width, and portrait `rave.mp4` keeps roughly the middle two thirds
of its height. If you replace one and its subject is off-centre, move the crop
rather than the frame — there is an `object-position` note in
`styles/05-media.css`.
