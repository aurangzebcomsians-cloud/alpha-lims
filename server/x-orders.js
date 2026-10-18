'use strict';
// Area C1: orders, service lines and the report lifecycle (order window tabs, packager, document viewer, approval queue).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { q, tx, audit, DATA_DIR } = require('./db');
const { HttpError, need, can } = require('./auth');
const D = require('./domain');

const { bad, must } = D;
const ISO = /^\d{4}-\d{2}-\d{2}/;
const CATEGORIES = ['Geophysical Testing', 'Geotechnical Investigation', 'Materials Testing'];
const PARTY_ROLE = { contractor_id: 'Contractor', consultant_id: 'Consultant', owner_id: 'Owner', client_id: 'Project client', pmc_id: 'PMC' };
const ORDER_TEXT = ['internal_no', 'project_no', 'exp_report_date', 'rfi_wir', 'project_details', 'footer', 'payment_terms', 'additional_info', 'special_requirements', 'hse_notes', 'mobilization_start', 'mobilization_end',
  'access_permits', 'permit_expiry', 'coordination_notes', 'equipment_plan', 'access_notes', 'currency', 'category', 'order_date'];
const ORDER_DATES = ['exp_report_date', 'mobilization_start', 'mobilization_end', 'permit_expiry', 'order_date'];
const ORDER_REFS = { subcontractor_id: 'masters', ref_order_id: 'orders', field_report_id: 'field_reports', customer_contact_id: 'contacts', contractor_id: 'customers', contractor_contact_id: 'contacts', consultant_id: 'customers', consultant_contact_id: 'contacts',
  owner_id: 'customers', owner_contact_id: 'contacts', client_id: 'customers', client_contact_id: 'contacts', pmc_id: 'customers', pmc_contact_id: 'contacts', confirmation_id: 'confirmations', supervisor_id: 'employees', site_contact_id: 'contacts' };
const ORDER_BOOL = ['use_confirmations', 'show_prices', 'track'];
const ORDER_NUM = ['sales_tax', 'discount_pct'];

// ---------- order header ----------
function checkCategory(c) { if (c && !CATEGORIES.includes(c)) throw bad('Choose one of the order categories: ' + CATEGORIES.join(', ')); }
function saveOrderExtras(user, id, data, isNew) {
  const o = must(q.get('SELECT * FROM orders WHERE id=?', id), 'Order');
  const f = {};
  for (const k of ORDER_TEXT) if (k in data) { const v = data[k]; f[k] = v === '' || v == null ? null : String(v).slice(0, 4000); }
  for (const k of ORDER_DATES) if (f[k]) { f[k] = f[k].slice(0, 10); if (!ISO.test(f[k]) || Number.isNaN(Date.parse(f[k]))) throw bad(`${k.replace(/_/g, ' ')} must be a valid date`); }
  if ('order_date' in f && !f.order_date) delete f.order_date;
  if (f.category && !CATEGORIES.includes(f.category) && f.category !== o.category) throw bad('Choose one of the order categories: ' + CATEGORIES.join(', '));
  if (!f.category) delete f.category;
  for (const [k, t] of Object.entries(ORDER_REFS)) if (k in data) {
    const v = data[k] === '' || data[k] == null ? null : Number(data[k]);
    if (v != null && !q.get(`SELECT 1 FROM ${t} WHERE id=?`, v)) throw bad(`${k.replace(/_id$/, '').replace(/_/g, ' ')}: the selected record does not exist`);
    f[k] = v;
  }
  for (const k of ORDER_BOOL) if (k in data) f[k] = data[k] ? 1 : 0;
  for (const k of ORDER_NUM) if (k in data) { const v = data[k] === '' || data[k] == null ? null : Number(data[k]); if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) throw bad(`${k === 'sales_tax' ? 'Sales tax' : 'Discount'} must be between 0 and 100`); f[k] = v; }
  if ('project_id' in data && Number(data.project_id) !== o.project_id) {
    if (!isNew && q.get('SELECT 1 FROM order_items WHERE order_id=?', id)) throw bad('This order already has services, so its project cannot be changed');
    if (!isNew) { must(q.get('SELECT id FROM projects WHERE id=?', data.project_id), 'Project'); f.project_id = Number(data.project_id); }
  }
  if (isNew) {
    // sensible defaults from the project parties and the customer
    const p = q.get('SELECT p.id, c.terms, c.discount, c.name FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', o.project_id);
    for (const [col, role] of Object.entries(PARTY_ROLE)) if (!(col in f)) { const pp = q.get('SELECT customer_id FROM project_parties WHERE project_id=? AND role=? ORDER BY id LIMIT 1', o.project_id, role); if (pp) f[col] = pp.customer_id; }
    if (!('payment_terms' in f)) f.payment_terms = p.terms || 'Immediate';
    if (!('discount_pct' in f)) f.discount_pct = Number(p.discount) || 0;
    if (!('project_details' in f)) f.project_details = q.get('SELECT name FROM projects WHERE id=?', o.project_id).name;
  }
  const m = { ...o, ...f };
  if (m.exp_report_date && m.order_date && m.exp_report_date < m.order_date) throw bad('The expected reporting date cannot be before the order date');
  if (m.mobilization_start && m.mobilization_end && m.mobilization_end < m.mobilization_start) throw bad('Mobilization end cannot be before mobilization start');
  if (m.ref_order_id && m.ref_order_id === id) throw bad('An order cannot reference itself');
  if (Object.keys(f).length) {
    f.updated_by = user.username; f.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const ks = Object.keys(f);
    q.run(`UPDATE orders SET ${ks.map((k) => k + '=?').join(',')} WHERE id=?`, ...ks.map((k) => f[k]), id);
  }
}
function cleanupOrder(id) {
  q.run('DELETE FROM order_team WHERE order_id=?', id);
  q.run('DELETE FROM order_contacts WHERE order_id=?', id);
  q.run('UPDATE boreholes SET order_id=NULL WHERE order_id=?', id);
}

// ---------- service lines ----------
const ITEM_EXTRA = ['unit', 'alt_service_id', 'depth', 'lump_sum', 'price_included', 'reportable', 'location', 'sub_location', 'remarks', 'remarks2', 'remarks3', 'internal_remarks', 'priority', 'scheduled_by', 'report_title', 'report_date_set'];
function cleanItemExtras(f) {
  for (const k of ['lump_sum', 'price_included', 'reportable']) if (k in f) f[k] = f[k] ? 1 : 0;
  if ('depth' in f && f.depth != null) { f.depth = Number(f.depth); if (!Number.isFinite(f.depth) || f.depth < 0) throw bad('Depth must be zero or more'); }
  if ('priority' in f) { f.priority = f.priority == null ? 500 : Number(f.priority); if (!Number.isInteger(f.priority) || f.priority < 0 || f.priority > 1000) throw bad('Priority must be a whole number from 0 to 1000'); }
  if ('scheduled_by' in f && f.scheduled_by != null && !q.get('SELECT 1 FROM employees WHERE id=?', f.scheduled_by)) throw bad('Choose a valid person for "scheduled by"');
  if ('report_date_set' in f && f.report_date_set != null && !ISO.test(f.report_date_set)) throw bad('Date reported must be a valid date');
  if ('unit' in f && !f.unit) delete f.unit;
  if ('report_title' in f && f.report_title != null) f.report_title = String(f.report_title).slice(0, 300);
}
function newItemDefaults(cl, it) {
  const s = cl.service_id ? q.get('SELECT code, location, generate_report FROM services WHERE id=?', cl.service_id) : null;
  const out = { reportable: s ? (s.generate_report ? 1 : 0) : 1, priority: 500 };
  if (s) { out.alt_service_id = s.code; out.location = s.location || null; out.sub_location = s.location || null; }
  if (it && it.priority != null && Number.isInteger(Number(it.priority))) out.priority = Number(it.priority);
  if (it && it.depth != null && it.depth !== '') out.depth = Number(it.depth) || null;
  if (it && it.scheduled_by) out.scheduled_by = Number(it.scheduled_by) || null;
  if (it && it.remarks) out.remarks = String(it.remarks).slice(0, 1000);
  return out;
}

// ---------- shared SQL ----------
const LABEL_SQL = `CASE r.status WHEN 'created' THEN CASE WHEN (SELECT COUNT(*) FROM files f WHERE f.entity='report' AND f.entity_id=r.id AND (f.mime='application/pdf' OR lower(f.name) LIKE '%.pdf'))>0 THEN 'PDF CREATED' ELSE 'ORIGINAL CREATED' END
  WHEN 'submitted' THEN 'PDF SUBMITTED' WHEN 'checked' THEN 'PDF CHECKED' WHEN 'approved' THEN 'PDF APPROVED' WHEN 'declined' THEN 'PDF DECLINED' END`;
const STAGE_SQL = `CASE WHEN i.invoiced=1 THEN 'invoiced' WHEN r.delivered=1 THEN 'delivered' WHEN r.status='approved' THEN 'approved' WHEN r.id IS NOT NULL THEN 'reported' WHEN i.actual_end IS NOT NULL THEN 'performed' WHEN i.sched_start IS NOT NULL THEN 'scheduled' ELSE 'registered' END`;
const LINES_SQL = `SELECT i.*, e.first_name || ' ' || e.last_name performed_by_name, sb.first_name || ' ' || sb.last_name scheduled_by_name,
    s.code service_code, s.method service_method, cf.id confirmation_id_ref, cf.number confirmation_number, cf.conf_date, cf.po_number,
    r.id report_id, r.status report_status, r.report_date, r.pass_fail, r.delivered, r.created_by report_created_by, r.checked_by, r.approved_by, ${LABEL_SQL} report_label,
    ${STAGE_SQL} stage, COALESCE(i.actual_qty, i.quantity) bill_qty, ROUND(i.quantity * i.unit_price, 2) line_total, ROUND(COALESCE(i.actual_qty, i.quantity) * i.unit_price, 2) bill_total,
    inv.number invoice_no, inv.inv_date invoiced_at, inv.status invoice_status, dv.number delivery_no, dv.delivery_date,
    (SELECT COUNT(*) FROM files f WHERE f.entity='activity' AND f.entity_id=i.id) file_count,
    (SELECT GROUP_CONCAT(eq.asset_tag, ', ') FROM activity_equipment ae JOIN equipment eq ON eq.id=ae.equipment_id WHERE ae.item_id=i.id) equipment_tags
  FROM order_items i LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN employees sb ON sb.id=i.scheduled_by LEFT JOIN services s ON s.id=i.service_id
  LEFT JOIN confirmation_lines cl ON cl.id=i.confirmation_line_id LEFT JOIN confirmations cf ON cf.id=cl.confirmation_id LEFT JOIN reports r ON r.item_id=i.id
  LEFT JOIN invoice_lines il ON il.order_item_id=i.id LEFT JOIN invoices inv ON inv.id=il.invoice_id LEFT JOIN delivery_lines dl ON dl.report_id=r.id LEFT JOIN deliveries dv ON dv.id=dl.delivery_id`;
const REPORT_SQL = `SELECT r.*, ${LABEL_SQL} status_label, o.number order_number, o.order_date, o.rfi_wir, o.category order_category, p.name project_name, p.code project_code, p.department, c.name customer_name,
    i.description item_description, i.service_group, i.service_id, i.actual_qty, i.unit, i.quantity, i.performed_by, i.actual_start, i.actual_end, s.code service_code, s.method service_method,
    (SELECT COUNT(*) FROM files f WHERE f.entity='report' AND f.entity_id=r.id) file_count,
    (SELECT GROUP_CONCAT(sm.code, ', ') FROM samples sm WHERE sm.item_id=i.id) sample_codes,
    CAST(julianday('now') - julianday(COALESCE(r.submitted_at, r.created_at)) AS INTEGER) age_days
  FROM reports r JOIN orders o ON o.id=r.order_id JOIN projects p ON p.id=r.project_id JOIN customers c ON c.id=p.customer_id JOIN order_items i ON i.id=r.item_id LEFT JOIN services s ON s.id=i.service_id`;
const actionRequired = (st) => (st === 'submitted' ? 'Checking Required' : st === 'checked' ? 'Approval Required' : st === 'declined' ? 'Declined' : null);

// ---------- helpers ----------
function pdfPages(buf) {
  const s = buf.toString('latin1');
  let max = 0; const re = /\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)/g; let m;
  while ((m = re.exec(s))) max = Math.max(max, Number(m[1]));
  const re2 = /\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages/g;
  while ((m = re2.exec(s))) max = Math.max(max, Number(m[1]));
  if (max) return max;
  const n = (s.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  return n || null;
}
const UP = () => path.join(DATA_DIR, 'uploads');
const fileInfo = (f) => {
  const out = { id: f.id, name: f.name, mime: f.mime, size: f.size, category: f.category, uploaded_by: f.uploaded_by, uploaded_at: f.uploaded_at, kind: /pdf/i.test(f.mime || '') || /\.pdf$/i.test(f.name) ? 'pdf' : /^image\//.test(f.mime || '') ? 'image' : /\.docx?$/i.test(f.name) ? 'word' : /\.xlsx?$/i.test(f.name) ? 'excel' : 'other', pages: null };
  if (out.kind === 'pdf') { try { out.pages = pdfPages(fs.readFileSync(path.join(UP(), f.stored))); } catch (_) {} }
  return out;
};
const nameOf = (username) => (username ? (q.get('SELECT full_name FROM users WHERE username=?', username) || {}).full_name || username : null);

// minimal store-only ZIP writer
const CRC = (b) => (zlib.crc32 ? zlib.crc32(b) : (() => { let c, crc = 0xffffffff; for (let n = 0; n < b.length; n++) { c = (crc ^ b[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; })());
function zip(entries) {
  const parts = [], central = []; let off = 0;
  const now = new Date(); const dtime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff, ddate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  for (const { name, data } of entries) {
    const nm = Buffer.from(name, 'utf8'), crc = CRC(data) >>> 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8); lh.writeUInt16LE(dtime, 10); lh.writeUInt16LE(ddate, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nm, data);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10); ch.writeUInt16LE(dtime, 12); ch.writeUInt16LE(ddate, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, nm);
    off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
const csvCell = (v) => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
const safeName = (s) => String(s || 'file').replace(/[\\/:*?"<>|\0]/g, '_').slice(0, 120);

// ---------- routes ----------
function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const post = (p, fn) => app.post(p, wrap((req, res) => fn(req, res)));
  const put = (p, fn) => app.put(p, wrap((req, res) => fn(req, res)));
  const body = (req) => req.body || {};
  const idp = (req) => int(req.params.id);
  const order = (id) => must(q.get('SELECT o.*, p.name project_name, p.code project_code, p.customer_id, c.name customer_name FROM orders o JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id WHERE o.id=?', id), 'Order');

  get('/api/orders-meta', () => ({ categories: CATEGORIES, cycles: ['[REPORT]: Standard (Check > Final approval)', '[REPORT]: Single-step approval', '[REPORT]: Laboratory (Technical review > Approval)'], priorities: [100, 250, 500, 750, 1000] }));

  // lookups for the order window (one call)
  get('/api/orders-lookups', (req) => {
    const pid = req.query.project_id ? int(req.query.project_id) : null;
    const proj = pid ? q.get('SELECT id, customer_id FROM projects WHERE id=?', pid) : null;
    return {
      customers: q.all('SELECT id, name, arabic_name, code FROM customers ORDER BY name'),
      contacts: q.all('SELECT id, name, job_title, customer_id, project_id, mobile, email FROM contacts ORDER BY name'),
      subcontractors: q.all("SELECT id, name FROM masters WHERE kind='supplier' AND active=1 ORDER BY name"),
      orders: q.all('SELECT id, number, project_id FROM orders ORDER BY id DESC LIMIT 400'),
      field_reports: pid ? q.all('SELECT id, number, report_date FROM field_reports WHERE project_id=? ORDER BY id DESC', pid) : [],
      confirmations: pid ? q.all("SELECT id, number, conf_date, po_number FROM confirmations WHERE project_id=? ORDER BY id DESC", pid) : [],
      project_parties: proj ? q.all('SELECT role, customer_id FROM project_parties WHERE project_id=?', pid) : [],
      project_customer_id: proj ? proj.customer_id : null,
      terms: require('./routes-data').LOOKUPS.terms,
    };
  });

  // one order with names and counters (the order window)
  get('/api/orders/:id/full', (req) => {
    const o = order(idp(req));
    const n = q.get(`SELECT (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) item_count, (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id AND i.actual_end IS NOT NULL) done_count,
      (SELECT COALESCE(SUM(i.quantity*i.unit_price),0) FROM order_items i WHERE i.order_id=o.id) value, (SELECT COUNT(*) FROM reports r WHERE r.order_id=o.id) report_count FROM orders o WHERE o.id=?`, o.id);
    return { ...o, ...n };
  });

  // services of one order for the master/detail grid
  get('/api/orders/:id/lines', (req) => { const o = order(idp(req)); return q.all(`${LINES_SQL} WHERE i.order_id=? ORDER BY i.id`, o.id); });
  get('/api/order-lines/:id', (req) => must(q.get(`${LINES_SQL} WHERE i.id=?`, idp(req)), 'Service line'));

  // "Select from confirmation" lines with the spec's columns
  get('/api/orders/:id/available2', (req) => {
    const o = order(idp(req));
    const rows = q.all(`SELECT cl.*, cf.number conf_number, cf.conf_date, cf.po_number, s.code service_code, s.method service_method,
        (SELECT COUNT(*) FROM order_items x WHERE x.confirmation_line_id=cl.id) phases,
        (SELECT COALESCE(SUM(x.quantity),0) FROM order_items x WHERE x.confirmation_line_id=cl.id) registered
      FROM confirmation_lines cl JOIN confirmations cf ON cf.id=cl.confirmation_id LEFT JOIN services s ON s.id=cl.service_id WHERE cf.project_id=? AND cf.status='approved' ORDER BY cf.id, cl.id`, o.project_id);
    return rows.map((l) => { const r = D.remainingQty(l.id); return { ...l, remaining: Number.isFinite(r) ? r : null }; });
  });

  // ---- order window tabs: team, contacts, boreholes, plan ----
  get('/api/orders/:id/team', (req) => q.all("SELECT t.*, e.first_name || ' ' || e.last_name name, e.title job_title, e.staff_type FROM order_team t JOIN employees e ON e.id=t.employee_id WHERE t.order_id=? ORDER BY t.id", order(idp(req)).id));
  put('/api/orders/:id/team', (req) => {
    need(req.user, 'write'); const o = order(idp(req)); const ms = body(req).members;
    if (!Array.isArray(ms)) throw bad('Send the list of team members');
    const seen = new Set();
    tx(() => {
      q.run('DELETE FROM order_team WHERE order_id=?', o.id);
      for (const m of ms) {
        const eid = Number(m.employee_id);
        if (!eid || !q.get('SELECT 1 FROM employees WHERE id=?', eid)) throw bad('Choose a staff member for every team row');
        if (seen.has(eid)) throw bad('A staff member is listed twice in the team');
        seen.add(eid);
        if (m.from_date && m.to_date && m.to_date < m.from_date) throw bad('A team member\'s end date is before the start date');
        q.run('INSERT INTO order_team(order_id,employee_id,role,from_date,to_date,notes,created_by) VALUES(?,?,?,?,?,?,?)', o.id, eid, m.role || null, m.from_date || null, m.to_date || null, m.notes || null, req.user.username);
      }
    });
    audit(req.user, 'update-team', 'order', o.id, `${ms.length} member(s)`);
    return { ok: true };
  });
  get('/api/orders/:id/contacts', (req) => q.all(`SELECT oc.*, k.name, k.job_title, k.mobile, k.email, c.name customer_name FROM order_contacts oc JOIN contacts k ON k.id=oc.contact_id LEFT JOIN customers c ON c.id=k.customer_id WHERE oc.order_id=? ORDER BY oc.id`, order(idp(req)).id));
  put('/api/orders/:id/contacts', (req) => {
    need(req.user, 'write'); const o = order(idp(req)); const cs = body(req).contacts;
    if (!Array.isArray(cs)) throw bad('Send the list of contacts');
    const seen = new Set();
    tx(() => {
      q.run('DELETE FROM order_contacts WHERE order_id=?', o.id);
      for (const c of cs) {
        const cid = Number(c.contact_id);
        if (!cid || !q.get('SELECT 1 FROM contacts WHERE id=?', cid)) throw bad('Choose a contact for every row');
        if (seen.has(cid)) throw bad('A contact is listed twice');
        seen.add(cid);
        q.run('INSERT INTO order_contacts(order_id,contact_id,role,publish_reports,notes,created_by) VALUES(?,?,?,?,?,?)', o.id, cid, c.role || 'Report recipient', c.publish_reports === false || c.publish_reports === 0 ? 0 : 1, c.notes || null, req.user.username);
      }
    });
    audit(req.user, 'update-contacts', 'order', o.id, `${cs.length} contact(s)`);
    return { ok: true };
  });
  get('/api/orders/:id/boreholes', (req) => {
    const o = order(idp(req));
    const sel = "SELECT b.*, e.first_name || ' ' || e.last_name driller_name, o2.number other_order FROM boreholes b LEFT JOIN employees e ON e.id=b.driller LEFT JOIN orders o2 ON o2.id=b.order_id";
    return { linked: q.all(`${sel} WHERE b.order_id=? ORDER BY COALESCE(b.start_date,'9'), b.id`, o.id), available: q.all(`${sel} WHERE b.project_id=? AND (b.order_id IS NULL OR b.order_id<>?) ORDER BY b.id`, o.project_id, o.id) };
  });
  put('/api/orders/:id/boreholes', (req) => {
    need(req.user, 'write'); const o = order(idp(req)); const b = body(req);
    tx(() => {
      for (const bid of b.link || []) { const bh = must(q.get('SELECT * FROM boreholes WHERE id=?', Number(bid)), 'Borehole'); if (bh.project_id !== o.project_id) throw bad(`${bh.code} belongs to a different project`); q.run('UPDATE boreholes SET order_id=? WHERE id=?', o.id, bh.id); }
      for (const bid of b.unlink || []) q.run('UPDATE boreholes SET order_id=NULL WHERE id=? AND order_id=?', Number(bid), o.id);
    });
    audit(req.user, 'link-boreholes', 'order', o.id, `+${(b.link || []).length} -${(b.unlink || []).length}`);
    return { ok: true };
  });
  get('/api/orders/:id/plan', (req) => {
    const o = order(idp(req));
    return { equipment: q.all(`SELECT DISTINCT eq.id, eq.asset_tag, eq.description, eq.status, eq.next_cal FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id JOIN equipment eq ON eq.id=ae.equipment_id WHERE i.order_id=? ORDER BY eq.asset_tag`, o.id),
      crew: q.all("SELECT DISTINCT e.id, e.first_name || ' ' || e.last_name name FROM order_items i JOIN employees e ON e.id=i.performed_by WHERE i.order_id=?", o.id),
      window: q.get('SELECT MIN(sched_start) first_sched, MAX(COALESCE(sched_end, sched_start)) last_sched FROM order_items WHERE order_id=?', o.id) };
  });

  // ---- report packager ----
  const packagerRows = (oid) => q.all(`SELECT r.id, r.number, r.title, r.status, ${LABEL_SQL} status_label, r.pass_fail, r.report_date, r.approved_by, r.approved_at, r.checked_by, i.description service FROM reports r JOIN order_items i ON i.id=r.item_id WHERE r.order_id=? ORDER BY r.number`, oid)
    .map((r) => ({ ...r, files: q.all("SELECT id, name, mime, size, stored FROM files WHERE entity='report' AND entity_id=? ORDER BY id", r.id).map((f) => { const x = fileInfo(f); return x; }) }));
  get('/api/orders/:id/packager', (req) => { const o = order(idp(req)); return { order: { id: o.id, number: o.number, project_name: o.project_name }, reports: packagerRows(o.id) }; });
  get('/api/orders/:id/packager.zip', (req, res) => {
    const o = order(idp(req));
    const ids = String(req.query.ids || '').split(',').map(Number).filter(Boolean);
    const rows = packagerRows(o.id).filter((r) => (ids.length ? ids.includes(r.id) : true) && r.status === 'approved');
    if (!rows.length) throw bad('Select at least one approved report. Only approved reports can be packaged.');
    const entries = []; const manifest = [['Report no.', 'Title', 'Report date', 'Pass/Fail', 'Approved by', 'Approved at', 'File']];
    for (const r of rows) {
      const fs_ = q.all("SELECT * FROM files WHERE entity='report' AND entity_id=? ORDER BY id", r.id);
      if (!fs_.length) manifest.push([r.number, r.title, r.report_date, r.pass_fail, r.approved_by, r.approved_at, '(written in Alpha: print view only)']);
      for (const f of fs_) {
        const p = path.join(UP(), f.stored);
        if (!fs.existsSync(p)) { manifest.push([r.number, r.title, r.report_date, r.pass_fail, r.approved_by, r.approved_at, `${f.name} (missing on disk)`]); continue; }
        const nm = `${r.number}/${safeName(f.name)}`; entries.push({ name: nm, data: fs.readFileSync(p) }); manifest.push([r.number, r.title, r.report_date, r.pass_fail, r.approved_by, r.approved_at, nm]);
      }
    }
    entries.unshift({ name: '_contents.csv', data: Buffer.from('﻿' + manifest.map((r) => r.map(csvCell).join(',')).join('\n')) });
    const buf = zip(entries);
    audit(req.user, 'package-reports', 'order', o.id, `${rows.length} report(s)`);
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${safeName(o.number)}-reports.zip"` });
    res.send(buf);
  });

  // ---- document viewer ----
  get('/api/reports/:id/viewer', (req) => {
    const r = must(q.get(`${REPORT_SQL} WHERE r.id=?`, idp(req)), 'Report');
    const files = q.all("SELECT * FROM files WHERE entity='report' AND entity_id=? ORDER BY id", r.id).map(fileInfo);
    const primary = files.find((f) => f.kind === 'pdf') || files.find((f) => f.kind === 'image') || files[0] || null;
    const events = q.all('SELECT * FROM report_events WHERE report_id=? ORDER BY id', r.id).map((e) => ({ ...e, full_name: nameOf(e.username) }));
    const comments = q.all("SELECT c.*, u.full_name FROM comments c LEFT JOIN users u ON u.username=c.author WHERE c.entity='report' AND c.entity_id=? ORDER BY c.id", r.id);
    return { ...r, action_required: actionRequired(r.status), files, primary, events, comments, created_by_name: nameOf(r.created_by), checked_by_name: nameOf(r.checked_by), approved_by_name: nameOf(r.approved_by),
      preview: primary && (primary.kind === 'pdf' || primary.kind === 'image') ? { kind: primary.kind, url: `/files/${primary.id}` } : { kind: 'print', url: `/print/report/${r.id}` }, pages: primary ? primary.pages : null };
  });
  // extended report register
  get('/api/reports-ext', (req) => {
    const where = ['1=1'], args = [];
    if (req.query.status) { const s = String(req.query.status).split(','); where.push(`r.status IN (${s.map(() => '?').join(',')})`); args.push(...s); }
    if (req.query.order_id) { where.push('r.order_id=?'); args.push(int(req.query.order_id)); }
    if (req.query.from) { where.push('r.report_date>=?'); args.push(String(req.query.from)); }
    if (req.query.to) { where.push('r.report_date<=?'); args.push(String(req.query.to)); }
    return q.all(`${REPORT_SQL} WHERE ${where.join(' AND ')} ORDER BY r.id DESC`, ...args).map((r) => ({ ...r, action_required: actionRequired(r.status) }));
  });
  // approval queue
  get('/api/report-approvals', (req) => {
    const st = String(req.query.status || 'submitted,checked').split(',').filter((s) => ['created', 'submitted', 'checked', 'approved', 'declined'].includes(s));
    if (!st.length) return [];
    return q.all(`${REPORT_SQL} WHERE r.status IN (${st.map(() => '?').join(',')}) ORDER BY COALESCE(r.submitted_at, r.created_at), r.id`, ...st)
      .map((r) => ({ ...r, action_required: actionRequired(r.status), department: r.department || (r.order_category === 'Materials Testing' ? 'Materials' : 'Geophysical') }));
  });
  post('/api/reports/bulk', (req) => {
    const b = body(req); const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Boolean) : [];
    if (!ids.length) throw bad('Select at least one report');
    if (!['check', 'approve', 'decline'].includes(b.action)) throw bad('Bulk actions are check, approve or decline');
    if (b.action === 'decline' && !String(b.reason || '').trim()) throw bad('Please give a reason so the authors know what to fix');
    const results = ids.map((id) => {
      try { const r = q.get('SELECT status FROM reports WHERE id=?', id); D.reportAction(req.user, id, b.action, { reason: b.reason, auto_reopen: false }); return { id, ok: true, from: r && r.status }; }
      catch (e) { return { id, ok: false, error: e.message }; }
    });
    return { results, done: results.filter((x) => x.ok).length, failed: results.filter((x) => !x.ok).length };
  });
  // attach a report in one call: create report + record kind (file is uploaded through /api/files afterwards)
  get('/api/reports/:id/history', (req) => q.all('SELECT * FROM report_events WHERE report_id=? ORDER BY id', idp(req)).map((e) => ({ ...e, full_name: nameOf(e.username) })));
}

module.exports = { mount, checkCategory, saveOrderExtras, cleanupOrder, newItemDefaults, ITEM_EXTRA, cleanItemExtras, CATEGORIES, pdfPages, nameOf, actionRequired };
