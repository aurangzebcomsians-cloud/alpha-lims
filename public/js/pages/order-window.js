// The order window: header editor and the tabs Team & Additional Info, Plan & Coordination, Boreholes, Drilling Schedule, Published Contacts, Report Packager.
import { h, icon, get, post, put, toast, fail, chip, num, fdate, today, addDays, downloadCsv, modal } from '../util.js';
import { form, modalForm, combo } from '../form.js';
import { state, can, empOptions } from '../state.js';
import { btn, alertBox, card, link } from '../ui.js';
import { openDocViewer, repChip, passChip } from './docviewer.js';

const custLabel = (c) => c.name + (c.arabic_name ? ` — ${c.arabic_name}` : '');
const saveBar = (msg, ...buttons) => h('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'flex-end' } }, msg, ...buttons);
const errMsg = () => h('span', { style: { color: 'var(--red)', marginRight: 'auto', fontSize: '13px' } });
const redLabel = (f, key) => { const w = f.ctl[key]?.el.closest('.f'); if (w) w.querySelector('label')?.classList.add('c1-red'); };

// ---------- Order header ----------
export async function buildHeader({ order = null, projects = [], projectId = null }) {
  const meta = await get('/api/orders-meta');
  const L = state.meta.lookups;
  let pid = order ? order.project_id : projectId;
  let lk = await get('/api/orders-lookups' + (pid ? '?project_id=' + pid : ''));
  const locked = order && order.item_count > 0;
  const o = order || { category: 'Geophysical Testing', order_date: today(), currency: 'SAR', sales_tax: 15, discount_pct: 0, show_prices: 1, use_confirmations: 1, track: 1, payment_terms: 'Immediate' };
  const root = h('div', { class: 'c1-hdr' });
  const infoBox = h('div'), partiesBox = h('div'), termsBox = h('div');
  let fInfo, fTerms; const parties = {};

  const optsOrders = () => lk.orders.filter((x) => !order || x.id !== order.id).map((x) => ({ value: x.id, label: x.number }));
  const buildInfo = () => {
    const fields = [
      { type: 'section', label: 'Order information' },
      { key: 'category', label: 'Category', type: 'select', options: meta.categories, required: true, allowEmpty: false }, { key: 'number', label: 'Order no.', readonly: true, placeholder: 'Assigned when saved' }, { key: 'order_date', label: 'Order date', type: 'date', required: true },
      order ? { key: 'project_label', label: 'Project', readonly: true, span: 4, hint: locked ? 'The project cannot change once services are registered.' : null } : { key: 'project_id', label: 'Project (search by name, code or customer)', type: 'combo', options: projects, required: true, span: 4, onChange: (v) => switchProject(v) },
      { key: 'project_code', label: 'Project code', readonly: true }, { key: 'project_no', label: 'Project no.', placeholder: 'Technical project number' }, { key: 'exp_report_date', label: 'Exp. reporting date', type: 'date' },
      { key: 'internal_no', label: 'Order int. #' }, { key: 'rfi_wir', label: 'RFI/WIR', placeholder: 'e.g. RFI-0042' },
      { key: 'subcontractor_id', label: 'Subcontractor', type: 'combo', options: lk.subcontractors.map((s) => ({ value: s.id, label: s.name })) }, { key: 'ref_order_id', label: 'Ref. order no.', type: 'combo', options: optsOrders() },
      { key: 'field_report_id', label: 'Field report', type: 'combo', options: lk.field_reports.map((x) => ({ value: x.id, label: `${x.number} · ${fdate(x.report_date)}` })) },
      { key: 'project_details', label: 'Project details', span: 6 },
      { key: 'remarks', label: 'Remarks', type: 'textarea', rows: 2, span: 6 }, { key: 'footer', label: 'Footer (printed on the order sheet)', type: 'textarea', rows: 2, span: 6, hint: 'Anything you want in the footer, such as limits of the scope or the contact for questions.' },
    ];
    const v = { ...o, number: o.number || '', project_label: order ? `${order.project_name} (${order.project_code})` : '', project_code: order ? order.project_code : '' };
    fInfo = form(fields, v); redLabel(fInfo, 'rfi_wir');
    infoBox.replaceChildren(fInfo.el);
  };
  const ROWS = [['customer', 'Customer', null, 'customer_contact_id'], ['contractor', 'Contractor', 'contractor_id', 'contractor_contact_id'], ['consultant', 'Consultant', 'consultant_id', 'consultant_contact_id'], ['owner', 'Owner', 'owner_id', 'owner_contact_id'], ['client', 'Project client', 'client_id', 'client_contact_id'], ['pmc', 'PMC', 'pmc_id', 'pmc_contact_id']];
  const contactOpts = (cid) => lk.contacts.filter((k) => (cid && k.customer_id === cid) || (pid && k.project_id === pid)).map((k) => ({ value: k.id, label: k.name + (k.job_title ? ` (${k.job_title})` : '') }));
  const buildParties = () => {
    partiesBox.replaceChildren(h('div', { class: 'sec c1-sec' }, 'Project information & contacts'));
    const projCust = lk.project_customer_id || (order && order.customer_id) || null;
    const partyDefault = (role) => (lk.project_parties.find((x) => x.role === role) || {}).customer_id || null;
    const roleOf = { contractor: 'Contractor', consultant: 'Consultant', owner: 'Owner', client: 'Project client', pmc: 'PMC' };
    for (const [key, label, pk, ck] of ROWS) {
      const cid = pk ? (parties[key]?.party ? parties[key].party.get() : (order ? o[pk] : partyDefault(roleOf[key]))) : projCust;
      const party = pk ? combo({ options: lk.customers.map((c) => ({ value: c.id, label: custLabel(c) })), value: cid, placeholder: `Search ${label.toLowerCase()}…`, onChange: (v) => { cont.setOptions(contactOpts(Number(v) || null)); cont.set(''); } })
        : combo({ options: lk.customers.map((c) => ({ value: c.id, label: custLabel(c) })), value: cid, allowEmpty: false, required: true });
      if (!pk) { party.input.readOnly = true; party.input.classList.add('c1-ro'); }
      party.input.dir = 'auto';
      const cont = combo({ options: contactOpts(cid), value: parties[key]?.cont ? parties[key].cont.get() : o[ck], placeholder: 'Contact' });
      const add = btn('', 'plus', () => {
        const party_ = Number(party.get()) || null;
        if (!party_) return toast(`Choose the ${label.toLowerCase()} first`, 'err');
        modalForm({ title: `New contact for ${(lk.customers.find((c) => c.id === party_) || {}).name}`, size: 'wide', fields: [{ key: 'title', label: 'Title', type: 'select', options: L.titles || [] }, { key: 'name', label: 'Name', required: true, span: 4 }, { key: 'job_title', label: 'Job title', span: 3 }, { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email', type: 'email', span: 3 }],
          onSubmit: async (v) => { const r = await post('/api/contacts', { ...v, customer_id: party_ }); lk.contacts.push({ id: r.id, name: v.name, job_title: v.job_title, customer_id: party_ }); cont.setOptions(contactOpts(party_)); cont.set(r.id); toast('Contact added'); } });
      }, 'sm c1-plus', { title: 'Add a contact for this party' });
      parties[key] = { party, cont, pk, ck };
      partiesBox.append(h('div', { class: 'c1-prow' }, h('label', { class: 'lb' }, label), h('div', { class: 'c1-pc' }, party.el), h('div', { class: 'c1-pc' }, cont.el), add));
    }
  };
  const buildTerms = () => {
    fTerms = form([
      { type: 'section', label: 'Terms & conditions' },
      { key: 'payment_terms', label: 'Payment terms', type: 'select', options: lk.terms }, { key: 'currency', label: 'Currency', type: 'select', options: L.currencies || ['SAR'], allowEmpty: false }, { key: 'use_confirmations', label: 'Use available confirmations', type: 'checkbox' }, { key: 'show_prices', label: 'Show prices', type: 'checkbox' },
      { key: 'confirmation_id', label: 'Confirmation', type: 'combo', options: lk.confirmations.map((c) => ({ value: c.id, label: `${c.number} · ${fdate(c.conf_date)}${c.po_number ? ' · ' + c.po_number : ''}` })), span: 3, hint: 'The main confirmation this order is raised against.' },
      { key: 'sales_tax', label: 'Sales tax (%)', type: 'number', min: 0, max: 100 }, { key: 'discount_pct', label: 'Discount (%)', type: 'number', min: 0, max: 100 }, { key: 'track', label: 'Track this order', type: 'checkbox' },
    ], o);
    termsBox.replaceChildren(fTerms.el);
  };
  async function switchProject(v) {
    pid = v ? Number(v) : null; lk = await get('/api/orders-lookups' + (pid ? '?project_id=' + pid : ''));
    for (const k of Object.keys(parties)) delete parties[k];
    const keep = fInfo.get({ includeReadonly: false }); buildInfo(); for (const [k, val] of Object.entries(keep)) if (k !== 'project_id' && k in fInfo.ctl) fInfo.set(k, val);
    if (pid) { const p = projects.find((x) => x.value === pid); if (p) { fInfo.set('project_id', pid); fInfo.set('project_code', p.code || ''); fInfo.set('project_details', fInfo.ctl.project_details.get() || p.name || ''); } }
    buildParties(); buildTerms();
    const c = lk.project_customer_id && (lk.customers.find((x) => x.id === lk.project_customer_id) || {}); if (c && c.id) { const cust = await get('/api/customers/' + c.id); if (fTerms && cust.terms) fTerms.set('payment_terms', cust.terms); if (cust.discount != null) fTerms.set('discount_pct', cust.discount); }
  }
  buildInfo(); buildParties(); buildTerms();
  root.append(infoBox, partiesBox, termsBox);
  return {
    el: root,
    get() {
      const v = { ...fInfo.get(), ...fTerms.get() };
      for (const [, p] of Object.entries(parties)) { if (p.pk) v[p.pk] = Number(p.party.get()) || null; v[p.ck] = Number(p.cont.get()) || null; }
      if (order) v.project_id = order.project_id;
      delete v.number; delete v.project_code; delete v.project_label;
      return v;
    },
  };
}

// ---------- Team & additional info ----------
export async function teamTab(o, reload) {
  const team = await get(`/api/orders/${o.id}/team`);
  const ROLES = ['Supervisor', 'Field engineer', 'Operator', 'Surveyor', 'Driller', 'Driver', 'HSE officer', 'Project coordinator', 'Lab technician'];
  const f = form([
    { type: 'section', label: 'Additional information' },
    { key: 'supervisor_id', label: 'Supervisor / party chief', type: 'combo', options: empOptions(), span: 3 }, { key: 'special_requirements', label: 'Special requirements', span: 3 },
    { key: 'additional_info', label: 'Additional information', type: 'textarea', rows: 3, span: 6 }, { key: 'hse_notes', label: 'HSE / site safety notes', type: 'textarea', rows: 3, span: 6 },
  ], o);
  const tbody = h('tbody'); const rows = [];
  const addRow = (m = {}) => {
    const emp = combo({ options: empOptions(), value: m.employee_id, placeholder: 'Staff member' });
    const role = h('select', { class: 'inp sm' }, h('option', { value: '' }, '— role —'), ...[...new Set([...ROLES, m.role].filter(Boolean))].map((r) => h('option', { value: r, selected: r === m.role }, r)));
    const from = h('input', { type: 'date', class: 'inp sm', value: m.from_date || '' }), to = h('input', { type: 'date', class: 'inp sm', value: m.to_date || '' }), note = h('input', { class: 'inp sm', value: m.notes || '', placeholder: 'Notes' });
    const row = { emp, role, from, to, note }; rows.push(row);
    row.tr = h('tr', {}, h('td', { style: { minWidth: '210px' } }, emp.el), h('td', {}, role), h('td', {}, from), h('td', {}, to), h('td', {}, note), h('td', {}, btn('', 'trash', () => { rows.splice(rows.indexOf(row), 1); row.tr.remove(); }, 'sm ghost danger', { title: 'Remove from team' })));
    tbody.append(row.tr);
  };
  team.forEach(addRow);
  const msg = errMsg();
  const dis = !can('write');
  const el = h('div', {}, f.el, h('div', { class: 'sec c1-sec' }, 'Team members / crew assigned'),
    h('div', { class: 'c1-scroll' }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Staff member', 'Role on this order', 'From', 'To', 'Notes', ''].map((x) => h('th', {}, x)))), tbody)),
    dis ? null : h('div', { style: { marginTop: '8px' } }, btn('Add team member', 'plus', () => addRow(), 'sm'), btn('Add the crew of the services', 'users', async () => { const plan = await get(`/api/orders/${o.id}/plan`); const have = new Set(rows.map((r) => Number(r.emp.get()))); for (const c of plan.crew) if (!have.has(c.id)) addRow({ employee_id: c.id, role: 'Field engineer' }); }, 'sm', { title: 'Add everyone who performs a service of this order' })),
    dis ? null : saveBar(msg, btn('Save team & information', 'check', async () => {
      msg.textContent = '';
      try {
        await put('/api/orders/' + o.id, f.get());
        await put(`/api/orders/${o.id}/team`, { members: rows.map((r) => ({ employee_id: Number(r.emp.get()) || null, role: r.role.value || null, from_date: r.from.value || null, to_date: r.to.value || null, notes: r.note.value || null })) });
        toast('Team and additional information saved'); reload();
      } catch (e) { msg.textContent = e.message; }
    }, 'primary')));
  if (dis) el.querySelectorAll('input,select,textarea').forEach((x) => (x.disabled = true));
  return el;
}

// ---------- Plan & coordination ----------
export async function planTab(o, reload) {
  const plan = await get(`/api/orders/${o.id}/plan`);
  const lk = await get('/api/orders-lookups?project_id=' + o.project_id);
  const f = form([
    { type: 'section', label: 'Mobilization' },
    { key: 'mobilization_start', label: 'Planned mobilization start', type: 'date' }, { key: 'mobilization_end', label: 'Planned demobilization', type: 'date' }, { key: 'site_contact_id', label: 'Site contact', type: 'combo', options: lk.contacts.filter((k) => k.customer_id === o.customer_id || k.project_id === o.project_id).map((k) => ({ value: k.id, label: k.name })) },
    { type: 'section', label: 'Access & permits' },
    { key: 'access_permits', label: 'Access permits', type: 'textarea', rows: 2, span: 4 }, { key: 'permit_expiry', label: 'Permit valid until', type: 'date' }, { key: 'access_notes', label: 'Access notes', span: 6 },
    { type: 'section', label: 'Coordination & equipment plan' },
    { key: 'coordination_notes', label: 'Coordination notes', type: 'textarea', rows: 3, span: 6 }, { key: 'equipment_plan', label: 'Equipment plan', type: 'textarea', rows: 3, span: 6 },
  ], o);
  const msg = errMsg(); const dis = !can('write');
  const w = plan.window;
  const side = h('div', { class: 'c1-side' },
    h('div', { class: 'panel-kv' }, h('h5', {}, 'Planned from the service lines'), h('dl', {}, h('dt', {}, 'First scheduled'), h('dd', {}, fdate(w.first_sched) || '—'), h('dt', {}, 'Last scheduled'), h('dd', {}, fdate(w.last_sched) || '—'), h('dt', {}, 'Crew'), h('dd', {}, String(plan.crew.length)), h('dt', {}, 'Instruments'), h('dd', {}, String(plan.equipment.length)))),
    h('div', { class: 'panel-kv' }, h('h5', {}, 'Instruments assigned to the activities'), plan.equipment.length ? h('div', { class: 'col gap-s' }, plan.equipment.map((e) => h('div', {}, h('a', { href: '#/equipment/' + e.id }, e.asset_tag), ' ', h('small', { class: 'muted' }, e.description), e.next_cal && e.next_cal < today() ? h('span', { class: 'chip red', style: { marginLeft: '6px' } }, 'calibration due') : null))) : h('span', { class: 'muted' }, 'None linked yet. Link instruments on each activity (Equipment tab).')),
    w.first_sched && f.ctl.mobilization_start.get() && f.ctl.mobilization_start.get() > w.first_sched ? alertBox('warn', icon('alert'), 'Mobilization starts after the first scheduled service.') : null);
  const el = h('div', { class: 'c1-two' }, h('div', {}, f.el, dis ? null : saveBar(msg, btn('Fill from the schedule', 'cal', () => { if (w.first_sched) f.set('mobilization_start', addDays(w.first_sched, -1)); if (w.last_sched) f.set('mobilization_end', addDays(w.last_sched, 1)); }, 'sm'), btn('Save plan', 'check', async () => { msg.textContent = ''; try { await put('/api/orders/' + o.id, f.get()); toast('Plan saved'); reload(); } catch (e) { msg.textContent = e.message; } }, 'primary'))), side);
  if (dis) el.querySelectorAll('.fgrid input,.fgrid select,.fgrid textarea').forEach((x) => (x.disabled = true));
  return el;
}

// ---------- Boreholes ----------
const bhRow = (b) => [h('b', { class: 'mono' }, b.code), b.location || '', b.method || '', num(b.planned_depth, 1), num(b.drilled_depth, 1), chip('bh', b.status), b.rig || '', b.driller_name || ''];
export async function boreholesTab(o, reload) {
  const d = await get(`/api/orders/${o.id}/boreholes`);
  const link_ = () => {
    if (!d.available.length) return toast('This project has no other boreholes to link', 'err');
    const sel = new Set();
    modal({ title: `Link existing boreholes to ${o.number}`, size: 'wide', body: h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, 'Boreholes of this project that belong to no order, or to another order. Linking moves the borehole to this order.'),
      h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['', 'Code', 'Location', 'Method', 'Planned (m)', 'Status', 'Currently on'].map((x) => h('th', {}, x)))), h('tbody', {}, d.available.map((b) => h('tr', {}, h('td', {}, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? sel.add(b.id) : sel.delete(b.id)) })), h('td', { class: 'mono' }, b.code), h('td', {}, b.location || ''), h('td', {}, b.method || ''), h('td', { class: 'num' }, num(b.planned_depth, 1)), h('td', {}, chip('bh', b.status)), h('td', {}, b.other_order || '—')))))),
      buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Link selected', cls: 'primary', onClick: async () => { if (!sel.size) throw new Error('Tick at least one borehole'); await put(`/api/orders/${o.id}/boreholes`, { link: [...sel] }); toast(`${sel.size} borehole(s) linked`); reload(); } }] });
  };
  const unlink = async (b) => { try { await put(`/api/orders/${o.id}/boreholes`, { unlink: [b.id] }); toast(`${b.code} unlinked`); reload(); } catch (e) { fail(e); } };
  const tot = d.linked.reduce((s, b) => ({ p: s.p + (b.planned_depth || 0), d: s.d + (b.drilled_depth || 0) }), { p: 0, d: 0 });
  return h('div', {}, h('div', { class: 'row wrap', style: { marginBottom: '10px' } }, h('span', { class: 'muted' }, `${d.linked.length} borehole(s) · planned ${num(tot.p, 1)} m · drilled ${num(tot.d, 1)} m`), h('span', { class: 'grow' }), can('write') ? btn('Link existing borehole', 'link', link_, 'primary sm') : null, h('a', { class: 'btn sm', href: '#/drilling' }, icon('drill'), 'Open drilling register')),
    d.linked.length ? h('div', { class: 'c1-scroll' }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Code', 'Location', 'Method', 'Planned (m)', 'Drilled (m)', 'Status', 'Rig', 'Driller', ''].map((x, i) => h('th', { class: [3, 4].includes(i) ? 'num' : '' }, x)))), h('tbody', {}, d.linked.map((b) => h('tr', {}, ...bhRow(b).map((c, i) => h('td', { class: [3, 4].includes(i) ? 'num' : '' }, c)), h('td', {}, can('write') ? btn('', 'x', () => unlink(b), 'sm ghost danger', { title: 'Unlink from this order' }) : null)))))) : alertBox('info', icon('info'), 'No boreholes are linked to this order. Link the project\'s existing boreholes (drilling register) to follow them from here.'));
}

// ---------- Drilling schedule ----------
export async function drillingTab(o, reload) {
  const d = await get(`/api/orders/${o.id}/boreholes`);
  const bh = d.linked;
  if (!bh.length) return alertBox('info', icon('info'), 'No drilling tasks are linked yet. Link boreholes on the Boreholes tab, then plan their dates here.');
  const dated = bh.filter((b) => b.start_date);
  const min = dated.length ? dated.map((b) => b.start_date).sort()[0] : today();
  const max = dated.length ? dated.map((b) => b.end_date || b.start_date).sort().pop() : addDays(min, 14);
  const span = Math.max(1, (Date.parse(max) - Date.parse(min)) / 864e5 + 1);
  const dis = !can('write');
  const save = async (b, s, e) => { try { await put('/api/boreholes/' + b.id, { start_date: s.value || null, end_date: e.value || null }); toast(`${b.code} dates saved`); reload(); } catch (er) { fail(er); } };
  const rows = bh.map((b) => {
    const s = h('input', { type: 'date', class: 'inp sm', value: b.start_date || '', disabled: dis }), e = h('input', { type: 'date', class: 'inp sm', value: b.end_date || '', disabled: dis });
    s.onchange = e.onchange = () => save(b, s, e);
    const off = b.start_date ? ((Date.parse(b.start_date) - Date.parse(min)) / 864e5 / span) * 100 : 0, w = b.start_date ? Math.max(1.5, (((Date.parse(b.end_date || b.start_date) - Date.parse(b.start_date)) / 864e5 + 1) / span) * 100) : 0;
    const tone = { planned: 'var(--blue)', drilling: 'var(--orange)', completed: 'var(--green)', abandoned: 'var(--red)' }[b.status] || 'var(--blue)';
    return h('tr', {}, h('td', {}, h('b', { class: 'mono' }, b.code), h('div', { class: 'muted c1-s' }, b.location || '')), h('td', {}, chip('bh', b.status)), h('td', {}, `${num(b.drilled_depth, 1)} / ${num(b.planned_depth, 1)} m`), h('td', {}, [b.rig, b.driller_name].filter(Boolean).join(' · ') || '—'), h('td', {}, s), h('td', {}, e),
      h('td', { class: 'c1-gantt' }, b.start_date ? h('div', { class: 'c1-bar', style: { left: off + '%', width: Math.min(w, 100 - off) + '%', background: tone }, title: `${b.start_date} → ${b.end_date || '…'}` }) : h('span', { class: 'muted c1-s' }, 'not scheduled')));
  });
  return h('div', {}, h('div', { class: 'row', style: { marginBottom: '8px' } }, h('span', { class: 'muted' }, `${dated.length} of ${bh.length} scheduled · ${fdate(min)} to ${fdate(max)}`), h('span', { class: 'grow' }), h('a', { class: 'btn sm', href: '#/drilling' }, icon('drill'), 'Drilling register')),
    h('div', { class: 'c1-scroll' }, h('table', { class: 'qtable c1-drill' }, h('thead', {}, h('tr', {}, ['Borehole', 'Status', 'Depth', 'Rig / driller', 'Start', 'End', `Timeline (${fdate(min)} → ${fdate(max)})`].map((x) => h('th', {}, x)))), h('tbody', {}, rows))));
}

// ---------- Published contacts ----------
export async function contactsTab(o, reload) {
  const [cs, lk] = await Promise.all([get(`/api/orders/${o.id}/contacts`), get('/api/orders-lookups?project_id=' + o.project_id)]);
  const partyIds = new Set([o.customer_id, o.contractor_id, o.consultant_id, o.owner_id, o.client_id, o.pmc_id].filter(Boolean));
  const opts = () => lk.contacts.filter((k) => partyIds.has(k.customer_id) || k.project_id === o.project_id).map((k) => ({ value: k.id, label: `${k.name}${k.job_title ? ' (' + k.job_title + ')' : ''}${k.email ? ' · ' + k.email : ''}` }));
  const ROLES = ['Report recipient', 'Invoice recipient', 'Site contact', 'Copy (CC)', 'Project manager'];
  const tbody = h('tbody'); const rows = [];
  const addRow = (c = {}) => {
    const ct = combo({ options: opts(), value: c.contact_id, placeholder: 'Contact' });
    const role = h('select', { class: 'inp sm' }, ...ROLES.map((r) => h('option', { selected: r === (c.role || 'Report recipient') }, r)));
    const pub = h('input', { type: 'checkbox', checked: c.publish_reports !== 0, 'aria-label': 'Publish approved reports to this contact' });
    const note = h('input', { class: 'inp sm', value: c.notes || '', placeholder: 'Notes' });
    const row = { ct, role, pub, note }; rows.push(row);
    row.tr = h('tr', {}, h('td', { style: { minWidth: '260px' } }, ct.el), h('td', {}, role), h('td', { style: { textAlign: 'center' } }, pub), h('td', {}, note), h('td', {}, btn('', 'trash', () => { rows.splice(rows.indexOf(row), 1); row.tr.remove(); }, 'sm ghost danger')));
    tbody.append(row.tr);
  };
  cs.forEach(addRow);
  const msg = errMsg(); const dis = !can('write');
  const newContact = () => modalForm({ title: 'New contact', size: 'wide', fields: [{ key: 'name', label: 'Name', required: true, span: 3 }, { key: 'job_title', label: 'Job title', span: 3 }, { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email', type: 'email', span: 4 }],
    onSubmit: async (v) => { const r = await post('/api/contacts', { ...v, customer_id: o.customer_id }); lk.contacts.push({ id: r.id, name: v.name, job_title: v.job_title, customer_id: o.customer_id, email: v.email }); addRow({ contact_id: r.id }); toast('Contact added to the list'); } });
  const el = h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, 'Contacts that receive the approved reports of this order (published contacts). Reports are published to the contacts that are ticked once they are approved.'),
    h('div', { class: 'c1-scroll' }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Contact', 'Role', 'Publish reports', 'Notes', ''].map((x) => h('th', {}, x)))), tbody)),
    dis ? null : h('div', { style: { marginTop: '8px' } }, btn('Add contact', 'plus', () => addRow(), 'sm'), btn('New contact…', 'user', newContact, 'sm')),
    dis ? null : saveBar(msg, btn('Save published contacts', 'check', async () => { msg.textContent = ''; try { await put(`/api/orders/${o.id}/contacts`, { contacts: rows.map((r) => ({ contact_id: Number(r.ct.get()) || null, role: r.role.value, publish_reports: r.pub.checked, notes: r.note.value || null })) }); toast('Published contacts saved'); reload(); } catch (e) { msg.textContent = e.message; } }, 'primary')));
  if (dis) el.querySelectorAll('input,select').forEach((x) => (x.disabled = true));
  return el;
}

// ---------- Report packager ----------
export async function packagerTab(o) {
  const d = await get(`/api/orders/${o.id}/packager`);
  const sel = new Set(); const sumEl = h('span', { class: 'muted' });
  const idsQ = () => [...sel].join(',');
  const sum = () => { const pages = d.reports.filter((r) => sel.has(r.id)).reduce((s, r) => s + r.files.reduce((a, f) => a + (f.pages || 0), 0), 0); sumEl.textContent = sel.size ? `${sel.size} report(s) selected${pages ? ' · ' + pages + ' PDF pages' : ''}` : 'Tick the approved reports to put in the package.'; for (const b of [bBinder, bZip, bList]) b.classList.toggle('disabled', !sel.size); };
  const boxes = [];
  const tbody = h('tbody', {}, d.reports.map((r) => {
    const ok = r.status === 'approved';
    const cb = h('input', { type: 'checkbox', disabled: !ok, title: ok ? '' : 'Only approved reports can be packaged', 'aria-label': 'Select ' + r.number, onchange: (e) => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); sum(); } }); boxes.push([cb, r]);
    return h('tr', { class: ok ? '' : 'muted' }, h('td', {}, cb), h('td', { class: 'mono' }, h('b', {}, r.number)), h('td', {}, r.title || r.service), h('td', {}, repChip(r)), h('td', {}, passChip(r.pass_fail) || ''), h('td', {}, fdate(r.report_date)), h('td', {}, r.approved_by ? `${r.approved_by} ${fdate(r.approved_at)}` : ''),
      h('td', {}, r.files.length ? r.files.map((f) => h('div', {}, h('a', { href: `/files/${f.id}`, target: '_blank', rel: 'noopener' }, f.name), h('small', { class: 'muted' }, f.pages ? ` · ${f.pages} p` : ''))) : h('span', { class: 'muted' }, 'written in Alpha')), h('td', {}, btn('', 'eye', () => openDocViewer(r.id), 'sm ghost', { title: 'Open in the viewer' })));
  }));
  const guard = (fn) => (e) => { e.preventDefault(); if (!sel.size) return toast('Tick at least one approved report', 'err'); fn(); };
  const bBinder = h('a', { class: 'btn primary', href: '#', onclick: guard(() => window.open(`/print/binder/${o.id}?ids=${idsQ()}`, '_blank')) }, icon('print'), 'Print binder');
  const bZip = h('a', { class: 'btn', href: '#', onclick: guard(() => { location.href = `/api/orders/${o.id}/packager.zip?ids=${idsQ()}`; }) }, icon('download'), 'Download ZIP of files');
  const bList = h('a', { class: 'btn', href: '#', onclick: guard(() => downloadCsv(o.number + '-report-list', [{ key: 'number', label: 'Report no.' }, { key: 'title', label: 'Title' }, { key: 'report_date', label: 'Report date' }, { key: 'pass_fail', label: 'Pass/Fail' }, { key: 'status_label', label: 'Status' }, { key: 'approved_by', label: 'Approved by' }, { key: 'files', label: 'Files', csv: (r) => r.files.map((f) => f.name).join(' | ') }], d.reports.filter((r) => sel.has(r.id)))) }, icon('list'), 'Download list');
  const all = () => { const on = boxes.some(([c]) => !c.disabled && !c.checked); boxes.forEach(([c, r]) => { if (!c.disabled) { c.checked = on; on ? sel.add(r.id) : sel.delete(r.id); } }); sum(); };
  sum();
  return h('div', {}, h('p', { class: 'muted', style: { marginTop: 0 } }, 'Choose the approved reports of this order and merge them into one printable binder (cover, contents and every report with its approval stamp), or download the report files as one ZIP with a contents list.'),
    h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, btn('Select / clear all approved', 'check', all, 'sm'), sumEl, h('span', { class: 'grow' }), bBinder, bZip, bList),
    d.reports.length ? h('div', { class: 'c1-scroll' }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['', 'Report no.', 'Title', 'Status', 'Result', 'Report date', 'Approved by', 'Files', ''].map((x) => h('th', {}, x)))), tbody)) : alertBox('info', icon('info'), 'No reports have been created for this order yet.'));
}
