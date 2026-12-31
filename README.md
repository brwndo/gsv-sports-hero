# GSV Sports hero shader

An animated background for the GSV Sports hero. It renders folded concentric rings lit by a moving red light, and it responds to the pointer.

Live demo: https://brwndo.github.io/gsv-sports-hero/

Homepage redesign using this shader: https://brwndo.github.io/gsv-sports-hero/homepage/ (source in [`homepage/`](homepage/))

## Stack

- Plain JavaScript (an ES module) and raw WebGL 1, with one GLSL fragment shader.
- No dependencies, no framework and no build step. The whole effect is `hero-shader.js` (about 15 KB unminified).
- It runs in every current browser (Chrome, Safari, Firefox and Edge, on desktop and mobile).

## Files

| File | What it is |
| --- | --- |
| `hero-shader.js` | The shader and its runtime. This is the only file you need. |
| `index.html` | A demo page with the full hero layout (nav, headline, copy). Use it as a reference. |
| `hero-tool.js` | Optional design tool: text toggle, colorways and PNG export. Not needed on production sites. |

## Install

### 1. Add a canvas behind your hero content

```html
<section class="hero">
  <canvas class="hero__canvas" aria-hidden="true"></canvas>
  <!-- your hero content -->
</section>
```

```css
.hero {
  position: relative;
  min-height: 100vh;
  overflow: hidden;
  isolation: isolate;
}
.hero__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  z-index: -1;
  /* Shown before the first frame draws, and if WebGL is unavailable. */
  background: linear-gradient(112deg, #d9213a 0%, #c41e3a 38%, #5a2f9c 62%, #1f55d0 82%, #3f8fb0 100%);
}
```

The canvas fills its parent, so size the hero section and the shader follows.

### 2. Start the shader

```html
<script type="module">
  import { createHeroShader } from '/path/to/hero-shader.js';
  createHeroShader(document.querySelector('.hero__canvas'));
</script>
```

It has to be loaded as a module (`type="module"`), and the page has to be served over http(s). Opening the HTML file directly from disk won't work. For local testing, run `npx serve` in the folder.

## Options

Pass an options object as the second argument. Every option is optional.

```js
createHeroShader(canvas, {
  speed: 1,        // animation speed multiplier. 0 freezes the motion.
  grain: 0.4,      // surface grain strength. 0 turns it off.
  bandWidth: 0.24, // width of one fold, in geometry units
  maxDpr: 2,       // caps the pixel ratio. Lower it to 1.5 for weaker GPUs.
  palette: 'gsv-red', // 'gsv-red', 'red-violet', 'blue-violet', or a custom object (see below)
  ratio: 1.067,    // fold scale step (see Fold scale)
  vivid: 0,        // color wash: 0 is the lit object, 1 is saturated color that climbs the creases
  low: 0,          // light height: 1 is a low raking light from the left with long shadows
  drift: 0,        // how far the light wanders over time
  enter: 0,        // how far the rings slide in on load (the homepage uses 0.16)
  violet: false,   // force the blue-to-violet color wash whatever the palette
  form: 'rings',   // 'rings' fills the screen; 'tracks' is the same with vertical bars; 'ball' is one centered orb
  orbBand: 0.24,   // fold width inside the orb (0.24 gives one ring)
  breakpoints: [   // [minViewportWidth, cssPixelsPerUnit, centerX, centerY], largest first
    [1200, 900, 1.00, 0.98],
    [768,  760, 0.74, 0.86],
    [0,    620, 0.42, 0.95],
  ],
});
```

About `breakpoints`: the rings are drawn at a fixed pixel size and don't scale while the window resizes, so they don't flicker. They only rescale when the viewport width crosses one of these breakpoints. `cssPixelsPerUnit` sets how large the rings are. `centerX` and `centerY` place the ring center relative to the middle of the viewport, measured in the same units (positive values are up and to the right).

### The homepage look

The GSV Sports homepage and the demo page both use:

```js
createHeroShader(canvas, { drift: 1, enter: 0.16, low: 0.7, vivid: 1 });
```

`vivid`, `low` and `drift` can be changed live with `hero.setLook({ vivid, low, drift })`.

### Tracks

`form: 'tracks'` is the full-screen hero with straight vertical bars in place of the rings: the same folds, palette, light, drift and pointer light. The bars are narrowest on the right and widen to the left by the same fold ratio. On the demo page, `#tracks` opens on them: https://brwndo.github.io/gsv-sports-hero/#tracks

### Ball

`form: 'ball'` draws one centered orb instead of the full-screen rings, on the palette's `ground` color. It has one ring inside, and vertical fluted-glass slices cross it, pulling its rim into spikes at the seams. The orb follows the pointer, up to 15% of the screen width sideways and 10% of its height up and down, and eases back to the middle when the pointer leaves. Switch live with `hero.setForm('rings' | 'tracks' | 'ball')`. The earlier names `'bars'` and `'orb'` (and `#bars`, `#orb`) still work.

On the demo page, add `#ball` to the address to open on it: https://brwndo.github.io/gsv-sports-hero/#ball

### Scroll reveal

`hero.setReveal({ progress })` masks the rings open one at a time, for a hero that opens as the page scrolls. `progress` runs from 0 (hidden, transparent canvas) to 1 (fully open, the default). Other settings: `from: 'outside' | 'inside'` (which ring opens first), `flip` (reverse the sweep direction) and `overlap` (0.65 by default; how much each ring's turn overlaps the next).

```js
addEventListener('scroll', () => {
  hero.setReveal({ progress: Math.min(1, scrollY / innerHeight) });
}, { passive: true });
```

## Fold scale

Each fold is a fixed ratio wider than the one inside it (a geometric progression). We judge size by proportion, so a constant ratio reads as an even, steady step. It works the same way as a modular type scale. The fold crossing the middle of the screen keeps its width (`bandWidth`) at every ratio.

| Ratio | Name | Outermost vs innermost visible fold |
| --- | --- | --- |
| `1.067` (default) | Minor second | about 1.7× |
| `1.1` | | about 2.1× |
| `1.125` | Major second | about 2.6× |

```js
hero.setRatio(1.125); // animates to the new spacing
```

Any value works. `1` makes every fold the same width. The presets are exported as `RATIOS`.

## Colorways

There are three built-in presets, exported as `PALETTES` from `hero-shader.js`:

| Key | Look |
| --- | --- |
| `gsv-red` | The default: blue object with brand teal (#5CB8AD) on the inner rings, red light. Color wash runs blue to red. |
| `red-violet` | Violet object, crimson light. Color wash runs blue to magenta. |
| `blue-violet` | Blue object, violet light. Color wash runs blue to violet (the homepage's closing section). |

Switch at runtime with a short crossfade:

```js
hero.setPalette('blue-violet');
```

For a custom colorway, pass an object with the same keys. Each color is an `[r, g, b]` array from 0 to 1:

```js
hero.setPalette({
  teal: [0.36, 0.72, 0.68],   // object, inner rings
  blue: [0.10, 0.36, 0.86],   // object, outer rings
  shadow: [0.07, 0.13, 0.50], // creases and shadowed faces
  light: [0.93, 0.10, 0.14],  // the moving light
  glow: [0.98, 0.42, 0.52],   // brightest part of the light
  wash: [0.98, 0.62, 0.72],   // soft bloom in the top-left corner
  ground: [0.055, 0.086, 0.314], // background around the orb (form: 'orb')
  violet: [0],                // color wash (vivid): 0 blue to red, 1 blue to violet, between blends
});
```

## Exporting images

`hero.exportImage({ width, height })` renders the current frame at that size and returns a PNG `Blob`. It only draws the shader, so page text and UI never appear in it. The composition matches a 1920px-wide desktop view, scaled up to the size you ask for. Large sizes are rendered in tiles, so GPU size limits don't cap them.

```js
const blob = await hero.exportImage({ width: 3840, height: 2160 });
```

## Design tool

The demo page (https://brwndo.github.io/gsv-sports-hero/) has a small control button in the bottom-right corner. It opens a panel with:

- Text: hides or shows the nav and hero copy
- Form: Rings, Tracks or Ball (choosing Tracks or Ball adds `#tracks` or `#ball` to the address, so a copied link opens on it)
- Color: the three colorway presets
- Color wash, Light height, Drift: sliders for the lighting (they start at the homepage look)
- Scale: the three fold ratios
- Export: HD (1920×1080), 4K (3840×2160) or 6K (6144×3456), with a Download PNG button

To use the tool on another page (leave it off production sites):

```js
import { mountHeroTool } from './hero-tool.js';
mountHeroTool(hero, { textSelector: '.nav, .hero__content' });
```

`textSelector` lists the elements the Text toggle hides.

A 6K PNG is about 40 MB. iPhone and iPad Safari limit how big a canvas can be, so on those devices 6K may fail with a message. Use a desktop browser for 6K.

## Updating

GitHub Pages lets browsers cache scripts for about 10 minutes, so after a push people can get the new page with the old scripts. The demo imports them with `?v=6`; raise that number in `index.html` and `hero-tool.js` whenever `hero-shader.js` or `hero-tool.js` changes.

## Cleanup

`createHeroShader` returns an object with a `destroy()` method. It stops the animation and removes every listener and GPU resource. Call it when the hero leaves the page in a single-page app.

```js
const hero = createHeroShader(canvas);
// later
hero.destroy();
```

## Built-in behavior

- Intro: the rings fade up from dark and slide in (with `enter`) once the hero is on screen.
- Pointer: a red light follows the cursor, and the rings shift with a slight parallax. It listens on `window`, so content layered over the canvas doesn't block it.
- Reduced motion: if the visitor has `prefers-reduced-motion` turned on, the effect renders one still frame and doesn't animate.
- Performance: rendering pauses when the hero is scrolled offscreen or the tab is hidden. It's a single full-screen draw per frame.
- No WebGL: the canvas gets the class `hero-shader--fallback` and nothing else runs, so the CSS gradient above shows instead.

## Framework notes

React or Next.js. The module touches `window`, so only start it in an effect on the client:

```jsx
import { useEffect, useRef } from 'react';
import { createHeroShader } from './hero-shader.js';

export function HeroCanvas() {
  const ref = useRef(null);
  useEffect(() => {
    const hero = createHeroShader(ref.current);
    return () => hero.destroy();
  }, []);
  return <canvas ref={ref} className="hero__canvas" aria-hidden="true" />;
}
```

In Next.js, put this in a client component (`'use client'`).

Vue and Svelte work the same way: create the shader when the component mounts and call `destroy()` when it unmounts.

Webflow, WordPress and other CMS sites:

1. Upload `hero-shader.js` somewhere it can be served over https, such as your CDN, the site's asset host, or this repo's Pages URL (`https://brwndo.github.io/gsv-sports-hero/hero-shader.js`).
2. Add an Embed element inside the hero section containing `<canvas class="hero__canvas" aria-hidden="true"></canvas>`. Give the section `position: relative` and the canvas the CSS above.
3. In the page's custom code (before `</body>`), add:

```html
<script type="module">
  import { createHeroShader } from 'https://YOUR-HOST/hero-shader.js';
  createHeroShader(document.querySelector('.hero__canvas'));
</script>
```

If you load the file from a different domain than the site, the host has to send CORS headers. GitHub Pages and most CDNs already do.

## Changing the look

The visual settings live in the shader string at the top of `hero-shader.js`, and each one has a comment:

- Colors: use the `PALETTES` object or `setPalette()` (see Colorways).
- Light position and reach: `redPos` and `reach`.
- Fold shape: `foldHeight()` and `relief`.
- Crease thickness across the diagonal: `lip`.
