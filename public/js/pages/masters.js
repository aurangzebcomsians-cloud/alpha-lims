// Configuration registers: business units, laboratories & locations, departments, categories, currencies, templates,
// suppliers, manufacturers, material sources, storage locations. One engine, field sets come from /api/masters-schema.
import { h, icon, get, post, put, del, toast, fail, confirmBox, fdate } from '../util.js';
import { grid } from '../grid.js';
import { modalForm } from '../form.js';
import { state, can, refreshMeta, empOptions } from '../state.js';
import { pageHead, btn, alertBox, kpiCard } from '../ui.js';
import { openFiles } from '../files.js';
import { departments, businessUnits, resetDepartments, opts } from './cfg-kit.js';

const SUBS = {
  supplier: 'Companies you buy equipment, consumables and services from.', manufacturer: 'Instrument and equipment manufacturers. They are offered when you register equipment.', material_source: 'Quarries, borrow pits, batching and asphalt plants that supply tested materials.',
  business_unit: 'Business units (legal entities / branches). Printed documents carry the unit that issued them.', laboratory: 'Laboratories, stores and site offices where samples and instruments are kept.',
  department: 'Departments own quotations, orders, reports and equipment. The abbreviation is used in document numbering (for example GPH-Q-26-00001).',
  category: 'Categories used on quotations, orders, files and projects. The abbreviation becomes the prefix of the document number.', currency: 'Currencies available on quotations. Each rate says how many Saudi riyals one unit is worth.',
  template: 'Controlled templates for reports, data sheets and documents. Attach the file with the paperclip; the version and effective date tell staff which one is current.', storage_location: 'Racks, shelves, freezers and core trays used for sample storage.',
};
const GROUPS = [['Identity', ['code', 'name', 'arabic_name', 'abbreviation', 'symbol', 'category', 'version', 'language']], ['Organisation', ['business_unit', 'department', 'manager_id']], ['Contact', ['contact', 'phone', 'email', 'website', 'address', 'city', 'country']],
  ['Rates and validity', ['value', 'rate_date', 'decimals', 'effective_date', 'tax_no']]];

export async function masters(root, args) {
  const kind = args.segs[0];
  const schema = (await get('/api/masters-schema'))[kind];
  if (!schema) return root.append(alertBox('err', 'Unknown register'));
  const [rows0, depts, bus] = await Promise.all([get('/api/masters/' + kind), departments(), businessUnits()]);
  let rows = rows0;
  const canEdit = can(schema.config ? 'config' : 'write');
  const label = schema.label.toLowerCase();
  const section = (k) => (GROUPS.find(([, ks]) => ks.includes(k)) || ['Details'])[0];
  const mkFields = (row) => {
    const out = []; let last = null;
    const gi = (k) => { const i = GROUPS.findIndex(([, ks]) => ks.includes(k)); return i < 0 ? 99 : i; };
    const ordered = [...schema.fields].sort((a, b) => gi(a.key) - gi(b.key));
    const hasGroups = new Set(schema.fields.map((f) => section(f.key))).size > 1;
    for (const f of (hasGroups ? ordered : schema.fields)) {
      const sec = section(f.key);
      if (hasGroups && f.key !== 'notes' && sec !== last) { out.push({ type: 'section', label: sec }); last = sec; }
      const base = { key: f.key, label: f.label, required: !!f.required, span: f.key === 'notes' || f.key === 'address' ? 6 : f.key === 'name' ? 4 : 2 };
      if (f.key === 'notes') out.push({ type: 'section', label: 'Notes' });
      if (f.key === 'manager_id') out.push({ ...base, type: 'combo', options: empOptions(false) });
      else if (f.key === 'business_unit') out.push({ ...base, type: 'select', options: opts(bus, row && row.business_unit) });
      else if (f.key === 'department') out.push({ ...base, type: 'select', options: opts(depts, row && row.department) });
      else if (f.key === 'abbreviation') out.push({ ...base, hint: kind === 'department' ? 'Letters used in document numbers, e.g. GPH' : kind === 'category' ? 'Document prefix, e.g. GPH-Q for geophysical quotations' : null, maxlength: 12, onChange: (v, api) => { const u = String(v).toUpperCase().replace(/\s+/g, ''); if (u !== v) api.ctl.abbreviation.set(u); } });
      else if (f.key === 'arabic_name') out.push({ ...base, placeholder: 'الاسم بالعربية' });
      else if (f.type === 'select') out.push({ ...base, type: 'select', options: f.options, hint: null });
      else if (f.type === 'textarea') out.push({ ...base, type: 'textarea', rows: 2 });
      else if (f.type === 'number' || f.type === 'int') out.push({ ...base, type: 'number', min: f.min, max: f.max, step: f.key === 'value' ? '0.0001' : null, readonly: kind === 'currency' && f.key === 'value' && row && row.code === 'SAR', hint: kind === 'currency' && f.key === 'value' ? '1 unit of this currency = ? SAR' : null });
      else if (f.type === 'date') out.push({ ...base, type: 'date' });
      else if (f.type === 'email') out.push({ ...base, type: 'email' });
      else out.push({ ...base, readonly: kind === 'currency' && f.key === 'code' && !!row, hint: kind === 'currency' && f.key === 'code' ? 'Three letters, e.g. USD' : null });
    }
    return out;
  };
  const open = (row) => modalForm({
    title: row ? `Edit ${label}` : `Add ${label}`, size: 'wide', values: row ? { ...row } : { active: true, ...(kind === 'department' || kind === 'laboratory' ? {} : {}), ...(kind === 'currency' ? { decimals: 2 } : {}) },
    fields: [...mkFields(row), ...(row ? [{ type: 'section', label: 'Status' }, { key: 'active', label: 'Active', type: 'checkbox', default: true }] : [])],
    extra: row && kind === 'template' ? h('div', { class: 'row', style: { marginTop: '12px' } }, btn('Template files', 'clipx', () => openFiles('master', row.id, row.name), 'sm'), h('small', { class: 'muted' }, `${row.file_count || 0} file(s) attached. Keep the previous versions in the same file manager for history.`)) : null,
    onSubmit: async (v) => { if (row) await put('/api/masters-item/' + row.id, v); else await post('/api/masters/' + kind, v); resetDepartments(); await refreshMeta(); toast('Saved'); await g.reload(); },
  });
  const numberPreview = (r) => (r.abbreviation ? `${r.abbreviation}-${String(new Date().getFullYear()).slice(2)}-00001` : '');
  const cols = [
    ...schema.fields.filter((f) => f.key !== 'notes' && f.key !== 'manager_id').map((f) => ({
      key: f.key, label: f.label, type: f.type === 'number' || f.type === 'int' ? 'num' : f.type === 'date' ? 'date' : undefined, w: f.key === 'name' ? 220 : undefined,
      render: f.key === 'name' ? (r) => h('div', {}, h('b', {}, r.name), r.arabic_name && !schema.fields.some((x) => x.key === 'arabic_name') ? h('div', { class: 'ar muted', dir: 'rtl' }, r.arabic_name) : null)
        : f.key === 'arabic_name' ? (r) => h('span', { dir: 'rtl', class: 'ar' }, r.arabic_name || '')
          : f.key === 'abbreviation' ? (r) => (r.abbreviation ? h('span', { class: 'chip blue mono' }, r.abbreviation) : '')
            : f.key === 'value' && kind === 'currency' ? (r) => h('b', {}, Number(r.value).toLocaleString('en-US', { maximumFractionDigits: 4 }))
              : f.key === 'website' ? (r) => (r.website ? h('a', { href: /^https?:/.test(r.website) ? r.website : 'https://' + r.website, target: '_blank', rel: 'noopener noreferrer' }, r.website) : '') : undefined,
    })),
    ...(kind === 'department' ? [{ key: 'manager_name', label: 'Head of department' }] : []),
    ...(kind === 'category' ? [{ key: 'preview', label: 'Number looks like', value: numberPreview, cls: 'mono' }] : []),
    ...(kind === 'template' ? [{ key: 'file_count', label: 'Files', type: 'num', render: (r) => (r.file_count ? h('span', { class: 'chip green' }, r.file_count + ' attached') : h('span', { class: 'chip orange' }, 'no file')) }] : []),
    { key: 'active', label: 'Active', type: 'bool' },
    { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, kind === 'template' || kind === 'business_unit' || kind === 'supplier' ? btn('', 'clipx', () => openFiles('master', r.id, r.name), 'sm ghost', { title: 'Files' }) : null,
      canEdit ? btn('', 'trash', async () => { if (await confirmBox(`Delete ${label}`, `Delete ${r.name}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/masters-item/' + r.id); resetDepartments(); await refreshMeta(); toast('Deleted'); g.reload(); } catch (e) { fail(e); } } }, 'sm ghost danger') : null) },
  ];
  const g = grid({
    rows, exportName: kind, pageSize: 50, onOpen: canEdit ? open : null, rowClass: (r) => (r.active === 0 ? 'row-dim' : ''), columns: cols,
    toolbar: [canEdit ? btn(`Add ${label}`, 'plus', () => open(null), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => { rows = await get('/api/masters/' + kind); g.setRows(rows); };
  const inactive = rows.filter((r) => r.active === 0).length;
  root.append(pageHead({ title: schema.plural, sub: SUBS[kind] || '' }), h('div', { class: 'grid4 cfg-kpis', style: { marginBottom: '14px' } }, kpiCard(schema.plural, rows.length, inactive ? `${inactive} inactive` : 'all active', 'blue'),
    ...(kind === 'template' ? [kpiCard('Without a file', rows.filter((r) => !r.file_count).length, 'attach the controlled file', rows.some((r) => !r.file_count) ? 'orange' : 'green')] : []),
    ...(kind === 'currency' ? [kpiCard('Base currency', 'SAR', 'all rates are against SAR', 'green')] : [])), g.el);
}
