'use strict';
// Activity screens (incomplete / complete activities) and dashboards: a few extra activity columns and the authority-upload log.
// Columns are only added when no other area already provides an equivalent one (x-activities.js resolves the real columns at run time).
module.exports = ({ db, addCol, colsOf }) => {
  const has = (t, names) => names.some((n) => colsOf(t).includes(n));
  if (!has('order_items', ['rfi_wir', 'rfi', 'wir', 'rfi_no'])) addCol('order_items', 'rfi_wir', 'TEXT');
  if (!has('order_items', ['structure_location', 'structure'])) addCol('order_items', 'structure_location', 'TEXT');
  if (!has('orders', ['order_location', 'lab_location'])) addCol('orders', 'order_location', 'TEXT');
  if (!has('reports', ['pass_fail', 'pass_fail_result'])) addCol('reports', 'pass_fail', 'TEXT');
  addCol('reports', 'auth_status', 'TEXT');
  addCol('reports', 'auth_uploaded_at', 'TEXT');
  addCol('reports', 'auth_uploaded_by', 'TEXT');
  addCol('reports', 'auth_ref', 'TEXT');
  db.exec(`CREATE TABLE IF NOT EXISTS authority_uploads(
    id INTEGER PRIMARY KEY, batch TEXT NOT NULL, report_id INTEGER NOT NULL, authority TEXT, status TEXT NOT NULL DEFAULT 'submitted', ref TEXT, notes TEXT,
    uploaded_by TEXT, uploaded_at TEXT NOT NULL DEFAULT (datetime('now')), completed_by TEXT, completed_at TEXT);
  CREATE INDEX IF NOT EXISTS ix_authup_report ON authority_uploads(report_id);`);
};
