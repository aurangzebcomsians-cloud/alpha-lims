'use strict';
// Business logic for Alpha. Used by both the HTTP routes and the seed script.
const crypto = require('crypto');
const { q, tx, number, plainNumber, audit } = require('./db');
const { HttpError, need } = require('./auth');

const today = () => new Date().toISOString().slice(0, 10);
const nowTs = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const bool = (v) => (v ? 1 : 0);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const bad = (m) => new HttpError(400, m);
const must = (row, what) => { if (!row) throw new HttpError(404, `${what} not found`); return row; };

// ---------- generic column-whitelisted insert/update ----------
const COLS = {
  customers: ['name', 'arabic_name', 'legal_name', 'type', 'potential', 'legacy_no', 'location', 'arabic_location', 'country', 'city', 'district', 'street', 'post_code', 'po_box', 'building_no', 'address_block', 'registered', 'terms', 'discount', 'credit_limit', 'vat_profile', 'is_cash', 'has_identity', 'tax_no', 'reg_no', 'restrict_deliveries', 'restrict_orders', 'restrict_quotations'],
  contacts: ['customer_id', 'project_id', 'title', 'name', 'job_title', 'mobile', 'email', 'landline', 'fax', 'alt_phone'],
  projects: ['customer_id', 'name', 'arabic_name', 'customer_ref', 'internal_ref', 'pi_number', 'opportunity', 'location', 'arabic_location', 'latitude', 'longitude', 'region', 'department', 'stage', 'project_type', 'size', 'total_value', 'expected_value', 'expected_days', 'description', 'major_client', 'date_started', 'date_completed', 'charity', 'track_orders', 'track_quotations', 'accreditation_logo', 'qr_on_reports', 'monthly_billing'],
  employees: ['code', 'first_name', 'last_name', 'title', 'email', 'phone', 'department', 'supervisor_id', 'staff_type', 'certification', 'active'],
  services: ['code', 'short_name', 'description', 'service_group', 'type', 'unit', 'price', 'department', 'location', 'method', 'template_type', 'generate_report', 'active'],
  equipment: ['asset_tag', 'description', 'alt_id', 'serial_no', 'model', 'manufacturer', 'methods', 'conn_mode', 'kind', 'department', 'custodian', 'location', 'status', 'supplier', 'purchase_date', 'purchase_price', 'in_service_date', 'notes', 'cal_method', 'last_cal', 'cal_freq_months', 'next_cal', 'cal_cert_no', 'cal_status', 'cal_reminder', 'last_maint', 'maint_freq_months', 'next_maint', 'maint_reminder'],
  vehicles: ['name', 'grp', 'vtype', 'manufacturer', 'color', 'year', 'plate_no', 'license_no', 'license_expiry', 'insurance_company', 'insurance_no', 'insurance_expiry', 'driver', 'odometer', 'fuel_type', 'status', 'rented', 'monthly_rent', 'notes'],
};
const BOOL_COLS = new Set(['potential', 'is_cash', 'has_identity', 'restrict_deliveries', 'restrict_orders', 'restrict_quotations', 'opportunity', 'charity', 'track_orders', 'track_quotations', 'accreditation_logo', 'qr_on_reports', 'monthly_billing', 'active', 'generate_report', 'cal_reminder', 'maint_reminder', 'rented']);
const clean = (table, data) => {
  const out = {};
  for (const c of COLS[table]) {
    if (!(c in data)) continue;
    let v = data[c];
    if (BOOL_COLS.has(c)) v = bool(v);
    else if (v === '' || v === undefined) v = null;
    out[c] = v;
  }
  return out;
};
const insertRow = (table, obj) => {
  const keys = Object.keys(obj);
  const r = q.run(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`, ...keys.map((k) => obj[k]));
  return Number(r.lastInsertRowid);
};
const updateRow = (table, id, obj) => {
  const keys = Object.keys(obj);
  if (!keys.length) return;
  q.run(`UPDATE ${table} SET ${keys.map((k) => k + '=?').join(',')} WHERE id=?`, ...keys.map((k) => obj[k]), id);
};

// ---------- master data ----------
function saveCustomer(user, data, id) {
  need(user, 'write');
  const row = clean('customers', data);
  if (!id && !row.name) throw bad('Customer name is required');
  if (row.name !== undefined && !row.name) throw bad('Customer name is required');
  if (row.has_identity && !(row.tax_no || (id && q.get('SELECT tax_no FROM customers WHERE id=?', id)?.tax_no))) throw bad('Tax registration number is required when "Has identity" is enabled');
  if (id) { must(q.get('SELECT id FROM customers WHERE id=?', id), 'Customer'); updateRow('customers', id, row); audit(user, 'update', 'customer', id, row.name); return id; }
  row.code = plainNumber('ALP-C', 4);
  row.created_by = user.username;
  row.registered = row.registered || today();
  const nid = insertRow('customers', row);
  audit(user, 'create', 'customer', nid, row.name);
  return nid;
}
function deleteGeneric(user, table, id, label, checks) {
  need(user, 'delete');
  must(q.get(`SELECT id FROM ${table} WHERE id=?`, id), label);
  for (const [sql, msg] of checks || []) if (q.get(sql, id)) throw bad(msg);
  tx(() => {
    q.run(`DELETE FROM ${table} WHERE id=?`, id);
    q.run('DELETE FROM files WHERE entity=? AND entity_id=?', label.toLowerCase(), id);
  });
  audit(user, 'delete', label.toLowerCase(), id, '');
}
const deleteCustomer = (user, id) => deleteGeneric(user, 'customers', id, 'Customer', [
  ['SELECT 1 FROM projects WHERE customer_id=?', 'This customer has projects and cannot be deleted'],
]);
function saveContact(user, data, id) {
  need(user, 'write');
  const row = clean('contacts', data);
  if (!id && !row.name) throw bad('Contact name is required');
  if (!id && !row.customer_id && !row.project_id) throw bad('A contact must belong to a customer or a project');
  if (id) { updateRow('contacts', id, row); return id; }
  return insertRow('contacts', row);
}
function saveProject(user, data, id) {
  need(user, 'write');
  const row = clean('projects', data);
  if (!id) { if (!row.name) throw bad('Project name is required'); if (!row.customer_id) throw bad('Select the customer for this project'); }
  if (row.customer_id) must(q.get('SELECT id FROM customers WHERE id=?', row.customer_id), 'Customer');
  if (row.date_started && row.date_completed && row.date_completed < row.date_started) throw bad('Completed date cannot be before the start date');
  let pid = id;
  tx(() => {
    if (id) { must(q.get('SELECT id FROM projects WHERE id=?', id), 'Project'); updateRow('projects', id, row); }
    else {
      row.code = number('ALP-P', today(), 4);
      row.created_by = user.username;
      row.date_started = row.date_started || today();
      pid = insertRow('projects', row);
    }
    if (Array.isArray(data.parties)) {
      q.run('DELETE FROM project_parties WHERE project_id=?', pid);
      for (const p of data.parties) if (p.role && p.customer_id) q.run('INSERT INTO project_parties(project_id,role,customer_id) VALUES(?,?,?)', pid, p.role, p.customer_id);
    }
  });
  audit(user, id ? 'update' : 'create', 'project', pid, row.name || '');
  return pid;
}
const deleteProject = (user, id) => deleteGeneric(user, 'projects', id, 'Project', [
  ['SELECT 1 FROM quotations WHERE project_id=?', 'This project has quotations and cannot be deleted'],
  ['SELECT 1 FROM orders WHERE project_id=?', 'This project has orders and cannot be deleted'],
  ['SELECT 1 FROM confirmations WHERE project_id=?', 'This project has confirmations and cannot be deleted'],
]);
function saveSimple(table, label, nameField) {
  return (user, data, id) => {
    need(user, 'config');
    const row = clean(table, data);
    if (!id && !row[nameField]) throw bad(`${label} ${nameField} is required`);
    if (id) { must(q.get(`SELECT id FROM ${table} WHERE id=?`, id), label); updateRow(table, id, row); audit(user, 'update', label.toLowerCase(), id, row[nameField] || ''); return id; }
    const nid = insertRow(table, row);
    audit(user, 'create', label.toLowerCase(), nid, row[nameField] || '');
    return nid;
  };
}
const saveEmployee = (user, data, id) => {
  if (!id) { if (!data.code) data.code = plainNumber('EMP', 3); if (!data.first_name || !data.last_name) throw bad('First and last name are required'); }
  return saveSimple('employees', 'Employee', 'first_name')(user, data, id);
};
const saveService = (user, data, id) => {
  if (!id) { if (!data.code) data.code = String(300 + Number(q.get('SELECT COUNT(*) c FROM services').c) + 1); if (!data.service_group) throw bad('Service group is required'); }
  if (data.code && q.get('SELECT 1 FROM services WHERE code=? AND id IS NOT ?', data.code, id || null)) throw bad('A service with this code already exists');
  return saveSimple('services', 'Service', 'description')(user, data, id);
};
const saveEquipment = (user, data, id) => {
  // calibration/maintenance schedule: derive next date from last date + frequency
  const addMonths = (d, m) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCMonth(x.getUTCMonth() + Number(m)); return x.toISOString().slice(0, 10); };
  if (data.last_cal && data.cal_freq_months && !data.next_cal) data.next_cal = addMonths(data.last_cal, data.cal_freq_months);
  if (data.last_maint && data.maint_freq_months && !data.next_maint) data.next_maint = addMonths(data.last_maint, data.maint_freq_months);
  if (!id && !data.asset_tag) data.asset_tag = plainNumber('GEO-EQ', 3);
  if (data.asset_tag && q.get('SELECT 1 FROM equipment WHERE asset_tag=? AND id IS NOT ?', data.asset_tag, id || null)) throw bad('Asset tag already in use');
  return saveSimple('equipment', 'Equipment', 'description')(user, data, id);
};
const saveVehicle = saveSimple('vehicles', 'Vehicle', 'name');

// ---------- quotations ----------
const lineTotal = (l) => {
  if (l.included || l.price_only || l.accounted === 0) return 0;
  const price = l.use_min ? Math.max(num(l.unit_price), num(l.min_unit_price)) : num(l.unit_price), qty = l.use_min ? Math.max(num(l.quantity), num(l.min_quantity)) : num(l.quantity);
  return round2(price * qty);
};
function recalcQuote(id) {
  const qt = q.get('SELECT discount_pct, vat_pct FROM quotations WHERE id=?', id);
  let sub = 0;
  for (const l of q.all('SELECT * FROM quotation_lines WHERE quotation_id=?', id)) {
    const t = lineTotal(l);
    q.run('UPDATE quotation_lines SET line_total=? WHERE id=?', t, l.id);
    sub += t;
  }
  const disc = round2(sub * num(qt.discount_pct) / 100);
  const tax = round2((sub - disc) * num(qt.vat_pct) / 100);
  q.run('UPDATE quotations SET subtotal=?, discount_amount=?, tax_amount=?, total=? WHERE id=?', round2(sub), disc, tax, round2(sub - disc + tax), id);
}
const QUOTE_FIELDS = ['category', 'quote_date', 'project_id', 'subject', 'signed_by', 'contact_id', 'inquiry_via', 'inquiry_ref', 'currency', 'discount_pct', 'vat_pct', 'validity_days', 'terms', 'payment_method', 'remarks', 'conditions', ...require('./x-quotes').QUOTE_EXTRA];
function normaliseLines(lines) {
  if (!Array.isArray(lines)) return [];
  return lines.map((l, i) => {
    let s = l.service_id ? q.get('SELECT * FROM services WHERE id=?', l.service_id) : null;
    const line = {
      service_id: s ? s.id : null,
      service_group: l.service_group || s?.service_group || 'General',
      description: (l.description || s?.description || '').trim(),
      method: l.method ?? s?.method ?? null,
      unit: l.unit || s?.unit || 'm',
      unit_price: num(l.unit_price, s?.price || 0),
      quantity: num(l.quantity),
      price_only: bool(l.price_only),
      included: bool(l.included),
      sort: i,
      ...require('./x-quotes').lineExtras(l, s),
    };
    if (!line.description) throw bad(`Line ${i + 1}: description is required`);
    if (line.unit_price < 0 || line.quantity < 0) throw bad(`Line ${i + 1}: price and quantity cannot be negative`);
    if (line.included) line.unit_price = 0;
    return line;
  });
}
const writeLines = (qid, lines) => {
  q.run('DELETE FROM quotation_lines WHERE quotation_id=?', qid);
  for (const l of lines) insertRow('quotation_lines', { quotation_id: qid, ...l });
};
function saveQuotation(user, data, id) {
  need(user, 'write');
  const X = require('./x-quotes');
  const h = {};
  for (const f of QUOTE_FIELDS) if (f in data) h[f] = data[f] === '' ? null : data[f];
  X.cleanQuoteExtras(h);
  if (!id) {
    if (!h.project_id) throw bad('Select a project');
    h.quote_date = h.quote_date || today();
  } else delete h.category; // the category (and so the number prefix) is fixed once the quotation exists
  if (h.project_id) must(q.get('SELECT id FROM projects WHERE id=?', h.project_id), 'Project');
  for (const f of ['discount_pct', 'vat_pct']) if (f in h && (num(h[f]) < 0 || num(h[f]) > 100)) throw bad(`${f === 'vat_pct' ? 'VAT' : 'Discount'} must be between 0 and 100`);
  const lines = 'lines' in data ? normaliseLines(data.lines) : null;
  let qid = id;
  tx(() => {
    if (id) {
      const cur = must(q.get('SELECT * FROM quotations WHERE id=?', id), 'Quotation');
      if (cur.status !== 'draft') throw bad('Only a draft quotation can be edited. Revise it or reopen it first.');
      h.updated_by = user.username; h.updated_at = nowTs();
      updateRow('quotations', id, h);
    } else {
      const proj = q.get('SELECT p.customer_id, c.restrict_quotations FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', h.project_id);
      if (proj.restrict_quotations) throw bad('This customer is restricted from receiving new quotations');
      const cat = X.categoryRow(h.category);
      h.category = cat.name;
      const d = X.defaults();
      for (const [k, dk] of [['scope', 'q_def_scope'], ['site_clearance', 'q_def_site_clearance'], ['accessibility', 'q_def_accessibility'], ['start_of_work', 'q_def_start_of_work'], ['work_schedule', 'q_def_work_schedule'], ['add_remarks', 'q_def_add_remarks']]) if (!(k in h) && d[dk]) h[k] = d[dk];
      if (!('conditions' in h) && d.default_conditions) h.conditions = d.default_conditions;
      if (h.contact_id) { const ci = X.contactInfo(h.contact_id, h.project_id); for (const k of ['attn_to', 'attn_pos', 'to_address']) if (!(k in h) && ci[k]) h[k] = ci[k]; }
      h.number = number(cat.abbr, h.quote_date, 5);
      h.file_status = 'Not created';
      h.created_by = user.username;
      qid = insertRow('quotations', h);
      X.logAct('quotation', qid, 'created', user, null);
    }
    if (lines) writeLines(qid, lines);
    recalcQuote(qid);
    if (Array.isArray(data.published_contacts)) X.savePublished(user, qid, data.published_contacts);
  });
  audit(user, id ? 'update' : 'create', 'quotation', qid, '');
  return qid;
}
const getQuote = (id) => must(q.get('SELECT * FROM quotations WHERE id=?', id), 'Quotation');
function quoteAction(user, id, action, payload = {}) {
  const qt = getQuote(id);
  const st = qt.status;
  const ts = nowTs();
  const X = require('./x-quotes');
  const set = (obj) => updateRow('quotations', id, obj);
  const note = String(payload.comment || payload.reason || '').trim() || null;
  tx(() => {
    switch (action) {
      case 'submit': {
        need(user, 'write');
        if (st !== 'draft') throw bad('Only a draft quotation can be submitted for approval');
        if (!q.get('SELECT 1 FROM quotation_lines WHERE quotation_id=?', id)) throw bad('Add at least one line before submitting');
        set({ status: 'checking', submitted_by: user.username, submitted_at: ts, decline_reason: null, declined_by: null, declined_at: null });
        X.createDocument(user, id);
        break;
      }
      case 'check': {
        need(user, 'check_quote');
        if (st !== 'checking') throw bad('This quotation is not waiting for checking');
        set({ status: 'approval', checked_by: user.username, checked_at: ts });
        break;
      }
      case 'approve': {
        need(user, 'approve_quote');
        if (st !== 'approval') throw bad('This quotation is not waiting for final approval (it must be checked first)');
        set({ status: 'approved', approved_by: user.username, approved_at: ts });
        X.createDocument(user, id, true);
        break;
      }
      case 'decline': {
        if (!['checking', 'approval'].includes(st)) throw bad('Only a quotation under checking or approval can be declined');
        need(user, st === 'checking' ? 'check_quote' : 'approve_quote');
        if (!String(payload.reason || payload.comment || '').trim()) throw bad('Please give a reason so the author knows what to fix');
        set({ status: 'declined', decline_reason: note, declined_by: user.username, declined_at: ts });
        break;
      }
      case 'reopen':
      case 'remove-document': {
        need(user, 'write');
        if (st !== 'declined') throw bad('Only a declined quotation can be reopened for editing');
        set({ status: 'draft', checked_by: null, checked_at: null, approved_by: null, approved_at: null });
        X.removeDocument(id);
        break;
      }
      case 'unapprove': {
        need(user, 'approve_quote');
        if (st !== 'approved') throw bad('Only an approved quotation that has no confirmation can be returned to draft');
        if (q.get('SELECT 1 FROM confirmations WHERE quotation_id=?', id)) throw bad('This quotation already has a confirmation');
        set({ status: 'draft', checked_by: null, checked_at: null, approved_by: null, approved_at: null });
        X.removeDocument(id);
        break;
      }
      default: throw bad('Unknown action');
    }
    X.logAct('quotation', id, action === 'reopen' ? 'remove-document' : action, user, note);
  });
  audit(user, action, 'quotation', id, `${qt.number} rev ${qt.rev}`);
  return getQuote(id);
}
function reviseQuotation(user, id) {
  need(user, 'write');
  const X = require('./x-quotes');
  const old = getQuote(id);
  if (!['approved', 'confirmed', 'part_confirmed'].includes(old.status)) throw bad('Only an approved quotation can be revised');
  if (!old.is_latest) throw bad('This is not the latest revision');
  let nid;
  tx(() => {
    const h = {};
    for (const f of QUOTE_FIELDS) h[f] = old[f];
    nid = insertRow('quotations', { ...h, number: old.number, rev: old.rev + 1, status: 'draft', source_id: old.id, created_by: user.username, file_status: 'Not created' });
    for (const l of q.all('SELECT * FROM quotation_lines WHERE quotation_id=? ORDER BY sort', id)) {
      const { id: _i, quotation_id, ...rest } = l;
      insertRow('quotation_lines', { ...rest, quotation_id: nid });
    }
    q.run('UPDATE quotations SET is_latest=0 WHERE id=?', id);
    X.copyPublished(id, nid, user);
    X.logAct('quotation', nid, 'revised', user, `Revision ${old.rev + 1} created from revision ${old.rev}`);
    X.logAct('quotation', id, 'revised', user, `Revision ${old.rev + 1} created`);
    recalcQuote(nid);
  });
  audit(user, 'revise', 'quotation', nid, `${old.number} rev ${old.rev + 1}`);
  return nid;
}
function copyQuotation(user, id, projectId) {
  need(user, 'write');
  const X = require('./x-quotes');
  const old = getQuote(id);
  let nid;
  tx(() => {
    const h = {};
    for (const f of QUOTE_FIELDS) h[f] = old[f];
    h.quote_date = today();
    h.legacy_no = null; h.legacy_date = null; h.market_outcome = null; h.lost_reason = null;
    if (projectId && Number(projectId) !== old.project_id) {
      must(q.get('SELECT id FROM projects WHERE id=?', projectId), 'Project');
      h.project_id = projectId; h.contact_id = null; h.attn_to = null; h.attn_pos = null; h.to_address = X.contactInfo(null, projectId).to_address;
    }
    nid = insertRow('quotations', { ...h, number: number(X.categoryRow(old.category).abbr, h.quote_date, 5), rev: 0, status: 'draft', source_id: old.id, created_by: user.username, file_status: 'Not created' });
    for (const l of q.all('SELECT * FROM quotation_lines WHERE quotation_id=? ORDER BY sort', id)) {
      const { id: _i, quotation_id, ...rest } = l;
      insertRow('quotation_lines', { ...rest, quotation_id: nid });
    }
    if (h.project_id === old.project_id) X.copyPublished(id, nid, user);
    X.logAct('quotation', nid, 'created', user, `Copy of ${old.number} rev ${old.rev}`);
    recalcQuote(nid);
  });
  audit(user, 'copy', 'quotation', nid, `copy of ${old.number}`);
  return nid;
}
function deleteQuotation(user, id) {
  need(user, 'write');
  const qt = getQuote(id);
  if (!['draft', 'declined'].includes(qt.status)) throw bad('Only a draft or declined quotation can be deleted');
  tx(() => {
    q.run('DELETE FROM quotation_lines WHERE quotation_id=?', id);
    require('./x-quotes').purgeQuote(id);
    q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'quotation', id);
    q.run('DELETE FROM quotations WHERE id=?', id);
    if (qt.rev > 0) q.run('UPDATE quotations SET is_latest=1 WHERE number=? AND rev=?', qt.number, qt.rev - 1);
  });
  audit(user, 'delete', 'quotation', id, qt.number);
}

// ---------- confirmations ----------
function recalcConfirmation(id) {
  const c = q.get('SELECT discount_pct, sales_tax FROM confirmations WHERE id=?', id);
  const sum = q.get('SELECT COALESCE(SUM(unit_price*COALESCE(quantity,0)),0) s FROM confirmation_lines WHERE confirmation_id=? AND open_qty=0 AND COALESCE(included,0)=0', id).s;
  const disc = round2(sum * num(c.discount_pct) / 100), tax = round2((sum - disc) * num(c.sales_tax, 15) / 100);
  q.run('UPDATE confirmations SET total=?, subtotal=?, discount_amount=?, tax_amount=?, grand_total=? WHERE id=?', round2(sum * (1 - num(c.discount_pct) / 100)), round2(sum), disc, tax, round2(sum - disc + tax), id);
}
function refreshQuoteConfirmedState(quotationId) {
  const qt = q.get('SELECT * FROM quotations WHERE id=?', quotationId);
  if (!qt || !['approved', 'part_confirmed', 'confirmed'].includes(qt.status)) return;
  const lines = q.all('SELECT * FROM quotation_lines WHERE quotation_id=?', quotationId);
  let any = false, all = lines.length > 0;
  for (const l of lines) {
    const got = q.get(`SELECT COALESCE(SUM(COALESCE(cl.quantity,0)),0) s, COUNT(*) n FROM confirmation_lines cl WHERE cl.quotation_line_id=?`, l.id);
    if (got.n) any = true;
    const done = got.n && (l.price_only || l.included ? true : got.s >= l.quantity);
    if (!done) all = false;
  }
  q.run('UPDATE quotations SET status=? WHERE id=?', all ? 'confirmed' : any ? 'part_confirmed' : 'approved', quotationId);
}
const CL_EXTRA = ['method', 'borehole_depth', 'test_limits', 'other_condition', 'location', 'accreditation', 'service_code', 'min_quantity'];
const confLineExtras = (src) => { const o = {}; for (const k of CL_EXTRA) if (src[k] != null && src[k] !== '') o[k] = src[k]; return o; };
function createConfirmation(user, data) {
  need(user, 'write');
  const X = require('./x-quotes');
  let cid;
  tx(() => {
    const date = data.conf_date || today();
    const common = {
      conf_date: date, po_number: data.po_number || null, contract_no: data.contract_no || null, email_ref: data.email_ref || null,
      discount_pct: num(data.discount_pct), payment_method: data.payment_method || null, remarks: data.remarks || null, contact_id: data.contact_id || null, created_by: user.username,
    };
    const ex = {};
    for (const k of X.CONF_EXTRA) if (k in data) ex[k] = data[k];
    X.cleanConfExtras(ex);
    if (!ex.conf_ref) ex.conf_ref = common.po_number || common.contract_no || common.email_ref || data.receipt_no || null;
    if (ex.sales_tax != null && (ex.sales_tax < 0 || ex.sales_tax > 100)) throw bad('Sales tax must be between 0 and 100');
    if (data.kind === 'direct') {
      if (!data.project_id) throw bad('Select a project');
      must(q.get('SELECT id FROM projects WHERE id=?', data.project_id), 'Project');
      if (!data.authorization) throw bad('Direct confirmation needs an authorization (e.g. Cash payment)');
      if (!Array.isArray(data.lines) || !data.lines.length) throw bad('Add at least one service line');
      const cat = X.categoryRow(data.category_name || data.category);
      const ci = data.contact_id && !('attn_to' in ex) ? X.contactInfo(data.contact_id, data.project_id) : {};
      cid = insertRow('confirmations', {
        ...common, ...ex, conf_source: ex.conf_source || 'Authorization', category: cat.department || 'Geophysical', category_name: cat.name, attn_to: ex.attn_to ?? ci.attn_to ?? null, attn_pos: ex.attn_pos ?? ci.attn_pos ?? null,
        to_address: ex.to_address ?? ci.to_address ?? X.contactInfo(null, data.project_id).to_address,
        number: number(cat.conf_abbr, date, 5), kind: 'direct', project_id: data.project_id, subject: data.subject || null, authorization: data.authorization, receipt_no: data.receipt_no || null,
      });
      for (const [i, l] of normaliseLines(data.lines).entries()) {
        if (!l.quantity) throw bad('Direct confirmation lines need a quantity');
        insertRow('confirmation_lines', { confirmation_id: cid, quotation_line_id: null, service_id: l.service_id, service_group: l.service_group, description: l.description, unit: l.unit, unit_price: l.unit_price, quantity: l.quantity, open_qty: 0, included: l.included, sort: i, ...confLineExtras(l) });
      }
    } else {
      const qt = getQuote(data.quotation_id);
      if (!['approved', 'part_confirmed'].includes(qt.status)) throw bad('Only an approved quotation can be confirmed' + (qt.status === 'confirmed' ? ' (it is already fully confirmed)' : ''));
      const sel = Array.isArray(data.lines) && data.lines.length ? data.lines : q.all('SELECT id quotation_line_id, quantity FROM quotation_lines WHERE quotation_id=?', qt.id);
      if (!sel.length) throw bad('Select at least one line to confirm');
      const cat = X.categoryRow(qt.category);
      cid = insertRow('confirmations', {
        ...common, ...ex, conf_source: ex.conf_source || 'Confirmed Quote', category: cat.department || 'Geophysical', category_name: cat.name,
        terms: ex.terms ?? qt.terms, currency: ex.currency ?? qt.currency ?? 'SAR', sales_tax: ex.sales_tax ?? num(qt.vat_pct, 15), duration_days: ex.duration_days ?? qt.validity_days ?? 60,
        to_address: ex.to_address ?? qt.to_address, attn_to: ex.attn_to ?? qt.attn_to, attn_pos: ex.attn_pos ?? qt.attn_pos,
        number: number(cat.conf_abbr, date, 5), kind: 'quotation', quotation_id: qt.id, project_id: qt.project_id, subject: qt.subject, discount_pct: data.discount_pct != null ? num(data.discount_pct) : num(qt.discount_pct), payment_method: data.payment_method || qt.payment_method, contact_id: data.contact_id || qt.contact_id,
      });
      for (const [i, s] of sel.entries()) {
        const ql = must(q.get('SELECT * FROM quotation_lines WHERE id=? AND quotation_id=?', s.quotation_line_id, qt.id), 'Quotation line');
        const qty = s.quantity === '' || s.quantity == null ? ql.quantity : num(s.quantity);
        if (qty < 0) throw bad('Quantity cannot be negative');
        insertRow('confirmation_lines', { confirmation_id: cid, quotation_line_id: ql.id, service_id: ql.service_id, service_group: ql.service_group, description: ql.description, unit: ql.unit, unit_price: ql.unit_price, quantity: ql.price_only && !qty ? null : qty, open_qty: bool(ql.price_only && !qty), included: ql.included, sort: i, ...confLineExtras(ql) });
      }
      refreshQuoteConfirmedState(qt.id);
      X.logAct('quotation', qt.id, 'confirmed', user, `Confirmation created${ex.conf_ref ? ' (ref ' + ex.conf_ref + ')' : ''}`);
    }
    recalcConfirmation(cid);
    X.logAct('confirmation', cid, 'created', user, ex.conf_ref ? 'Reference: ' + ex.conf_ref : null);
  });
  audit(user, 'create', 'confirmation', cid, '');
  return cid;
}
function updateConfirmation(user, id, data) {
  need(user, 'write');
  const X = require('./x-quotes');
  const c = must(q.get('SELECT * FROM confirmations WHERE id=?', id), 'Confirmation');
  if (c.status === 'approved') throw bad('Cancel the approval before editing this confirmation');
  const h = {};
  for (const f of ['conf_date', 'po_number', 'contract_no', 'email_ref', 'discount_pct', 'payment_method', 'authorization', 'receipt_no', 'remarks', 'contact_id', 'subject', ...X.CONF_EXTRA]) if (f in data) h[f] = data[f] === '' ? null : data[f];
  delete h.conf_source; if (c.kind === 'direct' && data.conf_source) h.conf_source = data.conf_source;
  X.cleanConfExtras(h);
  if (h.sales_tax != null && (h.sales_tax < 0 || h.sales_tax > 100)) throw bad('Sales tax must be between 0 and 100');
  if ('discount_pct' in h && (num(h.discount_pct) < 0 || num(h.discount_pct) > 100)) throw bad('Discount must be between 0 and 100');
  if (c.kind === 'direct' && 'authorization' in h && !h.authorization) throw bad('Direct confirmation needs an authorization (e.g. Cash payment)');
  h.updated_by = user.username; h.updated_at = nowTs();
  tx(() => {
    updateRow('confirmations', id, h);
    if (Array.isArray(data.lines)) {
      let order = 0;
      for (const l of data.lines) {
        if (!l.id) {
          if (l.remove) continue;
          const [nl] = normaliseLines([l]);
          if (!nl.quantity && !l.price_only) throw bad(`"${nl.description}": enter a quantity`);
          insertRow('confirmation_lines', { confirmation_id: id, quotation_line_id: null, service_id: nl.service_id, service_group: nl.service_group, description: nl.description, unit: nl.unit, unit_price: nl.unit_price, quantity: l.price_only && !nl.quantity ? null : nl.quantity, open_qty: bool(l.price_only && !nl.quantity), included: nl.included, sort: 1000 + order++, ...confLineExtras(nl) });
          continue;
        }
        const cl = must(q.get('SELECT * FROM confirmation_lines WHERE id=? AND confirmation_id=?', l.id, id), 'Confirmation line');
        if (l.remove) {
          if (q.get('SELECT 1 FROM order_items WHERE confirmation_line_id=?', cl.id)) throw bad(`Line "${cl.description}" is already used in an order and cannot be removed`);
          q.run('DELETE FROM confirmation_lines WHERE id=?', cl.id); continue;
        }
        const qty = l.quantity === '' || l.quantity == null ? null : num(l.quantity);
        const used = q.get('SELECT COALESCE(SUM(quantity),0) s FROM order_items WHERE confirmation_line_id=?', cl.id).s;
        if (qty != null && qty < used) throw bad(`Line "${cl.description}" already has ${used} registered in orders`);
        const ex = confLineExtras(l);
        const sets = ['quantity=?', 'unit_price=COALESCE(?,unit_price)', 'open_qty=?', ...Object.keys(ex).map((k) => k + '=?')];
        q.run(`UPDATE confirmation_lines SET ${sets.join(', ')} WHERE id=?`, qty, l.unit_price != null && l.unit_price !== '' ? num(l.unit_price) : null, bool(qty == null), ...Object.values(ex), cl.id);
      }
    }
    recalcConfirmation(id);
    if (c.quotation_id) refreshQuoteConfirmedState(c.quotation_id);
    X.logAct('confirmation', id, 'edited', user, null);
  });
  audit(user, 'update', 'confirmation', id, c.number);
}
function confirmationAction(user, id, action, payload = {}) {
  const X = require('./x-quotes');
  const c = must(q.get('SELECT * FROM confirmations WHERE id=?', id), 'Confirmation');
  const note = String((payload && (payload.comment || payload.reason)) || '').trim() || null;
  if (action === 'approve') {
    need(user, 'approve_confirmation');
    if (c.status === 'approved') throw bad('Already approved');
    if (c.created_by === user.username && user.role !== 'admin') throw bad('Contract review must be done by a second person: someone other than the user who entered this confirmation');
    if (!q.get('SELECT 1 FROM confirmation_lines WHERE confirmation_id=?', id)) throw bad('A confirmation without lines cannot be approved');
    if (c.kind === 'quotation' && !c.po_number && !c.contract_no && !c.email_ref && !c.conf_ref) throw bad('Contract review: record the PO number, contract number or confirming email reference first');
    updateRow('confirmations', id, { status: 'approved', approved_by: user.username, approved_at: nowTs(), cancel_note: null });
  } else if (action === 'unapprove') {
    need(user, 'approve_confirmation');
    if (c.status !== 'approved') throw bad('This confirmation is not approved');
    if (q.get('SELECT 1 FROM order_items oi JOIN confirmation_lines cl ON cl.id=oi.confirmation_line_id WHERE cl.confirmation_id=?', id)) throw bad('Orders already use this confirmation, so approval cannot be cancelled');
    updateRow('confirmations', id, { status: 'draft', approved_by: null, approved_at: null, cancelled_by: user.username, cancelled_at: nowTs(), cancel_note: note });
  } else throw bad('Unknown action');
  X.logAct('confirmation', id, action === 'approve' ? 'approved' : 'approval-cancelled', user, note);
  audit(user, action, 'confirmation', id, c.number);
}
function deleteConfirmation(user, id) {
  need(user, 'delete');
  const c = must(q.get('SELECT * FROM confirmations WHERE id=?', id), 'Confirmation');
  if (c.status === 'approved') throw bad('Cancel the approval before deleting');
  if (q.get('SELECT 1 FROM order_items oi JOIN confirmation_lines cl ON cl.id=oi.confirmation_line_id WHERE cl.confirmation_id=?', id)) throw bad('Orders already use this confirmation');
  tx(() => {
    q.run('DELETE FROM confirmation_lines WHERE confirmation_id=?', id);
    q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'confirmation', id);
    q.run("DELETE FROM quote_activity WHERE entity='confirmation' AND entity_id=?", id);
    q.run('DELETE FROM confirmations WHERE id=?', id);
    if (c.quotation_id) { refreshQuoteConfirmedState(c.quotation_id); require('./x-quotes').logAct('quotation', c.quotation_id, 'confirmation-deleted', user, c.number); }
  });
  audit(user, 'delete', 'confirmation', id, c.number);
}

// ---------- orders & activities ----------
const remainingQty = (clId, exceptItem) => {
  const cl = q.get('SELECT quantity, open_qty FROM confirmation_lines WHERE id=?', clId);
  if (!cl || cl.open_qty || cl.quantity == null) return Infinity;
  const used = q.get('SELECT COALESCE(SUM(quantity),0) s FROM order_items WHERE confirmation_line_id=? AND id IS NOT ?', clId, exceptItem || null).s;
  return round2(cl.quantity - used);
};
function createOrder(user, data) {
  need(user, 'write');
  if (!data.project_id) throw bad('Select a project');
  must(q.get('SELECT id FROM projects WHERE id=?', data.project_id), 'Project');
  const proj = q.get('SELECT c.restrict_orders FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', data.project_id);
  if (proj.restrict_orders) throw bad('This customer is restricted from new orders');
  require('./x-frontoffice').assertProjectOpen(data.project_id);
  const date = data.order_date || today();
  const X = require('./x-orders');
  X.checkCategory(data.category);
  const id = tx(() => {
    const nid = insertRow('orders', { number: number('ALP-O', date, 5), category: data.category || 'Geophysical Testing', order_date: date, project_id: data.project_id, remarks: data.remarks || null, created_by: user.username });
    X.saveOrderExtras(user, nid, data, true);
    return nid;
  });
  audit(user, 'create', 'order', id, '');
  return id;
}
function updateOrder(user, id, data) {
  need(user, 'write');
  must(q.get('SELECT id FROM orders WHERE id=?', id), 'Order');
  if ('remarks' in data) updateRow('orders', id, { remarks: data.remarks === '' ? null : data.remarks ?? null });
  require('./x-orders').saveOrderExtras(user, id, data, false);
  audit(user, 'update', 'order', id, '');
}
function deleteOrder(user, id) {
  need(user, 'delete');
  must(q.get('SELECT id FROM orders WHERE id=?', id), 'Order');
  if (q.get('SELECT 1 FROM order_items WHERE order_id=?', id)) throw bad('Remove all services from this order first');
  require('./x-orders').cleanupOrder(id);
  q.run('DELETE FROM orders WHERE id=?', id);
  q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'order', id);
  audit(user, 'delete', 'order', id, '');
}
function addOrderItems(user, orderId, items) {
  need(user, 'write');
  const order = must(q.get('SELECT * FROM orders WHERE id=?', orderId), 'Order');
  require('./x-frontoffice').assertProjectOpen(order.project_id);
  if (!Array.isArray(items) || !items.length) throw bad('Select at least one service');
  const ids = [];
  tx(() => {
    for (const it of items) {
      const cl = must(q.get('SELECT cl.*, c.status cstatus, c.project_id FROM confirmation_lines cl JOIN confirmations c ON c.id=cl.confirmation_id WHERE cl.id=?', it.confirmation_line_id), 'Confirmation line');
      if (cl.project_id !== order.project_id) throw bad('That service belongs to a different project');
      if (cl.cstatus !== 'approved') throw bad('The confirmation must be approved (contract review) before work is registered');
      const qty = num(it.quantity);
      if (qty < 0) throw bad('Quantity cannot be negative');
      const rem = remainingQty(cl.id);
      if (qty > rem) throw bad(`"${cl.description}": only ${rem} ${cl.unit || ''} remaining in the confirmation`);
      if (it.sched_start && it.sched_end && it.sched_end < it.sched_start) throw bad('Scheduled end cannot be before scheduled start');
      ids.push(insertRow('order_items', {
        order_id: orderId, confirmation_line_id: cl.id, service_id: cl.service_id, service_group: cl.service_group, description: cl.description, unit: cl.unit, unit_price: cl.unit_price,
        confirmed_qty: cl.quantity, quantity: qty, sched_start: it.sched_start || null, sched_end: it.sched_end || null, expected_report: it.expected_report || null,
        performed_by: it.performed_by || null, report_no: number('ALP-R', order.order_date, 5),
        ...require('./x-orders').newItemDefaults(cl, it),
      }));
    }
  });
  audit(user, 'add-items', 'order', orderId, `${ids.length} service(s)`);
  return ids;
}
const getItem = (id) => must(q.get('SELECT * FROM order_items WHERE id=?', id), 'Activity');
function updateOrderItem(user, id, data) {
  need(user, 'write');
  const it = getItem(id);
  if (it.invoiced) throw bad('This activity is already on a bill of quantity. Remove it from the invoice first.');
  const f = {};
  for (const k of ['description', 'quantity', 'actual_qty', 'sched_start', 'sched_end', 'expected_report', 'performed_by', 'actual_start', 'actual_end', 'notes', ...require('./x-orders').ITEM_EXTRA]) if (k in data) f[k] = data[k] === '' ? null : data[k];
  require('./x-orders').cleanItemExtras(f);
  if ('quantity' in f) {
    f.quantity = num(f.quantity);
    if (f.quantity < 0) throw bad('Quantity cannot be negative');
    const rem = remainingQty(it.confirmation_line_id, id);
    if (f.quantity > rem) throw bad(`Cannot exceed the confirmed quantity: only ${rem} ${it.unit || ''} remaining`);
  }
  if ('actual_qty' in f && f.actual_qty != null) { f.actual_qty = num(f.actual_qty); if (f.actual_qty < 0) throw bad('Actual quantity cannot be negative'); }
  const m = { ...it, ...f };
  if (m.sched_start && m.sched_end && m.sched_end < m.sched_start) throw bad('Scheduled end cannot be before scheduled start');
  if (m.actual_start && m.actual_end && m.actual_end < m.actual_start) throw bad('Actual completion cannot be before actual start');
  if (m.actual_end) {
    if (!m.actual_start) throw bad('Enter the actual start date before the completion date');
    if (!m.performed_by) throw bad('Choose who performed the work');
    if (m.actual_qty == null) f.actual_qty = m.quantity; // default to registered quantity
    if (!(num(f.actual_qty ?? m.actual_qty) > 0)) throw bad('Enter the actual completed quantity (it feeds the invoice)');
    if (!it.actual_end && require('./db').getSetting('require_equipment', '0') === '1' && m.service_group !== 'SUP' && !q.get('SELECT 1 FROM activity_equipment WHERE item_id=?', id)) throw bad('Company policy: assign the equipment used (Equipment tab) before completing this activity');
  }
  if (!m.actual_end && q.get('SELECT 1 FROM reports WHERE item_id=?', id)) throw bad('A report exists for this activity. Delete the report before clearing the completion date.');
  updateRow('order_items', id, f);
  audit(user, 'update', 'activity', id, it.report_no);
}
function bulkSetDates(user, itemIds, data) {
  tx(() => { for (const id of itemIds) updateOrderItem(user, id, data); });
}
function deleteOrderItem(user, id) {
  need(user, 'delete');
  const it = getItem(id);
  if (it.invoiced) throw bad('This activity is on a bill of quantity');
  if (q.get('SELECT 1 FROM reports WHERE item_id=?', id)) throw bad('Delete the report for this activity first');
  q.run('DELETE FROM order_items WHERE id=?', id);
  q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'activity', id);
  audit(user, 'delete', 'activity', id, it.report_no);
}

// ---------- reports ----------
const getReport = (id) => must(q.get('SELECT * FROM reports WHERE id=?', id), 'Report');
const REPORT_EXTRA = ['pass_fail', 'report_kind', 'hide_header', 'hide_signatory', 'cycle_used'];
const reportEvent = (id, action, user, note) => q.run('INSERT INTO report_events(report_id,action,username,note) VALUES(?,?,?,?)', id, action, user ? user.username : 'system', note || null);
function cleanReportExtras(data, f) {
  for (const k of REPORT_EXTRA) if (k in data) f[k] = data[k] === '' ? null : data[k];
  if ('pass_fail' in f && f.pass_fail != null && !['Pass', 'Fail', 'N/A'].includes(f.pass_fail)) throw bad('Pass/Fail must be Pass, Fail or N/A');
  if ('report_kind' in f && f.report_kind != null && !['written', 'pdf', 'word', 'excel', 'other'].includes(f.report_kind)) throw bad('Unknown report kind');
  for (const k of ['hide_header', 'hide_signatory']) if (k in f) f[k] = bool(f[k]);
}
function createReport(user, itemId, data = {}) {
  need(user, 'write');
  const it = getItem(itemId);
  if (!it.actual_end) throw bad('Complete the activity first (actual start, completion date, quantity and performed-by)');
  if (q.get('SELECT 1 FROM reports WHERE item_id=?', itemId)) throw bad('A report already exists for this activity');
  const order = q.get('SELECT * FROM orders WHERE id=?', it.order_id);
  const extra = {}; cleanReportExtras(data, extra);
  const id = insertRow('reports', {
    item_id: itemId, order_id: it.order_id, project_id: order.project_id, number: it.report_no, title: data.title || it.report_title || it.description, report_date: data.report_date || it.report_date_set || today(),
    summary: data.summary || null, token: crypto.randomBytes(12).toString('hex'), created_by: user.username, reported_by: user.full_name || user.username, ...extra,
  });
  reportEvent(id, 'create', user);
  audit(user, 'create', 'report', id, it.report_no);
  return id;
}
function updateReport(user, id, data) {
  need(user, 'write');
  const r = getReport(id);
  if (!['created', 'declined'].includes(r.status)) throw bad('Only a draft or declined report can be edited');
  const f = {};
  for (const k of ['title', 'report_date', 'summary']) if (k in data) f[k] = data[k] === '' ? null : data[k];
  cleanReportExtras(data, f);
  updateRow('reports', id, f);
  audit(user, 'update', 'report', id, r.number);
}
function reportAction(user, id, action, payload = {}) {
  const r = getReport(id);
  const ts = nowTs();
  const set = (o) => updateRow('reports', id, o);
  let note = null;
  switch (action) {
    case 'submit': {
      need(user, 'write');
      if (!['created'].includes(r.status)) throw bad('Only a draft report can be submitted');
      if (!r.report_date) throw bad('Enter the report date first');
      const hasFile = q.get("SELECT 1 FROM files WHERE entity='report' AND entity_id=?", id);
      if (!hasFile && !String(r.summary || '').trim()) throw bad('Attach the combined report file (PDF/Word) or write the report summary before submitting');
      set({ status: 'submitted', submitted_by: user.username, submitted_at: ts, decline_reason: null, declined_by: null });
      break;
    }
    case 'check': {
      need(user, 'check_report');
      if (r.status !== 'submitted') throw bad('This report is not waiting for checking');
      set({ status: 'checked', checked_by: user.username, checked_at: ts });
      break;
    }
    case 'approve': {
      need(user, 'approve_report');
      if (r.status !== 'checked') throw bad('This report is not waiting for final approval (it must be checked first)');
      set({ status: 'approved', approved_by: user.username, approved_at: ts });
      break;
    }
    case 'decline': {
      if (!['submitted', 'checked'].includes(r.status)) throw bad('Only a submitted or checked report can be declined');
      need(user, r.status === 'submitted' ? 'check_report' : 'approve_report');
      if (!String(payload.reason || '').trim()) throw bad('Please give a reason so the author knows what to fix');
      note = payload.reason.trim();
      set({ status: payload.auto_reopen ? 'created' : 'declined', decline_reason: note, declined_by: user.username, ...(payload.auto_reopen ? { checked_by: null, checked_at: null, approved_by: null, approved_at: null, submitted_by: null, submitted_at: null } : {}) });
      q.run("INSERT INTO comments(entity,entity_id,body,author) VALUES('report',?,?,?)", id, `Declined: ${note}`, user.username);
      break;
    }
    case 'passfail': {
      if (!(require('./auth').can(user, 'write') || require('./auth').can(user, 'check_report'))) need(user, 'check_report');
      if (r.status === 'approved') throw bad('The report is approved, so the result can no longer be changed');
      const v = payload.pass_fail === '' ? null : payload.pass_fail;
      if (v != null && !['Pass', 'Fail', 'N/A'].includes(v)) throw bad('Pass/Fail must be Pass, Fail or N/A');
      set({ pass_fail: v });
      note = v || 'cleared';
      break;
    }
    case 'reopen': {
      need(user, 'write');
      if (r.status !== 'declined') throw bad('Only a declined report can be reopened');
      set({ status: 'created', checked_by: null, checked_at: null, approved_by: null, approved_at: null, submitted_by: null, submitted_at: null });
      break;
    }
    case 'unapprove': {
      need(user, 'approve_report');
      if (r.status !== 'approved') throw bad('This report is not approved');
      if (r.delivered) throw bad('This report has already been delivered');
      set({ status: 'created', checked_by: null, checked_at: null, approved_by: null, approved_at: null, submitted_by: null, submitted_at: null });
      break;
    }
    default: throw bad('Unknown action');
  }
  reportEvent(id, action, user, note);
  audit(user, action, 'report', id, r.number);
  return getReport(id);
}
function deleteReport(user, id) {
  need(user, 'delete');
  const r = getReport(id);
  if (!['created', 'declined'].includes(r.status)) throw bad('Only a draft or declined report can be deleted');
  tx(() => { q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'report', id); q.run('DELETE FROM report_events WHERE report_id=?', id); q.run('DELETE FROM reports WHERE id=?', id); });
  audit(user, 'delete', 'report', id, r.number);
}

// ---------- invoices / bill of quantity ----------
function recalcInvoice(id) {
  const inv = q.get('SELECT discount_pct, vat_pct, vat_type, retention_pct, advance, dp_percent, dp_value FROM invoices WHERE id=?', id);
  const sub = q.get('SELECT COALESCE(SUM(line_total),0) s FROM invoice_lines WHERE invoice_id=?', id).s;
  const disc = round2(sub * num(inv.discount_pct) / 100);
  const rate = ['Export', 'Exempt'].includes(inv.vat_type) ? 0 : num(inv.vat_pct);
  const tax = round2((sub - disc) * rate / 100);
  const total = round2(sub - disc + tax);
  const ret = round2((sub - disc) * num(inv.retention_pct) / 100);
  const dp = inv.advance ? (num(inv.dp_value) > 0 ? round2(num(inv.dp_value)) : round2(total * num(inv.dp_percent) / 100)) : 0;
  q.run('UPDATE invoices SET subtotal=?, discount_amount=?, tax_amount=?, total=?, retention_amount=?, dp_amount=?, net_due=? WHERE id=?', round2(sub), disc, tax, total, ret, dp, inv.advance && dp > 0 ? dp : round2(total - ret), id);
}
const getInvoice = (id) => must(q.get('SELECT * FROM invoices WHERE id=?', id), 'Invoice');
function createInvoice(user, data) {
  need(user, 'write_invoice');
  if (!data.project_id) throw bad('Select a project');
  const proj = must(q.get('SELECT p.*, c.terms, c.discount FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', data.project_id), 'Project');
  const date = data.inv_date || today();
  const X = require('./x-finance');
  const dept = X.departmentFor(data.dept_abbr || data.department);
  const ext = X.invoiceExtras(data);
  const terms = data.terms || proj.terms || 'Immediate';
  const id = tx(() => {
    const nid = insertRow('invoices', {
      number: number(dept ? dept.abbr : 'ALP-I', date, 5), inv_date: date, due_date: data.due_date || require('./domain2').dueDate(date, terms), project_id: data.project_id, contact_id: data.contact_id || null, discount_pct: data.discount_pct != null && data.discount_pct !== '' ? num(data.discount_pct) : num(proj.discount),
      vat_pct: data.vat_pct != null && data.vat_pct !== '' ? num(data.vat_pct) : 15, payment_method: data.payment_method || 'Bank transfer', terms, remarks: data.remarks || null, created_by: user.username,
      ...(dept ? { department: dept.name, dept_abbr: dept.abbr } : {}), ...ext,
    });
    recalcInvoice(nid);
    return nid;
  });
  audit(user, 'create', 'invoice', id, '');
  return id;
}
function updateInvoice(user, id, data) {
  need(user, 'write_invoice');
  const inv = getInvoice(id);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be edited');
  const f = {};
  for (const k of ['inv_date', 'contact_id', 'discount_pct', 'vat_pct', 'payment_method', 'terms', 'remarks']) if (k in data) f[k] = data[k] === '' ? null : data[k];
  const ext = require('./x-finance').invoiceExtras(data, true);
  tx(() => {
    updateRow('invoices', id, { ...f, ...ext });
    updateRow('invoices', id, { due_date: data.due_date && /^\d{4}-\d{2}-\d{2}$/.test(data.due_date) ? data.due_date : require('./domain2').dueDate(f.inv_date || inv.inv_date, f.terms || inv.terms) });
    recalcInvoice(id);
  });
  audit(user, 'update', 'invoice', id, inv.number);
}
function updateInvoiceLine(user, invoiceId, lineId, data) {
  need(user, 'write_invoice');
  const inv = getInvoice(invoiceId);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be edited');
  const l = must(q.get('SELECT * FROM invoice_lines WHERE id=? AND invoice_id=?', lineId, invoiceId), 'Invoice line');
  const qty = 'quantity' in data ? num(data.quantity, NaN) : l.quantity, price = 'unit_price' in data ? num(data.unit_price, NaN) : l.unit_price;
  if (!Number.isFinite(qty) || qty < 0) throw bad('Quantity must be zero or more');
  if (!Number.isFinite(price) || price < 0) throw bad('Unit price must be zero or more');
  const desc = 'description' in data ? String(data.description || '').trim() : l.description;
  if (!desc) throw bad('Description is required');
  tx(() => { updateRow('invoice_lines', lineId, { description: desc.slice(0, 500), unit: 'unit' in data ? (data.unit || null) : l.unit, quantity: qty, unit_price: price, line_total: round2(qty * price), remarks: 'remarks' in data ? (String(data.remarks || '').slice(0, 500) || null) : l.remarks }); recalcInvoice(invoiceId); });
  audit(user, 'edit-line', 'invoice', invoiceId, desc.slice(0, 60));
}
function addManualInvoiceLine(user, invoiceId, data) {
  need(user, 'write_invoice');
  const inv = getInvoice(invoiceId);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be edited');
  const desc = String(data.description || '').trim();
  if (!desc) throw bad('Description is required');
  const qty = num(data.quantity, 1), price = num(data.unit_price, NaN);
  if (!(qty > 0)) throw bad('Quantity must be greater than zero');
  if (!Number.isFinite(price) || price < 0) throw bad('Enter the unit price');
  let id;
  tx(() => { id = insertRow('invoice_lines', { invoice_id: invoiceId, order_item_id: null, description: desc.slice(0, 500), unit: data.unit || 'lump sum', quantity: qty, unit_price: price, line_total: round2(qty * price), remarks: String(data.remarks || '').slice(0, 500) || null, source: 'manual' }); recalcInvoice(invoiceId); });
  audit(user, 'add-line', 'invoice', invoiceId, desc.slice(0, 60));
  return id;
}
function clearInvoiceLines(user, invoiceId) {
  need(user, 'write_invoice');
  const inv = getInvoice(invoiceId);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be edited');
  tx(() => { q.run('UPDATE order_items SET invoiced=0 WHERE id IN (SELECT order_item_id FROM invoice_lines WHERE invoice_id=?)', invoiceId); q.run('DELETE FROM invoice_lines WHERE invoice_id=?', invoiceId); recalcInvoice(invoiceId); });
  audit(user, 'clear-lines', 'invoice', invoiceId, inv.number);
}
function invoiceCandidates(invoiceId, includeIncomplete) {
  const inv = getInvoice(invoiceId);
  return q.all(`SELECT oi.*, o.number order_number, r.report_date, r.status report_status, COALESCE(oi.actual_qty, oi.quantity) bill_qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
    LEFT JOIN reports r ON r.item_id=oi.id WHERE o.project_id=? AND oi.invoiced=0 AND oi.quantity > 0 ${includeIncomplete ? '' : 'AND oi.actual_end IS NOT NULL'} ORDER BY o.number, oi.id`, inv.project_id);
}
function addInvoiceItems(user, invoiceId, itemIds) {
  need(user, 'write_invoice');
  const inv = getInvoice(invoiceId);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be edited');
  if (!Array.isArray(itemIds) || !itemIds.length) throw bad('Select at least one activity');
  tx(() => {
    for (const id of itemIds) {
      const it = q.get('SELECT oi.*, o.project_id FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.id=?', id);
      must(it, 'Activity');
      if (it.project_id !== inv.project_id) throw bad('An activity belongs to a different project');
      if (it.invoiced) throw bad(`${it.report_no} is already invoiced`);
      const qty = num(it.actual_qty ?? it.quantity);
      insertRow('invoice_lines', { invoice_id: invoiceId, order_item_id: it.id, description: it.description, unit: it.unit, quantity: qty, unit_price: it.unit_price, line_total: round2(qty * num(it.unit_price)) });
      q.run('UPDATE order_items SET invoiced=1 WHERE id=?', it.id);
    }
    recalcInvoice(invoiceId);
  });
  audit(user, 'add-lines', 'invoice', invoiceId, `${itemIds.length} line(s)`);
}
function removeInvoiceLine(user, invoiceId, lineId) {
  need(user, 'write_invoice');
  const inv = getInvoice(invoiceId);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be edited');
  const l = must(q.get('SELECT * FROM invoice_lines WHERE id=? AND invoice_id=?', lineId, invoiceId), 'Invoice line');
  tx(() => { q.run('UPDATE order_items SET invoiced=0 WHERE id=?', l.order_item_id); q.run('DELETE FROM invoice_lines WHERE id=?', lineId); recalcInvoice(invoiceId); });
}
function invoiceAction(user, id, action) {
  const inv = getInvoice(id);
  if (action === 'approve') {
    need(user, 'approve_invoice');
    if (inv.status !== 'draft') throw bad('Already approved');
    if (!q.get('SELECT 1 FROM invoice_lines WHERE invoice_id=?', id)) throw bad('A bill of quantity without lines cannot be approved');
    updateRow('invoices', id, { status: 'approved', approved_by: user.username, approved_at: nowTs(), date_accounted: today() });
  } else if (action === 'unapprove') {
    need(user, 'approve_invoice');
    if (inv.status !== 'approved') throw bad('Not approved');
    if (inv.tax_invoice) throw bad('A tax invoice has been issued from this bill of quantity');
    if (q.get('SELECT 1 FROM payments WHERE invoice_id=?', id)) throw bad('Payments are recorded against this bill of quantity');
    if (inv.erp_transferred_at) throw bad('This invoice was transferred to the ERP. Clear the ERP transfer first.');
    updateRow('invoices', id, { status: 'draft', approved_by: null, approved_at: null, date_accounted: null });
  } else if (action === 'tax') {
    need(user, 'tax_invoice');
    if (inv.status !== 'approved') throw bad('Approve the bill of quantity first');
    if (inv.tax_invoice) throw bad('A tax invoice was already generated');
    const c = q.get('SELECT c.* FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', inv.project_id);
    if (!c.tax_no) throw bad('Customer TRN No does not exist. Enter the customer tax registration number (and enable "Has identity") on the customer record first.');
    if (!c.has_identity) throw bad('Enable "Has identity" on the customer before issuing a tax invoice');
    updateRow('invoices', id, { tax_invoice: 1, tax_invoice_no: number('ALP-TX', inv.inv_date, 6), tax_invoice_at: nowTs() });
  } else throw bad('Unknown action');
  audit(user, action, 'invoice', id, inv.number);
}
function deleteInvoice(user, id) {
  need(user, 'write_invoice');
  const inv = getInvoice(id);
  if (inv.status !== 'draft') throw bad('Only a draft bill of quantity can be deleted');
  tx(() => {
    q.run('UPDATE order_items SET invoiced=0 WHERE id IN (SELECT order_item_id FROM invoice_lines WHERE invoice_id=?)', id);
    q.run('DELETE FROM invoice_lines WHERE invoice_id=?', id);
    require('./x-finance').purgeFiles('invoice', id);
    q.run('DELETE FROM invoices WHERE id=?', id);
  });
  audit(user, 'delete', 'invoice', id, inv.number);
}

// ---------- deliveries ----------
const getDelivery = (id) => must(q.get('SELECT * FROM deliveries WHERE id=?', id), 'Delivery');
function createDelivery(user, data) {
  need(user, 'write');
  if (!data.project_id) throw bad('Select a project');
  must(q.get('SELECT id FROM projects WHERE id=?', data.project_id), 'Project');
  const proj = q.get('SELECT c.restrict_deliveries FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', data.project_id);
  if (proj.restrict_deliveries) throw bad('Deliveries are restricted for this customer (check the account)');
  const date = data.delivery_date || today();
  const dept = require('./x-finance').departmentFor(data.dept_abbr || data.department);
  const id = insertRow('deliveries', {
    number: number('ALP-D', date, 5), delivery_date: date, project_id: data.project_id, contact_id: data.contact_id || null, delivered_by: data.delivered_by || null, received_by: data.received_by || null,
    method: data.method || 'Email', date_received: data.date_received || null, remarks: data.remarks || null, created_by: user.username,
    ...(dept ? { department: dept.name } : {}), ...require('./x-finance').deliveryExtras(data),
  });
  audit(user, 'create', 'delivery', id, '');
  return id;
}
function updateDelivery(user, id, data) {
  need(user, 'write');
  const d = getDelivery(id);
  if (d.status === 'approved') throw bad('Cancel the approval before editing this delivery');
  const f = {};
  for (const k of ['delivery_date', 'contact_id', 'delivered_by', 'received_by', 'method', 'date_received', 'remarks']) if (k in data) f[k] = data[k] === '' ? null : data[k];
  if ('department' in data || 'dept_abbr' in data) { const dept = require('./x-finance').departmentFor(data.dept_abbr || data.department); if (dept) f.department = dept.name; }
  updateRow('deliveries', id, { ...f, ...require('./x-finance').deliveryExtras(data) });
  audit(user, 'update', 'delivery', id, d.number);
}
function deliveryCandidates(deliveryId) {
  const d = getDelivery(deliveryId);
  return q.all(`SELECT r.id, r.number, r.title, r.report_date, o.number order_number FROM reports r JOIN orders o ON o.id=r.order_id WHERE r.project_id=? AND r.status='approved' AND r.delivered=0 ORDER BY r.id`, d.project_id);
}
function addDeliveryReports(user, deliveryId, reportIds) {
  need(user, 'write');
  const d = getDelivery(deliveryId);
  if (d.status === 'approved') throw bad('Cancel the approval before editing this delivery');
  if (!Array.isArray(reportIds) || !reportIds.length) throw bad('Select at least one report');
  tx(() => {
    for (const rid of reportIds) {
      const r = getReport(rid);
      if (r.project_id !== d.project_id) throw bad('A report belongs to a different project');
      if (r.status !== 'approved') throw bad(`${r.number} is not approved yet and cannot be delivered`);
      if (r.delivered) throw bad(`${r.number} was already delivered`);
      insertRow('delivery_lines', { delivery_id: deliveryId, report_id: rid });
      q.run('UPDATE reports SET delivered=1 WHERE id=?', rid);
    }
    q.run('UPDATE deliveries SET pdf_created=0, status=? WHERE id=?', 'draft', deliveryId);
  });
}
function removeDeliveryLine(user, deliveryId, lineId) {
  need(user, 'write');
  const d = getDelivery(deliveryId);
  if (d.status === 'approved') throw bad('Cancel the approval before editing this delivery');
  const l = must(q.get('SELECT * FROM delivery_lines WHERE id=? AND delivery_id=?', lineId, deliveryId), 'Delivery line');
  tx(() => { q.run('UPDATE reports SET delivered=0 WHERE id=?', l.report_id); q.run('DELETE FROM delivery_lines WHERE id=?', lineId); q.run('UPDATE deliveries SET pdf_created=0 WHERE id=?', deliveryId); });
}
function deliveryAction(user, id, action) {
  const d = getDelivery(id);
  if (action === 'pdf') {
    need(user, 'write');
    if (!q.get('SELECT 1 FROM delivery_lines WHERE delivery_id=?', id)) throw bad('No reports on this delivery yet. Add the reports being delivered first.');
    if (!d.received_by) throw bad('Enter who the reports are delivered to (received by)');
    updateRow('deliveries', id, { pdf_created: 1 });
    require('./x-finance').createReceiptPdf(user, id);
  } else if (action === 'approve') {
    need(user, 'approve_delivery');
    if (!d.pdf_created) throw bad('Create the delivery receipt PDF first');
    if (d.status === 'approved') throw bad('Already approved');
    const signed = q.get("SELECT 1 x FROM files WHERE entity='delivery' AND entity_id=? AND category='Signed copy'", id);
    updateRow('deliveries', id, { status: 'approved', approved_by: user.username, approved_at: nowTs(), signed_received_at: signed ? nowTs() : null, signed_received_by: signed ? user.username : null, date_received: d.date_received || today() });
  } else if (action === 'unapprove') {
    need(user, 'approve_delivery');
    if (d.status !== 'approved') throw bad('Not approved');
    updateRow('deliveries', id, { status: 'draft', approved_by: null, approved_at: null, signed_received_at: null, signed_received_by: null });
  } else throw bad('Unknown action');
  audit(user, action, 'delivery', id, d.number);
}
function deleteDelivery(user, id) {
  need(user, 'delete');
  const d = getDelivery(id);
  if (d.status === 'approved') throw bad('Cancel the approval before deleting');
  tx(() => {
    q.run('UPDATE reports SET delivered=0 WHERE id IN (SELECT report_id FROM delivery_lines WHERE delivery_id=?)', id);
    q.run('DELETE FROM delivery_lines WHERE delivery_id=?', id);
    require('./x-finance').purgeFiles('delivery', id);
    q.run('DELETE FROM deliveries WHERE id=?', id);
  });
  audit(user, 'delete', 'delivery', id, d.number);
}

module.exports = {
  today, nowTs, num, round2, bad, must, insertRow, updateRow,
  saveCustomer, deleteCustomer, saveContact, saveProject, deleteProject, saveEmployee, saveService, saveEquipment, saveVehicle, deleteGeneric,
  saveQuotation, quoteAction, reviseQuotation, copyQuotation, deleteQuotation, recalcQuote,
  createConfirmation, updateConfirmation, confirmationAction, deleteConfirmation,
  createOrder, updateOrder, deleteOrder, addOrderItems, updateOrderItem, bulkSetDates, deleteOrderItem, remainingQty,
  createReport, updateReport, reportAction, deleteReport,
  createInvoice, updateInvoice, updateInvoiceLine, addManualInvoiceLine, clearInvoiceLines, invoiceCandidates, addInvoiceItems, removeInvoiceLine, invoiceAction, deleteInvoice, recalcInvoice,
  createDelivery, updateDelivery, deliveryCandidates, addDeliveryReports, removeDeliveryLine, deliveryAction, deleteDelivery,
};
