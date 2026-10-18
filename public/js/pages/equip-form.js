// Add / edit equipment window: Equipment Details, Additional Info, Calibrations, Maintenance, Equipment Files.
// Also the "record calibration / maintenance / repair" dialog used by the equipment page and the programme screens.
import { h, icon, get, post, put, toast, fail, confirmBox, money, fdate, today, modal } from '../util.js';
import { modalForm } from '../form.js';
import { state, can, refreshMeta, empOptions } from '../state.js';
import { btn, alertBox } from '../ui.js';
import { xl, xlReset, opts, departments, addNew, uncertaintyEditor, tabbedForm, pane, scheduleDialog } from './cfg-kit.js';

const dash = (v) => (v == null || v === '' ? '—' : v);
const STATUSES = ['Active', 'Out of service', 'Under repair', 'Inactive', 'Undefined'];

export function recordEvent(eq, kind, done) {
  const KINDS = { calibration: 'Record calibration', maintenance: 'Record maintenance', repair: 'Record repair', inspection: 'Record inspection / check', note: 'Add note to history' };
  const resOpt = { calibration: ['pass', 'adjusted', 'fail'], maintenance: ['completed', 'deferred'], repair: ['in repair', 'returned to service'], inspection: ['pass', 'fail'], note: [] }[kind];
  const cal = (v) => v.kind === 'calibration';
  modalForm({
    title: `${KINDS[kind]} · ${eq.asset_tag}`, size: 'wide', submit: 'Save to history',
    fields: [
      { key: 'kind', label: 'Type', type: 'select', options: Object.keys(KINDS), default: kind, required: true, allowEmpty: false, span: 2, onChange: (v, api) => { api.set('result', null); } }, { key: 'event_date', label: 'Calibrated / performed on', type: 'date', default: today(), required: true },
      { key: 'result', label: 'Result', type: 'select', options: ['pass', 'adjusted', 'fail', 'completed', 'deferred', 'in repair', 'returned to service'], default: resOpt[0] }, { key: 'performed_by', label: 'Performed by', span: 2 }, { key: 'vendor', label: 'Laboratory / vendor', default: eq.cal_external ? eq.cal_provider : null },
      { key: 'cert_no', label: 'Certificate no.', show: cal, hint: 'Required for a calibration' }, { key: 'cert_date', label: 'Certificate date', type: 'date', show: cal },
      { key: 'report_no', label: 'Report no.', show: cal }, { key: 'report_date', label: 'Report date', type: 'date', show: cal }, { key: 'ncr_no', label: 'NCR report no.', show: cal, hint: 'Only when the instrument was out of tolerance' }, { key: 'ncr_date', label: 'NCR report date', type: 'date', show: cal },
      { key: 'due_date', label: 'Next due date', type: 'date', hint: eq[kind === 'calibration' ? 'cal_occurrence' : 'maint_occurrence'] ? `Leave empty to follow the schedule: ${eq[kind === 'calibration' ? 'cal_occurrence' : 'maint_occurrence']}` : kind === 'calibration' ? `Leave empty to use ${eq.cal_freq_months || 12} months` : '', show: (v) => ['calibration', 'maintenance'].includes(v.kind) }, { key: 'cost', label: 'Cost (SAR)', type: 'number', min: 0 }, { key: 'notes', label: 'Notes', type: 'textarea', span: 6, rows: 2 },
    ],
    extra: kind === 'calibration' ? alertBox('warn', icon('alert'), 'A failed calibration puts the instrument out of service immediately. Use "Impact analysis" on the equipment page to see which results may be affected.') : null,
    onSubmit: async (v) => { await post(`/api/equipment/${eq.id}/events`, v); toast('Recorded in the equipment history'); done(); },
  });
}

const evTable = (events, mode) => {
  const calCols = [['Certificate no.', (e) => e.cert_no], ['Certificate date', (e) => fdate(e.cert_date)], ['Status', (e) => e.result], ['Report no.', (e) => e.report_no], ['Report date', (e) => fdate(e.report_date)], ['NCR report no.', (e) => e.ncr_no], ['NCR report date', (e) => fdate(e.ncr_date)], ['Next calib. date', (e) => fdate(e.due_date)], ['Calibrated date', (e) => fdate(e.event_date)], ['Calibrated by', (e) => e.performed_by || e.vendor]];
  const mtCols = [['Date', (e) => fdate(e.event_date)], ['Result', (e) => e.result], ['Performed by', (e) => e.performed_by || e.vendor], ['Next due', (e) => fdate(e.due_date)], ['Cost', (e) => (e.cost ? money(e.cost) : '')], ['Notes', (e) => e.notes]];
  const cols = mode === 'calibration' ? calCols : mtCols;
  return h('div', { class: 'cfg-table', style: { overflowX: 'auto' } }, h('table', { class: 'cfg-hist' }, h('thead', {}, h('tr', {}, ...cols.map(([l]) => h('th', {}, l)))),
    h('tbody', {}, events.length ? events.map((e) => h('tr', {}, ...cols.map(([, f]) => h('td', {}, dash(f(e))))) ) : [h('tr', {}, h('td', { colspan: cols.length, class: 'muted', style: { padding: '14px', textAlign: 'center' } }, 'No records yet.'))])));
};

export async function openEquipmentForm(e, done) {
  const [L, depts, mfrs, projects, sups] = await Promise.all([xl(), departments(), get('/api/masters/manufacturer').catch(() => []), get('/api/projects').catch(() => []), get('/api/masters/supplier').catch(() => [])]);
  let cur = e ? await get('/api/equipment/' + e.id) : null;
  let uncRows = cur ? await get(`/api/uncertainties?entity=equipment&entity_id=${cur.id}`) : [];
  const v0 = cur || { status: 'Active', kind: 'Field', department: depts[0], cal_freq_months: 12, maint_freq_months: 6, cal_reminder: true, maint_reminder: true, has_next_cal: true, has_next_maint: true, cal_external: true, in_service_date: null };
  if (cur) { v0.has_next_cal = cur.has_next_cal == null ? !!cur.next_cal : !!cur.has_next_cal; v0.has_next_maint = cur.has_next_maint == null ? !!cur.next_maint : !!cur.has_next_maint; v0.cal_external = cur.cal_external == null ? !!cur.cal_provider : !!cur.cal_external; }
  const mfrNames = opts(mfrs.filter((m) => m.active !== 0).map((m) => m.name), v0.manufacturer);
  const supNames = opts(sups.filter((m) => m.active !== 0).map((m) => m.name), v0.supplier);
  const sched = { cal: cur && cur.cal_sched_mode ? { mode: cur.cal_sched_mode, day: cur.cal_sched_day, month: cur.cal_sched_month, every: cur.cal_sched_every, once: cur.cal_sched_once } : null, maint: cur && cur.maint_sched_mode ? { mode: cur.maint_sched_mode, day: cur.maint_sched_day, month: cur.maint_sched_month, every: cur.maint_sched_every, once: cur.maint_sched_once } : null };
  const occ = { cal: cur ? cur.cal_occurrence : null, maint: cur ? cur.maint_occurrence : null };
  const unc = uncertaintyEditor(uncRows, L.uncertainty_units);
  const histBox = { cal: h('div'), maint: h('div'), all: h('div'), files: h('div') };
  const ext = (v) => v.cal_external;
  const fields = [
    { type: 'tab', label: 'Equipment Details' }, { type: 'section', label: 'Identification' },
    { key: 'equipment_id', label: 'Id', readonly: true, placeholder: 'Assigned when saved' }, { key: 'asset_tag', label: 'Asset tag', hint: 'Auto-numbered if empty' }, { key: 'alt_id', label: 'Alternative Id', hint: 'Your own identification, for example GPR001' },
    { key: 'legacy_id', label: 'Legacy Id' }, { key: 'eq_type', label: 'Type', type: 'combo', options: opts(L.equipment_types, v0.eq_type) }, { key: 'make', label: 'Make', type: 'combo', options: opts(L.equipment_makes, v0.make) },
    { key: 'description', label: 'Description', required: true, span: 6 },
    { key: 'serial_no', label: 'Serial #' }, { key: 'size', label: 'Size' }, { key: 'kind', label: 'Kind', type: 'select', options: ['Field', 'Laboratory'], allowEmpty: false, required: true }, { key: 'is_master', label: 'Master equipment', type: 'checkbox' },
    { type: 'section', label: 'Measurement' },
    { key: 'tolerance_basis', label: 'Tolerance basis', type: 'combo', options: opts(L.tolerance_basis, v0.tolerance_basis) }, { key: 'tolerance', label: 'Tolerance' }, { key: 'range_capacity', label: 'Range / capacity' },
    { key: 'range_unit', label: 'Range unit', type: 'combo', options: opts(L.range_units, v0.range_unit) }, { key: 'resolution', label: 'Resolution' }, { key: 'resolution_unit', label: 'Resolution unit', type: 'combo', options: opts(L.resolution_units, v0.resolution_unit) },
    { key: 'traceability', label: 'Traceability', hint: 'For example traceable to NIST' }, { key: 'display_type', label: 'Display type', type: 'combo', options: opts(L.display_types, v0.display_type) },
    { key: 'methods', label: 'Suitable for', hint: 'Survey methods or tests, comma separated (ERT,GPR). Used to suggest instruments when scheduling.', span: 2 },
    { type: 'section', label: 'Model, ownership and status' },
    { key: 'model', label: 'Model', type: 'combo', options: opts(L.equipment_models, v0.model) }, { key: 'manufacturer', label: 'Manufacturer', type: 'combo', options: mfrNames }, { key: 'department', label: 'Department', type: 'select', options: opts(depts, v0.department), allowEmpty: false, required: true },
    { key: 'custodian', label: 'Custodian', type: 'combo', options: empOptions(false), hint: 'Person responsible for operating it' }, { key: 'project_id', label: 'Project', type: 'combo', options: projects.map((p) => ({ value: p.id, label: `${p.name} · ${p.customer_name}` })), hint: 'When the instrument is tied to one project' }, { key: 'location', label: 'Location', type: 'combo', options: opts(L.equipment_locations, v0.location) },
    { key: 'status', label: 'Equipment status', type: 'select', options: opts(STATUSES, v0.status), required: true, allowEmpty: false, hint: 'Only Active instruments can be assigned to work' },
    { type: 'section', label: 'Uncertainty' },
    { type: 'tab', label: 'Additional Info' }, { type: 'section', label: 'Purchase' },
    { key: 'supplier', label: 'Supplier', type: 'combo', options: supNames, hint: 'Where it was purchased' }, { key: 'purchase_date', label: 'Date of purchase', type: 'date' }, { key: 'purchase_price', label: 'Purchase price (SAR)', type: 'number', min: 0 },
    { key: 'in_service_date', label: 'In service date', type: 'date' }, { key: 'retired_date', label: 'Date retired', type: 'date' }, { key: 'purchase_note', label: 'Purchase note' },
    { key: 'notes', label: 'Notes', type: 'textarea', rows: 3, span: 6 },
    { type: 'section', label: 'History (calibration, maintenance, repairs and notes)' },
    { type: 'tab', label: 'Calibrations' }, { type: 'section', label: 'Calibration' },
    { key: 'cal_method', label: 'Calib. method', hint: 'For example ASTM or ISO 17025 laboratory' }, { key: 'cal_procedure_no', label: 'Calib. procedure no.' }, { key: 'last_cal', label: 'Last calib. date', type: 'date', onChange: () => recalc('cal') },
    { key: 'has_next_cal', label: 'Has next calibration', type: 'checkbox', onChange: () => recalc('cal') },
    { key: 'next_cal', label: 'Next calib. date', type: 'date', hint: 'Calculated from the schedule; type a date only when there is no schedule' }, { key: 'cal_reminder', label: 'Reminder', type: 'checkbox', hint: 'Notify before it is due' },
    { key: 'cal_external', label: 'Calibrated externally', type: 'checkbox' }, { key: 'cal_provider', label: 'Provider', type: 'combo', options: opts(L.calibration_providers, v0.cal_provider), show: ext }, { key: 'cal_internal_by', label: 'Internally by', show: (v) => !v.cal_external },
    { key: 'cal_cert_no', label: 'Last certificate' }, { key: 'cal_status', label: 'Calibration status', type: 'combo', options: opts(L.calibration_statuses, v0.cal_status) },
    { type: 'section', label: 'Calibration history' },
    { type: 'tab', label: 'Maintenance' }, { type: 'section', label: 'Maintenance' },
    { key: 'maint_procedure', label: 'Maintenance procedure' }, { key: 'last_maint', label: 'Last maintenance date', type: 'date', onChange: () => recalc('maint') }, { key: 'has_next_maint', label: 'Has next maintenance', type: 'checkbox', onChange: () => recalc('maint') },
    { key: 'next_maint', label: 'Next maintenance date', type: 'date' }, { key: 'maint_reminder', label: 'Reminder', type: 'checkbox' }, { key: 'maint_status', label: 'Maintenance status', type: 'combo', options: opts(L.maintenance_statuses, v0.maint_status) },
    { type: 'section', label: 'Maintenance history' },
    { type: 'tab', label: 'Equipment Files' }, { type: 'section', label: 'Manuals, certificates and maintenance records' },
  ];

  let F; // the form api
  const schedBar = (kind) => {
    const text = h('div', { class: 'occ' }), nextEl = h('b', {});
    const draw = () => { text.replaceChildren(h('small', {}, 'Occurrence'), h('span', {}, sched[kind] ? (occ[kind] || 'Scheduled') : 'No schedule: the next date is typed by hand or follows the frequency')); };
    draw();
    const bar = h('div', { class: 'cfg-sched-bar' }, btn('Schedule…', 'cal', () => {
      const last = F.ctl[kind === 'cal' ? 'last_cal' : 'last_maint'].get();
      scheduleDialog({ title: kind === 'cal' ? 'Calibration schedule' : 'Maintenance schedule', value: sched[kind] || {}, last, onSave: (s) => {
        if (!s) { sched[kind] = null; occ[kind] = null; draw(); return; }
        sched[kind] = { mode: s.mode, day: Number(s.day), month: Number(s.month), every: Number(s.every), once: s.once || null }; occ[kind] = s.text; draw();
        F.set(kind === 'cal' ? 'next_cal' : 'next_maint', s.next); F.set(kind === 'cal' ? 'has_next_cal' : 'has_next_maint', true);
      } });
    }, 'primary'), text);
    bar.draw = draw;
    return bar;
  };
  const bars = { cal: schedBar('cal'), maint: schedBar('maint') };
  // recompute the next date when the last date changes and a schedule exists
  async function recalc(kind) {
    if (!F) return;
    const lastKey = kind === 'cal' ? 'last_cal' : 'last_maint', nextKey = kind === 'cal' ? 'next_cal' : 'next_maint', hasKey = kind === 'cal' ? 'has_next_cal' : 'has_next_maint';
    if (!F.ctl[hasKey].get()) { F.set(nextKey, ''); return; }
    const s = sched[kind]; if (!s) return;
    try {
      const qs = new URLSearchParams(Object.fromEntries(Object.entries({ mode: s.mode, day: s.day, month: s.month, every: s.every, once: s.once, last: F.ctl[lastKey].get() }).filter(([, v]) => v != null && v !== '')));
      const r = await get('/api/x-schedule?' + qs); F.set(nextKey, r.next); occ[kind] = r.text; bars[kind].draw();
    } catch (_) { /* invalid schedule is reported on save */ }
  }
  const files = async () => {
    if (!cur) return histBox.files.replaceChildren(h('p', { class: 'muted' }, 'Save the equipment first, then attach the manual, calibration certificates and maintenance records.'));
    let rows = []; try { rows = await get(`/api/files?entity=equipment&entity_id=${cur.id}`); } catch (_) {}
    histBox.files.replaceChildren(h('div', { class: 'row' }, btn('Open file manager', 'clipx', () => import('../files.js').then((m) => m.openFiles('equipment', cur.id, cur.asset_tag, files)), 'primary'), h('span', { class: 'muted' }, `${rows.length} file(s) on record`)),
      rows.length ? h('div', { class: 'col gap-s', style: { marginTop: '10px' } }, rows.map((f) => h('div', { class: 'row' }, h('span', { class: 'chip gray' }, f.category), h('a', { href: `/files/${f.id}`, target: '_blank', rel: 'noopener' }, f.name), h('span', { class: 'muted grow' }, fdate(f.uploaded_at))))) : null);
  };
  const history = () => {
    const ev = cur ? cur.events : [];
    histBox.cal.replaceChildren(evTable(ev.filter((x) => x.kind === 'calibration'), 'calibration'), cur && can('config') ? h('div', { style: { marginTop: '8px' } }, btn('Record calibration', 'award', () => recordEvent(cur, 'calibration', refresh), 'sm')) : h('small', { class: 'muted' }, 'Save the equipment first to record calibrations.'));
    histBox.maint.replaceChildren(evTable(ev.filter((x) => x.kind === 'maintenance'), 'maintenance'), cur && can('config') ? h('div', { style: { marginTop: '8px' } }, btn('Record maintenance', 'hammer', () => recordEvent(cur, 'maintenance', refresh), 'sm')) : h('small', { class: 'muted' }, 'Save the equipment first to record maintenance.'));
    const KIND = { calibration: 'Calibration', maintenance: 'Maintenance', repair: 'Repair', inspection: 'Inspection', note: 'Note' };
    histBox.all.replaceChildren(ev.length ? h('div', { class: 'cfg-table' }, h('table', { class: 'cfg-hist' }, h('thead', {}, h('tr', {}, ['Date', 'Type', 'Result', 'By', 'Certificate', 'Notes'].map((x) => h('th', {}, x)))), h('tbody', {}, ev.map((x) => h('tr', {}, h('td', {}, fdate(x.event_date)), h('td', {}, KIND[x.kind] || x.kind), h('td', {}, dash(x.result)), h('td', {}, dash(x.performed_by || x.vendor)), h('td', {}, dash(x.cert_no)), h('td', {}, dash(x.notes))))))) : h('p', { class: 'muted' }, cur ? 'Nothing recorded yet.' : 'History appears after the equipment is saved.'));
  };
  async function refresh() { // after recording an event: reload dates and history
    cur = await get('/api/equipment/' + cur.id);
    for (const k of ['last_cal', 'next_cal', 'cal_cert_no', 'cal_status', 'last_maint', 'next_maint', 'maint_status', 'status']) F.set(k, cur[k]);
    occ.cal = cur.cal_occurrence; occ.maint = cur.maint_occurrence; bars.cal.draw(); bars.maint.draw(); history(); done && done(cur.id, true);
  }
  const { f, m } = tabbedForm({
    title: cur ? `Edit equipment · ${cur.asset_tag}` : 'Add new equipment', fields, values: { ...v0, equipment_id: cur ? cur.id : '' },
    buttons: [{ label: 'Print calibration label', icon: 'qr', onClick: () => { if (!cur) return toast('Save the equipment first', 'err'); window.open(`/print/equipment/${cur.id}`, '_blank', 'noopener'); } }],
    build: (form) => {
      F = form;
      const full = () => ({ style: { gridColumn: '1/-1' } });
      pane(form, 0).append(h('div', full(), unc.el));
      pane(form, 1).append(h('div', full(), histBox.all));
      const calPane = pane(form, 2), mPane = pane(form, 3);
      const hasNext = form.ctl.has_next_cal.el.closest('.f'); hasNext.after(bars.cal);
      calPane.append(h('div', full(), histBox.cal));
      form.ctl.has_next_maint.el.closest('.f').after(bars.maint);
      mPane.append(h('div', full(), histBox.maint));
      pane(form, 4).append(h('div', full(), histBox.files));
      addNew(form, 'eq_type', 'equipment_types', 'equipment type'); addNew(form, 'make', 'equipment_makes', 'make'); addNew(form, 'tolerance_basis', 'tolerance_basis', 'tolerance basis'); addNew(form, 'range_unit', 'range_units', 'range unit');
      addNew(form, 'resolution_unit', 'resolution_units', 'resolution unit'); addNew(form, 'display_type', 'display_types', 'display type'); addNew(form, 'model', 'equipment_models', 'model'); addNew(form, 'location', 'equipment_locations', 'location');
      addNew(form, 'cal_provider', 'calibration_providers', 'calibration provider'); addNew(form, 'cal_status', 'calibration_statuses', 'calibration status'); addNew(form, 'maint_status', 'maintenance_statuses', 'maintenance status');
      addNew(form, 'manufacturer', null, 'manufacturer', async (name) => { await post('/api/masters/manufacturer', { name }); mfrNames.push(name); return { value: name, values: mfrNames }; });
      addNew(form, 'supplier', null, 'supplier', async (name) => { await post('/api/masters/supplier', { name }); supNames.push(name); return { value: name, values: supNames }; });
      history(); files();
    },
    onSave: async (v, form, closing, mm) => {
      const body = { ...v, uncertainties: unc.get() };
      for (const k of ['cal', 'maint']) { const s = sched[k]; Object.assign(body, { [`${k}_sched_mode`]: s ? s.mode : null, [`${k}_sched_day`]: s ? s.day : null, [`${k}_sched_month`]: s ? s.month : null, [`${k}_sched_every`]: s ? s.every : null, [`${k}_sched_once`]: s ? s.once : null }); }
      if (body.project_id === '') body.project_id = null;
      let id;
      if (cur) { await put('/api/equipment/' + cur.id, body); id = cur.id; } else { const r = await post('/api/equipment', body); id = r.id; }
      xlReset(); await refreshMeta();
      cur = await get('/api/equipment/' + id);
      for (const k of ['next_cal', 'next_maint', 'asset_tag']) form.set(k, cur[k]);
      form.set('equipment_id', cur.id); occ.cal = cur.cal_occurrence; occ.maint = cur.maint_occurrence; bars.cal.draw(); bars.maint.draw(); history(); files();
      done && done(id, closing);
      if (!closing) mm.el.querySelector('.modal-h h3').textContent = `Edit equipment · ${cur.asset_tag}`;
    },
  });
}
