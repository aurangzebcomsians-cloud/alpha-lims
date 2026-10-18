// Theme controls shared by the header popover, the login screen and the Preferences page.
import { h, icon } from './util.js';
import { prefs, applyTheme, PALETTES } from './state.js';
import { nav } from './state.js';

const seg = (options, current, onPick) => {
  const el = h('div', { class: 'seg' });
  const draw = (cur) => el.replaceChildren(...options.map(([v, label, ic]) => h('button', { type: 'button', class: v === cur ? 'on' : '', onclick: () => { onPick(v); draw(v); } }, ic ? icon(ic) : null, label)));
  draw(current);
  return el;
};
const swatchColor = (p) => `hsl(${p.h} ${p.s}% ${p.l}%)`;

export function themeControls({ redraw = true } = {}) {
  const after = () => { applyTheme(); if (redraw && nav.go) nav.go(); };
  const swWrap = h('div', { class: 'swatches' });
  const drawSw = () => swWrap.replaceChildren(...PALETTES.map((p) => h('button', { type: 'button', class: 'sw' + (p.id === prefs.get('palette', 'emerald') ? ' on' : ''), style: { '--c': swatchColor(p) }, title: p.name, onclick: () => { prefs.set('palette', p.id); applyTheme(); drawSw(); if (redraw && nav.go) nav.go(); } }, h('i', { style: { background: `linear-gradient(135deg, hsl(${p.h} ${p.s}% ${p.l + 14}%), hsl(${p.h} ${p.s}% ${p.l - 6}%))` } }), p.name)));
  drawSw();
  return h('div', {},
    h('h4', {}, 'Colour theme'), swWrap,
    h('h4', {}, 'Mode'), seg([['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'Auto', 'cog']], prefs.get('theme', 'light'), (v) => { prefs.set('theme', v); after(); }),
    h('div', { style: { height: '14px' } }),
    h('h4', {}, 'Surface style'), seg([['solid', 'Solid'], ['glass', 'Glass over landscape']], prefs.get('surface', 'solid'), (v) => { prefs.set('surface', v); after(); }),
    h('div', { style: { height: '14px' } }),
    h('h4', {}, 'Header style'), seg([['light', 'Light'], ['color', 'Coloured']], prefs.get('chrome', 'light'), (v) => { prefs.set('chrome', v); after(); }),
    h('div', { style: { height: '14px' } }),
    h('h4', {}, 'Navigation layout'), seg([['sidebar', 'Sidebar'], ['ribbon', 'Classic ribbon']], prefs.get('layout', 'sidebar'), (v) => { prefs.set('layout', v); if (nav.rebuild) nav.rebuild(); }),
    h('div', { style: { height: '14px' } }),
    h('h4', {}, 'Row density'), seg([['comfortable', 'Comfortable'], ['compact', 'Compact']], prefs.get('density', 'comfortable'), (v) => { prefs.set('density', v); after(); }));
}

// small colour dots for the login screen
export function loginDots() {
  const wrap = h('div', { class: 'login-dots' });
  const draw = () => wrap.replaceChildren(...PALETTES.map((p) => h('button', { type: 'button', title: p.name, class: p.id === prefs.get('palette', 'emerald') ? 'on' : '', style: { background: swatchColor(p), '--c': swatchColor(p) }, onclick: () => { prefs.set('palette', p.id); applyTheme(); draw(); } })));
  draw();
  return wrap;
}
