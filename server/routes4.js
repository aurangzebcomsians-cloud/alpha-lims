'use strict';
// Ribbon modules: masters, inquiries, field reports, tasks, mail campaigns, field tests, drilling, design parameters, fuel log,
// saved reports, permissions, system tools, programs, archive/search and the 14 dashboards.
const fs = require('fs');
const path = require('path');
const { q, db, tx, audit, number, plainNumber, getSetting, setSetting, DATA_DIR } = require('./db');
const A = require('./auth');
const D = require('./domain');
const E = require('./domain2');
const L = require('./domain3');
const X = require('./domain4');
const { crud, clean } = require('./crud');

const { HttpError, need, can } = A;
const { bad, must, insertRow, updateRow, today, round2 } = D;
const VERSION = '2.0.0';
const STARTED = Date.now();

const EDITABLE_LOOKUPS = {
  terms: 'Payment terms', payment_methods: 'Payment methods', inquiry_via: 'Inquiry channels', file_categories: 'File categories', units: 'Units of measure', project_types: 'Project types',
  project_stages: 'Project stages', project_sizes: 'Project sizes', regions: 'Regions', delivery_methods: 'Delivery methods', authorizations: 'Direct-confirmation authorizations',
};
const range = (col, from, to) => { const p = [], a = []; if (from) { p.push(`${col} >= ?`); a.push(from); } if (to) { p.push(`${col} <= ?`); a.push(to + ' 23:59:59'); } return { sql: p.length ? ' AND ' + p.join(' AND ') : '', a }; };

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const body = (req) => req.body || {};
  const idp = (req) => int(req.params.id);
  const cfg = (o) => crud(app, { wrap, int }, o);
  const empRef = { type: 'ref', ref: 'employees' };

  // ---------- masters (suppliers, manufacturers, business units, labs, departments, categories, currencies, templates ...) ----------
  const configKinds = new Set(['business_unit', 'laboratory', 'department', 'category', 'currency', 'template', 'storage_location']);
  const mFields = (kind) => {
    const k = X.MASTER_KINDS[kind];
    if (!k) throw new HttpError(404, 'Unknown register');
    const f = {};
    for (const name of k.fields) {
      const d = { ...X.FIELD_DEFS[name] };
      if (name === 'category' && k.categories) { d.type = 'enum'; d.options = k.categories; }
      if (kind === 'currency' && name === 'code') { d.required = true; }
      if (kind === 'currency' && name === 'value') { d.label = 'Rate to SAR'; d.required = true; d.min = 0.0001; }
      f[name] = d;
    }
    return f;
  };
  get('/api/masters-schema', () => Object.fromEntries(Object.entries(X.MASTER_KINDS).map(([k, v]) => [k, { label: v.label, plural: v.plural, categories: v.categories || null, fields: v.fields.map((n) => ({ key: n, ...X.FIELD_DEFS[n], ...(n === 'category' && v.categories ? { type: 'select', options: v.categories } : {}), ...(k === 'currency' && n === 'value' ? { label: 'Rate to SAR', required: true } : {}), ...(k === 'currency' && n === 'code' ? { required: true } : {}) })), config: configKinds.has(k) }])));
  get('/api/masters/:kind', (req) => { mFields(req.params.kind); return q.all('SELECT * FROM masters WHERE kind=? ORDER BY name', req.params.kind); });
  const masterGuard = (kind, row, id) => {
    if (kind === 'currency') {
      row.code = String(row.code || '').toUpperCase();
      if (!/^[A-Z]{3}$/.test(row.code)) throw bad('Currency code must be 3 letters (e.g. SAR)');
    }
    if (row.abbreviation != null) {
      row.abbreviation = String(row.abbreviation).toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z0-9][A-Z0-9-]{0,11}$/.test(row.abbreviation)) throw bad('The abbreviation uses letters, digits and dashes only (for example GPH or GPH-Q)');
      if (q.get('SELECT name FROM masters WHERE kind=? AND abbreviation=? AND id IS NOT ?', kind, row.abbreviation, id || null)) throw bad('That abbreviation is already used by another record');
    }
    if (kind === 'currency' && row.value != null && !(Number(row.value) > 0)) throw bad('The rate must be above zero');
    if (row.code && q.get('SELECT 1 FROM masters WHERE kind=? AND code=? AND id IS NOT ?', kind, row.code, id || null)) throw bad('That code is already used');
    if (row.name && q.get('SELECT 1 FROM masters WHERE kind=? AND name=? COLLATE NOCASE AND id IS NOT ?', kind, row.name, id || null)) throw bad('A record with this name already exists');
  };
  app.post('/api/masters/:kind', wrap((req) => {
    const kind = req.params.kind; const f = mFields(kind);
    need(req.user, configKinds.has(kind) ? 'config' : 'write');
    const row = clean(f, body(req), null);
    masterGuard(kind, row, null);
    const id = insertRow('masters', { ...row, kind, created_by: req.user.username });
    audit(req.user, 'create', kind, id, row.name);
    return { id };
  }));
  app.put('/api/masters-item/:id', wrap((req) => {
    const ex = must(q.get('SELECT * FROM masters WHERE id=?', idp(req)), 'Record');
    need(req.user, configKinds.has(ex.kind) ? 'config' : 'write');
    const row = clean(mFields(ex.kind), body(req), ex);
    if ('active' in body(req)) row.active = body(req).active ? 1 : 0;
    masterGuard(ex.kind, row, ex.id);
    updateRow('masters', ex.id, row);
    audit(req.user, 'update', ex.kind, ex.id, ex.name);
    return { ok: true };
  }));
  app.delete('/api/masters-item/:id', wrap((req) => {
    const ex = must(q.get('SELECT * FROM masters WHERE id=?', idp(req)), 'Record');
    need(req.user, configKinds.has(ex.kind) ? 'config' : 'delete');
    if (ex.kind === 'currency' && ex.code === 'SAR') throw bad('SAR is the base currency and cannot be deleted');
    const IN_USE = { department: [['SELECT 1 FROM employees WHERE department=?', 'employees'], ['SELECT 1 FROM projects WHERE department=?', 'projects'], ['SELECT 1 FROM services WHERE department=?', 'services']], currency: [['SELECT 1 FROM quotations WHERE currency=?', 'quotations']] };
    for (const [sql, what] of IN_USE[ex.kind] || []) if (q.get(sql, ex.kind === 'currency' ? ex.code : ex.name)) throw bad(`${ex.name} is used by ${what}. Mark it inactive instead of deleting it.`);
    q.run('DELETE FROM masters WHERE id=?', ex.id); q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'master', ex.id);
    audit(req.user, 'delete', ex.kind, ex.id, ex.name);
    return { ok: true };
  }));

  // ---------- contacts register ----------
  get('/api/contacts-all', () => q.all(`SELECT k.*, c.name customer_name, c.id cust_id, p.name project_name, CASE WHEN k.project_id IS NULL THEN 'Customer' ELSE 'Project' END level
    FROM contacts k LEFT JOIN customers c ON c.id=COALESCE(k.customer_id, (SELECT customer_id FROM projects pp WHERE pp.id=k.project_id)) LEFT JOIN projects p ON p.id=k.project_id ORDER BY k.name`));

  // ---------- inquiries ----------
  const INQ_SEL = `SELECT i.*, c.name customer_name, p.name project_name, k.name contact_name, e.first_name || ' ' || e.last_name assigned_name, x.number quote_number,
    CASE WHEN i.status IN ('new','in_progress') AND i.due_date < date('now') THEN 1 ELSE 0 END overdue
    FROM inquiries i LEFT JOIN customers c ON c.id=i.customer_id LEFT JOIN projects p ON p.id=i.project_id LEFT JOIN contacts k ON k.id=i.contact_id LEFT JOIN employees e ON e.id=i.assigned_to LEFT JOIN quotations x ON x.id=i.quotation_id`;
  cfg({
    path: '/api/inquiries', table: 'inquiries', entity: 'inquiry', list: () => q.all(`${INQ_SEL} ORDER BY i.id DESC`), one: (id) => q.get(`${INQ_SEL} WHERE i.id=?`, id),
    fields: { customer_id: { label: 'Customer', type: 'ref', ref: 'customers', required: true }, project_id: { label: 'Project', type: 'ref', ref: 'projects' }, contact_id: { label: 'Contact', type: 'ref', ref: 'contacts' }, received_at: { label: 'Received on', type: 'date', required: true },
      received_via: { label: 'Received via', max: 40 }, subject: { label: 'Subject', required: true, max: 200 }, details: { label: 'Details', type: 'textarea', max: 3000 }, due_date: { label: 'Reply due', type: 'date' }, assigned_to: { label: 'Assigned to', ...empRef },
      status: { label: 'Status', type: 'enum', options: ['new', 'in_progress', 'quoted', 'lost', 'closed'], default: 'new' }, notes: { label: 'Notes', type: 'textarea', max: 1000 } },
    code: { col: 'code', make: (row) => number('ALP-IQ', row.received_at, 5) }, stamp: (u) => ({ created_by: u.username }),
    before: (row) => { if (row.due_date && row.received_at && row.due_date < row.received_at) throw bad('The reply due date cannot be before the received date'); },
  });
  app.post('/api/inquiries/:id/quotation', wrap((req) => {
    need(req.user, 'write');
    const inq = must(q.get('SELECT * FROM inquiries WHERE id=?', idp(req)), 'Inquiry');
    if (inq.quotation_id) throw bad('A quotation was already created for this inquiry');
    if (!inq.project_id) throw bad('Link the inquiry to a project first (a quotation needs a project)');
    const qid = D.saveQuotation(req.user, { project_id: inq.project_id, subject: inq.subject, contact_id: inq.contact_id, inquiry_via: inq.received_via, inquiry_ref: inq.code, lines: [] });
    q.run("UPDATE inquiries SET quotation_id=?, status='quoted' WHERE id=?", qid, inq.id);
    audit(req.user, 'quote', 'inquiry', inq.id, inq.code);
    return { quotation_id: qid };
  }));

  // ---------- field reports (daily site reports) ----------
  const FR_SEL = `SELECT f.*, p.name project_name, p.code project_code, c.name customer_name, o.number order_number FROM field_reports f JOIN projects p ON p.id=f.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN orders o ON o.id=f.order_id`;
  cfg({
    path: '/api/field-reports', table: 'field_reports', entity: 'field_report', list: () => q.all(`${FR_SEL} ORDER BY f.report_date DESC, f.id DESC`), one: (id) => q.get(`${FR_SEL} WHERE f.id=?`, id),
    fields: { project_id: { label: 'Project', type: 'ref', ref: 'projects', required: true }, order_id: { label: 'Order', type: 'ref', ref: 'orders' }, item_id: { label: 'Activity', type: 'ref', ref: 'order_items' }, report_date: { label: 'Date', type: 'date', required: true },
      shift: { label: 'Shift', type: 'enum', options: ['Day', 'Night'], default: 'Day' }, crew: { label: 'Crew on site', max: 300 }, weather: { label: 'Weather', max: 80 }, temperature: { label: 'Temperature (°C)', type: 'number', min: -20, max: 70 },
      start_time: { label: 'Start time', max: 5 }, end_time: { label: 'End time', max: 5 }, quantity_done: { label: 'Quantity done', type: 'number', min: 0 }, unit: { label: 'Unit', max: 20 }, equipment_notes: { label: 'Equipment used', type: 'textarea', max: 1000 },
      progress_notes: { label: 'Progress', type: 'textarea', max: 3000 }, issues: { label: 'Issues / delays', type: 'textarea', max: 2000 }, safety_notes: { label: 'Safety observations', type: 'textarea', max: 2000 } },
    code: { col: 'number', make: (row) => number('ALP-FR', row.report_date, 5) }, stamp: (u) => ({ author: u.username }),
    before: (row, ex) => { if (ex && ex.status !== 'draft') throw bad('Only a draft field report can be edited'); if (row.report_date && row.report_date > today()) throw bad('The report date cannot be in the future'); if (row.start_time && row.end_time && row.end_time <= row.start_time) throw bad('End time must be after start time'); },
    canDelete: (ex) => { if (ex.status !== 'draft') throw bad('Only a draft field report can be deleted'); }, deleteCap: 'write',
  });
  app.post('/api/field-reports/:id/action/:action', wrap((req) => {
    const f = must(q.get('SELECT * FROM field_reports WHERE id=?', idp(req)), 'Field report');
    const a = req.params.action;
    if (a === 'submit') { need(req.user, 'write'); if (f.status !== 'draft') throw bad('Already submitted'); if (!f.progress_notes) throw bad('Describe the progress before submitting'); updateRow('field_reports', f.id, { status: 'submitted' }); }
    else if (a === 'approve') { need(req.user, 'check_report'); if (f.status !== 'submitted') throw bad('Submit the field report first'); updateRow('field_reports', f.id, { status: 'approved', approved_by: req.user.username, approved_at: D.nowTs() }); }
    else if (a === 'reopen') { need(req.user, 'check_report'); if (f.status === 'draft') throw bad('Already a draft'); updateRow('field_reports', f.id, { status: 'draft', approved_by: null, approved_at: null }); }
    else throw bad('Unknown action');
    audit(req.user, a, 'field_report', f.id, f.number);
    return { ok: true };
  }));

  // ---------- work tasks ----------
  const TASK_SEL = `SELECT t.*, e.first_name || ' ' || e.last_name assignee_name, CASE WHEN t.status<>'done' AND t.due_date < date('now') THEN 1 ELSE 0 END overdue FROM tasks t LEFT JOIN employees e ON e.id=t.assignee`;
  cfg({
    path: '/api/tasks', table: 'tasks', entity: 'task',
    list: (req) => { const w = ['1=1'], a = []; if (req.query.mine === '1') { w.push('(t.assignee=? OR t.created_by=?)'); a.push(req.user.employee_id || -1, req.user.username); } if (req.query.status) { w.push('t.status=?'); a.push(req.query.status); } return q.all(`${TASK_SEL} WHERE ${w.join(' AND ')} ORDER BY CASE t.status WHEN 'done' THEN 1 ELSE 0 END, t.due_date IS NULL, t.due_date, t.id DESC`, ...a); },
    one: (id) => q.get(`${TASK_SEL} WHERE t.id=?`, id),
    fields: { title: { label: 'Task', required: true, max: 200 }, description: { label: 'Details', type: 'textarea', max: 2000 }, related_entity: { label: 'Related record type', type: 'enum', options: ['customer', 'project', 'quotation', 'order', 'report', 'sample', 'equipment', 'ncr', 'invoice'] }, related_id: { label: 'Related record', type: 'int' },
      assignee: { label: 'Assigned to', ...empRef }, due_date: { label: 'Due date', type: 'date' }, priority: { label: 'Priority', type: 'enum', options: ['Low', 'Normal', 'High', 'Urgent'], default: 'Normal' }, status: { label: 'Status', type: 'enum', options: ['todo', 'doing', 'blocked', 'done'], default: 'todo' } },
    stamp: (u) => ({ created_by: u.username }), deleteCap: 'write',
    before: (row, ex) => { if (row.status === 'done') row.completed_at = D.nowTs(); else if (row.status) row.completed_at = null; },
  });

  // ---------- mail campaigns (audience & export only) ----------
  cfg({
    path: '/api/campaigns', table: 'campaigns', entity: 'campaign', writeCap: 'write',
    fields: { name: { label: 'Campaign name', required: true, max: 120 }, subject: { label: 'Email subject', required: true, max: 200 }, body: { label: 'Message', type: 'textarea', max: 6000 }, audience: { label: 'Audience', max: 4000 } },
    stamp: (u) => ({ created_by: u.username }),
    before: (row, ex) => { if (ex && ex.status !== 'draft') throw bad('Only a draft campaign can be edited'); if (row.audience) { try { JSON.parse(row.audience); } catch (_) { throw bad('Audience is not valid'); } } },
    canDelete: (ex) => { if (ex.status === 'sent') throw bad('A campaign marked as sent is kept as a record'); },
  });
  app.post('/api/campaigns/preview', wrap((req) => { const r = X.resolveAudience(body(req).audience || {}); return { count: r.length, customers: new Set(r.map((x) => x.customer_id)).size, sample: r.slice(0, 8) }; }));
  get('/api/campaigns/:id/recipients', (req) => { const c = must(q.get('SELECT * FROM campaigns WHERE id=?', idp(req)), 'Campaign'); return X.resolveAudience(c.audience ? JSON.parse(c.audience) : {}); });
  app.post('/api/campaigns/:id/action/:action', wrap((req) => {
    need(req.user, 'write');
    const c = must(q.get('SELECT * FROM campaigns WHERE id=?', idp(req)), 'Campaign');
    if (req.params.action === 'prepare') { if (c.status !== 'draft') throw bad('Already prepared'); const r = X.resolveAudience(c.audience ? JSON.parse(c.audience) : {}); if (!r.length) throw bad('The audience has no contacts with an email address'); updateRow('campaigns', c.id, { status: 'prepared', recipients: r.length }); }
    else if (req.params.action === 'sent') { if (c.status !== 'prepared') throw bad('Prepare the campaign first'); updateRow('campaigns', c.id, { status: 'sent', sent_note: String(body(req).note || 'Sent from your email system').slice(0, 300) }); }
    else if (req.params.action === 'reopen') { updateRow('campaigns', c.id, { status: 'draft' }); }
    else throw bad('Unknown action');
    audit(req.user, req.params.action, 'campaign', c.id, c.name);
    return { ok: true };
  }));

  // ---------- field tests (in-situ density, concrete pours, asphalt) ----------
  get('/api/field-test-kinds', () => X.FIELD_TEST_KINDS);
  const FT_SEL = `SELECT t.*, p.name project_name, c.name customer_name, e.first_name || ' ' || e.last_name technician_name, eq.asset_tag FROM field_tests t JOIN projects p ON p.id=t.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees e ON e.id=t.technician LEFT JOIN equipment eq ON eq.id=t.equipment_id`;
  get('/api/field-tests', (req) => { const w = ['1=1'], a = []; if (req.query.kind) { w.push('t.kind=?'); a.push(req.query.kind); } if (req.query.status) { w.push('t.status=?'); a.push(req.query.status); } return q.all(`${FT_SEL} WHERE ${w.join(' AND ')} ORDER BY t.test_date DESC, t.id DESC`, ...a).map((r) => ({ ...r, params: JSON.parse(r.params || '{}') })); });
  const saveFT = (user, d, id) => {
    need(user, 'write');
    const ex = id ? must(q.get('SELECT * FROM field_tests WHERE id=?', id), 'Test') : null;
    const kind = ex ? ex.kind : d.kind;
    const k = X.FIELD_TEST_KINDS[kind];
    if (!k) throw bad('Choose the test type');
    const projectId = d.project_id || ex?.project_id;
    must(q.get('SELECT id FROM projects WHERE id=?', projectId), 'Project');
    const date = String(d.test_date || ex?.test_date || today()).slice(0, 10);
    const status = d.status || ex?.status || 'completed';
    if (!['scheduled', 'completed'].includes(status)) throw bad('Bad status');
    if (status === 'scheduled' && !k.hasSchedule) throw bad('This test type cannot be scheduled');
    if (status === 'completed' && date > today()) throw bad('A completed test cannot be dated in the future');
    const row = { kind, project_id: projectId, order_id: d.order_id || ex?.order_id || null, test_date: date, location: d.location ?? ex?.location ?? null, status, technician: d.technician || null, equipment_id: d.equipment_id || null, notes: d.notes ?? ex?.notes ?? null };
    if (row.equipment_id) {
      const eq = must(q.get('SELECT * FROM equipment WHERE id=?', row.equipment_id), 'Equipment');
      if (status === 'completed') { if (eq.status !== 'Active') throw bad(`${eq.asset_tag} is "${eq.status}"`); if (E.calState(eq.next_cal, date) === 'overdue') throw bad(`${eq.asset_tag} calibration expired on ${eq.next_cal}. Use a calibrated gauge.`); }
    }
    if (status === 'completed') {
      const c = X.computeFieldTest(kind, d.params || (ex ? JSON.parse(ex.params) : {}));
      Object.assign(row, { params: JSON.stringify({ ...c.params, _derived: c.derived }), result_value: c.result_value, result_unit: c.result_unit, spec_min: c.spec_min, spec_max: c.spec_max, flag: c.flag });
      if (!row.technician) throw bad('Choose the technician who performed the test');
    } else row.params = JSON.stringify(d.params || {});
    if (id) { updateRow('field_tests', id, row); audit(user, 'update', 'field_test', id, ex.code); return id; }
    row.code = number('ALP-FT', date, 5); row.created_by = user.username;
    const nid = insertRow('field_tests', row); audit(user, 'create', 'field_test', nid, row.code); return nid;
  };
  app.post('/api/field-tests', wrap((req) => ({ id: saveFT(req.user, body(req), null) })));
  app.put('/api/field-tests/:id', wrap((req) => ({ id: saveFT(req.user, body(req), idp(req)) })));
  app.delete('/api/field-tests/:id', wrap((req) => { need(req.user, 'delete'); q.run('DELETE FROM field_tests WHERE id=?', idp(req)); return { ok: true }; }));

  // ---------- drilling ----------
  const BH_SEL = `SELECT b.*, p.name project_name, c.name customer_name, e.first_name || ' ' || e.last_name driller_name FROM boreholes b JOIN projects p ON p.id=b.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees e ON e.id=b.driller`;
  cfg({
    path: '/api/boreholes', table: 'boreholes', entity: 'borehole', list: () => q.all(`${BH_SEL} ORDER BY b.id DESC`), one: (id) => q.get(`${BH_SEL} WHERE b.id=?`, id),
    fields: { project_id: { label: 'Project', type: 'ref', ref: 'projects', required: true }, order_id: { label: 'Order', type: 'ref', ref: 'orders' }, location: { label: 'Location / chainage', max: 120 }, latitude: { label: 'Latitude', type: 'number', min: -90, max: 90 }, longitude: { label: 'Longitude', type: 'number', min: -180, max: 180 },
      method: { label: 'Drilling method', type: 'enum', options: ['Rotary core', 'Rotary wash', 'Percussion', 'Auger', 'Sonic'] }, planned_depth: { label: 'Planned depth (m)', type: 'number', min: 0, required: true }, drilled_depth: { label: 'Drilled depth (m)', type: 'number', min: 0 }, diameter_mm: { label: 'Diameter (mm)', type: 'number', min: 0 },
      rig: { label: 'Rig', max: 60 }, driller: { label: 'Driller', ...empRef }, start_date: { label: 'Start date', type: 'date' }, end_date: { label: 'End date', type: 'date' }, status: { label: 'Status', type: 'enum', options: ['planned', 'drilling', 'completed', 'abandoned'], default: 'planned' },
      water_level: { label: 'Water level (m)', type: 'number', min: 0 }, notes: { label: 'Notes', type: 'textarea', max: 1000 } },
    code: { col: 'code', make: () => plainNumber('BH', 4) }, stamp: (u) => ({ created_by: u.username }),
    before: (row, ex) => { const m = { ...(ex || {}), ...row }; if (m.drilled_depth != null && m.planned_depth != null && m.drilled_depth > m.planned_depth * 1.5) throw bad('Drilled depth is more than 150% of the plan. Check the value.'); if (m.start_date && m.end_date && m.end_date < m.start_date) throw bad('End date cannot be before the start date'); if (m.status === 'completed' && !(m.drilled_depth > 0)) throw bad('Enter the drilled depth before completing the borehole'); if (m.status === 'completed' && !m.end_date) row.end_date = today(); },
  });
  get('/api/drilling-analysis', () => ({
    totals: q.get("SELECT COUNT(*) n, COALESCE(SUM(planned_depth),0) planned, COALESCE(SUM(drilled_depth),0) drilled, SUM(status='completed') completed, SUM(status='drilling') active FROM boreholes"),
    byRig: q.all("SELECT COALESCE(rig,'Unassigned') rig, COUNT(*) holes, ROUND(SUM(drilled_depth),1) metres FROM boreholes GROUP BY rig ORDER BY metres DESC"),
    byDriller: q.all("SELECT e.first_name || ' ' || e.last_name name, COUNT(*) holes, ROUND(SUM(b.drilled_depth),1) metres FROM boreholes b JOIN employees e ON e.id=b.driller GROUP BY e.id ORDER BY metres DESC"),
    byMethod: q.all("SELECT COALESCE(method,'n/a') method, COUNT(*) holes, ROUND(SUM(drilled_depth),1) metres FROM boreholes GROUP BY method"),
    monthly: q.all("SELECT substr(COALESCE(end_date,start_date),1,7) m, ROUND(SUM(drilled_depth),1) metres, COUNT(*) holes FROM boreholes WHERE COALESCE(end_date,start_date) IS NOT NULL GROUP BY m ORDER BY m"),
  }));

  // ---------- geotechnical parameter design ----------
  const DP_SEL = 'SELECT d.*, p.name project_name, p.code project_code FROM design_params d JOIN projects p ON p.id=d.project_id';
  cfg({
    path: '/api/design-params', table: 'design_params', entity: 'design_param', list: () => q.all(`${DP_SEL} ORDER BY d.id DESC`), one: (id) => q.get(`${DP_SEL} WHERE d.id=?`, id),
    fields: { project_id: { label: 'Project', type: 'ref', ref: 'projects', required: true }, parameter: { label: 'Parameter', required: true, max: 120 }, value: { label: 'Design value', type: 'number', required: true }, unit: { label: 'Unit', max: 20 }, source: { label: 'Source', max: 160 },
      basis: { label: 'Basis / derivation', type: 'textarea', max: 1000 }, status: { label: 'Status', type: 'enum', options: ['draft', 'approved'], default: 'draft' }, notes: { label: 'Notes', type: 'textarea', max: 1000 } },
    stamp: (u) => ({ recommended_by: u.username }),
    before: (row, ex, user) => { if (row.status === 'approved' && (!ex || ex.status !== 'approved')) need(user, 'approve_report'); if (ex && ex.status === 'approved' && row.status !== 'draft') throw bad('An approved parameter is locked. Set it back to draft to edit.'); },
  });
  get('/api/design-params-suggest', (req) => {
    const pid = int(req.query.project_id);
    const lab = q.all(`SELECT t.test_name parameter, ROUND(AVG(t.result_value),3) value, t.unit, COUNT(*) n FROM sample_tests t JOIN samples s ON s.id=t.sample_id WHERE s.project_id=? AND t.status='completed' AND t.result_value IS NOT NULL GROUP BY t.test_name, t.unit`, pid).map((r) => ({ ...r, source: `Laboratory tests (n=${r.n}, mean)` }));
    const field = q.all(`SELECT kind parameter, ROUND(AVG(result_value),2) value, result_unit unit, COUNT(*) n FROM field_tests WHERE project_id=? AND status='completed' AND result_value IS NOT NULL GROUP BY kind, result_unit`, pid).map((r) => ({ ...r, parameter: X.FIELD_TEST_KINDS[r.parameter]?.label || r.parameter, source: `Field tests (n=${r.n}, mean)` }));
    return [...lab, ...field];
  });

  // ---------- fleet: fuel log ----------
  const FUEL_SEL = `SELECT f.*, v.name vehicle_name, v.plate_no, e.first_name || ' ' || e.last_name driver_name, ROUND(f.cost / NULLIF(f.litres,0), 3) price_per_litre FROM fuel_logs f JOIN vehicles v ON v.id=f.vehicle_id LEFT JOIN employees e ON e.id=f.driver`;
  cfg({
    path: '/api/fuel-logs', table: 'fuel_logs', entity: 'fuel_log', list: () => q.all(`${FUEL_SEL} ORDER BY f.log_date DESC, f.id DESC`), one: (id) => q.get(`${FUEL_SEL} WHERE f.id=?`, id),
    fields: { vehicle_id: { label: 'Vehicle', type: 'ref', ref: 'vehicles', required: true }, log_date: { label: 'Date', type: 'date', required: true }, litres: { label: 'Litres', type: 'number', required: true, min: 0.1, max: 400 }, cost: { label: 'Cost (SAR)', type: 'number', min: 0 },
      odometer: { label: 'Odometer (km)', type: 'number', min: 0 }, station: { label: 'Fuel station', max: 80 }, driver: { label: 'Driver', ...empRef }, full_tank: { label: 'Full tank', type: 'bool', default: 1 }, notes: { label: 'Notes', max: 300 } },
    stamp: (u) => ({ created_by: u.username }),
    before: (row, ex) => {
      const m = { ...(ex || {}), ...row };
      if (m.log_date > today()) throw bad('The fill-up date cannot be in the future');
      if (m.odometer != null) {
        const prev = q.get('SELECT MAX(odometer) o FROM fuel_logs WHERE vehicle_id=? AND log_date<=? AND id IS NOT ?', m.vehicle_id, m.log_date, ex?.id || null).o;
        if (prev != null && m.odometer < prev) throw bad(`The odometer (${m.odometer}) is lower than a previous reading (${prev}) for this vehicle`);
      }
    },
    after: (id, row) => { const m = q.get('SELECT * FROM fuel_logs WHERE id=?', id); if (m.odometer != null) q.run('UPDATE vehicles SET odometer=MAX(COALESCE(odometer,0), ?) WHERE id=?', m.odometer, m.vehicle_id); },
  });
  get('/api/fuel-stats', () => {
    const vehicles = q.all('SELECT id, name, plate_no FROM vehicles ORDER BY id');
    return vehicles.map((v) => {
      const logs = q.all('SELECT * FROM fuel_logs WHERE vehicle_id=? ORDER BY log_date, odometer', v.id);
      const litres = logs.reduce((s, l) => s + l.litres, 0), cost = logs.reduce((s, l) => s + (l.cost || 0), 0);
      const withOdo = logs.filter((l) => l.odometer != null);
      let kml = null;
      if (withOdo.length >= 2) { const km = withOdo[withOdo.length - 1].odometer - withOdo[0].odometer; const lit = withOdo.slice(1).reduce((s, l) => s + l.litres, 0); if (km > 0 && lit > 0) kml = round2(km / lit); }
      return { ...v, fills: logs.length, litres: round2(litres), cost: round2(cost), km_per_litre: kml, last_fill: logs.length ? logs[logs.length - 1].log_date : null };
    });
  });

  // ---------- saved report designs ----------
  cfg({
    path: '/api/saved-reports', table: 'saved_reports', entity: 'saved_report',
    fields: { name: { label: 'Report name', required: true, max: 120 }, source: { label: 'Data source', type: 'enum', options: ['customers', 'projects', 'quotations', 'confirmations', 'orders', 'reports', 'invoices', 'deliveries', 'samples', 'equipment', 'employees', 'ncrs', 'inquiries', 'tasks'], required: true }, columns: { label: 'Columns', max: 2000 }, filter: { label: 'Filter', max: 500 } },
    stamp: (u) => ({ created_by: u.username }), deleteCap: 'write',
  });

  // ---------- security: permissions, sessions, login history ----------
  get('/api/role-caps', (req) => {
    need(req.user, 'config');
    const roles = Object.entries(A.ROLES).map(([key, v]) => ({ key, label: v.label, locked: v.caps.includes('*') }));
    const matrix = {};
    for (const r of roles) { const caps = A.capsFor(r.key); matrix[r.key] = Object.fromEntries(A.ALL_CAPS.map(([c]) => [c, caps.includes('*') || caps.includes(c)])); }
    return { roles, caps: A.ALL_CAPS.map(([key, label]) => ({ key, label })), matrix };
  });
  app.put('/api/role-caps', wrap((req) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators edit permissions');
    const { role, cap, allowed } = body(req);
    if (!A.ROLES[role] || A.ROLES[role].caps.includes('*')) throw bad('This role cannot be edited');
    if (!A.ALL_CAPS.some(([c]) => c === cap)) throw bad('Unknown permission');
    q.run('INSERT INTO role_caps(role,cap,allowed) VALUES(?,?,?) ON CONFLICT(role,cap) DO UPDATE SET allowed=excluded.allowed', role, cap, allowed ? 1 : 0);
    A.reloadCaps(); audit(req.user, 'permission', 'role', role, `${cap}=${allowed ? 'on' : 'off'}`);
    return { ok: true };
  }));
  app.post('/api/role-caps/reset', wrap((req) => { if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators edit permissions'); q.run('DELETE FROM role_caps'); A.reloadCaps(); audit(req.user, 'permission-reset', 'role', '', ''); return { ok: true }; }));
  get('/api/sessions', (req) => { if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators can view sessions'); return q.all("SELECT s.rowid id, u.username, u.full_name, u.role, s.created_at, s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.expires > ? ORDER BY s.created_at DESC", new Date().toISOString()); });
  app.delete('/api/sessions/:id', wrap((req) => { if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators can end sessions'); q.run('DELETE FROM sessions WHERE rowid=?', idp(req)); return { ok: true }; }));
  get('/api/login-history', (req) => { need(req.user, 'config'); return q.all("SELECT id, ts, username, action, ip FROM audit WHERE action IN ('login','login-failed','password-change') ORDER BY id DESC LIMIT 400"); });

  // ---------- options: lookups, system, backups ----------
  get('/api/lookups-edit', (req) => { need(req.user, 'config'); const ov = JSON.parse(getSetting('lookups_override', '{}')); return Object.entries(EDITABLE_LOOKUPS).map(([key, label]) => ({ key, label, values: ov[key] || require('./routes-data').LOOKUPS[key], custom: !!ov[key] })); });
  app.put('/api/lookups-edit', wrap((req) => {
    need(req.user, 'config');
    const { key, values } = body(req);
    if (!EDITABLE_LOOKUPS[key]) throw bad('This list cannot be edited');
    const ov = JSON.parse(getSetting('lookups_override', '{}'));
    if (values === null) delete ov[key];
    else {
      const v = [...new Set((values || []).map((x) => String(x).trim()).filter(Boolean))];
      if (!v.length) throw bad('A list needs at least one value');
      if (v.some((x) => x.length > 60)) throw bad('Values are limited to 60 characters');
      ov[key] = v;
    }
    setSetting('lookups_override', JSON.stringify(ov));
    audit(req.user, 'lookup', 'settings', key, '');
    return { ok: true };
  }));
  const BACKUPS = path.join(__dirname, '..', 'backups');
  get('/api/system', (req) => {
    need(req.user, 'config');
    const tables = ['customers', 'projects', 'quotations', 'confirmations', 'orders', 'order_items', 'reports', 'invoices', 'payments', 'deliveries', 'samples', 'sample_tests', 'equipment', 'datasets', 'field_tests', 'boreholes', 'users', 'files', 'audit'];
    let dbSize = 0; try { dbSize = fs.statSync(path.join(DATA_DIR, 'alpha.db')).size; } catch (_) {}
    let upload = 0; try { for (const f of fs.readdirSync(path.join(DATA_DIR, 'uploads'))) upload += fs.statSync(path.join(DATA_DIR, 'uploads', f)).size; } catch (_) {}
    return { version: VERSION, node: process.version, uptime_s: Math.round((Date.now() - STARTED) / 1000), db_bytes: dbSize, upload_bytes: upload, counts: Object.fromEntries(tables.map((t) => [t, q.get(`SELECT COUNT(*) c FROM ${t}`).c])),
      backups: fs.existsSync(BACKUPS) ? fs.readdirSync(BACKUPS).filter((f) => f.endsWith('.db')).map((f) => ({ name: f, bytes: fs.statSync(path.join(BACKUPS, f)).size, at: fs.statSync(path.join(BACKUPS, f)).mtime.toISOString() })).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 12) : [],
      changelog: [
        ['2.0.0', 'Ribbon navigation like the original LIMS, laboratory sample management, equipment calibration & instrument hub, 14 dashboards, payments and receivables, quality register, field tests, drilling and more.'],
        ['1.0.0', 'Customers, projects, quotations, confirmations, orders, reports, deliveries and bills of quantity.'],
      ] };
  });
  app.post('/api/system/backup', wrap((req) => {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators can back up the database');
    fs.mkdirSync(BACKUPS, { recursive: true });
    const name = `alpha-backup-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.db`;
    db.exec(`VACUUM INTO '${path.join(BACKUPS, name).replace(/'/g, "''")}'`);
    audit(req.user, 'backup', 'system', '', name);
    return { name };
  }));
  app.get('/api/system/backups/:name', (req, res, next) => {
    try {
      if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators can download backups');
      if (!/^alpha[\w.-]*\.db$/.test(req.params.name)) throw new HttpError(400, 'Bad name');
      const p = path.join(BACKUPS, req.params.name);
      if (!fs.existsSync(p)) throw new HttpError(404, 'Not found');
      audit(req.user, 'download-backup', 'system', '', req.params.name);
      res.download(p);
    } catch (e) { next(e); }
  });

  // ---------- programs: daily testing, disposal ----------
  get('/api/daily-program', (req) => {
    const date = String(req.query.date || today()).slice(0, 10);
    return {
      date,
      activities: q.all(`SELECT i.id, i.report_no, i.description, i.service_group, i.quantity, i.unit, i.sched_start, i.sched_end, o.id order_id, o.number order_number, p.name project_name, e.first_name || ' ' || e.last_name performer,
          (SELECT GROUP_CONCAT(eq.asset_tag, ', ') FROM activity_equipment ae JOIN equipment eq ON eq.id=ae.equipment_id WHERE ae.item_id=i.id) equipment
        FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id LEFT JOIN employees e ON e.id=i.performed_by
        WHERE i.actual_end IS NULL AND i.quantity>0 AND i.sched_start IS NOT NULL AND i.sched_start <= ? AND COALESCE(i.sched_end, i.sched_start) >= ? ORDER BY i.sched_start`, date, date),
      tests: q.all(`SELECT t.id, t.test_name, t.method, t.status, s.id sample_id, s.code sample_code, s.sample_type, s.due_date, s.priority, a.first_name || ' ' || a.last_name analyst, eq.asset_tag
        FROM sample_tests t JOIN samples s ON s.id=t.sample_id LEFT JOIN employees a ON a.id=t.analyst LEFT JOIN equipment eq ON eq.id=t.equipment_id
        WHERE t.status<>'completed' AND s.status IN ('in_storage','in_testing') ORDER BY CASE s.priority WHEN 'Urgent' THEN 0 WHEN 'Normal' THEN 1 ELSE 2 END, s.due_date LIMIT 150`),
      field_tests: q.all(`SELECT t.id, t.code, t.kind, t.location, t.test_date, p.name project_name FROM field_tests t JOIN projects p ON p.id=t.project_id WHERE t.status='scheduled' AND t.test_date <= ? ORDER BY t.test_date`, date),
      boreholes: q.all(`SELECT b.id, b.code, b.location, b.rig, b.status, b.planned_depth, b.drilled_depth, p.name project_name FROM boreholes b JOIN projects p ON p.id=b.project_id WHERE b.status='drilling' ORDER BY b.id`),
    };
  });
  get('/api/disposal-program', () => q.all(`SELECT s.id, s.code, s.sample_type, s.source_ref, s.status, s.storage_location, s.retention_until, s.hazard, p.name project_name, c.name customer_name,
      CAST(julianday(date('now')) - julianday(s.retention_until) AS INTEGER) days_past
    FROM samples s JOIN projects p ON p.id=s.project_id JOIN customers c ON c.id=p.customer_id WHERE s.status IN ('tested','reviewed') AND s.retention_until <= date('now','+30 day') ORDER BY s.retention_until`));
  app.post('/api/samples-dispose', wrap((req) => {
    const ids = Array.isArray(body(req).ids) ? body(req).ids : [];
    if (!ids.length) throw bad('Select at least one sample');
    const reason = String(body(req).reason || '').trim();
    if (!reason) throw bad('Enter the disposal reason / method');
    tx(() => { for (const id of ids) L.sampleAction(req.user, Number(id), 'dispose', { reason }); });
    return { ok: true, disposed: ids.length };
  }));

  // ---------- archive & deep search ----------
  const label = (entity, id) => {
    const t = { customer: ['customers', 'name', 'customers'], project: ['projects', 'name', 'projects'], quotation: ['quotations', 'number', 'quotations'], confirmation: ['confirmations', 'number', 'confirmations'], order: ['orders', 'number', 'orders'], report: ['reports', 'number', 'reports'],
      invoice: ['invoices', 'number', 'invoices'], delivery: ['deliveries', 'number', 'deliveries'], sample: ['samples', 'code', 'samples'], ncr: ['ncrs', 'code', 'quality'], equipment: ['equipment', 'asset_tag', 'equipment'], employee: ['employees', 'first_name', 'employees'], vehicle: ['vehicles', 'name', 'fleet'], service: ['services', 'description', 'services'] }[entity];
    if (!t) return { label: `${entity} #${id}`, href: null };
    const r = q.get(`SELECT ${t[1]} v FROM ${t[0]} WHERE id=?`, id);
    const href = ['employee', 'vehicle', 'service'].includes(entity) ? `#/${t[2]}` : `#/${t[2]}/${id}`;
    return { label: r ? String(r.v) : `${entity} #${id}`, href };
  };
  get('/api/files-all', (req) => {
    const w = ['1=1'], a = [];
    if (req.query.mine === '1') { w.push('uploaded_by=?'); a.push(req.user.username); }
    if (req.query.category) { w.push('category=?'); a.push(req.query.category); }
    if (req.query.entity) { w.push('entity=?'); a.push(req.query.entity); }
    if (req.query.q) { w.push('name LIKE ?'); a.push(`%${String(req.query.q).replace(/[%_]/g, '')}%`); }
    const rows = q.all(`SELECT id, entity, entity_id, name, category, mime, size, locked_by, uploaded_by, uploaded_at FROM files WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 1000`, ...a);
    const cache = {};
    return rows.map((f) => { const k = f.entity + ':' + f.entity_id; return { ...f, record: (cache[k] ||= label(f.entity, f.entity_id)) }; });
  });
  get('/api/deep-search', (req) => {
    const raw = String(req.query.q || '').trim().replace(/[%_]/g, '');
    if (raw.length < 2) return [];
    const t = `%${raw}%`;
    const types = new Set(String(req.query.types || '').split(',').filter(Boolean));
    const want = (k) => !types.size || types.has(k);
    const out = [];
    const add = (type, rows, fn) => { for (const r of rows) out.push({ type, ...fn(r) }); };
    if (want('customer')) add('Customer', q.all('SELECT id, code, name, city, tax_no FROM customers WHERE name LIKE ? OR arabic_name LIKE ? OR code LIKE ? OR tax_no LIKE ? OR city LIKE ? LIMIT 20', t, t, t, t, t), (r) => ({ label: r.name, sub: [r.code, r.city, r.tax_no].filter(Boolean).join(' · '), href: `#/customers/${r.id}` }));
    if (want('contact')) add('Contact', q.all('SELECT k.id, k.name, k.email, k.mobile, k.customer_id, k.project_id FROM contacts k WHERE k.name LIKE ? OR k.email LIKE ? OR k.mobile LIKE ? LIMIT 20', t, t, t), (r) => ({ label: r.name, sub: [r.email, r.mobile].filter(Boolean).join(' · '), href: r.customer_id ? `#/customers/${r.customer_id}` : `#/projects/${r.project_id}` }));
    if (want('project')) add('Project', q.all('SELECT id, code, name, location FROM projects WHERE name LIKE ? OR code LIKE ? OR location LIKE ? OR customer_ref LIKE ? LIMIT 20', t, t, t, t), (r) => ({ label: r.name, sub: [r.code, r.location].filter(Boolean).join(' · '), href: `#/projects/${r.id}` }));
    if (want('quotation')) add('Quotation', q.all('SELECT id, number, rev, subject FROM quotations WHERE number LIKE ? OR subject LIKE ? OR inquiry_ref LIKE ? LIMIT 20', t, t, t), (r) => ({ label: `${r.number} rev ${r.rev}`, sub: r.subject, href: `#/quotations/${r.id}` }));
    if (want('confirmation')) add('Confirmation', q.all('SELECT id, number, po_number FROM confirmations WHERE number LIKE ? OR po_number LIKE ? OR contract_no LIKE ? LIMIT 20', t, t, t), (r) => ({ label: r.number, sub: r.po_number, href: `#/confirmations/${r.id}` }));
    if (want('order')) add('Order', q.all('SELECT id, number FROM orders WHERE number LIKE ? LIMIT 20', t), (r) => ({ label: r.number, sub: '', href: `#/orders/${r.id}` }));
    if (want('report')) add('Report', q.all('SELECT id, number, title FROM reports WHERE number LIKE ? OR title LIKE ? OR summary LIKE ? LIMIT 20', t, t, t), (r) => ({ label: r.number, sub: r.title, href: `#/reports/${r.id}` }));
    if (want('invoice')) add('Invoice', q.all('SELECT id, number, tax_invoice_no FROM invoices WHERE number LIKE ? OR tax_invoice_no LIKE ? LIMIT 20', t, t), (r) => ({ label: r.tax_invoice_no || r.number, sub: r.tax_invoice_no ? r.number : '', href: `#/invoices/${r.id}` }));
    if (want('sample')) add('Sample', q.all('SELECT id, code, sample_type, source_ref, description FROM samples WHERE code LIKE ? OR source_ref LIKE ? OR description LIKE ? LIMIT 20', t, t, t), (r) => ({ label: r.code, sub: [r.sample_type, r.source_ref].filter(Boolean).join(' · '), href: `#/samples/${r.id}` }));
    if (want('equipment')) add('Equipment', q.all('SELECT id, asset_tag, description, serial_no FROM equipment WHERE asset_tag LIKE ? OR description LIKE ? OR serial_no LIKE ? OR model LIKE ? LIMIT 20', t, t, t, t), (r) => ({ label: `${r.asset_tag} · ${r.description}`, sub: r.serial_no, href: `#/equipment/${r.id}` }));
    if (want('file')) add('File', q.all('SELECT id, entity, entity_id, name, category FROM files WHERE name LIKE ? LIMIT 20', t), (r) => ({ label: r.name, sub: `${r.category} · ${r.entity}`, href: `/files/${r.id}`, external: true }));
    if (want('employee')) add('Employee', q.all("SELECT id, first_name || ' ' || last_name name, title FROM employees WHERE first_name LIKE ? OR last_name LIKE ? OR email LIKE ? LIMIT 10", t, t, t), (r) => ({ label: r.name, sub: r.title, href: '#/employees' }));
    return out;
  });

  // ---------- 14 dashboards ----------
  get('/api/dash/:view', (req) => {
    const to = String(req.query.to || today()).slice(0, 10);
    const from = String(req.query.from || new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)).slice(0, 10);
    const all = req.query.scope === 'all';
    const qr = range('x.quote_date', from, to), orr = range('o.order_date', from, to), ir = range('v.inv_date', from, to), rr = range('r.report_date', from, to);
    const views = {
      quotations: () => {
        const won = "x.status IN ('confirmed','part_confirmed')";
        const k = q.get(`SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN x.status<>'draft' THEN x.total END),0) value, SUM(${won}) won, COALESCE(SUM(CASE WHEN ${won} THEN x.total END),0) won_value, SUM(x.status<>'draft') sent,
          AVG(CASE WHEN x.approved_at IS NOT NULL THEN julianday(x.approved_at) - julianday(x.created_at) END) cycle FROM quotations x WHERE x.is_latest=1${qr.sql}`, ...qr.a);
        return {
          kpis: { count: k.n, value: round2(k.value), won: k.won, won_value: round2(k.won_value), win_rate: k.sent ? Math.round((100 * k.won) / k.sent) : 0, avg_cycle_days: k.cycle == null ? null : round2(k.cycle), avg_value: k.sent ? round2(k.value / k.sent) : 0 },
          byStatus: q.all(`SELECT x.status, COUNT(*) n, ROUND(SUM(x.total),2) value FROM quotations x WHERE x.is_latest=1${qr.sql} GROUP BY x.status`, ...qr.a),
          monthly: q.all(`SELECT substr(x.quote_date,1,7) m, COUNT(*) n, ROUND(SUM(CASE WHEN x.status<>'draft' THEN x.total END),2) value, SUM(${won}) won FROM quotations x WHERE x.is_latest=1${qr.sql} GROUP BY m ORDER BY m`, ...qr.a),
          topCustomers: q.all(`SELECT c.name label, ROUND(SUM(x.total),2) value, COUNT(*) n FROM quotations x JOIN projects p ON p.id=x.project_id JOIN customers c ON c.id=p.customer_id WHERE x.is_latest=1 AND x.status<>'draft'${qr.sql} GROUP BY c.id ORDER BY value DESC LIMIT 8`, ...qr.a),
          byType: q.all(`SELECT COALESCE(p.project_type,'n/a') label, COUNT(*) n, ROUND(SUM(x.total),2) value FROM quotations x JOIN projects p ON p.id=x.project_id WHERE x.is_latest=1 AND x.status<>'draft'${qr.sql} GROUP BY p.project_type ORDER BY value DESC`, ...qr.a),
          aging: q.all(`SELECT x.id, x.number, x.rev, x.total, c.name customer, CAST(julianday('now') - julianday(x.approved_at) AS INTEGER) days FROM quotations x JOIN projects p ON p.id=x.project_id JOIN customers c ON c.id=p.customer_id WHERE x.is_latest=1 AND x.status='approved' ORDER BY x.approved_at LIMIT 10`),
        };
      },
      quote_approval: () => {
        const k = q.get(`SELECT SUM(x.status='checking') pc, SUM(x.status='approval') pa, SUM(x.submitted_at IS NOT NULL) submitted, SUM(x.status='declined') declined,
          AVG(CASE WHEN x.checked_at IS NOT NULL THEN (julianday(x.checked_at) - julianday(x.submitted_at)) * 24 END) chk, AVG(CASE WHEN x.approved_at IS NOT NULL THEN (julianday(x.approved_at) - julianday(x.checked_at)) * 24 END) apr
          FROM quotations x WHERE x.is_latest=1${qr.sql}`, ...qr.a);
        return {
          kpis: { pending_check: k.pc || 0, pending_approval: k.pa || 0, submitted: k.submitted || 0, declined: k.declined || 0, decline_rate: k.submitted ? Math.round((100 * (k.declined || 0)) / k.submitted) : 0, avg_check_hours: k.chk == null ? null : round2(k.chk), avg_approval_hours: k.apr == null ? null : round2(k.apr) },
          byChecker: q.all(`SELECT x.checked_by label, COUNT(*) n FROM quotations x WHERE x.checked_by IS NOT NULL${qr.sql} GROUP BY x.checked_by ORDER BY n DESC`, ...qr.a),
          byApprover: q.all(`SELECT x.approved_by label, COUNT(*) n FROM quotations x WHERE x.approved_by IS NOT NULL${qr.sql} GROUP BY x.approved_by ORDER BY n DESC`, ...qr.a),
          monthly: q.all(`SELECT substr(x.submitted_at,1,7) m, ROUND(AVG(julianday(x.approved_at) - julianday(x.submitted_at)),2) days, COUNT(*) n FROM quotations x WHERE x.approved_at IS NOT NULL${qr.sql} GROUP BY m ORDER BY m`, ...qr.a),
          waiting: q.all(`SELECT x.id, x.number, x.rev, x.status, x.total, c.name customer, CAST(julianday('now') - julianday(COALESCE(x.checked_at, x.submitted_at)) AS INTEGER) days FROM quotations x JOIN projects p ON p.id=x.project_id JOIN customers c ON c.id=p.customer_id WHERE x.status IN ('checking','approval') ORDER BY days DESC LIMIT 10`),
        };
      },
      orders: () => ({
        kpis: q.get(`SELECT COUNT(*) n, COALESCE(SUM((SELECT SUM(i.quantity*i.unit_price) FROM order_items i WHERE i.order_id=o.id)),0) value, COALESCE(AVG((SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id)),0) avg_items FROM orders o WHERE 1=1${orr.sql}`, ...orr.a),
        monthly: q.all(`SELECT substr(o.order_date,1,7) m, COUNT(*) n, ROUND(SUM((SELECT SUM(i.quantity*i.unit_price) FROM order_items i WHERE i.order_id=o.id)),2) value FROM orders o WHERE 1=1${orr.sql} GROUP BY m ORDER BY m`, ...orr.a),
        byCustomer: q.all(`SELECT c.name label, COUNT(*) n, ROUND(SUM((SELECT SUM(i.quantity*i.unit_price) FROM order_items i WHERE i.order_id=o.id)),2) value FROM orders o JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id WHERE 1=1${orr.sql} GROUP BY c.id ORDER BY value DESC LIMIT 8`, ...orr.a),
        byService: q.all(`SELECT i.service_group label, COUNT(*) n, ROUND(SUM(i.quantity*i.unit_price),2) value FROM order_items i JOIN orders o ON o.id=i.order_id WHERE 1=1${orr.sql} GROUP BY i.service_group ORDER BY value DESC`, ...orr.a),
        byStage: q.all(`SELECT CASE WHEN i.invoiced=1 THEN 'Invoiced' WHEN r.delivered=1 THEN 'Delivered' WHEN r.status='approved' THEN 'Report approved' WHEN r.id IS NOT NULL THEN 'In review' WHEN i.actual_end IS NOT NULL THEN 'Performed' ELSE 'Open' END label, COUNT(*) n FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN reports r ON r.item_id=i.id WHERE 1=1${orr.sql} GROUP BY label`, ...orr.a),
      }),
      scheduling: () => ({
        kpis: q.get(`SELECT SUM(actual_end IS NULL AND quantity>0) open, SUM(actual_end IS NULL AND quantity>0 AND sched_end < date('now')) overdue, SUM(actual_end IS NULL AND quantity>0 AND sched_start BETWEEN date('now') AND date('now','+14 day')) next14,
          AVG(CASE WHEN actual_end IS NOT NULL AND sched_end IS NOT NULL THEN julianday(actual_end) - julianday(sched_end) END) slip FROM order_items`),
        workload: q.all("SELECT e.first_name || ' ' || e.last_name label, SUM(i.actual_end IS NULL AND i.quantity>0) open, SUM(i.actual_end IS NOT NULL AND i.actual_end >= date('now','-90 day')) done90 FROM order_items i JOIN employees e ON e.id=i.performed_by GROUP BY e.id ORDER BY open DESC, done90 DESC LIMIT 10"),
        utilization: q.all(`SELECT e.asset_tag label, e.description, COUNT(DISTINCT i.actual_end) days FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id JOIN order_items i ON i.id=ae.item_id WHERE i.actual_end >= ? AND i.actual_end <= ? GROUP BY e.id ORDER BY days DESC LIMIT 10`, from, to),
        upcoming: q.all(`SELECT i.id, i.description, i.sched_start, i.sched_end, o.number order_number, p.name project_name, e.first_name || ' ' || e.last_name performer FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id LEFT JOIN employees e ON e.id=i.performed_by WHERE i.actual_end IS NULL AND i.quantity>0 AND i.sched_start >= date('now') ORDER BY i.sched_start LIMIT 12`),
        byGroup: q.all("SELECT service_group label, SUM(actual_end IS NULL AND quantity>0) open, SUM(actual_end IS NOT NULL) done FROM order_items GROUP BY service_group ORDER BY open DESC"),
        samples: q.all("SELECT status label, COUNT(*) n FROM samples GROUP BY status"),
      }),
      sales: () => {
        const rec = q.get(`SELECT COALESCE(SUM(v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0)),0) outstanding FROM invoices v WHERE v.status='approved'`);
        return {
          kpis: q.get(`SELECT COUNT(*) n, COALESCE(SUM(v.subtotal - v.discount_amount),0) net, COALESCE(SUM(v.total),0) gross, COALESCE(SUM(v.tax_amount),0) vat FROM invoices v WHERE v.status='approved'${ir.sql}`, ...ir.a),
          outstanding: round2(rec.outstanding), collected: round2(q.get('SELECT COALESCE(SUM(amount),0) s FROM payments WHERE pay_date >= ? AND pay_date <= ?', from, to).s),
          monthly: q.all(`SELECT substr(v.inv_date,1,7) m, ROUND(SUM(v.subtotal - v.discount_amount),2) sales FROM invoices v WHERE v.status='approved'${ir.sql} GROUP BY m ORDER BY m`, ...ir.a),
          collections: q.all("SELECT substr(pay_date,1,7) m, ROUND(SUM(amount),2) amount FROM payments WHERE pay_date >= ? AND pay_date <= ? GROUP BY m ORDER BY m", from, to),
          byCustomer: q.all(`SELECT c.name label, ROUND(SUM(v.subtotal - v.discount_amount),2) value, COUNT(*) n FROM invoices v JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id WHERE v.status='approved'${ir.sql} GROUP BY c.id ORDER BY value DESC LIMIT 8`, ...ir.a),
          byService: q.all(`SELECT i.service_group label, ROUND(SUM(l.line_total),2) value FROM invoice_lines l JOIN invoices v ON v.id=l.invoice_id JOIN order_items i ON i.id=l.order_item_id WHERE v.status='approved'${ir.sql} GROUP BY i.service_group ORDER BY value DESC`, ...ir.a),
          byProjectType: q.all(`SELECT COALESCE(p.project_type,'n/a') label, ROUND(SUM(v.subtotal - v.discount_amount),2) value FROM invoices v JOIN projects p ON p.id=v.project_id WHERE v.status='approved'${ir.sql} GROUP BY p.project_type ORDER BY value DESC`, ...ir.a),
        };
      },
      reporting: () => {
        const k = q.get(`SELECT COUNT(*) n, SUM(r.status='approved') approved, SUM(r.status IN ('submitted','checked')) in_review, SUM(r.status='declined') declined, AVG(CASE WHEN r.approved_at IS NOT NULL THEN julianday(r.approved_at) - julianday(i.actual_end) END) turnaround FROM reports r JOIN order_items i ON i.id=r.item_id WHERE 1=1${rr.sql}`, ...rr.a);
        return {
          kpis: { total: k.n, approved: k.approved || 0, in_review: k.in_review || 0, declined: k.declined || 0, turnaround_days: k.turnaround == null ? null : round2(k.turnaround) },
          byStatus: q.all(`SELECT r.status label, COUNT(*) n FROM reports r WHERE 1=1${rr.sql} GROUP BY r.status`, ...rr.a),
          byAuthor: q.all(`SELECT r.created_by label, COUNT(*) created, SUM(r.status='approved') approved FROM reports r WHERE 1=1${rr.sql} GROUP BY r.created_by ORDER BY created DESC`, ...rr.a),
          monthly: q.all(`SELECT substr(r.report_date,1,7) m, COUNT(*) created, SUM(r.status='approved') approved FROM reports r WHERE 1=1${rr.sql} GROUP BY m ORDER BY m`, ...rr.a),
          byGroup: q.all(`SELECT i.service_group label, COUNT(*) n, ROUND(AVG(CASE WHEN r.approved_at IS NOT NULL THEN julianday(r.approved_at) - julianday(i.actual_end) END),1) days FROM reports r JOIN order_items i ON i.id=r.item_id WHERE 1=1${rr.sql} GROUP BY i.service_group ORDER BY n DESC`, ...rr.a),
          backlog: q.get("SELECT SUM(actual_end IS NOT NULL AND NOT EXISTS(SELECT 1 FROM reports r WHERE r.item_id=order_items.id) AND COALESCE((SELECT generate_report FROM services s WHERE s.id=order_items.service_id),1)=1) to_report FROM order_items"),
        };
      },
      approval_analysis: () => {
        const k = q.get(`SELECT COUNT(*) created, SUM(r.submitted_at IS NOT NULL) submitted, SUM(r.checked_at IS NOT NULL) checked, SUM(r.approved_at IS NOT NULL) approved, SUM(r.status='declined') declined,
          AVG(CASE WHEN r.submitted_at IS NOT NULL THEN (julianday(r.submitted_at) - julianday(r.created_at)) * 24 END) h_submit, AVG(CASE WHEN r.checked_at IS NOT NULL THEN (julianday(r.checked_at) - julianday(r.submitted_at)) * 24 END) h_check,
          AVG(CASE WHEN r.approved_at IS NOT NULL THEN (julianday(r.approved_at) - julianday(r.checked_at)) * 24 END) h_approve FROM reports r WHERE 1=1${rr.sql}`, ...rr.a);
        return {
          funnel: [['Created', k.created], ['Submitted', k.submitted || 0], ['Checked', k.checked || 0], ['Approved', k.approved || 0]], declined: k.declined || 0,
          stageHours: [['Draft to submit', k.h_submit], ['Submit to check', k.h_check], ['Check to approve', k.h_approve]].map(([label, v]) => ({ label, hours: v == null ? null : round2(v) })),
          byChecker: q.all(`SELECT r.checked_by label, COUNT(*) n FROM reports r WHERE r.checked_by IS NOT NULL${rr.sql} GROUP BY r.checked_by ORDER BY n DESC`, ...rr.a),
          byApprover: q.all(`SELECT r.approved_by label, COUNT(*) n FROM reports r WHERE r.approved_by IS NOT NULL${rr.sql} GROUP BY r.approved_by ORDER BY n DESC`, ...rr.a),
          monthly: q.all(`SELECT substr(r.approved_at,1,7) m, COUNT(*) n FROM reports r WHERE r.approved_at IS NOT NULL${rr.sql} GROUP BY m ORDER BY m`, ...rr.a),
          samples: q.get("SELECT COUNT(*) results, SUM(reviewed_at IS NOT NULL) reviewed, SUM(flag='fail') fails FROM sample_tests WHERE status='completed'"),
        };
      },
    };
    const fn = views[req.params.view];
    if (!fn) throw new HttpError(404, 'Unknown dashboard');
    const out = fn();
    if (all) out.byDepartment = q.all("SELECT COALESCE(p.department,'Geophysical') label, COUNT(DISTINCT x.id) quotations, COUNT(DISTINCT o.id) orders FROM projects p LEFT JOIN quotations x ON x.project_id=p.id AND x.is_latest=1 LEFT JOIN orders o ON o.project_id=p.id GROUP BY p.department");
    return { from, to, scope: all ? 'all' : 'my', department: 'Geophysical', ...out };
  });
}

module.exports = { mount, EDITABLE_LOOKUPS, VERSION };
