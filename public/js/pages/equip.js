// Equipment hub: register, equipment page (calibration history, traceability, schedule, connection), calibration programme, instrument hub, field data viewer.
import { h, icon, get, post, put, del, api, toast, fail, confirmBox, askText, chip, money, num, fdate, fdt, ago, today, addDays, modal, qs, downloadCsv, downloadXls } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, reroute, refreshMeta, empOptions } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, kpiCard, barList, commentsPanel, copyText, alertBox, emptyState } from '../ui.js';
import { openActivity } from './activity.js';
import { openEquipmentForm, recordEvent } from './equip-form.js';
import { colGrid } from './cfg-kit.js';

let chartLib;
export const loadChart = () => chartLib || (chartLib = new Promise((res, rej) => { if (window.Chart) return res(window.Chart); const s = document.createElement('script'); s.src = '/vendor/chart.js'; s.onload = () => res(window.Chart); s.onerror = () => rej(new Error('Chart library failed to load')); document.head.append(s); }));
const css = (v) => window.__css(v);
export async function chartDefaults() { const C = await loadChart(); C.defaults.font.family = getComputedStyle(document.body).fontFamily; C.defaults.color = css('--muted'); C.defaults.borderColor = css('--line'); return C; }

export const pages = {
  equipment: (root, args) => (args.segs[0] ? detail(root, Number(args.segs[0])) : list(root)),
  calibration: (root, args) => calibration(root, args.segs[0] || 'schedule'),
  instruments, datasets: (root, args) => (args.segs[0] ? datasetView(root, Number(args.segs[0])) : datasetList(root)),
};
export default (root, args) => pages[args.name](root, args);

// ---------- helpers ----------
const calText = (e) => (e.next_cal ? (e.days_to_cal < 0 ? `expired ${-e.days_to_cal} d ago` : `${e.days_to_cal} d left`) : 'no schedule');
const calTone = (s) => ({ valid: 'green', 'due soon': 'orange', overdue: 'red', 'n/a': 'gray' }[s] || 'gray');
const dot = (online, lastSeen) => h('span', { title: lastSeen ? 'Last seen ' + ago(lastSeen) : 'Never connected', style: { display: 'inline-flex', alignItems: 'center', gap: '6px' } }, h('i', { style: { width: '9px', height: '9px', borderRadius: '50%', background: online ? 'var(--green)' : lastSeen ? 'var(--orange)' : 'var(--line)', boxShadow: online ? '0 0 0 3px color-mix(in srgb,var(--green) 25%,transparent)' : 'none' } }), online ? 'Online' : lastSeen ? ago(lastSeen) : '—');

// ---------- equipment register ----------
async function list(root) {
  let rows = await get('/api/equipment');
  const f = { kind: '', dept: '', type: '', status: '' };
  const filtered = () => rows.filter((r) => (!f.kind || (r.kind || 'Field') === f.kind) && (!f.dept || r.department === f.dept) && (!f.type || r.eq_type === f.type) && (!f.status || r.status === f.status));
  const by = (fn) => rows.filter(fn).length;
  const maintState = (r) => (!r.next_maint ? 'n/a' : r.next_maint < today() ? 'overdue' : r.next_maint <= addDays(today(), 30) ? 'due soon' : 'valid');
  const kpis = h('div', { class: 'grid6', style: { marginBottom: '16px' } },
    kpiCard('Instruments', rows.length, `${by((r) => r.kind === 'Laboratory')} laboratory · ${by((r) => r.kind !== 'Laboratory')} field`, 'blue'),
    kpiCard('Calibration valid', by((r) => r.status === 'Active' && r.cal_state === 'valid'), 'within certificate', 'green'),
    kpiCard('Due in 30 days', by((r) => r.status === 'Active' && r.cal_state === 'due soon'), 'book calibration', 'orange'),
    kpiCard('Overdue', by((r) => r.status === 'Active' && r.cal_state === 'overdue'), 'cannot be assigned', 'red'),
    kpiCard('Out of service', by((r) => r.status !== 'Active'), 'repair / inactive', 'slate'),
    kpiCard('Connected now', by((r) => r.online), 'streaming to Alpha', 'teal', { href: can('config') ? '#/instruments' : null }));
  const cols = [
    { key: 'asset_tag', label: 'Asset tag', cls: 'mono', w: 100, always: true, render: (r) => h('b', {}, r.asset_tag) }, { key: 'id', label: 'Id', cls: 'mono' }, { key: 'alt_id', label: 'Alternative Id', cls: 'mono' }, { key: 'legacy_id', label: 'Legacy Id' },
    { key: 'description', label: 'Description', w: 250, always: true }, { key: 'eq_type', label: 'Type' }, { key: 'make', label: 'Make' }, { key: 'kind', label: 'Kind', value: (r) => r.kind || 'Field', render: (r) => h('span', { class: 'chip ' + (r.kind === 'Laboratory' ? 'purple' : 'blue') }, r.kind || 'Field') },
    { key: 'model', label: 'Model' }, { key: 'serial_no', label: 'Serial #', cls: 'mono' }, { key: 'size', label: 'Size' }, { key: 'is_master', label: 'Master', type: 'bool' }, { key: 'manufacturer', label: 'Manufacturer' }, { key: 'department', label: 'Department' },
    { key: 'custodian_name', label: 'Custodian' }, { key: 'project_name', label: 'Project' }, { key: 'location', label: 'Location' }, { key: 'status', label: 'Status', chip: 'eq' },
    { key: 'cal_state', label: 'Calibration status', chip: 'cal' }, { key: 'maint_state', label: 'Maintenance status', value: maintState, chip: 'cal' },
    { key: 'last_cal', label: 'Last calibration', type: 'date' }, { key: 'next_cal', label: 'Next calibration', type: 'date' }, { key: 'days_to_cal', label: 'Days left', type: 'num', value: (r) => r.days_to_cal },
    { key: 'last_maint', label: 'Last maintenance', type: 'date' }, { key: 'next_maint', label: 'Next maintenance', type: 'date' },
    { key: 'range_capacity', label: 'Range / capacity', value: (r) => [r.range_capacity, r.range_unit].filter(Boolean).join(' ') }, { key: 'resolution', label: 'Resolution', value: (r) => [r.resolution, r.resolution_unit].filter(Boolean).join(' ') }, { key: 'tolerance', label: 'Tolerance', value: (r) => [r.tolerance, r.tolerance_basis].filter(Boolean).join(' ') },
    { key: 'cal_cert_no', label: 'Last certificate', cls: 'mono' }, { key: 'cal_provider', label: 'Calibration provider' }, { key: 'usage_count', label: 'Uses', type: 'num' }, { key: 'dataset_count', label: 'Datasets', type: 'num' }, { key: 'file_count', label: 'Files', type: 'num' },
    { key: 'online', label: 'Link', value: (r) => (r.online ? 1 : r.last_seen ? 0 : -1), nofilter: true, render: (r) => (r.conn_mode === 'API' ? dot(r.online, r.last_seen) : h('span', { class: 'muted' }, 'Manual')) },
    { key: 'x', label: '', nofilter: true, noexport: true, always: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, h('a', { class: 'btn sm ghost', href: `/print/equipment/${r.id}`, target: '_blank', rel: 'noopener', title: 'Print calibration label with QR' }, icon('qr'))) },
  ];
  const exportXls = () => { const c = cols.filter((x) => !x.noexport && x.label); downloadXls('equipment', 'Equipment register', c.map((x) => x.label), g.visible().map((r) => c.map((x) => { const v = x.value ? x.value(r) : r[x.key]; return x.type === 'bool' ? (v ? 'Yes' : 'No') : v ?? ''; }))); };
  const g = colGrid({
    key: 'equipment', columns: cols, defaults: ['id', 'alt_id', 'eq_type', 'kind', 'model', 'serial_no', 'custodian_name', 'department', 'status', 'cal_state', 'last_cal', 'next_cal', 'days_to_cal', 'maint_state', 'next_maint', 'usage_count', 'online'],
    rows: filtered(), exportName: 'equipment', pageSize: 50, onOpen: (r) => (location.hash = '#/equipment/' + r.id),
    rowClass: (r) => (r.status === 'Active' && r.cal_state === 'overdue' ? 'row-bad' : ''),
    toolbar: [can('config') ? btn('Register equipment', 'plus', () => openEquipmentForm(null, (id, closing) => (closing ? (location.hash = '#/equipment/' + id) : g.reload())), 'primary', { 'data-new': 1 }) : null, btn('Export to Excel', 'download', () => exportXls(), 'sm')],
  });
  const draw = () => g.setRows(filtered());
  g.reload = async () => { rows = await get('/api/equipment'); draw(); };
  const depts = [...new Set(rows.map((r) => r.department).filter(Boolean))], types = [...new Set(rows.map((r) => r.eq_type).filter(Boolean))].sort();
  const sel = (label, items, key) => h('label', { class: 'cfg-filter' }, h('span', { class: 'muted' }, label), (() => { const s = h('select', { class: 'inp sm' }, h('option', { value: '' }, 'All'), ...items.map((x) => h('option', { value: x }, x))); s.onchange = () => { f[key] = s.value; draw(); }; return s; })());
  const pills = h('div', { class: 'pill-nav' }, [['', 'All'], ['Field', 'Field'], ['Laboratory', 'Laboratory']].map(([v, l]) => h('button', { class: v === f.kind ? 'on' : '', onclick: (e) => { f.kind = v; pills.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); draw(); } }, l)));
  root.append(pageHead({ title: 'Equipment register', sub: 'Every field and laboratory instrument with calibration status, usage and connection. Filter by department, open an instrument for its full history and traceability, or print its calibration label.' }), kpis,
    h('div', { class: 'row wrap cfg-filters' }, pills, sel('Department', depts, 'dept'), sel('Type', types, 'type'), sel('Status', ['Active', 'Out of service', 'Under repair', 'Inactive', 'Undefined'], 'status')), g.el);
}

// ---------- equipment page ----------
async function detail(root, id) {
  const e = await get('/api/equipment/' + id);
  const reload = () => reroute();
  let tab = 'overview';
  const calPct = e.next_cal && e.last_cal ? Math.max(0, Math.min(100, Math.round(((Date.now() - new Date(e.last_cal)) / (new Date(e.next_cal) - new Date(e.last_cal))) * 100))) : 0;
  const acts = [
    can('config') ? btn('Record calibration', 'award', () => recordEvent(e, 'calibration', reload), 'primary') : null,
    can('config') ? btn('Maintenance', 'hammer', () => recordEvent(e, 'maintenance', reload)) : null,
    can('config') ? btn('Edit', 'edit', () => openEquipmentForm(e, reload)) : null,
    h('a', { class: 'btn', href: `/print/equipment/${id}`, target: '_blank', rel: 'noopener' }, icon('qr'), 'Label'),
    h('a', { class: 'btn', href: `/print/equipment-history/${id}`, target: '_blank', rel: 'noopener' }, icon('print'), 'History sheet'),
    filesBtn('equipment', id, e.asset_tag, 'Certificates & files'),
    can('delete') ? btn('Delete', 'trash', async () => { if (await confirmBox('Delete equipment', `Delete ${e.asset_tag}? Its history stays in reports that used it only if you deactivate instead.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/equipment/' + id); toast('Deleted'); location.hash = '#/equipment'; } catch (er) { fail(er); } } }, 'danger') : null,
  ];
  root.append(pageHead({ crumbs: [{ label: 'Equipment', href: '#/equipment' }, { label: e.asset_tag }], title: e.description, sub: [e.model, e.manufacturer, e.serial_no ? 'S/N ' + e.serial_no : null].filter(Boolean).join(' · '), chips: [chip('eq', e.status), chip('cal', e.cal_state), h('span', { class: 'chip ' + (e.kind === 'Laboratory' ? 'purple' : 'blue') }, e.kind || 'Field')], actions: acts }));
  if (e.status === 'Active' && e.cal_state === 'overdue') root.append(alertBox('err', icon('alert'), h('div', {}, h('b', {}, 'Calibration expired on ' + e.next_cal + '. '), 'Alpha blocks new assignments and lab results with this instrument until a valid calibration is recorded.')));
  else if (e.status !== 'Active') root.append(alertBox('warn', icon('alert'), `This instrument is "${e.status}" and cannot be assigned to new activities.`));
  const ring = h('div', { class: 'gauge-box' }, h('div', { style: { width: '74px', height: '74px', borderRadius: '50%', background: `conic-gradient(var(--${calTone(e.cal_state)}) ${calPct}%, var(--line2) 0)`, display: 'grid', placeItems: 'center' } }, h('div', { style: { width: '56px', height: '56px', borderRadius: '50%', background: 'var(--panel)', display: 'grid', placeItems: 'center', fontWeight: 700 } }, calPct + '%')), h('div', {}, h('b', {}, calText(e)), h('div', { class: 'muted' }, `Next: ${e.next_cal || '—'}`), h('div', { class: 'muted' }, `Last: ${e.last_cal || '—'}`)));
  root.append(h('div', { class: 'grid4', style: { marginBottom: '16px' } },
    h('div', { class: 'card kpi', style: { '--c': `var(--${calTone(e.cal_state)})` } }, h('div', { class: 'l' }, 'Calibration'), ring),
    kpiCard('Utilization (90 days)', `${e.used_days_90} d`, `${Math.round((100 * e.used_days_90) / 90)}% of days in the field`, 'blue'),
    kpiCard('Recorded uses', e.usage_count, `${e.usage.length} activities · ${e.labUsage.length} lab tests`, 'purple'),
    h('div', { class: 'card kpi', style: { '--c': `var(--${e.online ? 'green' : 'slate'})` } }, h('div', { class: 'l' }, 'Connection'), h('div', { class: 'v', style: { fontSize: '19px', marginTop: '8px' } }, e.conn_mode === 'API' ? dot(e.online, e.last_seen) : 'Manual entry'), h('div', { class: 's' }, `${e.dataset_count} dataset(s) captured`))));
  const TABS = [['overview', 'Overview'], ['history', 'Calibration & maintenance'], ['usage', 'Usage & traceability'], ['schedule', 'Schedule'], ['data', 'Data & connection'], ['notes', 'Notes & files']];
  const tabsEl = h('div', { class: 'tabs' }), panel = h('div');
  const draw = () => { tabsEl.replaceChildren(...TABS.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; draw(); } }, l))); panel.replaceChildren(); ({ overview, history, usage, schedule, data, notes }[tab])(); };
  root.append(tabsEl, panel);

  async function overview() {
    const qr = h('img', { class: 'qr-box', src: '/api/qr?text=' + encodeURIComponent(`${location.origin}/#/equipment/${id}`), width: 120, height: 120, alt: 'QR code' });
    const chartCanvas = h('canvas');
    panel.append(h('div', { class: 'split' },
      h('div', { class: 'col', style: { gap: '16px' } },
        card('Identity', kv([['Asset tag', e.asset_tag], ['Alternative ID', e.alt_id], ['Legacy ID', e.legacy_id], ['Type', e.eq_type], ['Make', e.make], ['Serial no.', e.serial_no], ['Size', e.size], ['Master equipment', e.is_master ? 'Yes' : ''], ['Model', e.model], ['Manufacturer', e.manufacturer], ['Custodian', e.custodian_name], ['Project', e.project_name], ['Location', e.location], ['Department', e.department], ['Suitable for', e.methods ? h('span', {}, e.methods.split(',').map((m) => h('span', { class: 'tag' }, m.trim()))) : 'Any method']])),
        card('Measurement', kv([['Range / capacity', [e.range_capacity, e.range_unit].filter(Boolean).join(' ')], ['Resolution', [e.resolution, e.resolution_unit].filter(Boolean).join(' ')], ['Tolerance', [e.tolerance, e.tolerance_basis].filter(Boolean).join(' · ')], ['Uncertainty', e.uncertainty != null ? `± ${e.uncertainty} ${e.uncertainty_unit || ''}` : ''], ['Traceability', e.traceability], ['Display', e.display_type]])),
        card('Purchase & service', kv([['Supplier', e.supplier], ['Purchased', fdate(e.purchase_date)], ['Price', e.purchase_price ? money(e.purchase_price) + ' SAR' : ''], ['Purchase note', e.purchase_note], ['In service', fdate(e.in_service_date)], ['Retired', fdate(e.retired_date)], ['Notes', e.notes]])),
        card('Monthly use (last 12 months)', h('div', { class: 'chart-box sm' }, chartCanvas))),
      h('div', { class: 'col', style: { gap: '16px' } },
        card('Calibration programme', kv([['Method', e.cal_method], ['Procedure no.', e.cal_procedure_no], ['Schedule', e.cal_occurrence || (e.cal_freq_months + ' months')], ['Last calibration', fdate(e.last_cal)], ['Next due', e.next_cal ? h('b', { style: { color: `var(--${calTone(e.cal_state)})` } }, fdate(e.next_cal)) : '—'], ['Calibrated', e.cal_external ? 'Externally' + (e.cal_provider ? ' by ' + e.cal_provider : '') : (e.cal_internal_by ? 'Internally by ' + e.cal_internal_by : '')], ['Certificate', e.cal_cert_no], ['Status', e.cal_status], ['Reminder', e.cal_reminder ? 'On' : 'Off']])),
        card('Maintenance programme', kv([['Procedure', e.maint_procedure], ['Schedule', e.maint_occurrence || (e.maint_freq_months + ' months')], ['Last maintenance', fdate(e.last_maint)], ['Next maintenance', fdate(e.next_maint)], ['Status', e.maint_status], ['Reminder', e.maint_reminder ? 'On' : 'Off']])),
        card('Identification label', h('div', { class: 'row' }, qr, h('div', { class: 'muted' }, 'Scan to open this instrument. Print the calibration sticker and fix it on the case.'))))));
    const C = await chartDefaults();
    new C(chartCanvas, { type: 'bar', data: { labels: e.monthly.map((m) => m.m), datasets: [{ label: 'Activities', data: e.monthly.map((m) => m.n), backgroundColor: css('--primary'), borderRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
  }

  function history() {
    const ICON = { calibration: ['award', 'green'], maintenance: ['hammer', 'amber'], repair: ['tool', 'orange'], inspection: ['check', 'blue'], note: ['message', 'slate'] };
    panel.append(h('div', { class: 'split' },
      card(`History (${e.events.length})`, e.events.length ? h('div', { class: 'timeline' }, e.events.map((ev) => { const [ic, tn] = ICON[ev.kind] || ICON.note; return h('div', { class: 'tl', style: { '--tone': `var(--${ev.result === 'fail' ? 'red' : tn})` } }, h('div', { class: 'row wrap' }, h('b', {}, ev.kind[0].toUpperCase() + ev.kind.slice(1)), ev.result ? h('span', { class: 'chip ' + (ev.result === 'fail' ? 'red' : ev.result === 'adjusted' || ev.result === 'in repair' ? 'orange' : 'green') }, ev.result) : null, h('small', { class: 'muted' }, fdate(ev.event_date)), can('delete') ? btn('', 'x', async () => { if (await confirmBox('Delete event', 'Remove this entry from the history?', { danger: true, okLabel: 'Delete' })) { try { await del('/api/equipment-events/' + ev.id); reload(); } catch (er) { fail(er); } } }, 'sm ghost', { style: { marginLeft: 'auto' } }) : null),
        h('small', {}, [ev.performed_by, ev.vendor, ev.cert_no ? 'Cert ' + ev.cert_no : null, ev.report_no ? 'Report ' + ev.report_no : null, ev.ncr_no ? 'NCR ' + ev.ncr_no : null, ev.due_date ? 'next due ' + ev.due_date : null, ev.cost ? money(ev.cost) + ' SAR' : null].filter(Boolean).join(' · ')), ev.notes ? h('div', {}, ev.notes) : null); })) : emptyState('award', 'No history yet', 'Record the first calibration to start the traceable history.')),
      h('div', { class: 'col', style: { gap: '12px' } }, can('config') ? card('Record', h('div', { class: 'col gap-s' }, ...[['calibration', 'Calibration', 'award'], ['maintenance', 'Maintenance / service', 'hammer'], ['repair', 'Repair', 'tool'], ['inspection', 'Inspection / intermediate check', 'check'], ['note', 'Note', 'message']].map(([k, l, ic]) => btn(l, ic, () => recordEvent(e, k, reload), '', { style: { justifyContent: 'flex-start' } })))) : null)));
  }

  function usage() {
    const impactBtn = btn('Impact analysis', 'alert', () => impact(e), 'orange sm');
    const field = grid({
      rows: e.usage, pageSize: 25, exportName: e.asset_tag + '-usage', filters: false, onOpen: (r) => openActivity(r.item_id),
      columns: [{ key: 'report_no', label: 'Report no.', cls: 'mono' }, { key: 'description', label: 'Activity', w: 230 }, { key: 'order_number', label: 'Order', cls: 'mono' }, { key: 'customer_name', label: 'Customer', w: 160 }, { key: 'actual_end', label: 'Completed', type: 'date' }, { key: 'performed_by', label: 'Performed by' }, { key: 'purpose', label: 'Purpose' }, { key: 'datasets', label: 'Data', type: 'num' }, { key: 'report_status', label: 'Report', chip: 'report' }],
      toolbar: [h('b', {}, 'Field activities'), impactBtn], empty: 'This instrument has not been assigned to any activity yet.',
    });
    const lab = grid({
      rows: e.labUsage, pageSize: 25, exportName: e.asset_tag + '-lab', filters: false, onOpen: (r) => (location.hash = '#/samples/' + r.sample_id),
      columns: [{ key: 'sample_code', label: 'Sample', cls: 'mono' }, { key: 'test_name', label: 'Test', w: 200 }, { key: 'sample_type', label: 'Type' }, { key: 'project_name', label: 'Project', w: 180 }, { key: 'result_value', label: 'Result', type: 'num', render: (r) => (r.result_value == null ? '' : `${num(r.result_value, 3)} ${r.unit || ''}`) }, { key: 'flag', label: 'Flag', chip: 'flag' }, { key: 'tested_at', label: 'Tested', type: 'date' }, { key: 'analyst', label: 'Analyst' }],
      toolbar: [h('b', {}, 'Laboratory tests')], empty: 'No laboratory tests recorded with this instrument.',
    });
    panel.append(h('div', { class: 'col', style: { gap: '16px' } }, field.el, lab.el));
  }

  function schedule() {
    panel.append(card('Upcoming bookings', e.upcoming.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Dates', 'Activity', 'Order', 'Project', 'Crew'].map((x) => h('th', {}, x)))),
      h('tbody', {}, e.upcoming.map((u) => h('tr', { style: { cursor: 'pointer' }, onclick: () => openActivity(u.item_id) }, h('td', { class: 'nowrap' }, `${fdate(u.sched_start)} → ${fdate(u.sched_end)}`), h('td', {}, u.description), h('td', { class: 'mono' }, u.order_number), h('td', {}, u.project_name), h('td', {}, u.performed_by || '—'))))) : emptyState('cal', 'No upcoming bookings', 'Assign this instrument to scheduled activities to see them here.'), { flush: !!e.upcoming.length }),
      h('div', { style: { marginTop: '12px' } }, h('a', { class: 'btn', href: '#/schedule' }, icon('cal'), 'Open the crew & equipment timeline')));
  }

  function data() {
    const keysCard = card('Instrument connection', h('div', { class: 'col' },
      h('div', { class: 'row wrap' }, e.conn_mode === 'API' ? dot(e.online, e.last_seen) : h('span', { class: 'chip gray' }, 'Manual entry'), h('span', { class: 'muted' }, e.last_seen ? 'Last contact ' + ago(e.last_seen) : 'Never connected')),
      e.keys.length ? h('div', { class: 'col gap-s' }, e.keys.map((k) => h('div', { class: 'row' }, h('span', { class: 'mono' }, k.prefix + '…'), h('b', {}, k.name), h('span', { class: 'chip ' + (k.active ? 'green' : 'gray') }, k.active ? 'active' : 'revoked'), h('span', { class: 'muted grow' }, `${k.calls} call(s) · ${k.last_used ? ago(k.last_used) : 'unused'}`)))) : h('div', { class: 'muted' }, 'No API connection is set up. Create one so the instrument or a field laptop can push readings straight into the matching activity.'),
      h('div', { class: 'row wrap' }, can('config') ? btn('New connection', 'plug', () => newConnection(e, reload), 'primary sm') : null, can('config') ? h('a', { class: 'btn sm', href: '#/instruments' }, icon('radio'), 'Instrument hub') : null)));
    const sim = can('write') ? card('Try it: simulate a live capture', h('div', { class: 'col' }, h('p', { class: 'muted', style: { margin: 0 } }, 'Pick an activity this instrument is assigned to. Alpha will receive a synthetic dataset exactly as a connected instrument would send it.'),
      h('div', { class: 'row' }, (() => { const open = e.usage.filter((u) => u.report_status !== 'approved'); const sel = h('select', { class: 'inp' }, ...open.slice(0, 40).map((u) => h('option', { value: u.item_id }, `${u.report_no} · ${u.description.slice(0, 60)}`))); return [sel, btn('Simulate capture', 'radio', async () => { if (!sel.value) return fail(new Error('This instrument has no open activity')); try { const r = await post(`/api/equipment/${id}/simulate`, { item_id: Number(sel.value) }); toast(`Received ${r.rows} readings (quality ${r.qc.score}/100)`); reload(); } catch (er) { fail(er); } }, 'primary')]; })()))) : null;
    const dsGrid = grid({ rows: e.datasets, filters: false, pageSize: 10, onOpen: (r) => (location.hash = '#/datasets/' + r.id), columns: [{ key: 'name', label: 'Dataset', w: 260 }, { key: 'report_no', label: 'Activity', cls: 'mono' }, { key: 'source', label: 'Source', render: (r) => h('span', { class: 'chip ' + (r.source === 'instrument' ? 'teal' : 'gray') }, r.source === 'instrument' ? 'Instrument' : 'Upload') }, { key: 'row_count', label: 'Rows', type: 'num' }, { key: 'score', label: 'Quality', value: (r) => r.qc.score, render: (r) => (r.qc.score != null ? r.qc.score + '/100' : '') }, { key: 'created_at', label: 'Captured', value: (r) => fdt(r.created_at) }], toolbar: [h('b', {}, 'Captured datasets')], empty: 'No data captured from this instrument yet.' });
    panel.append(h('div', { class: 'split' }, h('div', { class: 'col', style: { gap: '16px' } }, dsGrid.el), h('div', { class: 'col', style: { gap: '16px' } }, keysCard, sim)));
  }
  function notes() { panel.append(h('div', { class: 'split' }, commentsPanel('equipment', id, { title: 'Notes & discussion' }), card('Certificates & manuals', h('div', { class: 'col' }, h('p', { class: 'muted', style: { margin: 0 } }, 'Attach calibration certificates, manuals and maintenance records. They stay with the instrument.'), filesBtn('equipment', id, e.asset_tag, 'Open file manager'))))); }
  draw();
}

// ---------- impact analysis ----------
async function impact(e) {
  const from = h('input', { type: 'date', class: 'inp sm', value: addDays(today(), -180) }), to = h('input', { type: 'date', class: 'inp sm', value: today() });
  const out = h('div');
  const run = async () => {
    out.replaceChildren(h('div', { class: 'loading' }, h('span', { class: 'spin' })));
    const r = await get(`/api/equipment/${e.id}/impact` + qs({ from: from.value, to: to.value }));
    const delivered = r.field.filter((x) => x.delivered).length;
    out.replaceChildren(
      h('div', { class: 'grid3', style: { marginBottom: '12px' } }, kpiCard('Field reports affected', r.field.length, `${delivered} already delivered to customers`, 'orange'), kpiCard('Lab results affected', r.lab.length, 'tested with this instrument', 'purple'), kpiCard('Customers to inform', new Set([...r.field.map((x) => x.customer_name), ...r.lab.map((x) => x.customer_name)]).size, 'distinct customers', 'red')),
      h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Type', 'Reference', 'Work', 'Customer', 'Date', 'Status'].map((x) => h('th', {}, x)))),
        h('tbody', {}, [...r.field.map((x) => h('tr', {}, h('td', {}, 'Field'), h('td', { class: 'mono' }, x.report_no), h('td', {}, x.description), h('td', {}, x.customer_name), h('td', {}, fdate(x.actual_end)), h('td', {}, x.report_id ? chip('report', x.report_status) : h('span', { class: 'muted' }, 'no report'), x.delivered ? h('span', { class: 'chip blue', style: { marginLeft: '6px' } }, 'delivered') : null))),
          ...r.lab.map((x) => h('tr', {}, h('td', {}, 'Lab'), h('td', { class: 'mono' }, x.sample_code), h('td', {}, `${x.test_name} = ${num(x.result_value, 3)} ${x.unit || ''}`), h('td', {}, x.customer_name), h('td', {}, fdate(x.tested_at)), h('td', {}, chip('flag', x.flag || 'n/a'))))])),
      h('div', { style: { marginTop: '12px' } }, btn('Export list (CSV)', 'download', () => downloadCsv(`impact-${e.asset_tag}`, [{ label: 'Type', key: 't' }, { label: 'Reference', key: 'ref' }, { label: 'Work', key: 'w' }, { label: 'Customer', key: 'c' }, { label: 'Date', key: 'd' }], [...r.field.map((x) => ({ t: 'Field', ref: x.report_no, w: x.description, c: x.customer_name, d: x.actual_end })), ...r.lab.map((x) => ({ t: 'Lab', ref: x.sample_code, w: x.test_name, c: x.customer_name, d: x.tested_at }))]), 'sm')));
  };
  modal({ title: `Impact analysis · ${e.asset_tag}`, size: 'xl', body: h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, 'If an instrument is found out of tolerance, every result produced since its last good calibration is suspect. This lists them so you can re-test or inform the customer.'), h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, h('span', { class: 'muted' }, 'Results completed between'), from, h('span', { class: 'muted' }, 'and'), to, btn('Analyse', 'search', run, 'primary sm')), out), buttons: [{ label: 'Close', onClick: () => {} }] });
  run();
}

// ---------- new API connection ----------
export function newConnection(eq, done) {
  const f = form([{ key: 'name', label: 'Connection name', required: true, span: 4, placeholder: 'e.g. ERT meter – field laptop 2' }, { key: 'equipment_id', label: 'Bind to instrument', type: 'combo', options: state.meta.equipment_options || [], span: 2 }], { name: eq ? `${eq.description} · field link` : '', equipment_id: eq ? eq.id : null });
  get('/api/equipment').then((rows) => f.ctl.equipment_id.setOptions(rows.map((r) => ({ value: r.id, label: `${r.asset_tag} · ${r.description}` }))));
  modal({
    title: 'New instrument connection', size: 'wide', body: h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, 'A connection is an API key. Load it into the instrument software, a field laptop script or a data logger so readings arrive in Alpha automatically.'), f.el),
    buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Create key', cls: 'primary', closes: false, onClick: async ({ close }) => { const r = await post('/api/api-keys', f.get()); close(); showKey(r.key, f.get().name); done && done(); } }],
  });
}
function showKey(key, name) {
  const base = location.origin;
  const curl = `curl -X POST ${base}/api/ingest/datasets \\\n  -H "X-Alpha-Key: ${key}" -H "Content-Type: application/json" \\\n  -d '{"activity":"ALP-R-26-00012","name":"ERT line 3","csv":"Position_m,Depth_m,Resistivity\\n0,2.4,61.2\\n5,2.4,58.9"}'`;
  const py = `import requests\nrequests.post("${base}/api/ingest/datasets",\n  headers={"X-Alpha-Key": "${key}"},\n  json={"activity": "ALP-R-26-00012", "name": "ERT line 3",\n        "csv": open("line3.csv").read()})`;
  const box = (t) => h('pre', { style: { background: 'var(--panel2)', border: '1px solid var(--line)', borderRadius: '10px', padding: '12px', fontSize: '12px', overflow: 'auto', margin: '6px 0 10px' } }, t);
  modal({ title: 'Copy your API key now', size: 'wide', body: h('div', {}, alertBox('warn', icon('lock'), 'This key is shown only once. Alpha stores a hash, so it cannot be shown again. If you lose it, revoke the connection and create a new one.'),
    h('label', { class: 'lb' }, name), h('div', { class: 'row' }, h('input', { class: 'inp mono', readonly: true, value: key, onclick: (e) => e.target.select() }), btn('Copy', 'copy', () => copyText(key), 'primary')),
    h('h4', { style: { margin: '16px 0 4px' } }, 'Send a dataset (curl)'), box(curl), h('h4', { style: { margin: '0 0 4px' } }, 'Send a dataset (Python)'), box(py),
    h('p', { class: 'muted', style: { marginBottom: 0 } }, 'Also available: POST /api/ingest/heartbeat (keeps the instrument "online") and GET /api/ingest/ping (test the key). The activity is identified by its report number.')), buttons: [{ label: 'I have saved the key', cls: 'primary', onClick: () => {} }] });
}

// ---------- calibration programme ----------
async function calibration(root, mode) {
  if (mode === 'records') return records(root, 'calibration', 'Calibration records', 'Every calibration performed, with certificate, result and next due date.');
  const rows = await get('/api/equipment');
  const maint = mode === 'maintenance';
  if (maint) return maintenance(root, rows);
  const act = rows.filter((r) => r.status === 'Active' || r.status === 'Under repair');
  const due = [...act].sort((a, b) => (a.next_cal || '9999').localeCompare(b.next_cal || '9999'));
  const by = (s) => act.filter((r) => r.cal_state === s).length;
  const months = {}; for (const r of act) if (r.next_cal) months[r.next_cal.slice(0, 7)] = (months[r.next_cal.slice(0, 7)] || 0) + 1;
  const labels = Object.keys(months).sort().slice(0, 14);
  const canvas = h('canvas');
  const g = grid({
    rows: due, exportName: 'calibration-schedule', pageSize: 50, onOpen: (r) => (location.hash = '#/equipment/' + r.id), rowClass: (r) => (r.cal_state === 'overdue' ? 'row-bad' : ''),
    columns: [{ key: 'asset_tag', label: 'Asset tag', cls: 'mono', render: (r) => h('b', {}, r.asset_tag) }, { key: 'description', label: 'Instrument', w: 250 }, { key: 'kind', label: 'Kind', value: (r) => r.kind || 'Field' }, { key: 'cal_state', label: 'Status', chip: 'cal' }, { key: 'next_cal', label: 'Next calibration', type: 'date' },
      { key: 'days_to_cal', label: 'Days left', type: 'num', value: (r) => r.days_to_cal }, { key: 'last_cal', label: 'Last calibration', type: 'date' }, { key: 'cal_freq_months', label: 'Every (months)', type: 'num' }, { key: 'cal_cert_no', label: 'Certificate', cls: 'mono' }, { key: 'custodian_name', label: 'Custodian' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (can('config') ? btn('Record', 'award', () => recordEvent(r, 'calibration', () => g.reload()), 'sm primary') : null) }],
  });
  g.reload = async () => { const x = await get('/api/equipment'); g.setRows(x.filter((r) => r.status === 'Active' || r.status === 'Under repair').sort((a, b) => (a.next_cal || '9999').localeCompare(b.next_cal || '9999'))); };
  root.append(pageHead({ title: 'Calibration schedule', sub: 'Plan calibrations before certificates expire. Instruments past their due date are blocked from new assignments and lab results.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Valid', by('valid'), 'within certificate', 'green'), kpiCard('Due in 30 days', by('due soon'), 'book now', 'orange'), kpiCard('Overdue', by('overdue'), 'blocked', 'red'), card('Due by month', h('div', { class: 'chart-box sm' }, canvas))),
    g.el);
  const C = await chartDefaults();
  new C(canvas, { type: 'bar', data: { labels, datasets: [{ data: labels.map((m) => months[m]), backgroundColor: labels.map((m) => (m < today().slice(0, 7) ? css('--red') : css('--primary'))), borderRadius: 4 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
}
function maintenance(root, rows) {
  const g = grid({
    rows: rows.filter((r) => r.next_maint || r.last_maint), exportName: 'maintenance-plan', pageSize: 50, onOpen: (r) => (location.hash = '#/equipment/' + r.id),
    columns: [{ key: 'asset_tag', label: 'Asset tag', cls: 'mono', render: (r) => h('b', {}, r.asset_tag) }, { key: 'description', label: 'Instrument', w: 250 }, { key: 'status', label: 'Status', chip: 'eq' }, { key: 'last_maint', label: 'Last maintenance', type: 'date' }, { key: 'next_maint', label: 'Next maintenance', type: 'date' },
      { key: 'due', label: 'Due', value: (r) => (!r.next_maint ? '' : r.next_maint < today() ? 'overdue' : r.next_maint <= addDays(today(), 30) ? 'due soon' : 'valid'), chip: 'cal' }, { key: 'maint_freq_months', label: 'Every (months)', type: 'num' }, { key: 'custodian_name', label: 'Custodian' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (can('config') ? btn('Record', 'hammer', () => recordEvent(r, 'maintenance', () => g.reload()), 'sm') : null) }],
  });
  g.reload = async () => g.setRows((await get('/api/equipment')).filter((r) => r.next_maint || r.last_maint));
  root.append(pageHead({ title: 'Maintenance plan', sub: 'Preventive maintenance schedule. Record each service so the next due date moves automatically.' }), g.el);
}
async function records(root, kind, title, sub) {
  const rows = await get('/api/equipment-events' + qs({ kind }));
  const g = grid({
    rows, exportName: 'calibration-records', pageSize: 50, onOpen: (r) => (location.hash = '#/equipment/' + r.equipment_id),
    columns: [{ key: 'event_date', label: 'Date', type: 'date' }, { key: 'asset_tag', label: 'Asset tag', cls: 'mono' }, { key: 'description', label: 'Instrument', w: 240 }, { key: 'result', label: 'Result', render: (r) => (r.result ? h('span', { class: 'chip ' + (r.result === 'fail' ? 'red' : r.result === 'adjusted' ? 'orange' : 'green') }, r.result) : '') }, { key: 'cert_no', label: 'Certificate', cls: 'mono' }, { key: 'performed_by', label: 'Performed by', w: 180 }, { key: 'due_date', label: 'Next due', type: 'date' }, { key: 'cost', label: 'Cost', type: 'money', total: true }, { key: 'notes', label: 'Notes', w: 220 }],
  });
  root.append(pageHead({ title, sub }), g.el);
}

// ---------- instrument hub ----------
async function instruments(root) {
  if (!can('config')) return root.append(alertBox('warn', 'You need the manager or administrator role to manage instrument connections.'));
  const d = await get('/api/instruments');
  const reload = () => reroute();
  root.append(pageHead({ title: 'Instrument hub', sub: 'Connect instruments and field laptops to Alpha. Readings arrive in the right activity with calibration traceability, no re-typing.', actions: [btn('New connection', 'plug', () => newConnection(null, reload), 'primary', { 'data-new': 1 })] }));
  root.append(h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Active connections', d.stats.keys, 'API keys in use', 'blue'), kpiCard('Instruments online', d.stats.online, 'contact in last 15 min', 'green'), kpiCard('Datasets received', num(d.stats.datasets, 0), 'pushed by instruments', 'teal'), kpiCard('Readings stored', num(d.stats.rows, 0), 'data rows', 'purple')));
  const g = grid({
    rows: d.keys, filters: false, pageSize: 25,
    columns: [{ key: 'name', label: 'Connection', w: 240, render: (r) => h('b', {}, r.name) }, { key: 'asset_tag', label: 'Instrument', render: (r) => (r.equipment_id ? link('#/equipment/' + r.equipment_id, `${r.asset_tag} · ${r.eq_description}`) : h('span', { class: 'muted' }, 'Any (send asset_tag)')) }, { key: 'prefix', label: 'Key', cls: 'mono', render: (r) => r.prefix + '…' },
      { key: 'state', label: 'Status', value: (r) => (!r.active ? 'revoked' : r.online ? 'online' : r.last_used ? 'offline' : 'never used'), render: (r) => (!r.active ? h('span', { class: 'chip gray' }, 'Revoked') : r.online ? h('span', { class: 'chip green' }, 'Online') : r.last_used ? h('span', { class: 'chip orange' }, 'Offline') : h('span', { class: 'chip gray' }, 'Never used')) },
      { key: 'last_used', label: 'Last used', value: (r) => (r.last_used ? ago(r.last_used) : '—') }, { key: 'last_ip', label: 'From', cls: 'mono' }, { key: 'calls', label: 'Calls', type: 'num' }, { key: 'created_by', label: 'Created by' },
      { key: 'x', label: '', nofilter: true, render: (r) => (r.active ? btn('Revoke', 'x', async () => { if (await confirmBox('Revoke connection', `Revoke "${r.name}"? The instrument will no longer be able to send data.`, { danger: true, okLabel: 'Revoke' })) { try { await del('/api/api-keys/' + r.id); reload(); } catch (e) { fail(e); } } }, 'sm danger') : null) }],
    toolbar: [h('b', {}, 'Connections')], empty: 'No connections yet.',
  });
  const feed = card('Latest instrument captures', d.recent.length ? h('div', { class: 'timeline' }, d.recent.map((x) => h('div', { class: 'tl', style: { '--tone': 'var(--teal)' } }, h('b', {}, x.name), h('small', {}, `${x.asset_tag || '—'} → ${x.report_no} · ${num(x.row_count, 0)} rows · quality ${x.qc.score ?? '—'}/100 · ${ago(x.created_at)}`)))) : h('div', { class: 'muted' }, 'Nothing captured yet.'));
  const guide = card('How instruments connect', h('div', { class: 'col' },
    h('div', {}, h('b', {}, '1. Create a connection'), h('div', { class: 'muted' }, 'Bind a key to one instrument (or leave it open and send the asset tag).')),
    h('div', {}, h('b', {}, '2. Send readings'), h('div', { class: 'muted' }, h('span', { class: 'mono' }, 'POST /api/ingest/datasets'), ' with header X-Alpha-Key and the activity report number.')),
    h('div', {}, h('b', {}, '3. Stay online'), h('div', { class: 'muted' }, h('span', { class: 'mono' }, 'POST /api/ingest/heartbeat'), ' every few minutes shows the instrument as online.')),
    h('div', {}, h('b', {}, '4. Traceability'), h('div', { class: 'muted' }, 'Each dataset is stored against the activity and instrument; calibration status is recorded on the report.'))));
  root.append(h('div', { class: 'split' }, g.el, h('div', { class: 'col', style: { gap: '16px' } }, guide, feed)));
}

// ---------- field data library & viewer ----------
async function datasetList(root) {
  const rows = await get('/api/datasets');
  const g = grid({
    rows, exportName: 'field-data', pageSize: 50, onOpen: (r) => (location.hash = '#/datasets/' + r.id),
    columns: [{ key: 'name', label: 'Dataset', w: 280, render: (r) => h('b', {}, r.name) }, { key: 'report_no', label: 'Activity', cls: 'mono' }, { key: 'service_group', label: 'Method' }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'asset_tag', label: 'Instrument', cls: 'mono' },
      { key: 'source', label: 'Source', render: (r) => h('span', { class: 'chip ' + (r.source === 'instrument' ? 'teal' : 'gray') }, r.source === 'instrument' ? 'Instrument' : 'Upload') }, { key: 'row_count', label: 'Rows', type: 'num' }, { key: 'score', label: 'Quality', type: 'num', render: (r) => (r.score == null ? '' : h('span', { class: 'chip ' + (r.score >= 85 ? 'green' : r.score >= 65 ? 'orange' : 'red') }, r.score)) },
      { key: 'created_at', label: 'Captured', value: (r) => fdt(r.created_at) }, { key: 'created_by', label: 'By' }],
  });
  root.append(pageHead({ title: 'Field data library', sub: 'Raw readings imported from instruments and survey exports, each tied to its activity and instrument. Open one to chart it.' }), g.el);
}

async function datasetView(root, id) {
  const d = await get('/api/datasets/' + id);
  const numeric = d.columns.filter((c) => c.numeric).map((c) => c.name);
  root.append(pageHead({ crumbs: [{ label: 'Field data', href: '#/datasets' }, { label: d.name }], title: d.name, sub: `${d.report_no} · ${num(d.row_count, 0)} rows · ${d.columns.length} columns`, chips: [h('span', { class: 'chip ' + (d.source === 'instrument' ? 'teal' : 'gray') }, d.source === 'instrument' ? 'Instrument capture' : 'Upload'), d.asset_tag ? h('span', { class: 'chip blue' }, d.asset_tag) : null, h('span', { class: 'chip ' + (d.qc.score >= 85 ? 'green' : d.qc.score >= 65 ? 'orange' : 'red') }, 'Quality ' + (d.qc.score ?? '—') + '/100')],
    actions: [h('a', { class: 'btn', href: `/api/datasets/${id}/download` }, icon('download'), 'Download CSV'), btn('Open activity', 'clip', () => openActivity(d.item_id, { tab: 'data' }))] }));
  if (d.qc.warnings && d.qc.warnings.length) root.append(alertBox('warn', icon('alert'), h('div', {}, h('b', {}, 'Quality warnings: '), d.qc.warnings.join(' · '))));
  if (!numeric.length) return root.append(emptyState('chart', 'No numeric columns', 'This dataset cannot be charted.'));
  let xk = numeric[0], yk = numeric[numeric.length > 2 ? 2 : 1] || numeric[0];
  const xs = d.rows.map((r) => r[d.columns.findIndex((c) => c.name === xk)]);
  let type = new Set(xs).size < xs.length * 0.9 ? 'scatter' : 'line';
  const canvas = h('canvas');
  let chart;
  const sel = (label, val, onc) => h('div', { class: 'row gap-s' }, h('span', { class: 'muted' }, label), (() => { const s = h('select', { class: 'inp sm' }, ...numeric.map((n) => h('option', { selected: n === val }, n))); s.onchange = () => onc(s.value); return s; })());
  const draw = async () => {
    const C = await chartDefaults();
    const xi = d.columns.findIndex((c) => c.name === xk), yi = d.columns.findIndex((c) => c.name === yk);
    let pts = d.rows.map((r) => ({ x: r[xi], y: r[yi] })).filter((p) => p.x != null && p.y != null);
    if (pts.length > 3000) { const step = Math.ceil(pts.length / 3000); pts = pts.filter((_, i) => i % step === 0); }
    if (type === 'line') pts.sort((a, b) => a.x - b.x);
    chart && chart.destroy();
    chart = new C(canvas, { type: type === 'line' ? 'line' : 'scatter', data: { datasets: [{ label: yk, data: pts, borderColor: css('--primary'), backgroundColor: css('--primary'), pointRadius: type === 'line' ? 0 : 3, borderWidth: 2, tension: 0.2, showLine: type === 'line', fill: false }] }, options: { responsive: true, maintainAspectRatio: false, parsing: false, animation: false, plugins: { legend: { display: false } }, scales: { x: { type: 'linear', title: { display: true, text: xk } }, y: { title: { display: true, text: yk } } } } });
  };
  const ctl = h('div', { class: 'row wrap' }, sel('X axis', xk, (v) => { xk = v; draw(); }), sel('Y axis', yk, (v) => { yk = v; draw(); }), (() => { const s = h('select', { class: 'inp sm' }, h('option', { value: 'line', selected: type === 'line' }, 'Line'), h('option', { value: 'scatter', selected: type === 'scatter' }, 'Scatter')); s.onchange = () => { type = s.value; draw(); }; return s; })());
  const statRows = Object.entries(d.stats);
  const dataGrid = grid({ rows: d.rows.slice(0, 3000).map((r, i) => ({ id: i, r })), pageSize: 15, filters: false, columns: d.columns.map((c, i) => ({ key: 'c' + i, label: c.name, type: c.numeric ? 'num' : undefined, value: (row) => row.r[i] })), toolbar: [h('b', {}, `Data preview${d.rows.length > 3000 ? ' (first 3,000 rows)' : ''}`)] });
  root.append(h('div', { class: 'col', style: { gap: '16px' } },
    card('Chart', h('div', {}, ctl, h('div', { class: 'chart-box', style: { height: '340px', marginTop: '12px' } }, canvas))),
    h('div', { class: 'split' }, dataGrid.el, card('Column statistics', statRows.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Column', 'Min', 'Max', 'Mean', 'Std'].map((x, i) => h('th', { class: i ? 'right' : '' }, x)))), h('tbody', {}, statRows.map(([n, s]) => h('tr', {}, h('td', {}, n), ...[s.min, s.max, s.mean, s.std].map((v) => h('td', { class: 'right' }, num(v, 3))))))) : h('div', { class: 'muted' }, 'No numeric columns'), { flush: true }))));
  draw();
}
