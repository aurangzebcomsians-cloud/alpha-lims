'use strict';
// Front office: customers, contacts, projects (8-tab data), distance calculation and the digital-archive file endpoints.
// Mounted before the base routes so these handlers extend (superset of) the original ones.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { q, tx, audit, getSetting, setSetting, DATA_DIR } = require('./db');
const A = require('./auth');
const D = require('./domain');
const Z = require('./zip-store');

const { HttpError, need, can } = A;
const bad = (m) => new HttpError(400, m);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max = 500) => (v == null || String(v).trim() === '' ? null : String(v).trim().slice(0, max));
const flag = (v) => (v ? 1 : 0);
const numOrNull = (v, label, { min, max } = {}) => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw bad(`${label} must be a number`);
  if (min != null && n < min) throw bad(`${label} must be at least ${min}`);
  if (max != null && n > max) throw bad(`${label} must be at most ${max}`);
  return n;
};
const isoOrNull = (v, label) => { if (v == null || v === '') return null; const s = String(v).slice(0, 10); if (!ISO.test(s) || Number.isNaN(Date.parse(s))) throw bad(`${label} must be a valid date`); return s; };
const setCols = (table, id, obj) => { const ks = Object.keys(obj); if (ks.length) q.run(`UPDATE ${table} SET ${ks.map((k) => k + '=?').join(',')} WHERE id=?`, ...ks.map((k) => obj[k]), id); };

// ---------- project completion lock ----------
// Once a project has a completion date AND its stage is Completed, no further orders / services may be added.
function assertProjectOpen(projectId) {
  const p = q.get('SELECT code, date_completed, stage FROM projects WHERE id=?', projectId);
  if (p && p.date_completed && String(p.stage || '').toLowerCase() === 'completed') throw bad(`Project ${p.code} was completed on ${p.date_completed}; no new work can be added. Clear its completed date to reopen it.`);
}

// ---------- distance ----------
const labLocation = () => ({ name: getSetting('lab_name', '') || getSetting('company_name', 'Laboratory'), latitude: Number(getSetting('lab_latitude', '24.7136')), longitude: Number(getSetting('lab_longitude', '46.6753')) });
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
// straight-line distance in metres; drive time assumes roads are ~30% longer than the straight line at an average 70 km/h
function distanceFromLab(lat, lon) {
  const lab = labLocation();
  const m = Math.round(haversine(lab.latitude, lab.longitude, lat, lon));
  return { distance_m: m, drive_minutes: Math.max(1, Math.round(((m * 1.3) / 1000 / 70) * 60)), from: lab };
}

// ---------- customers ----------
const CUSTOMER_EXT = ['identity_type', 'legacy_no2', 'account_no', 'notes', 'website'];
function saveCustomerFull(user, b, id) {
  need(user, 'write');
  if ('discount' in b && b.discount !== '' && b.discount != null) numOrNull(b.discount, 'Discount', { min: 0, max: 100 });
  if ('credit_limit' in b && b.credit_limit !== '' && b.credit_limit != null) numOrNull(b.credit_limit, 'Credit limit', { min: 0 });
  if ('registered' in b) isoOrNull(b.registered, 'Registered date');
  if ('tax_no' in b && b.tax_no && !/^[A-Za-z0-9\-/ ]{3,40}$/.test(String(b.tax_no).trim())) throw bad('Tax registration number may only contain letters, digits, dash and slash');
  if ('website' in b && b.website && String(b.website).length > 200) throw bad('Website is too long');
  const cid = D.saveCustomer(user, b, id);
  const ext = {};
  for (const k of CUSTOMER_EXT) if (k in b) ext[k] = str(b[k], k === 'notes' ? 2000 : 120);
  if (!id && !ext.identity_type) ext.identity_type = 'TIN';
  ext.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
  setCols('customers', cid, ext);
  return cid;
}
const BAL = `(SELECT COALESCE(SUM(v.total),0) FROM invoices v JOIN projects p ON p.id=v.project_id WHERE p.customer_id=c.id AND v.status='approved')
  - (SELECT COALESCE(SUM(pm.amount),0) FROM payments pm JOIN invoices v ON v.id=pm.invoice_id JOIN projects p ON p.id=v.project_id WHERE p.customer_id=c.id AND v.status='approved')`;
const customersList = () => q.all(`SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.customer_id=c.id) project_count, (SELECT COUNT(*) FROM contacts k WHERE k.customer_id=c.id) contact_count,
  (SELECT COUNT(*) FROM files f WHERE f.entity='customer' AND f.entity_id=c.id) file_count,
  (SELECT COUNT(*) FROM quotations x JOIN projects p ON p.id=x.project_id WHERE p.customer_id=c.id AND x.is_latest=1) quote_count,
  (SELECT COUNT(*) FROM orders o JOIN projects p ON p.id=o.project_id WHERE p.customer_id=c.id) order_count,
  ROUND(${BAL},2) balance FROM customers c ORDER BY c.id DESC`);
function customerDetail(id) {
  const c = D.must(q.get('SELECT * FROM customers WHERE id=?', id), 'Customer');
  const projects = q.all(`SELECT p.id, p.code, p.name, p.stage, p.project_type, p.department, p.region, p.opportunity, p.date_started, p.date_completed, p.location, p.expected_value,
    (SELECT COUNT(*) FROM quotations x WHERE x.project_id=p.id AND x.is_latest=1) quote_count, (SELECT COUNT(*) FROM orders o WHERE o.project_id=p.id) order_count FROM projects p WHERE p.customer_id=? ORDER BY p.id DESC`, id);
  const quotations = q.all(`SELECT x.id, x.number, x.rev, x.status, x.total, x.quote_date, x.subject, p.id project_id, p.name project_name FROM quotations x JOIN projects p ON p.id=x.project_id WHERE p.customer_id=? AND x.is_latest=1 ORDER BY x.id DESC`, id);
  const orders = q.all(`SELECT o.id, o.number, o.order_date, p.id project_id, p.name project_name, (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) items,
    (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id AND i.actual_end IS NOT NULL) done FROM orders o JOIN projects p ON p.id=o.project_id WHERE p.customer_id=? ORDER BY o.id DESC`, id);
  const invoices = q.all(`SELECT v.id, v.number, v.inv_date, v.status, v.total, v.tax_invoice, p.id project_id, p.name project_name, COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) paid
    FROM invoices v JOIN projects p ON p.id=v.project_id WHERE p.customer_id=? ORDER BY v.id DESC`, id);
  const billed = invoices.filter((v) => v.status === 'approved').reduce((s, v) => s + v.total, 0), paid = invoices.filter((v) => v.status === 'approved').reduce((s, v) => s + v.paid, 0);
  return {
    ...c, contacts: q.all('SELECT * FROM contacts WHERE customer_id=? ORDER BY id', id), projects, quotations, orders, invoices,
    summary: { projects: projects.length, quotations: quotations.length, quoted: quotations.reduce((s, x) => s + (x.total || 0), 0), orders: orders.length, invoices: invoices.length, billed, paid, balance: Math.round((billed - paid) * 100) / 100 },
    file_count: q.get("SELECT COUNT(*) n FROM files WHERE entity='customer' AND entity_id=?", id).n,
  };
}

// ---------- contacts ----------
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
function cleanContact(b) {
  const o = { ...b };
  if ('email' in o && o.email) { o.email = String(o.email).trim(); if (!EMAIL.test(o.email)) throw bad('Email is not a valid address'); }
  for (const k of ['mobile', 'landline', 'alt_phone']) {
    if (k in o && o[k]) {
      let m = String(o[k]).replace(/[\s\-().]/g, '');
      if (k === 'mobile') m = m.replace(/^(\+?)0+(?=\d)/, '$1');
      if (!/^\+?\d{5,15}$/.test(m)) throw bad(`${k === 'mobile' ? 'Mobile' : k === 'landline' ? 'Landline' : 'Alternative phone'} must contain 5 to 15 digits`);
      o[k] = m;
    }
  }
  return o;
}
function saveContactFull(user, b, id) {
  need(user, 'write');
  const body = cleanContact(b);
  if (id && 'name' in body && !str(body.name)) throw bad('Contact name is required');
  const cid = D.saveContact(user, body, id);
  const ext = {};
  for (const k of ['po_box', 'account_no', 'notes']) if (k in body) ext[k] = str(body[k], 300);
  setCols('contacts', cid, ext);
  return cid;
}
const CONTACT_USES = [['quotations', 'contact_id'], ['confirmations', 'contact_id'], ['invoices', 'contact_id'], ['deliveries', 'contact_id'], ['inquiries', 'contact_id']];

// ---------- projects ----------
const PROJECT_PARTY_ROLES = ['Owner', 'Consultant', 'Contractor', 'Project client', 'PMC'];
function replaceRows(table, projectId, rows, cols, required) {
  q.run(`DELETE FROM ${table} WHERE project_id=?`, projectId);
  let n = 0;
  for (const r of rows) {
    if (!r || !str(r[required])) continue;
    const vals = cols.map((c) => (typeof c === 'string' ? str(r[c]) : c.f(r)));
    q.run(`INSERT INTO ${table}(project_id,${cols.map((c) => (typeof c === 'string' ? c : c.k)).join(',')}) VALUES(?,${cols.map(() => '?').join(',')})`, projectId, ...vals);
    n++;
  }
  return n;
}
function saveProjectFull(user, b, id) {
  need(user, 'write');
  const lat = 'latitude' in b ? numOrNull(b.latitude, 'Latitude', { min: -90, max: 90 }) : undefined, lon = 'longitude' in b ? numOrNull(b.longitude, 'Longitude', { min: -180, max: 180 }) : undefined;
  if ('latitude' in b || 'longitude' in b) {
    const cur = id ? q.get('SELECT latitude, longitude FROM projects WHERE id=?', id) || {} : {};
    const la = lat !== undefined ? lat : cur.latitude, lo = lon !== undefined ? lon : cur.longitude;
    if ((la == null) !== (lo == null)) throw bad('Enter both latitude and longitude, or leave both empty');
  }
  const ext = {};
  if ('discount' in b) ext.discount = numOrNull(b.discount, 'Discount', { min: 0, max: 100 }) ?? 0;
  if ('total_value' in b) numOrNull(b.total_value, 'Overall project value', { min: 0 });
  if ('expected_value' in b) numOrNull(b.expected_value, 'Expected value', { min: 0 });
  if ('date_started' in b) isoOrNull(b.date_started, 'Date started');
  if ('date_completed' in b) isoOrNull(b.date_completed, 'Date completed');
  if ('date_registered' in b) ext.date_registered = isoOrNull(b.date_registered, 'Date registered');
  if ('distance_m' in b) ext.distance_m = numOrNull(b.distance_m, 'Distance', { min: 0 });
  for (const k of ['bi_no', 'cash_name', 'cash_trn', 'int_account', 'origin_location']) if (k in b) ext[k] = str(b[k], 200);
  if ('cash_address' in b) ext.cash_address = str(b.cash_address, 500);
  for (const k of ['is_cash', 'site_laboratory', 'portal_enabled']) if (k in b) ext[k] = flag(b[k]);
  for (const k of ['int_project', 'int_pm']) if (k in b) ext[k] = b[k] ? Number(b[k]) || null : null;
  if (ext.int_project && id && ext.int_project === id) throw bad('A project cannot be its own internal project');
  if (ext.is_cash === 1 && !str(b.cash_name) && !(id && q.get('SELECT cash_name FROM projects WHERE id=?', id)?.cash_name)) throw bad('Enter the cash customer name');
  let pid = id;
  tx(() => {
    pid = D.saveProject(user, b, id);
    if (!id && !ext.date_registered) ext.date_registered = D.today();
    if ('drive_minutes' in b) ext.drive_minutes = b.drive_minutes == null || b.drive_minutes === '' ? null : Math.round(Number(b.drive_minutes)) || null;
    if (lat === null && lon === null) Object.assign(ext, { distance_m: null, drive_minutes: null, distance_at: null });
    else if (lat != null && lon != null && (ext.distance_m == null)) { const d = distanceFromLab(lat, lon); Object.assign(ext, { distance_m: d.distance_m, drive_minutes: d.drive_minutes, distance_at: new Date().toISOString().slice(0, 16).replace('T', ' ') }); }
    else if (ext.distance_m != null && !ext.distance_at) ext.distance_at = new Date().toISOString().slice(0, 16).replace('T', ' ');
    ext.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    setCols('projects', pid, ext);
    if (Array.isArray(b.unbillable)) replaceRows('project_unbillable', pid, b.unbillable.map((r) => ({ ...r, key: r.service_id || r.description })), [{ k: 'service_id', f: (r) => (r.service_id ? Number(r.service_id) : null) }, 'description'], 'key');
    if (Array.isArray(b.specs)) replaceRows('project_specs', pid, b.specs, ['standard', 'applies_to', 'requirement', { k: 'mandatory', f: (r) => flag(r.mandatory) }], 'standard');
    if (Array.isArray(b.templates)) replaceRows('project_templates', pid, b.templates, ['kind', 'template', 'language', 'notes'], 'kind');
    if (Array.isArray(b.portal)) {
      for (const r of b.portal) if (r && str(r.name) && r.email && !EMAIL.test(String(r.email).trim())) throw bad(`Portal account "${r.name}": email is not a valid address`);
      replaceRows('project_portal_accounts', pid, b.portal, ['party', { k: 'customer_id', f: (r) => (r.customer_id ? Number(r.customer_id) : null) }, 'name', 'email', { k: 'access', f: (r) => str(r.access) || 'View' }, { k: 'active', f: (r) => (r.active === false || r.active === 0 ? 0 : 1) }], 'name');
    }
    if (b.report_rules && typeof b.report_rules === 'object') {
      const r = b.report_rules;
      q.run('DELETE FROM project_report_rules WHERE project_id=?', pid);
      q.run('INSERT INTO project_report_rules(project_id,header_text,footer_text,stamp,numbering_note,language,paper,include_photos,include_raw_data,client_signature,disclaimer,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        pid, str(r.header_text, 300), str(r.footer_text, 300), str(r.stamp, 60), str(r.numbering_note, 300), str(r.language, 40), str(r.paper, 20), flag(r.include_photos), flag(r.include_raw_data), flag(r.client_signature), str(r.disclaimer, 1000), str(r.notes, 1000));
    }
    if (Array.isArray(b.contacts_new)) for (const c of b.contacts_new) if (c && str(c.name)) saveContactFull(user, { ...c, project_id: pid, customer_id: null }, null);
  });
  return pid;
}
const PROJECT_LIST_SQL = `SELECT p.*, c.name customer_name, c.code customer_code, c.type customer_type,
  (SELECT COUNT(*) FROM quotations x WHERE x.project_id=p.id AND x.is_latest=1) quote_count, (SELECT COUNT(*) FROM orders o WHERE o.project_id=p.id) order_count,
  (SELECT COUNT(*) FROM contacts k WHERE k.project_id=p.id) contact_count, (SELECT COUNT(*) FROM files f WHERE f.entity='project' AND f.entity_id=p.id) file_count,
  (SELECT o.name FROM project_parties pp JOIN customers o ON o.id=pp.customer_id WHERE pp.project_id=p.id AND pp.role='Owner' ORDER BY pp.id LIMIT 1) owner_name,
  (SELECT o.code FROM project_parties pp JOIN customers o ON o.id=pp.customer_id WHERE pp.project_id=p.id AND pp.role='Owner' ORDER BY pp.id LIMIT 1) owner_code
  FROM projects p JOIN customers c ON c.id=p.customer_id`;
function projectDetail(id) {
  const p = D.must(q.get(`SELECT p.*, c.name customer_name, c.code customer_code, c.type customer_type, c.terms customer_terms, c.discount customer_discount FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?`, id), 'Project');
  const rr = q.get('SELECT * FROM project_report_rules WHERE project_id=?', id) || {};
  return {
    ...p, ...require('./routes-data').projectStats()(p),
    parties: q.all('SELECT pp.id, pp.role, pp.customer_id, c.name customer_name, c.code customer_code, c.type customer_type FROM project_parties pp JOIN customers c ON c.id=pp.customer_id WHERE pp.project_id=? ORDER BY pp.id', id),
    contacts: q.all('SELECT * FROM contacts WHERE project_id=? ORDER BY id', id),
    quotations: q.all('SELECT id, number, rev, status, total, quote_date FROM quotations WHERE project_id=? ORDER BY id DESC', id),
    orders: q.all('SELECT id, number, order_date FROM orders WHERE project_id=? ORDER BY id DESC', id),
    confirmations: q.all('SELECT id, number, conf_date, status, total FROM confirmations WHERE project_id=? ORDER BY id DESC', id),
    invoices: q.all('SELECT id, number, inv_date, status, total FROM invoices WHERE project_id=? ORDER BY id DESC', id),
    unbillable: q.all('SELECT u.id, u.service_id, COALESCE(s.description,u.description) description, s.code service_code, s.service_group FROM project_unbillable u LEFT JOIN services s ON s.id=u.service_id WHERE u.project_id=? ORDER BY u.id', id),
    specs: q.all('SELECT * FROM project_specs WHERE project_id=? ORDER BY sort, id', id),
    templates: q.all('SELECT * FROM project_templates WHERE project_id=? ORDER BY id', id),
    report_rules: { language: 'English', paper: 'A4', stamp: 'None', ...rr },
    portal: q.all('SELECT a.*, c.name customer_name FROM project_portal_accounts a LEFT JOIN customers c ON c.id=a.customer_id WHERE a.project_id=? ORDER BY a.id', id),
    internal_project_name: p.int_project ? q.get('SELECT name FROM projects WHERE id=?', p.int_project)?.name : null,
    internal_pm_name: p.int_pm ? q.get("SELECT first_name || ' ' || last_name n FROM employees WHERE id=?", p.int_pm)?.n : null,
    file_count: q.get("SELECT COUNT(*) n FROM files WHERE entity='project' AND entity_id=?", id).n,
    locked: !!(p.date_completed && String(p.stage || '').toLowerCase() === 'completed'),
  };
}

// ---------- files ----------
const UP = path.join(DATA_DIR, 'uploads');
const FILE_COLS = 'id,entity,entity_id,name,category,mime,size,locked_by,locked_at,version,note,uploaded_by,uploaded_at';
const entityOk = (e) => { if (!/^[a-z_]{2,30}$/.test(String(e || ''))) throw new HttpError(400, 'Bad entity'); return e; };
const upload = multer({ storage: multer.diskStorage({ destination: UP, filename: (r, f, cb) => cb(null, crypto.randomBytes(16).toString('hex')) }), limits: { fileSize: 60 * 1024 * 1024, files: 1 } });

function mount(app, { wrap, int }) {
  const R = require('./routes-data');
  const body = (req) => req.body || {};
  const idp = (req) => int(req.params.id);

  // customers
  app.get('/api/customers', wrap(() => customersList()));
  app.get('/api/customers/:id', wrap((req) => customerDetail(idp(req))));
  app.post('/api/customers', wrap((req) => ({ id: saveCustomerFull(req.user, body(req)) })));
  app.put('/api/customers/:id', wrap((req) => ({ id: saveCustomerFull(req.user, body(req), idp(req)) })));

  app.delete('/api/customers/:id', wrap((req) => { D.deleteCustomer(req.user, idp(req)); q.run('DELETE FROM contacts WHERE customer_id=?', idp(req)); return { ok: true }; }));

  // contacts
  app.post('/api/contacts', wrap((req) => ({ id: saveContactFull(req.user, body(req)) })));
  app.put('/api/contacts/:id', wrap((req) => { D.must(q.get('SELECT id FROM contacts WHERE id=?', idp(req)), 'Contact'); return { id: saveContactFull(req.user, body(req), idp(req)) }; }));
  app.delete('/api/contacts/:id', wrap((req) => {
    need(req.user, 'write');
    const id = idp(req);
    D.must(q.get('SELECT id FROM contacts WHERE id=?', id), 'Contact');
    let n = 0;
    for (const [t, c] of CONTACT_USES) { try { n += q.get(`SELECT COUNT(*) n FROM ${t} WHERE ${c}=?`, id).n; } catch (_) {} }
    if (n) throw bad(`This contact is used on ${n} document(s) (quotations, invoices...). Edit the contact instead of deleting it.`);
    q.run('DELETE FROM contacts WHERE id=?', id);
    audit(req.user, 'delete', 'contact', id, '');
    return { ok: true };
  }));
  app.get('/api/contacts-all', wrap(() => q.all(`SELECT k.*, c.name customer_name, c.id cust_id, c.code customer_code, p.name project_name, p.code project_code, CASE WHEN k.project_id IS NULL THEN 'Customer' ELSE 'Project' END level
    FROM contacts k LEFT JOIN customers c ON c.id=COALESCE(k.customer_id, (SELECT customer_id FROM projects pp WHERE pp.id=k.project_id)) LEFT JOIN projects p ON p.id=k.project_id ORDER BY k.name`)));

  // projects
  app.get('/api/projects', wrap(() => { const st = R.projectStats(); return q.all(PROJECT_LIST_SQL + ' ORDER BY p.id DESC').map((p) => ({ ...p, ...st(p) })); }));
  app.post('/api/projects/calc-distance', wrap((req) => {
    const lat = numOrNull(body(req).latitude, 'Latitude', { min: -90, max: 90 }), lon = numOrNull(body(req).longitude, 'Longitude', { min: -180, max: 180 });
    if (lat == null || lon == null) throw bad('Enter the project latitude and longitude first');
    return distanceFromLab(lat, lon);
  }));
  app.get('/api/lab-location', wrap(() => labLocation()));
  app.put('/api/lab-location', wrap((req) => {
    need(req.user, 'config');
    const lat = numOrNull(body(req).latitude, 'Latitude', { min: -90, max: 90 }), lon = numOrNull(body(req).longitude, 'Longitude', { min: -180, max: 180 });
    if (lat == null || lon == null) throw bad('Latitude and longitude are required');
    setSetting('lab_latitude', lat); setSetting('lab_longitude', lon); if (str(body(req).name)) setSetting('lab_name', str(body(req).name, 120));
    audit(req.user, 'update', 'settings', '', 'lab location');
    return labLocation();
  }));
  app.get('/api/projects/:id', wrap((req) => projectDetail(idp(req))));
  app.post('/api/projects', wrap((req) => ({ id: saveProjectFull(req.user, body(req)) })));
  app.put('/api/projects/:id', wrap((req) => ({ id: saveProjectFull(req.user, body(req), idp(req)) })));
  app.delete('/api/projects/:id', wrap((req) => {
    D.deleteProject(req.user, idp(req));
    for (const t of ['project_unbillable', 'project_specs', 'project_templates', 'project_report_rules', 'project_portal_accounts', 'project_parties']) q.run(`DELETE FROM ${t} WHERE project_id=?`, idp(req));
    q.run('DELETE FROM contacts WHERE project_id=?', idp(req));
    return { ok: true };
  }));

  // ----- digital archive -----
  app.get('/api/files', wrap((req) => q.all(`SELECT ${FILE_COLS} FROM files WHERE entity=? AND entity_id=? ORDER BY category, name`, entityOk(req.query.entity), int(req.query.entity_id))));
  app.put('/api/files/:id', wrap((req) => {
    need(req.user, 'write');
    const f = D.must(q.get('SELECT * FROM files WHERE id=?', idp(req)), 'File');
    const b = body(req);
    const mine = f.locked_by === req.user.username || req.user.role === 'admin';
    if (b.lock !== undefined) {
      if (b.lock && f.locked_by) throw bad(`Already checked out by ${f.locked_by}`);
      if (!b.lock && f.locked_by && !mine) throw new HttpError(403, `Checked out by ${f.locked_by}`);
      q.run('UPDATE files SET locked_by=?, locked_at=? WHERE id=?', b.lock ? req.user.username : null, b.lock ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null, f.id);
      audit(req.user, b.lock ? 'check-out' : 'check-in', f.entity, f.entity_id, f.name);
    }
    if (b.category !== undefined) { if (f.locked_by && !mine) throw new HttpError(403, 'File is checked out'); q.run('UPDATE files SET category=? WHERE id=?', String(b.category || 'General').slice(0, 60), f.id); }
    if (b.name !== undefined) {
      if (f.locked_by && !mine) throw new HttpError(403, 'File is checked out');
      const nm = String(b.name || '').replace(/[\\/\0]/g, '_').trim().slice(0, 200);
      if (!nm) throw bad('File name cannot be empty');
      q.run('UPDATE files SET name=? WHERE id=?', nm, f.id);
    }
    if (b.note !== undefined) q.run('UPDATE files SET note=? WHERE id=?', str(b.note, 500), f.id);
    return { ok: true };
  }));
  // check in: optionally with the edited file, which replaces the stored content (version + 1) and releases the lock
  app.post('/api/files/:id/checkin', upload.single('file'), wrap((req) => {
    try {
      need(req.user, 'write');
      const f = D.must(q.get('SELECT * FROM files WHERE id=?', idp(req)), 'File');
      if (!f.locked_by) throw bad('This file is not checked out');
      if (f.locked_by !== req.user.username && req.user.role !== 'admin') throw new HttpError(403, `Checked out by ${f.locked_by}`);
      if (req.file) {
        q.run('UPDATE files SET stored=?, size=?, mime=?, version=COALESCE(version,1)+1, locked_by=NULL, locked_at=NULL WHERE id=?', req.file.filename, req.file.size, req.file.mimetype || f.mime, f.id);
        fs.rm(path.join(UP, f.stored), () => {});
      } else q.run('UPDATE files SET locked_by=NULL, locked_at=NULL WHERE id=?', f.id);
      audit(req.user, 'check-in', f.entity, f.entity_id, f.name + (req.file ? ' (new version)' : ''));
      return { ok: true, version: (f.version || 1) + (req.file ? 1 : 0) };
    } catch (e) { if (req.file) fs.rm(req.file.path, () => {}); throw e; }
  }));
  // download all files of one record as a single stored-method zip
  app.get('/api/files/zip', (req, res, next) => {
    try {
      const entity = entityOk(req.query.entity), eid = int(req.query.entity_id);
      const rows = q.all(`SELECT ${FILE_COLS}, stored FROM files WHERE entity=? AND entity_id=? ORDER BY category, name`, entity, eid)
        .filter((f) => !req.query.category || f.category === req.query.category).filter((f) => fs.existsSync(path.join(UP, f.stored)));
      if (!rows.length) throw new HttpError(404, 'There are no files to download');
      const used = new Set();
      const entries = rows.map((f) => ({ name: Z.entryName(f.category && f.category !== 'General' ? f.category : '', f.name, used), date: new Date(String(f.uploaded_at).replace(' ', 'T') + 'Z'), read: () => fs.readFileSync(path.join(UP, f.stored)) }));
      const label = String(req.query.label || `${entity}-${eid}`).replace(/[^\w.\- ]+/g, '_').slice(0, 60);
      res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(label + ' - files.zip')}`, 'Cache-Control': 'no-store' });
      Z.writeZip(entries, (b) => res.write(b));
      res.end();
      audit(req.user, 'download-zip', entity, eid, `${rows.length} files`);
    } catch (e) { next(e); }
  });
}
module.exports = { mount, assertProjectOpen, distanceFromLab, haversine };
