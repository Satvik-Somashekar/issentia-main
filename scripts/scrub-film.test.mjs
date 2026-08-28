/**
 * Deterministic test of the scrub engine's state machine.
 *
 * The browser pane cannot exercise this: it runs eval in an isolated world (so
 * instrumentation never reaches the page's own writes), it does not dispatch
 * scroll events, and it kills rAF whenever it backgrounds itself. So the loop
 * is driven here against a stub DOM where every clock is under our control.
 *
 * Each case asserts on the one thing that matters to a reader: does
 * video.currentTime end up where the scroll position says it should be.
 */
const results = [];
function check(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
}

function makeEnv({ rafRuns = true, dropFirstRaf = false }) {
  const timers = [];
  let now = 0;
  let rafQueue = [];
  let rafSeq = 1;
  let droppedOne = false;

  const video = {
    id: "v", duration: 8, readyState: 4, muted: false, paused: true,
    _t: 0, seeks: 0,
    get currentTime() { return this._t; },
    set currentTime(v) { this._t = v; this.seeks++; },
    play() { return { catch() {} }; },
    load() {},
    pause() {},
    addEventListener(t, fn) { (this._l ||= {})[t] ||= []; this._l[t].push(fn); },
    querySelectorAll() { return []; },
    fire(t) { ((this._l || {})[t] || []).forEach((f) => f()); }
  };

  // Section geometry: 2400 tall, viewport 800 => 1600 of travel.
  const section = { offsetHeight: 2400, _top: 0, getBoundingClientRect() { return { top: this._top, bottom: this._top + 2400 }; } };
  const stage = { classList: { add() {} } };

  const listeners = {};
  const win = {
    innerHeight: 800,
    requestAnimationFrame(fn) {
      const id = rafSeq++;
      if (rafRuns) rafQueue.push({ id, fn });
      else if (dropFirstRaf && !droppedOne) { droppedOne = true; /* swallowed */ }
      return id;
    },
    cancelAnimationFrame(id) { rafQueue = rafQueue.filter((r) => r.id !== id); },
    setTimeout(fn, ms) { const t = { fn, at: now + ms, id: timers.length + 1 }; timers.push(t); return t.id; },
    clearTimeout(id) { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
    addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
    matchMedia() { return { matches: false, addEventListener() {} }; }
  };

  const doc = {
    hidden: false,
    documentElement: { clientHeight: 800 },
    addEventListener(t, fn) { (listeners["doc:" + t] ||= []).push(fn); },
    readyState: "complete"
  };

  return {
    video, section, stage, win, doc, listeners,
    fire(type) { (listeners[type] || []).forEach((f) => f()); },
    fireDoc(type) { (listeners["doc:" + type] || []).forEach((f) => f()); },
    flushRaf(n = 60) { for (let i = 0; i < n && rafQueue.length; i++) { const q = rafQueue.shift(); q.fn(); } },
    advance(ms) {
      now += ms;
      const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at);
      due.forEach((t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); t.fn(); });
    },
    scrollTo(progress) { section._top = -1600 * progress; }
  };
}

async function load(env) {
  global.window = env.win;
  global.document = env.doc;
  global.requestAnimationFrame = env.win.requestAnimationFrame.bind(env.win);
  global.cancelAnimationFrame = env.win.cancelAnimationFrame.bind(env.win);
  global.setTimeout = env.win.setTimeout.bind(env.win);
  global.clearTimeout = env.win.clearTimeout.bind(env.win);
  global.IntersectionObserver = class { constructor() {} observe() {} disconnect() {} };
  global.HTMLMediaElement = { NETWORK_NO_SOURCE: 3 };
  const mod = await import("./scrub-film.js?" + Math.random());
  mod.scrubFilm({ section: env.section, video: env.video, stage: env.stage, fps: 10, reduce: false });
  env.video.fire("loadedmetadata");
  env.video.fire("loadeddata");
  return mod;
}

/* ---- 1. normal path: rAF alive, easing converges on the right frame ---- */
{
  const env = makeEnv({ rafRuns: true });
  await load(env);
  env.scrollTo(0.5);
  env.fire("scroll");
  env.flushRaf(200);
  const want = 0.5 * 8;
  check("rAF alive: lands on the scrolled-to frame",
    Math.abs(env.video.currentTime - want) < 0.05,
    `t=${env.video.currentTime.toFixed(3)} want=${want}`);
}

/* ---- 2. rAF completely dead: the watchdog must still drive the film ---- */
{
  const env = makeEnv({ rafRuns: false });
  await load(env);
  env.scrollTo(0.75);
  env.fire("scroll");
  env.flushRaf(200);            // nothing queued; proves rAF is not the driver
  const beforeTimer = env.video.currentTime;
  env.advance(300);             // past WATCHDOG_MS
  const want = 0.75 * 8;
  check("rAF dead: watchdog advances the film",
    Math.abs(env.video.currentTime - want) < 0.001,
    `before=${beforeTimer.toFixed(3)} after=${env.video.currentTime.toFixed(3)} want=${want}`);
}

/* ---- 3. rAF dead, repeated scrolls: must keep tracking, never wedge ---- */
{
  const env = makeEnv({ rafRuns: false });
  await load(env);
  const seen = [];
  for (const p of [0.1, 0.4, 0.9, 0.2]) {
    env.scrollTo(p);
    env.fire("scroll");
    env.advance(300);
    seen.push(+env.video.currentTime.toFixed(3));
  }
  const want = [0.8, 3.2, 7.2, 1.6];
  check("rAF dead: keeps tracking across repeated scrolls",
    seen.every((v, i) => Math.abs(v - want[i]) < 0.001),
    `got=${JSON.stringify(seen)} want=${JSON.stringify(want)}`);
}

/* ---- 4. THE REGRESSION: a dropped rAF callback must not wedge the loop ----
   This is what the old `if (!rafId)` gate got wrong: the id stayed non-zero
   forever, so request() refused to schedule again and the film froze. */
{
  const env = makeEnv({ rafRuns: false, dropFirstRaf: true });
  await load(env);
  env.scrollTo(0.3);
  env.fire("scroll");           // schedules a frame that will never run
  env.advance(300);             // watchdog rescues it
  const afterFirst = env.video.currentTime;
  env.scrollTo(0.8);
  env.fire("scroll");           // must NOT be refused
  env.advance(300);
  check("a dropped rAF callback does not wedge the loop",
    Math.abs(env.video.currentTime - 6.4) < 0.001,
    `afterFirst=${afterFirst.toFixed(3)} afterSecond=${env.video.currentTime.toFixed(3)} want=6.4`);
}

/* ---- 5. returning from a hidden tab resyncs to the new scroll position ---- */
{
  const env = makeEnv({ rafRuns: true });
  await load(env);
  env.scrollTo(0.2);
  env.fire("scroll");
  env.flushRaf(200);
  const before = env.video.currentTime;
  // reader scrolls while the tab is in the background: no events delivered
  env.doc.hidden = true;
  env.scrollTo(0.9);
  env.doc.hidden = false;
  env.fireDoc("visibilitychange");
  check("visibilitychange resyncs to where the scroll actually is",
    Math.abs(env.video.currentTime - 7.2) < 0.001,
    `before=${before.toFixed(3)} after=${env.video.currentTime.toFixed(3)} want=7.2`);
}

/* ---- 6. duplicate seeks are dropped (decode work is not free) ---- */
{
  const env = makeEnv({ rafRuns: true });
  await load(env);
  env.scrollTo(0.5);
  env.fire("scroll");
  env.flushRaf(200);
  const settled = env.video.seeks;
  for (let i = 0; i < 10; i++) { env.fire("scroll"); env.flushRaf(200); }
  check("a settled film stops issuing seeks",
    env.video.seeks === settled,
    `seeks at settle=${settled}, after 10 more scrolls=${env.video.seeks}`);
}

/* ---- 7. clamping inside the pinned range ---- */
{
  const env = makeEnv({ rafRuns: false });
  await load(env);
  // -0.2 of the way: the section has entered the viewport but the pin has not
  // started, so progress is negative and must clamp to the first frame.
  env.scrollTo(-0.2); env.fire("scroll"); env.advance(300);
  const low = env.video.currentTime;
  // fully pinned at the end of its travel: the last frame, not past it.
  env.scrollTo(1.0); env.fire("scroll"); env.advance(300);
  const high = env.video.currentTime;
  check("clamps to [0, duration] across the pinned range",
    low === 0 && Math.abs(high - 8) < 0.001, `low=${low} high=${high}`);
}

/* ---- 8. a section scrolled entirely past is left alone, on purpose ----
   Not a freeze: there is nothing on screen to freeze. It costs no seek and no
   decode, and the next scroll that brings it back into view re-syncs it. */
{
  const env = makeEnv({ rafRuns: false });
  await load(env);
  env.scrollTo(0.5); env.fire("scroll"); env.advance(300);
  const settledSeeks = env.video.seeks;
  env.scrollTo(3.0);            // far below the fold
  env.fire("scroll"); env.advance(300);
  const whileOff = env.video.seeks;
  env.scrollTo(0.25);           // back into view
  env.fire("scroll"); env.advance(300);
  check("off-screen costs nothing, and coming back re-syncs",
    whileOff === settledSeeks && Math.abs(env.video.currentTime - 2) < 0.001,
    `seeksWhileOff=${whileOff - settledSeeks} tOnReturn=${env.video.currentTime.toFixed(3)} want=2`);
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
