'use strict';
// Area E: configuration, equipment, fleet. Extended employee / equipment / service / vehicle records, schedules,
// lookup lists with "add new", extended company settings. Mounted BEFORE the older routes so these handlers take precedence.
const { q, tx, audit, getSetting, setSetting } = require('./db');
const { HttpError, need, can } = require('./auth');
const D = require('./domain');
const E = require('./domain2');

const bad = (m) => new HttpError(400, m);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);
const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const nul = (v) => (blank(v) ? null : typeof v === 'string' ? v.trim() : v);
const flag = (v) => (v ? 1 : 0);
const isDate = (v) => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');

// ---------- schedule maths (shared by equipment calibration and maintenance) ----------
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-12
const mk = (y, m, d) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, daysIn(y, m))).padStart(2, '0')}`;
function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = (y * 12 + (m - 1)) + Number(n);
  return mk(Math.floor(t / 12), (t % 12) + 1, d);
}
// mode: 'yearly' (day+month) | 'months' (every N months) | 'once' (a fixed date)
function nextFromSchedule(s, last, ref = today()) {
  if (s.mode === 'yearly') {
    // a recorded calibration serves the current slot: the next scheduled date is the first one more than a month after it
    const base = isDate(last) ? addMonths(last, 1) : ref;
    const day = Number(s.day), mon = Number(s.month);
    let y = Number(base.slice(0, 4));
    let c = mk(y, mon, day);
    while (c <= base) { y++; c = mk(y, mon, day); }
    return c;
  }
  const base = isDate(last) ? last : ref;
  if (s.mode === 'months') return addMonths(base, Number(s.every));
  if (s.mode === 'once') return isDate(s.once) ? s.once : null;
  return null;
}
function occurrenceText(s, next) {
  if (s.mode === 'yearly') return `Every year on ${ordinal(Number(s.day))} ${MONTHS[Number(s.month) - 1]}${next ? ` (next ${next})` : ''}`;
  if (s.mode === 'months') return Number(s.every) === 1 ? `Every month${next ? ` (next ${next})` : ''}` : `Every ${Number(s.every)} months${next ? ` (next ${next})` : ''}`;
  if (s.mode === 'once') return s.once ? `Only once, on ${s.once}` : 'Only once';
  return '';
}
function checkSchedule(s, what) {
  if (!s.mode) return;
  if (!['yearly', 'months', 'once'].includes(s.mode)) throw bad(`${what}: unknown schedule type`);
  if (s.mode === 'yearly') {
    const day = Number(s.day), mon = Number(s.month);
    if (!Number.isInteger(mon) || mon < 1 || mon > 12) throw bad(`${what}: choose the month of the year`);
    if (!Number.isInteger(day) || day < 1 || day > daysIn(2024, mon)) throw bad(`${what}: day ${s.day} does not exist in ${MONTHS[mon - 1]}`);
  }
  if (s.mode === 'months') { const n = Number(s.every); if (!Number.isInteger(n) || n < 1 || n > 120) throw bad(`${what}: the interval must be 1 to 120 months`); }
  if (s.mode === 'once' && !isDate(s.once)) throw bad(`${what}: enter the date for a one-off schedule`);
}

// ---------- lookup lists with "add new" ----------
const XL_DEFAULT = {
  equipment_types: ['Resistivity meter', 'Seismograph', 'GPR unit', 'Magnetometer', 'Gravimeter', 'GNSS receiver', 'Balance', 'Oven', 'Sieve', 'Thermometer', 'Compression machine', 'Gauge', 'Cable / accessory', 'Computer / logger', 'Other'],
  equipment_makes: [],
  equipment_models: [],
  tolerance_basis: ['Absolute', 'Percent of reading', 'Percent of full scale', 'Class'],
  range_units: ['m', 'mm', 'kg', 'g', '°C', 'kN', 'MPa', 'Ohm-m', 'mS/m', 'MHz', 'Hz', 'nT', 'mGal', 'V', 'A', 'L', 'No.'],
  resolution_units: ['m', 'mm', 'kg', 'g', '°C', 'kN', 'MPa', 'Ohm-m', 'mS/m', 'MHz', 'Hz', 'nT', 'mGal', 'V', 'A', 'L'],
  display_types: ['Digital', 'Analogue', 'Dial', 'Touch screen', 'Software'],
  uncertainty_units: ['%', 'mm', 'g', '°C', 'kN', 'Ohm-m', 'mS/m', 'nT', 'mGal'],
  calibration_providers: ['Gulf Calibration Services', 'Manufacturer', 'National metrology centre'],
  calibration_statuses: ['Calibrated', 'In Tolerance', 'Calibrated (adjusted)', 'Out of Tolerance', 'Failed', 'Not required', 'Pending'],
  maintenance_statuses: ['Maintained', 'Due', 'Overdue', 'In service', 'Not required'],
  equipment_locations: ['Main store, Riyadh', 'Calibration lab', 'Site vehicle 1', 'Site vehicle 2', 'Main Geophysics Laboratory'],
  vehicle_groups: ['Geophysical', 'Geotechnical', 'Materials Testing', 'Drill Department', 'Management'],
  vehicle_types: ['Car', 'Pickup', 'Truck', 'Tractor', 'Drilling rig', 'Van', 'Boat', 'Trailer'],
  vehicle_colors: ['White', 'Black', 'Silver', 'Grey', 'Beige', 'Blue', 'Red', 'Green', 'Orange', 'Yellow'],
  fuel_types: ['Petrol 91', 'Petrol 95', 'Petrol 98', 'Diesel'],
  fuel_brands: ['Aldrees', 'Petromin', 'Sasco', 'Total', 'Aramco Retail'],
  gear_types: ['Automatic', 'Manual', 'Semi-automatic'],
  odometer_units: ['Kilometer', 'Mile', 'Hour'],
  rent_periods: ['None', 'Daily', 'Weekly', 'Monthly', 'Yearly'],
  service_types: ['Service', 'Test', 'System'],
  activity_types: ['Geophysical Testing', 'Geotechnical Investigation', 'Materials Testing', 'Calibration', 'Consultancy'],
  service_locations: ['Geophysical in-situ', 'Laboratory', 'Chemical lab', 'Concrete lab', 'Field laboratory'],
  template_types: ['None', 'External file', 'Work template', 'Excel template', 'Built-in form'],
  test_discovery: ['Manual', 'By sample type', 'By specification'],
  job_titles: ['Director', 'General Manager', 'Head of Department', 'Senior Geophysicist', 'Geophysicist', 'Technical Reviewer', 'Survey Party Chief', 'Survey Technician', 'Technician', 'Driller', 'Driver', 'Lab Analyst', 'Finance Officer', 'Administrator'],
  nationalities: ['Saudi', 'Jordanian', 'Egyptian', 'Pakistani', 'Indian', 'Sudanese', 'Yemeni', 'Syrian', 'Filipino', 'Other'],
};
const XL_LABELS = {
  equipment_types: 'Equipment types', equipment_makes: 'Equipment makes', equipment_models: 'Equipment models', tolerance_basis: 'Tolerance basis', range_units: 'Range units', resolution_units: 'Resolution units', display_types: 'Display types', uncertainty_units: 'Uncertainty units',
  calibration_providers: 'Calibration providers', calibration_statuses: 'Calibration statuses', maintenance_statuses: 'Maintenance statuses', equipment_locations: 'Equipment locations', vehicle_groups: 'Vehicle groups', vehicle_types: 'Vehicle types',
  vehicle_colors: 'Vehicle colours', fuel_types: 'Fuel types', fuel_brands: 'Fuel brands / stations', gear_types: 'Gear types', odometer_units: 'Odometer units', rent_periods: 'Rent periods', service_types: 'Service types',
  activity_types: 'Activity types', service_locations: 'Service locations', template_types: 'Template types', test_discovery: 'Test discovery', job_titles: 'Job titles', nationalities: 'Nationalities',
};
const xlAll = () => {
  const ov = JSON.parse(getSetting('x_lookups', '{}'));
  const out = {};
  for (const k of Object.keys(XL_DEFAULT)) out[k] = ov[k] || XL_DEFAULT[k];
  return out;
};
const xlSave = (kind, values) => {
  const ov = JSON.parse(getSetting('x_lookups', '{}'));
  if (values === null) delete ov[kind]; else ov[kind] = values;
  setSetting('x_lookups', JSON.stringify(ov));
};
const cleanList = (arr) => [...new Set((arr || []).map((x) => String(x).trim()).filter(Boolean))];

// ---------- extended company settings ----------
const SETTING_KEYS = ['company_name', 'company_name_ar', 'company_address', 'company_phone', 'company_email', 'company_website', 'company_vat', 'company_cr', 'default_conditions', 'require_equipment', 'reminder_days', 'bank_details', 'report_footer', 'working_week'];

// ---------- column whitelists ----------
const EMP_X = ['middle_name', 'arabic_name', 'job_title', 'mobile', 'business_unit', 'identification2', 'is_office', 'is_lab', 'is_site', 'is_driver', 'is_driller', 'start_date', 'end_date', 'vacation_days', 'vacation_taken', 'visa_title', 'nationality', 'birth_date', 'gender', 'id_no', 'id_expiry', 'passport_no', 'passport_expiry', 'emergency_name', 'emergency_phone', 'emergency_relation', 'address', 'notes'];
const EMP_FLAGS = ['is_office', 'is_lab', 'is_site', 'is_driver', 'is_driller'];
const EQ_X = ['legacy_id', 'eq_type', 'make', 'size', 'is_master', 'tolerance_basis', 'tolerance', 'range_capacity', 'range_unit', 'resolution', 'resolution_unit', 'traceability', 'display_type', 'project_id', 'uncertainty', 'uncertainty_unit', 'purchase_note', 'retired_date',
  'cal_procedure_no', 'has_next_cal', 'cal_sched_mode', 'cal_sched_day', 'cal_sched_month', 'cal_sched_every', 'cal_sched_once', 'cal_occurrence', 'cal_external', 'cal_provider', 'cal_internal_by',
  'has_next_maint', 'maint_sched_mode', 'maint_sched_day', 'maint_sched_month', 'maint_sched_every', 'maint_sched_once', 'maint_occurrence', 'maint_status', 'maint_procedure'];
const SVC_X = ['element', 'sub_location', 'activity_type', 'date_added', 'sampling_method', 'init_prep_method', 'dispose_immediately', 'sample_prep_method', 'test_discovery', 'spec_code', 'parameters_editable', 'test_parameters', 'pass_fail_required', 'enable_result_set',
  'template_name', 'report_designation', 'report_title', 'file_template', 'builtin_template', 'use_uncertainty', 'prep_days', 'test_days', 'report_days', 'show_in_price_list', 'visible_to_customer', 'conducted_by_others', 'plugin_type', 'plugin_name', 'plugin_file', 'arabic_description', 'notes', 'uncertainty', 'uncertainty_unit', 'standard_ref', 'accredited'];
const VEH_X = ['name_ar', 'vtype_ar', 'plate_ar', 'odometer_unit', 'is_external', 'custom_no', 'chassis_no', 'engine_no', 'engine_capacity', 'gear', 'tyres', 'fuel_brand', 'service_started', 'service_ended', 'department', 'insurance_fees', 'rent_period', 'rent_details', 'next_service_km', 'last_service_date'];
const BOOLS = new Set(['is_office', 'is_lab', 'is_site', 'is_driver', 'is_driller', 'is_master', 'has_next_cal', 'cal_external', 'has_next_maint', 'element', 'dispose_immediately', 'parameters_editable', 'pass_fail_required', 'enable_result_set', 'use_uncertainty', 'show_in_price_list', 'visible_to_customer', 'conducted_by_others', 'accredited', 'is_external']);
const NUMS = new Set(['vacation_days', 'vacation_taken', 'project_id', 'uncertainty', 'cal_sched_day', 'cal_sched_month', 'cal_sched_every', 'maint_sched_day', 'maint_sched_month', 'maint_sched_every', 'prep_days', 'test_days', 'report_days', 'insurance_fees', 'next_service_km']);
const DATES = new Set(['start_date', 'end_date', 'birth_date', 'id_expiry', 'passport_expiry', 'retired_date', 'cal_sched_once', 'maint_sched_once', 'date_added', 'service_started', 'service_ended', 'last_service_date']);

function pickExtras(list, data, label) {
  const out = {};
  for (const c of list) {
    if (!(c in data)) continue;
    let v = data[c];
    if (BOOLS.has(c)) { out[c] = v === null || v === undefined ? null : flag(v); continue; }
    v = nul(v);
    if (v !== null && NUMS.has(c)) { v = Number(v); if (!Number.isFinite(v)) throw bad(`${label}: ${c.replace(/_/g, ' ')} must be a number`); if (v < 0) throw bad(`${label}: ${c.replace(/_/g, ' ')} cannot be negative`); }
    if (v !== null && DATES.has(c) && !isDate(v)) throw bad(`${label}: ${c.replace(/_/g, ' ')} must be a valid date`);
    out[c] = v;
  }
  return out;
}
function writeExtras(table, id, extras) {
  const keys = Object.keys(extras);
  if (keys.length) q.run(`UPDATE ${table} SET ${keys.map((k) => k + '=?').join(',')} WHERE id=?`, ...keys.map((k) => extras[k]), id);
}
const setUncertainties = (entity, id, rows, user) => {
  if (!Array.isArray(rows)) return;
  q.run('DELETE FROM uncertainties WHERE entity=? AND entity_id=?', entity, id);
  const clean = rows.filter((r) => r && !blank(r.value));
  for (const r of clean) {
    const v = Number(r.value);
    if (!Number.isFinite(v) || v < 0) throw bad('Uncertainty values must be numbers of zero or more');
    if (!blank(r.on_date) && !isDate(r.on_date)) throw bad('Uncertainty dates must be valid dates');
    q.run('INSERT INTO uncertainties(entity,entity_id,value,unit,on_date,note,created_by) VALUES(?,?,?,?,?,?,?)', entity, id, v, nul(r.unit), nul(r.on_date) || today(), nul(r.note), user.username);
  }
  // mirror the latest value on the parent row
  const last = q.get('SELECT value, unit FROM uncertainties WHERE entity=? AND entity_id=? ORDER BY on_date DESC, id DESC', entity, id);
  const table = entity === 'service' ? 'services' : 'equipment';
  q.run(`UPDATE ${table} SET uncertainty=?, uncertainty_unit=? WHERE id=?`, last ? last.value : null, last ? last.unit : null, id);
};
const photoOk = (v) => {
  if (blank(v)) return null;
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v)) throw bad('The picture must be a PNG, JPG, WEBP or GIF image');
  if (v.length > 600000) throw bad('The picture is too large (maximum about 400 KB). Choose a smaller image.');
  return v;
};
const sendPhoto = (res, data) => {
  const m = /^data:(image\/[a-z+]+);base64,(.*)$/s.exec(data || '');
  if (!m) return res.status(404).json({ error: 'No picture' });
  res.set('Content-Type', m[1]); res.set('Cache-Control', 'private, max-age=60'); res.send(Buffer.from(m[2], 'base64'));
};

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const body = (req) => req.body || {};
  const idp = (req) => int(req.params.id);

  // ===== lookups =====
  get('/api/x-lookups', () => xlAll());
  get('/api/x-lookups-edit', (req) => { need(req.user, 'config'); const ov = JSON.parse(getSetting('x_lookups', '{}')); const all = xlAll(); return Object.keys(XL_DEFAULT).map((k) => ({ key: k, label: XL_LABELS[k] || k, values: all[k], custom: !!ov[k] })); });
  app.post('/api/x-lookups', wrap((req) => { // add one value ("add new" next to a drop-down)
    need(req.user, 'write');
    const { kind } = body(req); const value = String(body(req).value || '').trim();
    if (!XL_DEFAULT[kind]) throw bad('Unknown list');
    if (!value) throw bad('Enter a value');
    if (value.length > 60) throw bad('Values are limited to 60 characters');
    const cur = xlAll()[kind];
    const exist = cur.find((x) => x.toLowerCase() === value.toLowerCase());
    if (exist) return { value: exist, existed: true, values: cur };
    const next = [...cur, value];
    xlSave(kind, next);
    audit(req.user, 'lookup', 'settings', kind, value);
    return { value, values: next };
  }));
  app.put('/api/x-lookups-edit', wrap((req) => {
    need(req.user, 'config');
    const { kind, values } = body(req);
    if (!XL_DEFAULT[kind]) throw bad('This list cannot be edited');
    if (values === null) xlSave(kind, null);
    else {
      const v = cleanList(values);
      if (!v.length && !['equipment_makes', 'equipment_models'].includes(kind)) throw bad('A list needs at least one value');
      if (v.some((x) => x.length > 60)) throw bad('Values are limited to 60 characters');
      xlSave(kind, v);
    }
    audit(req.user, 'lookup', 'settings', kind, '');
    return { ok: true };
  }));

  // ===== company settings (extended) =====
  get('/api/x-settings', () => Object.fromEntries(SETTING_KEYS.map((k) => [k, getSetting(k, k === 'reminder_days' ? '30' : k === 'working_week' ? 'Sun-Thu' : '')])));
  app.put('/api/x-settings', wrap((req) => {
    need(req.user, 'config');
    const b = body(req);
    if ('company_name' in b && blank(b.company_name)) throw bad('Company name is required');
    if ('company_email' in b && !blank(b.company_email) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.company_email)) throw bad('Company email is not a valid address');
    if ('company_vat' in b && !blank(b.company_vat) && !/^\d{15}$/.test(String(b.company_vat).replace(/\s/g, ''))) throw bad('The VAT registration number has 15 digits');
    if ('reminder_days' in b) { const n = Number(b.reminder_days); if (!Number.isInteger(n) || n < 1 || n > 365) throw bad('Reminder days must be a whole number between 1 and 365'); }
    for (const k of SETTING_KEYS) if (k in b) setSetting(k, String(b[k] ?? '').slice(0, 3000));
    audit(req.user, 'update', 'settings', '', 'company settings');
    return { ok: true };
  }));

  // ===== employees =====
  const EMP_SEL = `SELECT e.id, e.code, e.first_name, e.last_name, e.title, e.email, e.phone, e.department, e.supervisor_id, e.staff_type, e.certification, e.active, e.created_at,
    e.middle_name, e.arabic_name, e.full_name, e.job_title, e.mobile, e.business_unit, e.identification2, e.is_office, e.is_lab, e.is_site, e.is_driver, e.is_driller, e.start_date, e.end_date, e.vacation_days, e.vacation_taken, e.visa_title,
    e.nationality, e.birth_date, e.gender, e.id_no, e.id_expiry, e.passport_no, e.passport_expiry, e.emergency_name, e.emergency_phone, e.emergency_relation, e.address, e.notes,
    CASE WHEN e.photo IS NULL THEN 0 ELSE 1 END has_photo,
    e.first_name || ' ' || e.last_name name, s.first_name || ' ' || s.last_name supervisor_name,
    COALESCE(e.vacation_days,0) - COALESCE(e.vacation_taken,0) vacation_left,
    (SELECT COUNT(*) FROM files f WHERE f.entity='employee' AND f.entity_id=e.id) file_count
    FROM employees e LEFT JOIN employees s ON s.id=e.supervisor_id`;
  const fullName = (r) => [r.title, r.first_name, r.middle_name, r.last_name].filter((x) => !blank(x)).join(' ');
  get('/api/employees', () => q.all(`${EMP_SEL} ORDER BY e.id`).map((e) => ({ ...e, full_name: e.full_name || fullName(e) })));
  get('/api/employees/:id', (req) => { const e = D.must(q.get(`${EMP_SEL} WHERE e.id=?`, idp(req)), 'Employee'); return { ...e, full_name: e.full_name || fullName(e) }; });
  app.get('/api/employees/:id/photo', (req, res, next) => { try { const r = q.get('SELECT photo FROM employees WHERE id=?', int(req.params.id)); sendPhoto(res, r && r.photo); } catch (e) { next(e); } });
  const saveEmployee = (user, data, id) => {
    need(user, 'config');
    const d = { ...data };
    const cur = id ? D.must(q.get('SELECT * FROM employees WHERE id=?', id), 'Employee') : {};
    const m = { ...cur, ...d };
    if (!id && (blank(d.first_name) || blank(d.last_name))) throw bad('First and last name are required');
    if ('first_name' in d && blank(d.first_name)) throw bad('First name is required');
    if ('last_name' in d && blank(d.last_name)) throw bad('Last name is required');
    if (!blank(m.email) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.email)) throw bad('Email is not a valid address');
    if (!blank(d.email) && q.get('SELECT 1 FROM employees WHERE email=? COLLATE NOCASE AND id IS NOT ?', d.email, id || null)) throw bad('That email address belongs to another employee');
    if (id && d.supervisor_id && Number(d.supervisor_id) === id) throw bad('An employee cannot supervise themselves');
    if (d.supervisor_id) { // no loops in the reporting chain
      let s = Number(d.supervisor_id), n = 0;
      while (s && n++ < 20) { if (id && s === id) throw bad('That would create a loop in the reporting line'); const r = q.get('SELECT supervisor_id FROM employees WHERE id=?', s); s = r && r.supervisor_id; }
    }
    // staff-type checkboxes <-> legacy staff_type
    const anyFlag = EMP_FLAGS.some((f) => f in d);
    if (anyFlag) { for (const f of EMP_FLAGS) if (!(f in d)) d[f] = cur[f]; }
    else if ('staff_type' in d && d.staff_type) { d.is_site = d.staff_type === 'Site'; d.is_lab = d.staff_type === 'Lab'; d.is_office = d.staff_type === 'Office'; if (id) { d.is_driver = cur.is_driver; d.is_driller = cur.is_driller; } }
    if (anyFlag || 'staff_type' in d) d.staff_type = d.is_site ? 'Site' : d.is_lab ? 'Lab' : 'Office';
    if (!id && !anyFlag && !('staff_type' in d)) { d.staff_type = 'Office'; d.is_office = 1; }
    const extras = pickExtras(EMP_X, d, 'Employee');
    if ('photo' in d && d.photo !== 'keep') extras.photo = photoOk(d.photo);
    const sd = extras.start_date ?? cur.start_date, ed = extras.end_date ?? cur.end_date;
    if (sd && ed && ed < sd) throw bad('The end date cannot be before the start date');
    const vd = extras.vacation_days ?? cur.vacation_days, vt = extras.vacation_taken ?? cur.vacation_taken;
    if (vd != null && vt != null && vt > vd + 0.001) throw bad('Vacation days taken exceed the yearly entitlement');
    let rid = id;
    tx(() => {
      const base = {};
      for (const k of ['code', 'first_name', 'last_name', 'title', 'email', 'phone', 'department', 'supervisor_id', 'staff_type', 'certification', 'active']) if (k in d) base[k] = d[k];
      rid = D.saveEmployee(user, base, id);
      const row = q.get('SELECT * FROM employees WHERE id=?', rid);
      extras.full_name = fullName({ ...row, ...extras });
      writeExtras('employees', rid, extras);
    });
    return rid;
  };
  app.post('/api/employees', wrap((req) => ({ id: saveEmployee(req.user, body(req)) })));
  app.put('/api/employees/:id', wrap((req) => ({ id: saveEmployee(req.user, body(req), idp(req)) })));
  app.delete('/api/employees/:id', wrap((req) => {
    const id = idp(req);
    D.deleteGeneric(req.user, 'employees', id, 'Employee', [
      ['SELECT 1 FROM order_items WHERE performed_by=?', 'This employee is assigned to activities. Mark them inactive instead.'],
      ['SELECT 1 FROM equipment WHERE custodian=?', 'This employee is the custodian of equipment. Reassign it first or mark them inactive.'],
      ['SELECT 1 FROM users WHERE employee_id=?', 'A user account is linked to this employee. Disable the user or unlink it first.'],
      ['SELECT 1 FROM employees WHERE supervisor_id=?', 'This employee supervises other employees. Change their supervisor first.'],
      ['SELECT 1 FROM sample_tests WHERE analyst=?', 'This employee has recorded laboratory results. Mark them inactive instead.'],
    ]);
    q.run('DELETE FROM vehicle_drivers WHERE employee_id=?', id); q.run('DELETE FROM service_staff WHERE employee_id=?', id); q.run('UPDATE vehicles SET driver=NULL WHERE driver=?', id);
    return { ok: true };
  }));

  // ===== equipment =====
  const applySchedule = (kind, d, cur) => { // kind: 'cal' | 'maint'. mutates d
    const p = kind === 'cal' ? 'cal' : 'maint', lastKey = kind === 'cal' ? 'last_cal' : 'last_maint', nextKey = kind === 'cal' ? 'next_cal' : 'next_maint', has = `has_next_${p}`;
    const label = kind === 'cal' ? 'Calibration schedule' : 'Maintenance schedule';
    const m = { ...cur, ...d };
    const s = { mode: m[`${p}_sched_mode`] || '', day: m[`${p}_sched_day`], month: m[`${p}_sched_month`], every: m[`${p}_sched_every`], once: m[`${p}_sched_once`] };
    if (has in d && !d[has]) { d[nextKey] = null; d[`${p}_occurrence`] = null; return; }
    if (!s.mode) return;
    checkSchedule(s, label);
    if (m[lastKey] && !isDate(m[lastKey])) throw bad(`${label}: the last date is not valid`);
    const touched = ['mode', 'day', 'month', 'every', 'once'].some((k) => `${p}_sched_${k}` in d) || lastKey in d || !m[nextKey];
    if (touched) {
      const next = nextFromSchedule(s, m[lastKey]);
      d[nextKey] = next;
      d[`${p}_occurrence`] = occurrenceText(s, next);
      if (s.mode === 'months') d[kind === 'cal' ? 'cal_freq_months' : 'maint_freq_months'] = Number(s.every);
      if (s.mode === 'yearly') d[kind === 'cal' ? 'cal_freq_months' : 'maint_freq_months'] = 12;
    }
  };
  const saveEquipment = (user, data, id) => {
    need(user, 'config');
    const d = { ...data };
    const cur = id ? D.must(q.get('SELECT * FROM equipment WHERE id=?', id), 'Equipment') : {};
    if (!id && blank(d.description)) throw bad('Equipment description is required');
    if ('description' in d && blank(d.description)) throw bad('Equipment description is required');
    if (!blank(d.alt_id) && d.alt_id !== cur.alt_id && q.get('SELECT asset_tag FROM equipment WHERE alt_id=? COLLATE NOCASE AND id IS NOT ?', d.alt_id, id || null)) throw bad('That alternative ID is already used by another equipment record');
    for (const k of ['last_cal', 'next_cal', 'last_maint', 'next_maint', 'purchase_date', 'in_service_date']) if (!blank(d[k]) && !isDate(d[k])) throw bad(`${k.replace(/_/g, ' ')} must be a valid date`);
    for (const k of ['last_cal', 'last_maint']) if (!blank(d[k]) && d[k] > today()) throw bad(`${k === 'last_cal' ? 'The last calibration date' : 'The last maintenance date'} cannot be in the future`);
    if (d.purchase_price != null && d.purchase_price !== '' && Number(d.purchase_price) < 0) throw bad('Purchase price cannot be negative');
    const extras = pickExtras(EQ_X, d, 'Equipment');
    if (extras.retired_date && (d.purchase_date || cur.purchase_date) && extras.retired_date < (d.purchase_date || cur.purchase_date)) throw bad('The retired date cannot be before the purchase date');
    if (extras.cal_external && !blank(d.cal_internal_by)) extras.cal_internal_by = null;
    const merged = { ...d, ...extras };
    applySchedule('cal', merged, cur); applySchedule('maint', merged, cur);
    for (const k of ['next_cal', 'next_maint', 'cal_freq_months', 'maint_freq_months']) if (k in merged) d[k] = merged[k];
    for (const k of ['cal_occurrence', 'maint_occurrence']) if (k in merged) extras[k] = merged[k];
    const base = {};
    for (const k of ['asset_tag', 'description', 'alt_id', 'serial_no', 'model', 'manufacturer', 'methods', 'conn_mode', 'kind', 'department', 'custodian', 'location', 'status', 'supplier', 'purchase_date', 'purchase_price', 'in_service_date', 'notes', 'cal_method', 'last_cal', 'cal_freq_months', 'next_cal', 'cal_cert_no', 'cal_status', 'cal_reminder', 'last_maint', 'maint_freq_months', 'next_maint', 'maint_reminder']) if (k in d) base[k] = d[k];
    let rid = id;
    tx(() => {
      // base save derives next dates from "last + frequency" only when next is absent: with has_next off we must keep it null
      rid = D.saveEquipment(user, base, id);
      if ('has_next_cal' in extras && !extras.has_next_cal) q.run('UPDATE equipment SET next_cal=NULL WHERE id=?', rid);
      if ('has_next_maint' in extras && !extras.has_next_maint) q.run('UPDATE equipment SET next_maint=NULL WHERE id=?', rid);
      writeExtras('equipment', rid, extras);
      if (Array.isArray(d.uncertainties)) setUncertainties('equipment', rid, d.uncertainties, user);
    });
    return rid;
  };
  app.post('/api/equipment', wrap((req) => ({ id: saveEquipment(req.user, body(req)) })));
  app.put('/api/equipment/:id', wrap((req) => ({ id: saveEquipment(req.user, body(req), idp(req)) })));
  app.delete('/api/equipment/:id', wrap((req) => {
    const id = idp(req);
    D.deleteGeneric(req.user, 'equipment', id, 'Equipment', [
      ['SELECT 1 FROM activity_equipment WHERE equipment_id=?', 'This equipment was used on activities (traceability). Set its status to Out of service or retired instead of deleting it.'],
      ['SELECT 1 FROM sample_tests WHERE equipment_id=?', 'This equipment was used for laboratory tests (traceability). Set its status to Out of service or retired instead.'],
      ['SELECT 1 FROM field_tests WHERE equipment_id=?', 'This equipment was used for field tests (traceability). Set its status to Out of service or retired instead.'],
      ['SELECT 1 FROM datasets WHERE equipment_id=?', 'Field data was captured with this equipment. Set its status to Out of service or retired instead.'],
    ]);
    q.run('DELETE FROM equipment_events WHERE equipment_id=?', id); q.run("DELETE FROM uncertainties WHERE entity='equipment' AND entity_id=?", id); q.run('DELETE FROM service_equipment WHERE equipment_id=?', id);
    q.run('UPDATE api_keys SET active=0 WHERE equipment_id=?', id);
    return { ok: true };
  }));
  get('/api/uncertainties', (req) => {
    if (!['equipment', 'service'].includes(req.query.entity)) throw bad('Bad entity');
    return q.all('SELECT id, value, unit, on_date, note FROM uncertainties WHERE entity=? AND entity_id=? ORDER BY on_date DESC, id DESC', req.query.entity, int(req.query.entity_id));
  });
  // schedule preview used by the Schedule dialog
  get('/api/x-schedule', (req) => {
    const s = { mode: req.query.mode, day: req.query.day, month: req.query.month, every: req.query.every, once: req.query.once };
    checkSchedule(s, 'Schedule');
    const next = nextFromSchedule(s, req.query.last);
    return { next, text: occurrenceText(s, next) };
  });
  // calibration / maintenance event: store the certificate / report columns and keep the schedule consistent
  app.post('/api/equipment/:id/events', wrap((req) => {
    const id = idp(req), b = body(req);
    const eq = D.must(q.get('SELECT * FROM equipment WHERE id=?', id), 'Equipment');
    for (const k of ['cert_date', 'report_date', 'ncr_date']) if (!blank(b[k]) && !isDate(b[k])) throw bad(`${k.replace(/_/g, ' ')} must be a valid date`);
    let eid;
    tx(() => {
      eid = E.addEquipmentEvent(req.user, id, b);
      q.run('UPDATE equipment_events SET cert_date=?, report_no=?, report_date=?, ncr_no=?, ncr_date=? WHERE id=?', nul(b.cert_date), nul(b.report_no), nul(b.report_date), nul(b.ncr_no), nul(b.ncr_date), eid);
      const kind = b.kind, date = b.event_date || today();
      if (kind === 'calibration' || kind === 'maintenance') {
        const p = kind === 'calibration' ? 'cal' : 'maint';
        const cur = q.get('SELECT * FROM equipment WHERE id=?', id);
        if (cur[`${p}_sched_mode`] && cur[`has_next_${p}`] !== 0 && blank(b.due_date) && b.result !== 'fail') {
          const s = { mode: cur[`${p}_sched_mode`], day: cur[`${p}_sched_day`], month: cur[`${p}_sched_month`], every: cur[`${p}_sched_every`], once: cur[`${p}_sched_once`] };
          if (s.mode === 'yearly') { // work done well away from its yearly slot starts a new cycle on that day
            const y = Number(date.slice(0, 4)), t0 = Date.parse(date);
            const near = [y - 1, y, y + 1].some((yy) => Math.abs(Date.parse(mk(yy, Number(s.month), Number(s.day))) - t0) <= 45 * 864e5);
            if (!near) { s.day = Number(date.slice(8, 10)); s.month = Number(date.slice(5, 7)); q.run(`UPDATE equipment SET ${p}_sched_day=?, ${p}_sched_month=? WHERE id=?`, s.day, s.month, id); }
          }
          const next = nextFromSchedule(s, date);
          q.run(`UPDATE equipment SET next_${p}=?, ${p}_occurrence=? WHERE id=?`, next, occurrenceText(s, next), id);
        }
        if (kind === 'calibration') {
          if (!blank(b.vendor)) q.run('UPDATE equipment SET cal_external=1, cal_provider=? WHERE id=?', b.vendor, id);
        } else q.run("UPDATE equipment SET maint_status=? WHERE id=?", b.result === 'deferred' ? 'Due' : 'Maintained', id);
      }
    });
    return { id: eid };
  }));

  // ===== services =====
  const SVC_SEL = `SELECT s.*, (SELECT COUNT(*) FROM service_params p WHERE p.service_id=s.id) param_count, (SELECT COUNT(*) FROM service_equipment x WHERE x.service_id=s.id) equipment_count,
    (SELECT COUNT(*) FROM service_staff x WHERE x.service_id=s.id) staff_count, (SELECT COUNT(*) FROM files f WHERE f.entity='service' AND f.entity_id=s.id) file_count,
    (SELECT COUNT(*) FROM quotation_lines l WHERE l.service_id=s.id) quote_uses FROM services s`;
  const svcLinks = (id) => ({
    params: q.all('SELECT id, kind, name, unit, spec_min, spec_max, default_value, required FROM service_params WHERE service_id=? ORDER BY sort, id', id),
    equipment_ids: q.all('SELECT equipment_id FROM service_equipment WHERE service_id=?', id).map((r) => r.equipment_id),
    staff_ids: q.all('SELECT employee_id FROM service_staff WHERE service_id=?', id).map((r) => r.employee_id),
    uncertainties: q.all("SELECT id, value, unit, on_date, note FROM uncertainties WHERE entity='service' AND entity_id=? ORDER BY on_date DESC, id DESC", id),
  });
  get('/api/services', () => q.all(`${SVC_SEL} ORDER BY s.service_group, s.description`));
  get('/api/services/:id', (req) => { const s = D.must(q.get(`${SVC_SEL} WHERE s.id=?`, idp(req)), 'Service'); return { ...s, ...svcLinks(s.id) }; });
  const TEMPLATE_PLUGIN = { 'Excel template': 'Excel Template', 'Built-in form': 'Built-in Form', 'External file': 'External File', 'Work template': 'Work Template' };
  const saveService = (user, data, id) => {
    need(user, 'config');
    const d = { ...data };
    const cur = id ? D.must(q.get('SELECT * FROM services WHERE id=?', id), 'Service') : {};
    if (!id && blank(d.description)) throw bad('Description is required');
    if ('description' in d && blank(d.description)) throw bad('Description is required');
    if ('type' in d && !blank(d.type) && !['Service', 'Test', 'System'].includes(d.type)) throw bad('Type must be Service, Test or System');
    if ('price' in d && !blank(d.price) && Number(d.price) < 0) throw bad('The unit price cannot be negative');
    if (d.template_type && !['None', 'External file', 'Work template', 'Excel template', 'Built-in form', 'Word template'].includes(d.template_type)) throw bad('Unknown template type');
    const extras = pickExtras(SVC_X, d, 'Service');
    for (const k of ['prep_days', 'test_days', 'report_days']) if (extras[k] != null && !Number.isInteger(extras[k])) throw bad('Service periods are whole days');
    if (!id && !extras.date_added) extras.date_added = today();
    const tt = d.template_type || cur.template_type;
    if ((d.template_type || !cur.plugin_type) && !('plugin_type' in extras)) extras.plugin_type = TEMPLATE_PLUGIN[tt] || null;
    if (d.template_type === 'None') { extras.file_template = null; extras.builtin_template = null; }
    if (d.template_type && d.template_type !== 'None' && 'generate_report' in d && !d.generate_report) throw bad('A report template needs "Generates a report" to be ticked');
    if (!blank(d.short_name) && String(d.short_name).length > 20) throw bad('The short name is limited to 20 characters');
    const base = {};
    for (const k of ['code', 'short_name', 'description', 'service_group', 'type', 'unit', 'price', 'department', 'location', 'method', 'template_type', 'generate_report', 'active']) if (k in d) base[k] = d[k];
    if (!id && blank(base.code)) base.code = String(Math.max(300, ...q.all('SELECT code FROM services').map((r) => parseInt(r.code, 10) || 0)) + 1);
    let rid = id;
    tx(() => {
      rid = D.saveService(user, base, id);
      writeExtras('services', rid, extras);
      if (Array.isArray(d.params)) {
        q.run('DELETE FROM service_params WHERE service_id=?', rid);
        d.params.filter((p) => p && !blank(p.name)).forEach((p, i) => {
          if (!['Element', 'Parameter'].includes(p.kind || 'Parameter')) throw bad('Row kind must be Element or Parameter');
          const mn = blank(p.spec_min) ? null : Number(p.spec_min), mx = blank(p.spec_max) ? null : Number(p.spec_max);
          if ((mn != null && !Number.isFinite(mn)) || (mx != null && !Number.isFinite(mx))) throw bad(`Parameter "${p.name}": limits must be numbers`);
          if (mn != null && mx != null && mn > mx) throw bad(`Parameter "${p.name}": the minimum is above the maximum`);
          q.run('INSERT INTO service_params(service_id,kind,name,unit,spec_min,spec_max,default_value,required,sort) VALUES(?,?,?,?,?,?,?,?,?)', rid, p.kind || 'Parameter', String(p.name).trim(), nul(p.unit), mn, mx, nul(p.default_value), flag(p.required), i);
        });
      }
      if (Array.isArray(d.equipment_ids)) { q.run('DELETE FROM service_equipment WHERE service_id=?', rid); for (const e of new Set(d.equipment_ids.map(Number))) if (q.get('SELECT 1 FROM equipment WHERE id=?', e)) q.run('INSERT INTO service_equipment(service_id,equipment_id) VALUES(?,?)', rid, e); }
      if (Array.isArray(d.staff_ids)) { q.run('DELETE FROM service_staff WHERE service_id=?', rid); for (const e of new Set(d.staff_ids.map(Number))) if (q.get('SELECT 1 FROM employees WHERE id=?', e)) q.run('INSERT INTO service_staff(service_id,employee_id) VALUES(?,?)', rid, e); }
      if (Array.isArray(d.uncertainties)) setUncertainties('service', rid, d.uncertainties, user);
    });
    return rid;
  };
  app.post('/api/services', wrap((req) => ({ id: saveService(req.user, body(req)) })));
  app.put('/api/services/:id', wrap((req) => ({ id: saveService(req.user, body(req), idp(req)) })));
  app.post('/api/services/:id/copy', wrap((req) => { // duplicate a service (all settings, parameters, equipment and staff links)
    need(req.user, 'config');
    const s = D.must(q.get('SELECT * FROM services WHERE id=?', idp(req)), 'Service');
    const l = svcLinks(s.id);
    const row = { ...s }; delete row.id; delete row.code;
    row.description = `${s.description} (copy)`; row.date_added = today();
    row.params = l.params; row.equipment_ids = l.equipment_ids; row.staff_ids = l.staff_ids;
    return { id: saveService(req.user, row) };
  }));
  app.delete('/api/services/:id', wrap((req) => {
    const id = idp(req);
    D.deleteGeneric(req.user, 'services', id, 'Service', [['SELECT 1 FROM quotation_lines WHERE service_id=?', 'This service is used in quotations. Deactivate it instead.'], ['SELECT 1 FROM order_items WHERE service_id=?', 'This service is used on orders. Deactivate it instead.']]);
    q.run('DELETE FROM service_params WHERE service_id=?', id); q.run('DELETE FROM service_equipment WHERE service_id=?', id); q.run('DELETE FROM service_staff WHERE service_id=?', id); q.run("DELETE FROM uncertainties WHERE entity='service' AND entity_id=?", id);
    return { ok: true };
  }));

  // ===== vehicles =====
  const VEH_SEL = `SELECT v.id, v.name, v.grp, v.vtype, v.manufacturer, v.color, v.year, v.plate_no, v.license_no, v.license_expiry, v.insurance_company, v.insurance_no, v.insurance_expiry, v.driver, v.odometer, v.fuel_type, v.status, v.rented, v.monthly_rent, v.notes,
    v.name_ar, v.vtype_ar, v.plate_ar, v.odometer_unit, v.is_external, v.custom_no, v.chassis_no, v.engine_no, v.engine_capacity, v.gear, v.tyres, v.fuel_brand, v.service_started, v.service_ended, v.department, v.insurance_fees, v.rent_period, v.rent_details, v.next_service_km, v.last_service_date,
    CASE WHEN v.photo IS NULL THEN 0 ELSE 1 END has_photo, e.first_name || ' ' || e.last_name driver_name,
    (SELECT GROUP_CONCAT(x.first_name || ' ' || x.last_name, ', ') FROM vehicle_drivers d JOIN employees x ON x.id=d.employee_id WHERE d.vehicle_id=v.id) drivers_list,
    (SELECT COUNT(*) FROM files f WHERE f.entity='vehicle' AND f.entity_id=v.id) file_count,
    CASE WHEN v.insurance_expiry IS NULL THEN 'n/a' WHEN v.insurance_expiry < date('now') THEN 'overdue' WHEN v.insurance_expiry <= date('now','+30 day') THEN 'due soon' ELSE 'valid' END insurance_state,
    CASE WHEN v.license_expiry IS NULL THEN 'n/a' WHEN v.license_expiry < date('now') THEN 'overdue' WHEN v.license_expiry <= date('now','+30 day') THEN 'due soon' ELSE 'valid' END license_state
    FROM vehicles v LEFT JOIN employees e ON e.id=v.driver`;
  const driverIds = (vid) => q.all('SELECT employee_id FROM vehicle_drivers WHERE vehicle_id=?', vid).map((r) => r.employee_id);
  get('/api/vehicles', () => q.all(`${VEH_SEL} ORDER BY v.id`));
  get('/api/vehicles/:id', (req) => { const v = D.must(q.get(`${VEH_SEL} WHERE v.id=?`, idp(req)), 'Vehicle'); return { ...v, driver_ids: driverIds(v.id) }; });
  app.get('/api/vehicles/:id/photo', (req, res, next) => { try { const r = q.get('SELECT photo FROM vehicles WHERE id=?', int(req.params.id)); sendPhoto(res, r && r.photo); } catch (e) { next(e); } });
  const saveVehicle = (user, data, id) => {
    need(user, 'config');
    const d = { ...data };
    const cur = id ? D.must(q.get('SELECT * FROM vehicles WHERE id=?', id), 'Vehicle') : {};
    if (!id && blank(d.name)) throw bad('Vehicle name is required');
    if ('name' in d && blank(d.name)) throw bad('Vehicle name is required');
    const extras = pickExtras(VEH_X, d, 'Vehicle');
    if ('year' in d && !blank(d.year) && (Number(d.year) < 1950 || Number(d.year) > new Date().getFullYear() + 1)) throw bad('Enter a valid model year');
    if ('odometer' in d && !blank(d.odometer) && Number(d.odometer) < 0) throw bad('The odometer cannot be negative');
    if (!blank(d.plate_no) && d.plate_no !== cur.plate_no && q.get('SELECT name FROM vehicles WHERE plate_no=? COLLATE NOCASE AND id IS NOT ?', d.plate_no, id || null)) throw bad('That plate number belongs to another vehicle');
    if (!blank(extras.chassis_no) && extras.chassis_no !== cur.chassis_no && q.get('SELECT 1 FROM vehicles WHERE chassis_no=? COLLATE NOCASE AND id IS NOT ?', extras.chassis_no, id || null)) throw bad('That chassis number belongs to another vehicle');
    for (const k of ['license_expiry', 'insurance_expiry']) if (!blank(d[k]) && !isDate(d[k])) throw bad(`${k.replace(/_/g, ' ')} must be a valid date`);
    const ss = extras.service_started ?? cur.service_started, se = extras.service_ended ?? cur.service_ended;
    if (ss && se && se < ss) throw bad('The service end date cannot be before the start date');
    const rented = 'rented' in d ? d.rented : cur.rented;
    if (rented && ('monthly_rent' in d) && !blank(d.monthly_rent) && Number(d.monthly_rent) < 0) throw bad('The rent premium cannot be negative');
    if (!rented && 'rented' in d) { extras.rent_period = null; extras.rent_details = null; d.monthly_rent = null; }
    if (Array.isArray(d.driver_ids) && d.driver_ids.length) d.driver = Number(d.driver_ids[0]);
    else if (Array.isArray(d.driver_ids)) d.driver = null;
    if ('photo' in d && d.photo !== 'keep') extras.photo = photoOk(d.photo);
    const base = {};
    for (const k of ['name', 'grp', 'vtype', 'manufacturer', 'color', 'year', 'plate_no', 'license_no', 'license_expiry', 'insurance_company', 'insurance_no', 'insurance_expiry', 'driver', 'odometer', 'fuel_type', 'status', 'rented', 'monthly_rent', 'notes']) if (k in d) base[k] = d[k];
    let rid = id;
    tx(() => {
      rid = D.saveVehicle(user, base, id);
      if ('driver' in base && base.driver == null) q.run('UPDATE vehicles SET driver=NULL WHERE id=?', rid);
      writeExtras('vehicles', rid, extras);
      if (Array.isArray(d.driver_ids)) { q.run('DELETE FROM vehicle_drivers WHERE vehicle_id=?', rid); for (const e of new Set(d.driver_ids.map(Number))) if (q.get('SELECT 1 FROM employees WHERE id=?', e)) q.run('INSERT INTO vehicle_drivers(vehicle_id,employee_id) VALUES(?,?)', rid, e); }
    });
    return rid;
  };
  app.post('/api/vehicles', wrap((req) => ({ id: saveVehicle(req.user, body(req)) })));
  app.put('/api/vehicles/:id', wrap((req) => ({ id: saveVehicle(req.user, body(req), idp(req)) })));
  app.delete('/api/vehicles/:id', wrap((req) => {
    const id = idp(req);
    D.deleteGeneric(req.user, 'vehicles', id, 'Vehicle', [['SELECT 1 FROM fuel_logs WHERE vehicle_id=?', 'This vehicle has fuel records. Set its status to Out of service instead of deleting it.']]);
    q.run('DELETE FROM vehicle_drivers WHERE vehicle_id=?', id);
    return { ok: true };
  }));

  // ===== masters list with attached-file counts =====
  get('/api/masters/:kind', (req) => {
    const k = require('./domain4').MASTER_KINDS[req.params.kind];
    if (!k) throw new HttpError(404, 'Unknown register');
    return q.all("SELECT m.*, (SELECT COUNT(*) FROM files f WHERE f.entity='master' AND f.entity_id=m.id) file_count, mg.first_name || ' ' || mg.last_name manager_name FROM masters m LEFT JOIN employees mg ON mg.id=m.manager_id WHERE m.kind=? ORDER BY m.name", req.params.kind);
  });

  // ===== users: enable / disable, employee link =====
  app.post('/api/users/:id/enable', wrap((req) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators manage users');
    const id = idp(req); const on = body(req).active ? 1 : 0;
    const u = D.must(q.get('SELECT * FROM users WHERE id=?', id), 'User');
    if (id === req.user.id && !on) throw bad('You cannot disable your own account');
    if (!on && u.role === 'admin' && q.get("SELECT COUNT(*) c FROM users WHERE role='admin' AND active=1 AND id<>?", id).c === 0) throw bad('At least one administrator must stay enabled');
    q.run('UPDATE users SET active=? WHERE id=?', on, id);
    if (!on) q.run('DELETE FROM sessions WHERE user_id=?', id);
    audit(req.user, on ? 'user-enabled' : 'user-disabled', 'user', id, u.username);
    return { ok: true, active: on };
  }));
  app.put('/api/users/:id/profile', wrap((req) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators manage users');
    const id = idp(req), b = body(req);
    D.must(q.get('SELECT id FROM users WHERE id=?', id), 'User');
    if (!blank(b.employee_id)) {
      if (!q.get('SELECT 1 FROM employees WHERE id=?', Number(b.employee_id))) throw bad('That employee does not exist');
      if (q.get('SELECT username FROM users WHERE employee_id=? AND id<>?', Number(b.employee_id), id)) throw bad('Another user account is already linked to that employee');
    }
    q.run('UPDATE users SET employee_id=?, phone=? WHERE id=?', blank(b.employee_id) ? null : Number(b.employee_id), nul(b.phone), id);
    return { ok: true };
  }));
  get('/api/users-extra', (req) => { need(req.user, 'config'); return q.all("SELECT u.id, u.employee_id, u.phone, e.first_name || ' ' || e.last_name employee_name FROM users u LEFT JOIN employees e ON e.id=u.employee_id"); });

  try { require('./seed4e-config').seedConfig(); } catch (e) { console.error('v4e seed failed:', e.message); }
}

module.exports = { mount, nextFromSchedule, occurrenceText, addMonths, XL_DEFAULT, EMP_FLAGS };
