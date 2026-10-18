'use strict';
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

const DATA_DIR = process.env.ALPHA_DATA || path.join(__dirname, '..', 'data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'alpha.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, pass_hash TEXT NOT NULL, full_name TEXT NOT NULL,
  role TEXT NOT NULL, email TEXT, employee_id INTEGER, active INTEGER NOT NULL DEFAULT 1,
  last_login TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS seq(name TEXT PRIMARY KEY, value INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, ts TEXT NOT NULL DEFAULT (datetime('now')), username TEXT, action TEXT, entity TEXT, entity_id TEXT, detail TEXT, ip TEXT);

CREATE TABLE IF NOT EXISTS employees(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, first_name TEXT NOT NULL, last_name TEXT NOT NULL, title TEXT, email TEXT, phone TEXT,
  department TEXT DEFAULT 'Geophysical', supervisor_id INTEGER, staff_type TEXT DEFAULT 'Office', certification TEXT,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS customers(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT NOT NULL, arabic_name TEXT, legal_name TEXT, type TEXT NOT NULL DEFAULT 'Contractor',
  potential INTEGER NOT NULL DEFAULT 0, legacy_no TEXT, location TEXT, arabic_location TEXT, country TEXT, city TEXT, district TEXT,
  street TEXT, post_code TEXT, po_box TEXT, building_no TEXT, address_block TEXT, registered TEXT,
  terms TEXT DEFAULT 'Immediate', discount REAL DEFAULT 0, credit_limit REAL DEFAULT 0, vat_profile TEXT DEFAULT 'Standard 15%', is_cash INTEGER DEFAULT 0,
  has_identity INTEGER DEFAULT 0, tax_no TEXT, reg_no TEXT, restrict_deliveries INTEGER DEFAULT 0, restrict_orders INTEGER DEFAULT 0, restrict_quotations INTEGER DEFAULT 0,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS contacts(
  id INTEGER PRIMARY KEY, customer_id INTEGER, project_id INTEGER, title TEXT, name TEXT NOT NULL, job_title TEXT, mobile TEXT, email TEXT,
  landline TEXT, fax TEXT, alt_phone TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, customer_id INTEGER NOT NULL, name TEXT NOT NULL, arabic_name TEXT, customer_ref TEXT, internal_ref TEXT, pi_number TEXT,
  opportunity INTEGER NOT NULL DEFAULT 0, location TEXT, arabic_location TEXT, latitude REAL, longitude REAL, region TEXT, department TEXT DEFAULT 'Geophysical',
  stage TEXT, project_type TEXT, size TEXT, total_value REAL, expected_value REAL, expected_days INTEGER, description TEXT, major_client TEXT,
  date_started TEXT, date_completed TEXT, charity INTEGER DEFAULT 0, track_orders INTEGER DEFAULT 1, track_quotations INTEGER DEFAULT 1,
  accreditation_logo INTEGER DEFAULT 0, qr_on_reports INTEGER DEFAULT 1, monthly_billing INTEGER DEFAULT 0,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS project_parties(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, role TEXT NOT NULL, customer_id INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS files(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT DEFAULT 'General', mime TEXT, size INTEGER,
  stored TEXT NOT NULL, locked_by TEXT, uploaded_by TEXT, uploaded_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_files ON files(entity, entity_id);

CREATE TABLE IF NOT EXISTS services(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE, short_name TEXT, description TEXT NOT NULL, service_group TEXT NOT NULL, type TEXT DEFAULT 'Service',
  unit TEXT DEFAULT 'm', price REAL DEFAULT 0, department TEXT DEFAULT 'Geophysical', location TEXT DEFAULT 'In-situ', method TEXT, template_type TEXT DEFAULT 'External file',
  generate_report INTEGER DEFAULT 1, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS quotations(
  id INTEGER PRIMARY KEY, number TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, is_latest INTEGER NOT NULL DEFAULT 1, category TEXT NOT NULL DEFAULT 'Proposal for Geophysical',
  quote_date TEXT NOT NULL, project_id INTEGER NOT NULL, subject TEXT, signed_by INTEGER, contact_id INTEGER, inquiry_via TEXT DEFAULT 'Email', inquiry_ref TEXT,
  currency TEXT DEFAULT 'SAR', discount_pct REAL DEFAULT 0, vat_pct REAL DEFAULT 15, validity_days INTEGER DEFAULT 30, terms TEXT DEFAULT 'Immediate', payment_method TEXT DEFAULT 'Bank transfer',
  remarks TEXT, conditions TEXT, status TEXT NOT NULL DEFAULT 'draft', decline_reason TEXT, declined_by TEXT,
  submitted_by TEXT, submitted_at TEXT, checked_by TEXT, checked_at TEXT, approved_by TEXT, approved_at TEXT,
  subtotal REAL DEFAULT 0, discount_amount REAL DEFAULT 0, tax_amount REAL DEFAULT 0, total REAL DEFAULT 0, source_id INTEGER,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(number, rev));
CREATE TABLE IF NOT EXISTS quotation_lines(
  id INTEGER PRIMARY KEY, quotation_id INTEGER NOT NULL, sort INTEGER DEFAULT 0, service_id INTEGER, service_group TEXT, description TEXT NOT NULL, method TEXT, unit TEXT,
  unit_price REAL DEFAULT 0, quantity REAL DEFAULT 0, price_only INTEGER DEFAULT 0, included INTEGER DEFAULT 0, line_total REAL DEFAULT 0);

CREATE TABLE IF NOT EXISTS confirmations(
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, kind TEXT NOT NULL DEFAULT 'quotation', category TEXT DEFAULT 'Geophysical', conf_date TEXT NOT NULL,
  quotation_id INTEGER, project_id INTEGER NOT NULL, subject TEXT, contact_id INTEGER, po_number TEXT, contract_no TEXT, email_ref TEXT, discount_pct REAL DEFAULT 0,
  payment_method TEXT, authorization TEXT, receipt_no TEXT, remarks TEXT, status TEXT NOT NULL DEFAULT 'draft', approved_by TEXT, approved_at TEXT,
  total REAL DEFAULT 0, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS confirmation_lines(
  id INTEGER PRIMARY KEY, confirmation_id INTEGER NOT NULL, quotation_line_id INTEGER, service_id INTEGER, service_group TEXT, description TEXT NOT NULL,
  unit TEXT, unit_price REAL DEFAULT 0, quantity REAL, open_qty INTEGER DEFAULT 0);

CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, category TEXT DEFAULT 'Geophysical Testing', order_date TEXT NOT NULL, project_id INTEGER NOT NULL, remarks TEXT,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS order_items(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, confirmation_line_id INTEGER, service_id INTEGER, service_group TEXT, description TEXT NOT NULL, unit TEXT, unit_price REAL DEFAULT 0,
  confirmed_qty REAL, quantity REAL DEFAULT 0, actual_qty REAL, sched_start TEXT, sched_end TEXT, expected_report TEXT, performed_by INTEGER,
  actual_start TEXT, actual_end TEXT, report_no TEXT UNIQUE, invoiced INTEGER NOT NULL DEFAULT 0, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_oi_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS reports(
  id INTEGER PRIMARY KEY, item_id INTEGER UNIQUE NOT NULL, order_id INTEGER NOT NULL, project_id INTEGER NOT NULL, number TEXT NOT NULL, title TEXT, report_date TEXT,
  summary TEXT, status TEXT NOT NULL DEFAULT 'created', decline_reason TEXT, declined_by TEXT, token TEXT UNIQUE,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), submitted_by TEXT, submitted_at TEXT, checked_by TEXT, checked_at TEXT,
  approved_by TEXT, approved_at TEXT, delivered INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS invoices(
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, inv_date TEXT NOT NULL, department TEXT DEFAULT 'Geophysical', project_id INTEGER NOT NULL, contact_id INTEGER,
  discount_pct REAL DEFAULT 0, vat_pct REAL DEFAULT 15, payment_method TEXT DEFAULT 'Bank transfer', terms TEXT DEFAULT 'Immediate', status TEXT NOT NULL DEFAULT 'draft',
  approved_by TEXT, approved_at TEXT, tax_invoice INTEGER NOT NULL DEFAULT 0, tax_invoice_no TEXT, tax_invoice_at TEXT, remarks TEXT,
  subtotal REAL DEFAULT 0, discount_amount REAL DEFAULT 0, tax_amount REAL DEFAULT 0, total REAL DEFAULT 0, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS invoice_lines(
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL, order_item_id INTEGER UNIQUE, description TEXT, unit TEXT, quantity REAL, unit_price REAL, line_total REAL);

CREATE TABLE IF NOT EXISTS deliveries(
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, delivery_date TEXT NOT NULL, department TEXT DEFAULT 'Geophysical', project_id INTEGER NOT NULL, contact_id INTEGER,
  delivered_by INTEGER, received_by TEXT, method TEXT DEFAULT 'Email', date_received TEXT, status TEXT NOT NULL DEFAULT 'draft', pdf_created INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT, approved_at TEXT, remarks TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS delivery_lines(id INTEGER PRIMARY KEY, delivery_id INTEGER NOT NULL, report_id INTEGER UNIQUE NOT NULL);

CREATE TABLE IF NOT EXISTS equipment(
  id INTEGER PRIMARY KEY, asset_tag TEXT UNIQUE, description TEXT NOT NULL, alt_id TEXT, serial_no TEXT, model TEXT, manufacturer TEXT, department TEXT DEFAULT 'Geophysical',
  custodian INTEGER, location TEXT, status TEXT DEFAULT 'Active', supplier TEXT, purchase_date TEXT, purchase_price REAL, in_service_date TEXT, notes TEXT,
  cal_method TEXT, last_cal TEXT, cal_freq_months INTEGER DEFAULT 12, next_cal TEXT, cal_cert_no TEXT, cal_status TEXT, cal_reminder INTEGER DEFAULT 1,
  last_maint TEXT, maint_freq_months INTEGER DEFAULT 6, next_maint TEXT, maint_reminder INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS vehicles(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, grp TEXT DEFAULT 'Geophysical', vtype TEXT, manufacturer TEXT, color TEXT, year INTEGER, plate_no TEXT, license_no TEXT, license_expiry TEXT,
  insurance_company TEXT, insurance_no TEXT, insurance_expiry TEXT, driver INTEGER, odometer REAL, fuel_type TEXT, status TEXT DEFAULT 'Active', rented INTEGER DEFAULT 0, monthly_rent REAL, notes TEXT);
`);


// ---------- v2 additions (idempotent migrations) ----------
db.exec(`
CREATE TABLE IF NOT EXISTS equipment_events(
  id INTEGER PRIMARY KEY, equipment_id INTEGER NOT NULL, kind TEXT NOT NULL, event_date TEXT NOT NULL, due_date TEXT, performed_by TEXT, vendor TEXT, cert_no TEXT,
  result TEXT, cost REAL, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_eq_events ON equipment_events(equipment_id, event_date);
CREATE TABLE IF NOT EXISTS activity_equipment(
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL, equipment_id INTEGER NOT NULL, purpose TEXT, override_reason TEXT, assigned_by TEXT, assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(item_id, equipment_id));
CREATE INDEX IF NOT EXISTS ix_ae_eq ON activity_equipment(equipment_id);
CREATE TABLE IF NOT EXISTS datasets(
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL, equipment_id INTEGER, name TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'upload', format TEXT, row_count INTEGER DEFAULT 0,
  columns TEXT, stats TEXT, qc TEXT, data TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_ds_item ON datasets(item_id);
CREATE INDEX IF NOT EXISTS ix_ds_eq ON datasets(equipment_id);
CREATE TABLE IF NOT EXISTS api_keys(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, equipment_id INTEGER, active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_used TEXT, last_ip TEXT, calls INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS comments(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_comments ON comments(entity, entity_id);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL, pay_date TEXT NOT NULL, amount REAL NOT NULL, method TEXT, reference TEXT, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_pay ON payments(invoice_id);
`);
const colsOf = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
const addCol = (t, c, def) => { if (!colsOf(t).includes(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
addCol('equipment', 'methods', 'TEXT');
addCol('equipment', 'last_seen', 'TEXT');
addCol('equipment', 'conn_mode', "TEXT DEFAULT 'Manual'");
addCol('invoices', 'due_date', 'TEXT');

db.exec(`
CREATE TABLE IF NOT EXISTS samples(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, project_id INTEGER NOT NULL, order_id INTEGER, item_id INTEGER, sample_type TEXT NOT NULL, description TEXT, source_ref TEXT,
  depth_from REAL, depth_to REAL, latitude REAL, longitude REAL, collected_at TEXT, collected_by INTEGER, received_at TEXT, received_by INTEGER, condition TEXT, container TEXT,
  quantity REAL, unit TEXT, storage_location TEXT, status TEXT NOT NULL DEFAULT 'registered', priority TEXT DEFAULT 'Normal', hazard INTEGER DEFAULT 0, due_date TEXT, retention_until TEXT,
  notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_samples_project ON samples(project_id);
CREATE TABLE IF NOT EXISTS sample_tests(
  id INTEGER PRIMARY KEY, sample_id INTEGER NOT NULL, test_name TEXT NOT NULL, method TEXT, unit TEXT, spec_min REAL, spec_max REAL, equipment_id INTEGER, analyst INTEGER,
  status TEXT NOT NULL DEFAULT 'pending', result_value REAL, result_text TEXT, flag TEXT, tested_at TEXT, reviewed_by TEXT, reviewed_at TEXT, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_st_sample ON sample_tests(sample_id);
CREATE INDEX IF NOT EXISTS ix_st_eq ON sample_tests(equipment_id);
CREATE TABLE IF NOT EXISTS sample_events(
  id INTEGER PRIMARY KEY, sample_id INTEGER NOT NULL, event TEXT NOT NULL, from_loc TEXT, to_loc TEXT, person TEXT, notes TEXT, ts TEXT NOT NULL DEFAULT (datetime('now')), created_by TEXT);
CREATE INDEX IF NOT EXISTS ix_se_sample ON sample_events(sample_id);
CREATE TABLE IF NOT EXISTS ncrs(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL, description TEXT, category TEXT, severity TEXT DEFAULT 'Minor', source TEXT, status TEXT NOT NULL DEFAULT 'open',
  related_entity TEXT, related_id INTEGER, root_cause TEXT, corrective_action TEXT, preventive_action TEXT, owner INTEGER, due_date TEXT, effectiveness TEXT,
  opened_by TEXT, opened_at TEXT NOT NULL DEFAULT (datetime('now')), closed_by TEXT, closed_at TEXT);
`);
addCol('equipment', 'kind', "TEXT DEFAULT 'Field'");

db.exec(`
CREATE TABLE IF NOT EXISTS masters(
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, code TEXT, name TEXT NOT NULL, arabic_name TEXT, contact TEXT, phone TEXT, email TEXT, address TEXT, city TEXT, country TEXT, website TEXT,
  category TEXT, value REAL, notes TEXT, active INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_masters_kind ON masters(kind);
CREATE TABLE IF NOT EXISTS inquiries(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, customer_id INTEGER, project_id INTEGER, contact_id INTEGER, received_at TEXT NOT NULL, received_via TEXT, subject TEXT NOT NULL, details TEXT,
  due_date TEXT, assigned_to INTEGER, status TEXT NOT NULL DEFAULT 'new', quotation_id INTEGER, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS field_reports(
  id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, project_id INTEGER NOT NULL, order_id INTEGER, item_id INTEGER, report_date TEXT NOT NULL, shift TEXT, crew TEXT, weather TEXT, temperature REAL,
  start_time TEXT, end_time TEXT, quantity_done REAL, unit TEXT, equipment_notes TEXT, progress_notes TEXT, issues TEXT, safety_notes TEXT, status TEXT NOT NULL DEFAULT 'draft',
  author TEXT, approved_by TEXT, approved_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS tasks(
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT, related_entity TEXT, related_id INTEGER, assignee INTEGER, due_date TEXT, priority TEXT DEFAULT 'Normal', status TEXT NOT NULL DEFAULT 'todo',
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), completed_at TEXT);
CREATE TABLE IF NOT EXISTS campaigns(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, subject TEXT NOT NULL, body TEXT, audience TEXT, recipients INTEGER DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', sent_note TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS field_tests(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, project_id INTEGER NOT NULL, order_id INTEGER, test_date TEXT NOT NULL, location TEXT, status TEXT NOT NULL DEFAULT 'completed', params TEXT,
  result_value REAL, result_unit TEXT, spec_min REAL, spec_max REAL, flag TEXT, technician INTEGER, equipment_id INTEGER, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS boreholes(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, project_id INTEGER NOT NULL, order_id INTEGER, location TEXT, latitude REAL, longitude REAL, method TEXT, planned_depth REAL, drilled_depth REAL DEFAULT 0, diameter_mm REAL,
  rig TEXT, driller INTEGER, start_date TEXT, end_date TEXT, status TEXT NOT NULL DEFAULT 'planned', water_level REAL, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS design_params(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, parameter TEXT NOT NULL, value REAL, unit TEXT, source TEXT, basis TEXT, status TEXT NOT NULL DEFAULT 'draft', recommended_by TEXT, notes TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS fuel_logs(
  id INTEGER PRIMARY KEY, vehicle_id INTEGER NOT NULL, log_date TEXT NOT NULL, litres REAL NOT NULL, cost REAL, odometer REAL, station TEXT, driver INTEGER, full_tank INTEGER DEFAULT 1, notes TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS saved_reports(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, source TEXT NOT NULL, columns TEXT, filter TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS report_saves(
  id INTEGER PRIMARY KEY, report_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'settings', params TEXT, result TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS role_caps(role TEXT NOT NULL, cap TEXT NOT NULL, allowed INTEGER NOT NULL, PRIMARY KEY(role, cap));
`);

let txDepth = 0;
// re-entrant: nested calls join the outer transaction (savepoint keeps inner failures atomic)
const tx = (fn) => {
  if (txDepth > 0) {
    const sp = 'sp' + txDepth;
    db.exec('SAVEPOINT ' + sp);
    txDepth++;
    try { const r = fn(); db.exec('RELEASE ' + sp); return r; } catch (e) { db.exec('ROLLBACK TO ' + sp); db.exec('RELEASE ' + sp); throw e; } finally { txDepth--; }
  }
  db.exec('BEGIN IMMEDIATE');
  txDepth = 1;
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; } finally { txDepth = 0; }
};
const q = {
  all: (sql, ...p) => db.prepare(sql).all(...p),
  get: (sql, ...p) => db.prepare(sql).get(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};
const nextSeq = (name) => {
  q.run('INSERT INTO seq(name,value) VALUES(?,1) ON CONFLICT(name) DO UPDATE SET value=value+1', name);
  return q.get('SELECT value FROM seq WHERE name=?', name).value;
};
const pad = (n, w) => String(n).padStart(w, '0');
// e.g. number('ALP-Q', '2026-03-04', 5) -> ALP-Q-26-00001 (counter resets each year)
const number = (prefix, date, width = 5) => {
  const yy = String(date || new Date().toISOString()).slice(2, 4);
  return `${prefix}-${yy}-${pad(nextSeq(prefix + '-' + yy), width)}`;
};
const plainNumber = (prefix, width = 4) => `${prefix}-${pad(nextSeq(prefix), width)}`;
const audit = (user, action, entity, entityId, detail, ip) =>
  q.run('INSERT INTO audit(username,action,entity,entity_id,detail,ip) VALUES(?,?,?,?,?,?)', user ? user.username : 'system', action, entity, String(entityId ?? ''), detail || '', ip || '');
const getSetting = (k, d) => { const r = q.get('SELECT value FROM settings WHERE key=?', k); return r ? r.value : d; };
const setSetting = (k, v) => q.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));

// per-area additive schema files: server/schema/*.js each export ({ db, addCol, colsOf }) => void (idempotent)
const SCHEMA_DIR = path.join(__dirname, 'schema');
if (fs.existsSync(SCHEMA_DIR)) for (const f of fs.readdirSync(SCHEMA_DIR).filter((x) => x.endsWith('.js')).sort()) require(path.join(SCHEMA_DIR, f))({ db, addCol, colsOf });

module.exports = { db, q, tx, nextSeq, number, plainNumber, audit, getSetting, setSetting, DATA_DIR };
