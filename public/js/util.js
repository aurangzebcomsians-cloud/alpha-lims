// Shared helpers: DOM builder, API client, dialogs, formatting.
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sv == null) continue; if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'readOnly' || k === 'selected' || k === 'multiple') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
// make append/prepend/replaceChildren ignore null / false / undefined (avoids a stray "null" text node)
for (const m of ['append', 'prepend', 'replaceChildren']) { const orig = Element.prototype[m]; Element.prototype[m] = function (...a) { return orig.apply(this, a.filter((x) => x != null && x !== false)); }; }

// ---------- icons ----------
const ICONS = {
  home: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M9 22V12h6v10', users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M23 21v-2a4 4 0 0 0-3-3.87 M16 3.13a4 4 0 0 1 0 7.75',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z', file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M16 13H8 M16 17H8 M10 9H8',
  check: 'M22 11.08V12a10 10 0 1 1-5.93-9.14 M22 4L12 14.01l-3-3', clip: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2 M9 2h6v4H9z',
  truck: 'M1 3h15v13H1z M16 8h4l3 3v5h-7z M5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5', dollar: 'M12 1v22 M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
  chart: 'M12 20V10 M18 20V4 M6 20v-4', sliders: 'M4 21v-7 M4 10V3 M12 21v-9 M12 8V3 M20 21v-5 M20 12V3 M1 14h6 M9 8h6 M17 16h6', search: 'M21 21l-4.35-4.35 M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16',
  plus: 'M12 5v14 M5 12h14', download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3', upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M17 8l-5-5-5 5 M12 3v12',
  trash: 'M3 6h18 M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6 M10 11v6 M14 11v6 M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2', edit: 'M12 20h9 M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z',
  x: 'M18 6L6 18 M6 6l12 12', print: 'M6 9V2h12v7 M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2 M6 14h12v8H6z',
  tool: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  car: 'M5 17h14 M3 13l2-6h14l2 6v4H3z M7 17v2 M17 17v2', cal: 'M3 4h18v18H3z M16 2v4 M8 2v4 M3 10h18', bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9', clipx: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
  lock: 'M5 11h14v10H5z M7 11V7a5 5 0 0 1 10 0v4', refresh: 'M23 4v6h-6 M1 20v-6h6 M3.51 9a9 9 0 0 1 14.85-3.36L23 10 M1 14l4.64 4.36A9 9 0 0 0 20.49 15', layers: 'M12 2L2 7l10 5 10-5z M2 17l10 5 10-5 M2 12l10 5 10-5',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', menu: 'M3 12h18 M3 6h18 M3 18h18', eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2 M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z', activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  package: 'M16.5 9.4l-9-5.19 M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.27 6.96L12 12.01l8.73-5.05 M12 22.08V12',
  send: 'M22 2L11 13 M22 2l-7 20-4-9-9-4z', undo: 'M3 7v6h6 M21 17a9 9 0 0 0-15-6.7L3 13', clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 6v6l4 2', key: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4',
  qr: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M20 14v7 M14 20h3',
};

Object.assign(ICONS, {
  flask: 'M9 3h6 M10 3v6.5L4.5 19a2 2 0 0 0 1.7 3h11.6a2 2 0 0 0 1.7-3L14 9.5V3 M7.5 15h9', gauge: 'M12 14l4-4 M3.34 19a10 10 0 1 1 17.32 0', thermo: 'M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z',
  fuel: 'M3 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18 M3 22h12 M15 11h2a2 2 0 0 1 2 2v3a2 2 0 0 0 4 0V9l-3-3 M5 8h8', mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M22 7l-10 7L2 7',
  listcheck: 'M11 6h10 M11 12h10 M11 18h10 M3 6l1.5 1.5L7 5 M3 12l1.5 1.5L7 11 M3 18l1.5 1.5L7 17', archive: 'M21 8v13H3V8 M1 3h22v5H1z M10 12h4', help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3 M12 17h.01',
  building: 'M3 21h18 M5 21V7l8-4v18 M19 21V11l-6-4 M9 9h.01 M9 12h.01 M9 15h.01 M9 18h.01', pin: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  database: 'M12 8c4.97 0 9-1.34 9-3s-4.03-3-9-3-9 1.34-9 3 4.03 3 9 3z M21 12c0 1.66-4 3-9 3s-9-1.34-9-3 M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5', pie: 'M21.21 15.89A10 10 0 1 1 8 2.83 M22 12A10 10 0 0 0 12 2v10z',
  trend: 'M23 6l-9.5 9.5-5-5L1 18 M17 6h6v6', zap: 'M13 2L3 14h9l-1 8 10-12h-9z', grid: 'M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z', list: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10 M12 1v2 M12 21v2 M4.22 4.22l1.42 1.42 M18.36 18.36l1.42 1.42 M1 12h2 M21 12h2 M4.22 19.78l1.42-1.42 M18.36 5.64l1.42-1.42', moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  command: 'M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z',
  wifi: 'M5 12.55a11 11 0 0 1 14.08 0 M1.42 9a16 16 0 0 1 21.16 0 M8.53 16.11a6 6 0 0 1 6.95 0 M12 20h.01', plug: 'M12 22v-5 M9 8V2 M15 8V2 M18 8v5a6 6 0 0 1-12 0V8z', briefcase: 'M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16',
  alert: 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z M12 9v4 M12 17h.01', chevr: 'M9 18l6-6-6-6', chevd: 'M6 9l6 6 6-6', info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20 M12 16v-4 M12 8h.01',
  message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8', mountain: 'M8 3l4 8 5-5 5 15H2z',
  waves: 'M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1',
  radio: 'M4.9 19.1C1 15.2 1 8.8 4.9 4.9 M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5 M12 12h.01 M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5 M19.1 4.9C23 8.8 23 15.2 19.1 19.1', award: 'M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M8.21 13.89L7 23l5-3 5 3-1.21-9.12',
  layout: 'M3 3h18v18H3z M3 9h18 M9 21V9', pen: 'M12 20h9 M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z', cart: 'M9 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2 M20 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2 M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6',
  hard: 'M2 18h20 M4 18a8 8 0 0 1 16 0 M10 6V3h4v3', cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  scale: 'M12 3v18 M5 21h14 M3 7l9-4 9 4 M3 7l3 8a3 3 0 0 0 6 0L9 7 M15 7l3 8a3 3 0 0 0 6 0l-3-8', hammer: 'M15 12l-8.5 8.5a2.12 2.12 0 0 1-3-3L12 9 M17.64 15L22 10.64 M20.91 11.7l-1.25-1.25c-.6-.6-.93-1.4-.93-2.25v-.86L16.01 4.6a5.56 5.56 0 0 0-3.94-1.64H9l.92.82A6.18 6.18 0 0 1 12 8.4v1.56l2 2h2.47l2.26 1.91',
  drill: 'M12 2v6 M9 8h6 M10 8l-1 14 M14 8l1 14 M9.5 14h5', cone: 'M12 3l7 18H5z M8.5 12h7', road: 'M4 19L8 3 M20 19L16 3 M12 4v3 M12 11v3 M12 18v2', cube: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.27 6.96L12 12.01l8.73-5.05 M12 22.08V12',
  barcode: 'M3 5v14 M7 5v14 M11 5v14 M15 5v14 M19 5v14 M21 5v14', chart2: 'M3 3v18h18 M7 14l4-4 4 4 5-6', inboxin: 'M22 12h-6l-2 3h-4l-2-3H2 M12 3v8 M9 8l3 3 3-3', book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20 M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  receipt: 'M4 2v20l3-2 3 2 3-2 3 2 3-2V2l-3 2-3-2-3 2-3-2z M8 8h8 M8 12h8 M8 16h5',
  palette: 'M12 22a10 10 0 1 1 0-20 9 9 0 0 1 9 9c0 2.5-2 3-4 3h-2a2 2 0 0 0-1.4 3.4A1.9 1.9 0 0 1 12 22z M7.5 11h.01 M10 7h.01 M14.5 7.5h.01 M17 11.5h.01',
  star: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z', play: 'M5 3l14 9-14 9z', link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71 M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
});

export const icon = (name, size) => {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  if (size) { s.setAttribute('width', size); s.setAttribute('height', size); }
  for (const d of (ICONS[name] || ICONS.file).split(' M').map((p, i) => (i ? 'M' + p : p))) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); s.append(p); }
  return s;
};

// ---------- formatting ----------
export const money = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const num = (n, dp = 2) => (n == null || n === '' ? '' : Number(n).toLocaleString('en-US', { maximumFractionDigits: dp }));
export const compact = (n) => { n = Number(n || 0); const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : n.toFixed(0); };
export const fdate = (s) => (s ? String(s).slice(0, 10) : '');
export const fdt = (s) => (s ? String(s).slice(0, 16).replace('T', ' ') : '');
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);

const STATUS = {
  quote: { draft: ['Draft', 'dark'], checking: ['Under checking', 'red'], approval: ['Awaiting approval', 'orange'], approved: ['Approved', 'green'], declined: ['Declined', 'red'], confirmed: ['Confirmed', 'blue'], part_confirmed: ['Part confirmed', 'teal'] },
  report: { created: ['Draft', 'dark'], submitted: ['Under checking', 'red'], checked: ['Awaiting approval', 'orange'], approved: ['Approved', 'green'], declined: ['Declined', 'red'] },
  conf: { draft: ['Pending review', 'orange'], approved: ['Approved', 'green'] },
  invoice: { draft: ['Pending finance', 'orange'], approved: ['Approved', 'green'] },
  delivery: { draft: ['Not signed', 'orange'], approved: ['Signed & approved', 'green'] },
  stage: { registered: ['Registered', 'gray'], scheduled: ['Scheduled', 'blue'], performed: ['Performed', 'teal'], reported: ['Reported', 'purple'], approved: ['Report approved', 'green'], delivered: ['Delivered', 'blue'], invoiced: ['Invoiced', 'dark'] },
  cal: { valid: ['Valid', 'green'], 'due soon': ['Due soon', 'orange'], overdue: ['Overdue', 'red'], 'n/a': ['n/a', 'gray'] },
};

Object.assign(STATUS, {
  sample: { registered: ['Registered', 'gray'], in_storage: ['In storage', 'blue'], in_testing: ['In testing', 'orange'], tested: ['Tested', 'purple'], reviewed: ['Reviewed', 'green'], disposed: ['Disposed', 'dark'], returned: ['Returned', 'teal'] },
  test: { pending: ['Pending', 'gray'], in_progress: ['In progress', 'orange'], completed: ['Completed', 'green'] },
  flag: { pass: ['Pass', 'green'], fail: ['Fail', 'red'], 'n/a': ['n/a', 'gray'] },
  ncr: { open: ['Open', 'red'], investigating: ['Investigating', 'orange'], action: ['Action in progress', 'blue'], closed: ['Closed', 'green'] },
  sev: { Minor: ['Minor', 'gray'], Major: ['Major', 'orange'], Critical: ['Critical', 'red'] },
  pay: { paid: ['Paid', 'green'], partial: ['Part paid', 'blue'], unpaid: ['Unpaid', 'gray'], overdue: ['Overdue', 'red'], 'n/a': ['—', 'gray'] },
  task: { todo: ['To do', 'gray'], doing: ['In progress', 'blue'], blocked: ['Blocked', 'red'], done: ['Done', 'green'] },
  prio: { Low: ['Low', 'gray'], Normal: ['Normal', 'blue'], High: ['High', 'orange'], Urgent: ['Urgent', 'red'] },
  inq: { new: ['New', 'blue'], in_progress: ['In progress', 'orange'], quoted: ['Quoted', 'purple'], closed: ['Closed', 'green'], lost: ['Lost', 'gray'] },
  fr: { draft: ['Draft', 'dark'], submitted: ['Submitted', 'orange'], approved: ['Approved', 'green'] },
  bh: { planned: ['Planned', 'gray'], drilling: ['Drilling', 'orange'], completed: ['Completed', 'green'], abandoned: ['Abandoned', 'red'] },
  camp: { draft: ['Draft', 'dark'], prepared: ['Prepared', 'orange'], sent: ['Sent', 'green'] },
  ft: { scheduled: ['Scheduled', 'blue'], completed: ['Completed', 'green'] },
  dp: { draft: ['Draft', 'orange'], approved: ['Approved', 'green'] },
  eq: { Active: ['Active', 'green'], Inactive: ['Inactive', 'gray'], 'Out of service': ['Out of service', 'red'], 'Under repair': ['Under repair', 'orange'] },
});

export const chip = (kind, status) => { const [label, cls] = (STATUS[kind] || {})[status] || [status, 'gray']; return h('span', { class: 'chip ' + cls }, label); };
export const statusLabel = (kind, status) => ((STATUS[kind] || {})[status] || [status])[0];

// ---------- API ----------
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export async function api(method, url, body, isForm) {
  const opts = { method, headers: { 'X-Requested-With': 'alpha' }, credentials: 'same-origin' };
  if (body !== undefined) {
    if (isForm) opts.body = body;
    else { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  }
  let res;
  try { res = await fetch(url, opts); } catch (e) { throw new Error('Cannot reach the server. Check your connection.'); }
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
  if (res.status === 401 && !url.includes('/api/login')) { onUnauthorized(); throw new Error('Session expired. Please sign in again.'); }
  if (res.status === 403 && data && data.code) document.dispatchEvent(new CustomEvent('alpha:gate', { detail: data.code }));
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  return data;
}
export const get = (u) => api('GET', u);
export const post = (u, b) => api('POST', u, b ?? {});
export const put = (u, b) => api('PUT', u, b ?? {});
export const del = (u) => api('DELETE', u);
export const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v !== '' && v != null) p.set(k, v); const s = p.toString(); return s ? '?' + s : ''; };

// ---------- toast & dialogs ----------
export function toast(msg, kind = 'ok') {
  const box = $('#toasts');
  const t = h('div', { class: 'toast ' + kind }, icon(kind === 'err' ? 'alert' : 'check', 17), h('div', { style: { flex: 1 } }, msg), h('i', { class: 'tbar', style: { animationDuration: (kind === 'err' ? 6.5 : 3.2) + 's' } }));
  box.append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6500 : 3200);
}
export const fail = (e) => toast(e.message || String(e), 'err');

export function modal({ title, body, buttons = [], size = '', onClose, closeOnBackdrop = false }) {
  const msg = h('span', { class: 'msg' });
  const overlay = h('div', { class: 'overlay' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', esc); if (onClose) onClose(); };
  const esc = (e) => { if (e.key === 'Escape' && overlay === [...document.querySelectorAll('.overlay')].pop()) close(); };
  const btnEls = buttons.map((b) => {
    const el = h('button', { class: 'btn ' + (b.cls || ''), type: 'button' }, b.icon ? icon(b.icon) : null, b.label);
    el.addEventListener('click', async () => {
      msg.textContent = '';
      el.disabled = true;
      try { const r = await b.onClick({ close, msg: (t) => (msg.textContent = t), el }); if (r !== false && b.closes !== false) close(); }
      catch (e) { msg.textContent = e.message; }
      finally { el.disabled = false; }
    });
    return el;
  });
  const m = h('div', { class: 'modal ' + size, role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'modal-h' }, h('h3', {}, title), h('button', { class: 'btn ghost sm', type: 'button', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div', { class: 'modal-b' }, body),
    btnEls.length ? h('div', { class: 'modal-f' }, msg, btnEls) : null);
  overlay.append(m);
  if (closeOnBackdrop) overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  document.addEventListener('keydown', esc);
  const first = overlay.querySelector('input:not([type=hidden]),select,textarea');
  if (first) setTimeout(() => first.focus(), 30);
  return { close, el: m, msg: (t) => (msg.textContent = t) };
}
export const confirmBox = (title, message, { okLabel = 'Confirm', danger = false } = {}) => new Promise((resolve) => {
  let done = false;
  const fin = (v) => { if (!done) { done = true; resolve(v); } };
  modal({ title, size: 'sm', body: h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '14px' } }, h('div', { style: { width: '40px', height: '40px', borderRadius: '50%', display: 'grid', placeItems: 'center', flex: 'none', background: danger ? 'color-mix(in srgb,var(--red) 14%,transparent)' : 'var(--primary-soft)', color: danger ? 'var(--red)' : 'var(--primary)' } }, icon(danger ? 'trash' : 'help', 20)), h('p', { style: { margin: '4px 0 0' } }, message)), onClose: () => fin(false),
    buttons: [{ label: 'Cancel', onClick: () => { fin(false); } }, { label: okLabel, cls: danger ? 'danger solid' : 'primary', onClick: () => { fin(true); } }] });
});
export const askText = (title, label, { placeholder = '', okLabel = 'Submit', multiline = true } = {}) => new Promise((resolve) => {
  let done = false;
  const fin = (v) => { if (!done) { done = true; resolve(v); } };
  const inp = multiline ? h('textarea', { class: 'inp', rows: 4, placeholder }) : h('input', { class: 'inp', placeholder });
  modal({ title, size: 'sm', body: h('div', { class: 'col gap-s' }, h('label', { class: 'lb' }, label), inp), onClose: () => fin(null),
    buttons: [{ label: 'Cancel', onClick: () => fin(null) }, { label: okLabel, cls: 'primary', onClick: ({ msg }) => { if (!inp.value.trim()) { msg('Please enter a value'); return false; } fin(inp.value.trim()); } }] });
});

export function downloadCsv(name, columns, rows) {
  const esc = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const csv = [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(c.csv ? c.csv(r) : r[c.key])).join(','))].join('\n');
  const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })), download: `${name}-${today()}.csv` });
  document.body.append(a); a.click(); a.remove();
}
// Excel-compatible download (HTML table with an .xls extension opens in Excel / Numbers / LibreOffice)
export function downloadXls(name, title, heads, rows) {
  const e = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1"><tr><th colspan="${heads.length}">${e(title)}</th></tr><tr>${heads.map((x) => `<th>${e(x)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((v) => `<td>${e(v)}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
  const a = h('a', { href: URL.createObjectURL(new Blob([html], { type: 'application/vnd.ms-excel' })), download: `${name}-${today()}.xls` });
  document.body.append(a); a.click(); a.remove();
}
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const loading = () => h('div', { class: 'skel' },
  h('div', { class: 'sk-row' }, h('i', { class: 'sk', style: { width: '38px', height: '38px', borderRadius: '12px' } }), h('div', { style: { flex: 1 } }, h('i', { class: 'sk', style: { width: '220px', height: '20px' } }), h('i', { class: 'sk', style: { width: '380px', maxWidth: '80%', height: '12px', marginTop: '9px' } }))),
  h('div', { class: 'sk-grid' }, [1, 2, 3, 4].map(() => h('i', { class: 'sk', style: { height: '84px', borderRadius: '16px' } }))),
  h('i', { class: 'sk', style: { height: '320px', borderRadius: '16px', display: 'block', marginTop: '16px' } }));

export const initials = (name) => String(name || '?').split(/[\s._-]+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
export const ago = (ts) => { if (!ts) return ''; const d = new Date(String(ts).replace(' ', 'T') + (String(ts).includes('T') || String(ts).endsWith('Z') ? '' : 'Z')); const s = Math.floor((Date.now() - d.getTime()) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 86400 * 30) return Math.floor(s / 86400) + ' d ago'; return String(ts).slice(0, 10); };
export function spark(values, color = 'var(--primary)') {
  const ns = 'http://www.w3.org/2000/svg';
  const v = values.length > 1 ? values : [0, ...values, 0];
  const max = Math.max(...v), min = Math.min(...v), W = 86, H = 32;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * W},${H - 3 - ((x - min) / (max - min || 1)) * (H - 8)}`);
  const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'spark');
  const area = document.createElementNS(ns, 'polygon'); area.setAttribute('points', `0,${H} ${pts.join(' ')} ${W},${H}`); area.setAttribute('fill', color); area.setAttribute('opacity', '.13');
  const line = document.createElementNS(ns, 'polyline'); line.setAttribute('points', pts.join(' ')); line.setAttribute('fill', 'none'); line.setAttribute('stroke', color); line.setAttribute('stroke-width', '2'); line.setAttribute('stroke-linecap', 'round'); line.setAttribute('stroke-linejoin', 'round');
  svg.append(area, line); return svg;
}

// resolve a CSS variable (even hsl()/color-mix based) to a #rrggbb string that Chart.js understands
let probe;
export const cssColor = (name) => {
  if (!probe) { probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden'; document.body.append(probe); }
  probe.style.color = ''; probe.style.color = `var(${name})`;
  const m = getComputedStyle(probe).color.match(/[\d.]+/g);
  if (!m) return '#2563eb';
  const hx = (n) => Math.round(Number(n)).toString(16).padStart(2, '0');
  return '#' + hx(m[0]) + hx(m[1]) + hx(m[2]);
};
window.__css = cssColor;

// ---------- printing ----------
const escH = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function printHtml(html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.append(f);
  const doc = f.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  const go = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) { toast('Printing is blocked by the browser', 'err'); } setTimeout(() => f.remove(), 4000); };
  if (f.contentWindow.document.readyState === 'complete') setTimeout(go, 150); else f.onload = () => setTimeout(go, 150);
}
// printTable({title, subtitle, company, user, heads:[{label, num}], rows:[[text]], totals:[text]|null, landscape})
export function printTable({ title, subtitle = '', company = 'Alpha', user = '', heads, rows, totals = null, landscape = true, summary = null, note = '' }) {
  const th = heads.map((c) => `<th class="${c.num ? 'r' : ''}">${escH(c.label)}</th>`).join('');
  const body = rows.map((r) => `<tr>${r.map((v, i) => `<td class="${heads[i].num ? 'r' : ''}">${escH(v)}</td>`).join('')}</tr>`).join('');
  const foot = totals ? `<tfoot><tr>${totals.map((v, i) => `<td class="${heads[i].num ? 'r' : ''}">${escH(v)}</td>`).join('')}</tr></tfoot>` : '';
  printHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${escH(title)}</title><style>
@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:12mm}*{box-sizing:border-box}body{font:11px/1.45 "Helvetica Neue",Arial,sans-serif;color:#111;margin:0}
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #1a2540;padding-bottom:8px;margin-bottom:10px}.hd h1{margin:0;font-size:18px}.hd .co{font-weight:700;font-size:13px;color:#1a2540}.hd small{color:#667}
table{border-collapse:collapse;width:100%}th{background:#1a2540;color:#fff;text-align:left;padding:5px 6px;font-size:10px;text-transform:uppercase;letter-spacing:.3px}td{padding:4px 6px;border-bottom:1px solid #dde2ea;vertical-align:top}tr:nth-child(even) td{background:#f7f9fc}.r{text-align:right;font-variant-numeric:tabular-nums}tfoot td{font-weight:700;border-top:2px solid #1a2540;background:#eef2fa}thead{display:table-header-group}tr{break-inside:avoid}
.sm{display:flex;gap:8px;margin:0 0 10px;flex-wrap:wrap}.sm div{border:1px solid #cfd6e4;border-radius:6px;padding:5px 10px;min-width:110px}.sm b{display:block;font-size:14px;color:#1a2540}.sm small{color:#667;font-size:9px;text-transform:uppercase;letter-spacing:.3px}.nt{margin:0 0 8px;color:#556;font-size:10px}.ft{margin-top:10px;color:#889;font-size:9.5px;display:flex;justify-content:space-between}</style></head><body>
<div class="hd"><div><div class="co">${escH(company)}</div><h1>${escH(title)}</h1>${subtitle ? `<small>${escH(subtitle)}</small>` : ''}</div><small>${escH(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC${user ? ' · ' + escH(user) : ''}<br>${rows.length} record(s)</small></div>
${summary ? `<div class="sm">${summary.map((x) => `<div><small>${escH(x.label)}</small><b>${escH(x.value)}</b></div>`).join('')}</div>` : ''}${note ? `<p class="nt">${escH(note)}</p>` : ''}
<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody>${foot}</table><div class="ft"><span>Generated by Alpha LIMS</span><span>${escH(title)}</span></div></body></html>`);
}
export const printPage = () => window.print();
