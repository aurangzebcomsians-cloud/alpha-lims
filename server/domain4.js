'use strict';
// Field (in-situ) test calculators, mail-campaign audiences and master-data schemas.
const { q } = require('./db');
const D = require('./domain');

const { bad, round2 } = D;
const n = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

const FIELD_TEST_KINDS = {
  sand_cone: {
    label: 'In-situ density · Sand cone method', unit: '% compaction', hasSchedule: false,
    params: [
      { key: 'layer', label: 'Layer / lift', type: 'text' }, { key: 'depth_mm', label: 'Test depth (mm)', type: 'number' },
      { key: 'soil_mass_g', label: 'Mass of soil removed (g)', type: 'number', required: true, min: 1 }, { key: 'hole_volume_cm3', label: 'Hole volume (cm³)', type: 'number', required: true, min: 1 },
      { key: 'moisture_pct', label: 'Moisture content (%)', type: 'number', required: true, min: 0, max: 100 }, { key: 'mdd_gcm3', label: 'Max dry density (g/cm³)', type: 'number', required: true, min: 0.5, max: 4 },
      { key: 'spec_pct', label: 'Required compaction (%)', type: 'number', default: 95, min: 50, max: 100 },
    ],
  },
  density_gauge: {
    label: 'In-situ density · Soil density gauge', unit: '% compaction', hasSchedule: false,
    params: [
      { key: 'layer', label: 'Layer / lift', type: 'text' }, { key: 'wet_density_gcm3', label: 'Wet density (g/cm³)', type: 'number', required: true, min: 0.5, max: 4 },
      { key: 'moisture_pct', label: 'Moisture content (%)', type: 'number', required: true, min: 0, max: 100 }, { key: 'mdd_gcm3', label: 'Max dry density (g/cm³)', type: 'number', required: true, min: 0.5, max: 4 },
      { key: 'spec_pct', label: 'Required compaction (%)', type: 'number', default: 95, min: 50, max: 100 },
    ],
  },
  nuclear_gauge: {
    label: 'In-situ density · Nuclear density gauge', unit: '% compaction', hasSchedule: true,
    params: [
      { key: 'layer', label: 'Layer / lift', type: 'text' }, { key: 'probe_depth_mm', label: 'Probe depth (mm)', type: 'number', default: 200 },
      { key: 'wet_density_gcm3', label: 'Wet density (g/cm³)', type: 'number', required: true, min: 0.5, max: 4 }, { key: 'moisture_pct', label: 'Moisture content (%)', type: 'number', required: true, min: 0, max: 100 },
      { key: 'mdd_gcm3', label: 'Max dry density (g/cm³)', type: 'number', required: true, min: 0.5, max: 4 }, { key: 'spec_pct', label: 'Required compaction (%)', type: 'number', default: 95, min: 50, max: 100 },
    ],
  },
  concrete_pour: {
    label: 'Fresh concrete pour monitoring', unit: 'mm slump', hasSchedule: false,
    params: [
      { key: 'element', label: 'Element poured', type: 'text', required: true }, { key: 'grade', label: 'Concrete grade', type: 'select', options: ['C20', 'C25', 'C30', 'C35', 'C40', 'C50'], required: true },
      { key: 'volume_m3', label: 'Volume (m³)', type: 'number', min: 0 }, { key: 'slump_mm', label: 'Slump (mm)', type: 'number', required: true, min: 0, max: 300 },
      { key: 'concrete_temp_c', label: 'Concrete temperature (°C)', type: 'number', required: true, min: 0, max: 60 }, { key: 'ambient_temp_c', label: 'Ambient temperature (°C)', type: 'number', min: -10, max: 60 },
      { key: 'supplier', label: 'Batching plant / supplier', type: 'text' }, { key: 'cubes_cast', label: 'Cubes cast', type: 'number', min: 0 },
      { key: 'slump_min', label: 'Slump min (mm)', type: 'number', default: 50 }, { key: 'slump_max', label: 'Slump max (mm)', type: 'number', default: 150 }, { key: 'temp_max', label: 'Max concrete temp (°C)', type: 'number', default: 32 },
    ],
  },
  asphalt: {
    label: 'Asphalt monitoring', unit: '% compaction', hasSchedule: false,
    params: [
      { key: 'layer', label: 'Layer', type: 'select', options: ['Base course', 'Binder course', 'Wearing course'], required: true }, { key: 'thickness_mm', label: 'Thickness (mm)', type: 'number', min: 0 },
      { key: 'mix_temp_c', label: 'Mix temperature at laydown (°C)', type: 'number', required: true, min: 50, max: 250 }, { key: 'compaction_pct', label: 'Field compaction (%)', type: 'number', required: true, min: 50, max: 110 },
      { key: 'spec_pct', label: 'Required compaction (%)', type: 'number', default: 94, min: 50, max: 100 }, { key: 'temp_min', label: 'Min laydown temp (°C)', type: 'number', default: 135 }, { key: 'temp_max', label: 'Max laydown temp (°C)', type: 'number', default: 170 },
    ],
  },
};

function computeFieldTest(kind, raw) {
  const k = FIELD_TEST_KINDS[kind];
  if (!k) throw bad('Unknown test type');
  const p = {};
  for (const f of k.params) {
    let v = raw[f.key];
    if (v === '' || v === undefined || v === null) { if (f.required) throw bad(`${f.label} is required`); if (f.default !== undefined) v = f.default; else continue; }
    if (f.type === 'number') { v = Number(v); if (!Number.isFinite(v)) throw bad(`${f.label} must be a number`); if (f.min != null && v < f.min) throw bad(`${f.label} must be at least ${f.min}`); if (f.max != null && v > f.max) throw bad(`${f.label} must be at most ${f.max}`); }
    else if (f.type === 'select') { if (!f.options.includes(v)) throw bad(`${f.label}: choose a valid option`); }
    else v = String(v).slice(0, 120);
    p[f.key] = v;
  }
  const out = { params: p, derived: {} };
  if (['sand_cone', 'density_gauge', 'nuclear_gauge'].includes(kind)) {
    const wet = kind === 'sand_cone' ? p.soil_mass_g / p.hole_volume_cm3 : p.wet_density_gcm3;
    const dry = wet / (1 + p.moisture_pct / 100);
    const comp = (dry / p.mdd_gcm3) * 100;
    out.derived = { wet_density_gcm3: round2(wet * 1000) / 1000, dry_density_gcm3: round2(dry * 1000) / 1000 };
    out.result_value = round2(comp * 10) / 10; out.result_unit = '% compaction'; out.spec_min = p.spec_pct; out.spec_max = null;
    out.flag = out.result_value >= p.spec_pct ? 'pass' : 'fail';
  } else if (kind === 'concrete_pour') {
    out.result_value = p.slump_mm; out.result_unit = 'mm slump'; out.spec_min = p.slump_min; out.spec_max = p.slump_max;
    const bad_ = p.slump_mm < p.slump_min || p.slump_mm > p.slump_max || p.concrete_temp_c > p.temp_max;
    out.flag = bad_ ? 'fail' : 'pass';
    out.derived = { temperature_ok: p.concrete_temp_c <= p.temp_max };
  } else if (kind === 'asphalt') {
    out.result_value = p.compaction_pct; out.result_unit = '% compaction'; out.spec_min = p.spec_pct; out.spec_max = null;
    out.flag = p.compaction_pct >= p.spec_pct && p.mix_temp_c >= p.temp_min && p.mix_temp_c <= p.temp_max ? 'pass' : 'fail';
    out.derived = { temperature_ok: p.mix_temp_c >= p.temp_min && p.mix_temp_c <= p.temp_max };
  }
  return out;
}

// ---------- mail campaigns (audience only: Alpha does not send email itself) ----------
function resolveAudience(aud = {}) {
  const where = ["k.email IS NOT NULL AND k.email <> ''", 'k.customer_id IS NOT NULL'], args = [];
  const list = (key, col) => { if (Array.isArray(aud[key]) && aud[key].length) { where.push(`${col} IN (${aud[key].map(() => '?').join(',')})`); args.push(...aud[key]); } };
  list('types', 'c.type'); list('countries', 'c.country'); list('cities', 'c.city');
  if (aud.potential === true) where.push('c.potential=1'); if (aud.potential === false) where.push('c.potential=0');
  if (aud.with_projects) where.push('EXISTS(SELECT 1 FROM projects p WHERE p.customer_id=c.id)');
  return q.all(`SELECT k.id contact_id, k.name contact_name, k.email, c.id customer_id, c.name customer_name, c.type, c.city FROM contacts k JOIN customers c ON c.id=k.customer_id WHERE ${where.join(' AND ')} ORDER BY c.name, k.name`, ...args);
}

// ---------- master data ----------
const FIELD_DEFS = {
  code: { label: 'Code', max: 30 }, name: { label: 'Name', required: true, max: 160 }, arabic_name: { label: 'Arabic name', max: 160 }, contact: { label: 'Contact person', max: 120 }, phone: { label: 'Phone', max: 40 },
  email: { label: 'Email', type: 'email' }, address: { label: 'Address / location', max: 300 }, city: { label: 'City', max: 80 }, country: { label: 'Country', max: 80 }, website: { label: 'Website', max: 160 },
  category: { label: 'Category' }, value: { label: 'Value', type: 'number' }, notes: { label: 'Notes', type: 'textarea', max: 1000 },
  abbreviation: { label: 'Abbreviation', max: 12 }, symbol: { label: 'Symbol', max: 8 }, rate_date: { label: 'Rate as of', type: 'date' }, manager_id: { label: 'Head of department', type: 'ref', ref: 'employees' },
  business_unit: { label: 'Business unit', max: 120 }, department: { label: 'Department', max: 120 }, tax_no: { label: 'Tax registration no.', max: 40 }, version: { label: 'Version', max: 20 }, language: { label: 'Language', max: 40 },
  effective_date: { label: 'Effective from', type: 'date' }, decimals: { label: 'Decimals', type: 'int', min: 0, max: 4 },
};
const MASTER_KINDS = {
  supplier: { label: 'Supplier', plural: 'Suppliers', fields: ['name', 'arabic_name', 'contact', 'phone', 'email', 'address', 'city', 'country', 'category', 'notes'], categories: ['Equipment', 'Consumables', 'Services', 'Transport', 'Subcontractor', 'Calibration lab'] },
  manufacturer: { label: 'Manufacturer', plural: 'Manufacturers', fields: ['name', 'country', 'website', 'contact', 'email', 'notes'] },
  material_source: { label: 'Material source', plural: 'Material sources', fields: ['name', 'category', 'address', 'city', 'contact', 'notes'], categories: ['Quarry', 'Borrow pit', 'Batching plant', 'Asphalt plant', 'Supplier', 'Stockpile'] },
  business_unit: { label: 'Business unit', plural: 'Business units', fields: ['code', 'name', 'arabic_name', 'address', 'city', 'country', 'phone', 'email', 'website', 'tax_no', 'notes'] },
  laboratory: { label: 'Laboratory / location', plural: 'Laboratories & locations', fields: ['name', 'arabic_name', 'category', 'business_unit', 'department', 'address', 'contact', 'phone', 'notes'], categories: ['Laboratory', 'Core store', 'Sample store', 'Site office', 'Calibration room'] },
  department: { label: 'Department', plural: 'Departments', fields: ['code', 'name', 'arabic_name', 'abbreviation', 'business_unit', 'manager_id', 'contact', 'notes'] },
  category: { label: 'Category', plural: 'Categories', fields: ['name', 'abbreviation', 'category', 'department', 'notes'], categories: ['Quotation', 'Order', 'Project', 'File', 'Equipment'] },
  currency: { label: 'Currency', plural: 'Currencies', fields: ['code', 'name', 'symbol', 'value', 'rate_date', 'decimals', 'notes'], codeRequired: true },
  template: { label: 'Template', plural: 'Templates', fields: ['name', 'category', 'department', 'version', 'language', 'effective_date', 'notes'], categories: ['ERT', 'GPR', 'MASW', 'SRT', 'VES', 'IP', 'EM', 'MAG', 'GRAV', 'HVSR', 'BHL', 'XHS', 'Quotation', 'Invoice', 'Delivery', 'Sample report'] },
  storage_location: { label: 'Storage location', plural: 'Storage locations', fields: ['name', 'category', 'notes'], categories: ['Rack', 'Shelf', 'Freezer', 'Cabinet', 'Core tray'] },
};

module.exports = { FIELD_TEST_KINDS, computeFieldTest, resolveAudience, FIELD_DEFS, MASTER_KINDS, n };
