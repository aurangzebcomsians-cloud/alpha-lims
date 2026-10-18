'use strict';
// Area C1 (orders, services, report lifecycle): additive columns and tables. Idempotent.
module.exports = ({ db, addCol }) => {
  const O = (c, d) => addCol('orders', c, d);
  for (const c of ['internal_no', 'project_no', 'exp_report_date', 'rfi_wir', 'project_details', 'footer', 'payment_terms', 'additional_info', 'special_requirements', 'hse_notes',
    'mobilization_start', 'mobilization_end', 'access_permits', 'permit_expiry', 'coordination_notes', 'equipment_plan', 'access_notes']) O(c, 'TEXT');
  for (const c of ['subcontractor_id', 'ref_order_id', 'field_report_id', 'customer_contact_id', 'contractor_id', 'contractor_contact_id', 'consultant_id', 'consultant_contact_id', 'owner_id', 'owner_contact_id',
    'client_id', 'client_contact_id', 'pmc_id', 'pmc_contact_id', 'confirmation_id', 'supervisor_id', 'site_contact_id']) O(c, 'INTEGER');
  O('currency', "TEXT DEFAULT 'SAR'"); O('use_confirmations', 'INTEGER DEFAULT 1'); O('show_prices', 'INTEGER DEFAULT 1'); O('sales_tax', 'REAL DEFAULT 15'); O('discount_pct', 'REAL DEFAULT 0'); O('track', 'INTEGER DEFAULT 1');
  O('updated_by', 'TEXT'); O('updated_at', 'TEXT');

  const I = (c, d) => addCol('order_items', c, d);
  for (const c of ['alt_service_id', 'location', 'sub_location', 'remarks', 'remarks2', 'remarks3', 'internal_remarks', 'report_title', 'report_date_set']) I(c, 'TEXT');
  I('depth', 'REAL'); I('lump_sum', 'INTEGER DEFAULT 0'); I('price_included', 'INTEGER DEFAULT 0'); I('reportable', 'INTEGER DEFAULT 1'); I('priority', 'INTEGER DEFAULT 500'); I('scheduled_by', 'INTEGER');

  const R = (c, d) => addCol('reports', c, d);
  R('pass_fail', 'TEXT'); R('report_kind', "TEXT DEFAULT 'written'"); R('hide_header', 'INTEGER DEFAULT 0'); R('hide_signatory', 'INTEGER DEFAULT 0'); R('cycle_used', 'TEXT'); R('reported_by', 'TEXT');

  db.exec(`
CREATE TABLE IF NOT EXISTS order_team(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, employee_id INTEGER NOT NULL, role TEXT, from_date TEXT, to_date TEXT, notes TEXT,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(order_id, employee_id));
CREATE TABLE IF NOT EXISTS order_contacts(
  id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, contact_id INTEGER NOT NULL, role TEXT, publish_reports INTEGER NOT NULL DEFAULT 1, notes TEXT,
  created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(order_id, contact_id));
CREATE TABLE IF NOT EXISTS report_events(
  id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL, action TEXT NOT NULL, username TEXT, at TEXT NOT NULL DEFAULT (datetime('now')), note TEXT);
CREATE INDEX IF NOT EXISTS ix_report_events ON report_events(report_id);
`);
};
