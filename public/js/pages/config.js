// Configuration masters: employees, test & service catalogue, fleet (vehicles, fuel log), lookups, report designer.
// Equipment lives in equip.js (shared with the calibration hub).
import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, money, num, fdate, today, downloadCsv, downloadXls, qs } from '../util.js';
import { grid } from '../grid.js';
import { modalForm } from '../form.js';
import { state, can, refreshMeta, empOptions, reroute } from '../state.js';
import { pageHead, btn, card, kpiCard, alertBox, emptyState, kv } from '../ui.js';
import { grid as dgrid } from '../grid.js';
import { xl, xlReset, opts, departments, businessUnits, addNew, photoPicker, rowsEditor, uncertaintyEditor, peoplePicker, checkPicker, colGrid, tabbedForm, pane, resetDepartments } from './cfg-kit.js';

const yn = (v) => (v ? 'Yes' : 'No');
const initialsOf = (n) => String(n || '?').split(/\s+/).filter((x) => !/\.$/.test(x)).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
// row buttons shared by the registers: file manager, optional extras, delete
function rowTools(entity, label, url, nameOf, g, extra = []) {
  return (r) => h('div', { class: 'row gap-s nowrap' }, ...extra.map((x) => x(r)),
    btn('', 'clipx', () => import('../files.js').then((m) => m.openFiles(entity, r.id, nameOf(r))), 'sm ghost', { title: 'File manager' }),
    can('delete') ? btn('', 'trash', async () => { if (await confirmBox(`Delete ${label}`, `Delete ${nameOf(r)}?`, { danger: true, okLabel: 'Delete' })) { try { await del(`${url}/${r.id}`); await refreshMeta(); toast('Deleted'); g.reload(); } catch (e) { fail(e); } } }, 'sm ghost danger', { title: 'Delete' }) : null);
}
const selectBox = (label, items, value, onChange) => h('label', { class: 'cfg-filter' }, h('span', { class: 'muted' }, label), (() => { const s = h('select', { class: 'inp sm' }, h('option', { value: '' }, 'All'), ...items.map((x) => (typeof x === 'object' ? h('option', { value: x.value, selected: String(x.value) === String(value) }, x.label) : h('option', { value: x, selected: x === value }, x)))); s.onchange = () => onChange(s.value); return s; })());

const pages = {};
export { pages };

// ====================================================================== employees
pages.employees = async (root) => {
  const edit = can('config');
  const [L, depts] = await Promise.all([xl(), departments()]);
  let rows = await get('/api/employees');
  const f = { dept: '', status: 'active', staff: '' };
  const filtered = () => rows.filter((r) => (!f.dept || r.department === f.dept) && (f.status === '' || (f.status === 'active' ? r.active : !r.active)) && (!f.staff || r[f.staff]));
  const cols = [
    { key: 'code', label: 'Id', cls: 'mono', always: true },
    { key: 'full_name', label: 'Full name', w: 210, always: true, value: (r) => r.full_name || r.name, render: (r) => h('div', { class: 'row gap-s nowrap' }, h('span', { class: 'avatar sm' }, r.has_photo ? h('img', { src: `/api/employees/${r.id}/photo`, alt: '' }) : initialsOf(r.name)), h('b', {}, r.full_name || r.name)) },
    { key: 'first_name', label: 'First name' }, { key: 'middle_name', label: 'Middle name' }, { key: 'last_name', label: 'Last name' }, { key: 'title', label: 'Initials' }, { key: 'job_title', label: 'Title' },
    { key: 'supervisor_name', label: 'Manager / supervisor' }, { key: 'department', label: 'Department' }, { key: 'email', label: 'Email' }, { key: 'mobile', label: 'Mobile' }, { key: 'phone', label: 'Phone' },
    { key: 'is_lab', label: 'Lab staff', type: 'bool' }, { key: 'is_site', label: 'Site staff', type: 'bool' }, { key: 'is_driver', label: 'Driver', type: 'bool' }, { key: 'is_office', label: 'Office', type: 'bool' }, { key: 'is_driller', label: 'Driller', type: 'bool' },
    { key: 'active', label: 'Active', type: 'bool' }, { key: 'start_date', label: 'Start date', type: 'date' }, { key: 'end_date', label: 'End date', type: 'date' },
    { key: 'vacation_days', label: 'Vacation days', type: 'num' }, { key: 'vacation_left', label: 'Vacation left', type: 'num' }, { key: 'visa_title', label: 'Visa title' }, { key: 'nationality', label: 'Nationality' },
    { key: 'certification', label: 'CTTA / certification' }, { key: 'identification2', label: 'Identification 2' }, { key: 'business_unit', label: 'Business unit' }, { key: 'file_count', label: 'Files', type: 'num' },
  ];
  let g;
  g = colGrid({
    key: 'employees', columns: [...cols, { key: 'x', label: '', nofilter: true, noexport: true, always: true, render: (r) => rowTools('employee', 'employee', '/api/employees', (e) => e.full_name || e.name, g)(r) }],
    defaults: ['full_name', 'job_title', 'supervisor_name', 'department', 'email', 'mobile', 'is_lab', 'is_site', 'is_driver', 'is_office', 'is_driller', 'active', 'start_date', 'vacation_left'],
    rows: filtered(), exportName: 'employees', pageSize: 50, sort: { key: 'code', dir: 1 }, onOpen: edit ? (r) => employeeForm(r, () => g.reload()) : null,
    rowClass: (r) => (r.active ? '' : 'row-dim'), toolbar: [edit ? btn('Add employee', 'plus', () => employeeForm(null, () => g.reload()), 'primary', { 'data-new': 1 }) : null],
  });
  const kpis = h('div', { class: 'grid4 cfg-kpis', style: { marginBottom: '14px' } });
  const draw = () => {
    g.setRows(filtered());
    const act = rows.filter((r) => r.active);
    kpis.replaceChildren(kpiCard('Employees', rows.length, `${act.length} active`, 'blue'), kpiCard('Site staff', act.filter((r) => r.is_site).length, 'on active duty', 'orange'), kpiCard('Lab staff', act.filter((r) => r.is_lab).length, 'laboratory', 'teal'), kpiCard('Drivers / drillers', `${act.filter((r) => r.is_driver).length} / ${act.filter((r) => r.is_driller).length}`, 'licensed to drive / drill', 'purple'));
  };
  g.reload = async () => { rows = await get('/api/employees'); draw(); };
  const bar = h('div', { class: 'row wrap cfg-filters' }, selectBox('Department', depts, f.dept, (v) => { f.dept = v; draw(); }),
    (() => { const s = h('select', { class: 'inp sm' }, ...[['active', 'Active only'], ['', 'Active and inactive'], ['inactive', 'Inactive only']].map(([v, l]) => h('option', { value: v, selected: v === f.status }, l))); s.onchange = () => { f.status = s.value; draw(); }; return h('label', { class: 'cfg-filter' }, h('span', { class: 'muted' }, 'Status'), s); })(),
    selectBox('Staff type', [{ value: 'is_site', label: 'Site' }, { value: 'is_lab', label: 'Laboratory' }, { value: 'is_office', label: 'Office' }, { value: 'is_driver', label: 'Drivers' }, { value: 'is_driller', label: 'Drillers' }], f.staff, (v) => { f.staff = v; draw(); }));
  root.append(pageHead({ title: 'Employees', sub: 'Everyone who works in the company, for all departments: engineers, technicians, drivers and office staff. They appear in scheduling, "performed by", custodians and signatures.' }), kpis, bar, g.el);
  draw();
};

async function employeeForm(e, done) {
  const [L, depts, bus] = await Promise.all([xl(), departments(), businessUnits()]);
  let cur = e ? await get('/api/employees/' + e.id) : null;
  const ph = photoPicker({ url: cur && cur.has_photo ? `/api/employees/${cur.id}/photo?t=${Date.now()}` : null, label: 'Image' });
  const upd = (_, api) => api.set('full_name', ['title', 'first_name', 'middle_name', 'last_name'].map((k) => api.ctl[k].get()).filter(Boolean).join(' '));
  const supOpts = empOptions(false).filter((x) => !cur || x.value !== cur.id);
  const v0 = cur ? { ...cur, full_name: cur.full_name } : { active: true, is_office: true, department: depts[0], business_unit: bus[0] || null };
  const fields = [
    { type: 'tab', label: 'Employee' }, { type: 'section', label: 'Employee information' },
    { key: 'title', label: 'Initials', type: 'select', options: opts(state.meta.lookups.titles, v0.title), onChange: upd, hint: 'Mr., Ms., Eng., Dr. …' }, { key: 'first_name', label: 'First name', required: true, onChange: upd }, { key: 'middle_name', label: 'Middle name', onChange: upd }, { key: 'last_name', label: 'Last name', required: true, onChange: upd },
    { key: 'full_name', label: 'Full name', readonly: true, span: 4, hint: 'Built automatically from the name fields' }, { key: 'arabic_name', label: 'Arabic name' },
    { key: 'job_title', label: 'Title', type: 'combo', options: opts(L.job_titles, v0.job_title), hint: 'Job title, for example Technician or Director' }, { key: 'email', label: 'Email', type: 'email', hint: 'Official email, if available' }, { key: 'active', label: 'Active', type: 'checkbox' },
    { key: 'supervisor_id', label: 'Supervisor', type: 'combo', options: supOpts }, { key: 'department', label: 'Department', type: 'select', options: opts(depts, v0.department), required: true, allowEmpty: false }, { key: 'business_unit', label: 'Business unit', type: 'select', options: opts(bus, v0.business_unit) },
    { key: 'certification', label: 'CTTA / certification', hint: 'Approved certificate number, for example from the client or authority' }, { key: 'identification2', label: 'Identification 2', hint: 'Any second identification number' },
    { type: 'section', label: 'Staff type' },
    { key: 'is_office', label: 'Office staff', type: 'checkbox' }, { key: 'is_lab', label: 'Lab staff', type: 'checkbox' }, { key: 'is_site', label: 'Site staff', type: 'checkbox' }, { key: 'is_driver', label: 'Driver', type: 'checkbox' }, { key: 'is_driller', label: 'Driller', type: 'checkbox' },
    { type: 'tab', label: 'Additional Information' }, { type: 'section', label: 'Employment' },
    { key: 'start_date', label: 'Start date', type: 'date' }, { key: 'end_date', label: 'End date', type: 'date', hint: 'Leave empty while employed' }, { key: 'visa_title', label: 'Title on visa' },
    { key: 'vacation_days', label: 'Vacation days per year', type: 'number', min: 0, max: 366 }, { key: 'vacation_taken', label: 'Vacation days taken', type: 'number', min: 0, max: 366 },
    { type: 'section', label: 'Contact' }, { key: 'mobile', label: 'Mobile', type: 'tel' }, { key: 'phone', label: 'Phone / extension', type: 'tel' }, { key: 'address', label: 'Home address', span: 6 },
    { type: 'section', label: 'Personal and identity' }, { key: 'nationality', label: 'Nationality', type: 'combo', options: opts(L.nationalities, v0.nationality) }, { key: 'gender', label: 'Gender', type: 'select', options: ['Male', 'Female'] }, { key: 'birth_date', label: 'Date of birth', type: 'date' },
    { key: 'id_no', label: 'National ID / iqama no.' }, { key: 'id_expiry', label: 'ID expiry', type: 'date' }, { key: 'passport_no', label: 'Passport no.' }, { key: 'passport_expiry', label: 'Passport expiry', type: 'date' },
    { type: 'section', label: 'Emergency contact' }, { key: 'emergency_name', label: 'Name' }, { key: 'emergency_phone', label: 'Phone', type: 'tel' }, { key: 'emergency_relation', label: 'Relationship' },
    { key: 'notes', label: 'Notes', type: 'textarea', rows: 2, span: 6 },
  ];
  const aside = h('div', { class: 'col' }, ph.el, cur ? h('div', { class: 'panel-kv' }, h('h5', {}, 'Employee file'), h('dl', {}, h('dt', {}, 'Code'), h('dd', {}, cur.code), h('dt', {}, 'Vacation left'), h('dd', {}, cur.vacation_left != null ? cur.vacation_left + ' d' : '—'), h('dt', {}, 'Files'), h('dd', {}, cur.file_count))) : null,
    btn('File manager', 'clipx', () => { if (!cur) return toast('Save the employee first, then attach the CV, certificates and gate passes', 'err'); import('../files.js').then((m) => m.openFiles('employee', cur.id, cur.full_name || cur.name)); }, 'sm'),
    h('small', { class: 'muted' }, 'CV, university and training certificates, experience letters and gate passes are kept in the employee file.'));
  const { f } = tabbedForm({
    title: cur ? `Edit employee · ${cur.full_name || cur.name}` : 'Add new employee', fields, values: v0, aside,
    onSave: async (v, form, closing, m) => {
      const body = { ...v }; if (ph.changed()) body.photo = ph.get();
      if (cur) await put('/api/employees/' + cur.id, body); else { const r = await post('/api/employees', body); cur = { id: r.id }; }
      cur = await get('/api/employees/' + cur.id); await refreshMeta(); done();
      if (!closing) m.el.querySelector('.modal-h h3').textContent = `Edit employee · ${cur.full_name}`;
    },
  });
}

// ====================================================================== services
pages.services = async (root) => {
  const edit = can('config');
  let rows = await get('/api/services');
  const f = { group: '', type: '', status: '' };
  const filtered = () => rows.filter((r) => (!f.group || r.service_group === f.group) && (!f.type || r.type === f.type) && (f.status === '' || (f.status === 'active' ? r.active : !r.active)));
  const cols = [
    { key: 'id', label: 'Id', cls: 'mono', always: true },
    { key: 'code', label: 'Test code', cls: 'mono' }, { key: 'description', label: 'Description', w: 330, always: true, render: (r) => h('div', {}, h('b', {}, r.description), r.accredited ? h('span', { class: 'chip green', style: { marginLeft: '6px' }, title: 'Within accreditation scope' }, 'Accredited') : null) },
    { key: 'type', label: 'Type', render: (r) => h('span', { class: 'chip ' + (r.type === 'Test' ? 'purple' : r.type === 'System' ? 'gray' : 'blue') }, r.type || 'Service') }, { key: 'element', label: 'Element', type: 'bool' }, { key: 'short_name', label: 'Short name' }, { key: 'service_group', label: 'Test group' },
    { key: 'department', label: 'Department' }, { key: 'location', label: 'Location' }, { key: 'method', label: 'Test method', w: 230 }, { key: 'sampling_method', label: 'Sampling method' }, { key: 'spec_code', label: 'Spec. code' },
    { key: 'init_prep_method', label: 'Initial sample prep.' }, { key: 'sample_prep_method', label: 'Sample prep.' }, { key: 'unit', label: 'Unit' }, { key: 'price', label: 'Price', type: 'money' },
    { key: 'plugin_type', label: 'Plugin type' }, { key: 'plugin_name', label: 'Plugin name' }, { key: 'plugin_file', label: 'Plugin file' },
    { key: 'prep_days', label: 'Preparation (d)', type: 'num' }, { key: 'test_days', label: 'Testing (d)', type: 'num' }, { key: 'report_days', label: 'Reporting (d)', type: 'num' },
    { key: 'param_count', label: 'Parameters', type: 'num' }, { key: 'equipment_count', label: 'Equipment', type: 'num' }, { key: 'staff_count', label: 'Staff', type: 'num' },
    { key: 'generate_report', label: 'Report', type: 'bool' }, { key: 'show_in_price_list', label: 'In price list', type: 'bool' }, { key: 'visible_to_customer', label: 'Visible to customer', type: 'bool' }, { key: 'active', label: 'Active', type: 'bool' }, { key: 'date_added', label: 'Added', type: 'date' },
  ];
  const copyBtn = (r) => (edit ? btn('', 'copy', async () => { try { const x = await post(`/api/services/${r.id}/copy`); await refreshMeta(); toast('Service copied'); await g.reload(); const row = rows.find((q) => q.id === x.id); if (row) serviceForm(row, () => g.reload()); } catch (er) { fail(er); } }, 'sm ghost', { title: 'Copy this service' }) : null);
  let g;
  g = colGrid({
    key: 'services', columns: [...cols, { key: 'x', label: '', nofilter: true, noexport: true, always: true, render: (r) => rowTools('service', 'service', '/api/services', (s) => s.description, g, [copyBtn])(r) }],
    defaults: ['code', 'type', 'short_name', 'service_group', 'location', 'method', 'spec_code', 'unit', 'price', 'plugin_type', 'prep_days', 'test_days', 'report_days', 'param_count', 'active'],
    rows: filtered(), exportName: 'services', pageSize: 50, sort: { key: 'service_group', dir: 1 }, onOpen: edit ? (r) => serviceForm(r, () => g.reload()) : null, rowClass: (r) => (r.active ? '' : 'row-dim'),
    toolbar: [edit ? btn('Add service', 'plus', () => serviceForm(null, () => g.reload()), 'primary', { 'data-new': 1 }) : null],
  });
  const draw = () => g.setRows(filtered());
  g.reload = async () => { rows = await get('/api/services'); draw(); };
  const groups = [...new Set(rows.map((r) => r.service_group))].sort();
  const bar = h('div', { class: 'row wrap cfg-filters' }, selectBox('Test group', groups.map((x) => ({ value: x, label: `${x} (${rows.filter((r) => r.service_group === x).length})` })), f.group, (v) => { f.group = v; draw(); }), selectBox('Type', ['Service', 'Test', 'System'], f.type, (v) => { f.type = v; draw(); }),
    selectBox('Status', [{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }], f.status, (v) => { f.status = v; draw(); }));
  root.append(pageHead({ title: 'Test & service catalogue', sub: 'Every test and service the company sells. Prices here are defaults and can be changed on each quotation. Filter by test group to see the scope of work of one method.' }),
    h('div', { class: 'grid4 cfg-kpis', style: { marginBottom: '14px' } }, kpiCard('Services', rows.length, `${rows.filter((r) => r.active).length} active`, 'blue'), kpiCard('Test groups', groups.length, 'scope-of-work groups', 'purple'), kpiCard('With a report template', rows.filter((r) => r.generate_report && r.plugin_type).length, 'generate a report', 'green'), kpiCard('Without equipment or staff', rows.filter((r) => r.active && (!r.equipment_count || !r.staff_count) && r.service_group !== 'SUP').length, 'complete the Equipment / Service Staff tabs', 'orange')),
    bar, g.el);
  draw();
};

async function serviceForm(s, done) {
  const [L, depts, tpls] = await Promise.all([xl(), departments(), get('/api/masters/template').catch(() => [])]);
  let cur = s ? await get('/api/services/' + s.id) : null;
  const eq = await get('/api/equipment');
  const v0 = cur || { type: 'Service', department: depts[0], generate_report: true, active: true, show_in_price_list: true, visible_to_customer: true, spec_code: 'N/A', template_type: 'External file', unit: 'm', price: 0, prep_days: 0, test_days: 0, report_days: 0, activity_type: 'Geophysical Testing', location: L.service_locations[0], date_added: today() };
  const groups = state.meta.lookups.service_groups;
  const tplOptions = opts(tpls.filter((t) => t.active !== 0).map((t) => t.name), v0.file_template);
  const BUILTIN = ['Geophysical survey report', 'Field data sheet', 'Sample test report', 'Calibration certificate', 'Daily field report'];
  const isTpl = (v) => v.template_type && v.template_type !== 'None';
  const fields = [
    { type: 'tab', label: 'Service Header' }, { type: 'section', label: 'Service / test information' },
    { key: 'code', label: 'Test code', hint: cur ? null : 'Leave empty to number automatically' }, { key: 'short_name', label: 'Short name', maxlength: 20 }, { key: 'service_group', label: 'Service group', type: 'combo', options: opts(groups, v0.service_group), required: true, hint: 'Scope of work: ERT, MASW, GPR …' },
    { key: 'department', label: 'Department', type: 'select', options: opts(depts, v0.department) }, { key: 'type', label: 'Type', type: 'select', options: L.service_types, allowEmpty: false, required: true, hint: 'Service for geophysical surveys, Test for laboratory tests' }, { key: 'generate_report', label: 'Generate report?', type: 'checkbox' },
    { key: 'description', label: 'Description', type: 'textarea', rows: 2, span: 6, required: true }, { key: 'arabic_description', label: 'Arabic description', span: 6 },
    { key: 'activity_type', label: 'Activity type', type: 'combo', options: opts(L.activity_types, v0.activity_type) }, { key: 'date_added', label: 'Date added', type: 'date' }, { key: 'location', label: 'Location', type: 'combo', options: opts(L.service_locations, v0.location) }, { key: 'sub_location', label: 'Sub location' },
    { type: 'section', label: 'Test settings' },
    { key: 'method', label: 'Test method', span: 3, hint: 'Add a method only when a standard applies' }, { key: 'sampling_method', label: 'Sampling method', span: 3 }, { key: 'init_prep_method', label: 'Initial sample prep. method' }, { key: 'sample_prep_method', label: 'Sample prep. method' }, { key: 'dispose_immediately', label: 'Dispose immediately', type: 'checkbox' },
    { key: 'test_discovery', label: 'Test discovery', type: 'select', options: opts(L.test_discovery, v0.test_discovery) }, { key: 'spec_code', label: 'Specification code' }, { key: 'parameters_editable', label: 'Parameters editable', type: 'checkbox' }, { key: 'test_parameters', label: 'Test parameters', span: 3 }, { key: 'pass_fail_required', label: 'Pass / fail is required', type: 'checkbox' }, { key: 'enable_result_set', label: 'Enable result set', type: 'checkbox' },
    { type: 'section', label: 'Template settings' },
    { key: 'template_type', label: 'Template type', type: 'select', options: opts(L.template_types.concat(['Word template']), v0.template_type), allowEmpty: false, required: true }, { key: 'template_name', label: 'Template name', show: isTpl }, { key: 'report_designation', label: 'Report designation', show: isTpl },
    { key: 'report_title', label: 'Report title', span: 3, show: isTpl }, { key: 'file_template', label: 'File template', type: 'combo', options: tplOptions, show: (v) => isTpl(v) && v.template_type !== 'Built-in form', hint: 'Controlled templates are kept under Configuration > Templates' }, { key: 'builtin_template', label: 'Built-in template', type: 'select', options: opts(BUILTIN, v0.builtin_template), show: (v) => v.template_type === 'Built-in form' },
    { key: 'plugin_name', label: 'Plugin name', show: isTpl, hint: 'Processing routine or workbook that fills the report' }, { key: 'plugin_file', label: 'Plugin file', show: isTpl },
    { key: 'element', label: 'Element', type: 'checkbox' }, { key: 'use_uncertainty', label: 'Use uncertainty in report', type: 'checkbox' },
    { type: 'section', label: 'Service periods (days)' },
    { key: 'prep_days', label: 'Preparation period', type: 'number', min: 0, max: 365 }, { key: 'test_days', label: 'Testing period', type: 'number', min: 0, max: 365 }, { key: 'report_days', label: 'Reporting period', type: 'number', min: 0, max: 365 },
    { type: 'section', label: 'Prices (local currency) & other controls' },
    { key: 'price', label: 'Unit price (SAR)', type: 'number', min: 0, hint: 'Keep 0 and set the price on each quotation if you prefer' }, { key: 'unit', label: 'UOM', type: 'select', options: opts(state.meta.lookups.units, v0.unit), allowEmpty: false, required: true },
    { key: 'show_in_price_list', label: 'Show in price list', type: 'checkbox' }, { key: 'visible_to_customer', label: 'Visible to customer', type: 'checkbox' }, { key: 'conducted_by_others', label: 'Conducted by others', type: 'checkbox' }, { key: 'active', label: 'Active', type: 'checkbox' },
    { type: 'tab', label: 'Additional Info' }, { type: 'section', label: 'Reference' },
    { key: 'standard_ref', label: 'Standard / specification reference', span: 4 }, { key: 'accredited', label: 'Within accreditation scope', type: 'checkbox' }, { key: 'notes', label: 'Notes for staff and quotation writers', type: 'textarea', rows: 3, span: 6 },
    { type: 'section', label: 'Uncertainty' },
    { type: 'tab', label: 'Elements & Parameters' }, { type: 'section', label: 'Elements and parameters recorded for this service' },
    { type: 'tab', label: 'Equipment' }, { type: 'section', label: 'Equipment that may be used for this service' },
    { type: 'tab', label: 'Service Staff' }, { type: 'section', label: 'Staff who may perform this service' },
  ];
  const unc = uncertaintyEditor(cur ? cur.uncertainties : [], L.uncertainty_units);
  const params = rowsEditor({ rows: cur ? cur.params : [], addLabel: 'Add element / parameter', empty: 'No elements or parameters yet.', blank: () => ({ kind: 'Parameter', name: '', unit: '', required: false }),
    cols: [{ key: 'kind', label: 'Kind', type: 'select', options: ['Parameter', 'Element'], w: '13%' }, { key: 'name', label: 'Name' }, { key: 'unit', label: 'Unit', w: '10%' }, { key: 'spec_min', label: 'Min', type: 'number', w: '10%' }, { key: 'spec_max', label: 'Max', type: 'number', w: '10%' }, { key: 'default_value', label: 'Default', w: '12%' }, { key: 'required', label: 'Required', type: 'checkbox', w: '8%' }] });
  const eqPick = checkPicker({ items: eq.map((e) => ({ id: e.id, label: `${e.asset_tag} · ${e.description}`, sub: e.model || '', chip: e.status === 'Active' ? null : e.status })), selected: cur ? cur.equipment_ids : [], placeholder: 'Search equipment…', noun: 'equipment selected' });
  const staffPick = peoplePicker(cur ? cur.staff_ids : [], { noun: 'people selected' });
  const { f, m } = tabbedForm({
    title: cur ? `Service: ${cur.id} · ${cur.description}` : 'Add new service', fields, values: v0,
    buttons: [{ label: 'File manager…', icon: 'clipx', onClick: () => { if (!cur) return toast('Save the service first, then attach the standards and documents', 'err'); import('../files.js').then((x) => x.openFiles('service', cur.id, cur.description)); } }],
    build: (f) => {
      pane(f, 1).append(h('div', { style: { gridColumn: '1/-1' } }, unc.el)); pane(f, 2).append(h('div', { style: { gridColumn: '1/-1' } }, params.el)); pane(f, 3).append(h('p', { class: 'muted', style: { gridColumn: '1/-1', margin: 0 } }, 'Only the ticked equipment is suggested when this service is scheduled. Leave empty to allow any suitable instrument.'), h('div', { style: { gridColumn: '1/-1' } }, eqPick.el)); pane(f, 4).append(h('div', { style: { gridColumn: '1/-1' } }, staffPick.el));
      addNew(f, 'service_group', null, 'service group', async (v) => { const cur_ = await get('/api/lookups-edit'); const list = (cur_.find((x) => x.key === 'service_groups') || { values: groups }).values; const vv = v.toUpperCase().slice(0, 12); await put('/api/lookups-edit', { key: 'service_groups', values: [...new Set([...list, vv])] }); await refreshMeta(); return { value: vv, values: state.meta.lookups.service_groups }; });
      addNew(f, 'activity_type', 'activity_types', 'activity type'); addNew(f, 'location', 'service_locations', 'location');
      f.ctl.parameters_editable.el.closest('.f').append(btn('Edit parameters…', 'edit', () => f.showPane(2), 'sm ghost'));
    },
    onSave: async (v, form, closing, mm) => {
      const body = { ...v, params: params.get(), equipment_ids: eqPick.get(), staff_ids: staffPick.get(), uncertainties: unc.get() };
      if (cur) await put('/api/services/' + cur.id, body); else { const r = await post('/api/services', body); cur = { id: r.id }; }
      cur = await get('/api/services/' + cur.id); await refreshMeta(); done();
      if (!closing) mm.el.querySelector('.modal-h h3').textContent = `Service: ${cur.id} · ${cur.description}`;
    },
  });
}

// ====================================================================== fleet: vehicles
pages.fleet = async (root) => {
  const edit = can('config');
  const L = await xl();
  let rows = await get('/api/vehicles');
  const f = { year: '', group: '', status: '', soon: false, period: '' };
  const periodOk = (r) => !f.period || (f.period === 'year' ? String(r.service_started || '').slice(0, 4) === today().slice(0, 4) : f.period === 'ended' ? !!r.service_ended : !!r.service_started && r.service_started >= new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10));
  const soon = (r) => r.license_state !== 'valid' && r.license_state !== 'n/a' || r.insurance_state !== 'valid' && r.insurance_state !== 'n/a';
  const filtered = () => rows.filter((r) => periodOk(r) && (!f.year || String(r.year) === f.year) && (!f.group || r.grp === f.group) && (!f.status || r.status === f.status) && (!f.soon || soon(r)));
  const exp = (key) => (r) => (r[key] ? h('span', { class: 'chip ' + ({ overdue: 'red', 'due soon': 'orange', valid: 'green' }[r[key.replace('_expiry', '_state')]] || 'gray') }, r[key]) : '');
  const cols = [
    { key: 'id', label: 'Vehicle Id', cls: 'mono', always: true },
    { key: 'name', label: 'Name', w: 190, always: true, render: (r) => h('div', {}, h('b', {}, r.name), r.name_ar ? h('div', { class: 'ar muted', dir: 'rtl' }, r.name_ar) : null) },
    { key: 'grp', label: 'Group' }, { key: 'vtype', label: 'Type' }, { key: 'vtype_ar', label: 'Type (Arabic)', render: (r) => h('span', { dir: 'rtl' }, r.vtype_ar || '') }, { key: 'custom_no', label: 'Custom #', cls: 'mono' }, { key: 'name_ar', label: 'Name (Arabic)', render: (r) => h('span', { dir: 'rtl' }, r.name_ar || '') },
    { key: 'manufacturer', label: 'Make' }, { key: 'year', label: 'Model year' }, { key: 'color', label: 'Colour' }, { key: 'service_started', label: 'Service started', type: 'date' }, { key: 'service_ended', label: 'Service ended', type: 'date' },
    { key: 'plate_no', label: 'Plate #', cls: 'mono' }, { key: 'plate_ar', label: 'Plate (Arabic)', render: (r) => h('span', { dir: 'rtl' }, r.plate_ar || '') }, { key: 'chassis_no', label: 'Chassis #', cls: 'mono' }, { key: 'engine_no', label: 'Engine #', cls: 'mono' },
    { key: 'license_no', label: 'Licence #', cls: 'mono' }, { key: 'license_expiry', label: 'Licence expiry', value: (r) => r.license_expiry, render: exp('license_expiry') }, { key: 'insurance_company', label: 'Insurance company' }, { key: 'insurance_no', label: 'Insurance #' }, { key: 'insurance_expiry', label: 'Insurance expiry', value: (r) => r.insurance_expiry, render: exp('insurance_expiry') },
    { key: 'odometer', label: 'Odometer', type: 'num' }, { key: 'odometer_unit', label: 'Unit' }, { key: 'drivers_list', label: 'Drivers', w: 200 }, { key: 'fuel_type', label: 'Fuel' }, { key: 'fuel_brand', label: 'Fuel brand' }, { key: 'department', label: 'Department' },
    { key: 'rented', label: 'Rented', type: 'bool' }, { key: 'monthly_rent', label: 'Premium', type: 'money' }, { key: 'is_external', label: 'External', type: 'bool' }, { key: 'status', label: 'Status', render: (r) => h('span', { class: 'chip ' + ({ Active: 'green', 'Out of service': 'red', 'Under repair': 'orange' }[r.status] || 'gray') }, r.status || '') }, { key: 'file_count', label: 'Files', type: 'num' },
  ];
  let g;
  g = colGrid({
    key: 'fleet', columns: [...cols, { key: 'x', label: '', nofilter: true, noexport: true, always: true, render: (r) => rowTools('vehicle', 'vehicle', '/api/vehicles', (v) => v.name, g)(r) }],
    defaults: ['grp', 'vtype', 'vtype_ar', 'custom_no', 'manufacturer', 'year', 'plate_no', 'plate_ar', 'chassis_no', 'license_no', 'license_expiry', 'insurance_expiry', 'odometer', 'drivers_list', 'status'],
    rows: filtered(), exportName: 'vehicles', pageSize: 50, onOpen: edit ? (r) => vehicleForm(r, () => g.reload()) : null, rowClass: (r) => (r.status !== 'Active' ? 'row-dim' : ''),
    toolbar: [edit ? btn('Add vehicle', 'plus', () => vehicleForm(null, () => g.reload()), 'primary', { 'data-new': 1 }) : null],
  });
  const draw = () => g.setRows(filtered());
  g.reload = async () => { rows = await get('/api/vehicles'); draw(); };
  const years = [...new Set(rows.map((r) => r.year).filter(Boolean))].sort((a, b) => b - a).map(String);
  const groups = [...new Set(rows.map((r) => r.grp).filter(Boolean))];
  const bar = h('div', { class: 'row wrap cfg-filters' }, selectBox('Period (in service)', [{ value: 'recent', label: 'Started in the last 12 months' }, { value: 'year', label: 'Started this year' }, { value: 'ended', label: 'Left service' }], f.period, (v) => { f.period = v; draw(); }), selectBox('Model year', years, f.year, (v) => { f.year = v; draw(); }), selectBox('Group', groups, f.group, (v) => { f.group = v; draw(); }), selectBox('Status', ['Active', 'Out of service', 'Under repair'], f.status, (v) => { f.status = v; draw(); }),
    h('label', { class: 'ck cfg-filter', style: { paddingTop: 0 } }, h('input', { type: 'checkbox', onchange: (e) => { f.soon = e.target.checked; draw(); } }), 'Licence or insurance due / expired'));
  const due = rows.filter((r) => r.status === 'Active' && soon(r)).length;
  root.append(pageHead({ title: 'Vehicles', sub: 'The company fleet with licence, insurance and driver details. Alpha raises a reminder one month before each licence or insurance expiry.', actions: [h('a', { class: 'btn', href: '#/fuel' }, icon('fuel'), 'Fuel log')] }),
    h('div', { class: 'grid4 cfg-kpis', style: { marginBottom: '14px' } }, kpiCard('Vehicles', rows.length, `${rows.filter((r) => r.status === 'Active').length} active`, 'blue'), kpiCard('Renewals due', due, 'licence or insurance within a month', due ? 'red' : 'green'), kpiCard('Rented', rows.filter((r) => r.rented).length, `${money(rows.filter((r) => r.rented).reduce((s, r) => s + (r.monthly_rent || 0), 0))} SAR a period`, 'orange'), kpiCard('Distance on record', num(rows.reduce((s, r) => s + (r.odometer || 0), 0), 0), 'sum of odometers', 'purple')),
    bar, g.el);
  draw();
};

async function vehicleForm(v, done) {
  const [L, depts, xs] = await Promise.all([xl(), departments(), get('/api/x-settings').catch(() => ({ reminder_days: '30' }))]);
  let cur = v ? await get('/api/vehicles/' + v.id) : null;
  const ph = photoPicker({ url: cur && cur.has_photo ? `/api/vehicles/${cur.id}/photo?t=${Date.now()}` : null, label: 'Vehicle image' });
  const drv = peoplePicker(cur ? cur.driver_ids : [], { placeholder: 'Enter text to search…', noun: 'driver(s)' });
  const v0 = cur || { odometer_unit: L.odometer_units[0], status: 'Active', department: depts[0], year: new Date().getFullYear(), rent_period: 'None' };
  const rem = `Reminder ${xs.reminder_days} days before`;
  const fields = [
    { type: 'tab', label: 'Vehicle Information' }, { type: 'section', label: 'Vehicle' },
    { key: 'vehicle_id', label: 'Vehicle Id', readonly: true, placeholder: 'Assigned when saved' }, { key: 'odometer', label: 'Odometer', type: 'number', min: 0 }, { key: 'odometer_unit', label: 'Odometer unit', type: 'combo', options: opts(L.odometer_units, v0.odometer_unit) },
    { key: 'year', label: 'Year', type: 'number', min: 1950, max: new Date().getFullYear() + 1 }, { key: 'is_external', label: 'External vehicle', type: 'checkbox' }, { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Out of service', 'Under repair'], allowEmpty: false, required: true },
    { key: 'name', label: 'Name', required: true, span: 3 }, { key: 'name_ar', label: 'Name (Arabic)', span: 3 },
    { key: 'grp', label: 'Group', type: 'combo', options: opts(L.vehicle_groups, v0.grp) }, { key: 'vtype', label: 'Type', type: 'combo', options: opts(L.vehicle_types, v0.vtype) }, { key: 'vtype_ar', label: 'Type (Arabic)' },
    { key: 'manufacturer', label: 'Manufacturer' }, { key: 'color', label: 'Colour', type: 'combo', options: opts(L.vehicle_colors, v0.color) }, { key: 'custom_no', label: 'Custom #', hint: 'Your own identification, if you use one' },
    { key: 'chassis_no', label: 'Chassis #' }, { key: 'engine_no', label: 'Engine #' }, { key: 'engine_capacity', label: 'Engine capacity' },
    { key: 'gear', label: 'Gear', type: 'combo', options: opts(L.gear_types, v0.gear) }, { key: 'tyres', label: 'Tyres', hint: 'Type and size; update when tyres change' }, { key: 'fuel_type', label: 'Fuel type', type: 'combo', options: opts(L.fuel_types, v0.fuel_type) },
    { key: 'fuel_brand', label: 'Fuel brand', type: 'combo', options: opts(L.fuel_brands, v0.fuel_brand), hint: 'Fuel station company with a supply agreement' },
    { type: 'section', label: 'Operation, licensing & insurance' },
    { key: 'service_started', label: 'Service started', type: 'date' }, { key: 'service_ended', label: 'Service ended', type: 'date', hint: 'When the vehicle left service' }, { key: 'department', label: 'Department', type: 'select', options: opts(depts, v0.department) },
    { key: 'plate_no', label: 'Plate #' }, { key: 'plate_ar', label: 'Plate (Arabic)' }, { key: 'license_no', label: 'Licence #' }, { key: 'license_expiry', label: 'Renewal (licence expiry)', type: 'date', hint: rem },
    { key: 'insurance_company', label: 'Insurance company' }, { key: 'insurance_no', label: 'Insurance #' }, { key: 'insurance_fees', label: 'Fees', type: 'number', min: 0 }, { key: 'insurance_expiry', label: 'Insurance expiry', type: 'date', hint: rem },
    { type: 'section', label: 'Rental' },
    { key: 'rented', label: 'Rented', type: 'checkbox' }, { key: 'rent_period', label: 'Per period', type: 'select', options: L.rent_periods, show: (x) => x.rented }, { key: 'monthly_rent', label: 'Premium (SAR)', type: 'number', min: 0, show: (x) => x.rented }, { key: 'rent_details', label: 'Rent details', span: 3, show: (x) => x.rented },
    { type: 'section', label: 'Maintenance' },
    { key: 'last_service_date', label: 'Last service', type: 'date' }, { key: 'next_service_km', label: 'Next service at', type: 'number', min: 0, hint: 'Odometer reading' }, { key: 'notes', label: 'Notes', span: 2 },
  ];
  const aside = h('div', { class: 'col' }, ph.el, h('div', {}, h('div', { class: 'lb' }, 'Drivers'), drv.el), btn('File manager', 'clipx', () => { if (!cur) return toast('Save the vehicle first, then attach photos, licence, insurance and accident records', 'err'); import('../files.js').then((m) => m.openFiles('vehicle', cur.id, cur.name)); }, 'sm'));
  tabbedForm({
    title: cur ? `Edit vehicle · ${cur.name}` : 'Add new vehicle', fields, values: { ...v0, vehicle_id: cur ? cur.id : '' }, aside, size: 'xl',
    build: (f) => { addNew(f, 'grp', 'vehicle_groups', 'vehicle group'); addNew(f, 'vtype', 'vehicle_types', 'vehicle type'); addNew(f, 'color', 'vehicle_colors', 'colour'); addNew(f, 'fuel_type', 'fuel_types', 'fuel type'); addNew(f, 'fuel_brand', 'fuel_brands', 'fuel brand'); },
    onSave: async (val, form, closing, m) => {
      const body = { ...val, driver_ids: drv.get() }; if (ph.changed()) body.photo = ph.get();
      if (cur) await put('/api/vehicles/' + cur.id, body); else { const r = await post('/api/vehicles', body); cur = { id: r.id }; }
      cur = await get('/api/vehicles/' + cur.id); done();
      if (!closing) { m.el.querySelector('.modal-h h3').textContent = `Edit vehicle · ${cur.name}`; form.set('vehicle_id', cur.id); }
    },
  });
}

// ---------- fuel log ----------
pages.fuel = async (root) => {
  const [rows, stats, L] = await Promise.all([get('/api/fuel-logs'), get('/api/fuel-stats'), xl()]);
  const vehicles = stats.map((v) => ({ value: v.id, label: `${v.name} (${v.plate_no})` }));
  const open = (row) => modalForm({ title: row ? 'Edit fill-up' : 'Log fuel fill-up', size: 'wide', values: row || { log_date: today(), full_tank: true }, submit: 'Save',
    fields: [{ key: 'vehicle_id', label: 'Vehicle', type: 'combo', options: vehicles, required: true, span: 4 }, { key: 'log_date', label: 'Date', type: 'date', required: true }, { key: 'litres', label: 'Litres', type: 'number', required: true, min: 0.1 }, { key: 'cost', label: 'Cost (SAR)', type: 'number', min: 0 }, { key: 'odometer', label: 'Odometer (km)', type: 'number', min: 0 },
      { key: 'station', label: 'Fuel station', type: 'combo', options: opts(L.fuel_brands, row && row.station), span: 3 }, { key: 'driver', label: 'Driver', type: 'combo', options: empOptions(), span: 3 }, { key: 'full_tank', label: 'Full tank', type: 'checkbox' }, { key: 'notes', label: 'Notes', span: 4 }],
    onSubmit: async (v) => { if (v.station && !L.fuel_brands.includes(v.station)) { try { await post('/api/x-lookups', { kind: 'fuel_brands', value: v.station }); xlReset(); } catch (_) {} } if (row) await put('/api/fuel-logs/' + row.id, v); else await post('/api/fuel-logs', v); toast('Saved'); reroute(); } });
  const g = dgrid({
    rows, exportName: 'fuel-log', pageSize: 25, onOpen: can('write') ? open : null,
    columns: [{ key: 'log_date', label: 'Date', type: 'date' }, { key: 'vehicle_name', label: 'Vehicle', w: 200, render: (r) => h('b', {}, r.vehicle_name) }, { key: 'plate_no', label: 'Plate', cls: 'mono' }, { key: 'litres', label: 'Litres', type: 'num', total: true }, { key: 'cost', label: 'Cost (SAR)', type: 'money', total: true }, { key: 'price_per_litre', label: 'SAR / L', type: 'num' }, { key: 'odometer', label: 'Odometer (km)', type: 'num' }, { key: 'station', label: 'Station' }, { key: 'driver_name', label: 'Driver' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (can('delete') ? btn('', 'trash', async () => { if (await confirmBox('Delete fill-up', 'Delete this fuel record?', { danger: true, okLabel: 'Delete' })) { try { await del('/api/fuel-logs/' + r.id); reroute(); } catch (e) { fail(e); } } }, 'sm ghost danger') : null) }],
    toolbar: [can('write') ? btn('Log fill-up', 'plus', () => open(null), 'primary', { 'data-new': 1 }) : null],
  });
  const totalL = stats.reduce((s, v) => s + v.litres, 0), totalC = stats.reduce((s, v) => s + v.cost, 0);
  root.append(pageHead({ title: 'Fuel log & fill-ups', sub: 'Fuel purchases per vehicle with consumption (km per litre) calculated from odometer readings.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Fill-ups', rows.length, 'recorded', 'blue'), kpiCard('Fuel bought', num(totalL, 0) + ' L', 'all vehicles', 'orange'), kpiCard('Fuel cost', money(totalC), 'SAR', 'red'), kpiCard('Fleet average', (() => { const k = stats.filter((v) => v.km_per_litre); return k.length ? num(k.reduce((s, v) => s + v.km_per_litre, 0) / k.length, 1) + ' km/L' : '—'; })(), 'consumption', 'green')),
    h('div', { class: 'grid4', style: { marginBottom: '16px', '--cols': 'repeat(4,minmax(0,1fr))' } }, stats.map((v) => card(v.name, h('div', {}, h('div', { class: 'muted mono' }, v.plate_no), h('div', { style: { fontSize: '22px', fontWeight: 700, margin: '4px 0' } }, v.km_per_litre ? v.km_per_litre + ' km/L' : '—'), h('small', { class: 'muted' }, `${num(v.litres, 0)} L · ${money(v.cost)} SAR · ${v.fills} fills`))))), g.el);
};

// ---------- lookups editor ----------
pages.lookups = async (root) => {
  if (!can('config')) return root.append(alertBox('warn', 'You need the manager or administrator role to edit lookup lists.'));
  const [lists, more] = await Promise.all([get('/api/lookups-edit'), get('/api/x-lookups-edit')]);
  const cardFor = (l, url, after) => {
    const ta = h('textarea', { class: 'inp', rows: Math.min(10, l.values.length + 1), style: { width: '100%' } }); ta.value = l.values.join('\n');
    return card(l.label, h('div', { class: 'col' }, ta, h('div', { class: 'row' }, l.custom ? h('span', { class: 'chip blue' }, 'customised') : h('span', { class: 'chip gray' }, 'default'), h('span', { class: 'muted' }, `${l.values.length} values`), h('span', { class: 'grow' }),
      l.custom ? btn('Reset', 'undo', async () => { try { await put(url, { key: l.key, kind: l.key, values: null }); xlReset(); await refreshMeta(); toast('Reset to default'); reroute(); } catch (e) { fail(e); } }, 'sm') : null,
      btn('Save', 'check', async () => { try { await put(url, { key: l.key, kind: l.key, values: ta.value.split('\n') }); xlReset(); await refreshMeta(); toast('Saved'); reroute(); } catch (e) { fail(e); } }, 'sm primary'))));
  };
  root.append(pageHead({ title: 'Lookups', sub: 'The drop-down lists used across Alpha. One value per line. Changes apply immediately to new forms. Users with edit rights can also add a value with the + beside a drop-down.' }),
    h('div', { class: 'grid2' }, lists.map((l) => cardFor(l, '/api/lookups-edit'))),
    h('h3', { style: { margin: '22px 0 10px' } }, 'Equipment, fleet, staff and catalogue lists'),
    h('div', { class: 'grid2' }, more.map((l) => cardFor(l, '/api/x-lookups-edit'))));
};

// ---------- report & dashboard designer ----------
const SOURCES = { customers: '/api/customers', projects: '/api/projects', quotations: '/api/quotations', confirmations: '/api/confirmations', orders: '/api/orders', reports: '/api/reports', invoices: '/api/invoices', deliveries: '/api/deliveries', samples: '/api/samples', equipment: '/api/equipment', employees: '/api/employees', ncrs: '/api/ncrs', inquiries: '/api/inquiries', tasks: '/api/tasks' };
pages['report-designer'] = async (root) => {
  const saved = await get('/api/saved-reports');
  let src = 'quotations', data = [], cols = [], filter = '';
  const out = h('div'), colBox = h('div', { class: 'row wrap' }), name = h('input', { class: 'inp', placeholder: 'Name this report to save it' });
  const filt = h('input', { class: 'inp', placeholder: 'Filter rows containing… (optional)' });
  const run = () => {
    const f = filt.value.trim().toLowerCase();
    const rows = data.filter((r) => !f || cols.some((c) => String(r[c] ?? '').toLowerCase().includes(f)));
    out.replaceChildren(rows.length ? (() => { const g = dgrid({ rows: rows.map((r, i) => ({ ...r, __i: i })), rowId: (r) => r.__i, pageSize: 25, exportName: 'custom-report', columns: cols.map((c) => ({ key: c, label: c.replace(/_/g, ' '), type: typeof rows[0][c] === 'number' && !/id$|_no$|code/.test(c) ? 'num' : undefined })) }); return g.el; })() : emptyState('layout', 'No rows', 'Change the filter or choose another data source.'));
  };
  const load = async (preset) => {
    data = await get(SOURCES[src]);
    const keys = data.length ? Object.keys(data[0]).filter((k) => typeof data[0][k] !== 'object' && !/^(pass_hash|data|columns|stats|qc|token)$/.test(k)) : [];
    cols = preset && preset.length ? preset.filter((c) => keys.includes(c)) : keys.slice(0, 7);
    colBox.replaceChildren(...keys.map((k) => h('label', { class: 'row gap-s', style: { cursor: 'pointer', padding: '2px 8px', border: '1px solid var(--line)', borderRadius: '8px', background: 'var(--panel)' } }, h('input', { type: 'checkbox', checked: cols.includes(k), onchange: (e) => { cols = e.target.checked ? [...cols, k] : cols.filter((c) => c !== k); run(); } }), k.replace(/_/g, ' '))));
    run();
  };
  const srcSel = h('select', { class: 'inp sm', onchange: (e) => { src = e.target.value; load(); } }, Object.keys(SOURCES).map((k) => h('option', { value: k, selected: k === src }, k)));
  filt.addEventListener('input', run);
  root.append(pageHead({ title: 'Design reports & dashboards', sub: 'Build your own list report: pick the data, choose the columns, filter, and export. Save the design to reuse it.' }),
    h('div', { class: 'split' },
      h('div', { class: 'col', style: { gap: '14px' } }, card('1 · Data & columns', h('div', { class: 'col' }, h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Data source'), srcSel, h('div', { class: 'grow' }, filt)), colBox)), out),
      h('div', { class: 'col', style: { gap: '14px' } }, card('Save this design', h('div', { class: 'col' }, name, btn('Save design', 'check', async () => { try { await post('/api/saved-reports', { name: name.value, source: src, columns: JSON.stringify(cols), filter: filt.value }); toast('Design saved'); reroute(); } catch (e) { fail(e); } }, 'primary'))),
        card(`Saved designs (${saved.length})`, saved.length ? h('div', { class: 'col gap-s' }, saved.map((s) => h('div', { class: 'row' }, h('a', { href: '#', onclick: async (e) => { e.preventDefault(); src = s.source; srcSel.value = src; filt.value = s.filter || ''; await load(JSON.parse(s.columns || '[]')); } }, s.name), h('small', { class: 'muted grow' }, s.source), btn('', 'x', async () => { try { await del('/api/saved-reports/' + s.id); reroute(); } catch (e) { fail(e); } }, 'sm ghost danger')))) : h('div', { class: 'muted' }, 'No saved designs yet.')))));
  await load();
};
export default (root, args) => pages[args.name](root);
