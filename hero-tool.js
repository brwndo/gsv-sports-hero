/**
 * GSV Sports hero tool
 * A minimal control panel for the hero shader: text on/off, colorway presets
 * and high-resolution PNG export. Exports come straight from the shader, so
 * text and these controls never appear in them.
 *
 * Usage:
 *   import { createHeroShader } from './hero-shader.js';
 *   import { mountHeroTool } from './hero-tool.js';
 *   const hero = createHeroShader(canvas);
 *   mountHeroTool(hero, { textSelector: '.nav, .hero__content' });
 */

import { PALETTES, RATIOS } from './hero-shader.js?v=6';

const SIZES = [
  { id: 'hd', label: 'HD', width: 1920, height: 1080 },
  { id: '4k', label: '4K', width: 3840, height: 2160 },
  { id: '6k', label: '6K', width: 6144, height: 3456 },
];

const CSS = `
.ht-root { position: fixed; right: 24px; bottom: 24px; z-index: 1000;
  font: 500 13px/1.3 Inter, system-ui, -apple-system, sans-serif; color: #fff; }
.ht-btn { width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,.22);
  background: rgba(12,12,24,.42); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  color: #fff; display: grid; place-items: center; cursor: pointer; padding: 0;
  transition: background .2s, transform .2s; }
.ht-btn:hover { background: rgba(12,12,24,.6); }
.ht-btn[aria-expanded="true"] { transform: rotate(90deg); }
.ht-btn:focus-visible, .ht-panel :focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.ht-panel { position: absolute; right: 0; bottom: 56px; width: 264px; padding: 14px;
  border-radius: 16px; border: 1px solid rgba(255,255,255,.16);
  background: rgba(12,12,24,.55); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 18px 40px rgba(0,0,0,.25); display: grid; gap: 14px;
  opacity: 0; transform: translateY(6px); pointer-events: none; transition: opacity .18s, transform .18s; }
.ht-panel.is-open { opacity: 1; transform: none; pointer-events: auto; }
.ht-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ht-label { color: rgba(255,255,255,.72); }
.ht-switch { position: relative; width: 38px; height: 22px; border-radius: 11px; border: 0; padding: 0;
  background: rgba(255,255,255,.22); cursor: pointer; transition: background .2s; }
.ht-switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px;
  border-radius: 50%; background: #fff; transition: transform .2s; }
.ht-switch[aria-checked="true"] { background: #e8141c; }
.ht-switch[aria-checked="true"]::after { transform: translateX(16px); }
.ht-swatches { display: flex; gap: 8px; }
.ht-swatch { width: 26px; height: 26px; border-radius: 50%; border: 2px solid transparent; padding: 0;
  cursor: pointer; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.ht-swatch[aria-checked="true"] { border-color: #fff; }
.ht-seg { display: flex; background: rgba(255,255,255,.1); border-radius: 9px; padding: 2px; }
.ht-seg button { border: 0; background: none; color: rgba(255,255,255,.75); font: inherit;
  padding: 5px 9px; border-radius: 7px; cursor: pointer; }
.ht-seg button[aria-checked="true"] { background: rgba(255,255,255,.9); color: #111; }
.ht-dl { border: 0; border-radius: 10px; background: #fff; color: #111; font: inherit; font-weight: 600;
  padding: 10px; cursor: pointer; }
.ht-dl:disabled { opacity: .6; cursor: progress; }
.ht-sliders { display: grid; gap: 10px; }
.ht-slider { display: grid; grid-template-columns: 84px 1fr; align-items: center; gap: 10px; }
.ht-slider input { width: 100%; margin: 0; accent-color: #fff; height: 22px; cursor: pointer; }
.ht-status { min-height: 1em; font-size: 12px; color: rgba(255,255,255,.7); }
.ht-status:empty { display: none; }
.ht-no-text { visibility: hidden !important; opacity: 0 !important; }
@media (prefers-reduced-motion: reduce) { .ht-btn, .ht-panel, .ht-switch, .ht-switch::after { transition: none; } }
`;

const ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
  <path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>`;

const toCss = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

export function mountHeroTool(hero, {
  textSelector = '.nav, .hero__content',
  palette = 'gsv-red',
  ratio = 1.067,
  look = { drift: 1, low: 0.7, vivid: 1 },
  form = 'rings',
} = {}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const state = { text: true, form: { bars: 'tracks', orb: 'ball' }[form] || form, palette, ratio, look: { ...look }, size: SIZES[1] };

  const root = document.createElement('div');
  root.className = 'ht-root';
  root.innerHTML = `
    <div class="ht-panel" id="ht-panel" role="dialog" aria-label="Hero controls">
      <div class="ht-row">
        <span class="ht-label" id="ht-text-l">Text</span>
        <button class="ht-switch" id="ht-text" role="switch" aria-checked="true" aria-labelledby="ht-text-l"></button>
      </div>
      <div class="ht-row">
        <span class="ht-label">Form</span>
        <div class="ht-seg" id="ht-forms" role="radiogroup" aria-label="Form"></div>
      </div>
      <div class="ht-row">
        <span class="ht-label">Color</span>
        <div class="ht-swatches" id="ht-colors" role="radiogroup" aria-label="Colorway"></div>
      </div>
      <div class="ht-sliders" id="ht-look"></div>
      <div class="ht-row">
        <span class="ht-label">Scale</span>
        <div class="ht-seg" id="ht-ratios" role="radiogroup" aria-label="Fold scale ratio"></div>
      </div>
      <div class="ht-row">
        <span class="ht-label">Export</span>
        <div class="ht-seg" id="ht-sizes" role="radiogroup" aria-label="Export size"></div>
      </div>
      <button class="ht-dl" id="ht-dl">Download PNG</button>
      <div class="ht-status" id="ht-status" role="status"></div>
    </div>
    <button class="ht-btn" id="ht-btn" aria-label="Hero controls" aria-expanded="false" aria-controls="ht-panel">${ICON}</button>`;
  document.body.appendChild(root);

  const $ = (id) => root.querySelector('#' + id);
  const panel = $('ht-panel');
  const btn = $('ht-btn');
  const status = $('ht-status');

  // Open / close.
  const setOpen = (open) => {
    panel.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
  };
  btn.addEventListener('click', () => setOpen(!panel.classList.contains('is-open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  document.addEventListener('pointerdown', (e) => { if (!root.contains(e.target)) setOpen(false); });

  // Text on/off.
  const textBtn = $('ht-text');
  textBtn.addEventListener('click', () => {
    state.text = !state.text;
    textBtn.setAttribute('aria-checked', String(state.text));
    document.querySelectorAll(textSelector).forEach((el) => el.classList.toggle('ht-no-text', !state.text));
  });

  // Colorways.
  const colors = $('ht-colors');
  colors.innerHTML = Object.entries(PALETTES).map(([key, p]) => `
    <button class="ht-swatch" role="radio" data-key="${key}" aria-label="${p.label}" title="${p.label}"
      aria-checked="${key === state.palette}"
      style="background: linear-gradient(135deg, ${toCss(p.light)} 0 45%, ${toCss(p.blue)} 55%, ${toCss(p.teal)})"></button>`).join('');
  colors.addEventListener('click', (e) => {
    const b = e.target.closest('.ht-swatch');
    if (!b) return;
    state.palette = b.dataset.key;
    colors.querySelectorAll('.ht-swatch').forEach((s) => s.setAttribute('aria-checked', String(s === b)));
    hero.setPalette(state.palette);
  });

  // Lighting: the same three settings the homepage hero uses.
  const LOOK = [
    { key: 'vivid', label: 'Color wash', hint: 'Lit object with shadows, to saturated color that climbs the creases' },
    { key: 'low', label: 'Light height', hint: 'High light with short shadows, to low raking light with long shadows' },
    { key: 'drift', label: 'Drift', hint: 'How far the light wanders' },
  ];
  const lookEl = $('ht-look');
  lookEl.innerHTML = LOOK.map((l) => `
    <label class="ht-slider" title="${l.hint}">
      <span class="ht-label">${l.label}</span>
      <input type="range" min="0" max="1" step="0.01" data-key="${l.key}" value="${state.look[l.key] ?? 0}" />
    </label>`).join('');
  lookEl.addEventListener('input', (e) => {
    const key = e.target.dataset.key;
    if (!key) return;
    state.look[key] = Number(e.target.value);
    hero.setLook({ [key]: state.look[key] });
  });

  // Form: rings across the screen, vertical tracks, or one centered ball on a ground color.
  const FORMS = [{ id: 'rings', label: 'Rings' }, { id: 'tracks', label: 'Tracks' }, { id: 'ball', label: 'Ball' }];
  const forms = $('ht-forms');
  forms.innerHTML = FORMS.map((f) => `
    <button role="radio" data-id="${f.id}" aria-checked="${f.id === state.form}">${f.label}</button>`).join('');
  forms.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.form = b.dataset.id;
    forms.querySelectorAll('button').forEach((s) => s.setAttribute('aria-checked', String(s === b)));
    hero.setForm(state.form);
    // Keep the address in step, so a copied link opens on this form.
    history.replaceState(null, '', state.form === 'rings' ? location.pathname + location.search : '#' + state.form);
  });

  // Fold scale ratio.
  const ratios = $('ht-ratios');
  ratios.innerHTML = RATIOS.map((r) => `
    <button role="radio" data-v="${r.value}" aria-checked="${r.value === state.ratio}"
      title="${r.label}: each fold ${r.value}× the one inside it">${r.value}</button>`).join('');
  ratios.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.ratio = Number(b.dataset.v);
    ratios.querySelectorAll('button').forEach((s) => s.setAttribute('aria-checked', String(s === b)));
    hero.setRatio(state.ratio);
  });

  // Export size.
  const sizes = $('ht-sizes');
  sizes.innerHTML = SIZES.map((s) => `
    <button role="radio" data-id="${s.id}" aria-checked="${s === state.size}"
      title="${s.width} × ${s.height}">${s.label}</button>`).join('');
  sizes.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.size = SIZES.find((s) => s.id === b.dataset.id);
    sizes.querySelectorAll('button').forEach((s) => s.setAttribute('aria-checked', String(s === b)));
  });

  // Download.
  const dl = $('ht-dl');
  dl.addEventListener('click', async () => {
    const { width, height } = state.size;
    dl.disabled = true;
    status.textContent = `Rendering ${width} × ${height}…`;
    // Let the status paint before the render blocks the main thread.
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    try {
      const blob = await hero.exportImage({ width, height });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gsv-hero-${state.form}-${state.palette}-k${state.ratio}-${width}x${height}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status.textContent = `Saved ${width} × ${height} PNG.`;
    } catch (err) {
      status.textContent = err.message || 'Export failed.';
    } finally {
      dl.disabled = false;
    }
  });

  return {
    destroy() {
      root.remove();
      style.remove();
      document.querySelectorAll(textSelector).forEach((el) => el.classList.remove('ht-no-text'));
    },
  };
}
