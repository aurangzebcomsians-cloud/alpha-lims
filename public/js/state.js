// Global app state (current user + lookup data) shared by all pages.
import { get } from './util.js';

export const state = { me: null, meta: null };
export const can = (cap) => !!state.me && (state.me.caps.includes('*') || state.me.caps.includes(cap));
export async function refreshMeta() {
  state.meta = await get('/api/meta');
  return state.meta;
}
export const emp = (id) => (state.meta.employees.find((e) => e.id === id) || {}).name || '';
export const empOptions = (onlyActive = true) => state.meta.employees.filter((e) => !onlyActive || e.active).map((e) => ({ value: e.id, label: e.name + (e.title ? ` (${e.title})` : '') }));

export const nav = { go: () => {} };
export const reroute = () => nav.go();

export const prefs = {
  get: (k, d) => { try { return localStorage.getItem('alpha.' + k) ?? d; } catch (_) { return d; } },
  set: (k, v) => { try { localStorage.setItem('alpha.' + k, v); } catch (_) {} },
};
export const PALETTES = [
  { id: 'emerald', name: 'Emerald', h: 130, s: 46, l: 36 }, { id: 'ocean', name: 'Ocean', h: 208, s: 74, l: 42 }, { id: 'indigo', name: 'Indigo', h: 232, s: 62, l: 50 }, { id: 'violet', name: 'Violet', h: 268, s: 56, l: 50 },
  { id: 'rose', name: 'Rose', h: 338, s: 66, l: 48 }, { id: 'sunset', name: 'Sunset', h: 22, s: 86, l: 46 }, { id: 'teal', name: 'Teal', h: 176, s: 64, l: 34 }, { id: 'graphite', name: 'Graphite', h: 215, s: 16, l: 26 },
];
export function applyTheme() {
  const t = prefs.get('theme', 'light');
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  const r = document.documentElement;
  r.dataset.theme = dark ? 'dark' : 'light';
  r.dataset.density = prefs.get('density', 'comfortable');
  r.dataset.palette = prefs.get('palette', 'emerald');
  r.dataset.chrome = prefs.get('chrome', 'light');
  r.dataset.surface = prefs.get('surface', 'solid');
}
