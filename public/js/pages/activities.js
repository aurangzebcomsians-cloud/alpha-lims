// Materials Testing > Incomplete Activities (backlog) and Complete Activities (report generation, binder, authority upload).
import { h, icon, get, post, toast, fail, num, money, today, addDays, qs, downloadXls, downloadCsv, modal, askText } from '../util.js';
import { can } from '../state.js';
import { pageHead, btn, card, alertBox } from '../ui.js';

const LEGACY = { to_perform: 'perform', to_report: 'report', to_approve: 'approve', to_deliver: 'deliver', to_invoice: 'invoice' };
const GROUPS = { category: ['category', 'Category Name'], project: ['project_name', 'Project Name'], location: ['test_location', 'Test Location'], order_location: ['order_location', 'Order Location'], customer: ['customer_name', 'Customer Name'] };
const FILE_TONE = { 'PDF APPROVED': 'green', 'ORIGINAL CREATED': 'dark', 'UNDER CHECKING': 'red', 'AWAITING APPROVAL': 'orange', DECLINED: 'red' };
const UP_TONE = { Submitted: 'orange', Accepted: 'green', Rejected: 'red' };

const fileChip = (r) => (r.file_status ? h('span', { class: 'chip ' + (FILE_TONE[r.file_status] || 'gray') }, r.file_status) : '');
const pfChip = (r) => (r.pass_fail ? h('span', { class: 'chip ' + (r.pass_fail === 'Pass' ? 'green' : 'red') }, r.pass_fail) : '');
const upChip = (r) => (r.uploaded_status ? h('span', { class: 'chip ' + (UP_TONE[r.uploaded_status] || 'gray') }, r.uploaded_status) : '');
const C = (key, label, o = {}) => ({ key, label, ...o });
const COLS = [
  C('report_full_no', 'Report Full No', { w: 130, render: (r) => (r.report_id ? h('a', { href: '#/reports/' + r.report_id, class: 'mono' }, r.report_full_no) : h('span', { class: 'mono muted' }, r.report_full_no)) }),
  C('report_date', 'Report Date', { type: 'date' }), C('order_date', 'Date Ordered', { type: 'date' }), C('rfi_wir', 'RFI/WIR', { red: true }),
  C('file_status', 'File Status', { render: fileChip }), C('pass_fail', 'Pass/Fail', { render: pfChip }), C('uploaded', 'Uploaded', { type: 'date' }), C('uploaded_status', 'Uploaded Status', { render: upChip }),
  C('service_code', 'Service'), C('order_location', 'Order Location Name'), C('description', 'Test/Service Description', { w: 230 }), C('test_location', 'Test/Service Location Name'),
  C('actual_end', 'Tested@', { type: 'date' }), C('sched_start', 'Scheduled', { type: 'date' }), C('qty', 'Qty', { type: 'num', total: true }), C('unit', 'Unit'),
  C('order_number', 'Order No', { render: (r) => h('a', { href: '#/orders/' + r.order_id, class: 'mono' }, r.order_number) }),
  C('sample_no', 'Sample No.'), C('sample_description', 'Sample Description'), C('sample_source', 'Sample Source'), C('structure_location', 'Structure/Location'),
  C('invoice_number', 'Invoice No', { cls: 'mono' }), C('invoice_date', 'Invoice Date', { type: 'date' }), C('tax_invoice_no', 'Tax Invoice #', { cls: 'mono' }), C('tax_invoice_date', 'Tax Invoice Date', { type: 'date' }),
  C('delivery_number', 'Delivery No', { cls: 'mono' }), C('delivery_date', 'Delivery Date', { type: 'date' }), C('customer_code', 'Customer Id'), C('customer_name', 'Customer Name', { w: 170 }),
  C('project_code', 'Project Code'), C('project_name', 'Project Name', { w: 170 }), C('ref_order', 'Ref. Order'), C('customer_ref', 'Reference'), C('subcontractor', 'Subcontractor'), C('performed_by', 'Performed By'),
  C('invoice_hold', 'Reason not invoiced'), C('amount', 'Value (SAR)', { type: 'money', total: true }),
];
const VIS_INCOMPLETE = ['report_full_no', 'report_date', 'rfi_wir', 'file_status', 'pass_fail', 'uploaded', 'service_code', 'order_location', 'description', 'test_location', 'actual_end', 'sched_start', 'qty', 'order_number', 'sample_no', 'sample_description', 'sample_source', 'structure_location', 'invoice_number', 'invoice_date', 'delivery_number', 'delivery_date', 'amount'];
const VIS_COMPLETE = ['report_full_no', 'report_date', 'order_date', 'rfi_wir', 'file_status', 'pass_fail', 'uploaded', 'uploaded_status', 'service_code', 'description', 'actual_end', 'qty', 'order_number', 'sample_no', 'sample_description', 'sample_source', 'structure_location', 'invoice_number', 'invoice_date', 'tax_invoice_no', 'tax_invoice_date', 'delivery_number', 'delivery_date', 'customer_code', 'customer_name', 'project_code', 'project_name', 'ref_order', 'customer_ref'];

// ---------- small form helpers ----------
const fld = (label, ctl, o = {}) => h('div', { class: 'act-f' + (o.cls ? ' ' + o.cls : '') }, h('label', { class: 'lb' + (o.red ? ' act-red' : '') }, label), ctl);
const select = (opts, value = '', ph = '— any —') => h('select', { class: 'inp' }, h('option', { value: '' }, ph), ...opts.map((o) => { const v = typeof o === 'object' ? o.value : o, l = typeof o === 'object' ? o.label : o; return h('option', { value: v, selected: String(v) === String(value) }, l); }));
const check = (label, checked, onchange) => h('label', { class: 'act-chk' }, h('input', { type: 'checkbox', checked, onchange: onchange ? (e) => onchange(e.target.checked) : null }), label);
const radios = (name, opts, value, onchange) => { const box = h('div', { class: 'act-radios' }); box.append(...opts.map((o) => h('label', { class: 'act-radio' + (o.key === value ? ' on' : '') }, h('input', { type: 'radio', name, value: o.key, checked: o.key === value, onchange: () => { box.querySelectorAll('.act-radio').forEach((l) => l.classList.toggle('on', l.firstChild.value === o.key)); onchange(o.key); } }), o.label))); return box; };
const tri = (value = '') => h('select', { class: 'inp sm' }, h('option', { value: '' }, 'Any'), h('option', { value: 'yes', selected: value === 'yes' }, 'Yes'), h('option', { value: 'no', selected: value === 'no' }, 'No'));

function testPicker(services) {
  const q = h('input', { class: 'inp sm', placeholder: 'Search tests…', style: { width: '100%' } });
  const all = h('input', { type: 'checkbox', checked: true });
  const items = services.map((s) => ({ s, cb: h('input', { type: 'checkbox' }), row: null }));
  const note = h('small', { class: 'muted' }, 'All tests');
  const sync = () => { const n = items.filter((i) => i.cb.checked).length; all.checked = n === 0; note.textContent = n ? `${n} selected` : 'All tests'; };
  all.onchange = () => { if (all.checked) items.forEach((i) => (i.cb.checked = false)); sync(); };
  const list = h('div', { class: 'act-tests' }, items.map((i) => { i.cb.onchange = sync; i.row = h('label', { class: 'act-test' }, i.cb, h('span', {}, h('b', {}, i.s.short_name || i.s.code), ' ', i.s.description)); return i.row; }));
  q.oninput = () => { const t = q.value.toLowerCase(); items.forEach((i) => (i.row.style.display = !t || `${i.s.code} ${i.s.short_name} ${i.s.description} ${i.s.service_group}`.toLowerCase().includes(t) ? '' : 'none')); };
  return { el: h('div', { class: 'act-picker' }, h('div', { class: 'row gap-s' }, h('label', { class: 'act-chk' }, all, h('b', {}, 'All Tests')), h('span', { class: 'grow' }), note), q, list), ids: () => items.filter((i) => i.cb.checked).map((i) => i.s.id) };
}

// ---------- grouped result grid ----------
function gridView({ visible, selectable = true, onSelect, empty = 'Press Generate to list the activities.' }) {
  const st = { rows: [], groups: [], orderBy: false, sort: null, filters: {}, collapsed: new Set(), sel: new Set(), vis: new Set(visible) };
  const CAP = 1500;
  const raw = (c, r) => r[c.key];
  const fmt = (c, v) => (v == null || v === '' ? '' : c.type === 'date' ? String(v).slice(0, 10) : c.type === 'num' ? num(v) : c.type === 'money' ? money(v) : String(v));
  const text = (c, r) => fmt(c, raw(c, r));
  const cols = () => COLS.filter((c) => st.vis.has(c.key));
  const tbody = h('tbody'), tfoot = h('tfoot'), thead = h('thead'), info = h('span'), colMenu = h('div', { class: 'act-colmenu', hidden: true });
  const selAll = h('input', { type: 'checkbox', title: 'Select all' });
  const rowsNow = () => {
    let out = st.rows;
    for (const [k, f] of Object.entries(st.filters)) { if (!f) continue; const c = COLS.find((x) => x.key === k); out = out.filter((r) => text(c, r).toLowerCase().includes(f.toLowerCase())); }
    if (st.orderBy) out = [...out].sort((a, b) => String(a.customer_name).localeCompare(b.customer_name) || String(a.project_name).localeCompare(b.project_name) || String(a.order_number).localeCompare(b.order_number));
    if (st.sort) { const c = COLS.find((x) => x.key === st.sort.key), d = st.sort.dir; out = [...out].sort((a, b) => { const x = raw(c, a) ?? '', y = raw(c, b) ?? ''; return d * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })); }); }
    return out;
  };
  const tree = (rows, keys) => {
    if (!keys.length) return null;
    const [k, ...rest] = keys, f = GROUPS[k][0], m = new Map();
    for (const r of rows) { const v = r[f] || '(none)'; (m.get(v) || m.set(v, []).get(v)).push(r); }
    return [...m.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map(([name, rs]) => ({ k, name, rows: rs, kids: tree(rs, rest) }));
  };
  // flat list of display lines (group header / row / subtotal) for the screen and for export
  const lines = (rows) => {
    const out = [];
    const walk = (nodes, depth, path) => {
      for (const n of nodes) {
        const key = path + '/' + n.k + ':' + n.name;
        out.push({ t: 'g', depth, key, label: `${GROUPS[n.k][1]}: ${n.name}`, count: n.rows.length, qty: n.rows.reduce((s, r) => s + (Number(r.qty) || 0), 0), rows: n.rows });
        if (!st.collapsed.has(key)) { if (n.kids) walk(n.kids, depth + 1, key); else n.rows.forEach((r) => out.push({ t: 'r', r })); out.push({ t: 's', depth, count: n.rows.length, rows: n.rows, label: n.name }); }
      }
    };
    const t = tree(rows, st.groups);
    if (t) walk(t, 0, ''); else rows.forEach((r) => out.push({ t: 'r', r }));
    return out;
  };
  const sums = (c, rows) => (c.total ? (c.type === 'money' ? money : num)(rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0)) : '');
  const cellOf = (c, r) => { if (c.render) return c.render(r); const t = text(c, r); return c.red && t ? h('span', { class: 'act-red-v' }, t) : t; };

  const head = () => {
    const cs = cols();
    thead.replaceChildren(
      h('tr', {}, selectable ? h('th', { style: { width: '34px' } }, selAll) : null, ...cs.map((c) => h('th', { class: c.type === 'num' || c.type === 'money' ? 'num' : '', style: c.w ? { minWidth: c.w + 'px' } : null, onclick: () => { st.sort = st.sort && st.sort.key === c.key ? { key: c.key, dir: -st.sort.dir } : { key: c.key, dir: 1 }; draw(); } },
        h('span', { class: c.red ? 'act-red-v' : '' }, c.label), h('span', { class: 'arr' }, st.sort && st.sort.key === c.key ? (st.sort.dir > 0 ? '▲' : '▼') : '')))),
      h('tr', { class: 'filters' }, selectable ? h('th') : null, ...cs.map((c) => h('th', {}, h('input', { placeholder: 'filter…', value: st.filters[c.key] || '', oninput: (e) => { clearTimeout(c._t); c._t = setTimeout(() => { st.filters[c.key] = e.target.value; draw(false); }, 200); } })))));
  };
  const draw = (rehead = true) => {
    if (rehead) head();
    const cs = cols(), rows = rowsNow(), ls = lines(rows);
    tbody.replaceChildren();
    let shown = 0;
    if (!rows.length) tbody.append(h('tr', {}, h('td', { colspan: cs.length + (selectable ? 1 : 0), class: 'none' }, h('div', { style: { opacity: 0.5, marginBottom: '6px' } }, icon('inbox', 30)), st.rows.length ? 'No activities match the column filters.' : empty)));
    for (const l of ls) {
      if (l.t === 'g') {
        const closed = st.collapsed.has(l.key);
        tbody.append(h('tr', { class: 'act-grp d' + Math.min(l.depth, 2), onclick: () => { closed ? st.collapsed.delete(l.key) : st.collapsed.add(l.key); draw(false); } },
          h('td', { colspan: cs.length + (selectable ? 1 : 0) }, h('span', { class: 'act-caret' }, closed ? '▸' : '▾'), h('b', {}, l.label), h('span', { class: 'muted' }, `  ·  ${l.count} activit${l.count === 1 ? 'y' : 'ies'}  ·  qty ${num(l.qty)}`))));
      } else if (l.t === 's') {
        tbody.append(h('tr', { class: 'act-sub' }, selectable ? h('td') : null, ...cs.map((c, i) => h('td', { class: c.type === 'num' || c.type === 'money' ? 'num' : '' }, i === 0 ? `${l.label} · ${l.count}` : sums(c, l.rows)))));
      } else {
        if (shown >= CAP) continue;
        shown++;
        const r = l.r;
        const cb = selectable ? h('input', { type: 'checkbox', checked: st.sel.has(r.id), onclick: (e) => { e.target.checked ? st.sel.add(r.id) : st.sel.delete(r.id); tr.classList.toggle('sel', e.target.checked); updInfo(rows); onSelect && onSelect(api.selected()); } }) : null;
        const tr = h('tr', { class: st.sel.has(r.id) ? 'sel' : '' }, selectable ? h('td', {}, cb) : null, ...cs.map((c) => h('td', { class: (c.type === 'num' || c.type === 'money' ? 'num ' : '') + (c.cls || ''), title: c.render ? null : text(c, r) }, cellOf(c, r))));
        tbody.append(tr);
      }
    }
    if (rows.length > CAP) tbody.append(h('tr', {}, h('td', { colspan: cs.length + 1, class: 'none' }, `Showing the first ${CAP} activities; narrow the filters or export to see everything.`)));
    tfoot.replaceChildren(rows.length ? h('tr', {}, selectable ? h('td') : null, ...cs.map((c, i) => h('td', { class: c.type === 'num' || c.type === 'money' ? 'num' : '' }, i === 0 ? `Grand total · ${rows.length}` : sums(c, rows)))) : null);
    updInfo(rows);
    selAll.checked = rows.length > 0 && rows.every((r) => st.sel.has(r.id));
  };
  const updInfo = (rows) => { const r = rows || rowsNow(); info.textContent = `${r.length} of ${st.rows.length} activit${st.rows.length === 1 ? 'y' : 'ies'}${st.sel.size ? ` · ${st.sel.size} selected` : ''} · qty ${num(r.reduce((s, x) => s + (Number(x.qty) || 0), 0))}`; };
  selAll.onclick = () => { const rows = rowsNow(); rows.forEach((r) => (selAll.checked ? st.sel.add(r.id) : st.sel.delete(r.id))); draw(false); onSelect && onSelect(api.selected()); };
  const colBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { colMenu.hidden = !colMenu.hidden; } }, icon('sliders'), 'Columns');
  const buildMenu = () => colMenu.replaceChildren(h('div', { class: 'act-colgrid' }, COLS.map((c) => h('label', { class: 'act-chk' }, h('input', { type: 'checkbox', checked: st.vis.has(c.key), onchange: (e) => { e.target.checked ? st.vis.add(c.key) : st.vis.delete(c.key); draw(); } }), c.label))));
  buildMenu();
  const expandBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { st.collapsed.clear(); draw(false); } }, 'Expand all');
  const collapseBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { for (const l of lines(rowsNow())) if (l.t === 'g') st.collapsed.add(l.key); draw(false); } }, 'Collapse all');
  const clearBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { st.filters = {}; st.sort = null; draw(); } }, icon('x'), 'Clear filters');
  const el = h('div', { class: 'dg act-grid' }, h('div', { class: 'dg-bar' }, expandBtn, collapseBtn, h('span', { class: 'grow' }), clearBtn, colBtn), colMenu,
    h('div', { class: 'dg-scroll' }, h('table', {}, thead, tbody, tfoot)), h('div', { class: 'dg-foot' }, info));
  const api = {
    el, setRows(r) { st.rows = r; st.sel = new Set([...st.sel].filter((id) => r.some((x) => x.id === id))); st.collapsed.clear(); draw(); onSelect && onSelect(api.selected()); },
    setGroups(keys, orderBy) { st.groups = keys; st.orderBy = !!orderBy; draw(false); },
    selected: () => st.rows.filter((r) => st.sel.has(r.id)), all: () => st.rows, shown: rowsNow,
    // export matrix: group headers and subtotals included (selection wins over the whole list)
    matrix(selectedOnly) {
      const cs = cols().filter((c) => c.key !== 'report_full_no' || true);
      let rows = rowsNow();
      if (selectedOnly && st.sel.size) rows = rows.filter((r) => st.sel.has(r.id));
      const saved = st.collapsed; st.collapsed = new Set();
      const ls = lines(rows); st.collapsed = saved;
      const out = [];
      for (const l of ls) {
        if (l.t === 'g') out.push([l.label, ...cs.slice(1).map(() => '')]);
        else if (l.t === 's') out.push(cs.map((c, i) => (i === 0 ? `Subtotal ${l.label} · ${l.count}` : sums(c, l.rows))));
        else out.push(cs.map((c) => text(c, l.r)));
      }
      if (rows.length) out.push(cs.map((c, i) => (i === 0 ? `Grand total · ${rows.length}` : sums(c, rows))));
      return { heads: cs.map((c) => c.label), rows: out, count: rows.length };
    },
  };
  draw();
  return api;
}

const rangeChips = (setRange) => h('div', { class: 'row wrap gap-s' }, ...[
  ['Today', () => [today(), today()]], ['This month', () => [today().slice(0, 8) + '01', today()]], ['Last 3 months', () => [addDays(today(), -90), today()]],
  ['This year', () => [today().slice(0, 4) + '-01-01', today().slice(0, 4) + '-12-31']], ['All time', () => ['', '']],
].map(([l, fn]) => h('button', { class: 'btn sm', type: 'button', onclick: () => setRange(...fn()) }, l)));

const dateField = (label, value) => { const i = h('input', { type: 'date', class: 'inp', value }); return { i, el: fld(label, i) }; };

export default async function render(root, args) {
  const mode = args.segs[0] === 'complete' || args.segs[0] === 'completed' ? 'complete' : 'incomplete';
  const opt = await get('/api/activities/options');
  return mode === 'complete' ? complete(root, args, opt) : incomplete(root, args, opt);
}

// =============== Incomplete Activities ===============
async function incomplete(root, args, opt) {
  let kind = LEGACY[args.query.kind] || (opt.incomplete_kinds.some((k) => k.key === args.query.kind) ? args.query.kind : 'perform');
  const from = dateField('From Date', today().slice(0, 4) + '-01-01'), to = dateField('To Date', addDays(today(), 60));
  const rfi = h('input', { class: 'inp', placeholder: 'RFI / WIR no.' });
  const fr = select(opt.field_reports.map((f) => ({ value: f.id, label: f.number })), '', '— none —');
  const cat = select(opt.categories, opt.categories.find((c) => /Geophys/.test(c)) || '', '— any —');
  let allCat = false;
  const ol = select(opt.order_locations), tl = select(opt.test_locations);
  const picker = testPicker(opt.services);
  const grp = { category: true, project: true, location: false, order_location: false };
  let orderBy = false;
  const g = gridView({ visible: VIS_INCOMPLETE });
  const info = h('div', { class: 'act-info' });
  const kpis = h('div', { class: 'grid5 act-kpis' });
  let counts = null;

  const params = () => ({ kind, from: from.i.value, to: to.i.value, rfi: rfi.value.trim(), field_report: fr.value, category: allCat ? '' : cat.value, all_cat: allCat ? '1' : '', order_location: ol.value, test_location: tl.value, services: picker.ids().join(',') });
  const keys = () => ['category', 'project', 'location', 'order_location'].filter((k) => grp[k]);
  const drawKpis = () => kpis.replaceChildren(...opt.incomplete_kinds.map((k) => { const c = counts && counts[k.key]; return h('div', { class: 'card kpi click' + (k.key === kind ? ' on' : ''), style: { '--c': `var(--${{ perform: 'slate', report: 'teal', approve: 'orange', deliver: 'blue', invoice: 'red' }[k.key]})` }, onclick: () => { kind = k.key; drawKpis(); drawRadios(); generate(); }, title: k.label },
    h('div', { class: 'l' }, k.label.replace('Tests/Services require to be ', '').replace('Reports require ', '')), h('div', { class: 'v' }, c ? c.count : '…'), h('div', { class: 's' }, c ? `${money(c.amount)} SAR` : '')); }));
  const radioBox = h('div');
  const drawRadios = () => radioBox.replaceChildren(radios('ia-kind', opt.incomplete_kinds, kind, (k) => { kind = k; drawKpis(); }));
  let last = null;
  const generate = async () => {
    try {
      const d = await get('/api/activities/incomplete' + qs(params()));
      last = d;
      g.setRows(d.rows);
      g.setGroups(keys(), orderBy);
      info.replaceChildren(h('b', {}, d.label), ' · ', `${d.rows.length} activit${d.rows.length === 1 ? 'y' : 'ies'} · qty ${num(d.total_qty)} · ${money(d.total_amount)} SAR`);
      if (kind === 'invoice') info.append(' · ', h('span', { class: 'muted' }, 'the "Reason not invoiced" column explains what is holding each item'));
      counts = await get('/api/activities/counts'); drawKpis();
    } catch (e) { fail(e); }
  };
  const exportXls = () => {
    const m = g.matrix(true);
    if (!m.count) return toast('Nothing to export - press Generate first', 'err');
    downloadXls('incomplete-activities', `Incomplete Activities - ${last ? last.label : ''} (${from.i.value || 'start'} to ${to.i.value || 'today'})`, m.heads, m.rows);
  };
  const exportCsv = () => { const m = g.matrix(true); if (!m.count) return toast('Nothing to export', 'err'); downloadCsv('incomplete-activities', m.heads.map((l, i) => ({ label: l, csv: (r) => r[i] })), m.rows); };
  const showReport = () => window.open('/api/activities/report' + qs({ ...params(), ...Object.fromEntries(Object.entries(grp).map(([k, v]) => [`group_${k}`, v ? '1' : ''])) }), '_blank', 'noopener');

  const grpBox = h('div', { class: 'act-groups' }, check('Group By Category', true, (v) => { grp.category = v; g.setGroups(keys(), orderBy); }), check('Group By Project', true, (v) => { grp.project = v; g.setGroups(keys(), orderBy); }),
    check('Group By Location', false, (v) => { grp.location = v; g.setGroups(keys(), orderBy); }), check('Group By Order Location', false, (v) => { grp.order_location = v; g.setGroups(keys(), orderBy); }),
    check('Order by Customer/Project', false, (v) => { orderBy = v; g.setGroups(keys(), orderBy); }));
  const setRange = (a, b) => { from.i.value = a; to.i.value = b; generate(); };
  drawRadios();
  const panel = card('Filters', h('div', { class: 'act-panel' },
    h('div', { class: 'act-col' }, h('div', { class: 'act-two' }, from.el, to.el), rangeChips(setRange), fld('RFI/WIR', rfi, { red: true }), fld('Field Report', fr),
      fld('Category', h('div', { class: 'col gap-s' }, cat, check('All Categories', false, (v) => { allCat = v; cat.disabled = v; }))), h('div', { class: 'act-two' }, fld('Order Location', ol), fld('Test Location', tl))),
    h('div', { class: 'act-col' }, h('label', { class: 'lb' }, 'Select Tests'), picker.el),
    h('div', { class: 'act-col' }, h('label', { class: 'lb' }, 'Group and order'), grpBox, h('label', { class: 'lb', style: { marginTop: '8px' } }, 'Show'), radioBox),
    h('div', { class: 'act-btns' }, btn('Generate', 'refresh', generate, 'primary'), btn('Export to Excel...', 'download', exportXls), btn('Export CSV', 'download', exportCsv), btn('Show Report...', 'print', showReport))));
  root.append(pageHead({ title: 'Incomplete Activities', sub: 'The backlog at every stage: not yet performed, not reported, awaiting approval, not delivered and not invoiced. Use it to chase delays and at month end to be sure nothing is left un-billed.' }), kpis, panel, info, g.el);
  drawKpis();
  await generate();
}

// =============== Complete Activities (Report Generation) ===============
async function complete(root, args, opt) {
  let kind = opt.complete_kinds.some((k) => k.key === args.query.kind) ? args.query.kind : 'performed';
  const from = dateField('From Date', today().slice(0, 4) + '-01-01'), to = dateField('To Date', today());
  const rfi = h('input', { class: 'inp', placeholder: 'RFI / WIR / client id / report no.' });
  const cat = select(opt.categories, opt.categories.find((c) => /Geophys/.test(c)) || '');
  let allCat = false;
  const cust = select(opt.customers.map((c) => ({ value: c.id, label: c.name })));
  const proj = select(opt.projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` })));
  cust.onchange = () => { const cid = Number(cust.value); proj.replaceChildren(h('option', { value: '' }, '— any —'), ...opt.projects.filter((p) => !cid || p.customer_id === cid).map((p) => h('option', { value: p.id }, `${p.code} · ${p.name}`))); };
  const refo = select(opt.ref_orders), sub = select(opt.subcontractors);
  const picker = testPicker(opt.services);
  const f = { cancelled: false, approved: false };
  const up = tri(), pf = tri();
  const groupSel = h('select', { class: 'inp sm' }, [['', 'No grouping'], ['customer', 'Group by customer'], ['project', 'Group by project'], ['category', 'Group by category']].map(([v, l]) => h('option', { value: v }, l)));
  const info = h('div', { class: 'act-info' });
  const g = gridView({ visible: VIS_COMPLETE, onSelect: () => syncButtons() });
  let last = null;
  const radioBox = h('div');
  const drawRadios = () => radioBox.replaceChildren(radios('ca-kind', opt.complete_kinds, kind, (k) => { kind = k; drawRadios(); }));
  drawRadios();
  const params = () => ({ kind, from: from.i.value, to: to.i.value, rfi: rfi.value.trim(), category: allCat ? '' : cat.value, all_cat: allCat ? '1' : '', customer: cust.value, project: proj.value, ref_order: refo.value, subcontractor: sub.value, services: picker.ids().join(','), include_cancelled: f.cancelled ? '1' : '', only_approved: f.approved ? '1' : '', uploaded: up.value, has_pf: pf.value });
  const bBinder = btn('Download Approved Reports as Binder...', 'archive', () => binder(), 'block'), bUp = btn('Upload New to Authority...', 'upload', () => uploadAuth(), 'block'), bDone = btn('Complete Upload to Authority...', 'check', () => completeAuth(), 'block'), bPf = btn('Mark Pass / Fail...', 'check', () => passFail(), 'block');
  const syncButtons = () => {
    const sel = g.selected(), appr = sel.filter((r) => r.report_status === 'approved'), wait = sel.filter((r) => r.uploaded_status === 'Submitted'), withRep = sel.filter((r) => r.report_id);
    bBinder.disabled = !appr.length; bBinder.title = appr.length ? `${appr.length} approved report(s) of ${sel.length} selected` : 'Select approved reports first';
    bUp.disabled = !appr.length || !can('write'); bDone.disabled = !wait.length || !can('write'); bPf.disabled = !withRep.length || !can('write');
  };
  const generate = async () => {
    try {
      const d = await get('/api/activities/complete' + qs(params()));
      last = d; g.setRows(d.rows); g.setGroups(groupSel.value ? [groupSel.value] : [], false);
      info.replaceChildren(h('b', {}, d.label), ' · ', `${d.rows.length} activit${d.rows.length === 1 ? 'y' : 'ies'} · qty ${num(d.total_qty)} · ${money(d.total_amount)} SAR`);
      syncButtons();
    } catch (e) { fail(e); }
  };
  groupSel.onchange = () => g.setGroups(groupSel.value ? [groupSel.value] : [], false);
  const exportMenu = () => {
    const m = g.matrix(true);
    if (!m.count) return toast('Nothing to export - press Generate Results first', 'err');
    const ttl = `Complete Activities - ${last ? last.label : ''} (${from.i.value || 'start'} to ${to.i.value || 'today'})`;
    modal({ title: 'Export list', size: 'sm', body: h('div', { class: 'col gap-s' }, h('p', { class: 'muted' }, `${m.count} activit${m.count === 1 ? 'y' : 'ies'} will be exported (${g.selected().length ? 'the selected rows' : 'everything listed'}).`)),
      buttons: [{ label: 'CSV', icon: 'download', onClick: () => { downloadCsv('complete-activities', m.heads.map((l, i) => ({ label: l, csv: (r) => r[i] })), m.rows); } }, { label: 'Excel (.xls)', icon: 'download', cls: 'primary', onClick: () => { downloadXls('complete-activities', ttl, m.heads, m.rows); } }] });
  };
  const binder = async () => {
    const appr = g.selected().filter((r) => r.report_status === 'approved');
    if (!appr.length) return;
    const t = await askText('Download approved reports as binder', 'File / binder name (shown on the cover page)', { placeholder: 'Approved reports binder', okLabel: 'Create binder', multiline: false });
    if (t == null) return;
    window.open('/api/activities/binder' + qs({ ids: appr.map((r) => r.report_id).join(','), title: t }), '_blank', 'noopener');
    toast(`Binder with ${appr.length} approved report(s) opened - use Print > Save as PDF`);
  };
  const uploadAuth = () => {
    const appr = g.selected().filter((r) => r.report_status === 'approved');
    const au = select(opt.authorities, '', 'Choose the authority…'), ref = h('input', { class: 'inp', placeholder: 'Authority reference (optional)' }), nt = h('textarea', { class: 'inp', rows: 2, placeholder: 'Notes' });
    modal({ title: 'Upload new to authority', body: h('div', { class: 'col' }, alertBox('info', `${appr.length} approved report(s) will be marked as uploaded. This is logged with your name and the time; no file leaves Alpha.`), fld('Authority', au), fld('Reference', ref), fld('Notes', nt)),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Upload', cls: 'primary', onClick: async ({ msg }) => { if (!au.value) { msg('Choose the authority'); return false; } const r = await post('/api/activities/authority/upload', { report_ids: appr.map((x) => x.report_id), authority: au.value, ref: ref.value, notes: nt.value }); toast(`${r.uploaded} report(s) uploaded (${r.batch})${r.skipped.length ? ` · ${r.skipped.length} skipped` : ''}`); generate(); } }] });
  };
  const completeAuth = () => {
    const wait = g.selected().filter((r) => r.uploaded_status === 'Submitted');
    const st = h('select', { class: 'inp' }, h('option', { value: 'Accepted' }, 'Accepted by the authority'), h('option', { value: 'Rejected' }, 'Rejected / returned')), nt = h('textarea', { class: 'inp', rows: 2, placeholder: 'Notes' });
    modal({ title: 'Complete upload to authority', body: h('div', { class: 'col' }, h('p', { class: 'muted' }, `${wait.length} uploaded report(s) will be closed with the authority's answer.`), fld('Outcome', st), fld('Notes', nt)),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Complete', cls: 'primary', onClick: async () => { const r = await post('/api/activities/authority/complete', { report_ids: wait.map((x) => x.report_id), status: st.value, notes: nt.value }); toast(`${r.completed} upload(s) completed`); generate(); } }] });
  };
  const passFail = () => {
    const rs = g.selected().filter((r) => r.report_id), v = h('select', { class: 'inp' }, ['Pass', 'Fail', ''].map((x) => h('option', { value: x }, x || 'Clear the result')));
    modal({ title: 'Mark pass / fail', size: 'sm', body: h('div', { class: 'col' }, h('p', { class: 'muted' }, `Applies to ${rs.length} report(s).`), fld('Result', v)),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Apply', cls: 'primary', onClick: async () => { await post('/api/activities/passfail', { report_ids: rs.map((x) => x.report_id), value: v.value }); toast('Result saved'); generate(); } }] });
  };
  const rfiReport = () => { if (!rfi.value.trim()) return toast('Type an RFI / WIR / client id first', 'err'); window.open('/api/activities/rfi-report' + qs({ rfi: rfi.value.trim() }), '_blank', 'noopener'); };

  const setRange = (a, b) => { from.i.value = a; to.i.value = b; generate(); };
  const panel = card('Filters', h('div', { class: 'act-panel act-panel-c' },
    h('div', { class: 'act-col' }, h('div', { class: 'act-two' }, from.el, to.el), rangeChips(setRange),
      fld('RFI/WIR/Client Id', h('div', { class: 'row gap-s' }, rfi, h('button', { class: 'btn sm', type: 'button', onclick: rfiReport }, icon('file'), 'RFI Report')), { red: true }),
      fld('Category', h('div', { class: 'col gap-s' }, cat, check('All Categories', false, (v) => { allCat = v; cat.disabled = v; })))),
    h('div', { class: 'act-col' }, fld('Customer', cust), fld('Project', proj), h('div', { class: 'act-two' }, fld('Ref. Order', refo), fld('Subcontractor', sub))),
    h('div', { class: 'act-col' }, h('label', { class: 'lb' }, 'Select Tests'), picker.el,
      h('div', { class: 'act-groups' }, check('Include Cancelled Tests', false, (v) => (f.cancelled = v)), check('Only Approved Reports', false, (v) => (f.approved = v)),
        h('div', { class: 'row gap-s' }, h('span', { class: 'lb' }, 'Uploaded Reports'), up), h('div', { class: 'row gap-s' }, h('span', { class: 'lb' }, 'Has Result Pass or Fail'), pf))),
    h('div', { class: 'act-col act-wide' }, h('label', { class: 'lb' }, 'Search for'), radioBox)));
  const buttons = card(null, h('div', { class: 'act-btncol' }, btn('Generate Results', 'refresh', generate, 'primary block'), btn('Export List...', 'download', exportMenu, 'block'), bBinder, bUp, bDone, bPf, btn('Close', 'x', () => (location.hash = '#/dashboard'), 'danger block')));
  syncButtons();
  root.append(pageHead({ title: 'Complete Activities (Report Generation)', sub: 'What was ordered, performed, reported, approved, delivered and billed in any period. Select approved reports to bundle them into one binder or to log an upload to an authority.' }),
    h('div', { class: 'act-top' }, panel, buttons), info, g.el);
  await generate();
}
