'use strict';
// Finance & deliveries (area C2): invoice header/financial fields, ERP stub refs, departments, send log, delivery signed-copy tracking. Idempotent.
module.exports = ({ db, addCol }) => {
  db.exec(`
CREATE TABLE IF NOT EXISTS invoice_departments(id INTEGER PRIMARY KEY, abbr TEXT UNIQUE NOT NULL, name TEXT NOT NULL, sort INTEGER DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS doc_sends(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, channel TEXT NOT NULL, to_addr TEXT, subject TEXT, note TEXT, sent_by TEXT, sent_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_doc_sends ON doc_sends(entity, entity_id);
`);
  const dep = db.prepare('INSERT OR IGNORE INTO invoice_departments(abbr,name,sort) VALUES(?,?,?)');
  [['ADMI', 'Administration', 1], ['FINI', 'Finance', 2], ['GEO-MAT-I', 'GEO-MAT', 3], ['GPH-I', 'Geophysical', 4], ['GEO-I', 'Geotechnical', 5], ['MAT-I', 'Materials Testing', 6]].forEach((r) => dep.run(...r));

  for (const [c, d] of [
    ['proforma_date', 'TEXT'], ['delivery_date', 'TEXT'], ['custom_ref', 'TEXT'], ['invoice_period', 'TEXT'], ['monthly_invoice', 'INTEGER DEFAULT 0'], ['advance', 'INTEGER DEFAULT 0'],
    ['acct_mgr', 'INTEGER'], ['analytic_tag', 'TEXT'], ['to_recipients', 'TEXT'], ['attn_to', 'TEXT'], ['attn_pos', 'TEXT'],
    ['dp_doc_date', 'TEXT'], ['dp_post_date', 'TEXT'], ['dp_value_date', 'TEXT'], ['dp_percent', 'REAL DEFAULT 0'], ['dp_description', 'TEXT'], ['dp_value', 'REAL DEFAULT 0'], ['dp_amount', 'REAL DEFAULT 0'],
    ['vat_type', "TEXT DEFAULT 'Local'"], ['vat_profile', 'TEXT'], ['retention_pct', 'REAL DEFAULT 0'], ['retention_amount', 'REAL DEFAULT 0'], ['net_due', 'REAL'], ['currency', "TEXT DEFAULT 'SAR'"],
    ['erp_order', 'TEXT'], ['erp_downpay', 'TEXT'], ['erp_proforma', 'TEXT'], ['erp_invoice', 'TEXT'], ['erp_transferred_at', 'TEXT'], ['erp_transferred_by', 'TEXT'],
    ['date_accounted', 'TEXT'], ['dept_abbr', 'TEXT'], ['customer_po', 'TEXT'], ['contract_no', 'TEXT'], ['batch_no', 'TEXT'],
    ['bank_details', 'TEXT'], ['payment_instructions', 'TEXT'], ['internal_notes', 'TEXT'], ['last_sent_at', 'TEXT'], ['last_sent_via', 'TEXT'],
  ]) addCol('invoices', c, d);
  addCol('invoice_lines', 'remarks', 'TEXT');
  addCol('invoice_lines', 'source', "TEXT DEFAULT 'activity'");
  for (const [c, d] of [
    ['tracking_ref', 'TEXT'], ['sent_at', 'TEXT'], ['sent_via', 'TEXT'], ['sent_to', 'TEXT'], ['signed_received_at', 'TEXT'], ['signed_received_by', 'TEXT'],
    ['signed_required', 'INTEGER DEFAULT 1'], ['signed_due', 'TEXT'], ['receipt_file_id', 'INTEGER'], ['receipt_created_at', 'TEXT'], ['receipt_created_by', 'TEXT'], ['delivery_notes', 'TEXT'],
  ]) addCol('deliveries', c, d);
};
