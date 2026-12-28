# GSV Sports homepage

Redesign preview of the GSV Sports homepage. Static HTML, CSS and one ES module, with no build step. To run it locally, serve this folder over http (`npx serve`).

Live preview: https://brwndo.github.io/gsv-sports-hero/homepage/

| File | What it is |
| --- | --- |
| `index.html` | Page content |
| `home.css` | Colors, type sizes and spacing are the variables at the top |
| `home.js` | Hero wipe, both menus, live card backgrounds, wheel of names, videos and form handler |
| `hero-shader.js` | The hero shader plus a hover mode (`still`) for the session cards |

## Before launch

- Link previews use `assets/share.jpg` (1200 x 630). The `og:url` and `og:image` tags in `index.html` hold this preview's full address; change them to the live one.
- The page asks search engines not to index it. Remove the `robots` tag in `index.html` when it goes live.
- Fonts in `assets/fonts/` are trial cuts. Replace them with licensed webfonts. The trial Good Sans lacks some punctuation, so Hanken Grotesk fills it in.
- Replace the photos in `assets/photos/` and the videos in `assets/video/` with the original files.
- The sign-up form sends nothing. Connect it to HubSpot.
