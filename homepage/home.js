import { createHeroShader } from './hero-shader.js';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The hero interaction opens the page and, in blue-violet, closes it.
const canvas = document.querySelector('#hero canvas');
const rings = createHeroShader(canvas);
createHeroShader(document.querySelector('#closing canvas'), { palette: 'blue-violet' });

// Looping videos. With reduced motion the poster stays until someone presses play.
const icon = (b, off) => b.querySelector('path').setAttribute('d', off ? 'M5 3l10 6-10 6z' : 'M6 3v12M12 3v12');
function loop(video, button, name) {
  const show = () => {
    icon(button, video.paused);
    button.setAttribute('aria-label', `${video.paused ? 'Play' : 'Pause'} ${name}`);
  };
  let wanted = !still;
  video.addEventListener('play', show);
  video.addEventListener('pause', show);
  button.addEventListener('click', () => {
    wanted = video.paused;
    if (wanted) video.play().catch(() => {}); else video.pause();
  });
  show();
  // Plays only while on screen, and stays paused if someone paused it.
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && wanted) video.play().catch(show);
    else if (!e.isIntersecting) video.pause();
  }).observe(video);
}
loop($('film'), $('film-toggle'), 'video');
loop($('clip'), $('clip-toggle'), 'clip');

// Navigation: blurs what passes behind it, and switches ink on light sections.
const nav = $('nav');
const dark = document.querySelectorAll('.shader, .film, footer.navy');
const hero = $('hero');
const reveal = $('reveal');
const reel = $('reel');
if (!still) reveal.classList.add('live');
const between = (v) => Math.min(1, Math.max(0, v));
// Scrolling opens the rings one band at a time, from the bottom left, over the full-screen video behind them.
// The pinned section is taller than that, so the full video holds before the page moves on.
const HOLD = .6; // screens
const copy = hero.querySelectorAll('.lockup, .ask');
const flat = canvas.classList.contains('hero-shader--fallback');
let shown = 0;
let frame = 0;
let last = 0;
function openRings(now) {
  frame = 0;
  const goal = between((scrollY - reveal.offsetTop) / (reveal.offsetHeight - innerHeight * (1 + HOLD)));
  const dt = Math.min(100, last ? now - last : 16);
  // Eases toward the scroll position, so a mouse wheel's steps don't show.
  shown += (goal - shown) * (1 - Math.exp(-dt / 95));
  if (Math.abs(goal - shown) < .0005) shown = goal;
  // Without WebGL the graphic fades instead of opening.
  if (flat) canvas.style.opacity = 1 - shown; else rings.setReveal({ progress: shown });
  canvas.style.visibility = shown >= 1 ? 'hidden' : '';
  // The text leaves first. It stays focusable, so the keyboard can still reach the links.
  const gone = between(shown / .22);
  for (const el of copy) {
    el.style.opacity = 1 - gone;
    el.style.transform = `translateY(${-gone * 6}vh)`;
    el.style.pointerEvents = gone > .6 ? 'none' : '';
  }
  reveal.classList.toggle('showing', shown > .2);
  last = shown === goal ? 0 : now;
  if (last) queueRings();
}
const queueRings = () => { frame ||= requestAnimationFrame(openRings); };
// Tabbing back to the hero's links returns to the top, where they are visible.
hero.addEventListener('focusin', () => { if (!still && scrollY > innerHeight * .25) scrollTo(0, 0); });
// Who joins us: page scroll turns a wheel of names. Each name sits on the circle's right edge.
const who = $('who');
const stage = who.querySelector('.stage');
const names = [...who.querySelectorAll('li')];
let lastY = scrollY;
function onScroll() {
  // Small movements are ignored, so the bar doesn't flicker. An open menu keeps it in place.
  if (scrollY < 80 || nav.querySelector('details[open]')) nav.classList.remove('away');
  else if (Math.abs(scrollY - lastY) > 6) nav.classList.toggle('away', scrollY > lastY);
  if (Math.abs(scrollY - lastY) > 6) lastY = scrollY;
  nav.classList.toggle('scrolled', scrollY > 20);
  const y = nav.offsetHeight / 2;
  nav.classList.toggle('on-light', ![...dark].some((s) => {
    const r = s.getBoundingClientRect();
    return r.top <= y && r.bottom > y;
  }));
  if (still) return;
  queueRings();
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
addEventListener('resize', onScroll);
document.fonts.ready.then(onScroll);
onScroll();
document.addEventListener('click', (e) => {
  for (const d of document.querySelectorAll('.nav details[open]')) if (!d.contains(e.target)) d.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') for (const d of document.querySelectorAll('.nav details[open]')) d.open = false;
});

// Rotating word and organization logos share one pause button.
const words = ['Pre-K–12', 'higher education', 'workforce', 'technology', 'capital', 'media', 'policy', 'government', 'athletes', 'philanthropy'];
let index = 0;
let paused = still;
const showMotion = () => {
  $('moving').classList.toggle('paused', paused);
  $('pause').setAttribute('aria-label', paused ? 'Play motion' : 'Pause motion');
  icon($('pause'), paused);
};
showMotion();
$('pause').addEventListener('click', () => { paused = !paused; showMotion(); });
setInterval(() => {
  if (!paused) $('word').textContent = words[(index = (index + 1) % words.length)];
}, 2200);

// Sign-up. Replace this handler with the live site's HubSpot form.
$('signup').addEventListener('submit', (e) => {
  e.preventDefault();
  $('sent').textContent = 'Design preview. Nothing was sent.';
});
