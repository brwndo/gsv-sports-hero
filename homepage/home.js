import { createHeroShader } from './hero-shader.js?v=62eddbbf';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// One switch for everything that moves by itself: videos, rings, logos, photos, the rotating word and the TV rings.
// It starts paused for people who ask their system for less motion, and remembers each visitor's choice.
const motion = { paused: still, watchers: [] };
try { motion.paused = { paused: true, playing: false }[localStorage.getItem('motion')] ?? still; } catch { /* storage is off */ }
const onMotion = (f) => { motion.watchers.push(f); f(motion.paused); };
const toggle = $('motion');
toggle.hidden = false;
toggle.addEventListener('click', () => {
  motion.paused = !motion.paused;
  try { localStorage.setItem('motion', motion.paused ? 'paused' : 'playing'); } catch { /* storage is off */ }
  motion.watchers.forEach((f) => f(motion.paused));
});
onMotion((paused) => {
  document.documentElement.dataset.motion = paused ? 'paused' : 'playing';
  toggle.querySelector('span').textContent = paused ? 'Play motion' : 'Pause motion';
  toggle.querySelector('path').setAttribute('d', paused ? 'M5 3l10 6-10 6z' : 'M6 3v12M12 3v12');
});
function shader(canvas, options) {
  const made = createHeroShader(canvas, { ...options, paused: motion.paused });
  onMotion((paused) => made.setPaused(paused));
  return made;
}

// The same interactive rings open the page in red and close it in violet.
const canvas = document.querySelector('#hero canvas');
const look = { drift: 1, enter: .16, low: .7, vivid: 1 };
const rings = shader(canvas, look);
shader(document.querySelector('#closing canvas'), { ...look, palette: 'blue-violet', violet: true });

// The session cards show a still of the rings. With a mouse, hovering brings that same picture to life:
// it starts on the still's frame, and stops drawing shortly after the pointer leaves.
const frames = [
  { crop: [.1665, 0, .667, 1], time: 3, x: .62, y: .55, hover: 0 },
  { crop: [.0522, .0821, .59, .8842], time: 5, x: .4408, y: .6183, hover: 1 },
];
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.querySelectorAll('.card').forEach((card, i) => {
    let live;
    card.addEventListener('pointerenter', () => {
      if (motion.paused || live) return;
      live = document.createElement('canvas');
      live.className = 'art art-live';
      card.querySelector('.art').after(live);
      shader(live, { ...look, enter: 0, maxDpr: 1, palette: 'blue-violet', violet: true, still: { board: [1452, 786], ...frames[i] } });
    });
  });
}

// Looping videos play only while on screen. Paused from the start, they show their poster.
for (const video of [$('film'), $('clip')]) {
  let onScreen = false;
  const update = () => { if (onScreen && !motion.paused) video.play().catch(() => {}); else video.pause(); };
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; update(); }).observe(video);
  onMotion(update);
}

// Navigation: blurs what passes behind it, and switches ink on light sections.
const nav = $('nav');
const dark = document.querySelectorAll('.shader, .film, footer');
const hero = $('hero');
const reveal = $('reveal');
const reel = $('reel');
if (!still) reveal.classList.add('live');
const between = (v) => Math.min(1, Math.max(0, v));
// Scrolling cuts the whole hero into large concentric slices, over the full-screen video behind it. Each slice
// shrinks toward its right edge until nothing is left. The pinned section is taller than that, so the full video
// holds before the page moves on.
const HOLD = .6; // screens
const LEAD = .12; // the strip at the far left opens this much ahead of the others, and is clear by the middle
const LAG = .015; // each slice then starts this much after the one to its left
let slices = null;
// The circles share a center off the right edge, halfway down. Positions are for a 1584 x 990 screen:
// center 248px past the edge, slices 294px apart, the first one ending 179px in.
function measureSlices() {
  const w = hero.offsetWidth, h = hero.offsetHeight;
  const x = w + h * .25, y = h / 2;
  const pitch = Math.max(w * .186, 130); // fewer, wider slices on phones
  const edges = [Math.hypot(x, y)];
  for (let at = pitch * .61; at < w - pitch * .35; at += pitch) edges.push(x - at);
  edges.push(x - w);
  slices = { x, y, edges, count: edges.length - 1 };
}
const circle = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
function cutHero(p) {
  if (p <= 0) { hero.style.clipPath = ''; return; }
  if (p >= 1) { hero.style.clipPath = 'inset(50%)'; return; }
  if (!slices) measureSlices();
  const { x, y, edges, count } = slices;
  const length = 1 - LEAD - LAG * (count - 2);
  const radii = [];
  for (let i = 0; i < count; i++) {
    const q = i ? between((p - LEAD - LAG * (i - 1)) / length) : between(p / .48);
    const open = q * (1.75 - .75 * q); // ease out: wide cuts as soon as the page scrolls. It keeps some speed at the end, so no slivers linger
    const inner = edges[i + 1];
    const outer = inner + (edges[i] - inner) * (1 - open);
    if (outer - inner < .1) continue;
    // Slices that haven't parted yet share an edge. Leaving that circle out keeps a hairline from showing.
    if (radii.at(-1) === outer) radii.pop(); else radii.push(outer);
    radii.push(inner);
  }
  // Even-odd fill: each pair of circles leaves the ring between them.
  hero.style.clipPath = `path(evenodd, "${radii.map((r) => circle(x, y, r)).join('')}")`;
}
let shown = 0;
let resting = false;
let frame = 0;
let last = 0;
function openHero(now) {
  frame = 0;
  const goal = between((scrollY - reveal.offsetTop) / (reveal.offsetHeight - innerHeight * (1 + HOLD)));
  const dt = Math.min(100, last ? now - last : 16);
  // Eases toward the scroll position, so a mouse wheel's steps don't show.
  shown += (goal - shown) * (1 - Math.exp(-dt / 95));
  if (Math.abs(goal - shown) < .0005) shown = goal;
  cutHero(shown);
  // The graphic stops drawing while the video covers it.
  const covered = shown >= 1;
  if (covered !== resting) rings.setReveal({ progress: +(resting = covered) });
  canvas.style.visibility = shown >= 1 ? 'hidden' : '';
  reveal.classList.toggle('showing', shown > 0);
  placeNav();
  last = shown === goal ? 0 : now;
  if (last) queueHero();
}
// The small video repeats the film's current frame, so there is one download and the full-screen video picks up in step.
const film = $('film');
const peek = $('peek');
const small = peek.querySelector('canvas').getContext('2d');
const nextFrame = (f) => (film.requestVideoFrameCallback ? film.requestVideoFrameCallback(f) : requestAnimationFrame(f));
function drawPeek() {
  if (film.readyState > 1 && shown < 1) small.drawImage(film, 0, 0, 480, 270);
  nextFrame(drawPeek);
}
nextFrame(drawPeek);
// Scrolls with a fast start that settles into place. Any input from the visitor stops it.
function glide(to, done) {
  const from = scrollY;
  const stop = new AbortController();
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, () => stop.abort(), { passive: true, signal: stop.signal });
  let start = 0;
  requestAnimationFrame(function step(now) {
    if (stop.signal.aborted) return;
    start ||= now;
    const t = between((now - start) / 1100);
    scrollTo({ top: from + (to - from) * (1 - (1 - t) ** 3), behavior: 'instant' });
    if (t < 1) { requestAnimationFrame(step); return; }
    stop.abort();
    done?.();
  });
}
// The small video leads to the full-screen one, and the arrow there leads on to the next section.
peek.addEventListener('click', () => {
  if (still) { reel.scrollIntoView({ block: 'end' }); return; }
  glide(reveal.offsetTop + reveal.offsetHeight - innerHeight * (1 + HOLD * .75), () => $('film-next').focus({ preventScroll: true }));
});
$('film-next').addEventListener('click', () => {
  const to = $('moving').offsetTop;
  if (still) scrollTo(0, to); else glide(to);
});
const queueHero = () => { frame ||= requestAnimationFrame(openHero); };
// Tabbing back to the hero's links returns to the top, where they are visible.
hero.addEventListener('focusin', () => { if (!still && scrollY > innerHeight * .25) scrollTo(0, 0); });
// The second header waits while the hero is being cut, stays for as long as the video holds the screen,
// and after that hides on the way down and returns on the way up.
function placeNav() {
  if (still) return false;
  const pinned = scrollY < reveal.offsetTop + reveal.offsetHeight - innerHeight + 8;
  nav.classList.toggle('waiting', pinned && shown < .985);
  if (pinned) nav.classList.remove('away');
  return pinned;
}

// Who joins us: page scroll turns a wheel of names. Each name sits on the circle's right edge.
const who = $('who');
const stage = who.querySelector('.stage');
const names = [...who.querySelectorAll('li')];
let lastY = scrollY;
function onScroll() {
  // Small movements are ignored, so the bar doesn't flicker. An open menu keeps it in place.
  if (placeNav() || scrollY < 80 || nav.querySelector('details[open]')) nav.classList.remove('away');
  else if (Math.abs(scrollY - lastY) > 6) nav.classList.toggle('away', scrollY > lastY);
  if (Math.abs(scrollY - lastY) > 6) lastY = scrollY;
  nav.classList.toggle('scrolled', scrollY > 20);
  const y = nav.offsetHeight / 2;
  nav.classList.toggle('on-light', ![...dark].some((s) => {
    const r = s.getBoundingClientRect();
    return r.top <= y && r.bottom > y;
  }));
  if (still) return;
  queueHero();
  const box = who.getBoundingClientRect();
  const vh = innerHeight;
  if (box.top > vh || box.bottom < 0) return;
  // The wheel turns the whole time the section is on screen: a lead-in while it arrives, the names while
  // it is pinned, a lead-out while it leaves. --shift keeps the wheel centered in the part you can see.
  const arriving = Math.max(0, box.top / vh);
  const leaving = Math.max(0, 1 - box.bottom / vh);
  const pinned = Math.min(1, Math.max(0, -box.top / (box.height - vh)));
  const last = names.length - 1;
  const at = pinned * last + (leaving - arriving) * 2.5;
  stage.style.setProperty('--shift', `${(leaving - arriving) * vh / 2}px`);
  const pitch = names[0].offsetHeight;
  const r = pitch * (innerWidth > 640 ? 7 : 11.4);
  names.forEach((n, i) => {
    const d = i - at;
    const a = Math.max(-1.5, Math.min(1.5, d * pitch / r));
    n.style.transform = `translate(${r * (Math.cos(a) - 1)}px, ${r * Math.sin(a)}px)`;
    // Names fade out as they turn away, before they can overlap.
    n.style.setProperty('--near', Math.max(0, 1 - (d / 6) ** 4).toFixed(2));
    n.classList.toggle('on', i === Math.min(last, Math.max(0, Math.round(at))));
  });
}
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { slices = null; onScroll(); });
document.fonts.ready.then(onScroll);
onScroll();
document.addEventListener('click', (e) => {
  for (const d of document.querySelectorAll('.nav details[open]')) if (!d.contains(e.target)) d.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') for (const d of document.querySelectorAll('.nav details[open]')) d.open = false;
});

// A second copy of the photos closes the loop.
const photos = $('strip').querySelector('ul');
const twin = photos.cloneNode(true);
twin.setAttribute('aria-hidden', 'true');
photos.after(twin);
// With reduced motion the strips can be scrolled by hand while paused. Playing starts them from the beginning.
onMotion((paused) => { if (!paused) for (const box of document.querySelectorAll('.orgs, .strip')) box.scrollLeft = 0; });

// The rotating word stops with the video.
const words = ['Pre-K–12', 'higher education', 'workforce', 'technology', 'capital', 'media', 'policy', 'government', 'athletes', 'philanthropy'];
let index = 0;
// A wipe from left to right clears the last word, and the next one follows just behind it.
function wipe(text) {
  const old = $('word').lastElementChild;
  const next = document.createElement('span');
  next.textContent = text;
  $('word').append(next);
  old.className = 'old';
  const width = next.offsetWidth;
  const far = Math.max(width, old.offsetWidth) + 4;
  const timing = { duration: 800, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'both' };
  next.animate({ clipPath: [`inset(-9px ${width}px -9px -4px)`, `inset(-9px ${width - far}px -9px -4px)`] }, { ...timing, delay: 160 });
  old.animate({ clipPath: ['inset(-9px -4px -9px 0px)', `inset(-9px -4px -9px ${far}px)`] }, timing).finished.then(() => old.remove());
}
setInterval(() => {
  if (!motion.paused && !film.paused && !document.hidden) wipe(words[(index = (index + 1) % words.length)]);
}, 2800);

// Sign-up. Replace this handler with the live site's HubSpot form.
$('signup').addEventListener('submit', (e) => {
  e.preventDefault();
  $('sent').textContent = 'Design preview. Nothing was sent.';
});
