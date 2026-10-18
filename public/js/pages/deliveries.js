import { h, icon, get, post, put, del, api, toast, fail, confirmBox, chip, fdate, fdt, today, modal } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, reroute, empOptions, prefs } from '../state.js';
import { pageHead, btn, card, filesBtn, link, timeline, printBtn, alertBox, kpiCard } from '../ui.js';
import { sendDialog, sendsTable, quickContact } from './invoices.js';

const projectOptions = async () => (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}`, customer_id: p.customer_id, code: p.code, location: p.location }));
const contactOptions = async (pid) => (pid ? (await get('/api/contacts?project_id=' + pid)).map((c) => ({ value: c.id, label: `${c.name}${c.job_title ? ' — ' + c.job_title : ''}`, c })) : []);
const openDoc = (id, auto) => { const w = window.open(`/print/delivery/${id}`, '_blank'); if (auto && w) w.addEventListener('load', () => setTimeout(() => { try { w.print(); } catch (_) {} }, 250)); };

// stage -> label / colour. Spec colours: orange = created, not yet signed; green = signed copy received and approved.
const STAGES = { incomplete: ['Incomplete: no reports', 'red'], draft: ['Created', 'orange'], pdf: ['Receipt PDF created', 'orange'], sent: ['Sent, awaiting signed copy', 'blue'], approved: ['Signed & approved', 'green'] };
const stageChip = (r) => { const [l, c] = STAGES[r.stage] || [r.stage, 'gray']; return h('span', { class: 'chip ' + c }, l); };
const dotEl = (r) => h('span', { class: 'sdot ' + r.dot, title: r.dot === 'green' ? 'Signed copy received and approved' : 'Not signed yet' });

const PERIODS = [['all', '<All>'], ['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['this_year', 'This year'], ['last_30', 'Last 30 days']];
const SHOWS = [['all', '<All>'], ['incomplete', 'Incomplete (no reports)'], ['open', 'Not signed yet (orange)'], ['approved', 'Signed & approved (green)'], ['nopdf', 'Receipt PDF not created'], ['pdf', 'Receipt PDF created'], ['sent', 'Sent to customer'], ['notsent', 'Not sent yet'], ['chase', 'Signed copy overdue']];
const periodTest = (p) => {
  const t = today(), ym = t.slice(0, 7), y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
  const lm = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`, qStart = `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}`;
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  return ({ all: () => true, this_month: (d) => d.slice(0, 7) === ym, last_month: (d) => d.slice(0, 7) === lm, this_quarter: (d) => d.slice(0, 7) >= qStart && d.slice(0, 4) === String(y), this_year: (d) => d.slice(0, 4) === String(y), last_30: (d) => d >= d30 })[p];
};
const showTest = (s, r) => ({ all: true, incomplete: !r.line_count, open: r.status !== 'approved', approved: r.status === 'approved', nopdf: !r.pdf_created, pdf: !!r.pdf_created, sent: !!r.sent_at, notsent: !r.sent_at && r.status !== 'approved', chase: r.status !== 'approved' && !!r.sent_at && r.signed_required !== 0 && r.sent_at.slice(0, 10) <= new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10) })[s];

const COLS = [
  { key: 'dot', label: '', w: 26, nofilter: true, noexport: true, sortValue: (r) => r.dot, render: dotEl, always: true, name: 'Status dot' },
  { key: 'incomplete', label: '!', w: 26, nofilter: true, sortValue: (r) => r.incomplete, render: (r) => (r.line_count ? '' : h('span', { class: 'c2-flag', title: 'Incomplete: no reports have been added to this delivery' }, '!')), always: true, name: 'Incomplete flag' },
  { key: 'pdf_created', label: 'PDF', w: 34, nofilter: true, sortValue: (r) => r.pdf_created, render: (r) => (r.receipt_file_id && r.pdf_created ? h('a', { class: 'c2-pdf', href: '/files/' + r.receipt_file_id, target: '_blank', rel: 'noopener', title: 'Open the receipt PDF' }, icon('file')) : ''), always: true, name: 'PDF icon' },
  { key: 'number', label: 'Delivery no.', cls: 'mono', w: 130, def: 1, render: (r) => h('b', {}, r.number) }, { key: 'delivery_date', label: 'Delivery date', type: 'date', def: 1 }, { key: 'stage', label: 'Status', def: 1, value: (r) => STAGES[r.stage][0], render: stageChip },
  { key: 'department', label: 'Department', def: 1 }, { key: 'prepared_by', label: 'Prepared by', def: 1 }, { key: 'delivered_by_name', label: 'Delivered by', def: 1 }, { key: 'project_code', label: 'P. code', cls: 'mono', def: 1 }, { key: 'project_name', label: 'Project', w: 210, def: 1 },
  { key: 'customer_name', label: 'Customer', w: 190, def: 1 }, { key: 'project_number', label: 'P. number', cls: 'mono', def: 1 }, { key: 'received_by', label: 'Received by', def: 1 }, { key: 'date_received', label: 'Date received', type: 'date', def: 1 },
  { key: 'contact_name', label: 'Contact name', def: 1 }, { key: 'contact_title', label: 'Contact title', def: 1 }, { key: 'line_count', label: 'Items', type: 'num', def: 1 },
  { key: 'method', label: 'Method' }, { key: 'tracking_ref', label: 'Tracking ref.', cls: 'mono' }, { key: 'sent_via', label: 'Sent via' }, { key: 'sent_at', label: 'Sent', value: (r) => fdate(r.sent_at) }, { key: 'signed_received_at', label: 'Signed copy received', value: (r) => fdate(r.signed_received_at) },
];
const cols = () => { let sel; try { sel = JSON.parse(prefs.get('del.cols', 'null')); } catch (_) { sel = null; } return COLS.filter((c) => c.always || (sel ? sel.includes(c.key) : c.def)); };

export default async function render(root, args) {
  if (args.segs[0]) return deliveryWindow(root, args.segs[0] === 'new' ? null : Number(args.segs[0]), args);
  let all = await get('/api/deliveries');
  const f = { period: 'all', year: '', show: 'all' };
  const years = () => [...new Set(all.map((r) => r.delivery_date.slice(0, 4)))].sort().reverse();
  const filtered = () => { const pt = periodTest(f.period); return all.filter((r) => pt(r.delivery_date) && (!f.year || r.delivery_date.slice(0, 4) === f.year) && showTest(f.show, r)); };
  const acts = [];
  const one = () => { const s = g.selected(); if (s.length !== 1) { toast('Select one delivery in the list first (tick its box)', 'err'); return null; } return s[0]; };
  const act = (label, ic, ok, fn, cls = '', tip = '') => { const b = btn(label, ic, async () => { const r = one(); if (!r) return; try { await fn(r); } catch (e) { fail(e); } }, 'sm ' + cls, { disabled: true, title: tip || label }); acts.push({ b, ok }); return b; };
  const reload = async () => { all = await get('/api/deliveries'); count(); g.setRows(filtered()); kpis(); };
  const open = (r) => (location.hash = '#/deliveries/' + r.id);
  const tools = [
    can('write') ? btn('Add', 'plus', () => (location.hash = '#/deliveries/new'), 'primary sm', { 'data-new': 1, title: 'Add a new delivery' }) : null,
    act('Edit', 'edit', () => true, open),
    act('Preview', 'eye', () => true, (r) => openDoc(r.id), '', 'Preview the delivery receipt'),
    act('Print', 'print', () => true, (r) => openDoc(r.id, true)),
    can('write') ? act('Create PDF', 'file', (r) => r.status !== 'approved' && r.line_count > 0, async (r) => { await post(`/api/deliveries/${r.id}/action/pdf`); toast('Receipt PDF created and attached'); await reload(); }, 'orange', 'Create the delivery receipt PDF (stored as an attachment)') : null,
    can('write') ? act('Send', 'send', (r) => r.line_count > 0, async (r) => { const d = await get('/api/deliveries/' + r.id); sendFor(d, reload); }, '', 'Send by e-mail / WhatsApp and log it') : null,
    can('approve_delivery') ? act('Approve', 'check', (r) => r.status !== 'approved' && !!r.pdf_created, (r) => approve(r, reload), 'green', 'Approve: the signed copy was received') : null,
    can('approve_delivery') ? act('Cancel approval', 'undo', (r) => r.status === 'approved', async (r) => { await post(`/api/deliveries/${r.id}/action/unapprove`); toast('Approval cancelled'); await reload(); }) : null,
    can('delete') ? act('Delete', 'trash', (r) => r.status !== 'approved', async (r) => { if (await confirmBox('Delete delivery', `Delete ${r.number}? Its reports become available for delivery again.`, { danger: true, okLabel: 'Delete' })) { await del('/api/deliveries/' + r.id); toast('Deleted'); await reload(); } }, 'danger') : null,
  ];
  const mkGrid = () => {
    acts.forEach(({ b }) => (b.disabled = true));
    const gg = grid({ rows: filtered(), exportName: 'deliveries', pageSize: 50, selectable: true, onOpen: open, columns: cols(), toolbar: tools, onSelect: (s) => { const r = s.length === 1 ? s[0] : null; acts.forEach(({ b, ok }) => (b.disabled = !r || !ok(r))); } });
    gg.reload = reload; return gg;
  };
  let g = mkGrid();
  const box = h('div', {}, g.el);
  const cnt = h('b'), yearSel = h('select', { class: 'inp sm', onchange: (e) => { f.year = e.target.value; g.setRows(filtered()); count(); } });
  const sel = (opts, key) => h('select', { class: 'inp sm', onchange: (e) => { f[key] = e.target.value; g.setRows(filtered()); count(); } }, ...opts.map(([v, l]) => h('option', { value: v }, l)));
  const count = () => { cnt.textContent = `${filtered().length} record${filtered().length === 1 ? '' : 's'}`; yearSel.replaceChildren(h('option', { value: '' }, '<All>'), ...years().map((y) => h('option', { value: y, selected: y === f.year }, y))); };
  const colBtn = btn('Columns', 'sliders', () => {
    const cur = new Set(cols().map((c) => c.key));
    const boxes = COLS.filter((c) => !c.always).map((c) => { const cb = h('input', { type: 'checkbox', checked: cur.has(c.key) }); return [c, cb, h('label', { class: 'row gap-s', style: { padding: '3px 0' } }, cb, c.name || c.label)]; });
    modal({ title: 'Choose the columns shown in the list', size: 'wide', body: h('div', { style: { columns: '2 220px', columnGap: '20px' } }, boxes.map((b) => b[2])),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Reset', onClick: () => { prefs.set('del.cols', 'null'); g = mkGrid(); box.replaceChildren(g.el); } }, { label: 'Apply', cls: 'primary', onClick: () => { prefs.set('del.cols', JSON.stringify(boxes.filter((b) => b[1].checked).map((b) => b[0].key))); g = mkGrid(); box.replaceChildren(g.el); } }] });
  }, 'sm');
  const kp = h('div', { class: 'grid4', style: { marginBottom: '14px' } });
  const kpis = () => kp.replaceChildren(kpiCard('Not signed (orange)', all.filter((r) => r.status !== 'approved').length, 'waiting for the signed copy', 'orange'), kpiCard('Signed & approved', all.filter((r) => r.status === 'approved').length, 'green: evidence on file', 'green'), kpiCard('Incomplete', all.filter((r) => !r.line_count).length, 'no reports added', 'red'), kpiCard('Awaiting signature', all.filter((r) => showTest('chase', r)).length, 'sent more than 7 days ago', 'blue'));
  kpis(); count();
  root.append(pageHead({ title: 'Deliveries', sub: 'Official delivery receipts for approved reports. Create the receipt PDF, get it signed by the customer, attach the signed copy, then approve to record the evidence.' }), kp,
    h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, h('span', { class: 'muted' }, 'Period'), sel(PERIODS, 'period'), h('span', { class: 'muted' }, 'Year'), yearSel, h('span', { class: 'muted' }, 'Show filtered by'), sel(SHOWS, 'show'), h('span', { class: 'grow' }), cnt, colBtn), box);
}

function sendFor(d, done) {
  sendDialog({ table: 'deliveries', id: d.id, number: d.number, email: d.contact_email || (/@/.test(d.sent_to || '') ? d.sent_to : ''), phone: d.contact_mobile || (/^[+\d\s-]{7,}$/.test(d.sent_to || '') ? d.sent_to : ''), subject: `Delivery receipt ${d.number} · ${d.project_name}`,
    text: `Dear ${d.contact_name || 'Sir/Madam'},\n\nPlease find attached the delivery receipt ${d.number} for the following report(s) of project ${d.project_name}. Kindly sign it and send the signed copy back to us.\n\nBest regards,\n${state.me.full_name}`, onDone: done });
}
async function approve(d, done) {
  const full = d.signed_files == null ? await get('/api/deliveries/' + d.id) : d;
  const msg = full.signed_files ? 'The customer-signed copy is attached. Approve the delivery? It turns green.' : 'No signed copy is attached yet. Approve anyway? (Scan the signed receipt into the delivery files first, as evidence.)';
  if (await confirmBox('Approve delivery', msg, { okLabel: full.signed_files ? 'Approve' : 'Approve anyway' })) { await post(`/api/deliveries/${d.id}/action/approve`); toast('Delivery approved'); done(); }
}

// ---------- pick the approved, undelivered reports ----------
async function pickReports(d, done) {
  let cands = await get(`/api/deliveries/${d.id}/candidates`);
  const sel = new Set(), flt = {};
  const box = h('div', { style: { overflow: 'auto', maxHeight: '50vh' } }), info = h('span', { class: 'muted' });
  const C = [['order_number', 'Order #', (r) => r.order_number], ['number', 'Report #', (r) => r.number], ['report_date', 'Report date', (r) => fdate(r.report_date)], ['description', 'Report / service description', (r) => r.description || r.title], ['invoice_no', 'Invoice no.', (r) => r.invoice_no || '']];
  const shown = () => cands.filter((r) => C.every(([k, , fn]) => !flt[k] || String(fn(r)).toLowerCase().includes(flt[k].toLowerCase())));
  const draw = () => {
    const list = shown();
    box.replaceChildren(h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, h('th', {}, h('input', { type: 'checkbox', onchange: (e) => { list.forEach((r) => (e.target.checked ? sel.add(r.id) : sel.delete(r.id))); draw(); } })), C.map(([, l]) => h('th', {}, l))),
      h('tr', {}, h('th'), C.map(([k]) => h('th', {}, h('input', { value: flt[k] || '', placeholder: 'filter…', onkeydown: (e) => e.stopPropagation(), oninput: (e) => { flt[k] = e.target.value; clearTimeout(draw.t); draw.t = setTimeout(draw, 200); } }))))),
      h('tbody', {}, list.map((r) => h('tr', { onclick: (e) => { if (e.target.tagName === 'INPUT') return; sel.has(r.id) ? sel.delete(r.id) : sel.add(r.id); draw(); } }, h('td', {}, h('input', { type: 'checkbox', checked: sel.has(r.id), onchange: (e) => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); info.textContent = `${sel.size} selected`; } })), C.map(([k, , fn]) => h('td', { class: k === 'order_number' || k === 'number' ? 'mono' : '', style: k === 'order_number' || k === 'number' ? { whiteSpace: 'nowrap' } : null }, fn(r))))))));
    if (!list.length) box.append(h('div', { class: 'empty' }, cands.length ? 'No reports match the filters.' : 'There are no approved, undelivered reports for this project. Reports must be fully approved before they can be delivered.'));
    info.textContent = `${list.length} of ${cands.length} shown · ${sel.size} selected`;
  };
  const add = async (close) => { if (!sel.size) throw new Error('Select at least one report'); await post(`/api/deliveries/${d.id}/items`, { report_ids: [...sel] }); toast(`${sel.size} report(s) added`); done(); if (!close) { cands = await get(`/api/deliveries/${d.id}/candidates`); sel.clear(); draw(); } return close; };
  modal({ title: `Approved reports ready to deliver · ${d.number}`, size: 'xl', body: h('div', {}, h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, h('span', { class: 'muted' }, 'Completed, approved reports of this project that are not delivered yet.'), h('span', { class: 'grow' }), info,
    btn('Select all', null, () => { cands.forEach((r) => sel.add(r.id)); draw(); }, 'sm'), btn('Unselect all', null, () => { sel.clear(); draw(); }, 'sm'), btn('Clear filters', 'x', () => { Object.keys(flt).forEach((k) => delete flt[k]); draw(); }, 'sm')), box),
    buttons: [{ label: 'Close', onClick: () => {} }, { label: 'Add lines', onClick: async () => { await add(false); return false; } }, { label: 'Add lines & close', cls: 'primary', onClick: () => add(true) }] });
  draw();
}

// ---------- Delivery window ----------
async function deliveryWindow(root, id, args) {
  const [FL, projects, d0] = await Promise.all([get('/api/finance/lookups'), projectOptions(), id ? get('/api/deliveries/' + id) : null]);
  let d = d0;
  const isNew = !d;
  const approved = !!d && d.status === 'approved';
  const wantWrite = can('write');
  const projById = Object.fromEntries(projects.map((p) => [p.value, p]));
  const info = (p) => ({ _cust: p?.label?.split(' — ').pop() || '', _pcode: p?.code || '', _ploc: p?.location || '' });
  const values = d ? { ...d, _number: d.number, _cust: d.customer_name, _pcode: d.project_code, _pnum: d.project_number, _ploc: d.project_location, _title: d.contact_title, _prepared: d.prepared_by }
    : { _number: '(assigned on save)', delivery_date: today(), department: 'Geophysical', method: 'By hand', signed_required: true, _prepared: state.me.username, ...info(null) };
  const fields = [
    { type: 'tab', label: 'Delivery Header' },
    { type: 'section', label: 'Delivery information' },
    { key: '_number', label: 'Delivery #', readonly: true }, { key: 'delivery_date', label: 'Delivery date', type: 'date', required: true }, { key: 'department', label: 'Department', type: 'select', options: FL.departments.map((x) => x.name), allowEmpty: false, required: true },
    { key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4, readonly: !isNew, onChange: (pid) => { if (isNew) onProject(pid); } }, { key: '_prepared', label: 'Prepared by', readonly: true },
    { type: 'section', label: 'Customer and project (read-only)' },
    { key: '_cust', label: 'Customer', readonly: true }, { key: '_pcode', label: 'Project code', readonly: true }, { key: '_pnum', label: 'Project number', readonly: true }, { key: '_ploc', label: 'Project location', readonly: true, span: 3 },
    { type: 'section', label: 'Hand-over' },
    { key: 'contact_id', label: 'Contact (from the project contacts)', type: 'combo', options: [], span: 3, onChange: (cid, api) => { const c = (api._contacts || []).find((o) => String(o.value) === String(cid)); api.set('_title', c?.c?.job_title || ''); if (c && c.c && isNew && !api.ctl.received_by.get()) api.set('received_by', c.c.name); if (c?.c) api.set('sent_to', c.c.email || c.c.mobile || api.ctl.sent_to.get()); } }, { key: '_title', label: 'Contact title', readonly: true },
    { key: 'delivered_by', label: 'Delivered by', type: 'combo', options: empOptions(), span: 3 }, { key: 'received_by', label: 'Received by (name, with the channel)', hint: 'e.g. "eng.sami by email". Printed on the receipt for signature', span: 3 }, { key: 'date_received', label: 'Date received', type: 'date' },
    { type: 'tab', label: 'Delivery Lines' },
    { type: 'tab', label: 'Additional Information' },
    { type: 'section', label: 'Delivery method' },
    { key: 'method', label: 'Delivery method', type: 'select', options: FL.delivery_methods, allowEmpty: false, required: true }, { key: 'tracking_ref', label: 'Tracking / courier reference' }, { key: 'sent_to', label: 'Send to (e-mail / WhatsApp / address)' },
    { type: 'section', label: 'Signed copy tracking' },
    { key: 'signed_required', label: 'A signed copy is required', type: 'checkbox' }, { key: 'signed_due', label: 'Signed copy due by', type: 'date' },
    { type: 'section', label: 'Remarks' },
    { key: 'remarks', label: 'Remarks (printed in the delivery file)', type: 'textarea', span: 6, rows: 2 }, { key: 'delivery_notes', label: 'Internal notes', type: 'textarea', span: 6, rows: 2 },
  ];
  const f = form(fields, values);
  const onProject = async (pid) => {
    const p = projById[pid]; if (!p) return;
    const opts = await contactOptions(pid); f._contacts = opts; f.ctl.contact_id.setOptions(opts);
    const c = await get('/api/customers/' + p.customer_id);
    f.set('_cust', c.name); f.set('_pcode', p.code || ''); f.set('_ploc', p.location || '');
    const pr = (await get('/api/projects/' + pid).catch(() => null)); if (pr) f.set('_pnum', pr.pi_number || pr.internal_ref || pr.customer_ref || '');
    if (opts[0]) { f.set('contact_id', opts[0].value); f.set('_title', opts[0].c.job_title || ''); f.set('received_by', opts[0].c.name); f.set('sent_to', opts[0].c.email || opts[0].c.mobile || ''); }
  };
  f._contacts = [];
  if (d) { f._contacts = await contactOptions(d.project_id); f.ctl.contact_id.setOptions(f._contacts); f.set('contact_id', d.contact_id); f.set('_title', d.contact_title || ''); f.set('signed_required', d.signed_required !== 0); }
  else if (args.query.project) { f.set('project_id', Number(args.query.project)); await onProject(Number(args.query.project)); }
  if (!isNew) f.ctl.project_id.el.querySelector('input').disabled = true;
  if (!approved && wantWrite) quickContact(f, () => f.ctl.project_id.get() || d?.project_id, projById, (cid) => { const c = (f._contacts || []).find((o) => String(o.value) === String(cid)); f.set('_title', c?.c?.job_title || ''); if (c?.c && !f.ctl.received_by.get()) f.set('received_by', c.c.name); });
  if (approved || !wantWrite) [0, 2].forEach((i) => f.panes[i].el.querySelectorAll('input,select,textarea').forEach((el) => { el.disabled = true; }));

  // ----- lines -----
  const linesBox = h('div', { style: { gridColumn: '1 / -1' } });
  f.panes[1].el.append(linesBox);
  const lsel = new Set();
  const refresh = async () => { d = await get('/api/deliveries/' + id); drawAside(); drawLines(); drawExtra(); };
  function drawLines() {
    linesBox.replaceChildren();
    if (isNew) { linesBox.append(alertBox('info', 'Save the delivery header first (Save), then add the reports being delivered.')); return; }
    const editable = !approved && wantWrite;
    if (editable) linesBox.append(h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, btn('Add reports', 'plus', () => pickReports(d, refresh), 'primary sm', { title: 'Pick approved reports that have not been delivered yet' }),
      btn('Remove', 'x', async () => { const s = d.lines.filter((l) => lsel.has(l.id)); if (!s.length) return toast('Tick the lines to remove', 'err'); try { for (const l of s) await del(`/api/deliveries/${id}/lines/${l.id}`); lsel.clear(); await refresh(); } catch (e) { fail(e); } }, 'sm danger')));
    if (!d.lines.length) { linesBox.append(h('div', { class: 'empty' }, 'No reports on this delivery yet (shown with a "!" in the list). Use "Add reports".')); return; }
    const all = h('input', { type: 'checkbox', onchange: (e) => { d.lines.forEach((l) => (e.target.checked ? lsel.add(l.id) : lsel.delete(l.id))); drawLines(); } });
    linesBox.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, editable ? h('th', {}, all) : null, ['Report no.', 'Report date', 'Order #', 'Service / test description', 'Invoice no.', 'Invoice date'].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.lines.map((l) => h('tr', {}, editable ? h('td', {}, h('input', { type: 'checkbox', checked: lsel.has(l.id), onchange: (e) => { e.target.checked ? lsel.add(l.id) : lsel.delete(l.id); } })) : null, h('td', { class: 'mono' }, link('#/reports/' + l.report_id, l.number)), h('td', {}, fdate(l.report_date)), h('td', { class: 'mono' }, l.order_number), h('td', {}, l.description || l.title), h('td', { class: 'mono' }, l.invoice_no || ''), h('td', {}, fdate(l.invoice_date))))))));
  }

  // ----- additional information extras: signed copy, documents, send log -----
  const extra = h('div', { style: { gridColumn: '1 / -1', display: 'grid', gap: '14px' } });
  f.panes[2].el.append(extra);
  async function uploadSigned(files) {
    if (!files.length) return;
    const fd = new FormData(); fd.append('entity', 'delivery'); fd.append('entity_id', id); fd.append('category', 'Signed copy');
    for (const x of files) fd.append('file', x, x.name);
    try { await api('POST', '/api/files', fd, true); toast('Signed copy attached'); await refresh(); } catch (e) { fail(e); }
  }
  function drawExtra() {
    if (isNew) { extra.replaceChildren(); return; }
    const signed = d.files.filter((x) => x.category === 'Signed copy'), picker = h('input', { type: 'file', class: 'hidden', accept: '.pdf,image/*', multiple: true, onchange: () => { uploadSigned([...picker.files]); picker.value = ''; } });
    extra.replaceChildren(
      card('Signed copy tracking', h('div', { class: 'col', style: { gap: '8px' } },
        h('div', { class: 'row wrap gap-s' }, signed.length ? h('span', { class: 'chip green' }, `Signed copy on file (${signed.length})`) : h('span', { class: 'chip orange' }, d.signed_required === 0 ? 'Signed copy not required' : 'Signed copy not received'), d.sent_at ? h('span', { class: 'chip blue' }, `Sent via ${d.sent_via} · ${fdt(d.sent_at)}`) : h('span', { class: 'chip gray' }, 'Not sent yet'), d.signed_received_at ? h('span', { class: 'chip green' }, `Received & approved ${fdt(d.signed_received_at)}`) : null),
        signed.length ? h('table', { class: 'qtable' }, h('tbody', {}, signed.map((x) => h('tr', {}, h('td', {}, h('a', { href: '/files/' + x.id, target: '_blank', rel: 'noopener' }, x.name)), h('td', {}, x.uploaded_by), h('td', {}, fdt(x.uploaded_at)))))) : null,
        wantWrite ? h('div', { class: 'row gap-s' }, picker, btn('Attach signed copy', 'upload', () => picker.click(), 'sm primary'), h('small', { class: 'muted' }, 'Scan the receipt the customer signed and attach it here, then approve the delivery.')) : null)),
      card('Documents', h('div', { class: 'col', style: { gap: '8px' } }, d.files.filter((x) => x.category !== 'Signed copy').length ? h('table', { class: 'qtable' }, h('tbody', {}, d.files.filter((x) => x.category !== 'Signed copy').map((x) => h('tr', {}, h('td', {}, h('a', { href: '/files/' + x.id, target: '_blank', rel: 'noopener' }, x.name)), h('td', {}, x.category), h('td', {}, fdt(x.uploaded_at)))))) : h('div', { class: 'muted' }, 'No documents yet. "Create PDF" stores the receipt here.'), h('div', {}, filesBtn('delivery', id, d.number, 'Manage files', refresh)))),
      card('Sent log', sendsTable(d.sends)));
  }

  // ----- aside -----
  const aside = h('div', { class: 'col', style: { gap: '14px' } });
  function drawAside() {
    if (isNew) { aside.replaceChildren(card('Delivery stages', h('div', { class: 'muted' }, 'Save the header, add approved reports, create the receipt PDF, send it, attach the signed copy and approve.'))); return; }
    aside.replaceChildren(
      card('Delivery stages', timeline([{ label: 'Delivery created', who: d.created_by, when: d.created_at, state: 'done' }, { label: 'Reports added', who: d.line_count ? `${d.line_count} report(s)` : '', state: d.line_count ? 'done' : 'cur', hint: 'Add the approved reports' }, { label: 'Receipt PDF created', who: d.pdf_created ? d.receipt_created_by || 'Ready' : '', when: d.pdf_created ? d.receipt_created_at : null, state: d.pdf_created ? 'done' : d.line_count ? 'cur' : '' },
        { label: 'Sent to the customer', who: d.sent_at ? `${d.sent_via}${d.sent_to ? ' · ' + d.sent_to : ''}` : '', when: d.sent_at, state: d.sent_at ? 'done' : d.pdf_created ? 'cur' : '', hint: 'E-mail, WhatsApp, courier or by hand' }, { label: 'Signed copy received & approved', who: d.approved_by, when: d.approved_at, state: approved ? 'done' : d.pdf_created ? 'cur' : '' }])),
      h('div', { class: 'panel-kv' }, h('h5', {}, 'Summary'), h('dl', {}, [['Reports', d.line_count], ['Method', d.method], ['Tracking', d.tracking_ref || '—'], ['Signed copies', d.signed_files], ['Date received', fdate(d.date_received) || '—']].flatMap(([k, val]) => [h('dt', {}, k), h('dd', {}, String(val))]))));
  }

  // ----- save / actions -----
  const save = async (close) => {
    const v = f.get();
    if (isNew) { const r = await post('/api/deliveries', v); toast('Delivery created. Add the reports next.'); location.hash = `#/deliveries/${r.id}?tab=lines`; return; }
    await put('/api/deliveries/' + id, v); toast('Saved');
    if (close) location.hash = '#/deliveries'; else await refresh();
  };
  const run = (p, msg) => async () => { try { await post(`/api/deliveries/${id}/${p}`); toast(msg); reroute(); } catch (e) { fail(e); } };
  const act = [];
  if (!isNew) {
    if (!approved && wantWrite) act.push(btn(d.pdf_created ? 'Re-create receipt PDF' : 'Create PDF', 'file', run('action/pdf', 'Receipt PDF created and attached'), d.pdf_created ? '' : 'orange', { title: 'Create the delivery receipt PDF and store it as an attachment' }));
    if (d.pdf_created) act.push(h('a', { class: 'btn', href: '/files/' + d.receipt_file_id, target: '_blank', rel: 'noopener' }, icon('download'), 'Receipt PDF'));
    act.push(printBtn('delivery', id, 'Preview / print'));
    if (wantWrite && d.line_count) act.push(btn('Send', 'send', () => sendFor(d, reroute)));
    if (!approved && d.pdf_created && can('approve_delivery')) act.push(btn('Approve (signed copy received)', 'check', () => approve(d, reroute).catch(fail), 'green'));
    if (approved && can('approve_delivery')) act.push(btn('Cancel approval', 'undo', run('action/unapprove', 'Approval cancelled')));
    if (!approved && can('delete')) act.push(btn('Delete', 'trash', async () => { if (await confirmBox('Delete delivery', `Delete ${d.number}? Its reports become available for delivery again.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/deliveries/' + id); toast('Deleted'); location.hash = '#/deliveries'; } catch (e) { fail(e); } } }, 'danger'));
  }
  root.append(pageHead({ crumbs: [{ label: 'Deliveries', href: '#/deliveries' }, { label: isNew ? 'New delivery' : d.number }], title: isNew ? 'New delivery' : d.number,
    chips: isNew ? [] : [h('span', { class: 'row gap-s' }, dotEl(d)), stageChip(d), d.line_count ? null : h('span', { class: 'chip red' }, '! incomplete')], sub: isNew ? 'Fill the header, save, then add the approved reports being delivered.' : h('span', {}, link('#/projects/' + d.project_id, d.project_name), ' · ', d.customer_name) }));
  if (act.length) root.append(h('div', { class: 'row wrap gap-s', style: { marginBottom: '14px' } }, ...act));
  if (!isNew) {
    if (!d.line_count) root.append(alertBox('warn', 'This delivery has no reports yet. Add the approved reports being delivered.'));
    else if (!d.pdf_created) root.append(alertBox('warn', 'Create the receipt PDF, print it and ask the customer to sign. You can also send it by e-mail or WhatsApp and have them sign and return it.'));
    else if (!approved) root.append(alertBox('info', 'Waiting for the customer-signed copy. Attach the scan under Additional Information, then approve.'));
  }
  const bottom = h('div', { class: 'row wrap gap-s', style: { marginTop: '14px', justifyContent: 'flex-end' } },
    btn('Close', 'x', () => (location.hash = '#/deliveries'), 'ghost'), !approved && wantWrite ? btn('Save & close', 'check', async () => { try { await save(true); } catch (e) { fail(e); } }) : null, !approved && wantWrite ? btn('Save', 'check', async () => { try { await save(false); } catch (e) { fail(e); } }, 'primary') : null);
  root.append(h('div', { class: 'split' }, h('div', { style: { minWidth: 0 } }, card(null, f.el), bottom), aside));
  drawAside(); drawLines(); drawExtra();
  const tabIdx = { header: 0, lines: 1, additional: 2 }[args.query.tab] ?? 0;
  if (tabIdx && !(isNew && tabIdx === 1)) f.showPane(tabIdx);
}
