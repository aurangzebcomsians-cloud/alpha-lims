// Report centre: every module's reports in one place. Pick a report, set filters, run it, then print / save as PDF / export / save it.
import { h, icon, get, post, del, toast, fail, modal, confirmBox, money, num, fdate, printTable, downloadXls, downloadCsv, today } from '../util.js';
import { grid } from '../grid.js';
import { form } from '../form.js';
import { state } from '../state.js';
import { pageHead, btn, card } from '../ui.js';

const MOD = {
  'Customers & sales': ['users', 'orange'], Projects: ['folder', 'amber'], Quotations: ['file', 'amber'], 'Confirmations & orders': ['check', 'green'], 'Field & lab activities': ['clip', 'blue'],
  'Technical reports': ['report', 'purple'], Deliveries: ['truck', 'orange'], Finance: ['dollar', 'green'], Laboratory: ['flask', 'teal'], 'Equipment & calibration': ['gauge', 'slate'], Quality: ['award', 'red'],
  'Field & geotechnical': ['drill', 'amber'], Fleet: ['car', 'blue'], 'People & enquiries': ['listcheck', 'purple'],
};
const modIcon = (m) => MOD[m] || ['report', 'primary'];
const company = () => (state.meta && state.meta.settings.company_name) || 'Alpha';

const fmt = (c, v) => (v == null || v === '' ? '' : c.type === 'money' ? money(v) : c.type === 'num' ? num(v) : c.type === 'pct' ? num(v, 0) + '%' : c.type === 'date' ? fdate(v) : String(v));

export default async function render(root, args) {
  const seg = args.segs[0];
  if (seg === 'saved' && args.segs[1]) return viewer(root, null, { savedId: Number(args.segs[1]) });
  if (seg === 'saved') return savedList(root);
  if (seg) return viewer(root, seg, { preset: args.query });
  return centre(root, args);
}

// ------------------------------------------------------------ centre
async function centre(root, args) {
  const cat = await get('/api/rpt/catalog');
  const mods = [...new Set(cat.map((r) => r.module))];
  const want = args.query.m || '';
  const search = h('input', { class: 'inp', placeholder: 'Search reports…', 'aria-label': 'Search reports' });
  const body = h('div', { class: 'rc-body' });
  const draw = () => {
    const f = search.value.trim().toLowerCase();
    body.replaceChildren(...mods.filter((m) => !want || m === want).map((m) => {
      const list = cat.filter((r) => r.module === m && (!f || (r.title + ' ' + r.desc).toLowerCase().includes(f)));
      if (!list.length) return null;
      const [ic, tone] = modIcon(m);
      return h('section', { class: 'rc-mod' },
        h('div', { class: 'rc-h' }, h('span', { class: 'ph-ic', style: { '--tone': `var(--${tone})` } }, icon(ic)), h('h3', {}, m), h('span', { class: 'chip gray' }, list.length + ' report' + (list.length > 1 ? 's' : ''))),
        h('div', { class: 'rc-grid' }, list.map((r) => h('a', { class: 'rc-card', href: '#/rpt/' + r.id },
          h('b', {}, r.title), h('p', {}, r.desc), h('span', { class: 'rc-go' }, 'Open report ', icon('send', 13))))));
    }).filter(Boolean));
    if (!body.children.length) body.append(h('div', { class: 'empty-note' }, 'No report matches your search.'));
  };
  search.oninput = draw;
  const pills = h('div', { class: 'pill-nav' }, h('button', { type: 'button', class: !want ? 'on' : '', onclick: () => (location.hash = '#/rpt') }, 'All modules'), ...mods.map((m) => h('button', { type: 'button', class: m === want ? 'on' : '', onclick: () => (location.hash = '#/rpt?m=' + encodeURIComponent(m)) }, m)));
  root.append(pageHead({ title: want || 'Report centre', sub: `${cat.length} reports across ${mods.length} modules. Choose one, set the filters, then print it, save it as a PDF, export to Excel or save it for later.`, actions: [btn('Saved reports', 'archive', () => (location.hash = '#/rpt/saved'))] }), h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, h('div', { class: 'grow', style: { maxWidth: '380px' } }, search)), pills, body);
  draw();
}

// ------------------------------------------------------------ saved list
async function savedList(root) {
  const rows = await get('/api/rpt/saved');
  root.append(pageHead({ crumbs: [{ label: 'Report centre', href: '#/rpt' }, { label: 'Saved reports' }], title: 'Saved reports', sub: 'Settings re-run live with today\'s data. Snapshots are frozen copies of the numbers exactly as they were when saved.' }));
  if (!rows.length) { root.append(card('', h('div', { class: 'empty-note' }, 'Nothing saved yet. Open any report, then press Save report.'))); return; }
  const g = grid({
    rows, exportName: 'saved-reports', onOpen: (r) => (location.hash = '#/rpt/saved/' + r.id),
    columns: [{ key: 'name', label: 'Name', w: 240, render: (r) => h('b', {}, r.name) }, { key: 'title', label: 'Report', w: 220 }, { key: 'kind', label: 'Type', render: (r) => h('span', { class: 'chip ' + (r.kind === 'snapshot' ? 'purple' : 'blue') }, r.kind === 'snapshot' ? 'Snapshot' : 'Live settings'), value: (r) => r.kind },
      { key: 'created_by', label: 'Saved by' }, { key: 'created_at', label: 'Saved on', type: 'date' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('span', { class: 'row gap-s' }, btn('Open', 'send', () => (location.hash = '#/rpt/saved/' + r.id), 'sm'), btn('', 'trash', async () => { if (await confirmBox('Delete saved report', `Delete "${r.name}"?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/rpt/saved/' + r.id); toast('Deleted'); g.setRows(rows.splice(rows.indexOf(r), 1) && rows); } catch (e) { fail(e); } } }, 'sm danger')) }],
  });
  root.append(g.el);
}

// ------------------------------------------------------------ viewer
async function viewer(root, id, { preset = {}, savedId = null } = {}) {
  const cat = await get('/api/rpt/catalog');
  let saved = null, def, data;
  if (savedId) { data = await get('/api/rpt/saved/' + savedId); saved = data.saved; id = data.id; }
  def = cat.find((r) => r.id === id);
  if (!def) { root.append(pageHead({ title: 'Report not found' }), card('', h('a', { href: '#/rpt' }, 'Back to the report centre'))); return; }
  const customers = def.filters.some((f) => f.type === 'customer') ? (await get('/api/customers')).map((c) => ({ value: c.id, label: c.name })) : [];
  const projects = def.filters.some((f) => f.type === 'project') ? (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })) : [];
  const fields = def.filters.map((f) => (f.type === 'date' ? { key: f.key, label: f.label, type: 'date', span: 2 } : f.type === 'customer' ? { key: f.key, label: f.label, type: 'combo', options: customers, span: 3, placeholder: 'All customers' } : f.type === 'project' ? { key: f.key, label: f.label, type: 'combo', options: projects, span: 3, placeholder: 'All projects' } : { key: f.key, label: f.label, type: 'select', options: f.options || [], emptyLabel: 'All', span: 2 }));
  const startVals = savedId ? (data.params || {}) : preset;
  const fm = fields.length ? form(fields, startVals) : null;
  const out = h('div'), tiles = h('div', { class: 'rpt-tiles' }), ftext = h('div', { class: 'muted rpt-f' });
  let cur = null, gr = null;

  const heads = () => cur.columns.map((c) => ({ label: c.label, num: ['num', 'money', 'pct'].includes(c.type) }));
  const cells = (rows) => rows.map((r) => cur.columns.map((c) => fmt(c, r[c.key])));
  const totalsFor = (rows) => cur.columns.map((c, i) => (cur.totals && c.key in cur.totals ? fmt(c, Math.round(rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0) * 100) / 100) : i === 0 ? 'Total' : ''));
  const summaryFor = (rows) => cur.summary.map((s, i) => ({ label: s.label, value: i === 0 ? String(rows.length) : fmt({ type: s.type }, cur.columns.some((c) => c.label === s.label) ? rows.reduce((t, r) => t + (Number(r[cur.columns.find((c) => c.label === s.label).key]) || 0), 0) : s.value) }));
  const doPrint = (rows) => printTable({ title: cur.title, subtitle: cur.filtersText, note: cur.desc, company: company(), user: state.me ? state.me.full_name : '', heads: heads(), rows: cells(rows), totals: Object.keys(cur.totals || {}).length ? totalsFor(rows) : null, summary: summaryFor(rows), landscape: cur.columns.length > 6 });
  const doXls = () => { const rows = gr ? gr.visible() : cur.rows; downloadXls(cur.id, `${cur.title} — ${cur.filtersText}`, cur.columns.map((c) => c.label), cells(rows)); };

  const paint = (res) => {
    cur = res;
    tiles.replaceChildren(...res.summary.map((s) => h('div', { class: 'rpt-tile' }, h('small', {}, s.label), h('b', {}, fmt({ type: s.type }, s.value)))));
    ftext.textContent = `${res.filtersText} · generated ${res.generated_at}${saved && saved.kind === 'snapshot' ? ' (frozen snapshot saved ' + String(saved.created_at).slice(0, 16) + ')' : ''}`;
    gr = grid({
      rows: res.rows.map((r, i) => ({ ...r, __i: i })), rowId: (r) => r.__i, pageSize: 50, exportName: res.id, printTitle: res.title, onPrint: doPrint, printLabel: 'Print / PDF',
      columns: res.columns.map((c) => ({ key: c.key, label: c.label, type: c.type === 'pct' ? 'num' : c.type === 'text' ? undefined : c.type, total: !!(res.totals && c.key in res.totals), w: c.type === 'text' ? 120 : undefined, render: c.type === 'pct' ? (r) => (r[c.key] == null ? '' : r[c.key] + '%') : undefined, csv: (r) => r[c.key] })),
      toolbar: [btn('Excel', 'download', doXls, 'sm')],
    });
    out.replaceChildren(gr.el);
  };
  const run = async () => {
    try {
      const vals = fm ? fm.get() : {};
      const qs = new URLSearchParams(Object.entries(vals).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, v])).toString();
      out.replaceChildren(h('div', { class: 'muted', style: { padding: '24px' } }, 'Running report…'));
      paint(await get(`/api/rpt/run/${id}${qs ? '?' + qs : ''}`));
    } catch (e) { fail(e); }
  };
  const saveDlg = () => {
    const name = h('input', { class: 'inp', value: `${def.title} – ${today()}`, style: { width: '100%' } });
    const kind = { v: 'settings' };
    const opt = (v, t, d) => h('label', { class: 'rpt-opt' }, h('input', { type: 'radio', name: 'k', checked: v === 'settings', onchange: () => (kind.v = v) }), h('div', {}, h('b', {}, t), h('small', {}, d)));
    modal({ title: 'Save this report', size: 'wide', body: h('div', { class: 'col' }, h('label', { class: 'lb' }, 'Name'), name, opt('settings', 'Save settings (live)', 'Remembers the filters. Opening it later runs the report again with the latest data.'), opt('snapshot', 'Save a snapshot (frozen)', 'Keeps the numbers exactly as they are now - useful for month-end or audit copies.')),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Save', cls: 'primary', onClick: async () => { await post('/api/rpt/saved', { report_id: id, name: name.value, kind: kind.v, params: cur.params }); toast('Report saved'); } }] });
  };
  const [mic, mtone] = modIcon(def.module);
  const dateQuick = def.filters.some((f) => f.key === 'from') && fm ? h('div', { class: 'row wrap gap-s' }, h('span', { class: 'muted' }, 'Quick range:'), ...[['This month', () => { const d = new Date(); return [new Date(d.getFullYear(), d.getMonth(), 2).toISOString().slice(0, 10), today()]; }], ['Last 90 days', () => [new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), today()]], ['This year', () => [new Date().getFullYear() + '-01-01', today()]], ['All time', () => ['', '']]].map(([l, f]) => btn(l, null, () => { const [a, b] = f(); fm.set('from', a); fm.set('to', b); run(); }, 'sm ghost'))) : null;

  root.append(pageHead({
    crumbs: [{ label: 'Report centre', href: '#/rpt' }, { label: def.module, href: '#/rpt?m=' + encodeURIComponent(def.module) }, ...(saved ? [{ label: 'Saved: ' + saved.name }] : [])], title: def.title, sub: def.desc,
    noPrint: true, actions: [btn('Save report', 'check', saveDlg, ''), btn('Print / Save as PDF', 'print', () => cur && doPrint(gr ? gr.visible() : cur.rows), 'primary')],
  }));
  if (fm) root.append(card('Filters', h('div', { class: 'col' }, fm.el, dateQuick, h('div', { class: 'row' }, btn('Run report', 'refresh', run, 'primary'), btn('Reset', 'x', () => { for (const f of fields) fm.set(f.key, ''); run(); }, 'ghost')))));
  root.append(tiles, ftext, out);
  if (savedId && saved.kind === 'snapshot') paint(data); else await run();
}
