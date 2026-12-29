import { config } from "./config.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* Header turns solid once the page moves. No scroll listener. */
const header = $(".header");
const mark = document.createElement("div");
mark.style.cssText = "position:absolute;top:0;height:40px;width:1px;pointer-events:none";
document.body.prepend(mark);
new IntersectionObserver(([e]) => header.classList.toggle("is-stuck", !e.isIntersecting)).observe(mark);

/* Dialogs: menu and lightbox. The browser handles focus and Escape. */
const lock = (d) => {
  document.documentElement.style.overflow = "hidden";
  d.showModal();
};
$$("dialog").forEach((d) => {
  d.addEventListener("close", () => { document.documentElement.style.overflow = ""; });
  $("[data-close]", d).addEventListener("click", () => d.close());
});
const menu = $(".menu");
$(".header__menu").addEventListener("click", () => lock(menu));
$$("a", menu).forEach((a) => a.addEventListener("click", () => menu.close()));

/* Gallery lightbox */
const box = $(".lightbox");
if (box) {
  const items = $$(".gallery button");
  let at = 0;
  const show = (i) => {
    at = (i + items.length) % items.length;
    const thumb = $("img", items[at]);
    const img = $("img", box);
    img.src = items[at].dataset.full;
    img.alt = thumb.alt;
    $("p", box).textContent = thumb.alt;
  };
  items.forEach((b, i) => b.addEventListener("click", () => { show(i); lock(box); }));
  $("[data-prev]", box).addEventListener("click", () => show(at - 1));
  $("[data-next]", box).addEventListener("click", () => show(at + 1));
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") show(at - 1);
    if (e.key === "ArrowRight") show(at + 1);
  });
  let x = null;
  box.addEventListener("touchstart", (e) => { x = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (x === null) return;
    const dx = e.changedTouches[0].clientX - x;
    if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1));
  });
}

/* Process steps: native horizontal scroll, plus arrows */
const steps = $(".steps");
if (steps) {
  const [prev, next] = $$(".steps__nav button");
  const go = (d) => steps.scrollBy({ left: d * steps.children[0].offsetWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  const ends = (el, btn) => new IntersectionObserver(([e]) => { btn.disabled = e.intersectionRatio > 0.95; }, { root: steps, threshold: [0, 0.95, 1] }).observe(el);
  ends(steps.firstElementChild, prev);
  ends(steps.lastElementChild, next);
}

/* Testimonials */
const quotes = $(".quotes");
if (quotes && config.testimonials.length) {
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  config.testimonials.forEach((t, i) => {
    const card = make("li", "review");
    card.style.setProperty("--i", i);
    /* No photo? The card shows the client's initial. */
    const photo = make("div", "review__photo", t.photo ? "" : t.name[0]);
    if (t.photo) {
      const img = make("img");
      Object.assign(img, { loading: "lazy", decoding: "async", alt: "", src: t.photo });
      photo.append(img);
    } else photo.setAttribute("aria-hidden", "true");
    const quote = make("blockquote");
    if (t.headline) quote.append(make("p", "review__lead", t.headline));
    t.message.split("\n\n").forEach((p) => quote.append(make("p", "", p)));
    const name = make("p", "review__name", t.name);
    if (t.event) name.append(make("small", "", t.event));
    card.append(photo, quote, name);
    $(".reviews", quotes).append(card);
  });
  const link = $(".link", quotes);
  link.hidden = !config.googleReviews;
  if (config.googleReviews) link.href = config.googleReviews;
  quotes.hidden = false;
  const seen = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { quotes.classList.add("is-seen"); seen.disconnect(); }
  }, { rootMargin: "0px 0px -20% 0px" });
  seen.observe($(".reviews", quotes));
}

/* WhatsApp */
if (config.whatsapp) {
  const a = document.createElement("a");
  a.className = "whatsapp";
  a.href = `https://wa.me/${config.whatsapp}`;
  a.target = "_blank";
  a.rel = "noopener";
  a.setAttribute("aria-label", "Chat with us on WhatsApp");
  a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 8.2c-.6 3.3 3.300 7.200 6.700 6.700l.500-1.700-2-1-1 .900c-1-.400-1.900-1.300-2.300-2.300l.900-1-1-2z" fill="currentColor" stroke="none"/></svg>';
  document.body.append(a);
}

/* Enquiry form */
const form = $(".form");
if (form) {
  const { date, undecided } = form.elements;
  const status = $(".form__status");
  const send = $("button[type=submit]", form);
  const now = new Date();
  date.min = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const messages = {
    name: "Please add your name.",
    phone: "Please add a phone number we can reach you on.",
    email: "Please add a valid email address.",
    date: "Please choose a date from today onwards, or tick “Not decided yet”.",
  };
  const check = (el) => {
    const bad = !el.disabled && (!el.validity.valid || (el.required && !el.value.trim()));
    el.setAttribute("aria-invalid", bad);
    $(`#${el.id}-error`).textContent = bad ? messages[el.name] : "";
    return !bad;
  };
  const fields = Object.keys(messages).map((n) => form.elements[n]);
  fields.forEach((el) => el.addEventListener("change", () => check(el)));
  undecided.addEventListener("change", () => {
    date.disabled = undecided.checked;
    if (undecided.checked) { date.value = ""; check(date); }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.textContent = "";
    status.classList.remove("is-error");
    const bad = fields.filter((el) => !check(el));
    if (bad.length) return bad[0].focus();

    const f = new FormData(form);
    if (f.get("website")) return; /* filled only by bots */
    const data = {
      Name: f.get("name"), Phone: f.get("phone"), Email: f.get("email"),
      "Event date": undecided.checked ? "Not decided yet" : f.get("date"),
      "City or venue": f.get("place"), Guests: f.get("guests"),
      Functions: f.getAll("functions").join(", "), "Help needed": f.getAll("services").join(", "),
      Budget: f.get("budget"), Message: f.get("message"),
    };
    const subject = `Wedding enquiry from ${data.Name}`;

    if (!config.formEndpoint) {
      const body = Object.entries(data).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
      location.href = `mailto:${config.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      status.textContent = `Your email app should open with your details filled in. Press send there to reach us. If nothing opens, write to ${config.email}.`;
      return;
    }

    send.disabled = true;
    send.textContent = "Sending…";
    try {
      const payload = { ...data, email: data.Email, subject };
      if (config.formAccessKey) payload.access_key = config.formAccessKey;
      const res = await fetch(config.formEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(res.status);
      form.hidden = true;
      const done = $(".done");
      done.hidden = false;
      done.focus();
    } catch {
      status.classList.add("is-error");
      status.textContent = `Your enquiry didn’t go through. Please try again, or write to ${config.email}.`;
    } finally {
      send.disabled = false;
      send.textContent = "Send enquiry";
    }
  });
}
