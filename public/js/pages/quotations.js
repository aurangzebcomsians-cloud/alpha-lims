import { h, icon, get, post, put, del, api, toast, fail, confirmBox, askText, chip, money, num, fdate, fdt, today, addDays, modal, qs, downloadCsv } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm, combo } from '../form.js';
import { state, can, empOptions, prefs } from '../state.js';
import { pageHead, btn, filesBtn } from '../ui.js';

// ---------- shared helpers ----------
const MARKET = ['inquiry_source', 'expected_value', 'win_probability', 'competitors', 'lost_reason', 'decision_date', 'market_outcome', 'market_notes'];
let metaP = null;
export const quoteMeta = (fresh) => (fresh || !metaP ? (metaP = get('/api/x/quote-meta')) : metaP);
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const lineAmount = (l) => {
  if (l.included || l.price_only || l.accounted === 0 || l.accounted === false) return 0;
  const price = l.use_min ? Math.max(Number(l.unit_price) || 0, Number(l.min_unit_price) || 0) : Number(l.unit_price) || 0;
  const qty = l.use_min ? Math.max(Number(l.quantity) || 0, Number(l.min_quantity) || 0) : Number(l.quantity) || 0;
  return round2(price * qty);
};
export const calcTotals = (lines, disc, vat) => {
  const sub = round2(lines.reduce((s, l) => s + lineAmount(l), 0)), d = round2(sub * (Number(disc) || 0) / 100), t = round2((sub - d) * (Number(vat) || 0) / 100);
  return { sub, d, t, total: round2(sub - d + t) };
};
const DOT = { draft: ['draft', 'Draft'], checking: ['red', 'Checking'], approval: ['orange', 'Approval'], approved: ['green', 'Approved'], declined: ['declined', 'Declined'], confirmed: ['green', 'Confirmed'], part_confirmed: ['green', 'Part confirmed'] };
export const statusCell = (st, label = true) => { const [cls, text] = DOT[st] || ['draft', st]; return h('span', { class: 'qx-st', title: text }, h('span', { class: 'sdot ' + cls, style: st === 'declined' ? { boxShadow: '0 0 0 2px var(--red)' } : null }), label ? text : null); };
export const panelKv = (title, rows, extra) => h('div', { class: 'panel-kv' }, h('h5', {}, title), h('dl', {}, rows.flatMap(([k, v, cls]) => [h('dt', { class: cls }, k), h('dd', { class: cls }, v ?? '—')])), extra || null);
const ACT_LABEL = { created: 'Created', submit: 'Submitted for approval', check: 'Checked', approve: 'Approved', decline: 'Declined', 'remove-document': 'Document removed (reopened for editing)', unapprove: 'Approval cancelled', revised: 'Revised', confirmed: 'Confirmed by customer', 'confirmation-deleted': 'Confirmation deleted', approved: 'Approved (contract review)', 'approval-cancelled': 'Approval cancelled', edited: 'Edited' };
export const actLabel = (a) => ACT_LABEL[a] || a;
export const ACT_TONE = { submit: 'orange', check: 'orange', approve: 'green', approved: 'green', decline: 'red', 'approval-cancelled': 'red', unapprove: 'red', 'remove-document': 'gray', created: 'blue', revised: 'purple', confirmed: 'teal' };
export const activityList = (acts, emptyText) => (acts.length ? h('ol', { class: 'qx-tl' }, acts.map((a) => h('li', { class: ACT_TONE[a.action] || 'gray' }, h('div', { class: 'row gap-s' }, h('b', {}, actLabel(a.action)), h('span', { class: 'muted' }, `${a.actor || 'system'} · ${fdt(a.ts)}`)), a.comment ? h('div', { class: 'qx-cm' }, a.comment) : null))) : h('p', { class: 'muted' }, emptyText));

// optional comment dialog (check / approve): resolves to the text ('' allowed) or null when cancelled
const optNote = (title, message, okLabel) => new Promise((resolve) => {
  let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
  const ta = h('textarea', { class: 'inp', rows: 3, placeholder: 'Comment (optional) - recorded in the approval activities' });
  modal({ title, size: 'sm', body: h('div', { class: 'col gap-s' }, h('p', { style: { margin: 0 } }, message), ta), onClose: () => fin(null), buttons: [{ label: 'Cancel', onClick: () => fin(null) }, { label: okLabel, cls: 'primary', onClick: () => fin(ta.value.trim()) }] });
});
export const askOptional = optNote;

// ---------- workflow actions (used by the list, the editor window and the approval queue) ----------
export async function quoteAction(q, action, after) {
  try {
    if (action === 'decline') {
      const reason = await askText('Decline quotation', 'Reason / what must be corrected (the author will see this)', { okLabel: 'Decline', placeholder: 'e.g. Unit price for ERT is too low' });
      if (!reason) return;
      await post(`/api/quotations/${q.id}/action/decline`, { reason });
      toast('Quotation declined and returned to the author', 'ok');
    } else {
      const reopenMsg = 'Remove the quote document and reopen this quotation for editing? You can then correct it and submit it again.';
      const msgs = { submit: 'Submit this quotation for checking? The quote document is created and the quotation is locked until it is checked and approved.', check: 'Mark this quotation as checked and send it for final approval?', approve: 'Approve this quotation? It can then be sent to the customer.', unapprove: 'Cancel the approval and return the quotation to draft?', reopen: reopenMsg, 'remove-document': reopenMsg };
      const titles = { submit: 'Submit for approval', check: 'Check quotation', approve: 'Approve quotation', unapprove: 'Cancel approval', reopen: 'Remove document & recreate', 'remove-document': 'Remove document & recreate' };
      const labels = { submit: 'Submit', check: 'Check', approve: 'Approve', unapprove: 'Cancel approval', reopen: 'Remove document', 'remove-document': 'Remove document' };
      let comment;
      if (['check', 'approve'].includes(action)) { comment = await optNote(titles[action], msgs[action], labels[action]); if (comment === null) return; }
      else if (!(await confirmBox(titles[action], msgs[action], { okLabel: labels[action] }))) return;
      await post(`/api/quotations/${q.id}/action/${action}`, comment ? { comment } : {});
      toast({ submit: 'Submitted for checking: the quote document was created', check: 'Checked: now awaiting final approval', approve: 'Quotation approved', unapprove: 'Returned to draft', reopen: 'Document removed: the quotation is a draft again', 'remove-document': 'Document removed: the quotation is a draft again' }[action]);
    }
    after && after();
  } catch (e) { fail(e); }
}

export const uploadEvidence = async (entity, id, files, category = 'PO') => {
  if (!files.length) return;
  const fd = new FormData();
  fd.append('entity', entity); fd.append('entity_id', id); fd.append('category', category);
  for (const f of files) fd.append('file', f, f.name);
  await api('POST', '/api/files', fd, true);
};

// Confirm quote: pick the lines / quantities the customer accepted, the reference and evidence files
export async function openConfirmDialog(q, after) {
  const lines = await get(`/api/quotations/${q.id}/confirm-lines`);
  const full = await get(`/api/x/quotations/${q.id}/full`);
  const L = state.meta.lookups;
  const sel = new Map();
  const totalEl = h('b', {}, '0.00');
  const recalc = () => { let t = 0; for (const l of lines) { const s = sel.get(l.id); if (s.cb.checked && !s.already && !l.included && !l.price_only) t += (Number(s.qi.value) || 0) * (Number(l.unit_price) || 0); } totalEl.textContent = money(t); };
  const rows = lines.map((l) => {
    const left = l.price_only || l.included ? null : Math.max(0, l.quantity - l.confirmed_qty);
    const already = l.confirmed_qty > 0 && (l.price_only || l.included || left === 0);
    const cb = h('input', { type: 'checkbox', checked: !already, disabled: already, onchange: recalc });
    const qi = h('input', { type: 'number', step: 'any', min: 0, value: left ?? '', placeholder: l.price_only ? 'Open' : '', disabled: already, oninput: recalc });
    sel.set(l.id, { cb, qi, already });
    return h('tr', {}, h('td', {}, cb), h('td', { class: 'mono' }, l.service_code || ''), h('td', {}, l.description, already ? h('span', { class: 'chip green', style: { marginLeft: '8px' } }, 'already confirmed') : null, h('div', { class: 'muted', style: { fontSize: '11.5px' } }, [l.method, l.borehole_depth ? 'Depth ' + l.borehole_depth : '', l.test_limits && l.test_limits !== 'N/A' ? 'Limits ' + l.test_limits : ''].filter(Boolean).join(' · '))),
      h('td', {}, l.unit), h('td', { class: 'right' }, l.included ? 'Included' : money(l.unit_price)), h('td', { class: 'right' }, l.price_only ? 'Price only' : num(l.quantity)), h('td', { class: 'right' }, num(l.confirmed_qty)), h('td', { style: { width: '110px' } }, qi));
  });
  const allCb = h('input', { type: 'checkbox', checked: true, onchange: (e) => { for (const s of sel.values()) if (!s.already) s.cb.checked = e.target.checked; recalc(); } });
  const f = form([
    { type: 'section', label: 'Confirmation information' },
    { key: 'conf_ref', label: 'Confirmation reference (PO / contract / e-mail)', required: true, span: 6, placeholder: 'e.g. P.O. NO 789', hint: 'Always attach the evidence on the right. It is the basis of the contract review.' },
    { key: 'conf_date', label: 'Date confirmed', type: 'date', default: today(), required: true }, { key: 'ref_date', label: 'Reference date', type: 'date' }, { key: 'terms', label: 'Payment terms', type: 'select', options: L.terms, default: q.terms },
    { key: 'po_number', label: 'PO number' }, { key: 'contract_no', label: 'Contract number' }, { key: 'discount_pct', label: 'Discount % (confirmation level)', type: 'number', min: 0, max: 100, default: q.discount_pct },
    { key: 'remarks', label: 'Remarks', span: 6, type: 'textarea', rows: 2 },
  ]);
  const picker = h('input', { type: 'file', multiple: true });
  const evidence = h('div', { class: 'col gap-s' }, h('b', {}, 'Insert files (PO, contract, e-mail)'), picker, h('small', { class: 'muted' }, 'Stored in the confirmation\'s file manager under category PO.'));
  const info = h('div', { class: 'panel-kv' }, h('h5', {}, 'Quote information'), h('dl', {}, ...[['Quote no.', `${q.number} Rev ${q.rev}`], ['Quote date', fdate(q.quote_date)], ['Project', full.project_code], ['Customer', full.customer_name], ['Subject', q.subject]].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v || '—')])),
    full.confirmations.length ? h('div', { style: { marginTop: '8px', fontSize: '12px' } }, h('b', {}, 'Earlier confirmations'), full.confirmations.slice(-3).map((c) => h('div', {}, `${c.number} · ${fdate(c.conf_date)} · ${c.conf_ref || c.po_number || ''}`))) : null);
  modal({
    title: `Confirm quotation ${q.number} Rev ${q.rev}`, size: 'xl',
    body: h('div', {}, h('div', { class: 'row', style: { alignItems: 'stretch', gap: '14px', flexWrap: 'wrap', marginBottom: '14px' } }, h('div', { style: { flex: '1 1 240px' } }, info), h('div', { style: { flex: '2 1 460px' } }, f.el), h('div', { style: { flex: '1 1 220px' } }, evidence)),
      h('p', { class: 'muted', style: { margin: '0 0 6px' } }, 'Tick the lines the customer accepted. You can confirm part of the quantity now and the rest later.'),
      h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, h('th', {}, allCb), ['Id', 'Service / test description', 'Unit', 'Unit price', 'Quoted', 'Confirmed', 'Confirm qty'].map((x, i) => h('th', { class: i >= 3 ? 'right' : '' }, x)))), h('tbody', {}, rows))),
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px', gap: '10px' } }, h('span', { class: 'muted' }, 'Confirmed value (before discount and VAT)'), totalEl)),
    buttons: [{ label: 'Close', onClick: () => {} }, {
      label: 'Create confirmation', cls: 'green', onClick: async () => {
        const chosen = lines.filter((l) => sel.get(l.id).cb.checked && !sel.get(l.id).already).map((l) => ({ quotation_line_id: l.id, quantity: sel.get(l.id).qi.value === '' ? null : Number(sel.get(l.id).qi.value) }));
        if (!chosen.length) throw new Error('Select at least one line to confirm');
        const r = await post('/api/confirmations', { ...f.get(), quotation_id: q.id, lines: chosen });
        if (picker.files.length) { try { await uploadEvidence('confirmation', r.id, [...picker.files]); } catch (e) { toast('Confirmation created, but the files could not be attached: ' + e.message, 'err'); } }
        toast('Confirmation created. It now needs contract review (approval).');
        after ? after(r.id) : (location.hash = '#/confirmations/' + r.id);
      },
    }],
  });
  recalc();
}

export async function openCopyDialog(q, after) {
  const projects = (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}` }));
  const f = form([{ key: 'project_id', label: 'Copy to project', type: 'combo', options: projects, required: true, default: q.project_id, span: 6, hint: 'A new quotation number is issued (Rev 0, draft). All lines and prices are copied. Contact and address are cleared when the project changes.' }], { project_id: q.project_id });
  modal({ title: `Create copy of ${q.number}`, size: 'wide', body: f.el, buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Create copy', cls: 'primary', onClick: async () => { const r = await post(`/api/quotations/${q.id}/copy`, f.get()); toast('Copy created as a new draft quotation'); after ? after(r.id) : (location.hash = '#/quotations/' + r.id); } }] });
}
export async function reviseQuote(q, after) {
  if (!(await confirmBox('Revise quotation', `Create revision ${q.rev + 1} of ${q.number}? The current revision stays on record; the new one is a draft that goes through checking and approval again.`, { okLabel: 'Create revision' }))) return;
  try { const r = await post(`/api/quotations/${q.id}/revise`); toast('Revision created'); after ? after(r.id) : (location.hash = `#/quotations/${r.id}`); } catch (e) { fail(e); }
}

// ---------- multi-item picker (shared with confirmations) ----------
// onInsert(items, withGroups): items = [{ s: service, price, qty, price_only }]
export async function openItemPicker({ title = 'Add multiple items', onInsert, defaultQty = 1 }) {
  const services = await get('/api/x/services-picker');
  const st = new Map(services.map((s) => [s.id, { sel: false, price: s.price || 0, qty: defaultQty, po: false }]));
  const search = h('input', { class: 'inp', placeholder: 'Search by category (GPR, ERT, MASW), id or any word of the description…', style: { flex: 1 } });
  const list = h('div', { style: { maxHeight: '52vh', overflow: 'auto', marginTop: '10px' } });
  const cnt = h('span', { class: 'muted' });
  const mark = (t, f) => { t = String(t ?? ''); if (!f) return t; const i = t.toLowerCase().indexOf(f); return i < 0 ? t : h('span', {}, t.slice(0, i), h('mark', {}, t.slice(i, i + f.length)), t.slice(i + f.length)); };
  const tick = () => { cnt.textContent = `${[...st.values()].filter((x) => x.sel).length} selected`; };
  const draw = () => {
    const f = search.value.trim().toLowerCase();
    list.replaceChildren();
    const by = new Map();
    for (const s of services) if (!f || `${s.description} ${s.service_group} ${s.code} ${s.method || ''} ${s.short_name || ''}`.toLowerCase().includes(f)) { if (!by.has(s.service_group)) by.set(s.service_group, []); by.get(s.service_group).push(s); }
    const tbody = h('tbody');
    for (const [g, items] of by) {
      const gcb = h('input', { type: 'checkbox', checked: items.every((s) => !s.active || st.get(s.id).sel), onchange: (e) => { items.forEach((s) => s.active && (st.get(s.id).sel = e.target.checked)); draw(); } });
      tbody.append(h('tr', { class: 'grp' }, h('td', { colspan: 9 }, h('label', { class: 'row gap-s', style: { cursor: 'pointer' } }, gcb, h('b', {}, g), h('span', { class: 'muted' }, `${items.length} item(s)`)))));
      for (const s of items) {
        const x = st.get(s.id);
        tbody.append(h('tr', { class: x.sel ? 'sel' : '' },
          h('td', {}, h('input', { type: 'checkbox', checked: x.sel, disabled: !s.active, onchange: (e) => { x.sel = e.target.checked; tick(); } })), h('td', { class: 'mono' }, mark(s.code, f)), h('td', {}, mark(s.description, f)), h('td', { class: 'muted' }, mark(s.method || '', f)), h('td', {}, s.unit),
          h('td', {}, h('input', { type: 'number', step: 'any', min: 0, value: x.price, oninput: (e) => (x.price = e.target.value) })), h('td', { class: 'center' }, h('input', { type: 'checkbox', checked: x.po, onchange: (e) => { x.po = e.target.checked; } })),
          h('td', {}, h('input', { type: 'number', step: 'any', min: 0, value: x.qty, oninput: (e) => (x.qty = e.target.value) })), h('td', { class: 'center' }, s.active ? '✔' : '—')));
      }
    }
    if (!by.size) return list.append(h('div', { class: 'empty' }, 'No matching services'));
    const th = (t, w, cls) => h('th', { style: w ? { width: w + 'px' } : null, class: cls || '' }, t);
    list.append(h('table', { class: 'qtable qx-fixed' }, h('thead', {}, h('tr', {}, th('', 36), th('Id', 64), th('Name'), th('Method'), th('Unit', 70), th('Price', 110, 'right'), th('Price only', 80, 'center'), th('Quantity', 90, 'right'), th('Active', 60, 'center'))), tbody));
    tick();
  };
  const picked = () => services.filter((s) => st.get(s.id).sel).map((s) => { const x = st.get(s.id); return { s, price: Number(x.price) || 0, qty: x.po ? 0 : Number(x.qty) || 0, price_only: x.po }; });
  const insert = (withGroups) => { const items = picked(); if (!items.length) throw new Error('Tick at least one item'); onInsert(items, withGroups); };
  search.oninput = draw;
  draw();
  modal({
    title, size: 'xl', body: h('div', {}, h('div', { class: 'row gap-s' }, search, cnt), list),
    buttons: [
      { label: 'Reset', closes: false, onClick: () => { services.forEach((s) => Object.assign(st.get(s.id), { sel: false, price: s.price || 0, qty: defaultQty, po: false })); search.value = ''; draw(); return false; } },
      { label: 'Set selected as price only', closes: false, onClick: () => { for (const s of services) { const x = st.get(s.id); if (x.sel) x.po = true; } draw(); return false; } },
      { label: 'Close', onClick: () => {} },
      { label: 'Insert without groups', onClick: () => insert(false) },
      { label: 'Insert with groups', cls: 'primary', onClick: () => insert(true) },
    ],
  });
}

// ---------- list ----------
const FILTERS = [['', '<All>'], ['mine', 'Created by me'], ['from', 'Signed by me'], ['action', 'Waiting for my action'], ['open', 'Draft or declined'], ['unconfirmed', 'Approved, not yet confirmed'], ['expiring', 'Validity ends within 14 days'], ['nodoc', 'Quote document not created']];
const PERIODS = [['month', 'This month'], ['lastmonth', 'Last month'], ['quarter', 'This quarter'], ['year', 'This year'], ['12m', 'Last 12 months'], ['all', 'All time'], ['yearsel', 'By year…']];
export const periodRange = (p, year) => {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  const ymd = (yy, mm, dd) => new Date(Date.UTC(yy, mm, dd)).toISOString().slice(0, 10);
  switch (p) {
    case 'month': return { from: ymd(y, m, 1), to: ymd(y, m + 1, 0) };
    case 'lastmonth': return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
    case 'quarter': { const q0 = Math.floor(m / 3) * 3; return { from: ymd(y, q0, 1), to: ymd(y, q0 + 3, 0) }; }
    case 'year': return { from: `${y}-01-01`, to: `${y}-12-31` };
    case '12m': return { from: addDays(today(), -365), to: today() };
    case 'yearsel': return year ? { from: `${year}-01-01`, to: `${year}-12-31` } : {};
    default: return {};
  }
};
export const periodBar2 = (st, onChange, key = 'qx.period') => {
  const yrs = []; for (let y = new Date().getFullYear() + 1; y >= 2022; y--) yrs.push(y);
  const ps = h('select', { class: 'inp sm' }, PERIODS.map(([v, l]) => h('option', { value: v, selected: v === st.period }, l)));
  const ys = h('select', { class: 'inp sm', disabled: st.period !== 'yearsel' }, h('option', { value: '' }, '<All>'), yrs.map((y) => h('option', { value: y, selected: String(y) === String(st.year) }, y)));
  ps.onchange = () => { st.period = ps.value; ys.disabled = st.period !== 'yearsel'; if (ys.disabled) { st.year = ''; ys.value = ''; } prefs.set(key, st.period); onChange(); };
  ys.onchange = () => { st.year = ys.value; onChange(); };
  return [h('label', { class: 'qx-f' }, h('span', {}, 'Period'), ps), h('label', { class: 'qx-f' }, h('span', {}, 'Year'), ys)];
};
const COLS = () => [
  { key: 'status', label: 'Status', chip: 'quote', render: (r) => statusCell(r.status), w: 120, id: 'status', must: true },
  { key: 'quote_file', label: 'Doc', nofilter: true, noexport: true, render: (r) => h('span', { class: 'qx-ic' }, r.quote_file ? h('span', { title: r.quote_file }, icon('file', 15)) : null, r.conf_count ? h('span', { class: 'qx-ok', title: 'Confirmed: ' + r.last_conf_no }, icon('check', 15)) : null, r.status === 'declined' ? h('span', { class: 'qx-bad', title: r.decline_reason }, icon('alert', 15)) : null), id: 'doc', must: true },
  { key: 'number', label: 'Quote #', cls: 'mono', w: 130, render: (r) => h('b', {}, r.number), id: 'number', must: true }, { key: 'rev', label: 'Rev.', type: 'num', id: 'rev' }, { key: 'quote_date', label: 'Quote date', type: 'date', id: 'date' },
  { key: 'project_code', label: 'P. code', cls: 'mono', id: 'pcode' }, { key: 'project_details', label: 'Project details', w: 220, value: (r) => r.project_details || r.project_name, id: 'pdetails' }, { key: 'project_name', label: 'Project', w: 200, id: 'project', hide: true },
  { key: 'customer_name', label: 'Client', w: 180, id: 'client' }, { key: 'subject', label: 'Subject', w: 200, id: 'subject' }, { key: 'contact_name', label: 'Contact name', id: 'contact' }, { key: 'contact_mobile', label: 'Contact mobile', id: 'mobile', hide: true },
  { key: 'legacy_no', label: 'Legacy no.', id: 'legacy', hide: true }, { key: 'legacy_date', label: 'Legacy date', type: 'date', id: 'legacyd', hide: true }, { key: 'signed_by_name', label: 'From', id: 'from' },
  { key: 'terms', label: 'Terms', id: 'terms' }, { key: 'currency', label: 'Cur.', id: 'cur' }, { key: 'inquiry_ref', label: 'Inquiry', value: (r) => [r.inquiry_via, r.inquiry_ref].filter(Boolean).join(' · '), id: 'inquiry' },
  { key: 'validity_days', label: 'Validity', type: 'num', id: 'validity' }, { key: 'discount_pct', label: 'Discount %', type: 'num', id: 'disc' }, { key: 'vat_pct', label: 'VAT %', type: 'num', id: 'vat', hide: true },
  { key: 'subtotal', label: 'Lines total', type: 'money', id: 'sub', hide: true }, { key: 'total', label: 'Grand total', type: 'money', total: true, id: 'total', must: true },
  { key: 'created_by', label: 'Created by', id: 'by', hide: true }, { key: 'last_conf_no', label: 'Last confirmation', cls: 'mono', id: 'lastconf', hide: true }, { key: 'project_department', label: 'Department', id: 'dept', hide: true },
];

export default async function render(root, args) {
  const st = { status: args.query.status || '', latest: true, period: prefs.get('qx.period', '12m'), year: '', filter: '' };
  const hidden = new Set((prefs.get('qx.cols', '') || '').split(',').filter(Boolean));
  if (!prefs.get('qx.cols', '')) COLS().filter((c) => c.hide).forEach((c) => hidden.add(c.id));
  const me = state.me;
  let g, sel = null;
  const rowFilter = (r) => {
    switch (st.filter) {
      case 'mine': return r.created_by === me.username;
      case 'from': return r.signed_by_name === me.full_name;
      case 'action': return (r.status === 'checking' && can('check_quote')) || (r.status === 'approval' && can('approve_quote')) || (['draft', 'declined'].includes(r.status) && r.created_by === me.username);
      case 'open': return ['draft', 'declined'].includes(r.status);
      case 'unconfirmed': return r.status === 'approved';
      case 'expiring': return r.status === 'approved' && addDays(r.quote_date, r.validity_days || 30) >= today() && addDays(r.quote_date, (r.validity_days || 30) - 14) <= today();
      case 'nodoc': return !r.quote_file && r.status !== 'draft';
      default: return true;
    }
  };
  const load = async () => {
    const pr = periodRange(st.period, st.year);
    return (await get('/api/quotations' + qs({ status: st.status, latest: st.latest ? '' : '0', from: pr.from, to: pr.to }))).filter(rowFilter);
  };
  const B = {};
  const refresh = async () => { sel = null; if (g) { g.setRows(await load()); g.clearSelection(); } sync(); };
  const tools = [
    can('write') ? (B.add = btn('Add', 'plus', () => openQuoteEditor(null, { onChange: refresh }), 'primary sm')) : null,
    (B.edit = btn('Edit', 'edit', () => openQuoteEditor(sel.id, { onChange: refresh }), 'sm')),
    can('write') ? (B.copy = btn('Create copy', 'copy', () => openCopyDialog(sel, (id) => { refresh(); openQuoteEditor(id, { onChange: refresh }); }), 'sm')) : null,
    can('write') ? (B.rev = btn('Revise', 'refresh', () => reviseQuote(sel, (id) => { refresh(); openQuoteEditor(id, { onChange: refresh }); }), 'sm')) : null,
    can('write') ? (B.conf = btn('Confirm quote', 'check', () => openConfirmDialog(sel, () => refresh()), 'sm green')) : null,
    (B.doc = btn('Open document', 'file', () => window.open(`/print/quotation/${sel.id}`, '_blank', 'noopener'), 'sm')),
    can('write') ? (B.del = btn('Delete', 'trash', async () => { if (await confirmBox('Delete quotation', `Delete ${sel.number} Rev ${sel.rev}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/quotations/' + sel.id); toast('Quotation deleted'); refresh(); } catch (e) { fail(e); } } }, 'sm danger')) : null,
    btn('Columns', 'list', () => openColumns(), 'sm'),
    btn('Market analysis', 'pie', () => openMarket(), 'sm'),
    can('config') ? btn('Default texts', 'cog', () => openDefaults(), 'sm') : null,
  ];
  function sync() {
    const s = sel, st2 = s && s.status;
    const set = (b, on) => b && (b.disabled = !on);
    set(B.edit, !!s); set(B.copy, !!s); set(B.rev, !!s && ['approved', 'confirmed', 'part_confirmed'].includes(st2) && !!s.is_latest); set(B.conf, !!s && ['approved', 'part_confirmed'].includes(st2)); set(B.doc, !!s); set(B.del, !!s && ['draft', 'declined'].includes(st2));
  }
  const mk = async () => {
    const cols = COLS().filter((c) => c.must || !hidden.has(c.id));
    const ng = grid({ rows: await load(), selectable: true, exportName: 'quotations', onOpen: (r) => openQuoteEditor(r.id, { onChange: refresh }), columns: cols, onSelect: (s) => { sel = s.length === 1 ? s[0] : null; sync(); }, toolbar: tools });
    ng.reload = refresh;
    return ng;
  };
  const host = h('div');
  function openColumns() {
    const all = COLS().filter((c) => !c.must);
    const boxes = all.map((c) => ({ c, cb: h('input', { type: 'checkbox', checked: !hidden.has(c.id) }) }));
    modal({ title: 'Choose list columns', size: 'sm', body: h('div', { class: 'col gap-s' }, boxes.map(({ c, cb }) => h('label', { class: 'row gap-s', style: { cursor: 'pointer' } }, cb, c.label))), buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Apply', cls: 'primary', onClick: async () => { hidden.clear(); boxes.forEach(({ c, cb }) => !cb.checked && hidden.add(c.id)); prefs.set('qx.cols', [...hidden].join(',') || '-'); sel = null; g = await mk(); host.replaceChildren(g.el); sync(); } }] });
  }
  async function openMarket() {
    try {
      const d = await get('/api/x/quote-market' + qs(periodRange(st.period, st.year)));
      const T = (title, rows, withRate = true) => h('div', { style: { marginBottom: '14px' } }, h('h4', { style: { margin: '0 0 4px' } }, title), h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['', 'Quotes', 'Value', 'Won', 'Lost', withRate ? 'Win rate' : ''].map((x, i) => h('th', { class: i ? 'right' : '' }, x)))),
        h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, h('td', {}, r.label), h('td', { class: 'right' }, r.n), h('td', { class: 'right' }, money(r.value)), h('td', { class: 'right' }, r.won), h('td', { class: 'right' }, r.lost), h('td', { class: 'right' }, withRate && r.win_rate != null ? r.win_rate + ' %' : ''))) : h('tr', {}, h('td', { colspan: 6, class: 'empty' }, 'No data. Fill the Status & Market tab of the quotations.')))));
      const kpi = (l, v) => h('div', { class: 'panel-kv', style: { flex: '1 1 140px' } }, h('h5', {}, l), h('div', { style: { fontSize: '20px', fontWeight: 700 } }, v));
      modal({ title: 'Market analysis · quotations issued in the selected period', size: 'xl', body: h('div', {}, h('div', { class: 'row wrap gap-s', style: { marginBottom: '14px' } }, kpi('Quotations issued', d.total), kpi('Value (excl. VAT)', money(d.value)), kpi('Open pipeline', `${d.pipeline.open} · ${money(d.pipeline.value)}`), kpi('Weighted pipeline', money(d.pipeline.weighted))),
        h('div', { class: 'split', style: { gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' } }, h('div', {}, T('By inquiry source', d.bySource), T('By project type', d.byType)), h('div', {}, T('By outcome', d.byOutcome, false), T('Lost reasons', d.lostReasons, false),
          h('h4', { style: { margin: '0 0 4px' } }, 'Competitors named'), h('table', { class: 'qtable' }, h('tbody', {}, d.competitors.length ? d.competitors.map((c) => h('tr', {}, h('td', {}, c.label), h('td', { class: 'right' }, `${c.n} quote(s)`), h('td', { class: 'right' }, `${c.lost_to} lost`))) : h('tr', {}, h('td', { class: 'empty' }, 'None recorded')))))) ), buttons: [{ label: 'Close', onClick: () => {} }] });
    } catch (e) { fail(e); }
  }
  async function openDefaults() {
    const d = (await quoteMeta(true)).defaults;
    const tpl = (arr) => (arr || []).map((t) => `${t.name} | ${t.text}`).join('\n');
    modalForm({
      title: 'Default texts for new quotations', size: 'wide', values: { ...d, headers: tpl(d.headers), footers: tpl(d.footers) }, submit: 'Save defaults',
      fields: [
        { type: 'section', label: 'Additional information (new quotations start with these; editable per quotation)' },
        { key: 'default_conditions', label: 'Terms & conditions', type: 'textarea', span: 6, rows: 4 }, { key: 'q_def_scope', label: 'Scope of work', type: 'textarea', span: 6, rows: 2 },
        { key: 'q_def_site_clearance', label: 'Site clearance', type: 'textarea', span: 3, rows: 3 }, { key: 'q_def_accessibility', label: 'Accessibility', type: 'textarea', span: 3, rows: 3 },
        { key: 'q_def_start_of_work', label: 'Start of work', span: 3 }, { key: 'q_def_work_schedule', label: 'Work schedule', span: 3 }, { key: 'q_def_remarks', label: 'Remarks', span: 3 }, { key: 'q_def_add_remarks', label: 'Additional remarks', span: 3 },
        { type: 'section', label: 'Printed proposal' },
        { key: 'q_intro', label: 'Introduction paragraph', type: 'textarea', span: 6, rows: 4, hint: 'Placeholders: {company}, {discipline}' }, { key: 'q_closing', label: 'Closing paragraph', type: 'textarea', span: 6, rows: 3 },
        { key: 'headers', label: 'Header templates (one per line: name | text)', type: 'textarea', span: 3, rows: 3 }, { key: 'footers', label: 'Footer templates (one per line: name | text)', type: 'textarea', span: 3, rows: 3 },
      ],
      onSubmit: async (v) => {
        const parse = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const i = l.indexOf('|'); return i < 0 ? { name: l, text: '' } : { name: l.slice(0, i).trim(), text: l.slice(i + 1).trim() }; });
        await put('/api/x/quote-defaults', { ...v, headers: parse(v.headers), footers: parse(v.footers) });
        await quoteMeta(true); toast('Default texts saved');
      },
    });
  }
  g = await mk();
  host.append(g.el);
  const bar = h('div', { class: 'qx-filters' }, ...periodBar2(st, async () => { g.setRows(await load()); sync(); }),
    h('label', { class: 'qx-f' }, h('span', {}, 'Filtered by'), (() => { const s = h('select', { class: 'inp sm' }, FILTERS.map(([v, l]) => h('option', { value: v }, l))); s.onchange = async () => { st.filter = s.value; g.setRows(await load()); sync(); }; return s; })()),
    h('label', { class: 'row gap-s qx-f2' }, h('input', { type: 'checkbox', checked: true, onchange: async (e) => { st.latest = e.target.checked; g.setRows(await load()); sync(); } }), 'Latest revisions only'));
  const pills = [['', 'All'], ['draft', 'Draft'], ['checking', 'Under checking'], ['approval', 'Awaiting approval'], ['approved', 'Approved'], ['confirmed,part_confirmed', 'Confirmed'], ['declined', 'Declined']];
  const nav = h('div', { class: 'pill-nav', style: { marginBottom: '12px' } }, pills.map(([v, l]) => h('button', { class: v === st.status ? 'on' : '', onclick: async (e) => { st.status = v; nav.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); g.setRows(await load()); sync(); } }, l)));
  root.append(pageHead({ title: 'Quotations', sub: 'Proposals. Draft (grey) → checking (red) → checked (orange) → approved (green) → confirmed by the customer.' }), bar, nav, host);
  sync();
  const seg = args.segs[0];
  if (seg) openQuoteEditor(seg === 'new' ? null : Number(seg), { onChange: refresh, query: args.query, routed: true });
}

// ---------- editor window ----------
export async function openQuoteEditor(id, { onChange, query = {}, routed = false } = {}) {
  let rec;
  try { rec = id ? await get(`/api/x/quotations/${id}/full`) : null; } catch (e) { fail(e); return null; }
  const meta = await quoteMeta();
  const projects = await get('/api/projects');
  const L = state.meta.lookups;
  const D = meta.defaults;
  const projById = new Map(projects.map((p) => [p.id, p]));
  const isNew = !rec;
  let lines = rec ? rec.lines.map((l) => ({ ...l })) : [];
  let published = rec ? rec.published.map((c) => ({ ...c })) : [];
  const contacts = { list: [] };
  const pre = isNew && query.project ? { project_id: Number(query.project) } : {};
  const ro = (!!rec && rec.status !== 'draft') || !can('write');
  const values = rec ? { ...rec, number_view: rec.number, rev_view: rec.rev, declined_flag: rec.status === 'declined', weighted_view: '' } : {
    ...pre, category: meta.categories[0] && meta.categories[0].name, quote_date: today(), number_view: '<<Save to get number>>', rev_view: 0, conditions: D.default_conditions, scope: D.q_def_scope, site_clearance: D.q_def_site_clearance, accessibility: D.q_def_accessibility,
    start_of_work: D.q_def_start_of_work, work_schedule: D.q_def_work_schedule, add_remarks: D.q_def_add_remarks, remarks: D.q_def_remarks, header_tpl: D.headers[0] && D.headers[0].name, header_text: D.headers[0] && D.headers[0].text, footer_tpl: D.footers[0] && D.footers[0].name, footer_text: D.footers[0] && D.footers[0].text,
    market_outcome: 'Open', currency: 'SAR', vat_pct: 15, discount_pct: 0, validity_days: 30, inquiry_via: L.inquiry_via[0], terms: L.terms[0], payment_method: L.payment_methods[0], weighted_view: '',
  };
  const R = (fld) => (ro ? { ...fld, readonly: true } : fld);
  const M = (fld) => (can('write') ? fld : { ...fld, readonly: true }); // market data stays editable after the quotation is locked
  const empOpts = empOptions(false);
  const currencies = L.currencies && L.currencies.length ? L.currencies : ['SAR', 'USD', 'EUR', 'AED', 'JOD', 'KWD'];
  let f, m, drawPublished = null, lineSummary = null;

  const loadContacts = async (pid) => {
    const cs = pid ? await get('/api/contacts?project_id=' + pid) : [];
    contacts.list = cs;
    f.ctl.contact_id.setOptions(cs.map((c) => ({ value: c.id, label: `${[c.title, c.name].filter(Boolean).join(' ')}${c.job_title ? ' — ' + c.job_title : ''} (${c.level})` })));
    drawPublished && drawPublished();
  };
  const contactInfo = () => get(`/api/x/contact-info?project_id=${f.ctl.project_id.get() || ''}&contact_id=${f.ctl.contact_id.get() || ''}`);
  const fillFromContact = async () => {
    const info = await contactInfo();
    f.set('attn_to', info.attn_to); f.set('attn_pos', info.attn_pos); f.set('to_address', info.to_address);
  };
  const onProject = async (pid) => {
    const p = projById.get(Number(pid));
    if (!p) return;
    const prev = f.ctl.project_details.get();
    f.set('project_code', p.code); f.set('project_no', p.customer_ref || ''); f.set('customer_name', p.customer_name);
    if (!prev || [...projById.values()].some((x) => x.name === prev)) f.set('project_details', p.name);
    await loadContacts(p.id);
    const cur = f.ctl.contact_id.get();
    if (cur && !contacts.list.some((c) => String(c.id) === String(cur))) f.set('contact_id', null);
    if (!rec || rec.project_id !== p.id) {
      const info = await get(`/api/x/contact-info?project_id=${p.id}`);
      if (!f.ctl.to_address.get()) f.set('to_address', info.to_address);
      if (isNew) { if (info.customer_discount != null && !Number(f.ctl.discount_pct.get())) f.set('discount_pct', info.customer_discount); if (info.customer_terms && L.terms.includes(info.customer_terms)) f.set('terms', info.customer_terms); }
      recalc();
    }
  };

  const fields = [
    { type: 'tab', label: 'Quote Header' },
    { type: 'section', label: 'Quote info' },
    R({ key: 'category', label: 'Category', type: 'select', options: meta.categories.map((c) => ({ value: c.name, label: c.name })), required: true, allowEmpty: false, readonly: !isNew || ro, hint: 'Sets the number prefix. Fixed after the first save.' }),
    { key: 'number_view', label: 'Quote no.', readonly: true }, R({ key: 'quote_date', label: 'Quote date', type: 'date', required: true }),
    R({ key: 'project_id', label: 'Project (search by name or customer)', type: 'combo', options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name} — ${p.customer_name}` })), required: true, span: 4, onChange: (v) => onProject(v) }), { key: 'rev_view', label: 'Rev.', readonly: true, type: 'number' },
    { key: 'project_code', label: 'Project code', readonly: true }, { key: 'project_no', label: 'Project no.', readonly: true }, { key: 'customer_name', label: 'Customer', readonly: true },
    R({ key: 'project_details', label: 'Project details', required: true, span: 6, hint: 'Printed on the proposal. Defaults to the project name.' }),
    R({ key: 'subject', label: 'Subject', required: true, span: 6, placeholder: 'e.g. GEOPHYSICAL TESTS' }),
    R({ key: 'legacy_no', label: 'Legacy no.', hint: 'Number from an older system (optional)' }), R({ key: 'legacy_date', label: 'Legacy date', type: 'date' }),
    { type: 'section', label: 'Contact info' },
    R({ key: 'signed_by', label: 'From (signs the quote)', type: 'combo', options: empOpts, required: true, span: 3 }),
    R({ key: 'contact_id', label: 'Contact', type: 'combo', options: [], required: true, span: 3, onChange: () => fillFromContact() }),
    R({ key: 'attn_to', label: 'Attn. to', required: true, span: 2 }), R({ key: 'attn_pos', label: 'Attn. position', required: true, span: 2 }), R({ key: 'inquiry_via', label: 'Inquiry received via', type: 'select', options: L.inquiry_via }),
    R({ key: 'to_address', label: 'To (address block)', type: 'textarea', required: true, span: 4, rows: 3 }), R({ key: 'inquiry_ref', label: 'Inquiry (reference / date)', required: true, span: 2, placeholder: 'e.g. e-mail dated 12/03/2027' }),
    { type: 'section', label: 'Terms and other controls' },
    R({ key: 'currency', label: 'Currency', type: 'select', options: currencies, allowEmpty: false, required: true, onChange: () => recalc() }), R({ key: 'discount_pct', label: 'Discount %', type: 'number', min: 0, max: 100, onChange: () => recalc() }),
    R({ key: 'vat_pct', label: 'VAT %', type: 'number', min: 0, max: 100, onChange: () => recalc() }), R({ key: 'validity_days', label: 'Validity (days)', type: 'number', min: 1 }),
    R({ key: 'terms', label: 'Payment terms', type: 'select', options: L.terms }), R({ key: 'payment_method', label: 'Payment method', type: 'select', options: L.payment_methods }),
    R({ key: 'use_alt_form', label: 'Use alternative form (one combined table, no group headings or sub-totals)', type: 'checkbox', span: 4 }),
    { type: 'section', label: 'Additional info' },
    R({ key: 'remarks', label: 'Remarks', type: 'textarea', span: 6, rows: 2 }),
    { key: 'quote_file', label: 'Quote file', readonly: true, span: 3 }, { key: 'file_status', label: 'File status', readonly: true }, { key: 'declined_flag', label: 'Declined', type: 'checkbox', readonly: true },
    { key: 'decline_reason', label: 'Declined message', type: 'textarea', readonly: true, span: 6, rows: 2, show: (v) => !!v.declined_flag },
    { type: 'tab', label: 'Quote Lines' },
    { type: 'tab', label: 'Confirmation' },
    { type: 'tab', label: 'Additional Information' },
    R({ key: 'add_remarks', label: 'Add. remarks', type: 'textarea', span: 3, rows: 3 }), R({ key: 'conditions', label: 'Conditions', type: 'textarea', span: 3, rows: 5 }),
    R({ key: 'scope', label: 'Scope of work', type: 'textarea', span: 3, rows: 3 }), R({ key: 'site_clearance', label: 'Site clearance', type: 'textarea', span: 3, rows: 3 }),
    R({ key: 'accessibility', label: 'Accessibility', type: 'textarea', span: 6, rows: 3 }),
    R({ key: 'requires_noc', label: 'Requires NOC (no-objection certificate)', type: 'checkbox', span: 2 }), R({ key: 'start_of_work', label: 'Start of work', span: 4 }),
    R({ key: 'expected_start', label: 'Expected start', type: 'date' }), R({ key: 'expected_completion', label: 'Expected completion', type: 'date' }), R({ key: 'work_schedule', label: 'Work schedule', span: 2 }),
    R({ key: 'header_tpl', label: 'Header template', type: 'select', options: D.headers.map((t) => t.name), onChange: (v) => { const t = D.headers.find((x) => x.name === v); f.set('header_text', t ? t.text : ''); } }), R({ key: 'header_text', label: 'Header text (printed under the letterhead)', type: 'textarea', span: 4, rows: 2 }),
    R({ key: 'footer_tpl', label: 'Footer template', type: 'select', options: D.footers.map((t) => t.name), onChange: (v) => { const t = D.footers.find((x) => x.name === v); f.set('footer_text', t ? t.text : ''); } }), R({ key: 'footer_text', label: 'Footer text (printed at the end)', type: 'textarea', span: 4, rows: 2 }),
    { type: 'tab', label: 'Status & Market' },
    { type: 'section', label: 'Sales analysis (used by the quotation dashboards and market analysis)' },
    M({ key: 'inquiry_source', label: 'Inquiry source', type: 'select', options: meta.inquiry_sources }), M({ key: 'market_outcome', label: 'Outcome', type: 'select', options: meta.outcomes, allowEmpty: false, required: true }),
    M({ key: 'decision_date', label: 'Customer decision expected by', type: 'date' }),
    M({ key: 'expected_value', label: 'Expected value', type: 'number', min: 0, hint: 'Defaults to the quotation total when left empty', onChange: () => weighted() }), M({ key: 'win_probability', label: 'Win probability %', type: 'number', min: 0, max: 100, onChange: () => weighted() }),
    { key: 'weighted_view', label: 'Weighted value', readonly: true },
    M({ key: 'competitors', label: 'Competitors', span: 4, placeholder: 'e.g. Terra Geo Services, Gulf Geophysics' }), M({ key: 'lost_reason', label: 'Lost reason', type: 'select', options: meta.lost_reasons, span: 2, show: (v) => v.market_outcome === 'Lost' }),
    M({ key: 'market_notes', label: 'Notes', type: 'textarea', span: 6, rows: 3 }),
    { type: 'tab', label: 'Approval Activities' },
    { type: 'tab', label: 'Published Contacts' },
  ];
  f = form(fields, values);
  const pane = (label) => f.panes.find((p) => p.label === label);
  const mount = (label) => ({ append: (n) => { n.style.gridColumn = '1 / -1'; n.style.minWidth = '0'; pane(label).el.append(n); } });

  // ----- financial panel (always visible) -----
  const finEl = h('div'), stEl = h('div'), apEl = h('div');
  const aside = h('div', { class: 'col', style: { gap: '12px' } }, finEl, stEl, apEl);
  const weighted = () => { const ev = f.ctl.expected_value.get() ?? calcTotals(lines, f.ctl.discount_pct.get(), f.ctl.vat_pct.get()).sub, p = f.ctl.win_probability.get(); f.ctl.weighted_view.set(p == null ? '—' : money(ev * p / 100)); };
  const recalc = () => {
    const c = calcTotals(lines, f.ctl.discount_pct.get(), f.ctl.vat_pct.get());
    const cur = f.ctl.currency.get() || 'SAR';
    finEl.replaceChildren(panelKv('Financials', [['Total lines', money(c.sub)], ['Discount amount', c.d ? '− ' + money(c.d) : money(0)], ['Tax amount', money(c.t)], [`Grand total (${cur})`, money(c.total), 'tot']]));
    if (lineSummary) lineSummary.textContent = `${lines.length} line(s) · ${money(c.sub)} before discount`;
    weighted();
  };
  const drawStatus = () => {
    stEl.replaceChildren(panelKv('Quote status', [['Status', statusCell(rec ? rec.status : 'draft')], ['Quote file', rec && rec.quote_file ? h('span', { title: rec.quote_file }, rec.file_status) : 'Not created'], ['Last confirmation', rec && rec.last_conf_no], ['Last confirmed', rec && fdate(rec.last_conf_date)]]));
    apEl.replaceChildren(rec ? panelKv('Approval', [['Prepared', rec.created_by], ['Submitted', rec.submitted_by ? `${rec.submitted_by} · ${fdt(rec.submitted_at)}` : null], ['Checked', rec.checked_by ? `${rec.checked_by} · ${fdt(rec.checked_at)}` : null], ['Approved', rec.approved_by ? `${rec.approved_by} · ${fdt(rec.approved_at)}` : null]]) : h('div'));
  };

  // ----- insert-default helpers (the green "+") -----
  const addPlus = (key, getText, title = 'Insert default text') => {
    const c = f.ctl[key]; if (!c || ro) return;
    const wrap = c.el.closest('.f'), lb = wrap && wrap.querySelector('label.lb');
    if (lb) lb.append(h('button', { type: 'button', class: 'qx-plus', title, onclick: async () => { const t = await getText(); if (!t) return; const cur = c.get(); c.set(cur && !cur.includes(t) ? cur + '\n' + t : t); } }, '+'));
  };
  for (const [k, dk] of [['remarks', 'q_def_remarks'], ['add_remarks', 'q_def_add_remarks'], ['scope', 'q_def_scope'], ['site_clearance', 'q_def_site_clearance'], ['accessibility', 'q_def_accessibility'], ['start_of_work', 'q_def_start_of_work'], ['work_schedule', 'q_def_work_schedule']]) addPlus(k, () => D[dk]);
  addPlus('conditions', () => D.default_conditions);
  addPlus('to_address', async () => (await contactInfo()).to_address, 'Insert the customer address block');
  if (!ro) {
    const clb = f.ctl.contact_id.el.closest('.f').querySelector('label.lb');
    clb.append(h('button', { type: 'button', class: 'qx-plus', title: 'Add a contact (project or customer)', onclick: () => { const pid = f.ctl.project_id.get(); if (!pid) return toast('Choose the project first', 'err'); openNewContact(projById.get(Number(pid)), async (c) => { await loadContacts(pid); f.set('contact_id', c); await fillFromContact(); }); } }, '+'));
  }

  // ----- Quote Lines tab -----
  const sel = new Set();
  const tb = h('tbody');
  const units = L.units;
  const groupKey = (l) => (l.no_group ? '' : l.service_group || '');
  const regroup = () => { const first = new Map(); lines.forEach((l, i) => { const k = groupKey(l); if (!first.has(k)) first.set(k, i); }); const idx = new Map(lines.map((l, i) => [l, i])); lines.sort((a, b) => first.get(groupKey(a)) - first.get(groupKey(b)) || idx.get(a) - idx.get(b)); };
  const drawLines = () => {
    tb.replaceChildren();
    if (!lines.length) tb.append(h('tr', {}, h('td', { colspan: 12, class: 'empty' }, ro ? 'No lines' : 'No lines yet. Use "Add multiple items" to pick from the service catalogue, or "Add line".')));
    let grp = Symbol('none'), n = 0;
    for (const l of lines) {
      const g = groupKey(l);
      if (g !== grp) { grp = g; if (g) tb.append(h('tr', { class: 'grp' }, h('td', { colspan: 12 }, g))); }
      n++;
      const tot = h('td', { class: 'right nowrap' });
      const setTot = () => { tot.textContent = l.included ? 'Included' : l.price_only ? 'Price only' : l.accounted === 0 ? 'Optional' : money(lineAmount(l)); };
      setTot();
      const inp = (key, o = {}) => { const el = h('input', { value: l[key] ?? '', disabled: ro, ...o }); el.addEventListener('input', () => { l[key] = el.value; setTot(); recalc(); }); return el; };
      const chk = (key, title) => h('input', { type: 'checkbox', title, disabled: ro, checked: key === 'accounted' ? l.accounted !== 0 : !!l[key], onchange: (e) => { l[key] = e.target.checked ? 1 : 0; if (key === 'included' && l.included) l.unit_price = 0; drawLines(); } });
      const meta2 = [l.method, l.accreditation, l.borehole_depth ? 'Depth ' + l.borehole_depth : '', l.use_min ? 'Minimum applies' : ''].filter(Boolean).join(' · ');
      tb.append(h('tr', { ondblclick: () => !ro && editLine(l) },
        h('td', {}, h('input', { type: 'checkbox', checked: sel.has(l), onchange: (e) => (e.target.checked ? sel.add(l) : sel.delete(l)) })), h('td', {}, n), h('td', { class: 'mono muted' }, l.service_code || ''),
        h('td', { style: { minWidth: '200px' } }, inp('description'), meta2 ? h('div', { class: 'muted', style: { fontSize: '11.5px', marginTop: '2px' } }, meta2) : null),
        h('td', { style: { width: '84px' } }, ro ? l.unit : (() => { const s = h('select', {}, ...units.map((u) => h('option', { selected: u === l.unit }, u))); if (l.unit && !units.includes(l.unit)) s.append(h('option', { selected: true }, l.unit)); s.onchange = () => (l.unit = s.value); return s; })()),
        h('td', { style: { width: '84px' } }, inp('quantity', { type: 'number', step: 'any', min: 0 })), h('td', { style: { width: '96px' } }, l.included ? h('span', { class: 'muted' }, '—') : inp('unit_price', { type: 'number', step: 'any', min: 0 })),
        h('td', { class: 'center' }, chk('price_only', 'Price only: unit price quoted, quantity open')), h('td', { class: 'center' }, chk('included', 'Included in another service (price 0)')), h('td', { class: 'center' }, chk('accounted', 'Accounted: counted in the total (untick for an optional item)')), tot,
        h('td', { class: 'nowrap' }, ro ? null : h('button', { class: 'btn sm ghost', type: 'button', title: 'Edit all line fields', onclick: () => editLine(l) }, icon('edit')))));
    }
    recalc();
    tabLabels();
  };
  const oneSel = () => { if (sel.size !== 1) { toast('Select exactly one line first', 'err'); return null; } return [...sel][0]; };
  const move = (dir) => {
    if (!sel.size) return toast('Select the lines to move', 'err');
    const idx = lines.map((l, i) => i).filter((i) => sel.has(lines[i]));
    if (dir < 0) { for (const i of idx) if (i > 0 && !sel.has(lines[i - 1])) [lines[i - 1], lines[i]] = [lines[i], lines[i - 1]]; }
    else { for (const i of idx.reverse()) if (i < lines.length - 1 && !sel.has(lines[i + 1])) [lines[i + 1], lines[i]] = [lines[i], lines[i + 1]]; }
    drawLines();
  };
  function editLine(l) {
    const draft = l ? { ...l } : { service_group: 'General', unit: L.units[0], quantity: 1, unit_price: 0, accounted: 1, test_limits: 'N/A', location: 'Geophysical in-situ' };
    get('/api/x/services-picker').then((svc) => {
      const active = svc.filter((s) => s.active || (l && s.id === l.service_id));
      const groups = [...new Set(svc.map((s) => s.service_group))];
      const opts = (g) => active.filter((s) => !g || s.service_group === g).map((s) => ({ value: s.id, label: `${s.code} · ${s.description}` }));
      const lt = (a) => a.set('line_total', money(lineAmount({ unit_price: a.ctl.unit_price.get(), quantity: a.ctl.quantity.get(), price_only: a.ctl.price_only.get(), included: a.ctl.included.get(), accounted: a.ctl.accounted.get(), use_min: a.ctl.use_min.get(), min_unit_price: a.ctl.min_unit_price.get(), min_quantity: a.ctl.min_quantity.get() })));
      const apply = (v) => {
        const { search_cat, line_total, ...rest } = v;
        if (!rest.price_only && !rest.included && !(Number(rest.quantity) > 0)) throw new Error('Enter a quantity, or tick "Price only" if the quantity is open');
        const svcRow = rest.service_id ? svc.find((x) => x.id === Number(rest.service_id)) : null;
        const next = { ...(l || {}), ...rest, service_id: rest.service_id ? Number(rest.service_id) : null, service_code: svcRow ? svcRow.code : (l && l.service_code) || null, price_only: rest.price_only ? 1 : 0, included: rest.included ? 1 : 0, accounted: rest.accounted ? 1 : 0, no_group: rest.no_group ? 1 : 0, use_min: rest.use_min ? 1 : 0 };
        if (next.included) next.unit_price = 0;
        if (l) Object.assign(l, next); else lines.push(next);
        regroup(); drawLines();
      };
      modalForm({
        title: l ? `Quote line: ${draft.description}` : 'Quote line · new', size: 'wide', values: { ...draft, line_total: money(lineAmount(draft)) }, submit: 'Save & close',
        fields: [
          { type: 'section', label: 'Main information' },
          { key: 'search_cat', label: 'Search category', type: 'combo', options: groups, span: 2, onChange: (v, a) => a.ctl.service_id.setOptions(opts(v)) },
          { key: 'service_group', label: 'Category', required: true, span: 2 },
          { key: 'service_id', label: 'Test / service id', type: 'combo', options: opts(null), span: 2, hint: 'Choose from the catalogue so sales are reported per service. Leave empty for a custom line.', onChange: (v, a) => { const s = svc.find((x) => x.id === Number(v)); if (!s) return; a.set('service_group', s.service_group); a.set('description', s.description); a.set('method', s.method); a.set('unit', s.unit); a.set('unit_price', s.price); a.set('location', s.location || 'In-situ'); a.set('accreditation', s.accredited ? 'Accredited' : ''); if (!a.ctl.quantity.get()) a.set('quantity', 1); lt(a); } },
          { key: 'description', label: 'Description (editable per quotation)', type: 'textarea', required: true, span: 6, rows: 2 },
          { key: 'method', label: 'Test method', span: 2 }, { key: 'accreditation', label: 'Accreditation', span: 2 }, { key: 'location', label: 'Location', span: 2 },
          { key: 'borehole_depth', label: 'Borehole depth', span: 2 }, { key: 'test_limits', label: 'Limits' },
          { type: 'section', label: 'Prices & controls' },
          { key: 'unit', label: 'Unit', type: 'select', options: L.units, required: true, allowEmpty: false }, { key: 'unit_price', label: 'Price', type: 'number', min: 0, required: true, onChange: (v, a) => lt(a) }, { key: 'quantity', label: 'Quantity', type: 'number', min: 0, onChange: (v, a) => lt(a) },
          { key: 'line_total', label: 'Line total', readonly: true },
          { key: 'price_only', label: 'Price only (quantity open)', type: 'checkbox', span: 2, onChange: (v, a) => lt(a) }, { key: 'included', label: 'Included in another service', type: 'checkbox', span: 2, onChange: (v, a) => lt(a) }, { key: 'accounted', label: 'Accounted (counted in the total)', type: 'checkbox', span: 2, onChange: (v, a) => lt(a) },
          { key: 'no_group', label: 'Print outside the category heading', type: 'checkbox', span: 3 },
          { type: 'section', label: 'Minimum price' },
          { key: 'use_min', label: 'Use minimum prices', type: 'checkbox', span: 2, onChange: (v, a) => lt(a) }, { key: 'min_unit_price', label: 'Minimum unit price', type: 'number', min: 0, show: (v) => v.use_min, onChange: (v, a) => lt(a) }, { key: 'min_quantity', label: 'Minimum quantity', type: 'number', min: 0, show: (v) => v.use_min, onChange: (v, a) => lt(a) },
        ],
        buttons: [{ label: 'Save & new', onClick: async (ctx, ff) => { apply(ff.get()); setTimeout(() => editLine(null), 50); } }],
        onSubmit: async (v) => apply(v),
      });
    }).catch(fail);
  }
  lineSummary = h('span', { class: 'muted' });
  const insertItems = (items, withGroups) => {
    for (const { s, price, qty, price_only } of items) lines.push({ service_id: s.id, service_code: s.code, service_group: s.service_group, description: s.description, method: s.method, unit: s.unit, unit_price: price, quantity: qty, price_only: price_only ? 1 : 0, included: 0, accounted: 1, location: s.location, accreditation: s.accredited ? 'Accredited' : null, test_limits: 'N/A', no_group: withGroups ? 0 : 1 });
    regroup(); drawLines(); toast(`${items.length} item(s) added`);
  };
  const lineBar = h('div', { class: 'row wrap gap-s', style: { marginBottom: '8px' } },
    ro ? null : [btn('Add line', 'plus', () => editLine(null), 'sm primary'), btn('Add multiple items', 'layers', () => openItemPicker({ title: 'Add multiple items to the quotation', onInsert: insertItems }), 'sm'),
      btn('Edit', 'edit', () => { const l = oneSel(); l && editLine(l); }, 'sm'), btn('Set price only', null, () => { if (!sel.size) return toast('Select lines first', 'err'); sel.forEach((l) => (l.price_only = 1)); drawLines(); }, 'sm'),
      btn('↑ Move up', null, () => move(-1), 'sm'), btn('↓ Move down', null, () => move(1), 'sm'),
      btn('Delete selected', 'trash', async () => { if (!sel.size) return toast('Tick the lines to delete first', 'err'); if (await confirmBox('Delete lines', `Delete ${sel.size} selected line(s)?`, { danger: true, okLabel: 'Delete' })) { lines = lines.filter((l) => !sel.has(l)); sel.clear(); drawLines(); } }, 'sm danger')],
    btn('Export', 'download', () => downloadCsv(`quote-lines-${rec ? rec.number : 'new'}`, [{ label: 'Id', key: 'service_code' }, { label: 'Description', key: 'description' }, { label: 'Method', key: 'method' }, { label: 'Unit', key: 'unit' }, { label: 'Qty', key: 'quantity' }, { label: 'Price', key: 'unit_price' }, { label: 'Total', csv: (l) => lineAmount(l) }], lines), 'sm'), h('span', { class: 'grow' }), lineSummary);
  const selAll = h('input', { type: 'checkbox', title: 'Select all', onchange: (e) => { lines.forEach((l) => (e.target.checked ? sel.add(l) : sel.delete(l))); drawLines(); } });
  mount('Quote Lines').append(h('div', {}, lineBar, h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, h('th', {}, selAll), [['#'], ['Id'], ['Line description'], ['Unit'], ['Qty'], ['Price'], ['PO', 'Price only: unit price quoted, quantity open'], ['Inc', 'Included in another service'], ['Acc', 'Accounted: counted in the total'], ['Total'], ['']].map(([x, tip], i) => h('th', { title: tip, class: [4, 5, 9].includes(i) ? 'right' : i >= 6 && i <= 8 ? 'center' : '' }, x)))), tb))));

  // ----- Confirmation tab -----
  const confBox = h('div');
  const drawConf = () => {
    confBox.replaceChildren();
    if (!rec) return confBox.append(h('p', { class: 'muted' }, 'Save the quotation first. Once it is approved you can record the customer\'s confirmation here.'));
    const okToConfirm = ['approved', 'part_confirmed'].includes(rec.status) && can('write');
    confBox.append(h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, okToConfirm ? btn('Confirm quote', 'check', () => openConfirmDialog(rec, () => reopen(rec.id)), 'green') : null, h('span', { class: 'muted' }, rec.last_conf_no ? `Last confirmation ${rec.last_conf_no} on ${fdate(rec.last_conf_date)}` : ['approved', 'part_confirmed'].includes(rec.status) ? 'Not confirmed by the customer yet.' : 'The quotation must be approved before the customer can confirm it.')));
    const confQty = Object.fromEntries(rec.confirmed.map((c) => [c.quotation_line_id, c.qty]));
    confBox.append(h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Confirmation no.', 'Date confirmed', 'Confirm reference', 'Ref. date', 'Status', 'Payment terms', 'Value'].map((x, i) => h('th', { class: i === 6 ? 'right' : '' }, x)))),
      h('tbody', {}, rec.confirmations.length ? rec.confirmations.map((c) => h('tr', {}, h('td', {}, h('a', { href: '#/confirmations/' + c.id }, c.number)), h('td', {}, fdate(c.conf_date)), h('td', {}, c.conf_ref || c.po_number || ''), h('td', {}, fdate(c.ref_date)), h('td', {}, chip('conf', c.status)), h('td', {}, c.terms || ''), h('td', { class: 'right' }, money(c.total)))) : h('tr', {}, h('td', { colspan: 7, class: 'empty' }, 'No confirmations yet')))));
    if (rec.confirmations.length) confBox.append(h('h4', { style: { margin: '16px 0 6px' } }, 'Confirmed quantity per line'), h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Service', 'Unit', 'Quoted', 'Confirmed'].map((x, i) => h('th', { class: i >= 2 ? 'right' : '' }, x)))), h('tbody', {}, rec.lines.map((l) => h('tr', {}, h('td', {}, l.description), h('td', {}, l.unit), h('td', { class: 'right' }, l.price_only ? 'Price only' : num(l.quantity)), h('td', { class: 'right' }, confQty[l.id] != null ? num(confQty[l.id]) : '—'))))));
  };
  mount('Confirmation').append(confBox);

  // ----- Approval activities tab -----
  const actBox = h('div');
  const drawAct = () => {
    actBox.replaceChildren();
    if (rec && rec.status === 'declined' && rec.decline_reason) actBox.append(h('div', { class: 'alert err' }, h('div', {}, h('b', {}, `Declined by ${rec.declined_by}: `), rec.decline_reason, h('div', { class: 'muted', style: { marginTop: '4px' } }, 'The author removes the document, corrects the quotation and submits it again.'))));
    actBox.append(activityList(rec ? rec.activity : [], 'No activity yet. Submit, check, approve and decline actions are recorded here with who, when and the comment.'));
  };
  mount('Approval Activities').append(actBox);

  // ----- Published contacts tab -----
  const pubBox = h('div');
  {
    const body = h('tbody');
    const addCombo = combo({ options: [], placeholder: 'Add a project / customer contact…', onChange: (v) => { const c = contacts.list.find((x) => String(x.id) === String(v)); if (!c) return; if (!published.some((p) => p.contact_id === c.id)) published.push({ contact_id: c.id, name: c.name, email: c.email, mobile: c.mobile, role: published.length ? 'Copy to' : 'Addressee', publish: 1 }); addCombo.set(''); draw(); } });
    const draw = () => {
      addCombo.setOptions(contacts.list.map((c) => ({ value: c.id, label: `${c.name}${c.job_title ? ' — ' + c.job_title : ''}` })));
      body.replaceChildren();
      if (!published.length) body.append(h('tr', {}, h('td', { colspan: 6, class: 'empty' }, 'Nobody is listed yet. Add the people who receive this quotation.')));
      for (const c of published) {
        const i2 = (key, o = {}) => { const el = h('input', { value: c[key] ?? '', disabled: ro, ...o }); el.addEventListener('input', () => (c[key] = el.value)); return el; };
        body.append(h('tr', {}, h('td', {}, i2('name')), h('td', {}, i2('role')), h('td', {}, i2('email', { type: 'email' })), h('td', {}, i2('mobile')), h('td', { class: 'center' }, h('input', { type: 'checkbox', disabled: ro, checked: c.publish !== 0, onchange: (e) => (c.publish = e.target.checked ? 1 : 0) })),
          h('td', {}, ro ? null : h('button', { class: 'btn sm ghost danger', type: 'button', onclick: () => { published.splice(published.indexOf(c), 1); draw(); tabLabels(); } }, icon('x')))));
      }
      tabLabels();
    };
    drawPublished = draw;
    pubBox.append(h('p', { class: 'muted', style: { marginTop: 0 } }, 'People who receive the approved quotation. Pick the contact on the header tab or add more people here.'),
      ro ? null : h('div', { class: 'row gap-s', style: { marginBottom: '8px' } }, h('div', { class: 'grow' }, addCombo.el), btn('Add manual row', 'plus', () => { published.push({ name: '', role: '', publish: 1 }); draw(); }, 'sm')),
      h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Name', 'Role', 'E-mail', 'Mobile', 'Receives', ''].map((x) => h('th', {}, x)))), body)));
    mount('Published Contacts').append(pubBox);
  }

  // ----- action bar -----
  const barEl = h('div', { class: 'qx-bar' });
  const reopen = (nid) => { m.close(); onChange && onChange(); openQuoteEditor(nid, { onChange }); };
  const drawBar = () => {
    barEl.replaceChildren();
    if (!rec) return barEl.append(h('span', { class: 'muted' }, 'New quotation: pick the project, fill the header, add the lines, then save. The number is assigned on the first save.'));
    const st = rec.status;
    barEl.append(statusCell(st), h('span', { class: 'chip gray' }, 'Rev ' + rec.rev), rec.is_latest ? null : h('span', { class: 'chip purple' }, 'Superseded'), h('span', { class: 'grow' }));
    const act = (label, ic, fn, cls = '') => barEl.append(btn(label, ic, fn, 'sm ' + cls));
    act('Preview', 'eye', () => window.open(`/print/quotation/${rec.id}`, '_blank', 'noopener'));
    if (rec.quote_file) act('Quote document', 'file', () => window.open(`/api/x/quotations/${rec.id}/document`, '_blank', 'noopener'));
    if (st === 'draft' && can('write')) act('Submit for approval', 'send', async () => { try { await saveNow(); } catch (e) { return fail(e); } await quoteAction(rec, 'submit', () => reopen(rec.id)); }, 'orange');
    if (st === 'checking' && can('check_quote')) { act('Check document', 'check', () => quoteAction(rec, 'check', () => reopen(rec.id)), 'green'); act('Decline', 'x', () => quoteAction(rec, 'decline', () => reopen(rec.id)), 'danger'); }
    if (st === 'approval' && can('approve_quote')) { act('Approve document', 'check', () => quoteAction(rec, 'approve', () => reopen(rec.id)), 'green'); act('Decline', 'x', () => quoteAction(rec, 'decline', () => reopen(rec.id)), 'danger'); }
    if (st === 'declined' && can('write')) act('Remove document & recreate', 'undo', () => quoteAction(rec, 'remove-document', () => reopen(rec.id)), 'primary');
    if (['approved', 'part_confirmed'].includes(st) && can('write')) act('Confirm quote', 'check', () => openConfirmDialog(rec, () => reopen(rec.id)), 'green');
    if (['approved', 'part_confirmed', 'confirmed'].includes(st) && rec.is_latest && can('write')) act('Revise', 'refresh', () => reviseQuote(rec, (nid) => reopen(nid)));
    if (can('write')) act('Create copy', 'copy', () => openCopyDialog(rec, (nid) => reopen(nid)));
    if (st === 'approved' && !rec.confirmations.length && can('approve_quote')) act('Cancel approval', 'undo', () => quoteAction(rec, 'unapprove', () => reopen(rec.id)), 'ghost');
    const fb = filesBtn('quotation', rec.id, rec.number); fb.classList.add('sm'); barEl.append(fb);
  };

  // ----- save -----
  const buildBody = () => {
    lines.forEach((l, i) => { if (!String(l.description || '').trim()) throw new Error(`Line ${i + 1}: description is required`); if (!l.included && !l.price_only && !(Number(l.quantity) > 0)) throw new Error(`Line ${i + 1} (${l.description}): enter a quantity, or tick "Price only" if the quantity is open`); });
    const v = f.get();
    for (const p of published) if (!String(p.name || '').trim()) throw new Error('Published contacts: every row needs a name');
    return { ...v, lines: lines.map((l) => ({ service_id: l.service_id, service_group: l.service_group, description: l.description, method: l.method, unit: l.unit, unit_price: Number(l.unit_price) || 0, quantity: Number(l.quantity) || 0, price_only: l.price_only, included: l.included, accounted: l.accounted === 0 ? 0 : 1, use_min: l.use_min, min_unit_price: l.min_unit_price, min_quantity: l.min_quantity, no_group: l.no_group, accreditation: l.accreditation, borehole_depth: l.borehole_depth, location: l.location, test_limits: l.test_limits, service_code: l.service_code })), published_contacts: published.map((c) => ({ contact_id: c.contact_id || null, name: c.name, email: c.email, mobile: c.mobile, role: c.role, publish: c.publish === 0 ? 0 : 1 })) };
  };
  const tabLabels = () => {
    const set = (label, n) => { const p = pane(label); if (p) p.btn.textContent = n ? `${label} (${n})` : label; };
    set('Quote Lines', lines.length); set('Confirmation', rec ? rec.confirmations.length : 0); set('Approval Activities', rec ? rec.activity.length : 0); set('Published Contacts', published.length);
  };
  const applyRecord = (r) => {
    rec = r; lines = r.lines.map((l) => ({ ...l })); published = r.published.map((c) => ({ ...c })); sel.clear();
    f.set('number_view', r.number); f.set('rev_view', r.rev); f.set('quote_file', r.quote_file); f.set('file_status', r.file_status); f.set('declined_flag', r.status === 'declined');
    f.ctl.category.el.disabled = true;
    m.el.querySelector('.modal-h h3').textContent = `Quote: ${r.number} Rev.${r.rev}`;
    drawLines(); drawStatus(); drawBar(); drawConf(); drawAct(); drawPublished && drawPublished();
  };
  const saveNow = async () => {
    const body = buildBody();
    let sid;
    if (rec) { await put('/api/quotations/' + rec.id, body); sid = rec.id; } else sid = (await post('/api/quotations', body)).id;
    applyRecord(await get(`/api/x/quotations/${sid}/full`));
    return sid;
  };

  const body = h('div', { class: 'mf-split' }, h('div', { class: 'mf-main' }, barEl, f.el), h('aside', { class: 'mf-aside' }, aside));
  const buttons = [{ label: 'Close', onClick: () => {} }];
  if (ro && rec && can('write')) buttons.push({ label: 'Save market data', cls: 'primary', closes: false, onClick: async () => { const v = Object.fromEntries(MARKET.map((k) => [k, f.ctl[k].get()])); await put(`/api/x/quotations/${rec.id}/market`, v); toast('Market data saved'); onChange && onChange(); return false; } });
  if (!ro) buttons.push({ label: 'Save', closes: false, onClick: async () => { await saveNow(); toast('Quotation saved'); onChange && onChange(); return false; } }, { label: 'Save & close', cls: 'primary', onClick: async () => { await saveNow(); toast('Quotation saved'); } });
  m = modal({ title: rec ? `Quote: ${rec.number} Rev.${rec.rev}` : 'New quote', body, size: 'xl', buttons, onClose: () => { onChange && onChange(); if (routed && /^#\/quotations\/./.test(location.hash)) location.hash = '#/quotations'; } });
  if (ro) for (const c of Object.values(f.ctl)) { const i = c.field.type === 'combo' && c.el.querySelector('input'); if (i) i.disabled = true; }
  if (rec) { await loadContacts(rec.project_id); f.set('contact_id', rec.contact_id); } else if (values.project_id) await onProject(values.project_id);
  drawLines(); drawStatus(); drawBar(); drawConf(); drawAct(); drawPublished && drawPublished();
  return m;
}

// small "add contact" dialog (project or customer level)
export function openNewContact(project, done) {
  modalForm({
    title: 'Add contact', size: 'wide', submit: 'Add contact',
    fields: [
      { key: 'level', label: 'Contact belongs to', type: 'select', options: [{ value: 'project', label: 'This project' }, { value: 'customer', label: 'The customer' }], allowEmpty: false, required: true, default: 'project' },
      { key: 'title', label: 'Title', type: 'select', options: state.meta.lookups.titles }, { key: 'name', label: 'Name', required: true, span: 2 }, { key: 'job_title', label: 'Contact title', span: 2 },
      { key: 'mobile', label: 'Mobile (without leading zero)' }, { key: 'email', label: 'E-mail', type: 'email', span: 2 },
    ],
    onSubmit: async (v) => { const { level, ...c } = v; const r = await post('/api/contacts', { ...c, ...(level === 'project' ? { project_id: project.id } : { customer_id: project.customer_id }) }); toast('Contact added'); done && done(r.id); },
  });
}
