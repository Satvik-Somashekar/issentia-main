# Issentia Events: project structure

A static site: no build step, no framework, no dependencies.

    python3 scripts/dev-server.py 4321

Serve it over http. Paths start at the site root, so opening a file directly will not work.

| path | what it is |
|---|---|
| `index.html` | Home |
| `about/`, `services/`, `work/`, `enquire/` | One `index.html` each |
| `styles/site.css` | Every style. Brochure colours are the variables at the top |
| `scripts/config.js` | Form delivery, WhatsApp number, Google reviews link, testimonials |
| `scripts/site.js` | Header, menu, gallery viewer, process steps, testimonials, form |
| `assets/img/` | Photos as WebP, named `name-width.webp` |
| `media-src/` | Old camera originals. Not in git, not deployed |

- The header, menu and footer are repeated in all five pages. Change one, change them all.
- Testimonials live in `config.js`; each one is a card. The WhatsApp button and Google reviews link stay hidden until they have a value there.
- While `formEndpoint` is empty, the enquiry form opens the visitor's email app with the details filled in.
- Gallery photos: add a `<button data-full="...">` in `work/index.html`. The viewer picks it up.
