// Service lines of an order: add from confirmation, edit service (Service Line / Service Actions), set dates, create report.
import { h, icon, api, get, post, put, del, toast, fail, confirmBox, modal, num, money, fdate, fdt, today } from '../util.js';
import { form, modalForm } from '../form.js';
import { state, can, empOptions } from '../state.js';
import { btn, alertBox } from '../ui.js';
import { openFiles } from '../files.js';
import { openDocViewer, popMenu, repChip, repLabel } from './docviewer.js';

const LOCATIONS = ['In-situ', 'Laboratory', 'Office', 'Site (outdoor)', 'Offshore'];
const opt = (a) => a.map((x) => ({ value: x, label: x }));

// ---------- Add service > Select from confirmation ----------
export async function openAddService(o, { preselect = null, onDone } = {}) {
  let lines = await get(`/api/orders/${o.id}/available2`);
  if (!lines.length) { modal({ title: 'Select from confirmation', body: alertBox('warn', 'This project has no approved confirmation lines yet. Create a confirmation from an approved quotation (or a direct confirmation), then approve it in contract review.'), buttons: [{ label: 'Close', onClick: () => {} }] }); return; }
  const perf = form([{ key: 'performed_by', label: 'Assign all to (optional)', type: 'combo', options: empOptions(), span: 2 }, { key: 'sched_start', label: 'Schedule @ (all ticked)', type: 'date' }, { key: 'sched_end', label: 'Schedule end (all ticked)', type: 'date' }], {});
  const confs = [...new Map(lines.map((l) => [l.confirmation_id, l.conf_number])).entries()];
  const confSel = h('select', { class: 'inp sm', 'aria-label': 'Confirmation' }, h('option', { value: '' }, 'All confirmations'), ...confs.map(([id, n]) => h('option', { value: id }, n)));
  const find = h('input', { class: 'inp sm', placeholder: 'Find service…', 'aria-label': 'Find service', style: { maxWidth: '200px' } });
  const tbody = h('tbody'), foot = h('div', { class: 'muted c1-addsum' });
  let rows = new Map();
  const bad = (r, msg) => { r.qty.classList.toggle('c1-bad', !!msg); r.qty.title = msg || ''; return msg; };
  const check = (r) => {
    const q = r.qty.value === '' ? null : Number(r.qty.value);
    if (q != null && q < 0) return bad(r, 'Quantity cannot be negative');
    if (q != null && r.l.remaining != null && q > r.l.remaining + 1e-9) return bad(r, `Only ${num(r.l.remaining)} ${r.l.unit || ''} remain in the confirmation`);
    return bad(r, '');
  };
  const sum = () => { let n = 0, v = 0; for (const r of rows.values()) if (r.cb.checked) { n++; v += (Number(r.qty.value) || 0) * (r.l.unit_price || 0); } foot.textContent = n ? `${n} service(s) ticked · ${money(v)} registered value` : 'Tick the services to register now and enter the quantity for this phase.'; };
  const filter = () => { const t = find.value.trim().toLowerCase(), c = confSel.value; for (const r of rows.values()) r.tr.classList.toggle('hidden', !!(c && String(r.l.confirmation_id) !== c) || !!(t && !`${r.l.description} ${r.l.service_code || ''} ${r.l.conf_number}`.toLowerCase().includes(t))); };
  confSel.onchange = filter; find.oninput = filter;
  function build() {
    const keep = new Map([...rows].map(([id, r]) => [id, r.cb.checked]));
    rows = new Map(); tbody.replaceChildren();
    for (const l of lines) {
      const rem = l.remaining, full = rem != null && rem <= 0;
      const cb = h('input', { type: 'checkbox', disabled: full, checked: !full && (keep.get(l.id) || preselect === l.id) });
      const qty = h('input', { type: 'number', step: 'any', min: 0, class: 'inp sm c1-qty', disabled: full, placeholder: rem == null ? 'Qty' : '', 'aria-label': 'Quantity now' });
      const s1 = h('input', { type: 'date', class: 'inp sm', disabled: full, 'aria-label': 'Schedule @' }), ex = h('input', { type: 'date', class: 'inp sm', disabled: full, 'aria-label': 'Expected report' });
      const r = { l, cb, qty, s1, ex };
      cb.onchange = () => { if (cb.checked && qty.value === '') qty.value = rem == null ? 1 : rem; check(r); sum(); };
      qty.oninput = () => { if (qty.value !== '' && !cb.checked) cb.checked = true; check(r); sum(); };
      r.tr = h('tr', { class: full ? 'muted' : '' },
        h('td', {}, cb), h('td', {}, h('b', { class: 'mono' }, l.conf_number), h('div', { class: 'muted c1-s' }, `${fdate(l.conf_date)}${l.po_number ? ' · ' + l.po_number : ''}`)), h('td', { class: 'mono' }, l.service_code || ''),
        h('td', {}, h('b', {}, l.description), l.phases ? h('div', { class: 'muted c1-s' }, `${l.phases} earlier registration(s) · next is phase ${l.phases + 1}`) : null), h('td', {}, l.service_method || ''), h('td', {}, l.unit || ''),
        h('td', { class: 'num' }, rem == null ? 'Open' : num(l.quantity)), h('td', { class: 'num c1-rem' }, rem == null ? '∞' : full ? 'fully registered' : num(rem)), h('td', { style: { width: '110px' } }, qty), h('td', { class: 'num' }, money(l.unit_price)),
        h('td', { style: { width: '140px' } }, s1), h('td', { style: { width: '140px' } }, ex));
      rows.set(l.id, r); tbody.append(r.tr);
      if (cb.checked && qty.value === '') qty.value = rem == null ? 1 : rem;
    }
    filter(); sum();
  }
  build();
  const insert = async () => {
    const pf = perf.get(); const items = [];
    for (const r of rows.values()) {
      if (!r.cb.checked) continue;
      const m = check(r); if (m) throw new Error(`${r.l.description}: ${m}`);
      items.push({ confirmation_line_id: r.l.id, quantity: r.qty.value === '' ? 0 : Number(r.qty.value), sched_start: r.s1.value || pf.sched_start || null, sched_end: r.s1.value && !pf.sched_end ? null : pf.sched_end || null, expected_report: r.ex.value || null, performed_by: pf.performed_by });
    }
    if (!items.length) throw new Error('Tick at least one service');
    await post(`/api/orders/${o.id}/items`, { items });
    toast(`${items.length} service line(s) added, each with its own report number`);
    onDone && onDone();
    lines = await get(`/api/orders/${o.id}/available2`); preselect = null; build();
  };
  modal({
    title: `Select from confirmation · ${o.number}`, size: 'xl',
    body: h('div', {}, h('p', { class: 'muted', style: { margin: '0 0 10px' } }, 'The services agreed in the approved confirmation. Enter the quantity to register now (up to the remaining quantity). You can register the rest later as another phase: every registration is its own line with its own report number.'),
      h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, confSel, find, h('span', { class: 'grow' }), btn('Select all', 'check', () => { for (const r of rows.values()) if (!r.cb.disabled && !r.tr.classList.contains('hidden')) { r.cb.checked = true; r.cb.onchange(); } }, 'sm'), btn('Clear', 'x', () => { for (const r of rows.values()) { r.cb.checked = false; r.qty.value = ''; check(r); } sum(); }, 'sm')),
      perf.el, h('div', { class: 'c1-scroll', style: { marginTop: '12px' } }, h('table', { class: 'qtable c1-addtbl' }, h('thead', {}, h('tr', {}, ['', 'Confirmation', 'S/T ID', 'Service / test description', 'Method', 'Unit', 'Confirmed', 'Rem. qty', 'Qty now', 'C. price', 'Schedule @', 'Expected report'].map((x, i) => h('th', { class: [6, 7, 9].includes(i) ? 'num' : '' }, x)))), tbody)), foot),
    buttons: [{ label: 'Close', onClick: () => {} }, { label: 'Insert', icon: 'plus', onClick: async () => { await insert(); return false; }, closes: false }, { label: 'Insert & close', cls: 'primary', onClick: insert }],
  });
}

// ---------- Set schedule / Set service performed ----------
const names = (rows) => (rows.length === 1 ? rows[0].report_no : `${rows.length} service lines`);
export function openSetSchedule(rows, onDone) {
  if (!rows.length) return toast('Select at least one service line', 'err');
  modalForm({
    title: 'Set schedule', size: 'wide', submit: 'OK', values: { sched_start: rows[0].sched_start, sched_end: rows[0].sched_end, scheduled_by: rows[0].scheduled_by },
    fields: [{ type: 'section', label: `Planning for ${names(rows)} (optional, not mandatory)` }, { key: 'sched_start', label: 'Date schedule start', type: 'date', required: true }, { key: 'sched_end', label: 'Date schedule completed', type: 'date' }, { key: 'scheduled_by', label: 'Scheduled by', type: 'combo', options: empOptions() },
      { key: 'performed_by', label: 'Assign to (field engineer)', type: 'combo', options: empOptions(), span: 3, hint: 'Leave empty to keep the current assignment' }],
    onSubmit: async (v) => { const data = Object.fromEntries(Object.entries(v).filter(([, x]) => x)); await post('/api/order-items/bulk', { ids: rows.map((r) => r.id), data }); toast('Schedule set'); onDone(); },
  });
}
export function openSetPerformed(rows, onDone) {
  if (!rows.length) return toast('Select at least one service line', 'err');
  const one = rows.length === 1 ? rows[0] : null;
  modalForm({
    title: 'Set service performed', size: 'wide', submit: 'OK', values: { actual_start: one?.actual_start, actual_end: one?.actual_end || today(), performed_by: one?.performed_by, actual_qty: one?.actual_qty },
    fields: [{ type: 'section', label: `Actual work for ${names(rows)}` }, { key: 'actual_start', label: 'Date test start', type: 'date', required: true }, { key: 'actual_end', label: 'Date test completed', type: 'date', required: true }, { key: 'performed_by', label: 'Performed by', type: 'combo', options: empOptions(), required: true },
      one ? { key: 'actual_qty', label: `Actual completed quantity (${one.unit || ''})`, type: 'number', min: 0, hint: `Registered ${num(one.quantity)}. This quantity flows to the bill of quantity.` } : { type: 'section', label: 'The actual quantity defaults to the registered quantity of each line; adjust a line afterwards if site conditions differed.' }],
    onSubmit: async (v) => { const data = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== '')); await post('/api/order-items/bulk', { ids: rows.map((r) => r.id), data }); toast('Service performed dates saved'); onDone(); },
  });
}

// ---------- Create report ----------
export function openCreateReport(line, onDone) {
  if (!line.actual_end) { toast('Complete the service first (Set Dates > Set service performed), then create its report', 'err'); return; }
  const fileInp = h('input', { type: 'file', accept: '.pdf,.doc,.docx,.xls,.xlsx,application/pdf', 'aria-label': 'Report file' });
  const fileBox = h('div', { class: 'c1-file' }, h('label', { class: 'lb' }, 'Report file (PDF, Word or Excel) *'), fileInp, h('div', { class: 'hint muted' }, 'Attach the combined report. Header and footer should already be in the file; leave 3-4 cm free at the bottom of the last page for the approval stamp.'));
  const sum = (src) => { fileBox.classList.toggle('hidden', src !== 'attach'); };
  modalForm({
    title: `Create report · ${line.report_no}`, size: 'wide', submit: 'Create report',
    values: { title: line.report_title || `Report - ${line.description}`, report_date: line.report_date_set || today(), source: 'attach', cycle_used: '[REPORT]: Standard (Check > Final approval)' },
    fields: [
      { key: 'source', label: 'How is the report prepared?', type: 'select', required: true, allowEmpty: false, options: [{ value: 'attach', label: 'Attach a PDF / Word / Excel file' }, { value: 'write', label: 'Write the report in Alpha' }], span: 3, onChange: (v) => sum(v) },
      { key: 'report_date', label: 'Date reported', type: 'date', required: true }, { key: 'title', label: 'Report title', required: true, span: 4 }, { key: 'pass_fail', label: 'Result', type: 'select', options: ['Pass', 'Fail', 'N/A'], emptyLabel: 'Not decided yet' },
      { key: 'summary', label: 'Summary of findings', type: 'textarea', rows: 6, span: 6, show: (v) => v.source === 'write', placeholder: 'Describe the survey, the interpretation and the conclusions…' },
      { key: 'cycle_used', label: 'Approval cycle', type: 'select', options: ['[REPORT]: Standard (Check > Final approval)', '[REPORT]: Single-step approval'], allowEmpty: false, span: 3 }, { key: 'hide_header', label: 'Hide header and footer', type: 'checkbox' }, { key: 'hide_signatory', label: 'Hide signatory / manual', type: 'checkbox' },
    ],
    extra: fileBox,
    onSubmit: async (v) => {
      const f = fileInp.files[0];
      if (v.source === 'attach') { if (!f) throw new Error('Choose the report file to attach'); if (f.size > 60 * 1048576) throw new Error('The file is larger than 60 MB'); }
      const kind = v.source === 'write' ? 'written' : /\.pdf$/i.test(f.name) ? 'pdf' : /\.docx?$/i.test(f.name) ? 'word' : /\.xlsx?$/i.test(f.name) ? 'excel' : 'other';
      const r = await post(`/api/order-items/${line.id}/report`, { title: v.title, report_date: v.report_date, summary: v.source === 'write' ? v.summary : null, pass_fail: v.pass_fail, report_kind: kind, cycle_used: v.cycle_used, hide_header: v.hide_header, hide_signatory: v.hide_signatory });
      if (v.source === 'attach') {
        const fd = new FormData(); fd.append('entity', 'report'); fd.append('entity_id', r.id); fd.append('category', 'Report'); fd.append('file', f, f.name);
        try { await api('POST', '/api/files', fd, true); } catch (e) { toast('The report was created but the file could not be attached: ' + e.message, 'err'); onDone && onDone(r.id); return; }
      }
      toast(`Report ${line.report_no} created: ${kind === 'pdf' ? 'PDF CREATED' : 'ORIGINAL CREATED'}. Submit it for approval when it is final.`);
      onDone && onDone(r.id);
    },
  });
  sum('attach');
}

// ---------- shared Actions menu items for a service line ----------
export function serviceActionItems(line, { onDone, close } = {}) {
  const hasRep = !!line.report_id, st = line.report_status;
  const done = () => { close && close(); onDone && onDone(); };
  return [
    { label: 'Create report', icon: 'plus', disabled: hasRep || !can('write'), title: hasRep ? 'A report already exists' : !line.actual_end ? 'Set the service performed first' : '', onClick: () => { close && close(); openCreateReport(line, () => onDone && onDone()); } },
    { label: 'Refresh report', icon: 'refresh', disabled: !hasRep, onClick: () => { onDone && onDone(); toast('Report status refreshed'); } },
    { label: 'Delete report', icon: 'trash', disabled: !hasRep || !['created', 'declined'].includes(st) || !can('delete'), title: hasRep && !['created', 'declined'].includes(st) ? 'Only a draft or declined report can be deleted' : '', onClick: async () => { if (await confirmBox('Delete report', `Delete the report of ${line.report_no}? The service stays performed and you can create the report again.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/reports/' + line.report_id); toast('Report deleted'); done(); } catch (e) { fail(e); } } } },
    { sep: true },
    { label: 'Open / preview…', icon: 'eye', disabled: !hasRep, onClick: () => openDocViewer(line.report_id, { onChange: () => onDone && onDone() }) },
    { label: 'Print…', icon: 'print', disabled: !hasRep, onClick: () => window.open(`/print/report/${line.report_id}`, '_blank') },
    { label: 'Open PDF', icon: 'file', disabled: !hasRep, onClick: async () => { try { const v = await get(`/api/reports/${line.report_id}/viewer`); if (v.primary) window.open(`/files/${v.primary.id}`, '_blank'); else window.open(v.preview.url, '_blank'); } catch (e) { fail(e); } } },
  ];
}

// ---------- Edit service ----------
export async function openEditService(lineId, { onDone, tab = 0 } = {}) {
  const L = await get(`/api/order-lines/${lineId}`);
  const rep = L.report_id ? await get(`/api/reports/${L.report_id}/viewer`) : null;
  const locked = !!L.invoiced || !can('write');
  const repEditable = !!rep && ['created', 'declined'].includes(rep.status) && can('write');
  const svc = (state.meta.services || []).find((s) => s.id === L.service_id);
  const units = [...new Set([...(state.meta.lookups.units || []), L.unit].filter(Boolean))];
  const locs = [...new Set([...LOCATIONS, L.location, L.sub_location].filter(Boolean))];
  const ro = (f) => ({ ...f, readonly: true });
  const lk = locked;
  const values = {
    ...L, service_name: svc ? svc.short_name || svc.description : L.description, subtotal: money((L.quantity || 0) * (L.unit_price || 0)), unit_price_t: money(L.unit_price), confirmation_text: [L.confirmation_number, L.conf_date ? 'dated ' + fdate(L.conf_date) : '', L.po_number ? 'P.O ' + L.po_number : ''].filter(Boolean).join('; '),
    performed_by_a: L.performed_by, report_file: rep && rep.files.length ? rep.files.map((f) => f.name).join(', ') : '', report_status_text: rep ? repLabel(rep) : 'No report yet', pass_fail: rep ? rep.pass_fail : null,
    hide_header: rep ? !!rep.hide_header : false, hide_signatory: rep ? !!rep.hide_signatory : false, cycle_used: rep ? rep.cycle_used : null, rep_by: rep ? rep.reported_by || rep.created_by : '', rep_created: rep ? fdt(rep.created_at) : '',
    rep_checked_by: rep ? rep.checked_by_name || rep.checked_by : '', rep_checked: rep ? fdt(rep.checked_at) : '', rep_approved_by: rep ? rep.approved_by_name || rep.approved_by : '', rep_approved: rep ? fdt(rep.approved_at) : '', rep_created_by: rep ? rep.created_by_name || rep.created_by : '',
  };
  const f = form([
    { type: 'tab', label: 'Service Line' },
    { type: 'section', label: 'Service information' },
    ro({ key: 'service_code', label: 'Service Id' }), ro({ key: 'alt_service_id', label: 'A. Service Id' }), ro({ key: 'service_name', label: 'Service Name' }),
    { key: 'description', label: 'Service Desc.', required: true, span: 4, readonly: lk }, { key: 'reportable', label: 'Reportable', type: 'checkbox', readonly: lk || !can('config') },
    { key: 'depth', label: 'Depth (m)', type: 'number', min: 0, readonly: lk }, { key: 'unit', label: 'Unit', type: 'select', options: units, required: true, allowEmpty: false, readonly: lk },
    { key: 'quantity', label: `Quantity${L.confirmed_qty != null ? ` (confirmed ${num(L.confirmed_qty)})` : ''}`, type: 'number', min: 0, required: true, readonly: lk, onChange: (v, api) => api.set('subtotal', money((Number(v) || 0) * (L.unit_price || 0))) },
    { key: 'lump_sum', label: 'Lump sum', type: 'checkbox', readonly: true }, ro({ key: 'unit_price_t', label: 'Price' }), ro({ key: 'subtotal', label: 'Subtotal' }), { key: 'price_included', label: 'Price included', type: 'checkbox', readonly: true },
    ro({ key: 'confirmation_text', label: 'Confirmation', span: 6 }),
    { type: 'section', label: 'Service schedules' },
    { key: 'sched_start', label: 'Scheduled @', type: 'date', readonly: lk }, { key: 'sched_end', label: 'Schedule end @', type: 'date', readonly: lk }, { key: 'expected_report', label: 'Exp. report @', type: 'date', readonly: lk },
    { key: 'performed_by', label: 'Performed by', type: 'combo', options: empOptions(), span: 4, readonly: lk, onChange: (v, api) => api.set('performed_by_a', v) }, { key: 'priority', label: 'Priority', type: 'number', min: 0, max: 1000, step: 1, readonly: lk },
    { key: 'location', label: 'Location', type: 'select', options: locs, readonly: lk }, { key: 'sub_location', label: 'Sub-location', type: 'select', options: locs, readonly: lk }, { key: 'internal_remarks', label: 'Internal remarks', span: 6, readonly: lk },
    { key: 'remarks', label: 'Remarks', span: 6, readonly: lk }, { key: 'remarks2', label: 'Remarks 2', span: 3, readonly: lk }, { key: 'remarks3', label: 'Remarks 3', span: 3, readonly: lk },
    { type: 'tab', label: 'Service Actions' },
    { type: 'section', label: 'Service activities' },
    { key: 'actual_start', label: 'Date started', type: 'date', readonly: lk }, { key: 'actual_end', label: 'Date completed', type: 'date', readonly: lk, hint: 'Setting this marks the service as performed' },
    { key: 'performed_by_a', label: 'Performed by', type: 'combo', options: empOptions(), readonly: lk, onChange: (v, api) => api.set('performed_by', v) },
    { key: 'actual_qty', label: `Actual quantity (${L.unit || ''})`, type: 'number', min: 0, readonly: lk, hint: 'The quantity that reaches the bill of quantity' },
    { type: 'section', label: 'Reporting activities' },
    ro({ key: 'report_no', label: 'Report No.' }), ro({ key: 'rep_by', label: 'Reported by' }), { key: 'report_date_set', label: 'Date reported', type: 'date', readonly: lk || (!!rep && !repEditable) },
    { key: 'report_title', label: 'Report title', span: 4, readonly: lk || (!!rep && !repEditable) }, { key: 'pass_fail', label: 'Result', type: 'select', options: ['Pass', 'Fail', 'N/A'], emptyLabel: '—', readonly: !rep || (!repEditable && !(can('check_report') && rep.status !== 'approved')) },
    ro({ key: 'report_file', label: 'Report file', span: 4 }), ro({ key: 'report_status_text', label: 'Report status' }),
    { key: 'hide_header', label: 'Hide header and footer', type: 'checkbox', readonly: !repEditable }, { key: 'hide_signatory', label: 'Hide signatory / manual', type: 'checkbox', readonly: !repEditable },
    { type: 'section', label: 'Report record activities' },
    { key: 'cycle_used', label: 'Cycle used', type: 'select', options: ['[REPORT]: Standard (Check > Final approval)', '[REPORT]: Single-step approval'], span: 4, readonly: !repEditable },
    ro({ key: 'rep_created_by', label: 'Created by' }), ro({ key: 'rep_created', label: 'Date created' }), ro({ key: 'rep_checked_by', label: 'Checked by' }), ro({ key: 'rep_checked', label: 'Date checked' }), ro({ key: 'rep_approved_by', label: 'Approved by' }), ro({ key: 'rep_approved', label: 'Date approved' }),
  ], values);
  f.showPane(tab);
  const ITEM_KEYS = ['description', 'unit', 'quantity', 'depth', 'sched_start', 'sched_end', 'expected_report', 'performed_by', 'priority', 'location', 'sub_location', 'internal_remarks', 'remarks', 'remarks2', 'remarks3', 'actual_start', 'actual_end', 'actual_qty', 'report_title', 'report_date_set'];
  const save = async () => {
    const v = f.get();
    if (!locked) {
      const data = {}; for (const k of ITEM_KEYS) if (k in v) data[k] = v[k];
      if ('reportable' in v) data.reportable = v.reportable;
      await put('/api/order-items/' + L.id, data);
    }
    if (rep) {
      if (repEditable && !locked) await put('/api/reports/' + rep.id, { title: v.report_title || rep.title, report_date: v.report_date_set || rep.report_date, pass_fail: v.pass_fail, hide_header: v.hide_header, hide_signatory: v.hide_signatory, cycle_used: v.cycle_used });
      else if (v.pass_fail !== undefined && (v.pass_fail || null) !== (rep.pass_fail || null) && can('check_report') && rep.status !== 'approved') await post(`/api/reports/${rep.id}/action/passfail`, { pass_fail: v.pass_fail || '' });
    }
    toast('Service saved'); onDone && onDone();
  };
  const body = h('div', {}, L.invoiced ? alertBox('warn', icon('lock'), `This service is on bill of quantity ${L.invoice_no || ''}, so it is locked. Remove it from the invoice to edit.`) : null, f.el);
  const m = modal({
    title: `Edit service · ${L.report_no}`, size: 'xl', body,
    buttons: [
      { label: 'Close', onClick: () => {} },
      { label: 'File manager', icon: 'clipx', closes: false, onClick: () => { openFiles('activity', L.id, `${L.report_no} | ${L.description}`, () => onDone && onDone()); return false; } },
      { label: 'Actions', icon: 'chevd', closes: false, onClick: ({ el }) => { popMenu(el, serviceActionItems({ ...L, report_status: rep ? rep.status : null }, { onDone, close: () => m.close() }), { up: true }); return false; } },
      ...(locked ? [] : [{ label: 'Save & close', cls: 'primary', onClick: save }, { label: 'Save', closes: false, onClick: async () => { await save(); return false; } }]),
    ],
  });
}
