// Laboratory: samples, results, custody, review, disposal, daily program, concrete crushing, in-situ/field tests, mix analysis, quality (NCR/CAPA).
import { h, icon, get, post, put, del, toast, fail, confirmBox, askText, chip, money, num, fdate, fdt, ago, today, addDays, modal, qs } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, reroute, empOptions } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, kpiCard, barList, commentsPanel, timeline, alertBox, emptyState, printBtn } from '../ui.js';
import { chartDefaults } from './equip.js';

export const pages = {
  samples: (root, args) => (args.segs[0] ? sampleDetail(root, Number(args.segs[0])) : sampleList(root, args)),
  'lab-review': reviewPage, disposal: (root, args) => disposal(root, args.segs[0] === 'dispose'), 'daily-program': dailyProgram,
  'concrete-crushing': (root, args) => concrete(root, args.segs[0] || 'testing'), 'field-tests': (root, args) => fieldTests(root, args.segs[0] || 'sand_cone', args.segs[1] === 'schedule'),
  'mixes-analysis': mixes, 'sample-preferences': preferences, quality: (root, args) => (args.segs[0] ? ncrDetail(root, Number(args.segs[0])) : ncrList(root, args)),
};
export default (root, args) => pages[args.name](root, args);

const css = (v) => window.__css(v);
const projectOptions = async () => (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}` }));
const storageOptions = async () => (await get('/api/masters/storage_location')).filter((m) => m.active).map((m) => ({ value: m.name, label: m.name }));
const labEquipment = (test) => get('/api/equipment').then((rows) => rows.filter((e) => e.status === 'Active' && e.methods && e.methods.split(',').map((s) => s.trim()).includes(test)));

// ---------- samples ----------
async function openRegister(preset = {}, done) {
  const L = state.meta.lookups;
  const [projects, storage] = [await projectOptions(), await storageOptions()];
  const picked = new Set();
  const testBox = h('div', { class: 'fm-list', style: { marginTop: 0 } });
  const drawTests = (type) => {
    testBox.replaceChildren(...L.test_library.filter((t) => !type || t.types.includes(type)).map((t) => h('label', { class: 'fm-item', style: { cursor: 'pointer', padding: '6px 11px' } }, h('input', { type: 'checkbox', checked: picked.has(t.name), onchange: (e) => (e.target.checked ? picked.add(t.name) : picked.delete(t.name)) }), h('div', { class: 'grow' }, h('b', {}, t.name), h('small', { class: 'muted', style: { marginLeft: '8px' } }, `${t.method} · ${t.unit}`)), t.min != null || t.max != null ? h('small', { class: 'muted' }, `spec ${t.min != null ? '≥ ' + t.min : ''}${t.min != null && t.max != null ? ' & ' : ''}${t.max != null ? '≤ ' + t.max : ''}`) : null)));
  };
  if (preset.tests) preset.tests.forEach((t) => picked.add(t));
  drawTests(preset.sample_type);
  const f = form([
    { type: 'section', label: 'Sample' },
    { key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4 }, { key: 'sample_type', label: 'Sample type', type: 'select', options: L.sample_types, required: true, onChange: (v) => drawTests(v) },
    { key: 'description', label: 'Description', span: 4, placeholder: 'e.g. Weathered limestone core, light grey' }, { key: 'source_ref', label: 'Source (borehole / pit / well)', placeholder: 'BH-3' }, { key: 'depth_from', label: 'Depth from (m)', type: 'number', min: 0 },
    { key: 'depth_to', label: 'Depth to (m)', type: 'number', min: 0 }, { key: 'collected_at', label: 'Collected on', type: 'date', default: today() }, { key: 'collected_by', label: 'Collected by', type: 'combo', options: empOptions() },
    { key: 'latitude', label: 'Latitude', type: 'number', min: -90, max: 90 }, { key: 'longitude', label: 'Longitude', type: 'number', min: -180, max: 180 }, { key: 'priority', label: 'Priority', type: 'select', options: L.priorities, default: 'Normal', allowEmpty: false, required: true },
    { key: 'container', label: 'Container' }, { key: 'quantity', label: 'Quantity', type: 'number', min: 0 }, { key: 'unit', label: 'Unit', type: 'select', options: ['kg', 'g', 'L', 'mL', 'pcs', 'm'] },
    { key: 'hazard', label: 'Hazardous / contaminated', type: 'checkbox' }, { key: 'notes', label: 'Notes', span: 4 },
    { type: 'section', label: 'Reception' },
    { key: 'receive_now', label: 'Receive into the laboratory now', type: 'checkbox', default: true }, { key: 'condition', label: 'Condition on receipt', type: 'select', options: L.sample_conditions, default: 'Intact', show: (v) => v.receive_now }, { key: 'storage_location', label: 'Storage location', type: 'combo', options: storage, show: (v) => v.receive_now, span: 2 },
  ], { project_id: preset.project_id, sample_type: preset.sample_type, description: preset.description, collected_at: today() });
  modal({
    title: 'Register sample', size: 'xl',
    body: h('div', {}, f.el, h('h4', { style: { margin: '16px 0 8px' } }, 'Tests to perform'), testBox),
    buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Register sample', cls: 'primary', onClick: async () => {
      const v = f.get();
      const r = await post('/api/samples', { ...v, item_id: preset.item_id || null, tests: [...picked].map((n) => ({ test_name: n })), received_at: v.receive_now ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, receive_now: undefined, condition: v.receive_now ? v.condition : null, storage_location: v.receive_now ? v.storage_location : null });
      toast(`Sample ${r.code} registered`); done ? done(r) : (location.hash = '#/samples/' + r.id);
    } }],
  });
}

async function sampleList(root, args) {
  const preset = args.query;
  const rows = await get('/api/samples');
  let status = preset.status || '';
  const by = (f) => rows.filter(f).length;
  const kpis = h('div', { class: 'grid6', style: { marginBottom: '16px' } },
    kpiCard('Samples', rows.length, `${by((r) => r.status === 'registered' || r.status === 'in_storage')} waiting to start`, 'blue'),
    kpiCard('In testing', by((r) => r.status === 'in_testing'), 'tests running', 'orange'),
    kpiCard('Results to review', by((r) => r.tests_to_review > 0), 'samples with unreviewed results', 'purple', { href: '#/lab-review' }),
    kpiCard('Overdue', by((r) => r.overdue), 'past turnaround date', 'red'),
    kpiCard('Out of spec', rows.reduce((s, r) => s + (r.tests_failed || 0), 0), 'failed test results', 'pink'),
    kpiCard('Disposal due', by((r) => ['tested', 'reviewed'].includes(r.status) && r.retention_until <= addDays(today(), 14)), 'retention ending', 'slate', { href: '#/disposal' }));
  const g = grid({
    rows: status ? rows.filter((r) => status.split(',').includes(r.status)) : rows, exportName: 'samples', pageSize: 50, onOpen: (r) => (location.hash = '#/samples/' + r.id), rowClass: (r) => (r.overdue ? 'row-bad' : ''),
    columns: [
      { key: 'code', label: 'Sample', cls: 'mono', w: 120, render: (r) => h('b', {}, r.code) }, { key: 'sample_type', label: 'Type' }, { key: 'source_ref', label: 'Source' }, { key: 'depth', label: 'Depth (m)', value: (r) => (r.depth_from != null ? `${r.depth_from}–${r.depth_to ?? ''}` : '') },
      { key: 'project_name', label: 'Project', w: 200 }, { key: 'customer_name', label: 'Customer', w: 160 }, { key: 'status', label: 'Status', chip: 'sample' }, { key: 'priority', label: 'Priority', chip: 'prio' }, { key: 'due_date', label: 'Due', type: 'date' },
      { key: 'tests', label: 'Tests', nofilter: true, value: (r) => r.tests_done, sortValue: (r) => r.tests_done / (r.tests_total || 1), render: (r) => h('div', { class: 'meter' }, h('div', { class: 'progress' }, h('i', { style: { width: (r.tests_total ? (100 * r.tests_done) / r.tests_total : 0) + '%', background: r.tests_failed ? 'var(--red)' : 'var(--green)' } })), h('small', {}, `${r.tests_done}/${r.tests_total}`)) },
      { key: 'tests_failed', label: 'Fails', type: 'num' }, { key: 'storage_location', label: 'Location' }, { key: 'custody_state', label: 'Custody', render: (r) => (r.custody_state ? h('span', { class: 'chip orange' }, r.custody_state) : '') }, { key: 'hazard', label: 'Hazard', type: 'bool' }, { key: 'received_at', label: 'Received', value: (r) => fdate(r.received_at) },
    ],
    toolbar: [can('write') ? btn('Register sample', 'plus', () => openRegister({ project_id: preset.project ? Number(preset.project) : null, item_id: preset.item ? Number(preset.item) : null }), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await get('/api/samples'));
  const pills = [['', 'All'], ['registered', 'Registered'], ['in_storage', 'In storage'], ['in_testing', 'In testing'], ['tested', 'Tested'], ['reviewed', 'Reviewed'], ['disposed,returned', 'Closed']];
  const nav = h('div', { class: 'pill-nav' }, pills.map(([v, l]) => h('button', { class: v === status ? 'on' : '', onclick: (e) => { status = v; nav.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); g.setRows(v ? rows.filter((r) => v.split(',').includes(r.status)) : rows); } }, l)));
  root.append(pageHead({ title: 'Samples', sub: 'Register samples, track custody and storage, run tests against specification and review the results.' }), kpis, nav, g.el);
}

async function sampleDetail(root, id) {
  const s = await get('/api/samples/' + id);
  const reload = () => reroute();
  const closed = ['disposed', 'returned'].includes(s.status);
  const acts = [];
  if (!closed && can('write')) {
    if (!s.received_at) acts.push(btn('Receive', 'inboxin', () => receive(s, reload), 'green'));
    acts.push(btn('Add tests', 'plus', () => addTests(s, reload), 'primary'));
    acts.push(btn('Move', 'pin', () => moveDialog(s, reload)));
    acts.push(s.custody_state === 'Checked out' ? btn('Check in', 'undo', () => custody(s, 'checkin', reload), 'orange') : btn('Check out', 'logout', () => custody(s, 'checkout', reload)));
    acts.push(btn('Edit', 'edit', () => editSample(s, reload)));
    acts.push(btn('Dispose', 'trash', () => disposeOne(s, reload), 'danger'), btn('Return', 'undo', () => returnOne(s, reload)));
  }
  acts.push(h('a', { class: 'btn', href: `/print/sample/${id}`, target: '_blank', rel: 'noopener' }, icon('qr'), 'Label & custody sheet'), filesBtn('sample', id, s.code, 'Files', reload));
  if (can('delete') && !s.tests.some((t) => t.status === 'completed')) acts.push(btn('Delete', 'trash', async () => { if (await confirmBox('Delete sample', `Delete ${s.code}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/samples/' + id); toast('Deleted'); location.hash = '#/samples'; } catch (e) { fail(e); } } }, 'danger'));
  root.append(pageHead({ crumbs: [{ label: 'Samples', href: '#/samples' }, { label: s.code }], title: s.code, sub: h('span', {}, s.sample_type, s.source_ref ? ' · ' + s.source_ref : '', ' · ', link('#/projects/' + s.project_id, s.project_name), ' · ', s.customer_name), chips: [chip('sample', s.status), chip('prio', s.priority), s.hazard ? h('span', { class: 'chip red' }, '⚠ Hazard') : null, s.custody_state ? h('span', { class: 'chip orange' }, 'Checked out' + (s.checked_out_to ? ' · ' + s.checked_out_to : '')) : null, s.overdue ? h('span', { class: 'chip red' }, 'Overdue') : null], actions: acts }));
  if (s.tests_failed) root.append(alertBox('err', icon('alert'), h('div', {}, h('b', {}, `${s.tests_failed} result(s) out of specification. `), 'Review the result and raise a non-conformance if the cause is a lab or instrument problem. ', can('write') ? h('a', { href: `#/quality?new=1&sample=${id}` }, 'Raise non-conformance →') : null)));
  const done = s.tests.filter((t) => t.status === 'completed').length;
  const testsCard = card(`Tests & results (${done}/${s.tests.length})`, s.tests.length ? h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Test', 'Method', 'Specification', 'Result', 'Flag', 'Instrument', 'Analyst', 'Tested', 'Review', ''].map((x) => h('th', {}, x)))),
    h('tbody', {}, s.tests.map((t) => h('tr', { class: t.flag === 'fail' ? 'row-bad' : '' }, h('td', {}, h('b', {}, t.test_name), t.status !== 'completed' ? h('div', {}, chip('test', t.status)) : null), h('td', {}, t.method), h('td', { class: 'nowrap' }, specText(t)),
      h('td', { class: 'nowrap' }, t.result_value != null ? h('b', {}, `${num(t.result_value, 3)} ${t.unit || ''}`) : h('span', { class: 'muted' }, '—')), h('td', {}, t.flag ? chip('flag', t.flag) : ''),
      h('td', {}, t.asset_tag ? h('span', {}, link('#/equipment/' + t.equipment_id, t.asset_tag)) : '—'), h('td', {}, t.analyst_name || '—'), h('td', {}, fdate(t.tested_at)),
      h('td', {}, t.reviewed_at ? h('span', { class: 'chip green' }, t.reviewed_by) : t.status === 'completed' ? h('div', { class: 'row gap-s' }, can('check_report') ? btn('Approve', 'check', async () => { try { await post(`/api/sample-tests/${t.id}/review`, { decision: 'approve' }); toast('Result reviewed'); reload(); } catch (e) { fail(e); } }, 'sm green') : h('span', { class: 'chip orange' }, 'pending'), can('check_report') ? btn('', 'x', async () => { const note = await askText('Reject result', 'Why is this result rejected?', { okLabel: 'Reject' }); if (!note) return; try { await post(`/api/sample-tests/${t.id}/review`, { decision: 'reject', note }); reload(); } catch (e) { fail(e); } }, 'sm ghost danger', { title: 'Reject' }) : null) : ''),
      h('td', { class: 'nowrap' }, !closed && !t.reviewed_at && can('write') ? h('div', { class: 'row gap-s' }, t.status === 'pending' ? btn('Start', 'play', async () => { try { await put('/api/sample-tests/' + t.id, { status: 'in_progress', analyst: state.me.employee_id || undefined }); reload(); } catch (e) { fail(e); } }, 'sm') : null, btn(t.status === 'completed' ? 'Edit' : 'Enter result', 'edit', () => enterResult(s, t, reload), 'sm primary'), t.status !== 'completed' ? btn('', 'trash', async () => { try { await del('/api/sample-tests/' + t.id); reload(); } catch (e) { fail(e); } }, 'sm ghost danger') : null) : null)))))) : emptyState('flask', 'No tests assigned', 'Add the tests this sample needs.', can('write') && !closed ? btn('Add tests', 'plus', () => addTests(s, reload), 'primary') : null), { flush: !!s.tests.length });
  const evIcon = { Registered: 'blue', Received: 'green', Moved: 'amber', 'Checked out': 'orange', 'Checked in': 'teal', Tested: 'purple', Disposed: 'slate', 'Returned to client': 'teal' };
  root.append(h('div', { class: 'split' },
    h('div', { class: 'col', style: { gap: '16px' } }, testsCard, commentsPanel('sample', id, { title: 'Notes & discussion' })),
    h('div', { class: 'col', style: { gap: '16px' } },
      card('Sample', kv([['Description', s.description], ['Source', s.source_ref], ['Depth', s.depth_from != null ? `${s.depth_from} – ${s.depth_to ?? ''} m` : ''], ['Coordinates', s.latitude != null ? `${s.latitude}, ${s.longitude}` : ''], ['Container', s.container], ['Quantity', s.quantity != null ? `${s.quantity} ${s.unit || ''}` : ''], ['Condition', s.condition], ['Storage', s.storage_location], ['Collected', `${fdate(s.collected_at)}${s.collected_by_name ? ' · ' + s.collected_by_name : ''}`], ['Received', s.received_at ? `${fdate(s.received_at)}${s.received_by_name ? ' · ' + s.received_by_name : ''}` : 'Not received'], ['Due', fdate(s.due_date)], ['Retention until', fdate(s.retention_until)], ['Order', s.order_number ? link('#/orders/' + s.order_id, s.order_number) : ''], ['Activity', s.report_no ? s.report_no : '']])),
      card('Chain of custody', h('div', { class: 'timeline' }, s.events.map((e) => h('div', { class: 'tl', style: { '--tone': `var(--${evIcon[e.event] || 'blue'})` } }, h('b', {}, e.event), h('small', {}, [fdt(e.ts), e.person].filter(Boolean).join(' · ')), (e.from_loc || e.to_loc) ? h('small', {}, [e.from_loc, e.to_loc].filter(Boolean).join(' → ')) : null, e.notes ? h('small', {}, e.notes) : null)))))));
}
const specText = (t) => (t.spec_min == null && t.spec_max == null ? '—' : `${t.spec_min != null ? '≥ ' + t.spec_min : ''}${t.spec_min != null && t.spec_max != null ? ' and ' : ''}${t.spec_max != null ? '≤ ' + t.spec_max : ''} ${t.unit || ''}`);

function receive(s, done) {
  storageOptions().then((storage) => modalForm({ title: `Receive ${s.code}`, size: 'wide', submit: 'Receive sample', fields: [{ key: 'condition', label: 'Condition on receipt', type: 'select', options: state.meta.lookups.sample_conditions, required: true, default: 'Intact', allowEmpty: false }, { key: 'storage_location', label: 'Storage location', type: 'combo', options: storage, required: true, span: 4 }, { key: 'received_by', label: 'Received by', type: 'combo', options: empOptions(), span: 3 }, { key: 'notes', label: 'Notes', span: 3 }],
    onSubmit: async (v) => { await post(`/api/samples/${s.id}/action/receive`, v); toast('Sample received'); done(); } }));
}
function moveDialog(s, done) { storageOptions().then((storage) => modalForm({ title: `Move ${s.code}`, size: 'wide', submit: 'Move', fields: [{ key: 'to_loc', label: 'New location', type: 'combo', options: storage, required: true, span: 4 }, { key: 'notes', label: 'Reason', span: 2 }], onSubmit: async (v) => { await post(`/api/samples/${s.id}/action/move`, v); toast('Moved'); done(); } })); }
function custody(s, action, done) {
  modalForm({ title: action === 'checkout' ? 'Check out sample' : 'Check in sample', size: 'wide', submit: action === 'checkout' ? 'Check out' : 'Check in', fields: action === 'checkout' ? [{ key: 'person', label: 'Taken by', required: true, default: state.me.full_name, span: 3 }, { key: 'notes', label: 'Purpose', span: 3 }] : [{ key: 'to_loc', label: 'Return to location', span: 4, default: s.storage_location }, { key: 'notes', label: 'Notes', span: 2 }],
    onSubmit: async (v) => { await post(`/api/samples/${s.id}/action/${action}`, v); toast('Custody updated'); done(); } });
}
function disposeOne(s, done) { modalForm({ title: `Dispose ${s.code}`, size: 'wide', submit: 'Dispose', fields: [{ key: 'reason', label: 'Reason / disposal method', required: true, span: 6, default: 'Retention period ended; disposed as non-hazardous waste' }], extra: s.retention_until > today() ? alertBox('warn', icon('alert'), `Retention runs until ${s.retention_until}. Only a manager can approve early disposal.`) : null, onSubmit: async (v) => { await post(`/api/samples/${s.id}/action/dispose`, v); toast('Sample disposed'); done(); } }); }
function returnOne(s, done) { modalForm({ title: `Return ${s.code} to client`, size: 'wide', submit: 'Return', fields: [{ key: 'person', label: 'Returned to', required: true, span: 3 }, { key: 'notes', label: 'Notes', span: 3 }], onSubmit: async (v) => { await post(`/api/samples/${s.id}/action/return`, v); toast('Marked as returned'); done(); } }); }
function editSample(s, done) {
  modalForm({ title: `Edit ${s.code}`, size: 'xl', values: s, fields: [{ key: 'description', label: 'Description', span: 4 }, { key: 'source_ref', label: 'Source' }, { key: 'depth_from', label: 'Depth from (m)', type: 'number', min: 0 }, { key: 'depth_to', label: 'Depth to (m)', type: 'number', min: 0 }, { key: 'collected_at', label: 'Collected on', type: 'date' }, { key: 'priority', label: 'Priority', type: 'select', options: state.meta.lookups.priorities }, { key: 'due_date', label: 'Due date', type: 'date' },
    { key: 'retention_until', label: 'Retention until', type: 'date' }, { key: 'container', label: 'Container' }, { key: 'quantity', label: 'Quantity', type: 'number', min: 0 }, { key: 'unit', label: 'Unit' }, { key: 'hazard', label: 'Hazardous', type: 'checkbox' }, { key: 'notes', label: 'Notes', type: 'textarea', span: 6, rows: 2 }], onSubmit: async (v) => { await put('/api/samples/' + s.id, v); toast('Saved'); done(); } });
}
function addTests(s, done) {
  const picked = new Set();
  const L = state.meta.lookups;
  const list = h('div', { class: 'fm-list', style: { marginTop: 0 } }, L.test_library.map((t) => h('label', { class: 'fm-item', style: { cursor: 'pointer' } }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? picked.add(t.name) : picked.delete(t.name)) }), h('div', { class: 'grow' }, h('b', {}, t.name), h('small', { class: 'muted', style: { marginLeft: '8px' } }, `${t.method} · ${t.unit}`)), t.types.includes(s.sample_type) ? h('span', { class: 'chip green' }, 'typical') : null)));
  modal({ title: `Add tests to ${s.code}`, size: 'wide', body: list, buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Add selected', cls: 'primary', onClick: async () => { if (!picked.size) throw new Error('Select at least one test'); await post(`/api/samples/${s.id}/tests`, { tests: [...picked].map((n) => ({ test_name: n })) }); toast('Tests added'); done(); } }] });
}
async function enterResult(s, t, done) {
  const eqs = await labEquipment(t.test_name);
  const f = form([
    { key: 'result_value', label: `Result (${t.unit || ''})`, type: 'number', required: true, span: 2 }, { key: 'tested_at', label: 'Test date', type: 'date', required: true, default: today() }, { key: 'analyst', label: 'Analyst', type: 'combo', options: empOptions(), required: true },
    { key: 'equipment_id', label: 'Instrument used (calibration is checked)', type: 'combo', options: eqs.map((e) => ({ value: e.id, label: `${e.asset_tag} · ${e.description} · cal ${e.cal_state}` })), span: 4 }, { key: 'spec_min', label: 'Spec min', type: 'number' }, { key: 'spec_max', label: 'Spec max', type: 'number' },
    { key: 'notes', label: 'Notes', type: 'textarea', span: 6, rows: 2 },
  ], { ...t, tested_at: t.tested_at || today(), analyst: t.analyst || state.me.employee_id || null });
  const preview = h('div', { class: 'muted', style: { marginTop: '8px' } });
  const upd = () => { const v = f.get({}); };
  modal({ title: `${t.test_name} · ${s.code}`, size: 'wide', body: h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, `${t.method || ''} · specification ${specText(t)}. Instruments with an expired calibration are rejected.`), f.el, preview), buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Save result', cls: 'primary', onClick: async () => { await put('/api/sample-tests/' + t.id, f.get()); toast('Result saved'); done(); } }] });
}

// ---------- results review ----------
async function reviewPage(root) {
  const rows = await get('/api/sample-tests?review=1');
  const g = grid({
    rows, selectable: true, exportName: 'results-to-review', pageSize: 50, rowClass: (r) => (r.flag === 'fail' ? 'row-bad' : ''), onOpen: (r) => (location.hash = '#/samples/' + r.sample_id),
    columns: [{ key: 'sample_code', label: 'Sample', cls: 'mono', render: (r) => h('b', {}, r.sample_code) }, { key: 'sample_type', label: 'Type' }, { key: 'test_name', label: 'Test', w: 220 }, { key: 'method', label: 'Method' }, { key: 'result_value', label: 'Result', type: 'num', render: (r) => `${num(r.result_value, 3)} ${r.unit || ''}` }, { key: 'spec', label: 'Specification', value: (r) => specText(r), nofilter: true },
      { key: 'flag', label: 'Flag', chip: 'flag' }, { key: 'asset_tag', label: 'Instrument', cls: 'mono' }, { key: 'analyst_name', label: 'Analyst' }, { key: 'tested_at', label: 'Tested', type: 'date' }, { key: 'project_name', label: 'Project', w: 200 }],
    toolbar: [can('check_report') ? btn('Approve selected', 'check', async () => { const sel = g.selected(); if (!sel.length) return fail(new Error('Select results first')); try { for (const t of sel) await post(`/api/sample-tests/${t.id}/review`, { decision: 'approve' }); toast(`${sel.length} result(s) approved`); g.clearSelection(); g.setRows(await get('/api/sample-tests?review=1')); } catch (e) { fail(e); } }, 'green') : null],
    empty: 'Nothing to review. All results are approved.',
  });
  g.reload = async () => g.setRows(await get('/api/sample-tests?review=1'));
  root.append(pageHead({ title: 'Results review', sub: 'Second-person review of laboratory results before a sample is marked reviewed. Out-of-specification results are highlighted.' }), g.el);
}

// ---------- disposal ----------
async function disposal(root, dispose) {
  const rows = await get('/api/disposal-program');
  const g = grid({
    rows, selectable: true, exportName: 'disposal-program', pageSize: 50, rowClass: (r) => (r.days_past > 0 ? 'row-bad' : ''), onOpen: (r) => (location.hash = '#/samples/' + r.id),
    columns: [{ key: 'code', label: 'Sample', cls: 'mono', render: (r) => h('b', {}, r.code) }, { key: 'sample_type', label: 'Type' }, { key: 'source_ref', label: 'Source' }, { key: 'status', label: 'Status', chip: 'sample' }, { key: 'retention_until', label: 'Retention until', type: 'date' }, { key: 'days_past', label: 'Days past', type: 'num', value: (r) => Math.max(0, r.days_past) }, { key: 'storage_location', label: 'Location' }, { key: 'hazard', label: 'Hazard', type: 'bool' }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'customer_name', label: 'Customer', w: 160 }],
    toolbar: [can('write') ? btn('Dispose selected', 'trash', () => {
      const sel = g.selected(); if (!sel.length) return fail(new Error('Select samples to dispose'));
      modalForm({ title: `Dispose ${sel.length} sample(s)`, size: 'wide', submit: 'Dispose', fields: [{ key: 'reason', label: 'Reason / disposal method', required: true, span: 6, default: 'Retention period ended; disposed as non-hazardous waste' }], extra: sel.some((x) => x.hazard) ? alertBox('warn', icon('alert'), 'Hazardous samples are selected. Use the approved hazardous-waste route.') : null,
        onSubmit: async (v) => { await post('/api/samples-dispose', { ids: sel.map((x) => x.id), reason: v.reason }); toast('Samples disposed'); g.clearSelection(); g.setRows(await get('/api/disposal-program')); } });
    }, 'danger', dispose ? { 'data-new': 1 } : {}) : null], empty: 'No samples are due for disposal.',
  });
  g.reload = async () => g.setRows(await get('/api/disposal-program'));
  root.append(pageHead({ title: dispose ? 'Dispose samples' : 'Disposal program', sub: dispose ? 'Select the tested samples to dispose and record the method. A manager can approve early disposal.' : 'Samples whose retention period has ended or ends within 30 days.' }), g.el);
}

// ---------- daily testing program ----------
async function dailyProgram(root) {
  let date = today();
  const body = h('div');
  const load = async () => {
    const d = await get('/api/daily-program?date=' + date);
    body.replaceChildren(
      h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Field activities', d.activities.length, 'scheduled for the day', 'blue'), kpiCard('Lab tests open', d.tests.length, 'sorted by priority', 'teal'), kpiCard('In-situ tests', d.field_tests.length, 'scheduled', 'orange'), kpiCard('Boreholes drilling', d.boreholes.length, 'active rigs', 'amber')),
      h('div', { class: 'grid2' },
        card('Field activities', d.activities.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Activity', 'Project', 'Crew', 'Equipment'].map((x) => h('th', {}, x)))), h('tbody', {}, d.activities.map((a) => h('tr', {}, h('td', {}, link('#/orders/' + a.order_id, a.order_number), ' ', a.description), h('td', {}, a.project_name), h('td', {}, a.performer || h('span', { class: 'chip orange' }, 'unassigned')), h('td', {}, (a.equipment || '').split(', ').filter(Boolean).map((t) => h('span', { class: 'tag' }, t)))))) ) : h('div', { class: 'muted' }, 'Nothing scheduled.'), { flush: !!d.activities.length }),
        card('Laboratory tests', d.tests.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Sample', 'Test', 'Priority', 'Due', 'Analyst'].map((x) => h('th', {}, x)))), h('tbody', {}, d.tests.slice(0, 40).map((t) => h('tr', {}, h('td', {}, link('#/samples/' + t.sample_id, t.sample_code)), h('td', {}, t.test_name), h('td', {}, chip('prio', t.priority)), h('td', { class: t.due_date < today() ? 'right' : '', style: { color: t.due_date < today() ? 'var(--red)' : '' } }, fdate(t.due_date)), h('td', {}, t.analyst || '—'))))) : h('div', { class: 'muted' }, 'No open lab tests.'), { flush: !!d.tests.length }),
        card('In-situ tests', d.field_tests.length ? h('div', { class: 'col gap-s' }, d.field_tests.map((t) => h('div', { class: 'row' }, h('b', { class: 'mono' }, t.code), h('span', {}, `${t.kind.replace('_', ' ')} · ${t.location || ''}`), h('span', { class: 'muted grow' }, t.project_name), h('span', { class: 'muted' }, fdate(t.test_date))))) : h('div', { class: 'muted' }, 'No in-situ tests scheduled.')),
        card('Drilling', d.boreholes.length ? h('div', { class: 'col gap-s' }, d.boreholes.map((b) => h('div', { class: 'row' }, h('b', { class: 'mono' }, b.code), h('span', {}, b.location), h('span', { class: 'muted grow' }, b.project_name), h('span', {}, `${b.drilled_depth}/${b.planned_depth} m`)))) : h('div', { class: 'muted' }, 'No boreholes being drilled.'))));
  };
  const di = h('input', { type: 'date', class: 'inp sm', value: date, onchange: (e) => { date = e.target.value || today(); load(); } });
  root.append(pageHead({ title: 'Daily testing program', sub: 'Everything planned for the day across field work, the laboratory, in-situ testing and drilling.', actions: [h('div', { class: 'row gap-s' }, h('span', { class: 'muted' }, 'Date'), di, btn('Today', 'cal', () => { date = today(); di.value = date; load(); }, 'sm'))] }), body);
  await load();
}

// ---------- concrete crushing ----------
async function concrete(root, mode) {
  const all = await get('/api/samples');
  const rows = all.filter((s) => s.sample_type === 'Concrete core');
  const ucs = await get('/api/sample-tests').then((t) => t.filter((x) => x.test_name === 'Unconfined compressive strength'));
  const byS = Object.fromEntries(ucs.map((t) => [t.sample_id, t]));
  const vals = ucs.filter((t) => t.result_value != null).map((t) => t.result_value);
  const reg = mode === 'register';
  const g = grid({
    rows, exportName: 'concrete-samples', pageSize: 25, onOpen: (r) => (location.hash = '#/samples/' + r.id),
    columns: [{ key: 'code', label: 'Sample', cls: 'mono', render: (r) => h('b', {}, r.code) }, { key: 'source_ref', label: 'Element / source' }, { key: 'project_name', label: 'Project', w: 210 }, { key: 'collected_at', label: 'Cast / collected', value: (r) => fdate(r.collected_at) }, { key: 'status', label: 'Status', chip: 'sample' },
      { key: 'ucs', label: 'Crushing strength', type: 'num', value: (r) => byS[r.id]?.result_value ?? '', render: (r) => (byS[r.id]?.result_value != null ? h('b', {}, `${num(byS[r.id].result_value, 1)} MPa`) : h('span', { class: 'muted' }, 'not tested')) }, { key: 'flag', label: 'Result', value: (r) => byS[r.id]?.flag || '', chip: 'flag' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (!reg && byS[r.id] && can('write') && !['disposed', 'returned'].includes(r.status) ? btn(byS[r.id].status === 'completed' ? 'Edit' : 'Crush', 'gauge', () => get('/api/samples/' + r.id).then((s) => enterResult(s, s.tests.find((t) => t.test_name === 'Unconfined compressive strength'), () => reroute())), 'sm primary') : null) }],
    toolbar: [can('write') ? btn('Register concrete specimens', 'plus', () => openRegister({ sample_type: 'Concrete core', tests: ['Unconfined compressive strength', 'Bulk density'] }), 'primary', reg ? { 'data-new': 1 } : {}) : null],
  });
  root.append(pageHead({ title: reg ? 'Concrete crushing: orders registration' : 'Concrete crushing: testing & reporting', sub: reg ? 'Register concrete cubes / cores received for crushing tests.' : 'Enter crushing results against the specification. Results go through second-person review.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Specimens', rows.length, 'registered', 'blue'), kpiCard('Tested', ucs.filter((t) => t.status === 'completed').length, 'crushing results', 'green'), kpiCard('Mean strength', vals.length ? num(vals.reduce((a, b) => a + b, 0) / vals.length, 1) + ' MPa' : '—', `${vals.length} result(s)`, 'purple'), kpiCard('Below spec', ucs.filter((t) => t.flag === 'fail').length, 'failed specimens', 'red')), g.el);
}

// ---------- in-situ / field tests ----------
async function fieldTests(root, kind, scheduleOnly) {
  const kinds = await get('/api/field-test-kinds');
  const K = kinds[kind];
  if (!K) return root.append(alertBox('err', 'Unknown test type'));
  const all = await get('/api/field-tests?kind=' + kind);
  const rows = scheduleOnly ? all.filter((r) => r.status === 'scheduled') : all;
  const done = all.filter((r) => r.status === 'completed');
  const pass = done.filter((r) => r.flag === 'pass').length;
  const avg = done.length ? done.reduce((s, r) => s + r.result_value, 0) / done.length : null;
  const projects = await projectOptions();
  const open = async (row, prefillStatus) => {
    const eqs = (await get('/api/equipment')).filter((e) => e.status === 'Active' && e.methods && e.methods.split(',').includes(kind));
    const status = prefillStatus || row?.status || 'completed';
    const fields = [
      { key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4, readonly: !!row }, { key: 'test_date', label: 'Test date', type: 'date', required: true, default: today() }, { key: 'location', label: 'Location / chainage', span: 3 },
      { key: 'technician', label: 'Technician', type: 'combo', options: empOptions(), required: status === 'completed', span: 2 }, { key: 'equipment_id', label: 'Gauge / instrument', type: 'combo', options: eqs.map((e) => ({ value: e.id, label: `${e.asset_tag} · ${e.description} (cal ${e.cal_state})` })) },
      ...(K.hasSchedule ? [{ key: 'status', label: 'Status', type: 'select', options: ['scheduled', 'completed'], default: status, allowEmpty: false, required: true, span: 2 }] : []),
      ...(status === 'scheduled' && !row ? [] : [{ type: 'section', label: 'Measurements' }]),
      ...K.params.filter((p) => status !== 'scheduled' || false).map((p) => ({ key: 'p_' + p.key, label: p.label, type: p.type === 'number' ? 'number' : p.type === 'select' ? 'select' : 'text', options: p.options, required: p.required, default: p.default, min: p.min, max: p.max })),
      { key: 'notes', label: 'Notes', type: 'textarea', span: 6, rows: 2 },
    ];
    const vals = row ? { ...row, status, ...Object.fromEntries(Object.entries(row.params || {}).filter(([k]) => !k.startsWith('_')).map(([k, v]) => ['p_' + k, v])) } : { status, test_date: today() };
    const f = form(fields, vals);
    const result = row && row.status === 'completed' ? h('div', { class: 'alert ' + (row.flag === 'pass' ? 'ok' : 'err') }, `Result ${num(row.result_value, 1)} ${row.result_unit} · specification ${row.spec_min != null ? '≥ ' + row.spec_min : ''}${row.spec_max != null ? ' ≤ ' + row.spec_max : ''} · ${row.flag.toUpperCase()}${row.params?._derived?.dry_density_gcm3 ? ` · dry density ${row.params._derived.dry_density_gcm3} g/cm³` : ''}`) : null;
    modal({ title: `${row ? row.code : 'New'} · ${K.label}`, size: 'xl', body: h('div', {}, result, f.el), buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Save', cls: 'primary', onClick: async () => {
      const v = f.get({}); const st = v.status || status;
      const params = {}; for (const [k, x] of Object.entries(v)) if (k.startsWith('p_') && x != null) params[k.slice(2)] = x;
      const body = { project_id: v.project_id, test_date: v.test_date, location: v.location, technician: v.technician, equipment_id: v.equipment_id, notes: v.notes, status: st, params, kind };
      if (row) await put('/api/field-tests/' + row.id, body); else await post('/api/field-tests', body);
      toast('Test saved'); reroute();
    } }] });
  };
  const paramCols = { sand_cone: ['layer', 'moisture_pct', 'mdd_gcm3'], density_gauge: ['layer', 'moisture_pct', 'mdd_gcm3'], nuclear_gauge: ['layer', 'moisture_pct', 'mdd_gcm3'], concrete_pour: ['element', 'grade', 'volume_m3', 'concrete_temp_c', 'cubes_cast'], asphalt: ['layer', 'mix_temp_c', 'thickness_mm'] }[kind] || [];
  const label = (k) => (K.params.find((p) => p.key === k) || { label: k }).label.replace(/\s*\(.*\)/, '');
  const g = grid({
    rows, exportName: kind, pageSize: 25, rowClass: (r) => (r.flag === 'fail' ? 'row-bad' : ''), onOpen: (r) => open(r),
    columns: [{ key: 'code', label: 'Test', cls: 'mono', render: (r) => h('b', {}, r.code) }, { key: 'test_date', label: 'Date', type: 'date' }, { key: 'status', label: 'Status', chip: 'ft' }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'location', label: 'Location' },
      ...paramCols.map((k) => ({ key: 'p_' + k, label: label(k), value: (r) => r.params?.[k] ?? '' })),
      ...(['sand_cone', 'density_gauge', 'nuclear_gauge'].includes(kind) ? [{ key: 'dry', label: 'Dry density', type: 'num', value: (r) => r.params?._derived?.dry_density_gcm3 ?? '' }] : []),
      { key: 'result_value', label: K.unit, type: 'num', value: (r) => r.result_value, render: (r) => (r.result_value == null ? '' : h('b', {}, num(r.result_value, 1))) }, { key: 'spec', label: 'Specification', nofilter: true, value: (r) => (r.spec_min != null ? '≥ ' + r.spec_min : r.spec_max != null ? '≤ ' + r.spec_max : '') }, { key: 'flag', label: 'Result', chip: 'flag' }, { key: 'technician_name', label: 'Technician' }, { key: 'asset_tag', label: 'Gauge', cls: 'mono' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (r.status === 'completed' ? h('a', { class: 'btn sm ghost', href: '/print/field-test/' + r.id, target: '_blank', rel: 'noopener', title: 'Print test record' }, icon('print')) : null) },
      { key: 'x2', label: '', nofilter: true, noexport: true, render: (r) => (r.status === 'scheduled' && can('write') ? btn('Complete', 'check', () => open(r, 'completed'), 'sm green') : can('delete') ? btn('', 'trash', async () => { if (await confirmBox('Delete test', `Delete ${r.code}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/field-tests/' + r.id); reroute(); } catch (e) { fail(e); } } }, 'sm ghost danger') : null) }],
    toolbar: [can('write') ? btn(scheduleOnly ? 'Schedule a test' : 'New test', 'plus', () => open(null, scheduleOnly ? 'scheduled' : 'completed'), 'primary', { 'data-new': 1 }) : null], empty: scheduleOnly ? 'No tests scheduled.' : 'No tests recorded yet.',
  });
  root.append(pageHead({ title: scheduleOnly ? 'Schedule · ' + K.label : K.label, sub: 'Results are calculated and compared with the specification automatically. A failing result turns the row red.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Tests recorded', done.length, `${all.length - done.length} scheduled`, 'blue'), kpiCard('Pass rate', done.length ? Math.round((100 * pass) / done.length) + '%' : '—', `${pass} of ${done.length} passed`, pass === done.length ? 'green' : 'orange'), kpiCard(`Average (${K.unit})`, avg == null ? '—' : num(avg, 1), 'completed tests', 'purple'), kpiCard('Failures', done.length - pass, 'out of specification', 'red')), g.el);
}

// ---------- mixes analysis ----------
async function mixes(root) {
  const pours = await get('/api/field-tests?kind=concrete_pour'), asph = await get('/api/field-tests?kind=asphalt');
  const done = pours.filter((p) => p.status === 'completed');
  const byGrade = {}; for (const p of done) { const g = p.params.grade || '—'; (byGrade[g] ||= []).push(p); }
  const gradeRows = Object.entries(byGrade).sort().map(([g, a]) => ({ grade: g, n: a.length, slump: a.reduce((s, x) => s + x.params.slump_mm, 0) / a.length, temp: a.reduce((s, x) => s + x.params.concrete_temp_c, 0) / a.length, vol: a.reduce((s, x) => s + (x.params.volume_m3 || 0), 0), pass: Math.round((100 * a.filter((x) => x.flag === 'pass').length) / a.length) }));
  const byLayer = {}; for (const a of asph.filter((x) => x.status === 'completed')) (byLayer[a.params.layer] ||= []).push(a);
  const layerRows = Object.entries(byLayer).map(([l, a]) => ({ layer: l, n: a.length, comp: a.reduce((s, x) => s + x.params.compaction_pct, 0) / a.length, temp: a.reduce((s, x) => s + x.params.mix_temp_c, 0) / a.length, pass: Math.round((100 * a.filter((x) => x.flag === 'pass').length) / a.length) }));
  const c1 = h('canvas'), c2 = h('canvas');
  root.append(pageHead({ title: 'Mixes analysis', sub: 'Quality of fresh concrete and asphalt across projects: slump, temperature, compaction and pass rates.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Concrete pours', done.length, `${num(gradeRows.reduce((s, r) => s + r.vol, 0), 0)} m³ monitored`, 'amber'), kpiCard('Concrete pass rate', done.length ? Math.round((100 * done.filter((p) => p.flag === 'pass').length) / done.length) + '%' : '—', 'slump & temperature within limits', 'green'), kpiCard('Asphalt checks', asph.filter((x) => x.status === 'completed').length, 'laydown readings', 'slate'), kpiCard('Asphalt pass rate', asph.length ? Math.round((100 * asph.filter((x) => x.flag === 'pass').length) / Math.max(1, asph.filter((x) => x.status === 'completed').length)) + '%' : '—', 'compaction & temperature', 'blue')),
    h('div', { class: 'grid2' }, card('Concrete by grade: mean slump (mm)', h('div', { class: 'chart-box sm' }, c1)), card('Asphalt by layer: mean compaction (%)', h('div', { class: 'chart-box sm' }, c2))),
    h('div', { class: 'grid2', style: { marginTop: '16px' } },
      card('Concrete grades', h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Grade', 'Pours', 'Slump', 'Temp °C', 'Volume m³', 'Pass'].map((x, i) => h('th', { class: i ? 'right' : '' }, x)))), h('tbody', {}, gradeRows.map((r) => h('tr', {}, h('td', {}, h('b', {}, r.grade)), h('td', { class: 'right' }, r.n), h('td', { class: 'right' }, num(r.slump, 0)), h('td', { class: 'right' }, num(r.temp, 1)), h('td', { class: 'right' }, num(r.vol, 0)), h('td', { class: 'right' }, r.pass + '%'))))), { flush: true }),
      card('Asphalt layers', h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Layer', 'Checks', 'Compaction %', 'Mix temp °C', 'Pass'].map((x, i) => h('th', { class: i ? 'right' : '' }, x)))), h('tbody', {}, layerRows.map((r) => h('tr', {}, h('td', {}, h('b', {}, r.layer)), h('td', { class: 'right' }, r.n), h('td', { class: 'right' }, num(r.comp, 1)), h('td', { class: 'right' }, num(r.temp, 0)), h('td', { class: 'right' }, r.pass + '%'))))), { flush: true })));
  const C = await chartDefaults();
  new C(c1, { type: 'bar', data: { labels: gradeRows.map((r) => r.grade), datasets: [{ data: gradeRows.map((r) => Math.round(r.slump)), backgroundColor: css('--amber'), borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } } } });
  new C(c2, { type: 'bar', data: { labels: layerRows.map((r) => r.layer), datasets: [{ data: layerRows.map((r) => +r.comp.toFixed(1)), backgroundColor: css('--slate'), borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { min: 85, max: 100 } } } });
}

// ---------- sample preferences ----------
async function preferences(root) {
  const L = state.meta.lookups;
  const storage = await get('/api/masters/storage_location');
  root.append(pageHead({ title: 'Sample preferences', sub: 'How samples behave in your laboratory: turnaround targets, retention, storage and the standard test library.' }),
    h('div', { class: 'grid3', style: { marginBottom: '16px' } },
      card('Turnaround targets', kv([['Urgent', '2 days'], ['Normal', '7 days'], ['Low', '14 days'], ['Rule', 'Counted from the date the sample is received']])),
      card('Retention & disposal', kv([['Default retention', '90 days after receipt'], ['Early disposal', 'Manager approval required'], ['Hazardous', 'Flagged on the label and in the disposal program']])),
      card('Storage locations', h('div', { class: 'col gap-s' }, h('div', {}, storage.filter((s) => s.active).map((s) => h('span', { class: 'tag' }, s.name))), h('a', { class: 'btn sm', href: '#/masters/storage_location' }, icon('pin'), 'Manage storage locations')))),
    card('Standard test library', h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Test', 'Method', 'Unit', 'Specification', 'Typical sample types'].map((x) => h('th', {}, x)))), h('tbody', {}, L.test_library.map((t) => h('tr', {}, h('td', {}, h('b', {}, t.name)), h('td', {}, t.method), h('td', {}, t.unit), h('td', {}, t.min != null || t.max != null ? `${t.min != null ? '≥ ' + t.min : ''}${t.min != null && t.max != null ? ' and ' : ''}${t.max != null ? '≤ ' + t.max : ''}` : '—'), h('td', {}, t.types.map((x) => h('span', { class: 'tag' }, x))))))), { flush: true }));
}

// ---------- quality control: NCR / CAPA ----------
async function ncrList(root, args) {
  const rows = await get('/api/ncrs');
  const open = rows.filter((r) => r.status !== 'closed');
  const L = state.meta.lookups;
  const create = (preset = {}) => modalForm({
    title: 'Raise non-conformance', size: 'wide', values: preset, submit: 'Raise',
    fields: [{ key: 'title', label: 'What went wrong?', required: true, span: 6 }, { key: 'category', label: 'Category', type: 'select', options: L.ncr_categories, required: true }, { key: 'severity', label: 'Severity', type: 'select', options: L.ncr_severity, default: 'Minor', required: true, allowEmpty: false }, { key: 'source', label: 'Source', type: 'select', options: ['Internal audit', 'Daily review', 'Customer feedback', 'Management review', 'Supplier', 'Other'], default: 'Daily review' },
      { key: 'owner', label: 'Owner', type: 'combo', options: empOptions(), span: 3 }, { key: 'due_date', label: 'Due date', type: 'date', hint: 'Default: 7 / 14 / 30 days by severity', span: 3 }, { key: 'description', label: 'Details', type: 'textarea', span: 6, rows: 3 }],
    onSubmit: async (v) => { const r = await post('/api/ncrs', { ...v, related_entity: preset.related_entity, related_id: preset.related_id }); toast('Non-conformance raised'); location.hash = '#/quality/' + r.id; },
  });
  const g = grid({
    rows, exportName: 'non-conformances', pageSize: 25, onOpen: (r) => (location.hash = '#/quality/' + r.id), rowClass: (r) => (r.overdue ? 'row-bad' : ''),
    columns: [{ key: 'code', label: 'NCR', cls: 'mono', render: (r) => h('b', {}, r.code) }, { key: 'title', label: 'Title', w: 340 }, { key: 'category', label: 'Category' }, { key: 'severity', label: 'Severity', chip: 'sev' }, { key: 'status', label: 'Status', chip: 'ncr' }, { key: 'owner_name', label: 'Owner' }, { key: 'due_date', label: 'Due', type: 'date' }, { key: 'overdue', label: 'Overdue', type: 'bool' }, { key: 'source', label: 'Source' }, { key: 'opened_at', label: 'Opened', value: (r) => fdate(r.opened_at) }],
    toolbar: [can('write') ? btn('Raise non-conformance', 'plus', () => create(args.query.sample ? { related_entity: 'sample', related_id: Number(args.query.sample), category: 'Test result', title: 'Out-of-specification result on sample ' + args.query.sample } : {}), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await get('/api/ncrs'));
  root.append(pageHead({ title: 'Quality control', sub: 'Non-conformances and corrective / preventive actions (ISO/IEC 17025 clause 7.10 & 8.7): raise, investigate, fix, verify, close.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Open', open.length, 'not yet closed', 'red'), kpiCard('Overdue', rows.filter((r) => r.overdue).length, 'past due date', 'orange'), kpiCard('Major / critical open', open.filter((r) => r.severity !== 'Minor').length, 'need management attention', 'purple'), kpiCard('Closed', rows.length - open.length, 'verified effective', 'green')), g.el);
}
async function ncrDetail(root, id) {
  const n = await get('/api/ncrs/' + id);
  const reload = () => reroute();
  const steps = ['open', 'investigating', 'action', 'closed'];
  const idx = steps.indexOf(n.status);
  const f = form([
    { key: 'owner', label: 'Owner', type: 'combo', options: empOptions(), span: 3 }, { key: 'due_date', label: 'Due date', type: 'date', span: 3 },
    { key: 'root_cause', label: 'Root cause (5 whys)', type: 'textarea', span: 6, rows: 3 }, { key: 'corrective_action', label: 'Corrective action', type: 'textarea', span: 3, rows: 3 }, { key: 'preventive_action', label: 'Preventive action', type: 'textarea', span: 3, rows: 3 },
    { key: 'effectiveness', label: 'Effectiveness verification', type: 'textarea', span: 6, rows: 2, hint: 'How you confirmed the problem did not come back' },
  ], n);
  if (n.status === 'closed') f.el.querySelectorAll('input,select,textarea').forEach((x) => (x.disabled = true));
  const act = (a, label, ic, cls, cap) => (can(cap || 'write') ? btn(label, ic, async () => { try { await post(`/api/ncrs/${id}/action/${a}`, f.get()); toast('Updated'); reload(); } catch (e) { fail(e); } }, cls) : null);
  const acts = [n.status === 'open' ? act('investigate', 'Start investigation', 'search', 'primary') : null, n.status === 'investigating' ? act('plan', 'Submit action plan', 'check', 'primary') : null, n.status === 'action' ? act('close', 'Verify & close', 'check', 'green', 'config') : null, n.status === 'closed' ? act('reopen', 'Reopen', 'undo', '', 'config') : null,
    n.status !== 'closed' && can('write') ? btn('Save notes', 'check', async () => { try { await put('/api/ncrs/' + id, f.get()); toast('Saved'); reload(); } catch (e) { fail(e); } }) : null, filesBtn('ncr', id, n.code, 'Evidence files'), printBtn('ncr', id, 'Print NCR form')];
  root.append(pageHead({ crumbs: [{ label: 'Quality control', href: '#/quality' }, { label: n.code }], title: n.title, chips: [chip('ncr', n.status), chip('sev', n.severity), n.overdue ? h('span', { class: 'chip red' }, 'Overdue') : null], sub: `${n.category} · ${n.source || ''} · raised ${fdate(n.opened_at)} by ${n.opened_by}`, actions: acts }));
  root.append(h('div', { class: 'stagebar', style: { marginBottom: '16px' } }, steps.map((s, i) => h('div', { class: i <= idx ? 'on' : '', style: i <= idx ? { background: 'var(--primary-soft)', color: 'var(--primary)' } : {} }, ['1 · Raised', '2 · Investigation', '3 · Action plan', '4 · Closed'][i]))));
  root.append(h('div', { class: 'split' }, h('div', { class: 'col', style: { gap: '16px' } }, card('Description', h('div', { style: { whiteSpace: 'pre-wrap' } }, n.description || '—')), card('Investigation & action', f.el), commentsPanel('ncr', id)),
    h('div', { class: 'col', style: { gap: '16px' } }, card('Details', kv([['Owner', n.owner_name], ['Due', fdate(n.due_date)], ['Related', n.related_entity ? `${n.related_entity} #${n.related_id}` : ''], ['Closed', n.closed_at ? `${fdate(n.closed_at)} by ${n.closed_by}` : '']])))));
}
