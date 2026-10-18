// Orders: master/detail list (orders left, services of the selected order right) and the order window (tabbed order page).
import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, fdate, today, addDays, modal } from '../util.js';
import { grid } from '../grid.js';
import { can, reroute, prefs } from '../state.js';
import { pageHead, btn, filesBtn, link, alertBox, printBtn } from '../ui.js';
import { openFiles } from '../files.js';
import { openActivity } from './activity.js';
import { openDocViewer, repChip, passChip, popMenu } from './docviewer.js';
import { openAddService, openEditService, openSetSchedule, openSetPerformed, serviceActionItems } from './order-service.js';
import { buildHeader, teamTab, planTab, boreholesTab, drillingTab, contactsTab, packagerTab } from './order-window.js';

const lazyProjects = async () => (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}`, code: p.code, name: p.name }));

// ---------- add order ----------
export async function openNewOrder(lab, onDone) {
  const hdr = await buildHeader({ projects: await lazyProjects() });
  const m = modal({
    title: 'Add new order', size: 'xl', body: hdr.el,
    buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Save & open', cls: 'primary', onClick: async () => { const v = hdr.get(); const r = await post('/api/orders', v); toast('Order created: add the services from the confirmation'); if (onDone) onDone(r.id); else location.hash = '#/orders/' + r.id; } }],
  });
  if (lab) { const sel = hdr.el.querySelector('select'); if (sel) sel.value = 'Materials Testing'; }
  return m;
}

// ---------- period / filters ----------
const PERIODS = [['', '<All>'], ['week', 'This week'], ['month', 'This month'], ['last_month', 'Last month'], ['quarter', 'This quarter'], ['year', 'This year'], ['d30', 'Last 30 days'], ['d90', 'Last 90 days']];
function inPeriod(p, date) {
  if (!p || !date) return true;
  const t = today(), y = t.slice(0, 4), m = t.slice(0, 7);
  const d = String(date).slice(0, 10);
  if (p === 'month') return d.slice(0, 7) === m;
  if (p === 'last_month') { const lm = new Date(Date.UTC(+y, +t.slice(5, 7) - 2, 1)).toISOString().slice(0, 7); return d.slice(0, 7) === lm; }
  if (p === 'year') return d.slice(0, 4) === y;
  if (p === 'quarter') { const q = Math.floor((+t.slice(5, 7) - 1) / 3); const a = String(q * 3 + 1).padStart(2, '0'), b = String(q * 3 + 3).padStart(2, '0'); return d.slice(0, 4) === y && d.slice(5, 7) >= a && d.slice(5, 7) <= b; }
  if (p === 'week') { const dt = new Date(t + 'T00:00:00Z'); const dow = (dt.getUTCDay() + 6) % 7; return d >= addDays(t, -dow) && d <= addDays(t, 6 - dow); }
  if (p === 'd30') return d >= addDays(t, -30) && d <= t;
  if (p === 'd90') return d >= addDays(t, -90) && d <= t;
  return true;
}
const ADV_FIELDS = [['number', 'Order no.'], ['project_code', 'Project code'], ['project_name', 'Project name'], ['customer_name', 'Customer name'], ['rfi_wir', 'RFI/WIR'], ['internal_no', 'Order int. #'], ['category', 'Category'], ['order_date', 'Order date'], ['item_count', 'Services'], ['report_count', 'Reports'], ['value', 'Value'], ['created_by', 'Created by']];
const ADV_OPS = [['contains', 'contains'], ['equals', 'equals'], ['starts', 'starts with'], ['not', 'does not contain'], ['gt', 'is greater than'], ['lt', 'is less than'], ['empty', 'is empty']];
function advMatch(r, f) {
  const v = r[f.field], s = String(v ?? '').toLowerCase(), t = String(f.value ?? '').toLowerCase();
  const numeric = Number.isFinite(Number(v)) && v !== '' && v != null && Number.isFinite(Number(f.value)) && f.value !== '';
  switch (f.op) {
    case 'contains': return s.includes(t); case 'equals': return s === t; case 'starts': return s.startsWith(t); case 'not': return !s.includes(t); case 'empty': return s === '';
    case 'gt': return numeric ? Number(v) > Number(f.value) : s > t;
    case 'lt': return numeric ? Number(v) < Number(f.value) : s < t;
    default: return true;
  }
}
function openDetailedSearch(current, apply) {
  const rows = [];
  const box = h('div', { class: 'col gap-s' });
  const add = (f = {}) => {
    const field = h('select', { class: 'inp sm' }, ...ADV_FIELDS.map(([k, l]) => h('option', { value: k, selected: k === f.field }, l))), op = h('select', { class: 'inp sm' }, ...ADV_OPS.map(([k, l]) => h('option', { value: k, selected: k === (f.op || 'contains') }, l)));
    const val = h('input', { class: 'inp sm', value: f.value || '', placeholder: 'Value' });
    const row = { field, op, val };
    row.el = h('div', { class: 'row gap-s c1-advrow' }, field, op, val, btn('', 'x', () => { rows.splice(rows.indexOf(row), 1); row.el.remove(); }, 'sm ghost danger', { title: 'Remove condition' }));
    rows.push(row); box.append(row.el);
  };
  (current.length ? current : [{}]).forEach(add);
  modal({ title: 'Detailed search', size: 'wide', body: h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, 'All conditions must match. Search by order number, project code, project name, customer name or anything else on the order.'), box, btn('Add condition', 'plus', () => add(), 'sm', { style: { marginTop: '10px' } })),
    buttons: [{ label: 'Clear', onClick: () => apply([]) }, { label: 'Cancel', onClick: () => {} }, { label: 'Apply', cls: 'primary', onClick: () => apply(rows.map((r) => ({ field: r.field.value, op: r.op.value, value: r.val.value })).filter((f) => f.op === 'empty' || f.value !== '')) }] });
}

// ---------- the list page ----------
async function listPage(root, args) {
  const lab = args.query.cat === 'lab';
  const st = { cat: lab ? 'Materials Testing' : 'geo', period: '', year: '', adv: [], sel: null };
  let orders = await get('/api/orders'), lines = [];
  const cats = (await get('/api/orders-meta')).categories;
  const years = () => [...new Set(orders.map((o) => String(o.order_date).slice(0, 4)))].sort().reverse();
  const visibleOrders = () => orders.filter((o) => (st.cat === 'geo' ? o.category !== 'Materials Testing' : !st.cat || o.category === st.cat) && inPeriod(st.period, o.order_date) && (!st.year || String(o.order_date).slice(0, 4) === st.year) && st.adv.every((f) => advMatch(o, f)));
  const cur = () => orders.find((o) => o.id === st.sel);

  // --- filter bar ---
  const catSel = h('select', { class: 'inp sm', 'aria-label': 'Category' }, h('option', { value: 'geo' }, 'Geotechnical (all)'), h('option', { value: '' }, '<All>'), ...cats.map((c) => h('option', { value: c }, c)));
  catSel.value = st.cat;
  const perSel = h('select', { class: 'inp sm', 'aria-label': 'Period' }, ...PERIODS.map(([v, l]) => h('option', { value: v }, l)));
  const yearSel = h('select', { class: 'inp sm', 'aria-label': 'Year' }, h('option', { value: '' }, '<All>'), ...years().map((y) => h('option', { value: y }, y)));
  const advBtn = btn('Detailed search', 'sliders', () => openDetailedSearch(st.adv, (f) => { st.adv = f; refresh(); }), 'sm');
  const advChips = h('span', { class: 'row wrap gap-s' });
  const fbar = h('div', { class: 'c1-filterbar' }, h('label', {}, 'Category', catSel), h('label', {}, 'Period', perSel), h('label', {}, 'Year', yearSel), advBtn, advChips);
  const drawChips = () => advChips.replaceChildren(...st.adv.map((f, i) => h('span', { class: 'c1-fchip' }, `${(ADV_FIELDS.find((x) => x[0] === f.field) || [])[1]} ${(ADV_OPS.find((x) => x[0] === f.op) || [])[1]} ${f.value}`, h('button', { 'aria-label': 'Remove', onclick: () => { st.adv.splice(i, 1); refresh(); } }, '×'))));
  catSel.onchange = () => { st.cat = catSel.value; refresh(); }; perSel.onchange = () => { st.period = perSel.value; refresh(); }; yearSel.onchange = () => { st.year = yearSel.value; refresh(); };

  // --- orders grid (left) ---
  const og = grid({
    rows: visibleOrders(), pageSize: 25, exportName: 'orders', printTitle: 'Orders', rowClass: (r) => (r.id === st.sel ? 'c1-cur' : ''), onOpen: (r) => select(r.id),
    columns: [
      { key: 'number', label: 'Order no.', cls: 'mono', w: 130, render: (r) => h('a', { href: '#/orders/' + r.id, title: 'Open the order window' }, h('b', {}, r.number)) },
      { key: 'rfi_wir', label: 'RFI/WIR', cls: 'c1-redh' }, { key: 'internal_no', label: 'Order int. #' }, { key: 'order_date', label: 'Order date', type: 'date' },
      { key: 'track', label: 'Track', type: 'bool', value: (r) => !!r.track, render: (r) => h('input', { type: 'checkbox', checked: !!r.track, disabled: !can('write'), 'aria-label': 'Track', onclick: (e) => e.stopPropagation(), onchange: async (e) => { try { await put('/api/orders/' + r.id, { track: e.target.checked }); r.track = e.target.checked ? 1 : 0; } catch (er) { fail(er); e.target.checked = !!r.track; } } }) },
      { key: 'project_code', label: 'Project code', cls: 'mono' }, { key: 'project_name', label: 'Project name', w: 200 }, { key: 'customer_name', label: 'Customer', w: 170 }, { key: 'category', label: 'Category' },
      { key: 'item_count', label: 'Services', type: 'num' }, { key: 'done_count', label: 'Done', type: 'num' }, { key: 'report_count', label: 'Reports', type: 'num' }, { key: 'value', label: 'Value (SAR)', type: 'money' },
    ],
    toolbar: [can('write') ? btn('Add order', 'plus', () => openNewOrder(lab, async (id) => { orders = await get('/api/orders'); st.sel = id; refresh(); }), 'primary sm', { 'data-new': 1 }) : null,
      btn('Open', 'layers', () => (st.sel ? (location.hash = '#/orders/' + st.sel) : toast('Select an order first', 'err')), 'sm', { title: 'Open the order window (all tabs)' }),
      btn('', 'print', () => (st.sel ? window.open('/print/order/' + st.sel, '_blank') : toast('Select an order first', 'err')), 'sm', { title: 'Print the order sheet' }),
      btn('', 'trash', async () => { const o = cur(); if (!o) return toast('Select an order first', 'err'); if (!can('delete')) return toast('Your role cannot delete orders', 'err'); if (await confirmBox('Delete order', `Delete ${o.number}? Only orders without services can be deleted.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/orders/' + o.id); toast('Order deleted'); st.sel = null; orders = await get('/api/orders'); refresh(); } catch (e) { fail(e); } } }, 'sm ghost danger', { title: 'Delete order' })],
  });
  og.reload = async () => { orders = await get('/api/orders'); refresh(); };

  // --- order files pane ---
  const filesPane = h('div', { class: 'c1-files' });
  const loadFiles = async () => {
    const o = cur();
    if (!o) { filesPane.replaceChildren(h('span', { class: 'muted' }, 'Select an order to see its files.')); return; }
    const fs = await get(`/api/files?entity=order&entity_id=${o.id}`);
    filesPane.replaceChildren(h('div', { class: 'row', style: { marginBottom: '6px' } }, h('b', {}, `Attachments for order ${o.number}`), h('span', { class: 'muted' }, `(${fs.length})`), h('span', { class: 'grow' }), btn('File manager', 'clipx', () => openFiles('order', o.id, o.number, loadFiles), 'sm')),
      fs.length ? h('div', { class: 'c1-tiles' }, fs.slice(0, 12).map((f) => h('a', { class: 'c1-tile', href: `/files/${f.id}`, target: '_blank', rel: 'noopener', title: `${f.name} · ${f.uploaded_by} ${fdate(f.uploaded_at)}` }, h('span', { class: 'ext' }, (f.name.split('.').pop() || 'file').slice(0, 4).toUpperCase()), h('span', { class: 'nm' }, f.name)))) : h('span', { class: 'muted' }, 'No files yet. Archive the communication, drawings and site files here.'));
  };

  // --- services grid (right) ---
  const COLS = [
    { key: 'report_no', label: 'Report no.', def: 1, cls: 'mono', w: 120, render: (r) => h('span', { class: r.report_id ? 'c1-hasrep' : 'c1-norep', title: r.report_id ? 'Report created' : 'No report yet' }, r.report_no) },
    { key: 'report_label', label: 'Report status', def: 1, w: 130, render: (r) => repChip(r) || '', value: (r) => r.report_label || '' }, { key: 'report_date', label: 'Date reported', def: 1, type: 'date' }, { key: 'pass_fail', label: 'Pass/Fail', def: 1, render: (r) => passChip(r.pass_fail) || '' },
    { key: 'expected_report', label: 'Expected', def: 1, type: 'date' }, { key: 'service_code', label: 'Service id', def: 1, cls: 'mono' }, { key: 'description', label: 'Service description', def: 1, w: 240, render: (r) => h('b', {}, r.description) },
    { key: 'quantity', label: 'Qty', def: 1, type: 'num', render: (r) => qtyInput(r) }, { key: 'sched_start', label: 'Sched.', def: 1, type: 'date' }, { key: 'actual_end', label: 'Performed @', def: 1, type: 'date' }, { key: 'performed_by_name', label: 'Performed by', def: 1 },
    { key: 'unit_price', label: 'Price', def: 1, type: 'money' }, { key: 'line_total', label: 'Line total', def: 1, type: 'money', total: true }, { key: 'invoice_no', label: 'Invoice no.', def: 1, cls: 'mono' }, { key: 'invoiced_at', label: 'Invoiced @', def: 1, type: 'date' }, { key: 'delivery_no', label: 'Delivery', def: 1, cls: 'mono' },
    { key: 'unit', label: 'Unit' }, { key: 'confirmed_qty', label: 'Confirmed', type: 'num' }, { key: 'actual_qty', label: 'Actual qty', type: 'num' }, { key: 'bill_total', label: 'Billable', type: 'money' }, { key: 'sched_end', label: 'Sched. end', type: 'date' }, { key: 'actual_start', label: 'Started', type: 'date' },
    { key: 'stage', label: 'Stage', chip: 'stage' }, { key: 'confirmation_number', label: 'Confirmation', cls: 'mono' }, { key: 'service_method', label: 'Method' }, { key: 'depth', label: 'Depth', type: 'num' }, { key: 'priority', label: 'Priority', type: 'num' }, { key: 'location', label: 'Location' },
    { key: 'scheduled_by_name', label: 'Scheduled by' }, { key: 'equipment_tags', label: 'Equipment' }, { key: 'remarks', label: 'Remarks' }, { key: 'file_count', label: 'Files', type: 'num' },
  ];
  let shown = new Set(JSON.parse(prefs.get('c1.cols', 'null')) || COLS.filter((c) => c.def).map((c) => c.key));
  let lg;
  const reloadLines = async () => { if (st.sel) { lines = await get(`/api/orders/${st.sel}/lines`); lg && lg.setRows(lines); } else { lines = []; lg && lg.setRows([]); } orders = await get('/api/orders'); og.setRows(visibleOrders()); };
  function qtyInput(r) {
    const i = h('input', { type: 'number', class: 'c1-qtyin', step: 'any', min: 0, value: r.quantity, disabled: !!r.invoiced || !can('write'), 'aria-label': 'Quantity', onclick: (e) => e.stopPropagation() });
    i.onchange = async () => { try { await put('/api/order-items/' + r.id, { quantity: i.value }); toast('Quantity saved'); reloadLines(); } catch (e) { fail(e); i.value = r.quantity; } };
    return i;
  }
  const picked = (many) => { const s = lg.selected(); if (!s.length && lines.length === 1 && !many) return [lines[0]]; if (!s.length) { toast('Tick the service line(s) first', 'err'); return []; } if (!many && s.length > 1) { toast('Tick a single service line', 'err'); return []; } return s; };
  const mkLines = () => {
    const cols = COLS.filter((c) => shown.has(c.key)).map((c) => ({ ...c }));
    cols.push({ key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, btn('', 'edit', () => openEditService(r.id, { onDone: reloadLines }), 'sm ghost', { title: 'Edit service' }), r.report_id ? btn('', 'eye', () => openDocViewer(r.report_id, { onChange: reloadLines }), 'sm ghost', { title: 'Open the report in the document viewer' }) : null, btn('', 'layers', () => openActivity(r.id, { onChange: reloadLines }), 'sm ghost', { title: 'Equipment, field data and notes' })) });
    const g = grid({
      rows: lines, selectable: true, pageSize: 100, exportName: 'order-services', printTitle: 'Services of the order', empty: 'No services yet. Use Add service to register them from the confirmation.', onOpen: (r) => openEditService(r.id, { onDone: reloadLines }), columns: cols,
      toolbar: [
        can('write') ? h('span', { class: 'c1-split' }, btn('Add service', 'plus', () => (cur() ? openAddService(cur(), { onDone: reloadLines }) : toast('Select an order first', 'err')), 'primary sm', { title: 'Add from confirmation' }),
          btn('', 'chevd', (e) => popMenu(e.currentTarget, [{ label: 'Select from confirmation…', icon: 'plus', onClick: () => cur() && openAddService(cur(), { onDone: reloadLines }) }, { label: 'Another phase of the ticked service…', icon: 'copy', onClick: () => { const s = picked(false); if (s[0]) openAddService(cur(), { preselect: s[0].confirmation_line_id, onDone: reloadLines }); } }]), 'primary sm c1-caret', { 'aria-label': 'Add service options' })) : null,
        btn('Edit', 'edit', () => { const s = picked(false); if (s[0]) openEditService(s[0].id, { onDone: reloadLines }); }, 'sm'),
        can('write') ? btn('Set dates', 'cal', (e) => popMenu(e.currentTarget, [{ label: 'Set schedule date…', icon: 'cal', onClick: () => { const s = picked(true); if (s.length) openSetSchedule(s, reloadLines); } }, { label: 'Set service performed date…', icon: 'check', onClick: () => { const s = picked(true); if (s.length) openSetPerformed(s, reloadLines); } }]), 'sm') : null,
        btn('Actions', 'chevd', (e) => { const s = picked(false); if (s[0]) popMenu(e.currentTarget, serviceActionItems(s[0], { onDone: reloadLines })); }, 'sm'),
        btn('', 'clipx', () => { const s = picked(false); if (s[0]) openFiles('activity', s[0].id, `${s[0].report_no} | ${s[0].description}`, reloadLines); }, 'sm', { title: 'File manager of the service' }),
        btn('', 'sliders', (e) => colMenu(e.currentTarget), 'sm', { title: 'Choose columns' }),
        can('delete') ? btn('', 'trash', async () => { const s = picked(false); const r = s[0]; if (!r) return; if (r.invoiced || r.report_id) return toast(r.invoiced ? 'This service is on a bill of quantity' : 'Delete the report first (Actions > Delete report)', 'err'); if (await confirmBox('Remove service', `Remove ${r.description} (${r.report_no}) from the order?`, { danger: true, okLabel: 'Remove' })) { try { await del('/api/order-items/' + r.id); toast('Service removed'); reloadLines(); } catch (e) { fail(e); } } }, 'sm ghost danger', { title: 'Delete the ticked service' }) : null,
      ],
    });
    g.reload = reloadLines;
    return g;
  };
  const colMenu = (anchor) => {
    document.querySelectorAll('.c1-menu').forEach((m) => m.remove());
    const r = anchor.getBoundingClientRect();
    const m = h('div', { class: 'c1-menu c1-cols' }, h('div', { class: 'muted c1-s' }, 'Columns'), COLS.map((c) => h('label', { class: 'ck' }, h('input', { type: 'checkbox', checked: shown.has(c.key), onchange: (e) => { e.target.checked ? shown.add(c.key) : shown.delete(c.key); } }), c.label)),
      btn('Apply', 'check', () => { prefs.set('c1.cols', JSON.stringify([...shown])); m.remove(); swapGrid(); }, 'primary sm'));
    document.body.append(m); m.style.left = Math.max(8, Math.min(r.left, innerWidth - 240)) + 'px'; m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8)) + 'px';
    setTimeout(() => document.addEventListener('mousedown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } }, true), 0);
  };
  const rightBox = h('div');
  const swapGrid = () => { lg = mkLines(); rightBox.replaceChildren(lg.el); };
  swapGrid();
  const rightHead = h('div', { class: 'c1-rh' });

  // --- selection ---
  async function select(id) {
    st.sel = id; og.setRows(visibleOrders());
    const o = cur();
    rightHead.replaceChildren(o ? h('div', { class: 'row wrap' }, h('b', { class: 'mono' }, o.number), h('span', { class: 'muted' }, `${o.project_name} · ${o.customer_name}`), o.rfi_wir ? h('span', { class: 'chip red' }, o.rfi_wir) : null, h('span', { class: 'grow' }), h('a', { class: 'btn sm', href: '#/orders/' + o.id }, icon('layers'), 'Order window')) : h('span', { class: 'muted' }, 'Select an order on the left to see its services.'));
    if (o) { try { lines = await get(`/api/orders/${o.id}/lines`); } catch (e) { fail(e); lines = []; } } else lines = [];
    lg.setRows(lines); loadFiles();
  }
  function refresh() {
    drawChips(); yearSel.replaceChildren(h('option', { value: '' }, '<All>'), ...years().map((y) => h('option', { value: y }, y))); yearSel.value = st.year;
    const vis = visibleOrders(); og.setRows(vis);
    if (st.sel && !vis.some((o) => o.id === st.sel)) { st.sel = vis.length ? vis[0].id : null; }
    else if (!st.sel && vis.length) st.sel = vis[0].id;
    select(st.sel);
  }

  // --- layout with a draggable splitter ---
  const ms = h('div', { class: 'c1-ms' });
  const gut = h('div', { class: 'c1-gutter', title: 'Drag to resize', role: 'separator', 'aria-orientation': 'vertical' });
  const setW = (px) => { ms.style.setProperty('--c1-left', Math.max(320, Math.min(px, ms.clientWidth - 360)) + 'px'); };
  const saved = Number(prefs.get('c1.left', 0)); if (saved) ms.style.setProperty('--c1-left', saved + 'px');
  gut.onmousedown = (e) => { e.preventDefault(); const mv = (ev) => setW(ev.clientX - ms.getBoundingClientRect().left); const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); prefs.set('c1.left', parseInt(ms.style.getPropertyValue('--c1-left')) || 0); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); };
  ms.append(h('section', { class: 'c1-pane' }, og.el, filesPane), gut, h('section', { class: 'c1-pane' }, rightHead, rightBox));
  root.append(pageHead({ title: lab ? 'Materials orders' : 'Geotechnical orders', sub: lab ? 'Orders for laboratory testing of samples. Click an order to see its services; click an order number to open the full order window.' : 'Orders on the left, the services of the selected order on the right. Add services from the confirmation, schedule and perform them, then create and approve their reports.' }), fbar, ms);
  drawChips();
  if (args.query.order) st.sel = Number(args.query.order);
  const vis = visibleOrders();
  if (st.sel && !orders.some((o) => o.id === st.sel)) st.sel = null;
  if (st.sel && !vis.some((o) => o.id === st.sel)) { st.cat = ''; catSel.value = ''; }
  await select(st.sel || (vis[0] && vis[0].id) || null);
}

// ---------- the order window (page) ----------
async function orderPage(root, id, query) {
  const [o, lines] = await Promise.all([get(`/api/orders/${id}/full`), get(`/api/orders/${id}/lines`)]);
  let tab = query.tab || 'services';
  const reload = () => reroute();
  const lab = o.category === 'Materials Testing';
  const acts = [
    filesBtn('order', id, o.number, 'Order files'), printBtn('order', id, 'Order sheet'),
    can('write') ? btn('Add service', 'plus', () => openAddService(o, { onDone: reload }), 'primary') : null,
    can('delete') && !lines.length ? btn('Delete order', 'trash', async () => { if (await confirmBox('Delete order', `Delete ${o.number}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/orders/' + id); toast('Order deleted'); location.hash = '#/orders'; } catch (e) { fail(e); } } }, 'danger') : null,
  ];
  root.append(pageHead({ crumbs: [{ label: lab ? 'Materials orders' : 'Orders', href: '#/orders' + (lab ? '?cat=lab' : '') }, { label: o.number }], title: o.number, sub: h('span', {}, link('#/projects/' + o.project_id, o.project_name), ' · ', o.customer_name, ' · ', fdate(o.order_date)), chips: [h('span', { class: 'chip gray' }, o.category), o.rfi_wir ? h('span', { class: 'chip red' }, o.rfi_wir) : null], actions: acts }));
  const cnt = (f) => lines.filter(f).length;
  const stages = [['Registered', lines.length], ['Performed', cnt((i) => i.actual_end)], ['Reported', cnt((i) => i.report_id)], ['Report approved', cnt((i) => i.report_status === 'approved')], ['Delivered', cnt((i) => i.delivered)], ['Invoiced', cnt((i) => i.invoiced)]];
  root.append(h('div', { class: 'grid4', style: { '--cols': 'repeat(6,minmax(0,1fr))', marginBottom: '16px' } }, stages.map(([l, n], i) => h('div', { class: 'card kpi', style: { '--c': ['#667085', '#0f9aa8', '#7b5cd6', '#1f9d63', '#2f6fed', '#101c34'][i] } }, h('div', { class: 'l' }, l), h('div', { class: 'v' }, `${n}`, h('span', { class: 'muted', style: { fontSize: '14px', fontWeight: 500 } }, ` / ${lines.length}`))))));
  const TABS = [['services', 'Services'], ['header', 'Order Header'], ['team', 'Team & Additional Info'], ['plan', 'Plan & Coordination'], ['boreholes', 'Boreholes'], ['drilling', 'Drilling Schedule'], ['contacts', 'Published Contacts'], ['packager', 'Report Packager']];
  if (lab) TABS.push(['samples', 'Samples']);
  const bar = h('div', { class: 'tabs c1-otabs' }), panel = h('div', { class: 'c1-opanel' });
  const badge = { services: lines.length, packager: o.report_count };
  async function show(k) {
    tab = k; bar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === k));
    try { history.replaceState(null, '', `#/orders/${id}?tab=${k}`); } catch (_) {}
    panel.replaceChildren(h('div', { class: 'loading' }, h('span', { class: 'spin' })));
    try { panel.replaceChildren(await build(k)); } catch (e) { panel.replaceChildren(alertBox('err', e.message)); }
  }
  for (const [k, l] of TABS) bar.append(h('button', { 'data-t': k, class: k === tab ? 'on' : '', onclick: () => show(k) }, l, badge[k] ? h('span', { class: 'cnt' }, badge[k]) : null));
  async function build(k) {
    switch (k) {
      case 'services': return servicesTab();
      case 'header': return headerTab();
      case 'team': return teamTab(o, reload);
      case 'plan': return planTab(o, reload);
      case 'boreholes': return boreholesTab(o, reload);
      case 'drilling': return drillingTab(o, reload);
      case 'contacts': return contactsTab(o, reload);
      case 'packager': return packagerTab(o);
      case 'samples': return samplesTab();
      default: return h('div');
    }
  }
  async function headerTab() {
    const hdr = await buildHeader({ order: o });
    const msg = h('span', { style: { color: 'var(--red)', marginRight: 'auto', fontSize: '13px' } });
    const save = async (stay) => { msg.textContent = ''; try { await put('/api/orders/' + id, hdr.get()); toast('Order saved'); if (stay) reload(); else location.hash = '#/orders'; } catch (e) { msg.textContent = e.message; } };
    const el = h('div', {}, hdr.el, can('write') ? h('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'flex-end' } }, msg, btn('Close', 'x', () => (location.hash = '#/orders'), ''), btn('Save & close', 'check', () => save(false), ''), btn('Save', 'check', () => save(true), 'primary')) : null);
    if (!can('write')) el.querySelectorAll('input,select,textarea').forEach((x) => (x.disabled = true));
    return el;
  }
  async function servicesTab() {
    let lg;
    const picked = (many) => { const s = lg.selected(); if (!s.length && lines.length === 1 && !many) return [lines[0]]; if (!s.length) { toast('Tick the service line(s) first', 'err'); return []; } if (!many && s.length > 1) { toast('Tick a single service line', 'err'); return []; } return s; };
    lg = grid({
      rows: lines, selectable: true, pageSize: 100, exportName: o.number + '-services', onOpen: (r) => openEditService(r.id, { onDone: reload }), empty: 'No services yet. Use Add service to register them from the confirmation.',
      columns: [
        { key: 'report_no', label: 'Report no.', cls: 'mono', w: 120, render: (r) => h('span', { class: r.report_id ? 'c1-hasrep' : 'c1-norep' }, r.report_no) }, { key: 'report_label', label: 'Report status', render: (r) => repChip(r) || '', value: (r) => r.report_label || '' }, { key: 'pass_fail', label: 'Pass/Fail', render: (r) => passChip(r.pass_fail) || '' },
        { key: 'service_code', label: 'Service id', cls: 'mono' }, { key: 'description', label: 'Service', w: 250, render: (r) => h('b', {}, r.description) }, { key: 'unit', label: 'Unit' }, { key: 'confirmed_qty', label: 'Confirmed', type: 'num' }, { key: 'quantity', label: 'Registered', type: 'num' },
        { key: 'sched_start', label: 'Sched. start', type: 'date' }, { key: 'sched_end', label: 'Sched. end', type: 'date' }, { key: 'performed_by_name', label: 'Performed by' }, { key: 'equipment_tags', label: 'Equipment', render: (r) => h('span', {}, (r.equipment_tags || '').split(', ').filter(Boolean).map((t) => h('span', { class: 'tag' }, t))) },
        { key: 'actual_start', label: 'Actual start', type: 'date' }, { key: 'actual_end', label: 'Completed', type: 'date' }, { key: 'actual_qty', label: 'Actual qty', type: 'num' }, { key: 'unit_price', label: 'Price', type: 'money' }, { key: 'line_total', label: 'Line total', type: 'money', total: true }, { key: 'invoice_no', label: 'Invoice no.', cls: 'mono' }, { key: 'delivery_no', label: 'Delivery', cls: 'mono' }, { key: 'stage', label: 'Stage', chip: 'stage' },
        { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, btn('', 'edit', () => openEditService(r.id, { onDone: reload }), 'sm ghost', { title: 'Edit service' }), r.report_id ? btn('', 'eye', () => openDocViewer(r.report_id, { onChange: reload }), 'sm ghost', { title: 'Document viewer' }) : null, btn('', 'layers', () => openActivity(r.id, { onChange: reload }), 'sm ghost', { title: 'Equipment, field data and notes' })) },
      ],
      toolbar: [
        can('write') ? btn('Add service', 'plus', () => openAddService(o, { onDone: reload }), 'primary sm') : null,
        can('write') ? btn('Set dates', 'cal', (e) => popMenu(e.currentTarget, [{ label: 'Set schedule date…', icon: 'cal', onClick: () => { const s = picked(true); if (s.length) openSetSchedule(s, reload); } }, { label: 'Set service performed date…', icon: 'check', onClick: () => { const s = picked(true); if (s.length) openSetPerformed(s, reload); } }]), 'sm') : null,
        btn('Actions', 'chevd', (e) => { const s = picked(false); if (s[0]) popMenu(e.currentTarget, serviceActionItems(s[0], { onDone: reload })); }, 'sm'),
      ],
    });
    return h('div', {}, lg.el, h('p', { class: 'muted', style: { marginTop: '10px' } }, 'Click a service line to edit it (Service Line and Service Actions tabs). Tick several lines and use Set dates to plan or complete many at once. The Actions menu creates, previews and deletes the report of the ticked line.'));
  }
  async function samplesTab() {
    const ss = await get('/api/samples?order_id=' + id);
    return h('div', {}, can('write') ? h('div', { style: { marginBottom: '10px' } }, btn('Register sample', 'flask', () => (location.hash = `#/samples?new=1&project=${o.project_id}`), 'primary sm')) : null,
      ss.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Sample', 'Type', 'Source', 'Status', 'Tests', 'Due'].map((x) => h('th', {}, x)))), h('tbody', {}, ss.map((x) => h('tr', {}, h('td', {}, link('#/samples/' + x.id, x.code)), h('td', {}, x.sample_type), h('td', {}, x.source_ref || ''), h('td', {}, chip('sample', x.status)), h('td', {}, `${x.tests_done}/${x.tests_total}`), h('td', {}, fdate(x.due_date)))))) : h('div', { class: 'muted' }, 'No samples registered yet.'));
  }
  root.append(bar, panel);
  show(TABS.some(([k]) => k === tab) ? tab : 'services');
}

export default async function render(root, args) {
  if (args.segs[0]) return orderPage(root, Number(args.segs[0]), args.query);
  return listPage(root, args);
}
