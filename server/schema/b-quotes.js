'use strict';
// Area B (quotations and confirmations): additive columns and tables. Idempotent.
module.exports = ({ db, addCol }) => {
  const Q = (c, d) => addCol('quotations', c, d);
  for (const c of ['legacy_no', 'legacy_date', 'to_address', 'attn_to', 'attn_pos', 'quote_file', 'file_status', 'add_remarks', 'scope', 'site_clearance', 'accessibility', 'start_of_work',
    'expected_start', 'expected_completion', 'work_schedule', 'header_tpl', 'header_text', 'footer_tpl', 'footer_text', 'inquiry_source', 'competitors', 'lost_reason', 'decision_date', 'market_outcome', 'market_notes', 'declined_at', 'project_details']) Q(c, 'TEXT');
  Q('use_alt_form', 'INTEGER DEFAULT 0'); Q('requires_noc', 'INTEGER DEFAULT 0'); Q('quote_file_id', 'INTEGER'); Q('expected_value', 'REAL'); Q('win_probability', 'REAL'); Q('updated_by', 'TEXT'); Q('updated_at', 'TEXT');

  const L = (c, d) => addCol('quotation_lines', c, d);
  for (const c of ['accreditation', 'borehole_depth', 'location', 'test_limits']) L(c, 'TEXT');
  L('accounted', 'INTEGER DEFAULT 1'); L('use_min', 'INTEGER DEFAULT 0'); L('min_unit_price', 'REAL'); L('min_quantity', 'REAL'); L('no_group', 'INTEGER DEFAULT 0'); L('service_code', 'TEXT');

  const C = (c, d) => addCol('confirmations', c, d);
  for (const c of ['conf_source', 'conf_ref', 'ref_date', 'receipt_date', 'sample_desc', 'to_address', 'terms', 'category_name', 'project_details', 'cancel_note', 'cancelled_by', 'cancelled_at', 'attn_to', 'attn_pos']) C(c, 'TEXT');
  C('currency', "TEXT DEFAULT 'SAR'"); C('sales_tax', 'REAL DEFAULT 15'); C('duration_days', 'INTEGER DEFAULT 60'); C('use_exact', 'INTEGER DEFAULT 1'); C('show_depth', 'INTEGER DEFAULT 0');
  C('show_methods', 'INTEGER DEFAULT 1'); C('show_prices', 'INTEGER DEFAULT 1'); C('subtotal', 'REAL DEFAULT 0'); C('discount_amount', 'REAL DEFAULT 0'); C('tax_amount', 'REAL DEFAULT 0'); C('grand_total', 'REAL DEFAULT 0');
  C('updated_by', 'TEXT'); C('updated_at', 'TEXT');

  const CL = (c, d) => addCol('confirmation_lines', c, d);
  for (const c of ['method', 'borehole_depth', 'test_limits', 'other_condition', 'location', 'accreditation', 'service_code']) CL(c, 'TEXT');
  CL('min_quantity', 'REAL'); CL('included', 'INTEGER DEFAULT 0'); CL('sort', 'INTEGER DEFAULT 0');

  db.exec(`
CREATE TABLE IF NOT EXISTS quote_categories(
  id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, abbr TEXT NOT NULL, conf_abbr TEXT NOT NULL, department TEXT, active INTEGER NOT NULL DEFAULT 1, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS quote_activity(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL DEFAULT 'quotation', entity_id INTEGER NOT NULL, action TEXT NOT NULL, actor TEXT, comment TEXT, ts TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_quote_activity ON quote_activity(entity, entity_id);
CREATE TABLE IF NOT EXISTS quote_contacts(
  id INTEGER PRIMARY KEY, quotation_id INTEGER NOT NULL, contact_id INTEGER, name TEXT NOT NULL, email TEXT, mobile TEXT, role TEXT, publish INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_quote_contacts ON quote_contacts(quotation_id);
`);
  const cat = db.prepare('INSERT OR IGNORE INTO quote_categories(name, abbr, conf_abbr, department, sort) VALUES(?,?,?,?,?)');
  cat.run('Proposal for Geophysical', 'ALP-Q', 'ALP-CF', 'Geophysical', 1);
  cat.run('Proposal for Geotechnical', 'ALP-G-Q', 'ALP-G-CF', 'Geotechnical', 2);
  cat.run('Proposal for Materials Testing', 'ALP-MT-Q', 'ALP-MT-CF', 'Materials Testing', 3);
};
