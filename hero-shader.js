/**
 * GSV Sports hero shader
 * Concentric folded rings rendered in a single WebGL fragment shader.
 *
 * Usage:
 *   import { createHeroShader } from './hero-shader.js';
 *   const hero = createHeroShader(document.querySelector('canvas'));
 *   // hero.destroy() to clean up
 *
 * Options (all optional):
 *   bandWidth  number  width of the fold at the viewport center, in geometry units
 *   ratio      number  scale step between neighboring folds (see RATIOS), 1 = all equal
 *   breakpoints array  [[minViewportWidth, cssPixelsPerUnit, centerX, centerY], ...]
 *                      largest first. Geometry is a fixed pixel size and the ring
 *                      center a fixed offset from the viewport center (in units);
 *                      both change only when the viewport crosses a breakpoint.
 *   speed      number  global animation speed multiplier
 *   grain      number  surface grain strength, baked into the material (0 to disable)
 *   maxDpr     number  device pixel ratio cap
 *   palette    string|object  a key of PALETTES or a custom palette object
 *   drift      number  how far the light wanders over the rings, 0 (almost still) to 1
 *   vivid      number  0: lit object with shadows, 1: saturated color wash that climbs the creases
 *   violet     boolean force the blue-to-violet color wash, whatever the palette (palettes set their own)
 *   low        number  how low the light sits, 0 (high, short shadows) to 1 (raking, long shadows)
 *   enter      number  how far the rings travel inward on load, in geometry units (0 = off)
 *
 * Reveal: each fold can turn transparent, one after another, to
 * show whatever sits behind the canvas. See setReveal() at the bottom.
 *
 * Returns { setReveal(settings), setPalette(nameOrObject), setRatio(k), setLook({ drift, low, vivid }),
 *           exportImage({ width, height }), destroy() }
 */

// Fold scale ratios. Each fold is k times wider than the one inside it, so the
// steps read as even (we judge size by proportion). Named after the matching
// musical intervals, as in modular type scales.
export const RATIOS = [
  { value: 1.067, label: 'Minor second' },
  { value: 1.1, label: '1.1' },
  { value: 1.125, label: 'Major second' },
];

// Colorways. Every color is linear 0..1 RGB.
//   teal / blue  the folded object itself (inner rings / outer rings).
//                GSV Red's teal is the brand teal, #5CB8AD, used only in these graphics.
//   shadow       color in the creases and shadowed faces
//   light / glow the moving light that sweeps color over the object
//   wash         soft bloom in the top-left corner
//   violet       the color wash (vivid): [0] runs blue to red, [1] blue to violet, between blends the two
export const PALETTES = {
  'gsv-red': {
    label: 'GSV Red',
    teal: [0.361, 0.722, 0.678], blue: [0.10, 0.36, 0.86], shadow: [0.07, 0.13, 0.50],
    light: [0.93, 0.10, 0.14], glow: [0.98, 0.42, 0.52], wash: [0.98, 0.62, 0.72], violet: [0], ground: [0.055, 0.086, 0.314],
  },
  'red-violet': {
    label: 'Red Violet',
    teal: [0.60, 0.42, 0.84], blue: [0.36, 0.16, 0.68], shadow: [0.17, 0.06, 0.38],
    light: [0.90, 0.08, 0.26], glow: [0.98, 0.40, 0.66], wash: [0.98, 0.60, 0.82], violet: [0.5], ground: [0.110, 0.040, 0.220],
  },
  'blue-violet': {
    label: 'Blue Violet',
    teal: [0.42, 0.66, 0.96], blue: [0.12, 0.26, 0.80], shadow: [0.05, 0.08, 0.36],
    light: [0.50, 0.18, 0.86], glow: [0.78, 0.52, 0.98], wash: [0.80, 0.70, 1.00], violet: [1], ground: [0.060, 0.050, 0.240],
  },
};
const PALETTE_KEYS = ['teal', 'blue', 'shadow', 'light', 'glow', 'wash', 'violet', 'ground'];

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;

uniform vec2  uRes;
uniform float uTime;
uniform vec2  uMouse;     // smoothed pointer, 0..1, y up
uniform float uHover;     // 0..1, eased pointer presence
uniform float uIntro;     // 0..1, eased load-in
uniform float uEnter;     // 0..1, time through the rings' move on load
uniform float uTravel;    // how far the rings move on load, in units
uniform float uVivid;     // 0..1, how much of the saturated color wash to use
uniform float uViolet;    // 0: the wash runs blue to red, 1: blue to violet, between blends them
uniform float uLow;       // 0..1, how low the light sits
uniform float uDrift;     // 0..1, how far the light wanders
uniform vec2  uCenter;    // ring center, offset from viewport center, in units
uniform float uUnit;      // device pixels per geometry unit (fixed per breakpoint)
uniform float uBand;     // fold width at the viewport center
uniform float uRatio;    // each fold is this many times wider than the one inside it
uniform float uGrain;
uniform float uPx;      // device pixel ratio
uniform vec2  uOffset;  // tile origin in pixels (for tiled high-res export)
uniform vec3  uTeal;
uniform vec3  uBlue;
uniform vec3  uShadow;
uniform vec3  uLight;
uniform vec3  uGlow;
uniform vec3  uWash;
uniform vec3  uGround;   // background around the orb (form: 'orb')
uniform float uOrb;      // 0: rings fill the screen, 1: one centered orb behind fluted glass
uniform float uBars;     // 1: vertical bars in place of the rings, same folds and light

// Reveal: how far each fold on screen has opened, 0..1.
#define FOLDS 32
uniform float uFolds[FOLDS];
uniform float uFirst;     // ring index stored in uFolds[0]
uniform float uFlip;      // 0: folds open from their inner edge, 1: from their outer edge

const float PI = 3.14159265;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// x: 0 = inner rings (teal) .. 1 = outer rings (red / pink)
vec3 palette(float x) {
  vec3 teal   = vec3(0.40, 0.74, 0.66);
  vec3 blue   = vec3(0.10, 0.40, 0.88);
  vec3 indigo = vec3(0.20, 0.26, 0.76);
  vec3 purple = vec3(0.52, 0.16, 0.56);
  vec3 red    = vec3(0.90, 0.10, 0.13);
  vec3 rose   = vec3(0.94, 0.30, 0.40);
  vec3 c = teal;
  c = mix(c, blue,   smoothstep(0.02, 0.16, x));
  c = mix(c, indigo, smoothstep(0.22, 0.32, x));
  c = mix(c, purple, smoothstep(0.30, 0.40, x));
  c = mix(c, red,    smoothstep(0.38, 0.50, x));
  c = mix(c, rose,   smoothstep(0.80, 1.00, x));
  return c;
}

// The violet color wash, from cool (0) to the hottest point of the light (1).
vec3 washViolet(float w) {
  vec3 c = mix(vec3(0.35, 0.62, 0.95), vec3(0.10, 0.34, 0.86), smoothstep(-0.62, -0.10, w));
  c = mix(c, vec3(0.14, 0.22, 0.74), smoothstep(0.08, 0.26, w));
  c = mix(c, vec3(0.25, 0.16, 0.68), smoothstep(0.24, 0.42, w));
  c = mix(c, vec3(0.37, 0.16, 0.74), smoothstep(0.38, 0.54, w));
  c = mix(c, vec3(0.49, 0.20, 0.86), smoothstep(0.52, 0.76, w));
  c = mix(c, vec3(0.64, 0.38, 0.95), smoothstep(0.92, 1.12, w));
  c = mix(c, vec3(0.82, 0.68, 1.00), smoothstep(1.06, 1.36, w));
  return c;
}

// The same wash, blue to red.
vec3 washRed(float w) {
  vec3 c = mix(vec3(0.20, 0.58, 0.82), vec3(0.02, 0.38, 0.88), smoothstep(-0.62, -0.10, w));
  c = mix(c, vec3(0.16, 0.27, 0.74), smoothstep(0.08, 0.26, w));
  c = mix(c, vec3(0.50, 0.15, 0.47), smoothstep(0.24, 0.42, w));
  c = mix(c, vec3(0.80, 0.06, 0.21), smoothstep(0.38, 0.54, w));
  c = mix(c, vec3(1.00, 0.04, 0.03), smoothstep(0.52, 0.76, w)); // close to Victory Red, #FF1301
  c = mix(c, vec3(1.00, 0.24, 0.35), smoothstep(0.92, 1.12, w));
  c = mix(c, vec3(1.00, 0.60, 0.78), smoothstep(1.06, 1.36, w));
  return c;
}

vec3 wash(float w) {
  if (uViolet < 0.001) return washRed(w);
  if (uViolet > 0.999) return washViolet(w);
  return mix(washRed(w), washViolet(w), uViolet);
}

// Height of one fold across its width (t: 0..1).
// A long rise and a short drop, so the rings stack like overlapping pleats.
// lip: how much of the fold width the crease (the drop) takes up.
float foldHeight(float t, float lip) {
  // Near-linear rise gives a flat facet; a short drop makes a sharp crease.
  float edge = 1.0 - lip;
  float rise = clamp(t / edge, 0.0, 1.0);
  rise = mix(rise, rise * rise * (3.0 - 2.0 * rise), 0.25);
  float drop = 1.0 - smoothstep(edge, 1.0, t);
  return rise * drop;
}

// Distance past the opening edge, in units. Positive is open, negative is still covered.
// t: position across the fold, 0..1. width: the fold's width.
float opened(float fold, float t, float width) {
  if (fold <= 0.0) return -1.0;
  if (fold >= 1.0) return 1.0;
  return (uFlip > 0.5 ? t - (1.0 - fold) : fold - t) * width;
}

void main() {
  // full red-to-teal sweep instead of only the inner rings.
  // Geometry lives in fixed-size units (set per breakpoint in JS), anchored to
  // the viewport center. Resizing the window crops or reveals rings but never
  // rescales them, so fine creases don't shimmer while you drag.
  float aspect = uRes.x / uUnit;                             // viewport width, in units
  float zoom = uRes.y / uUnit;                               // viewport height, in units
  vec2 frag = gl_FragCoord.xy + uOffset;
  vec2 p = (frag - 0.5 * uRes) / uUnit;           // y up
  vec2 m = (uMouse - 0.5) * vec2(aspect, zoom);              // pointer in same space

  float t = uTime;
  float intro = uIntro;

  // ---- Alt form: one centered orb of rings, seen through vertical fluted glass.
  // Each flute shows its own slice of the orb, shifted a little, and pulls the
  // picture toward the middle near its edges, which draws the rim into spikes.
  float orb = step(0.5, uOrb);
  // Orb radius, in units: fixed unless the screen is too small.
  float R = min(0.475, min(0.525 * aspect, 0.55 * zoom));
  float seam = 0.0, seamLine = 0.0, fluteT = 0.5;
  float maskX = p.x;                                          // the outline stays a true circle
  if (orb > 0.5) {
    float W = R * 0.27;                                       // flute width
    float u = p.x / W + 0.22 * sin(p.x / W * 1.3 + 0.7);      // uneven spacing
    float fu = fract(u);
    float sd = min(fu, 1.0 - fu);                             // distance to the nearest seam
    seam = exp(-sd * 16.0);
    seamLine = exp(-sd * W * uUnit / max(uPx, 1.0) * 0.9);    // about a pixel wide
    fluteT = fu;
    // Each flute shows its own slice, offset sideways as a whole, so the rings stay round
    // inside it, with only a slight lens curve.
    float fid = floor(u);
    p.x += W * (0.32 * sin(fid * 2.3 + 1.0) + 0.12 * (fu - 0.5));
    // The orb follows the pointer, up to 15% of the screen width sideways and 10% of
    // its height up and down, sliding behind the glass (the flutes stay put).
    // It drifts back to the middle when the pointer leaves.
    vec2 follow = (uMouse - 0.5) * vec2(0.30 * aspect, 0.20 * zoom) * uHover;
    p -= follow;
    maskX -= follow.x;
    m -= follow;
    p.y *= 1.0 - 0.20 * seam * sqrt(seam);                    // short spikes at the seams
  }

  // Ring center sits up and to the right of the viewport center (the orb is centered).
  vec2 C = uCenter * (1.0 - orb);

  // Mouse parallax: inner rings sit "closer" and shift more than outer ones,
  // so the stack reads as layered depth.
  vec2 mPar = (uMouse - 0.5) * vec2(aspect, zoom);
  float r0 = length(p - C);
  if (uBars > 0.5) r0 = length(C) - p.x;                    // depth by column only, so bars stay straight
  float depth = mix(0.055, 0.018, smoothstep(0.4, 2.6, r0));
  vec2 pp = p - mPar * depth;

  vec2 d = pp - C;
  float r = length(d);
  vec2 dir = d / r;
  float ang = atan(d.y, d.x);
  // Bars: the same folds laid out straight. Distance runs right to left, so the bars
  // are narrowest on the right (where the rings' tight center sits) and widen to the left,
  // with the same width as the rings' fold at the middle of the screen.
  if (uBars > 0.5) {
    r = length(C) - pp.x;
    dir = vec2(-1.0, 0.0);
    ang = pp.y * 1.5 - 1.2;                                   // wobble and sheen run along each bar
  }

  // Fixed organic wobble so the circles don't look compass-drawn.
  // Kept small: the varying crease thickness already adds organic character,
  // and a stronger wobble makes the rings read as bent.
  float wob = 0.010 * sin(ang * 3.0 + r * 1.7)
            + 0.006 * sin(ang * 5.0 + r * 3.1)
            + 0.010 * (mix(noise(vec2(ang * 2.2, r * 1.3)), noise(dir * 1.4 + r * 1.3), orb) - 0.5);
  // Subtle slow sway so the rings feel alive without competing with the light.
  wob += 0.010 * sin(ang * 2.0 + r * 2.3 + t * 0.22)
       + 0.006 * sin(ang * 4.0 - r * 1.9 - t * 0.17);
  // The orb's folds are much narrower, so it gets a gentler wobble, fading out at the center.
  wob *= mix(1.0, 0.35 * smoothstep(0.0, 0.5 * R, r), orb);
  // Bars stay perfectly straight: no wobble or sway.
  wob *= 1.0 - step(0.5, uBars);

  // On load the rings close in on their center, inner ones first. The delay grows
  // gradually with the radius, so neighboring rings never cross.
  float settle = clamp(uEnter * 1.5 - 0.5 * clamp(r / 2.6, 0.0, 1.0), 0.0, 1.0);
  float rr = r + wob - uTravel * pow(1.0 - settle, 3.0);
  // Geometric fold widths: fold n+1 is uRatio times wider than fold n.
  // Measured from the ring that crosses the viewport center (rRef), where the
  // fold width is uBand. Summing the series gives the radius of ring n:
  //   r(n) = rRef + uBand * (k^n - 1) / (k - 1)
  // and inverting it gives the (fractional) ring index for any radius:
  //   n(r) = log(1 + (r - rRef) * (k - 1) / uBand) / log(k)
  // The local fold width is then uBand + (r - rRef) * (k - 1).
  float k = uRatio;
  float rRef = length(C);
  // On small screens the orb shrinks, and its folds shrink with it.
  float band = uBand * mix(1.0, R / 0.475, orb);
  float localW = max(band + (rr - rRef) * (k - 1.0), 0.02);
  float f = abs(k - 1.0) < 1e-4
    ? (rr - rRef) / band
    : log(max(1.0 + (rr - rRef) * (k - 1.0) / band, 1e-4)) / log(k);

  // Fold thickness: along a diagonal through the middle of the viewport
  // (bottom left to top right) each crease is thin; toward the top and bottom
  // of the screen the creases thicken. The rings themselves stay round.
  vec2 lineP = vec2(-0.175, -0.01);
  vec2 lineN = vec2(-0.460, 0.888);                          // normal to the line
  float lineD = dot(p - lineP, lineN);
  float lip = mix(0.05, 0.11, smoothstep(0.0, 0.6, abs(lineD)));
  // Bars keep one crease width top to bottom; a varying width reads as a bend on a straight bar.
  lip = mix(lip, 0.07, step(0.5, uBars));
  // Center each crease on a fixed radius. The crease thickens and thins
  // symmetrically around that circle, so the rings stay perfectly round
  // instead of the crease edge drifting in and out along each ring.
  float fc = f + 0.5 * lip;
  float id = floor(fc);
  float ft = fract(fc);

  // ---- Reveal: is this pixel's fold open here?
  float at = id - uFirst;
  float side = ft < 0.5 ? -1.0 : 1.0;                        // nearest neighboring fold
  float fold = 0.0, beside = 0.0;
  for (int i = 0; i < FOLDS; i++) {
    if (abs(float(i) - at) < 0.5) fold = uFolds[i];
    if (abs(float(i) - at - side) < 0.5) beside = uFolds[i];
  }
  float px = 1.0 / uUnit;
  float cover = 1.0 - smoothstep(-0.7 * px, 0.7 * px, opened(fold, ft, localW));
  float coverBeside = 1.0 - smoothstep(-0.7 * px, 0.7 * px, opened(beside, step(side, 0.0), localW));
  // Smooth the boundary with the neighboring fold, which may be open when this one isn't.
  float edgeDist = min(ft, 1.0 - ft) * localW;
  cover = mix(cover, coverBeside, 0.5 * (1.0 - smoothstep(0.0, 1.4 * px, edgeDist)));
  // The pleat keeps its position and shading. The opening only masks it, like a wipe.

  // Fold surface normal from the fold profile, along the radial direction.
  float e = 0.004;
  float h0 = foldHeight(ft, lip);
  float h1 = foldHeight(min(ft + e, 1.0), lip);
  float slope = (h1 - h0) / (e * localW);                     // dh / dr
  float relief = 0.06;

  // Surface grain: a static micro-texture baked into the material. It tilts
  // the normal per grain, so it only shows where light catches the surface.
  vec2 gp = frag / (uPx * 0.75);                  // grain cells, 0.75 CSS px
  vec2 gF = vec2(hash(gp), hash(gp + 37.17)) - 0.5;
  vec2 gC = vec2(hash(floor(gp / 2.0) + 11.3), hash(floor(gp / 2.0) + 71.9)) - 0.5;
  vec2 gN = gF * 0.7 + gC * 0.5;
  float gA = hash(gp + 5.3) - 0.5;                           // albedo speckle
  vec3 n = normalize(vec3(-dir * slope * relief + gN * uGrain, 1.0));
  // Matte: highlights use a much calmer normal, so they spread into a soft
  // sheen instead of glittering on every grain.
  vec3 nS = normalize(vec3(-dir * slope * relief + gN * uGrain * 0.2, 1.0));

  vec3 V = vec3(0.0, 0.0, 1.0);

  // ---- Material: the folded object itself is a cool blue that eases to teal
  // toward the ring center. Shadows stay blue.
  // Color radius: the orb packs the whole teal-to-blue range into its own radius.
  float rc = mix(r, r / R * 1.5, orb);
  // Bars: teal toward both side edges, away from the red in the middle.
  float bars = step(0.5, uBars);
  float edgeX = clamp(abs(p.x) / (0.5 * aspect), 0.0, 1.0);   // 0 at the middle, 1 at either edge
  rc = mix(rc, 0.35 + 1.1 * (1.0 - edgeX), bars);
  float x = clamp((rc - 0.45) / 2.2, 0.0, 1.0);
  vec3 albedo = mix(uTeal, uBlue, smoothstep(0.0, 0.35, x));
  albedo *= 1.0 + gA * uGrain * 0.3;
  vec3 shadowBlue = uShadow;

  // Occlusion where one fold tucks under the next.
  float lipK = 0.1 / lip;                                    // crease falloffs follow the lip
  // The lower the light, the further that shadow reaches across the next fold.
  float reachS = mix(0.35, 1.05, uLow) * (1.0 + 0.10 * uDrift * sin(t * 0.33));
  float shade = smoothstep(0.0, reachS, ft);
  float ao = mix(mix(0.62, 0.30, uLow), 1.0, shade);
  float crease = exp(-(1.0 - ft) * 16.0 * lipK) * smoothstep(1.0, 1.0 - 0.6 * lip, ft);
  float glint = exp(-(1.0 - ft) * 32.0 * lipK) * smoothstep(1.0, 1.0 - 0.15 * lip, ft);

  // Cool fill light from the top left gives the object its own form.
  vec3 Lkey = normalize(vec3(-0.6, 0.55, mix(0.6, 0.3, uLow)));
  float difK = max(dot(n, Lkey), 0.0);
  float specK = pow(max(dot(reflect(-Lkey, nS), V), 0.0), 5.0);
  vec3 obj = mix(shadowBlue, albedo, clamp((0.45 + 0.6 * difK) * ao, 0.0, 1.0));

  // ---- Red light: a large warm source off the left edge. It is what turns the
  // blue object red, falling off through purple into the blue. It drifts and
  // breathes slowly; the folds never move.
  vec2 redPos = vec2(-0.78 * aspect + 0.10 * aspect * sin(t * 0.09),
                     -0.10 + 0.18 * sin(t * 0.13 + 1.0));
  // The wider path: about 15 seconds a cycle, with x and y out of step so it doesn't repeat visibly.
  redPos += uDrift * vec2(0.13 * aspect * sin(t * 0.42), 0.34 * clamp(aspect / 1.9, 0.35, 1.0) * sin(t * 0.33));
  redPos.x -= (1.0 - intro) * 1.2;                           // slides in on load
  // Around the orb the light sits low on its left, close enough to wrap the rim.
  vec2 redOrb = vec2(-1.25 * R, -0.55 * R) + uDrift * R * vec2(0.30 * sin(t * 0.42), 0.55 * sin(t * 0.33));
  redOrb.x -= (1.0 - intro) * 1.2;
  redPos = mix(redPos, redOrb, orb);
  // Bars: the light sits low in the middle and drifts a little side to side.
  vec2 redBars = vec2(0.10 * aspect * uDrift * sin(t * 0.42), -0.45 * zoom + 0.12 * zoom * uDrift * sin(t * 0.33));
  redBars.y -= (1.0 - intro) * 0.8;
  redPos = mix(redPos, redBars, bars);
  vec2 dl = p - redPos;
  // The light's spread follows the viewport width so narrow screens still get
  // the full red-to-blue falloff. It's soft, so this never reads as flicker.
  float spread = mix(mix(clamp(aspect / 1.9, 0.35, 1.0), R * 0.95, orb), clamp(aspect / 1.9, 0.35, 1.0) * 0.55, bars);
  float reach = (2.35 + 0.10 * sin(t * 0.21)) * spread;
  float redI = 1.0 - smoothstep(0.55 * spread, reach, length(dl * vec2(0.85, 1.0)));
  vec3 Lred = normalize(vec3(-dl, mix(0.35, 0.18, uLow)));
  float difR = max(dot(n, Lred), 0.0);
  float specR = pow(max(dot(reflect(-Lred, nS), V), 0.0), 6.0);

  // ---- Pointer light: a warm light you carry over the surface.
  vec2 dm = p - m;
  vec3 Lptr = normalize(vec3(-dm, 0.5));
  float ptrFall = exp(-dot(dm, dm) * 3.5) * uHover;
  float difP = max(dot(n, Lptr), 0.0);
  float specP = pow(max(dot(reflect(-Lptr, nS), V), 0.0), 7.0);

  // How much warm light lands on each point. Faces turned away and tucked
  // creases receive less, so the shadows keep showing the blue object.
  float warm = redI * (0.90 + 0.45 * difR) * mix(0.55, 1.0, ao)
             + ptrFall * (0.15 + 0.45 * difP) * mix(0.5, 1.0, ao);
  warm = clamp(warm, 0.0, 1.0);
  warm = warm * warm * (3.0 - 2.0 * warm);

  vec3 red  = uLight;
  vec3 rose = uGlow;
  vec3 lit = mix(red, rose, smoothstep(1.0, 1.5, redI * (0.5 + difR))) * (0.84 + 0.18 * difR);
  // The shadow also crosses the red, turning it violet rather than brown.
  lit = mix(lit, mix(lit * 0.72, uShadow * 1.15, 0.42), (1.0 - shade) * uLow);
  vec3 col = mix(obj, lit, warm);

  float exposure = mix(0.55, 1.0, intro);
  col *= exposure;

  // Highlights: warm on red-lit areas, cool on the bare blue.
  vec3 hiTint = mix(mix(uTeal, vec3(1.0), 0.6), mix(uGlow, vec3(1.0), 0.6), warm);
  float topLeft = smoothstep(-0.2, 0.9, -p.x / aspect * 1.2 + p.y * 0.6 + 0.3);
  col += hiTint * (specK * 0.08 + crease * 0.07) * exposure;
  col += hiTint * (specR * redI * 0.12 + crease * redI * 0.08 + glint * redI * topLeft * 0.12);
  col += hiTint * (specP * ptrFall * 0.14 + crease * ptrFall * 0.08);

  // A soft glint that travels back and forth along the ring edges.
  float along = ang + 2.45 + 0.55 * sin(t * 0.37 + 0.6);
  float sheen = uDrift * exp(-along * along * 14.0) * exposure;
  col += hiTint * sheen * (crease * 0.20 + specK * 0.10 + 0.025 * ao);

  // ---- Color wash: one value, w, picks the color. It falls off with distance from
  // the light, dips in each fold's shadow, and leaks far along both sides of every
  // crease, which pulls the colors into long points.
  // The light sits low on the left, so the points climb up and to the right.
  vec2 hot = vec2(-0.60 * aspect, -0.40 * zoom)
           + uDrift * vec2(0.09 * aspect * sin(t * 0.42), 0.10 * zoom * sin(t * 0.33))
           - vec2((1.0 - intro) * 0.8, 0.0);
  float away = length((p - hot) * vec2(0.95, 0.80)) / mix(0.47, 1.0, clamp((aspect - 0.6) / 1.0, 0.0, 1.0));
  float base = 1.14 - 0.70 * away;
  if (bars > 0.5) {
    // Red down the middle, falling off through violet to blue and teal at both sides.
    vec2 hotB = vec2(redBars.x * 0.8, -0.30 * zoom);
    float awayB = length((p - hotB) * vec2(1.0, 0.30)) / (0.34 * aspect);
    base = 1.0 - 0.75 * awayB;
  }
  if (orb > 0.5) {
    // The orb: hot on its lower left, a warm rim all the way round, cool in the middle.
    vec2 hotO = redOrb * 0.55;
    float awayO = length((p - hotO) * vec2(0.95, 0.85)) / (R * 1.7);
    // The cool core sits a little up and to the right of the middle.
    float rim = smoothstep(0.25 * R, 1.0 * R, length(p - vec2(0.14, 0.10) * R));
    base = 0.45 - 0.90 * awayO + 0.85 * rim;
  }
  float thin = 0.08 / lip;
  float leak = (0.42 * exp(-(1.0 - ft) * 6.0 * thin) + 0.24 * exp(-ft * 15.0 * thin)) * mix(1.0, 0.45, orb);
  // The pointer carries its own light: it heats the color under it and climbs the creases too.
  // It stops short of pale pink, so white text stays readable.
  float strength = mix(0.55, 1.0, smoothstep(-0.2, 0.45, base));
  float pool = exp(-dot(dm, dm) * 6.5) * uHover;
  float carried = min(pool * (0.50 + 0.5 * leak), max(0.0, 1.0 - base - leak * strength));
  float dip = 0.34 * uLow;
  float w = base + leak * strength - dip * (1.0 - shade)
          + carried + sheen * (0.04 + 0.16 * crease);
  // Blend across the crease, one pixel wide, so the edge stays smooth.
  float across = base + carried + strength * (ft < 0.5 ? 0.42 : 0.24) - (ft < 0.5 ? 0.0 : dip);
  vec3 vivid = mix(wash(w), wash(across), 0.5 * (1.0 - smoothstep(0.0, 1.5 * px, edgeDist)));
  // Brand teal on the inner rings, top right, wherever the warm light doesn't reach.
  // Shadows keep the blue, so the folds still read.
  float inner = (1.0 - smoothstep(0.50, 1.20, rc)) * (1.0 - uViolet);
  vivid = mix(vivid, uTeal, inner * (1.0 - smoothstep(0.05, 0.40, w)) * mix(0.35, 1.0, shade));
  vivid *= (1.0 + (gA + gC.x) * uGrain * 0.10);
  // The crease itself is a fine bright line where the light is strongest.
  vivid = mix(vivid, mix(vec3(1.0, 0.66, 0.82), vec3(0.86, 0.74, 1.0), uViolet), 0.55 * exp(-edgeDist * 130.0) * smoothstep(0.45, 0.95, base));
  col = mix(col, vivid * exposure, uVivid);

  // Soft pink bloom where the light source is closest (top-left corner).
  float corner = smoothstep(0.55, 1.25, length((p - vec2(-0.5 * aspect, 0.5 * zoom)) * vec2(0.9, 1.2)));
  col = mix(col, uWash, (1.0 - corner) * 0.22 * exposure * (1.0 - uVivid));

  // The orb's soft edge, over the ground color with a faint glow of the light around it.
  if (orb > 0.5) {
    // The outline ignores the slices' sideways shift, so it stays round; only the
    // seams' spikes break it.
    float rMask = length(vec2(maskX, p.y)) - uTravel * pow(1.0 - settle, 3.0);
    float orbA = 1.0 - smoothstep(R * 0.86, R * 1.06, rMask);
    vec3 halo = mix(uBlue, uLight, smoothstep(0.2, 0.8, redI)) * 0.22 * exp(-max(rMask - R, 0.0) / (0.35 * R));
    // A fine line down each seam, where the glass edge catches the light.
    // Each flute is a rounded strip of glass: darker on its left, brighter on its right,
    // with a thin dark line where two strips meet.
    col *= mix(0.78, 1.14, smoothstep(0.0, 1.0, fluteT)) * (1.0 + 0.10 * seam * seam);
    col *= 1.0 - 0.45 * seamLine;
    // A shadowed crescent on the lower right, turned away from the light.
    float away2 = dot(normalize(p + 1e-4), vec2(0.62, -0.78));
    col *= 1.0 - 0.55 * smoothstep(0.45 * R, 0.95 * R, rMask) * smoothstep(0.1, 0.9, away2);
    col = mix(uGround + halo * exposure, col, orbA);
  }

  // Fade in.
  col *= smoothstep(0.0, 0.5, intro);

  // Color is multiplied by coverage, so an open pixel is exactly zero in every channel.
  // Otherwise browsers that blend it as premultiplied (Safari) add the hidden rings to the video.
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * cover, cover);
}
`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Hero shader compile error: ' + log);
  }
  return s;
}

export function createHeroShader(canvas, opts = {}) {
  const o = {
    breakpoints: [
      [1200, 900, 1.00, 0.98],
      [768,  760, 0.74, 0.86],
      [0,    620, 0.42, 0.95],
    ],
    bandWidth: 0.24,
    form: 'rings',   // 'rings' fills the screen; 'tracks' is the same with vertical bars; 'ball' is one centered orb
    orbBand: 0.24,   // fold width at the orb's center: one ring inside the orb
    speed: 1,
    grain: 0.4,
    maxDpr: 2,
    palette: 'gsv-red',
    ratio: 1.067,
    drift: 0,
    low: 0,
    vivid: 0,
    violet: false,
    enter: 0,
    ...opts,
  };

  const resolvePalette = (pal) => (typeof pal === 'string' ? PALETTES[pal] : pal) || PALETTES['gsv-red'];

  const gl = canvas.getContext('webgl', { antialias: false })
          || canvas.getContext('experimental-webgl', { antialias: false });
  if (!gl) {
    canvas.classList.add('hero-shader--fallback');
    return {
      setReveal() {},
      setPalette() {},
      setRatio() {},
      setLook() {},
      setForm() {},
      exportImage: () => Promise.reject(new Error('WebGL is not available')),
      destroy() {},
    };
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error('Hero shader link error: ' + gl.getProgramInfoLog(prog));
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = {};
  ['uRes', 'uTime', 'uMouse', 'uHover', 'uIntro', 'uCenter', 'uBand', 'uGrain', 'uPx', 'uUnit',
   'uOffset', 'uRatio', 'uTeal', 'uBlue', 'uShadow', 'uLight', 'uGlow', 'uWash',
   'uFolds', 'uFirst', 'uFlip', 'uGround', 'uOrb', 'uBars', 'uEnter', 'uTravel', 'uDrift', 'uLow', 'uVivid', 'uViolet']
    .forEach((k) => { u[k] = gl.getUniformLocation(prog, k); });

  // The forms are named Rings, Tracks and Ball in the tool; 'bars' and 'orb' still work.
  const FORM_ALIASES = { tracks: 'bars', ball: 'orb' };
  function uploadForm() {
    const form = FORM_ALIASES[o.form] || o.form;
    gl.uniform1f(u.uOrb, form === 'orb' ? 1 : 0);
    gl.uniform1f(u.uBars, form === 'bars' ? 1 : 0);
    gl.uniform1f(u.uBand, form === 'orb' ? o.orbBand : o.bandWidth);
  }
  uploadForm();
  let ratioCur = o.ratio;
  let ratioTarget = o.ratio;
  gl.uniform1f(u.uGrain, o.grain);
  gl.uniform2f(u.uOffset, 0, 0);
  gl.uniform1f(u.uDrift, o.drift);
  gl.uniform1f(u.uLow, o.low);
  gl.uniform1f(u.uVivid, o.vivid);
  gl.uniform1f(u.uTravel, o.enter);

  // Colorway state. Switching crossfades from the current colors to the target.
  const palTarget = {};
  const palCur = {};
  function setPaletteTarget(pal, instant) {
    const src = resolvePalette(pal);
    PALETTE_KEYS.forEach((k) => {
      palTarget[k] = (src[k] || (k === 'ground' ? [0.055, 0.086, 0.314] : [0])).slice();
      if (instant || !palCur[k]) palCur[k] = palTarget[k].slice();
    });
  }
  setPaletteTarget(o.palette, true);
  function uploadPalette() {
    gl.uniform3fv(u.uTeal, palCur.teal);
    gl.uniform3fv(u.uBlue, palCur.blue);
    gl.uniform3fv(u.uShadow, palCur.shadow);
    gl.uniform3fv(u.uLight, palCur.light);
    gl.uniform3fv(u.uGlow, palCur.glow);
    gl.uniform3fv(u.uWash, palCur.wash);
    gl.uniform3fv(u.uGround, palCur.ground);
    gl.uniform1f(u.uViolet, o.violet ? 1 : palCur.violet[0]);
  }

  // ---- Reveal
  const FOLDS = 32;
  const reveal = {
    progress: 0,     // 0 covered .. 1 fully open
    from: 'outside', // which fold opens first: 'outside' or 'inside'
    flip: false,     // open each fold in the opposite direction
    overlap: 0.65,   // 0: one fold at a time .. 1: all together
  };
  const foldData = new Float32Array(FOLDS);
  let folds = null; // measured for the current size

  // Which folds are on screen.
  function measureFolds() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const [, unit, cx, cy] = o.breakpoints.find(([min]) => w >= min) || o.breakpoints[o.breakpoints.length - 1];
    const k = ratioCur, rRef = Math.hypot(cx, cy);
    const seen = new Map();
    const N = 90, pad = 0.05; // sampled slightly past the edges, to allow for sway and parallax
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const sx = (i / N - 0.5) * (1 + 2 * pad), sy = (j / N - 0.5) * (1 + 2 * pad);
      const x = sx * w / unit, dx = x - cx, dy = sy * h / unit - cy;
      const off = Math.hypot(dx, dy) - rRef;
      const f = Math.abs(k - 1) < 1e-4 ? off / o.bandWidth
        : Math.log(Math.max(1 + off * (k - 1) / o.bandWidth, 1e-4)) / Math.log(k);
      const id = Math.floor(f + 0.04);
      if (!seen.has(id)) seen.set(id, 0);
      if (Math.abs(sx) <= 0.5 && Math.abs(sy) <= 0.5) seen.set(id, seen.get(id) + 1);
    }
    const ids = [...seen.keys()].sort((a, b) => a - b);
    // Slivers in the corners share their neighbor's timing, so no scroll is spent on them.
    const timed = ids.filter((id) => seen.get(id) > N * N * 0.006);
    folds = { first: ids[0] - 1, last: ids[ids.length - 1] + 1, min: timed[0], count: timed.length };
  }

  function uploadReveal() {
    if (!folds) measureFolds();
    const { first, last, min, count } = folds;
    const step = 1 - reveal.overlap;
    const total = (count - 1) * step + 1;
    foldData.fill(0);
    for (let i = 0; i < FOLDS && first + i <= last; i++) {
      const id = first + i;
      let turn = Math.min(count - 1, Math.max(0, id - min));
      if (reveal.from === 'outside') turn = count - 1 - turn;
      const q = Math.min(1, Math.max(0, reveal.progress * total - turn * step));
      // Finishes at speed, so a thin line of ring doesn't linger.
      foldData[i] = reveal.progress >= 1 ? 1 : Math.min(1, q * q * (3 - 2 * q) * 1.05);
    }
    gl.uniform1fv(u.uFolds, foldData);
    gl.uniform1f(u.uFirst, first);
    gl.uniform1f(u.uFlip, reveal.flip ? 1 : 0);
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Pointer state, eased every frame for the slow, weighty follow Raycast has.
  const target = { x: 0.62, y: 0.55, hover: 0 };
  const cur = { x: 0.62, y: 0.55, hover: 0 };

  function onMove(e) {
    const rect = canvas.getBoundingClientRect();
    target.x = (e.clientX - rect.left) / rect.width;
    target.y = 1 - (e.clientY - rect.top) / rect.height;
    const inside = target.x >= 0 && target.x <= 1 && target.y >= 0 && target.y <= 1;
    target.hover = inside ? 1 : 0;
    // Stop at the section's edge, so a cursor elsewhere on the page can't stretch the rings.
    target.x = Math.min(1, Math.max(0, target.x));
    target.y = Math.min(1, Math.max(0, target.y));
  }
  function onLeave() { target.hover = 0; }

  const host = canvas.parentElement || canvas;
  window.addEventListener('pointermove', onMove, { passive: true });
  host.addEventListener('pointerleave', onLeave);
  document.addEventListener('pointerleave', onLeave);

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, o.maxDpr);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(u.uRes, w, h);
    const vw = canvas.clientWidth;
    const bp = o.breakpoints.find(([min]) => vw >= min) || o.breakpoints[o.breakpoints.length - 1];
    gl.uniform1f(u.uUnit, bp[1] * dpr);
    gl.uniform2f(u.uCenter, bp[2], bp[3]);
    gl.uniform1f(u.uPx, dpr);
    folds = null;
  }
  let start = 0; // the first frame, so a slow page load doesn't skip the intro
  let last = performance.now();
  let clock = 0;
  let intro = reduceMotion ? 1 : 0;
  let enter = intro;
  let seen = 0; // when enough of it is first on screen, so the rings move in where people can see them
  let raf = 0;
  let visible = true;

  // Draw one frame from the current state without advancing time.
  function draw() {
    uploadPalette();
    uploadReveal();
    gl.uniform1f(u.uRatio, ratioCur);
    gl.uniform1f(u.uTime, clock);
    gl.uniform2f(u.uMouse, cur.x, cur.y);
    gl.uniform1f(u.uHover, cur.hover);
    gl.uniform1f(u.uIntro, intro);
    gl.uniform1f(u.uEnter, enter);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Changing canvas.width/height clears the drawing buffer. If we wait for the
  // next animation frame to redraw, the browser can composite that empty
  // buffer first, which shows as a black flash while resizing. ResizeObserver
  // callbacks run after layout but before paint, so redrawing right here means
  // a cleared buffer is never shown.
  const ro = new ResizeObserver(() => { resize(); draw(); });
  ro.observe(canvas);
  resize();

  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    // Further down the page: skip the fade from black and wait fully lit.
    if (!visible && !seen && intro < 1) { start = -1e6; intro = 1; draw(); }
    if (entry.intersectionRatio >= 0.3) seen ||= performance.now();
    if (visible) schedule();
  }, { threshold: [0, 0.3] });
  io.observe(canvas);

  function schedule() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (!reduceMotion) clock += dt * o.speed;

    // Frame-rate independent easing.
    const kPos = 1 - Math.pow(0.002, dt);
    const kHover = 1 - Math.pow(0.02, dt);
    cur.x += (target.x - cur.x) * kPos;
    cur.y += (target.y - cur.y) * kPos;
    cur.hover += (target.hover - cur.hover) * kHover;

    ratioCur += (ratioTarget - ratioCur) * (reduceMotion ? 1 : 1 - Math.pow(0.0005, dt));
    const kPal = reduceMotion ? 1 : 1 - Math.pow(0.0005, dt); // ~0.6s crossfade
    PALETTE_KEYS.forEach((k) => {
      for (let i = 0; i < palCur[k].length; i++) palCur[k][i] += (palTarget[k][i] - palCur[k][i]) * kPal;
    });

    start ||= now;
    enter = reduceMotion ? 1 : seen ? Math.min(Math.max(now - Math.max(start, seen), 0) / 2600, 1) : 0;
    const introT = reduceMotion ? 1 : Math.min((now - start) / 2400, 1);
    intro = 1 - Math.pow(1 - introT, 4); // easeOutQuart

    draw();

    // Rests once it is off screen or fully open.
    if (visible && !document.hidden && reveal.progress < 1) schedule();
  }

  function onVisibility() { if (!document.hidden) { last = performance.now(); schedule(); } }
  document.addEventListener('visibilitychange', onVisibility);

  schedule();

  // Render the current frame at any resolution, without text or UI (it only
  // ever draws the shader). The composition matches what a 1920px-wide desktop
  // viewport shows, scaled up. Large sizes are drawn in tiles into an offscreen
  // framebuffer, so the visible canvas never changes size and GPU size limits
  // don't cap the export.
  function exportImage({ width = 1920, height = 1080, type = 'image/png', quality } = {}) {
    const refW = 1920;
    const k = width / refW;
    const bp = o.breakpoints.find(([min]) => refW >= min) || o.breakpoints[0];

    // Finish any colorway crossfade so the export shows the chosen colors.
    PALETTE_KEYS.forEach((key) => { palCur[key] = palTarget[key].slice(); });
    ratioCur = ratioTarget;
    gl.uniform1f(u.uRatio, ratioCur);

    const maxVp = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const tile = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE), maxVp[0], maxVp[1]);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tile, tile, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');

    try {
      if (!ctx) throw new Error('This browser cannot create a ' + width + 'x' + height + ' image.');
      uploadPalette();
      gl.uniform2f(u.uRes, width, height);
      gl.uniform1f(u.uUnit, bp[1] * k);
      gl.uniform2f(u.uCenter, bp[2], bp[3]);
      gl.uniform1f(u.uPx, k);
      gl.uniform1f(u.uTime, clock);
      gl.uniform2f(u.uMouse, cur.x, cur.y);
      gl.uniform1f(u.uHover, cur.hover);
      gl.uniform1f(u.uIntro, 1);
      gl.uniform1f(u.uEnter, 1);

      for (let ty = 0; ty < height; ty += tile) {
        for (let tx = 0; tx < width; tx += tile) {
          const tw = Math.min(tile, width - tx);
          const th = Math.min(tile, height - ty);
          gl.viewport(0, 0, tw, th);
          gl.uniform2f(u.uOffset, tx, ty);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          const px = new Uint8Array(tw * th * 4);
          gl.readPixels(0, 0, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, px);
          // WebGL rows run bottom-up; canvas rows run top-down.
          const img = ctx.createImageData(tw, th);
          const row = tw * 4;
          for (let y = 0; y < th; y++) {
            img.data.set(px.subarray((th - 1 - y) * row, (th - y) * row), y * row);
          }
          ctx.putImageData(img, tx, height - ty - th);
        }
      }
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      gl.uniform2f(u.uOffset, 0, 0);
      gl.viewport(0, 0, canvas.width, canvas.height);
      resize();
      draw();
    }

    return new Promise((resolve, reject) => {
      out.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('This browser could not encode a ' + width + 'x' + height + ' image.'));
      }, type, quality);
    });
  }

  return {
    setReveal(next) {
      Object.assign(reveal, next);
      schedule();
    },
    setPalette(pal) { setPaletteTarget(pal, reduceMotion); schedule(); },
    setRatio(k) { ratioTarget = ratioCur = k; folds = null; if (reduceMotion) ratioCur = k; schedule(); },
    // Switch between the full-screen rings ('rings'), vertical tracks ('tracks') and the centered ball ('ball').
    setForm(form) { o.form = form; uploadForm(); folds = null; schedule(); },
    // Change the lighting live: any of drift, low and vivid (each 0..1).
    setLook(next = {}) {
      if (next.drift != null) gl.uniform1f(u.uDrift, (o.drift = next.drift));
      if (next.low != null) gl.uniform1f(u.uLow, (o.low = next.low));
      if (next.vivid != null) gl.uniform1f(u.uVivid, (o.vivid = next.vivid));
      schedule();
    },
    exportImage,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    },
  };
}
