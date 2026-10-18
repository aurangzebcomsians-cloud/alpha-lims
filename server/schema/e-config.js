'use strict';
// Area E (configuration, equipment, fleet): additive columns and tables. Idempotent.
module.exports = ({ db, addCol, colsOf }) => {
  // ---- employees ----
  for (const [c, d] of [['middle_name', 'TEXT'], ['arabic_name', 'TEXT'], ['full_name', 'TEXT'], ['job_title', 'TEXT'], ['mobile', 'TEXT'], ['business_unit', 'TEXT'], ['identification2', 'TEXT'],
    ['is_office', 'INTEGER DEFAULT 0'], ['is_lab', 'INTEGER DEFAULT 0'], ['is_site', 'INTEGER DEFAULT 0'], ['is_driver', 'INTEGER DEFAULT 0'], ['is_driller', 'INTEGER DEFAULT 0'],
    ['start_date', 'TEXT'], ['end_date', 'TEXT'], ['vacation_days', 'REAL'], ['vacation_taken', 'REAL'], ['visa_title', 'TEXT'], ['nationality', 'TEXT'], ['birth_date', 'TEXT'], ['gender', 'TEXT'],
    ['id_no', 'TEXT'], ['id_expiry', 'TEXT'], ['passport_no', 'TEXT'], ['passport_expiry', 'TEXT'], ['emergency_name', 'TEXT'], ['emergency_phone', 'TEXT'], ['emergency_relation', 'TEXT'],
    ['address', 'TEXT'], ['notes', 'TEXT'], ['photo', 'TEXT']]) addCol('employees', c, d);

  // ---- equipment ----
  for (const [c, d] of [['legacy_id', 'TEXT'], ['eq_type', 'TEXT'], ['make', 'TEXT'], ['size', 'TEXT'], ['is_master', 'INTEGER DEFAULT 0'], ['tolerance_basis', 'TEXT'], ['tolerance', 'TEXT'],
    ['range_capacity', 'TEXT'], ['range_unit', 'TEXT'], ['resolution', 'TEXT'], ['resolution_unit', 'TEXT'], ['traceability', 'TEXT'], ['display_type', 'TEXT'], ['project_id', 'INTEGER'],
    ['uncertainty', 'REAL'], ['uncertainty_unit', 'TEXT'], ['purchase_note', 'TEXT'], ['retired_date', 'TEXT'],
    ['cal_procedure_no', 'TEXT'], ['has_next_cal', 'INTEGER'], ['cal_sched_mode', 'TEXT'], ['cal_sched_day', 'INTEGER'], ['cal_sched_month', 'INTEGER'], ['cal_sched_every', 'INTEGER'], ['cal_sched_once', 'TEXT'], ['cal_occurrence', 'TEXT'],
    ['cal_external', 'INTEGER'], ['cal_provider', 'TEXT'], ['cal_internal_by', 'TEXT'],
    ['has_next_maint', 'INTEGER'], ['maint_sched_mode', 'TEXT'], ['maint_sched_day', 'INTEGER'], ['maint_sched_month', 'INTEGER'], ['maint_sched_every', 'INTEGER'], ['maint_sched_once', 'TEXT'], ['maint_occurrence', 'TEXT'], ['maint_status', 'TEXT'], ['maint_procedure', 'TEXT']]) addCol('equipment', c, d);
  for (const [c, d] of [['cert_date', 'TEXT'], ['report_no', 'TEXT'], ['report_date', 'TEXT'], ['ncr_no', 'TEXT'], ['ncr_date', 'TEXT']]) addCol('equipment_events', c, d);

  // ---- services ----
  for (const [c, d] of [['element', 'INTEGER DEFAULT 0'], ['sub_location', 'TEXT'], ['activity_type', 'TEXT'], ['date_added', 'TEXT'], ['sampling_method', 'TEXT'], ['init_prep_method', 'TEXT'], ['dispose_immediately', 'INTEGER DEFAULT 0'],
    ['sample_prep_method', 'TEXT'], ['test_discovery', 'TEXT'], ['spec_code', "TEXT DEFAULT 'N/A'"], ['parameters_editable', 'INTEGER DEFAULT 0'], ['test_parameters', 'TEXT'], ['pass_fail_required', 'INTEGER DEFAULT 0'],
    ['enable_result_set', 'INTEGER DEFAULT 0'], ['template_name', 'TEXT'], ['report_designation', 'TEXT'], ['report_title', 'TEXT'], ['file_template', 'TEXT'], ['builtin_template', 'TEXT'], ['use_uncertainty', 'INTEGER DEFAULT 0'],
    ['prep_days', 'INTEGER DEFAULT 0'], ['test_days', 'INTEGER DEFAULT 0'], ['report_days', 'INTEGER DEFAULT 0'], ['show_in_price_list', 'INTEGER DEFAULT 1'], ['visible_to_customer', 'INTEGER DEFAULT 1'], ['conducted_by_others', 'INTEGER DEFAULT 0'],
    ['plugin_type', 'TEXT'], ['plugin_name', 'TEXT'], ['plugin_file', 'TEXT'], ['arabic_description', 'TEXT'], ['notes', 'TEXT'], ['uncertainty', 'REAL'], ['uncertainty_unit', 'TEXT'], ['notes_internal', 'TEXT'], ['standard_ref', 'TEXT'], ['accredited', 'INTEGER DEFAULT 0']]) addCol('services', c, d);

  // ---- vehicles ----
  for (const [c, d] of [['name_ar', 'TEXT'], ['vtype_ar', 'TEXT'], ['plate_ar', 'TEXT'], ['odometer_unit', "TEXT DEFAULT 'Kilometer'"], ['is_external', 'INTEGER DEFAULT 0'], ['custom_no', 'TEXT'], ['chassis_no', 'TEXT'], ['engine_no', 'TEXT'],
    ['engine_capacity', 'TEXT'], ['gear', 'TEXT'], ['tyres', 'TEXT'], ['fuel_brand', 'TEXT'], ['service_started', 'TEXT'], ['service_ended', 'TEXT'], ['department', "TEXT DEFAULT 'Geophysical'"], ['insurance_fees', 'REAL'],
    ['rent_period', 'TEXT'], ['rent_details', 'TEXT'], ['photo', 'TEXT'], ['next_service_km', 'REAL'], ['last_service_date', 'TEXT']]) addCol('vehicles', c, d);

  db.exec(`
CREATE TABLE IF NOT EXISTS uncertainties(
  id INTEGER PRIMARY KEY, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, value REAL, unit TEXT, on_date TEXT, note TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS ix_unc ON uncertainties(entity, entity_id);
CREATE TABLE IF NOT EXISTS service_params(
  id INTEGER PRIMARY KEY, service_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'Parameter', name TEXT NOT NULL, unit TEXT, spec_min REAL, spec_max REAL, default_value TEXT, required INTEGER DEFAULT 0, sort INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_sp ON service_params(service_id);
CREATE TABLE IF NOT EXISTS service_equipment(service_id INTEGER NOT NULL, equipment_id INTEGER NOT NULL, PRIMARY KEY(service_id, equipment_id));
CREATE TABLE IF NOT EXISTS service_staff(service_id INTEGER NOT NULL, employee_id INTEGER NOT NULL, PRIMARY KEY(service_id, employee_id));
CREATE TABLE IF NOT EXISTS vehicle_drivers(vehicle_id INTEGER NOT NULL, employee_id INTEGER NOT NULL, PRIMARY KEY(vehicle_id, employee_id));`);

  // ---- masters (configuration registers) ----
  for (const [c, d] of [['abbreviation', 'TEXT'], ['symbol', 'TEXT'], ['rate_date', 'TEXT'], ['manager_id', 'INTEGER'], ['business_unit', 'TEXT'], ['department', 'TEXT'], ['phone2', 'TEXT'], ['tax_no', 'TEXT'], ['version', 'TEXT'], ['language', 'TEXT'], ['effective_date', 'TEXT'], ['parent', 'TEXT'], ['decimals', 'INTEGER']]) addCol('masters', c, d);
  // ---- users: link to employee, phone ----
  addCol('users', 'phone', 'TEXT');
};
