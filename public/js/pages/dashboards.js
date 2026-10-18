// Analytic dashboards (My department / All departments): date quick-picks, right-hand cross-filter lists and widgets with export / reset / maximise.
import { h, icon, get, money, num, compact, fdate, today, addDays, qs, downloadXls, modal } from '../util.js';
import { pageHead, alertBox } from '../ui.js';
import { chartDefaults } from './equip.js';

const css = (v) => window.__css(v);
const TITLES = { quotations: 'Quotations', quote_approval: 'Quotation Approval', orders: 'Orders', scheduling: 'Scheduling & Testing', sales: 'Sales', reporting: 'Reporting', approval_analysis: 'Approval Analysis' };
const PAL = () => ['--blue', '--teal', '--orange', '--purple', '--green', '--pink', '--amber', '--slate'].map(css);
const tone = (t) => css('--' + (t || 'blue'));
let remembered = null; // the chosen period survives switching between dashboards

// ---------- period quick picks ----------
const ymd = (d) => d.toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
function picks() {
  const t = new Date(today() + 'T00:00:00Z'), y = t.getUTCFullYear(), m = t.getUTCMonth(), q0 = Math.floor(m / 3) * 3;
  const monthsAgo = (n) => ymd(utc(y, m - n, t.getUTCDate() + 1));
  return [
    ['Last Year', () => [`${y - 1}-01-01`, `${y - 1}-12-31`]], ['This Year', () => [`${y}-01-01`, `${y}-12-31`]],
    ['Last Quarter', () => [ymd(utc(y, q0 - 3, 1)), ymd(utc(y, q0, 0))]], ['This Quarter', () => [ymd(utc(y, q0, 1)), ymd(utc(y, q0 + 3, 0))]],
    ['Last Month', () => [ymd(utc(y, m - 1, 1)), ymd(utc(y, m, 0))]], ['Last 6 Months', () => [monthsAgo(6), today()]], ['Last 3 Months', () => [monthsAgo(3), today()]],
    ['This Month', () => [ymd(utc(y, m, 1)), ymd(utc(y, m + 1, 0))]], ['Year-to-date', () => [`${y}-01-01`, today()]], ['Today', () => [today(), today()]],
  ];
}

// ---------- formatting ----------
const fmt = (v, f) => (v == null || v === '' ? '' : f === 'money' ? compact(v) : f === 'pct' ? `${num(v, 1)}%` : f === 'days' ? `${num(v, 1)} d` : f === 'hours' ? `${num(v, 1)} h` : num(v, 1));
const cellFmt = (v, f) => (v == null ? '' : f === 'money' ? (Math.abs(v) >= 1e5 ? compact(v) : num(v, 0)) : num(v, 1));

// ---------- treemap layout (squarified) ----------
function squarify(items, W, H) {
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!total) return [];
  const arr = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value).map((i) => ({ ...i, area: (i.value / total) * W * H }));
  const out = []; let x = 0, y = 0, ww = W, hh = H, row = [];
  const worst = (r, side) => { const s = r.reduce((a, b) => a + b.area, 0), mx = Math.max(...r.map((b) => b.area)), mn = Math.min(...r.map((b) => b.area)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  const flush = () => {
    const s = row.reduce((a, b) => a + b.area, 0);
    if (ww >= hh) { const rw = s / hh; let yy = y; for (const r of row) { const rh = r.area / rw; out.push({ ...r, x, y: yy, w: rw, h: rh }); yy += rh; } x += rw; ww -= rw; }
    else { const rh = s / ww; let xx = x; for (const r of row) { const rw = r.area / rh; out.push({ ...r, x: xx, y, w: rw, h: rh }); xx += rw; } y += rh; hh -= rh; }
    row = [];
  };
  for (const it of arr) { const side = Math.min(ww, hh); if (row.length && worst([...row, it], side) > worst(row, side)) flush(); row.push(it); }
  if (row.length) flush();
  return out;
}

// ---------- exports ----------
function tabular(w) {
  const lab = (c) => c.label;
  if (w.type === 'kpi') return { heads: ['Metric', 'Value', 'Change', 'Change %'], rows: [[w.title, w.value, w.delta ?? '', w.pct ?? '']] };
  if (w.type === 'bar') return { heads: ['', ...w.datasets.map((d) => d.label)], rows: w.labels.map((l, i) => [l, ...w.datasets.map((d) => d.data[i])]) };
  if (w.type === 'pie') return { heads: ['Set', 'Item', 'Value'], rows: w.sets.flatMap((s) => s.labels.map((l, i) => [s.name, l, s.data[i]])) };
  if (w.type === 'pivot') return { heads: ['', ...w.columns.map(lab)], rows: w.rows.map((r) => ['   '.repeat(r.level) + r.label, ...r.cells]) };
  if (w.type === 'treemap') return { heads: ['Item', 'Value'], rows: w.items.map((i) => [i.label, i.value]) };
  return { heads: w.columns.map(lab), rows: w.rows.map((r) => w.columns.map((c) => (c.type === 'date' ? fdate(r[c.key]) : r[c.key] ?? ''))) };
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function printWidget(w, node, subtitle, autoPrint) {
  const imgs = [...node.querySelectorAll('canvas')].map((c) => `<img src="${c.toDataURL('image/png')}" style="max-width:100%;height:auto;margin:6px 0">`).join('');
  const svg = node.querySelector('svg.dx-tm') ? new XMLSerializer().serializeToString(node.querySelector('svg.dx-tm')) : '';
  const t = tabular(w);
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(w.title)}</title><style>body{font:12px/1.4 Arial,sans-serif;color:#111;margin:18px}h1{font-size:18px;margin:0 0 2px}small{color:#667}table{border-collapse:collapse;width:100%;margin-top:10px}th{background:#1a2540;color:#fff;text-align:left;padding:4px 6px;font-size:11px}td{padding:3px 6px;border-bottom:1px solid #dde2ea}td:not(:first-child){text-align:right}@media print{button{display:none}}</style></head><body><button onclick="window.print()" style="float:right;padding:6px 12px">Print / Save as PDF</button><h1>${esc(w.title)}</h1><small>${esc(subtitle)}</small>${imgs}${svg ? `<div style="max-width:640px">${svg}</div>` : ''}<table><thead><tr>${t.heads.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${t.rows.slice(0, 400).map((r) => `<tr>${r.map((v) => `<td>${esc(typeof v === 'number' ? num(v, 2) : v)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`);
  win.document.close();
  if (autoPrint) setTimeout(() => { try { win.focus(); win.print(); } catch (_) {} }, 400);
}
async function imageWidget(w, node) {
  const W = 1000, pad = 20, canvases = [...node.querySelectorAll('canvas')], svg = node.querySelector('svg.dx-tm');
  let parts = [];
  if (canvases.length) parts = canvases.map((c) => ({ src: c, w: c.width, h: c.height }));
  else if (svg) {
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    parts = [{ src: img, w: 600, h: 300 }];
  }
  let ctxH = 56;
  const t = canvases.length || svg ? null : tabular(w);
  const rows = t ? [t.heads, ...t.rows.slice(0, 45)] : [];
  const per = parts.length ? parts.map((p) => ({ ...p, dw: Math.min(W - 2 * pad, parts.length > 1 ? (W - 3 * pad) / parts.length : W - 2 * pad) })) : [];
  const imgH = per.length ? Math.max(...per.map((p) => (p.h * p.dw) / p.w)) : 0;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = Math.round(ctxH + imgH + rows.length * 22 + pad * 2);
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#1a2540'; g.font = 'bold 20px Arial'; g.fillText(w.title, pad, 34);
  let x = pad;
  for (const p of per) { g.drawImage(p.src, x, ctxH, p.dw, (p.h * p.dw) / p.w); x += p.dw + pad; }
  if (rows.length) {
    const cols = rows[0].length, cw = (W - 2 * pad) / cols;
    g.font = '13px Arial';
    rows.forEach((r, i) => { const yy = ctxH + pad + i * 22 + 14; g.fillStyle = i ? '#222' : '#1a2540'; g.font = (i ? '' : 'bold ') + '13px Arial'; r.forEach((v, c) => { const s = typeof v === 'number' ? num(v, 2) : String(v ?? ''); g.textAlign = c ? 'right' : 'left'; g.fillText(s.length > 46 ? s.slice(0, 45) + '…' : s, c ? pad + (c + 1) * cw - 6 : pad + 4, yy); }); g.fillStyle = '#e4e8f0'; g.fillRect(pad, yy + 6, W - 2 * pad, 1); });
  }
  const a = document.createElement('a');
  a.href = cv.toDataURL('image/png'); a.download = `${w.title.replace(/[^\w]+/g, '-')}-${today()}.png`;
  document.body.append(a); a.click(); a.remove();
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { document.querySelectorAll('.dx-max').forEach((c) => c.classList.remove('dx-max')); document.body.classList.remove('dx-noscroll'); } });

// ---------- main ----------
export default async function dashboard(root, view, scope) {
  if (!TITLES[view]) return root.append(alertBox('err', 'Unknown dashboard'));
  const st = { range: remembered || { label: 'This Year', ...(() => { const [a, b] = picks()[1][1](); return { from: a, to: b }; })() }, sel: {}, data: null, charts: [], widgets: new Map(), loading: false };
  const grid = h('div', { class: 'dx-grid' }), side = h('div', { class: 'dx-side' }), strip = h('div', { class: 'dx-strip' }), meta = h('span');
  let seq = 0, panelFor = null;

  const load = async (rebuildPanel) => {
    const my = ++seq;
    const params = { scope, from: st.range.from, to: st.range.to };
    for (const [k, set] of Object.entries(st.sel)) if (set.size) params[k] = [...set].join(',');
    grid.classList.add('dx-busy');
    try {
      const d = await get(`/api/dash2/${view}` + qs(params));
      if (my !== seq) return;
      st.data = d;
      if (rebuildPanel || panelFor !== `${d.from}|${d.to}|${scope}`) { panelFor = `${d.from}|${d.to}|${scope}`; drawPanel(); } else syncPanel();
      await drawWidgets();
      meta.textContent = `${d.date_label}: ${d.from} → ${d.to} · ${d.records} of ${d.total_records} records`;
    } catch (e) { grid.replaceChildren(alertBox('err', e.message || 'Could not load the dashboard')); }
    finally { grid.classList.remove('dx-busy'); }
  };

  // ----- period strip -----
  const drawStrip = () => {
    strip.replaceChildren(...picks().map(([l, fn]) => h('button', { class: 'dx-pick' + (st.range.label === l ? ' on' : ''), type: 'button', onclick: () => { const [a, b] = fn(); setRange(l, a, b); } }, l)),
      h('button', { class: 'dx-pick' + (st.range.label === 'Set Filter...' ? ' on' : ''), type: 'button', onclick: () => {
        const f = h('input', { type: 'date', class: 'inp', value: st.range.from }), t = h('input', { type: 'date', class: 'inp', value: st.range.to });
        modal({ title: 'Set filter', size: 'sm', body: h('div', { class: 'col' }, h('label', { class: 'lb' }, 'From'), f, h('label', { class: 'lb' }, 'To'), t), buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Apply', cls: 'primary', onClick: ({ msg }) => { if (!f.value || !t.value) { msg('Choose both dates'); return false; } setRange('Set Filter...', f.value, t.value); } }] });
      } }, 'Set Filter...'));
  };
  const setRange = (label, from, to) => { st.range = { label, from, to }; remembered = st.range; st.sel = {}; drawStrip(); load(true); };

  // ----- cross-filter lists -----
  const checks = new Map(); // dim -> Map(value -> input)
  const countBadges = new Map();
  const drawPanel = () => {
    checks.clear(); countBadges.clear();
    const resetAll = h('button', { class: 'btn sm', type: 'button', onclick: () => { st.sel = {}; load(false); } }, icon('undo'), 'Reset all filters');
    side.replaceChildren(h('div', { class: 'row gap-s dx-side-h' }, h('b', { class: 'grow' }, 'Filters'), resetAll),
      ...st.data.filters.map((f) => {
        const map = new Map(), badge = h('span', { class: 'dx-badge' });
        countBadges.set(f.key, badge); checks.set(f.key, map);
        const search = h('input', { class: 'inp sm', placeholder: 'Search…', style: { width: '100%' } });
        const rows = f.options.map((o) => { const cb = h('input', { type: 'checkbox', checked: (st.sel[f.key] || new Set()).has(o.value), onchange: () => toggle(f.key, o.value, cb.checked) }); map.set(o.value, cb); return { o, el: h('label', { class: 'dx-opt', title: o.label }, cb, h('span', { class: 'grow' }, o.label), h('small', {}, o.count)) }; });
        search.oninput = () => { const t = search.value.toLowerCase(); rows.forEach((r) => (r.el.style.display = !t || r.o.label.toLowerCase().includes(t) ? '' : 'none')); };
        const det = h('details', { class: 'dx-fp', open: ['customers', 'projects', 'services', 'category', 'activity_status', 'action_required'].includes(f.key) || (st.sel[f.key] && st.sel[f.key].size) ? '' : null },
          h('summary', {}, h('span', { class: 'grow' }, f.label), badge, h('button', { class: 'dx-x', type: 'button', title: 'Clear this list', onclick: (e) => { e.preventDefault(); delete st.sel[f.key]; syncPanel(); load(false); } }, '×')),
          h('div', { class: 'dx-fp-b' }, search, h('div', { class: 'dx-opts' }, rows.length ? rows.map((r) => r.el) : h('small', { class: 'muted' }, 'No values in this period'))));
        return det;
      }));
    syncPanel();
  };
  const syncPanel = () => {
    for (const [dim, map] of checks) { const s = st.sel[dim] || new Set(); for (const [v, cb] of map) cb.checked = s.has(v); const b = countBadges.get(dim); b.textContent = s.size ? s.size : ''; b.style.display = s.size ? '' : 'none'; }
  };
  const toggle = (dim, value, on) => { const s = (st.sel[dim] ||= new Set()); on ? s.add(String(value)) : s.delete(String(value)); if (!s.size) delete st.sel[dim]; syncPanel(); load(false); };
  const clickFilter = (dim, value) => { if (!dim || value == null || !checks.has(dim)) return; const s = st.sel[dim] || new Set(); toggle(dim, value, !s.has(String(value))); };

  // ----- widgets -----
  const drawWidgets = async () => {
    st.charts.splice(0).forEach((c) => c.destroy());
    const C = await chartDefaults();
    const nodes = st.data.widgets.map((w) => widgetCard(w, C));
    grid.replaceChildren(...nodes);
    if (!nodes.length) grid.append(alertBox('info', 'Nothing to show for this period and filters.'));
  };
  const widgetCard = (w, C) => {
    const wst = (st.widgets.get(w.id) || st.widgets.set(w.id, { open: null }).get(w.id));
    const body = h('div', { class: 'dx-body' });
    const subtitle = () => `${st.data.department} · ${st.data.date_label} ${st.data.from} → ${st.data.to}`;
    const card = h('div', { class: 'dx-w card dxt-' + w.type, style: { '--w': w.w || 6 } });
    const menu = h('div', { class: 'dx-menu', hidden: true }, [['Print Preview...', () => printWidget(w, body, subtitle(), false)], ['Export To PDF', () => printWidget(w, body, subtitle(), true)], ['Export To Image', () => imageWidget(w, body)], ['Export To Excel', () => { const t = tabular(w); downloadXls(w.title.replace(/[^\w]+/g, '-'), `${w.title} (${subtitle()})`, t.heads, t.rows); }]]
      .map(([l, fn]) => h('button', { type: 'button', onclick: () => { menu.hidden = true; fn(); } }, l)));
    const closeMenu = (e) => { if (!card.contains(e.target)) { menu.hidden = true; document.removeEventListener('click', closeMenu); } };
    const reset = () => { wst.open = null; wst.q = ''; if (w.dim && st.sel[w.dim]) { delete st.sel[w.dim]; syncPanel(); load(false); } else { body.replaceChildren(); render(); } };
    const maxBtn = h('button', { class: 'dx-ic', type: 'button', title: 'Maximise', onclick: () => { card.classList.toggle('dx-max'); document.body.classList.toggle('dx-noscroll', card.classList.contains('dx-max')); setTimeout(() => window.dispatchEvent(new Event('resize')), 60); } }, '⤢');
    card.append(h('div', { class: 'dx-h' }, h('span', { class: 'grow' }, w.title),
      h('button', { class: 'dx-ic', type: 'button', title: 'Reset', onclick: reset }, icon('undo')),
      h('div', { class: 'dx-mw' }, h('button', { class: 'dx-ic', type: 'button', title: 'Export', onclick: () => { menu.hidden = !menu.hidden; if (!menu.hidden) setTimeout(() => document.addEventListener('click', closeMenu), 0); } }, icon('download')), menu), maxBtn), body);
    const active = (v) => (w.dim && st.sel[w.dim] ? st.sel[w.dim].has(String(v)) : false);
    const anySel = () => !!(w.dim && st.sel[w.dim] && st.sel[w.dim].size);
    const render = () => {
      if (w.type === 'kpi') {
        const d = w.delta;
        body.append(h('div', { class: 'dx-kpi', style: { '--c': tone(w.tone) } }, h('div', { class: 'v' }, fmt(w.value, w.format)), w.sub ? h('div', { class: 'muted' }, w.sub) : null,
          d != null ? h('div', { class: 'dx-delta ' + (d < 0 ? 'neg' : d > 0 ? 'pos' : '') }, `${d > 0 ? '+' : ''}${fmt(d, w.format === 'money' ? 'money' : 'num')}`, h('span', {}, ` ${w.pct > 0 ? '+' : ''}${num(w.pct, 2)}%`)) : null));
      } else if (w.type === 'bar') {
        const cv = h('canvas'), hz = !!w.horizontal;
        body.append(h('div', { class: 'dx-chart', style: { height: hz ? Math.max(230, 26 * w.labels.length + 70) + 'px' : null } }, cv));
        const dual = w.datasets.some((d) => d.axis === 'y1');
        const fmtTick = (v) => (w.format === 'money' ? compact(v) : v);
        const ds = w.datasets.map((d, i) => ({ type: d.kind === 'line' ? 'line' : 'bar', label: d.label, data: d.data, yAxisID: d.axis || 'y', stack: d.stack, order: d.kind === 'line' ? 0 : 1, borderColor: tone(d.color), backgroundColor: d.kind === 'line' ? tone(d.color) : w.dim && anySel() ? w.keys.map((k) => (active(k) ? tone(d.color) : tone(d.color) + '55')) : tone(d.color) + 'cc', borderRadius: d.kind === 'line' ? 0 : 5, tension: .3, pointRadius: d.kind === 'line' ? 3 : 0, maxBarThickness: 36 }));
        const scales = hz ? { x: { beginAtZero: true, stacked: !!w.stacked, ticks: { callback: fmtTick, precision: 0 } }, y: { stacked: !!w.stacked, grid: { display: false } } }
          : { y: { beginAtZero: true, stacked: !!w.stacked, ticks: { callback: fmtTick, precision: 0 } }, x: { stacked: !!w.stacked, grid: { display: false } }, ...(dual ? { y1: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { precision: 0 } } } : {}) };
        st.charts.push(new C(cv, { type: 'bar', data: { labels: w.labels, datasets: ds }, options: { responsive: true, maintainAspectRatio: false, indexAxis: hz ? 'y' : 'x', scales, plugins: { legend: { display: w.datasets.length > 1, position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${w.format === 'money' ? money(c.raw) : num(c.raw, 1)}` } } },
          onClick: (e, els) => { if (w.dim && els.length) clickFilter(w.dim, w.keys[els[0].index]); }, onHover: (e, els) => { e.native.target.style.cursor = w.dim && els.length ? 'pointer' : 'default'; } } }));
        if (!w.labels.length) body.append(h('div', { class: 'dx-none' }, 'No data'));
      } else if (w.type === 'pie') {
        const wrap = h('div', { class: 'dx-pies' });
        body.append(wrap);
        for (const s of w.sets) {
          const cv = h('canvas');
          wrap.append(h('div', { class: 'dx-pie' }, w.sets.length > 1 ? h('small', { class: 'muted' }, s.name) : null, h('div', { class: 'dx-chart sm' }, cv)));
          const pal = PAL();
          st.charts.push(new C(cv, { type: 'doughnut', data: { labels: s.labels, datasets: [{ data: s.data, backgroundColor: s.labels.map((_, i) => pal[i % pal.length]), borderWidth: 2, borderColor: css('--panel') }] },
            options: { responsive: true, maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'right', labels: { boxWidth: 10 } }, tooltip: { callbacks: { label: (c) => `${c.label}: ${s.format === 'money' ? money(c.raw) : num(c.raw, 1)}` } } },
              onClick: (e, els) => { const ks = s.keys || w.keys; if (w.dim && ks && els.length) clickFilter(w.dim, ks[els[0].index]); } } }));
        }
        if (!w.sets.some((s) => s.data.length)) body.append(h('div', { class: 'dx-none' }, 'No data'));
      } else if (w.type === 'pivot') {
        if (wst.open == null) wst.open = new Set(w.collapsed ? [] : w.rows.filter((r) => r.hasChildren).map((r) => r.key));
        const tb = h('tbody');
        const paint = () => {
          tb.replaceChildren();
          const hidden = (r) => { let p = r.parent; while (p) { if (!wst.open.has(p)) return true; const pr = w.rows.find((x) => x.key === p); p = pr ? pr.parent : ''; } return false; };
          for (const r of w.rows) {
            if (hidden(r)) continue;
            tb.append(h('tr', { class: r.total ? 'tot' : '' }, h('td', { style: { paddingLeft: 10 + r.level * 16 + 'px' } }, r.hasChildren ? h('button', { class: 'dx-car', type: 'button', onclick: () => { wst.open.has(r.key) ? wst.open.delete(r.key) : wst.open.add(r.key); paint(); } }, wst.open.has(r.key) ? '▾' : '▸') : h('span', { class: 'dx-car' }), r.label),
              ...r.cells.map((v, i) => h('td', { class: 'num' + (w.columns[i].hi ? ' hi' : '') }, cellFmt(v, w.columns[i].format)))));
          }
          if (!w.rows.length) tb.append(h('tr', {}, h('td', { colspan: w.columns.length + 1, class: 'dx-none' }, 'No data')));
        };
        paint();
        body.append(h('div', { class: 'dx-tscroll' }, h('table', { class: 'dx-t' }, h('thead', {}, h('tr', {}, h('th'), ...w.columns.map((c) => h('th', { class: 'num' }, c.label)))), tb)));
      } else if (w.type === 'treemap') {
        const L = squarify(w.items, 600, 300), pal = PAL();
        const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 600 300'); svg.setAttribute('class', 'dx-tm'); svg.setAttribute('xmlns', ns);
        L.forEach((t, i) => {
          const g = document.createElementNS(ns, 'g'), r = document.createElementNS(ns, 'rect');
          r.setAttribute('x', t.x + 1); r.setAttribute('y', t.y + 1); r.setAttribute('width', Math.max(0, t.w - 2)); r.setAttribute('height', Math.max(0, t.h - 2)); r.setAttribute('rx', 4);
          r.setAttribute('fill', pal[i % pal.length]); r.setAttribute('fill-opacity', w.dim && anySel() && !active(t.key) ? '.35' : '.92'); g.style.cursor = w.dim ? 'pointer' : 'default';
          const tt = document.createElementNS(ns, 'title'); tt.textContent = `${t.label}: ${money(t.value)}`; g.append(tt, r);
          if (t.w > 56 && t.h > 30) {
            const a = document.createElementNS(ns, 'text'), b = document.createElementNS(ns, 'text');
            for (const [el, y, s, txt] of [[a, t.y + 17, 11, t.label.length > Math.floor(t.w / 6.2) ? t.label.slice(0, Math.floor(t.w / 6.2) - 1) + '…' : t.label], [b, t.y + 32, 10, compact(t.value)]]) { el.setAttribute('x', t.x + 7); el.setAttribute('y', y); el.setAttribute('fill', '#fff'); el.setAttribute('font-size', s); el.setAttribute('font-family', 'Arial,sans-serif'); el.setAttribute('font-weight', s === 11 ? '700' : '400'); el.textContent = txt; g.append(el); }
          }
          g.addEventListener('click', () => clickFilter(w.dim, t.key));
          svg.append(g);
        });
        body.append(h('div', { class: 'dx-tmw' }, svg));
        if (!L.length) body.append(h('div', { class: 'dx-none' }, 'No data'));
      } else if (w.type === 'list') {
        const q = h('input', { class: 'inp sm', placeholder: 'Search this list…', value: wst.q || '', style: { width: '220px' } });
        const tb = h('tbody'), foot = h('small', { class: 'muted' });
        const paint = () => {
          const t = (wst.q || '').toLowerCase();
          const rows = w.rows.filter((r) => !t || w.columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(t)));
          tb.replaceChildren(...rows.slice(0, 200).map((r) => h('tr', {}, ...w.columns.map((c) => h('td', { class: c.type === 'num' || c.type === 'money' ? 'num' : '', title: String(r[c.key] ?? '') }, c.type === 'date' ? fdate(r[c.key]) : c.type === 'money' ? money(r[c.key]) : c.type === 'num' ? num(r[c.key], 1) : r[c.key] ?? '')))));
          if (!rows.length) tb.append(h('tr', {}, h('td', { colspan: w.columns.length, class: 'dx-none' }, 'No rows')));
          foot.textContent = `${rows.length} of ${w.total} row(s)${w.total > w.rows.length ? ` (first ${w.rows.length} loaded)` : ''}`;
        };
        q.oninput = () => { wst.q = q.value; paint(); };
        paint();
        body.append(h('div', { class: 'row gap-s', style: { marginBottom: '6px' } }, q, h('span', { class: 'grow' }), foot), h('div', { class: 'dx-tscroll tall' }, h('table', { class: 'dx-t' }, h('thead', {}, h('tr', {}, ...w.columns.map((c) => h('th', { class: c.type === 'num' || c.type === 'money' ? 'num' : '' }, c.label)))), tb)));
      }
    };
    render();
    return card;
  };

  const scopeSeg = h('div', { class: 'seg' }, [['my', 'My department'], ['all', 'All departments']].map(([k, l]) => h('button', { class: k === scope ? 'on' : '', onclick: () => (location.hash = `#/dash/${view}/${k}`) }, l)));
  root.append(pageHead({ title: `${scope === 'all' ? 'All Departments' : 'My Department'} ${TITLES[view]}`, sub: h('span', {}, meta), actions: [scopeSeg] }),
    h('div', { class: 'dx-datebar' }, h('span', { class: 'muted dx-dl' }, 'Period'), strip),
    h('div', { class: 'dx' }, grid, side));
  drawStrip();
  await load(true);
}
