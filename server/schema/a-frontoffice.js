'use strict';
// Front office (customers, contacts, projects, file manager): additive columns and tables. Idempotent.
module.exports = ({ db, addCol }) => {
  for (const [c, d] of [['identity_type', "TEXT DEFAULT 'TIN'"], ['legacy_no2', 'TEXT'], ['account_no', 'TEXT'], ['notes', 'TEXT'], ['website', 'TEXT'], ['updated_at', 'TEXT']]) addCol('customers', c, d);
  for (const [c, d] of [['po_box', 'TEXT'], ['account_no', 'TEXT'], ['notes', 'TEXT']]) addCol('contacts', c, d);
  for (const [c, d] of [['bi_no', 'TEXT'], ['date_registered', 'TEXT'], ['is_cash', 'INTEGER DEFAULT 0'], ['cash_name', 'TEXT'], ['cash_trn', 'TEXT'], ['cash_address', 'TEXT'],
    ['distance_m', 'REAL'], ['drive_minutes', 'INTEGER'], ['distance_at', 'TEXT'], ['discount', 'REAL DEFAULT 0'], ['int_project', 'INTEGER'], ['int_pm', 'INTEGER'], ['int_account', 'TEXT'],
    ['origin_location', 'TEXT'], ['site_laboratory', 'INTEGER DEFAULT 0'], ['portal_enabled', 'INTEGER DEFAULT 0'], ['updated_at', 'TEXT']]) addCol('projects', c, d);
  addCol('files', 'locked_at', 'TEXT');
  addCol('files', 'version', 'INTEGER DEFAULT 1');
  addCol('files', 'note', 'TEXT');
  db.exec(`
CREATE TABLE IF NOT EXISTS project_unbillable(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, service_id INTEGER, description TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_pub ON project_unbillable(project_id);
CREATE TABLE IF NOT EXISTS project_specs(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, standard TEXT NOT NULL, applies_to TEXT, requirement TEXT, mandatory INTEGER DEFAULT 0, sort INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_psp ON project_specs(project_id);
CREATE TABLE IF NOT EXISTS project_templates(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, kind TEXT NOT NULL, template TEXT, language TEXT, notes TEXT);
CREATE INDEX IF NOT EXISTS ix_ptp ON project_templates(project_id);
CREATE TABLE IF NOT EXISTS project_report_rules(project_id INTEGER PRIMARY KEY, header_text TEXT, footer_text TEXT, stamp TEXT, numbering_note TEXT, language TEXT, paper TEXT,
  include_photos INTEGER DEFAULT 0, include_raw_data INTEGER DEFAULT 0, client_signature INTEGER DEFAULT 0, disclaimer TEXT, notes TEXT);
CREATE TABLE IF NOT EXISTS project_portal_accounts(id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, party TEXT, customer_id INTEGER, name TEXT NOT NULL, email TEXT, access TEXT DEFAULT 'View', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_ppa ON project_portal_accounts(project_id);
`);
};
