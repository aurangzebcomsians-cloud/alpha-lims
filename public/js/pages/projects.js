import { h, get, post, put, del, toast, fail, confirmBox, chip, money, num, fdate, icon } from '../util.js';
import { grid } from '../grid.js';
import { state, can, reroute, empOptions } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, printBtn } from '../ui.js';
import { mountFiles, openFiles } from '../files.js';
import { tabbedForm, listEditor, contactsPanel, colChooser, tabPanel, emptyNote, yesNo } from '../fo-kit.js';

export const PSTATE = { completed: ['Completed', 'green'], in_progress: ['In progress', 'blue'], not_started: ['Not started', 'gray'], opportunity: ['Opportunity', 'orange'] };
export const stateChip = (st) => h('span', { class: 'chip ' + (PSTATE[st] || ['', 'gray'])[1] }, (PSTATE[st] || [st])[0]);
export const progressBar = (pct, state) => h('div', { class: 'pbar ' + (state || ''), title: pct + '% complete' }, h('i', { style: { width: pct + '%' } }), h('span', {}, pct + '%'));
const isIncomplete = (r) => r.state === 'in_progress' || r.state === 'not_started';

export const customerOptions = async () => (await get('/api/customers')).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));

const MAJOR_CLIENTS = ['Any', 'ARAMCO', 'Royal Commission', 'NEOM', 'Ministry of Transportation', 'Ministry of Municipal Rural Affairs & Housing', 'ADNOC', 'QP', 'ASHGHAL', 'SAPCO', 'Tatweer Petroleum', 'Ministry of Housing (MOH)', 'Ministry of Works (MOW)', 'US Navy', 'OPIC / GPIC'];
const ORIGINS = ['Geophysical in-situ', 'Laboratory', 'Site laboratory', 'Client site', 'Offshore'];
const DEPARTMENTS = ['Geophysical', 'Geotechnical', 'Materials Testing'];
const ACCOUNTS = ['GPH-OPS', 'GPH-RND', 'GEO-OPS', 'MAT-OPS', 'Overhead'];
const TEMPLATE_KINDS = ['Quotation', 'Confirmation', 'Report', 'Invoice', 'Delivery note'];
const TEMPLATES = ['Standard', 'Bilingual (EN/AR)', 'Detailed with photos', 'Compact', 'Client letterhead'];
const LANGS = ['English', 'Arabic', 'Bilingual'];
const STAMPS = ['None', 'Approved stamp', 'Draft watermark', 'Company seal', 'Accreditation seal'];
const PORTAL_ACCESS = ['View', 'View & download', 'Approve'];
const union = (a, b) => [...new Set([...(a || []), ...b])];
// which customer types may fill each party role (the project's current choice is always kept in the list)
const PARTY_TYPES = { Owner: ['Owner', 'Governmental', 'Private'], Consultant: ['Consultant'], Contractor: ['Contractor'], 'Project client': null, PMC: ['Consultant', 'Owner', 'Governmental'] };
const PARTY_LABEL = { Owner: 'Owner', Consultant: 'Consultant', Contractor: 'Contractor', 'Project client': 'P. Client (project client)', PMC: 'PM committee' };
const fmtDur = (m) => (m == null || m === '' ? '' : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}`.trim() : `${m} min`);
const fmtDist = (m) => (m == null || m === '' ? '' : `${num(m / 1000, 1)} km`);
const today = () => new Date().toISOString().slice(0, 10);
const slot = (f, key, node) => { f.ctl[key].el.replaceWith(node); return node; };

export async function openProjectForm(p0, onDone, preset = {}, startTab = 0) {
  const L = state.meta.lookups;
  let p = p0;
  if (p && !p.parties) p = await get('/api/projects/' + p.id);
  const [customers, projects, services, lab] = await Promise.all([get('/api/customers'), get('/api/projects'), get('/api/services'), get('/api/lab-location').catch(() => null)]);
  const roles = L.party_roles;
  const custLabel = (c) => ({ value: c.id, label: `${c.name} (${c.code})` });
  const optsFor = (role, include = []) => { const ok = PARTY_TYPES[role]; const want = new Set(include.filter(Boolean).map(Number)); return customers.filter((c) => !ok || ok.includes(c.type) || want.has(c.id)).map(custLabel); };
  const parties = p ? p.parties : [];
  const firstOf = (role) => (parties.find((x) => x.role === role) || {}).customer_id || null;
  const rr = p ? p.report_rules || {} : { language: 'English', paper: 'A4', stamp: 'None' };
  const isNew = !p;
  const base = p ? { ...p } : { opportunity: 1, date_registered: today(), date_started: today(), discount: 0, track_orders: 1, track_quotations: 1, qr_on_reports: 1, department: 'Geophysical', arabic_name: '-', arabic_location: '-', region: 'Others', ...preset };
  if (p) { base.arabic_name = base.arabic_name || '-'; base.arabic_location = base.arabic_location || '-'; base.date_registered = base.date_registered || String(base.created_at || '').slice(0, 10); }
  for (const r of roles) base['party_' + r] = firstOf(r);
  for (const [k, v] of Object.entries(rr)) base['rr_' + k] = v;
  let major = base.major_client || 'Any';
  let dist = { distance_m: base.distance_m ?? null, drive_minutes: base.drive_minutes ?? null };
  let panel, unb, specs, tmpl, portal;
  const cust = (id) => customers.find((c) => Number(c.id) === Number(id));
  const projOpts = projects.filter((x) => !p || x.id !== p.id).map((x) => ({ value: x.id, label: `${x.code} · ${x.name}` }));
  const svcOpts = services.filter((s) => s.active).map((s) => ({ value: s.id, label: `${s.code || ''} ${s.description}`.trim() }));
  const partyField = (role, span = 3) => ({ key: 'party_' + role, label: PARTY_LABEL[role] || role, type: 'combo', options: optsFor(role, [firstOf(role)]), span });

  const fields = [
    { type: 'tab', label: 'Main Info' },
    { type: 'section', label: 'Project information' },
    { key: 'code', label: 'Reference', readonly: true, placeholder: 'Assigned when saved', span: 2 }, { key: 'customer_ref', label: 'Number', hint: 'Customer contract / tender number', span: 2 }, { key: 'bi_no', label: 'BI no.', hint: 'Project identification number from the end client, printed on its reports', span: 1 }, { key: 'opportunity', label: 'Opportunity', type: 'checkbox', span: 1 },
    { key: 'name', label: 'Name', required: true, span: 4 }, { key: 'arabic_name', label: 'Arabic name', required: true, span: 2 },
    { key: 'date_registered', label: 'Date registered', type: 'date', required: true, span: 2 }, { key: 'description', label: 'Description', span: 4 },
    { key: 'latitude', label: 'Location - Lat', type: 'number', min: -90, max: 90, step: 'any', span: 2 }, { key: 'longitude', label: 'Location - Long', type: 'number', min: -180, max: 180, step: 'any', span: 2 }, { key: '_pin', label: 'Map pin', readonly: true, span: 2 },
    { key: 'location', label: 'Location', required: true, span: 3 }, { key: 'arabic_location', label: 'Arabic location', required: true, span: 3 },
    { key: 'region', label: 'Region', type: 'select', options: union(L.regions, ['Others']), span: 2 }, { key: 'department', label: 'Department', type: 'select', options: union(DEPARTMENTS, [base.department].filter(Boolean)), required: true, allowEmpty: false, span: 2 },
    { key: '_dist', label: 'Distance & drive duration from the lab', readonly: true, span: 6 },
    { type: 'section', label: 'Parties' },
    { key: 'customer_id', label: 'Customer (pays and receives the invoice)', type: 'combo', options: customers.map(custLabel), required: true, span: 4, onChange: (v, f) => { const c = cust(v); if (!c || !isNew) return; if (!f.ctl.discount.get()) f.set('discount', c.discount || 0); f.set('is_cash', !!c.is_cash); } },
    { key: 'is_cash', label: 'Cash', type: 'checkbox', span: 2 },
    { key: 'cash_name', label: 'Cash customer', show: (v) => v.is_cash, span: 3 }, { key: 'cash_trn', label: 'Customer TRN', show: (v) => v.is_cash, span: 3 }, { key: 'cash_address', label: 'Address', type: 'textarea', rows: 2, show: (v) => v.is_cash, span: 6 },
    ...roles.map((r) => partyField(r)),
    { type: 'section', label: 'Discount & project timelines' },
    { key: 'discount', label: 'Discount %', type: 'number', min: 0, max: 100, required: true, span: 2 }, { key: 'date_started', label: 'Date started', type: 'date', required: true, span: 2 }, { key: 'date_completed', label: 'Date completed', type: 'date', hint: 'Once filled (and stage = Completed) no further orders or services can be added', span: 2 },
    { key: 'int_project', label: 'Int. project', type: 'combo', options: projOpts, span: 2 }, { key: 'int_pm', label: 'Int. P. manager', type: 'combo', options: empOptions(false), span: 2 }, { key: 'int_account', label: 'Int. analysis account', type: 'select', options: union(ACCOUNTS, [base.int_account].filter(Boolean)), span: 2 },

    { type: 'tab', label: 'Contacts' },
    { key: '_contacts', label: 'Project contacts (technical team of this project; offered on quotations)', readonly: true, span: 6 },

    { type: 'tab', label: 'Major Client' },
    { key: '_major', label: 'Major client (optional; for labs approved by specific big clients)', readonly: true, span: 6 },

    { type: 'tab', label: 'Settings' },
    { type: 'section', label: 'Setting' },
    { key: 'origin_location', label: 'Origin location', type: 'select', options: union(ORIGINS, [base.origin_location].filter(Boolean)), default: 'Geophysical in-situ', hint: 'Default laboratory / location of the work', span: 2 },
    { key: 'stage', label: 'Project stage', type: 'select', options: L.project_stages, span: 2 }, { key: 'project_type', label: 'Project type', type: 'select', options: union(L.project_types, ['Agricultural', 'Buildings', 'Other', 'School', 'Sewerage']).sort(), span: 2 },
    { key: 'size', label: 'Project size', type: 'select', options: L.project_sizes, span: 2 }, { key: 'total_value', label: 'P. total value (SAR)', type: 'number', min: 0, span: 2 }, { key: 'expected_value', label: 'Expected turnover (SAR)', type: 'number', min: 0, span: 2 },
    { key: 'expected_days', label: 'Exp. duration (days)', type: 'number', min: 0, span: 2 },
    { type: 'section', label: 'Options' },
    { key: 'monthly_billing', label: 'Monthly billing', type: 'checkbox', span: 2 }, { key: 'site_laboratory', label: 'Site laboratory', type: 'checkbox', span: 2 }, { key: 'charity', label: 'Unbillable project (charity / volunteer)', type: 'checkbox', span: 2 },
    { key: 'track_orders', label: 'Track all orders', type: 'checkbox', span: 2 }, { key: 'track_quotations', label: 'Track all quotations', type: 'checkbox', span: 2 }, { key: 'qr_on_reports', label: 'Generate verification QRs', type: 'checkbox', span: 2 },
    { key: 'accreditation_logo', label: 'Stamp accreditation logos', type: 'checkbox', span: 2 },
    { type: 'section', label: 'Unbillable services / tests' },
    { key: '_unb', label: 'Services that are free of charge on this project', readonly: true, span: 6 },

    { type: 'tab', label: 'Specifications' },
    { key: '_specs', label: 'Project-specific specifications and standards the work must follow', readonly: true, span: 6 },

    { type: 'tab', label: 'Templates' },
    { key: '_tmpl', label: 'Document templates used for this project', readonly: true, span: 6 },

    { type: 'tab', label: 'Report Rules' },
    { type: 'section', label: 'Layout' },
    { key: 'rr_header_text', label: 'Header text', span: 3 }, { key: 'rr_footer_text', label: 'Footer text', span: 3 },
    { key: 'rr_stamp', label: 'Stamp', type: 'select', options: STAMPS, span: 2 }, { key: 'rr_language', label: 'Language', type: 'select', options: LANGS, span: 2 }, { key: 'rr_paper', label: 'Paper', type: 'select', options: ['A4', 'A3', 'Letter'], span: 2 },
    { key: 'rr_numbering_note', label: 'Numbering note', span: 6, hint: 'e.g. how the client wants report numbers shown' },
    { type: 'section', label: 'Content rules (the QR code and accreditation logo are switched on the Settings tab)' },
    { key: 'rr_include_photos', label: 'Include site photos', type: 'checkbox', span: 2 }, { key: 'rr_include_raw_data', label: 'Attach raw data', type: 'checkbox', span: 2 }, { key: 'rr_client_signature', label: 'Client countersignature required', type: 'checkbox', span: 2 },
    { key: 'rr_disclaimer', label: 'Disclaimer / interpretation note', type: 'textarea', rows: 2, span: 6 },

    { type: 'tab', label: 'Portal Accounts' },
    { key: 'portal_enabled', label: 'Customer portal is enabled for this project', type: 'checkbox', span: 6 },
    { key: '_portal', label: 'Portal logins per party (stored for the customer portal; there is no portal yet)', readonly: true, span: 6 },
  ];

  const labNote = () => (lab ? `${lab.name} (${lab.latitude}, ${lab.longitude})` : 'the laboratory');
  tabbedForm({
    title: p ? `Edit project · ${p.code}` : 'Add new project', fields, values: base, size: 'xl', startTab,
    setup: (f) => {
      const ctl = f.ctl;
      // coordinates pin + distance calculator
      const pinBtn = h('button', { class: 'btn sm', type: 'button', title: 'Fill the coordinates from this device location', onclick: () => navigator.geolocation ? navigator.geolocation.getCurrentPosition((pos) => { f.set('latitude', +pos.coords.latitude.toFixed(6)); f.set('longitude', +pos.coords.longitude.toFixed(6)); dist = { distance_m: null, drive_minutes: null }; sync(); }, () => toast('Location is not available on this device', 'err')) : toast('Location is not available on this device', 'err') }, icon('pin'), 'Use my location');
      slot(f, '_pin', pinBtn);
      const out = h('span', {}), calc = h('button', { class: 'btn sm primary', type: 'button', onclick: async () => { try { const r = await post('/api/projects/calc-distance', { latitude: ctl.latitude.get(), longitude: ctl.longitude.get() }); dist = { distance_m: r.distance_m, drive_minutes: r.drive_minutes }; sync(); toast('Distance and drive time calculated'); } catch (e) { fail(e); } } }, icon('pin'), 'Calculate distance & time');
      const sync = () => { const ok = ctl.latitude.get() != null && ctl.longitude.get() != null; calc.disabled = !ok; calc.title = ok ? `Straight-line distance from ${labNote()}; drive time assumes roads 30% longer at 70 km/h` : 'Enter the latitude and longitude first'; out.replaceChildren(dist.distance_m != null ? h('span', {}, h('b', {}, fmtDist(dist.distance_m)), ` (${num(dist.distance_m, 0)} m) · drive ≈ `, h('b', {}, fmtDur(dist.drive_minutes))) : h('span', { class: 'muted' }, ok ? 'Not calculated yet (done automatically when you save)' : 'Enter the coordinates to calculate')); };
      for (const k of ['latitude', 'longitude']) ctl[k].el.addEventListener('input', () => { dist = { distance_m: null, drive_minutes: null }; sync(); });
      slot(f, '_dist', h('div', { class: 'fo-distance' }, out, h('span', { class: 'grow' }), calc, h('small', { class: 'muted' }, 'from ' + labNote()))); sync();
      // copy-from-customer links
      for (const r of roles) {
        const w = ctl['party_' + r].el.parentNode;
        w.append(h('button', { class: 'fo-copy', type: 'button', title: 'Use the main customer for this role', onclick: () => { const id = ctl.customer_id.get(); if (!id) return toast('Choose the customer first', 'err'); ctl['party_' + r].setOptions(optsFor(r, [id, ctl['party_' + r].get()])); f.set('party_' + r, id); } }, 'Copy from customer'));
      }
      if (p && p.locked) f.panes[0].el.prepend(h('div', { class: 'fo-lockbar fo-full' }, icon('lock', 18), h('span', {}, `Completed on ${fdate(p.date_completed)}: no new orders or services can be added. Clear the completed date (or change the stage) to reopen the project.`)));
      // contacts
      panel = contactsPanel({ projectId: p ? p.id : null, pending: isNew });
      slot(f, '_contacts', panel.el);
      // major client radios
      const opts = union(MAJOR_CLIENTS, [major].filter(Boolean));
      const radios = h('div', { class: 'fo-radios' }, opts.map((o) => { const inp = h('input', { type: 'radio', name: 'fo-major', checked: o === major, onchange: () => { major = o; radios.querySelectorAll('.fo-radio').forEach((x) => x.classList.toggle('on', x.dataset.v === o)); } }); return h('label', { class: 'fo-radio' + (o === major ? ' on' : ''), 'data-v': o }, inp, o); }));
      slot(f, '_major', radios);
      unb = listEditor({ columns: [{ key: 'service_id', label: 'Service / test', type: 'combo', options: svcOpts, w: 0 }], rows: p ? p.unbillable.map((u) => ({ service_id: u.service_id })) : [], addLabel: 'Add service', empty: 'No free services. Everything on this project is billed at the quoted prices.' });
      slot(f, '_unb', unb.el);
      specs = listEditor({ columns: [{ key: 'standard', label: 'Standard / specification', placeholder: 'e.g. ASTM D6432', required: true, w: 220 }, { key: 'applies_to', label: 'Applies to', type: 'select', options: ['All services', ...L.service_groups], w: 140 }, { key: 'requirement', label: 'Requirement / notes' }, { key: 'mandatory', label: 'Mandatory', type: 'check', w: 80 }], rows: p ? p.specs : [], addLabel: 'Add specification', empty: 'No project-specific specifications. The standard methods of each service apply.' });
      slot(f, '_specs', specs.el);
      tmpl = listEditor({ columns: [{ key: 'kind', label: 'Document', type: 'select', options: TEMPLATE_KINDS, required: true, w: 150 }, { key: 'template', label: 'Template', type: 'select', options: TEMPLATES, w: 200 }, { key: 'language', label: 'Language', type: 'select', options: LANGS, w: 130 }, { key: 'notes', label: 'Notes' }], rows: p ? p.templates : [], addLabel: 'Add template', empty: 'The default templates are used.' });
      slot(f, '_tmpl', tmpl.el);
      portal = listEditor({ columns: [{ key: 'party', label: 'Party', type: 'select', options: ['Customer', ...roles], w: 140 }, { key: 'name', label: 'Name', required: true, w: 180 }, { key: 'email', label: 'Email (login)', w: 220 }, { key: 'access', label: 'Access', type: 'select', options: PORTAL_ACCESS, w: 150, default: 'View' }, { key: 'active', label: 'On', type: 'check', w: 56, default: true }], rows: p ? p.portal : [], addLabel: 'Add portal login', empty: 'No portal logins yet.' });
      slot(f, '_portal', portal.el);
    },
    onSubmit: async (v, f) => {
      if (v.is_cash && !v.cash_name) { f.showPane(0); throw new Error('Enter the cash customer name'); }
      const payload = {};
      for (const [k, val] of Object.entries(v)) if (!/^(_|party_|rr_|code$)/.test(k)) payload[k] = val;
      payload.major_client = major;
      payload.distance_m = dist.distance_m; payload.drive_minutes = dist.drive_minutes;
      const seen = new Set();
      payload.parties = [];
      for (const x of parties) { if (!seen.has(x.role)) { seen.add(x.role); const nv = v['party_' + x.role]; if (nv) payload.parties.push({ role: x.role, customer_id: Number(nv) }); } else payload.parties.push({ role: x.role, customer_id: x.customer_id }); }
      for (const r of roles) if (!seen.has(r) && v['party_' + r]) payload.parties.push({ role: r, customer_id: Number(v['party_' + r]) });
      payload.report_rules = Object.fromEntries(Object.keys(v).filter((k) => k.startsWith('rr_')).map((k) => [k.slice(3), v[k]]));
      payload.unbillable = unb.get().filter((r) => r.service_id);
      payload.specs = specs.get();
      payload.templates = tmpl.get();
      const cid = payload.customer_id;
      payload.portal = portal.get().map((r) => ({ ...r, customer_id: r.party === 'Customer' ? cid : v['party_' + r.party] || null }));
      if (!p) payload.contacts_new = panel.pending;
      const r = p ? await put(`/api/projects/${p.id}`, payload) : await post('/api/projects', payload);
      toast(p ? 'Project saved' : 'Project added'); onDone && onDone(r.id);
    },
  });
}

const ALL_COLS = [
  { key: 'code', label: 'Project code', cls: 'mono', w: 120 }, { key: 'id', label: 'Int. key', type: 'num', w: 70 }, { key: 'customer_name', label: 'Customer', w: 200 }, { key: 'customer_ref', label: 'Project no.' }, { key: 'bi_no', label: 'BI no.' }, { key: 'project_type', label: 'Project type' },
  { key: 'name', label: 'Project name', w: 250, render: (r) => h('b', {}, r.name) }, { key: 'description', label: 'Project description', w: 220 }, { key: 'location', label: 'Project location', w: 150 }, { key: 'owner_code', label: 'Owner ID', cls: 'mono' }, { key: 'owner_name', label: 'Owner name', w: 170 },
  { key: 'state', label: 'Status', render: (r) => stateChip(r.state), value: (r) => (PSTATE[r.state] || [r.state])[0], w: 110 },
  { key: 'progress', label: 'Progress', type: 'num', w: 150, render: (r) => (r.state === 'opportunity' || r.state === 'not_started' ? h('span', { class: 'muted' }, r.state === 'opportunity' ? 'Not yet won' : 'Nothing performed') : progressBar(r.progress, r.state)), value: (r) => r.progress },
  { key: 'acts', label: 'Activities', value: (r) => (r.acts ? `${r.done}/${r.acts}` : ''), sortValue: (r) => r.acts },
  { key: 'opportunity', label: 'Opportunity', type: 'bool' }, { key: 'department', label: 'Department' }, { key: 'region', label: 'Region' }, { key: 'stage', label: 'Stage' }, { key: 'size', label: 'Size' }, { key: 'major_client', label: 'Major client' }, { key: 'origin_location', label: 'Origin location' },
  { key: 'total_value', label: 'Total value (SAR)', type: 'money' }, { key: 'expected_value', label: 'Expected (SAR)', type: 'money', total: true }, { key: 'discount', label: 'Discount %', type: 'num' },
  { key: 'distance_m', label: 'Distance (km)', type: 'num', value: (r) => (r.distance_m == null ? null : Math.round(r.distance_m / 100) / 10) }, { key: 'charity', label: 'Unbillable', type: 'bool' }, { key: 'site_laboratory', label: 'Site lab', type: 'bool' }, { key: 'monthly_billing', label: 'Monthly billing', type: 'bool' },
  { key: 'date_registered', label: 'Registered', type: 'date' }, { key: 'date_started', label: 'Started', type: 'date' }, { key: 'date_completed', label: 'Completed', type: 'date' },
  { key: 'quote_count', label: 'Quotes', type: 'num' }, { key: 'order_count', label: 'Orders', type: 'num' }, { key: 'contact_count', label: 'Contacts', type: 'num' }, { key: 'file_count', label: 'Files', type: 'num' },
];
const DEFAULT_COLS = ['code', 'customer_name', 'customer_ref', 'bi_no', 'project_type', 'name', 'state', 'progress', 'acts', 'location', 'owner_name', 'stage', 'size', 'expected_value', 'quote_count', 'order_count', 'date_started', 'date_completed', 'file_count'];

export default async function render(root, args) {
  if (args.segs[0]) return detail(root, Number(args.segs[0]), args);
  let rows = await get('/api/projects');
  const want = args.query.state || 'all';
  const filt = { all: () => true, completed: (r) => r.state === 'completed', incomplete: isIncomplete, in_progress: (r) => r.state === 'in_progress', not_started: (r) => r.state === 'not_started', opportunity: (r) => r.state === 'opportunity' };
  const count = (k) => rows.filter(filt[k]).length;
  const tabs = [['all', 'All projects', 'folder'], ['incomplete', 'Incomplete', 'clock'], ['in_progress', 'In progress', 'chart'], ['not_started', 'Not started', 'inbox'], ['opportunity', 'Opportunities', 'flag'], ['completed', 'Completed', 'check']];
  const cc = colChooser('projects', ALL_COLS, DEFAULT_COLS);
  const host = h('div');
  let g, bEdit, bDel, bFiles;
  const sel = () => { const s = g.selected(); return s.length === 1 ? s[0] : null; };
  const upd = () => { const one = !!sel(); [bEdit, bDel, bFiles].forEach((b) => b && (b.disabled = !one)); };
  const reload = async () => { rows = await get('/api/projects'); g.setRows(rows.filter(filt[want] || filt.all)); upd(); };
  function build() {
    bEdit = can('write') ? btn('Edit', 'edit', () => { const r = sel(); if (r) openProjectForm(r, reload).catch(fail); }, 'sm', { disabled: true, title: 'Edit the selected project' }) : null;
    bDel = can('delete') ? btn('Delete', 'trash', async () => { const r = sel(); if (r && await confirmBox('Delete project', `Delete ${r.name}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/projects/' + r.id); toast('Project deleted'); reload(); } catch (e) { fail(e); } } }, 'sm danger', { disabled: true, title: 'Delete the selected project' }) : null;
    bFiles = btn('Files', 'clipx', () => { const r = sel(); if (r) openFiles('project', r.id, r.name, reload); }, 'sm', { disabled: true, title: 'Open the general "box file" of the selected project (specification, drawings, site visit documents...)' });
    g = grid({
      rows: rows.filter(filt[want] || filt.all), exportName: 'projects', onOpen: (r) => (location.hash = '#/projects/' + r.id), selectable: true, onSelect: upd, pageSize: 50, printTitle: 'Projects — ' + ((tabs.find((t) => t[0] === want) || tabs[0])[1]),
      columns: cc.columns(),
      toolbar: [can('write') ? btn('Add project', 'plus', () => openProjectForm(null, (id) => (location.hash = '#/projects/' + id)).catch(fail), 'primary', { 'data-new': 1 }) : null, bEdit, bDel, bFiles],
    });
    g.reload = reload;
    host.replaceChildren(g.el);
  }
  build();
  const pills = h('div', { class: 'pill-nav pstate' }, tabs.map(([k, label, ic]) => h('button', { type: 'button', class: (k === want ? 'on ' : '') + 'p-' + k, onclick: () => { location.hash = k === 'all' ? '#/projects' : '#/projects?state=' + k; } }, icon(ic, 14), label, h('em', {}, count(k)))));
  const total = rows.filter((r) => r.state !== 'opportunity').length, done = count('completed');
  const sub = want === 'completed' ? 'Every activity performed, report approved and delivered, and work invoiced.' : want === 'incomplete' ? 'Projects with work still outstanding — open one to see exactly what is left.' : 'A project is the job site / contract a customer asks you to survey. Quotations and orders hang off a project.';
  root.append(pageHead({ title: want === 'completed' ? 'Completed projects' : want === 'incomplete' ? 'Incomplete projects' : 'Projects', sub, chips: [h('span', { class: 'chip green' }, `${done} of ${total} won projects complete`)] }),
    h('div', { class: 'row wrap gap-s fo-listbar' }, pills, h('span', { class: 'grow' }), cc.button(build)), host);
}

function journeyCard(j) {
  const nodes = j.steps.map((st, i) => h('a', { class: 'jstep ' + st.state, href: st.href, title: st.hint },
    h('span', { class: 'jdot' }, st.state === 'done' ? icon('check', 14) : String(i + 1)), h('b', {}, st.label), h('small', {}, st.hint)));
  const left = j.todo.length ? h('div', { class: 'jtodo' }, h('h4', {}, `What's left (${j.todo.length})`), h('ul', {}, j.todo.map((t) => h('li', {}, h('a', { href: t.href }, t.text))))) : h('div', { class: 'jtodo ok' }, icon('check', 18), h('b', {}, j.state === 'completed' ? 'Nothing left — this project is complete.' : 'No outstanding items yet.'));
  return card('Project journey', h('div', { class: 'journey-wrap' }, h('div', { class: 'row', style: { marginBottom: '12px' } }, stateChip(j.state), progressBar(j.progress, j.state), h('span', { class: 'grow' })), h('div', { class: 'journey' }, nodes), left), { cls: 'jcard' });
}
const tbl = (heads, rowsOut) => h('div', { class: 'dg-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((t) => h('th', {}, t)))), h('tbody', {}, rowsOut)));

async function detail(root, id, args = { query: {} }) {
  const p = await get('/api/projects/' + id);
  const reload = () => reroute();
  const edit = (tab) => (can('write') ? btn('Edit', 'edit', () => openProjectForm(p, reload, {}, tab).catch(fail), 'sm') : null);
  root.append(pageHead({
    crumbs: [{ label: 'Projects', href: '#/projects' }, { label: p.code }], title: p.name, sub: h('span', {}, 'Customer: ', link('#/customers/' + p.customer_id, p.customer_name), p.arabic_name && p.arabic_name !== '-' ? '  ·  ' + p.arabic_name : ''),
    chips: [p.stage ? h('span', { class: 'chip blue' }, p.stage) : null, p.opportunity ? h('span', { class: 'chip orange' }, 'Opportunity') : null, stateChip(p.state), p.locked ? h('span', { class: 'chip dark', title: 'Completed date set: no new work can be added' }, 'Closed for new work') : null],
    actions: [
      filesBtn('project', id, p.name, 'Project files'),
      printBtn('project', id, 'Print project sheet'),
      can('write') ? btn('New quotation', 'plus', () => (location.hash = `#/quotations/new?project=${id}`), 'primary') : null,
      can('write') ? btn('Edit', 'edit', () => openProjectForm(p, reload).catch(fail)) : null,
      can('delete') ? btn('Delete', 'trash', async () => { if (await confirmBox('Delete project', `Delete ${p.name}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/projects/' + id); toast('Project deleted'); location.hash = '#/projects'; } catch (e) { fail(e); } } }, 'danger') : null,
    ],
  }));
  const jr = await get(`/api/projects/${id}/journey`).catch(() => null);
  const party = (role) => p.parties.filter((x) => x.role === role);
  const partyCell = (role) => { const xs = party(role); return xs.length ? h('span', {}, xs.map((x, i) => [i ? ', ' : '', link('#/customers/' + x.customer_id, x.customer_name)])) : null; };

  const overview = () => h('div', {}, jr ? journeyCard(jr) : null, h('div', { class: 'split', style: { marginTop: '16px' } },
    h('div', { class: 'col', style: { gap: '16px' } },
      card(`Quotations (${p.quotations.length})`, p.quotations.length ? h('div', { class: 'col gap-s' }, p.quotations.map((x) => h('div', { class: 'row' }, link('#/quotations/' + x.id, `${x.number} rev ${x.rev}`), chip('quote', x.status), h('span', { class: 'muted grow' }, x.quote_date), h('b', {}, money(x.total) + ' SAR')))) : emptyNote('No quotations yet.')),
      card(`Orders (${p.orders.length})`, p.orders.length ? h('div', { class: 'col gap-s' }, p.orders.map((x) => h('div', { class: 'row' }, link('#/orders/' + x.id, x.number), h('span', { class: 'muted' }, x.order_date)))) : emptyNote('No orders yet.')),
      card(`Invoices (${p.invoices.length})`, p.invoices.length ? h('div', { class: 'col gap-s' }, p.invoices.map((x) => h('div', { class: 'row' }, link('#/invoices/' + x.id, x.number), chip('invoice', x.status), h('span', { class: 'muted grow' }, x.inv_date), h('b', {}, money(x.total) + ' SAR')))) : emptyNote('No invoices yet.'))),
    h('div', { class: 'col', style: { gap: '16px' } },
      card('At a glance', kv([['Code', p.code], ['Customer', link('#/customers/' + p.customer_id, p.customer_name)], ['Project no.', p.customer_ref], ['BI no.', p.bi_no], ['Type', p.project_type], ['Size', p.size], ['Stage', p.stage], ['Region', p.region], ['Location', p.location], ['Started', fdate(p.date_started)], ['Completed', fdate(p.date_completed)]])),
      p.description ? card('Description', h('div', {}, p.description)) : null)));

  const mainInfo = () => h('div', { class: 'split' },
    h('div', { class: 'col', style: { gap: '16px' } },
      card('Project information', kv([['Reference', p.code], ['Number', p.customer_ref], ['BI no.', p.bi_no], ['Opportunity', p.opportunity ? 'Yes - not yet won' : 'No'], ['Name', p.name], ['Arabic name', p.arabic_name], ['Date registered', fdate(p.date_registered)], ['Description', p.description], ['Department', p.department], ['Region', p.region], ['Location', p.location], ['Arabic location', p.arabic_location], ['Internal no.', p.internal_ref], ['PI number', p.pi_number]]), { actions: [edit(0)] }),
      card('Parties', kv([['Customer', link('#/customers/' + p.customer_id, p.customer_name)], p.is_cash ? ['Cash customer', p.cash_name] : null, p.is_cash ? ['Customer TRN', p.cash_trn] : null, p.is_cash ? ['Cash address', p.cash_address] : null, ...state.meta.lookups.party_roles.map((r) => [r, partyCell(r)])].filter(Boolean)), { actions: [edit(0)] })),
    h('div', { class: 'col', style: { gap: '16px' } },
      card('Coordinates & distance', kv([['Latitude', p.latitude == null ? null : Number(p.latitude).toFixed(6)], ['Longitude', p.longitude == null ? null : Number(p.longitude).toFixed(6)], ['Distance from lab', p.distance_m != null ? `${fmtDist(p.distance_m)} (${num(p.distance_m, 0)} m)` : null], ['Drive duration', p.drive_minutes != null ? fmtDur(p.drive_minutes) : null], ['Calculated', p.distance_at]]), { actions: [edit(0)] }),
      card('Discount & timelines', kv([['Discount', p.discount ? p.discount + ' %' : '0 %'], ['Date started', fdate(p.date_started)], ['Date completed', fdate(p.date_completed) || 'Open'], ['Internal project', p.internal_project_name], ['Internal P. manager', p.internal_pm_name], ['Analysis account', p.int_account]]), { actions: [edit(0)] })));

  const contacts = () => card('Project contacts', contactsPanel({ projectId: id }).el);
  const major = () => card('Major client', h('div', {}, h('span', { class: 'chip blue' }, p.major_client || 'Any'), h('p', { class: 'muted' }, 'Relevant when a lab is approved by specific big clients (for example only approved labs may be selected for local projects).')), { actions: [edit(2)] });
  const settings = () => h('div', { class: 'split' },
    h('div', { class: 'col', style: { gap: '16px' } },
      card('Setting', kv([['Origin location', p.origin_location], ['Project stage', p.stage], ['Project type', p.project_type], ['Project size', p.size], ['P. total value', p.total_value ? money(p.total_value) + ' SAR' : null], ['Expected turnover', p.expected_value ? money(p.expected_value) + ' SAR' : null], ['Exp. duration', p.expected_days ? p.expected_days + ' days' : null]]), { actions: [edit(3)] }),
      card('Options', h('div', { class: 'row wrap gap-s' }, [['Monthly billing', p.monthly_billing], ['Site laboratory', p.site_laboratory], ['Unbillable project', p.charity], ['Track all orders', p.track_orders], ['Track all quotations', p.track_quotations], ['Verification QRs', p.qr_on_reports], ['Accreditation logos', p.accreditation_logo]].map(([l, v]) => h('span', { class: 'chip ' + (v ? 'green' : 'gray') }, (v ? '✓ ' : '– ') + l))))),
    card(`Unbillable services (${p.unbillable.length})`, p.unbillable.length ? h('div', { class: 'col gap-s' }, p.unbillable.map((u) => h('div', { class: 'row' }, h('span', { class: 'mono' }, u.service_code || ''), h('span', { class: 'grow' }, u.description)))) : emptyNote('No free services on this project.'), { actions: [edit(3)] }));
  const specs = () => card(`Specifications (${p.specs.length})`, p.specs.length ? tbl(['Standard / specification', 'Applies to', 'Requirement', 'Mandatory'], p.specs.map((s) => h('tr', {}, h('td', {}, h('b', {}, s.standard)), h('td', {}, s.applies_to || 'All services'), h('td', {}, s.requirement || ''), h('td', {}, yesNo(s.mandatory))))) : emptyNote('No project-specific specifications.'), { actions: [edit(4)] });
  const templates = () => card(`Templates (${p.templates.length})`, p.templates.length ? tbl(['Document', 'Template', 'Language', 'Notes'], p.templates.map((t) => h('tr', {}, h('td', {}, h('b', {}, t.kind)), h('td', {}, t.template || 'Standard'), h('td', {}, t.language || ''), h('td', {}, t.notes || '')))) : emptyNote('The default templates are used.'), { actions: [edit(5)] });
  const rr = p.report_rules || {};
  const rules = () => card('Report rules', kv([['Header text', rr.header_text], ['Footer text', rr.footer_text], ['Stamp', rr.stamp], ['Language', rr.language], ['Paper', rr.paper], ['Numbering note', rr.numbering_note], ['Verification QR', p.qr_on_reports ? 'Shown (Settings tab)' : 'Hidden'], ['Accreditation logo', p.accreditation_logo ? 'Stamped (Settings tab)' : 'Not stamped'], ['Site photos', rr.include_photos ? 'Included' : 'No'], ['Raw data', rr.include_raw_data ? 'Attached' : 'No'], ['Client countersignature', rr.client_signature ? 'Required' : 'No'], ['Disclaimer', rr.disclaimer]]), { actions: [edit(6)] });
  const portalTab = () => card(`Portal accounts (${p.portal.length})`, h('div', {}, h('div', { class: 'row', style: { marginBottom: '8px' } }, p.portal_enabled ? h('span', { class: 'chip green' }, 'Portal enabled') : h('span', { class: 'chip gray' }, 'Portal off'), h('span', { class: 'muted' }, 'Logins are stored for the future customer portal.')),
    p.portal.length ? tbl(['Party', 'Name', 'Email (login)', 'Access', 'Active'], p.portal.map((a) => h('tr', {}, h('td', {}, a.party || ''), h('td', {}, h('b', {}, a.name)), h('td', {}, a.email || ''), h('td', {}, a.access || ''),
      h('td', {}, can('write') ? h('label', { class: 'ck', style: { padding: 0 }, title: a.active ? 'Switch this login off' : 'Switch this login on' }, h('input', { type: 'checkbox', checked: !!a.active, onchange: async (e) => { try { await put(`/api/projects/${id}`, { portal: p.portal.map((x) => ({ ...x, active: x.id === a.id ? e.target.checked : !!x.active })) }); toast(e.target.checked ? 'Login switched on' : 'Login switched off'); } catch (er) { fail(er); e.target.checked = !e.target.checked; } } })) : yesNo(a.active))))) : emptyNote('No portal logins yet.')), { actions: [edit(7)] });
  const filesTab = () => { const hst = h('div'); mountFiles(hst, 'project', id, p.name); return card('Digital archive (project box file)', hst); };

  const T = tabPanel('project-' + id, [
    { id: 'overview', label: 'Overview', render: overview }, { id: 'main', label: 'Main Info', render: mainInfo }, { id: 'contacts', label: 'Contacts', count: p.contacts.length, render: contacts },
    { id: 'major', label: 'Major Client', render: major }, { id: 'settings', label: 'Settings', render: settings }, { id: 'specs', label: 'Specifications', count: p.specs.length, render: specs },
    { id: 'templates', label: 'Templates', count: p.templates.length, render: templates }, { id: 'rules', label: 'Report Rules', render: rules }, { id: 'portal', label: 'Portal Accounts', count: p.portal.length, render: portalTab },
    { id: 'files', label: 'Files', count: p.file_count, render: filesTab },
  ], args.query.tab);
  root.append(T.el);
}
