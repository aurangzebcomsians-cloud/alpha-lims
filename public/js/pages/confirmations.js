import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, money, num, fdate, fdt, today, modal, qs, downloadCsv } from '../util.js';
import { grid } from '../grid.js';
import { form, combo } from '../form.js';
import { state, can, empOptions, prefs } from '../state.js';
import { pageHead, btn, filesBtn } from '../ui.js';
import { openItemPicker, openConfirmDialog, openNewContact, panelKv, activityList, periodBar2, periodRange, uploadEvidence, quoteMeta, askOptional } from './quotations.js';

const dot = (st, label = true) => h('span', { class: 'qx-st' }, h('span', { class: 'sdot ' + (st === 'approved' ? 'green' : 'orange') }), label ? (st === 'approved' ? 'Approved' : 'Needs review') : null);
const lineAmt = (l) => (l.included || l.open_qty || l.quantity == null ? 0 : (Number(l.unit_price) || 0) * (Number(l.quantity) || 0));
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const totals = (lines, disc, tax) => { const sub = round2(lines.reduce((s, l) => s + lineAmt(l), 0)), d = round2(sub * (Number(disc) || 0) / 100), t = round2((sub - d) * (Number(tax ?? 15) || 0) / 100); return { sub, d, t, total: round2(sub - d + t) }; };

// ---------- list ----------
const FILTERS = [['', '<All>'], ['pending', 'Needs review'], ['approved', 'Approved'], ['quotation', 'From a quotation'], ['direct', 'Direct (no quotation)'], ['mine', 'Entered by me'], ['nofile', 'No evidence file attached']];
const COLS = () => [
  { key: 'status', label: 'Status', chip: 'conf', render: (r) => dot(r.status), w: 120, id: 'status', must: true },
  { key: 'number', label: 'Confirmation no.', cls: 'mono', w: 140, render: (r) => h('b', {}, r.number), id: 'number', must: true }, { key: 'conf_date', label: 'Date confirmed', type: 'date', id: 'date' },
  { key: 'conf_ref', label: 'Confirmation ref.', value: (r) => r.conf_ref || r.po_number || r.contract_no || r.email_ref || '', id: 'ref' }, { key: 'ref_date', label: 'Ref. date', type: 'date', id: 'refd' },
  { key: 'conf_source', label: 'Conf. source', value: (r) => r.conf_source || (r.kind === 'direct' ? 'Authorization' : 'Confirmed Quote'), id: 'source' },
  { key: 'quote_number', label: 'Quote no.', cls: 'mono', value: (r) => (r.quote_number ? `${r.quote_number} r${r.quote_rev}` : ''), id: 'quote' }, { key: 'project_code', label: 'Project code', cls: 'mono', id: 'pcode' },
  { key: 'project_name', label: 'Project name', w: 200, id: 'project' }, { key: 'project_details', label: 'Project details', w: 200, id: 'pdetails', hide: true }, { key: 'contract_no', label: 'Contract #', id: 'contract' },
  { key: 'customer_name', label: 'Customer', w: 180, id: 'customer' }, { key: 'duration_days', label: 'Validity (days)', type: 'num', id: 'validity', hide: true }, { key: 'terms', label: 'Payment terms', value: (r) => r.terms || r.payment_method || '', id: 'terms' },
  { key: 'discount_pct', label: 'Discount %', type: 'num', id: 'disc' }, { key: 'use_exact', label: 'Use exact', type: 'bool', id: 'exact' }, { key: 'sample_desc', label: 'Conf. desc.', value: (r) => r.sample_desc || r.subject || '', w: 180, id: 'desc', hide: true },
  { key: 'created_by', label: 'Created by', id: 'by', hide: true }, { key: 'sales_tax', label: 'VAT %', type: 'num', id: 'vat', hide: true }, { key: 'currency', label: 'Cur.', id: 'cur', hide: true },
  { key: 'line_count', label: 'Lines', type: 'num', id: 'lines' }, { key: 'file_count', label: 'Files', type: 'num', id: 'files' },
  { key: 'total', label: 'Value (excl. VAT)', type: 'money', total: true, id: 'total', must: true }, { key: 'approved_by', label: 'Reviewed by', id: 'rev' },
];

export default async function render(root, args) {
  const st = { period: prefs.get('cx.period', 'all'), year: '', filter: '' };
  const hidden = new Set((prefs.get('cx.cols', '') || '').split(',').filter(Boolean));
  if (!prefs.get('cx.cols', '')) COLS().filter((c) => c.hide).forEach((c) => hidden.add(c.id));
  const me = state.me;
  let g, sel = null;
  const rowFilter = (r) => ({ pending: r.status !== 'approved', approved: r.status === 'approved', quotation: r.kind !== 'direct', direct: r.kind === 'direct', mine: r.created_by === me.username, nofile: !r.file_count }[st.filter] ?? true);
  const load = async () => { const pr = periodRange(st.period, st.year); return (await get('/api/confirmations' + qs({ from: pr.from, to: pr.to }))).filter(rowFilter); };
  const B = {};
  const refresh = async () => { sel = null; if (g) { g.setRows(await load()); g.clearSelection(); } sync(); };
  const doApprove = () => approveFlow(sel, refresh);
  const tools = [
    can('write') ? (B.addq = btn('Add from quote', 'plus', addFromQuote, 'primary sm')) : null,
    can('write') ? (B.addd = btn('Add direct confirmation', 'plus', () => openConfEditor(null, { onChange: refresh }), 'sm')) : null,
    (B.edit = btn('Edit', 'edit', () => openConfEditor(sel.id, { onChange: refresh }), 'sm')),
    can('approve_confirmation') ? (B.ok = btn('Approve', 'check', doApprove, 'sm green')) : null,
    can('approve_confirmation') ? (B.un = btn('Cancel approval', 'undo', () => cancelFlow(sel, refresh), 'sm')) : null,
    (B.doc = btn('Open document', 'file', () => window.open(`/print/confirmation/${sel.id}`, '_blank', 'noopener'), 'sm')),
    can('delete') ? (B.del = btn('Delete', 'trash', async () => { if (await confirmBox('Delete confirmation', `Delete ${sel.number}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/confirmations/' + sel.id); toast('Deleted'); refresh(); } catch (e) { fail(e); } } }, 'sm danger')) : null,
    btn('Columns', 'list', () => openColumns(), 'sm'),
  ];
  function sync() {
    const s = sel, ok = s && s.status === 'approved';
    const set = (b, on) => b && (b.disabled = !on);
    set(B.edit, !!s); set(B.ok, !!s && !ok); set(B.un, !!s && ok); set(B.doc, !!s); set(B.del, !!s && !ok);
  }
  const mk = async () => {
    const cols = COLS().filter((c) => c.must || !hidden.has(c.id));
    const ng = grid({ rows: await load(), selectable: true, exportName: 'confirmations', columns: cols, onOpen: (r) => openConfEditor(r.id, { onChange: refresh }), onSelect: (s) => { sel = s.length === 1 ? s[0] : null; sync(); }, toolbar: tools });
    ng.reload = refresh;
    return ng;
  };
  const host = h('div');
  function openColumns() {
    const boxes = COLS().filter((c) => !c.must).map((c) => ({ c, cb: h('input', { type: 'checkbox', checked: !hidden.has(c.id) }) }));
    modal({ title: 'Choose list columns', size: 'sm', body: h('div', { class: 'col gap-s' }, boxes.map(({ c, cb }) => h('label', { class: 'row gap-s', style: { cursor: 'pointer' } }, cb, c.label))), buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Apply', cls: 'primary', onClick: async () => { hidden.clear(); boxes.forEach(({ c, cb }) => !cb.checked && hidden.add(c.id)); prefs.set('cx.cols', [...hidden].join(',') || '-'); sel = null; g = await mk(); host.replaceChildren(g.el); sync(); } }] });
  }
  async function addFromQuote() {
    const qs2 = await get('/api/quotations?status=approved,part_confirmed');
    if (!qs2.length) return toast('No approved quotation is waiting for a customer confirmation', 'err');
    const f = form([{ key: 'qid', label: 'Approved quotation to confirm', type: 'combo', required: true, span: 6, options: qs2.map((x) => ({ value: x.id, label: `${x.number} Rev ${x.rev} · ${x.project_name} — ${x.customer_name} · ${money(x.total)} ${x.currency}${x.status === 'part_confirmed' ? ' (part confirmed)' : ''}` })) }]);
    modal({ title: 'Add confirmation from a quotation', size: 'wide', body: f.el, buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Continue', cls: 'primary', onClick: () => { const x = qs2.find((y) => y.id === Number(f.get().qid)); setTimeout(() => openConfirmDialog(x, (cid) => { refresh(); openConfEditor(cid, { onChange: refresh }); }), 40); } }] });
  }
  g = await mk();
  host.append(g.el);
  const bar = h('div', { class: 'qx-filters' }, ...periodBar2(st, async () => { g.setRows(await load()); sync(); }, 'cx.period'),
    h('label', { class: 'qx-f' }, h('span', {}, 'Filtered by'), (() => { const s = h('select', { class: 'inp sm' }, FILTERS.map(([v, l]) => h('option', { value: v }, l))); s.onchange = async () => { st.filter = s.value; g.setRows(await load()); sync(); }; return s; })()));
  root.append(pageHead({ title: 'Confirmations', sub: 'What the customer actually ordered. Each confirmation is reviewed by a second person (ISO contract review) before work can be registered against it.' }), bar, host);
  sync();
  const seg = args.segs[0];
  if (seg) openConfEditor(seg === 'new' ? null : Number(seg), { onChange: refresh, routed: true });
}

// ---------- contract review actions ----------
export async function approveFlow(c, after) {
  try {
    const full = await get(`/api/x/confirmations/${c.id}/full`);
    const issues = [];
    if (!full.files.length) issues.push('No evidence file (PO / contract / e-mail) is attached.');
    if (!(full.conf_ref || full.po_number || full.contract_no || full.email_ref)) issues.push('No customer reference is recorded.');
    const msg = h('div', { class: 'col gap-s' }, h('p', { style: { margin: 0 } }, 'Contract review: confirm that you checked the attached PO / contract, the reference, and that the services, quantities and prices match what the customer ordered.'), issues.length ? h('div', { class: 'alert warn' }, h('ul', { style: { margin: 0, paddingLeft: '18px' } }, issues.map((i) => h('li', {}, i)))) : h('div', { class: 'alert ok' }, `${full.files.length} evidence file(s) attached, reference ${full.conf_ref || full.po_number || '—'}.`));
    const note = await askOptional('Approve confirmation (contract review)', msg, 'Approve');
    if (note === null) return;
    await post(`/api/confirmations/${c.id}/action/approve`, note ? { comment: note } : {});
    toast('Confirmation approved. Work can now be registered against it.');
    after && after();
  } catch (e) { fail(e); }
}
export async function cancelFlow(c, after) {
  try {
    const note = await askOptional('Cancel approval', `Cancel the approval of ${c.number}? It returns to "needs review" so it can be edited and approved again. This is not possible once orders use it.`, 'Cancel approval');
    if (note === null) return;
    await post(`/api/confirmations/${c.id}/action/unapprove`, note ? { comment: note } : {});
    toast('Approval cancelled'); after && after();
  } catch (e) { fail(e); }
}

// ---------- edit confirmation window ----------
export async function openConfEditor(id, { onChange, routed = false } = {}) {
  let rec;
  try { rec = id ? await get(`/api/x/confirmations/${id}/full`) : null; } catch (e) { fail(e); return null; }
  const meta = await quoteMeta();
  const projects = await get('/api/projects');
  const projById = new Map(projects.map((p) => [p.id, p]));
  const L = state.meta.lookups;
  const isNew = !rec;
  const fromQuote = !!rec && rec.kind !== 'direct';
  const ro = (!!rec && rec.status === 'approved') || !can('write');
  const contacts = { list: [] };
  let lines = rec ? rec.lines.map((l) => ({ ...l })) : [];
  let removed = [];
  const R = (fld) => (ro ? { ...fld, readonly: true } : fld);
  const RQ = (fld) => R(fromQuote ? { ...fld, readonly: true } : fld); // fixed when the confirmation comes from a quotation
  const currencies = L.currencies && L.currencies.length ? L.currencies : ['SAR', 'USD', 'EUR', 'AED', 'JOD', 'KWD'];
  const values = rec ? { ...rec, number_view: rec.number, quote_view: rec.quote_number ? `${rec.quote_number} Rev ${rec.quote_rev}` : '', quote_date_view: fdate(rec.quote_date), amount_view: rec.quote_total != null ? money(rec.quote_total) : '', conf_source: rec.conf_source || (rec.kind === 'direct' ? 'Authorization' : 'Confirmed Quote'), use_exact: rec.use_exact !== 0, show_depth: !!rec.show_depth, show_methods: rec.show_methods !== 0, show_prices: rec.show_prices !== 0 } : {
    number_view: '<<Save to get number>>', conf_date: today(), category_name: meta.categories[0] && meta.categories[0].name, conf_source: 'Authorization', authorization: 'Cash payment', currency: 'SAR', sales_tax: 15, duration_days: 60, discount_pct: 0, use_exact: true, show_methods: true, show_prices: true, show_depth: false,
  };
  let f, m;
  const loadContacts = async (pid) => {
    const cs = pid ? await get('/api/contacts?project_id=' + pid) : [];
    contacts.list = cs;
    f.ctl.contact_id.setOptions(cs.map((c) => ({ value: c.id, label: `${[c.title, c.name].filter(Boolean).join(' ')}${c.job_title ? ' — ' + c.job_title : ''} (${c.level})` })));
  };
  const contactInfo = () => get(`/api/x/contact-info?project_id=${f.ctl.project_id.get() || ''}&contact_id=${f.ctl.contact_id.get() || ''}`);
  const onProject = async (pid) => {
    const p = projById.get(Number(pid)); if (!p) return;
    f.set('project_code', p.code); f.set('project_no', p.customer_ref || ''); f.set('customer_name', p.customer_name);
    if (!f.ctl.project_details.get() || [...projById.values()].some((x) => x.name === f.ctl.project_details.get())) f.set('project_details', p.name);
    await loadContacts(p.id);
    if (!f.ctl.to_address.get()) f.set('to_address', (await get(`/api/x/contact-info?project_id=${p.id}`)).to_address);
  };
  const isDirect = () => !fromQuote;
  const fields = [
    { type: 'tab', label: 'Confirmation Header' },
    { type: 'section', label: 'Main information' },
    R({ key: 'category_name', label: 'Category', type: 'select', options: meta.categories.map((c) => c.name), allowEmpty: false, required: true, readonly: !isNew || ro }), { key: 'number_view', label: 'Confirm. no.', readonly: true }, R({ key: 'conf_date', label: 'Confirm. date', type: 'date', required: true }),
    R({ key: 'project_id', label: 'Project code / search', type: 'combo', options: projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name} — ${p.customer_name}` })), required: true, span: 4, readonly: !isNew, onChange: (v) => onProject(v) }),
    { key: 'project_code', label: 'Project', readonly: true }, { key: 'project_no', label: 'Project no.', readonly: true },
    R({ key: 'project_details', label: 'Project details', span: 4 }), { key: 'customer_name', label: 'Customer', readonly: true, span: 2 },
    R({ key: 'subject', label: 'Subject', span: 3 }), R({ key: 'sample_desc', label: 'Sample description', span: 3 }),
    RQ({ key: 'conf_source', label: 'Conf. source', type: 'select', options: meta.conf_sources, allowEmpty: false, required: true, onChange: () => {} }),
    R({ key: 'conf_ref', label: 'Confirm. ref. (PO / contract / e-mail)', required: true, span: 3 }), R({ key: 'ref_date', label: 'Ref. date', type: 'date' }),
    { key: 'quote_view', label: 'Quotation', readonly: true, show: () => fromQuote }, { key: 'quote_date_view', label: 'Quote date', readonly: true, show: () => fromQuote }, { key: 'amount_view', label: 'Amount (quotation total)', readonly: true, show: () => fromQuote },
    R({ key: 'authorization', label: 'Authorization', type: 'select', options: L.authorizations, required: isDirect(), show: () => isDirect() }), R({ key: 'receipt_no', label: 'Receipt no.', show: () => isDirect() }), R({ key: 'receipt_date', label: 'Receipt date', type: 'date', show: () => isDirect() }),
    R({ key: 'po_number', label: 'PO number' }), R({ key: 'contract_no', label: 'Contract number' }), R({ key: 'email_ref', label: 'E-mail reference' }),
    { type: 'section', label: 'Contact information' },
    R({ key: 'contact_id', label: 'Contact', type: 'combo', options: [], span: 3, onChange: async () => { const i = await contactInfo(); f.set('attn_to', i.attn_to); f.set('attn_pos', i.attn_pos); } }), R({ key: 'attn_to', label: 'Attn. to' }), R({ key: 'attn_pos', label: 'Attn. position' }),
    R({ key: 'to_address', label: 'To', type: 'textarea', span: 6, rows: 2 }),
    { type: 'section', label: 'Terms and other controls' },
    R({ key: 'currency', label: 'Currency', type: 'select', options: currencies, allowEmpty: false, required: true }), R({ key: 'discount_pct', label: 'Discount %', type: 'number', min: 0, max: 100, onChange: () => recalc() }), R({ key: 'sales_tax', label: 'Sales tax %', type: 'number', min: 0, max: 100, onChange: () => recalc() }),
    R({ key: 'duration_days', label: 'Duration (days)', type: 'number', min: 1 }), R({ key: 'terms', label: 'Payment terms', type: 'select', options: L.terms, required: isDirect() }), R({ key: 'payment_method', label: 'Payment method', type: 'select', options: L.payment_methods }),
    R({ key: 'use_exact', label: 'Use exact services / tests (only the confirmed items and quantities may be used downstream)', type: 'checkbox', span: 6 }),
    R({ key: 'show_depth', label: 'Show depth', type: 'checkbox', span: 2 }), R({ key: 'show_methods', label: 'Show test methods', type: 'checkbox', span: 2 }), R({ key: 'show_prices', label: 'Show prices', type: 'checkbox', span: 2 }),
    R({ key: 'remarks', label: 'Remarks', type: 'textarea', span: 6, rows: 2 }),
    { type: 'tab', label: 'Confirmation Lines' },
    { type: 'tab', label: 'Contract Review' },
  ];
  f = form(fields, values);
  const pane = (label) => f.panes.find((p) => p.label === label);
  const mount = (label) => ({ append: (n) => { n.style.gridColumn = '1 / -1'; n.style.minWidth = '0'; pane(label).el.append(n); } });
  // read-only derived fields get their value after creation
  if (rec) { f.ctl.project_code.set(rec.project_code); f.ctl.project_no.set(rec.project_no || ''); f.ctl.customer_name.set(rec.customer_name); }

  // financial + status panels
  const finEl = h('div'), stEl = h('div');
  const aside = h('div', { class: 'col', style: { gap: '12px' } }, finEl, stEl);
  const recalc = () => {
    const c = totals(lines, f.ctl.discount_pct.get(), f.ctl.sales_tax.get());
    finEl.replaceChildren(panelKv('Financials', [['Total lines', money(c.sub)], ['Discount amount', c.d ? '− ' + money(c.d) : money(0)], ['Tax amount', money(c.t)], [`Grand total (${f.ctl.currency.get() || 'SAR'})`, money(c.total), 'tot']]));
  };
  const drawStatus = () => {
    stEl.replaceChildren(panelKv('Confirmation status', [['Status', rec ? dot(rec.status) : 'Not saved yet'], ['Review', rec ? (rec.status === 'approved' ? `Approved by ${rec.approved_by}` : 'Require approval') : 'Require approval'], ['Approved', rec && rec.approved_at ? fdt(rec.approved_at) : null], ['Entered by', rec && rec.created_by], ['Source', f.ctl.conf_source.get()]]));
  };

  // lines tab
  const tb = h('tbody'), sumEl = h('span', { class: 'muted' });
  const drawLines = () => {
    tb.replaceChildren();
    if (!lines.length) tb.append(h('tr', {}, h('td', { colspan: 11, class: 'empty' }, ro ? 'No lines' : 'No lines yet. Use "Add multiple items" to pick the confirmed services.')));
    let grp = null, n = 0;
    for (const l of lines) {
      if (l.service_group !== grp) { grp = l.service_group; if (grp) tb.append(h('tr', { class: 'grp' }, h('td', { colspan: 11 }, grp))); }
      n++;
      const tot = h('td', { class: 'right nowrap' });
      const setTot = () => { tot.textContent = l.included ? 'Included' : l.open_qty || l.quantity == null ? '—' : money(lineAmt(l)); };
      setTot();
      const inp = (key, o = {}) => { const el = h('input', { value: l[key] ?? '', disabled: ro, ...o }); el.addEventListener('input', () => { l[key] = el.value === '' ? (key === 'quantity' ? null : '') : el.value; if (key === 'quantity') l.open_qty = el.value === '' ? 1 : 0; l._dirty = true; setTot(); recalc(); }); return el; };
      tb.append(h('tr', {}, h('td', {}, n), h('td', { class: 'mono muted' }, l.service_code || ''),
        h('td', { style: { minWidth: '230px' } }, l.id ? h('div', {}, l.description) : inp('description'), h('div', { class: 'muted', style: { fontSize: '11.5px' } }, [l.method, l.borehole_depth ? 'Depth ' + l.borehole_depth : '', l.test_limits && l.test_limits !== 'N/A' ? 'Limits ' + l.test_limits : '', l.other_condition].filter(Boolean).join(' · '))),
        h('td', {}, l.unit), h('td', { class: 'center' }, h('input', { type: 'checkbox', checked: !!l.included, disabled: ro, title: 'Price included in another service', onchange: (e) => { l.included = e.target.checked ? 1 : 0; l._dirty = true; setTot(); recalc(); } })),
        h('td', { style: { minWidth: '100px' } }, inp('unit_price', { type: 'number', step: 'any', min: 0 })), h('td', { style: { minWidth: '100px' } }, inp('quantity', { type: 'number', step: 'any', min: 0, placeholder: 'Open' })), tot,
        h('td', { class: 'right' }, l.id ? num(l.registered) : '—'), h('td', { class: 'right' }, l.id ? (l.open_qty || l.quantity == null ? '∞' : num(l.remaining)) : '—'),
        h('td', { class: 'nowrap' }, ro ? null : [h('button', { class: 'btn sm ghost', type: 'button', title: 'Edit line details', onclick: () => editLine(l) }, icon('edit')), h('button', { class: 'btn sm ghost danger', type: 'button', title: 'Remove line', onclick: () => { if (l.id) { if (l.registered > 0) return toast('This line is already used in an order and cannot be removed', 'err'); removed.push({ id: l.id, remove: true }); } lines.splice(lines.indexOf(l), 1); drawLines(); } }, icon('x'))])));
    }
    sumEl.textContent = `${lines.length} line(s)`;
    recalc(); tabLabels();
  };
  function editLine(l) {
    const ff = form([
      { key: 'method', label: 'Test method', span: 3 }, { key: 'borehole_depth', label: 'Depth' }, { key: 'test_limits', label: 'Test limits' }, { key: 'location', label: 'Location', span: 2 },
      { key: 'min_quantity', label: 'Minimum quantity', type: 'number', min: 0 }, { key: 'other_condition', label: 'Other condition', type: 'textarea', span: 6, rows: 2 },
    ], l);
    modal({ title: `Line details: ${l.description}`, size: 'wide', body: ff.el, buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Apply', cls: 'primary', onClick: () => { Object.assign(l, ff.get(), { _dirty: true }); drawLines(); } }] });
  }
  const lineBar = h('div', { class: 'row wrap gap-s', style: { marginBottom: '8px' } },
    ro ? null : btn('Add multiple items', 'layers', () => openItemPicker({ title: 'Add confirmed services', onInsert: (items, withGroups) => { for (const { s, price, qty, price_only } of items) lines.push({ service_id: s.id, service_code: s.code, service_group: withGroups ? s.service_group : '', description: s.description, method: s.method, unit: s.unit, unit_price: price, quantity: price_only ? null : qty, open_qty: price_only ? 1 : 0, included: 0, location: s.location, test_limits: 'N/A', _new: true }); drawLines(); toast(`${items.length} item(s) added`); } }), 'sm primary'),
    btn('Export', 'download', () => downloadCsv(`confirmation-lines-${rec ? rec.number : 'new'}`, [{ label: 'Id', key: 'service_code' }, { label: 'Description', key: 'description' }, { label: 'Unit', key: 'unit' }, { label: 'Price', key: 'unit_price' }, { label: 'Qty', key: 'quantity' }, { label: 'Total', csv: (l) => lineAmt(l) }], lines), 'sm'), h('span', { class: 'grow' }), sumEl);
  mount('Confirmation Lines').append(h('div', {}, lineBar, h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, [['#'], ['Id'], ['Service / test description'], ['Unit'], ['PI', 'Price included in another service'], ['Price'], ['Quantity'], ['Line total'], ['Used', 'Quantity already registered in orders'], ['Left', 'Quantity still available for work'], ['']].map(([x, tip], i) => h('th', { title: tip, class: i >= 5 && i <= 9 ? 'right' : i === 4 ? 'center' : '' }, x)))), tb)),
    h('p', { class: 'muted', style: { fontSize: '12px' } }, 'Work can only be registered for the services and quantities listed here. A quantity left empty means open (unlimited). Exceeding a confirmed quantity needs a variation: edit it here after cancelling the approval.')));

  // contract review tab
  const revBox = h('div');
  const drawReview = () => {
    revBox.replaceChildren();
    if (!rec) return revBox.append(h('p', { class: 'muted' }, 'Save the confirmation first. Then attach the customer\'s PO / contract / e-mail and ask a second person to review and approve it.'));
    const me = state.me;
    const conf = (ok, text, hint) => h('li', { class: ok ? 'ok' : 'todo' }, h('span', { class: 'qx-ck' }, ok ? '✔' : '○'), h('div', {}, h('b', {}, text), hint ? h('div', { class: 'muted' }, hint) : null));
    const mine = rec.created_by === me.username && me.role !== 'admin';
    const picker = h('input', { type: 'file', multiple: true });
    revBox.append(
      h('ul', { class: 'qx-check' },
        conf(rec.files.length > 0, rec.files.length ? `${rec.files.length} evidence file(s) attached` : 'Attach the customer\'s PO / contract / e-mail', 'Open the File Manager and verify it is the correct document.'),
        conf(!!(rec.conf_ref || rec.po_number || rec.contract_no || rec.email_ref), 'Customer reference recorded', rec.conf_ref ? `${rec.conf_ref}${rec.ref_date ? ' dated ' + fdate(rec.ref_date) : ''}` : 'Fill the confirmation reference on the header tab.'),
        conf(lines.length > 0, `${lines.length} confirmed line(s)`, 'Check items, quantities and prices against the customer\'s order (the customer may have confirmed only part of the quotation).'),
        conf(!mine, mine ? 'You entered this confirmation: a second person must review it' : 'Reviewed by a second person', mine ? 'Ask a colleague with contract-review authority to approve it.' : null)),
      rec.files.length ? h('table', { class: 'qtable', style: { margin: '10px 0' } }, h('thead', {}, h('tr', {}, ['File', 'Category', 'Uploaded by'].map((x) => h('th', {}, x)))), h('tbody', {}, rec.files.map((x) => h('tr', {}, h('td', {}, h('a', { href: `/files/${x.id}`, target: '_blank', rel: 'noopener' }, x.name)), h('td', {}, x.category), h('td', {}, x.uploaded_by))))) : null,
      can('write') ? h('div', { class: 'row gap-s', style: { margin: '10px 0' } }, picker, btn('Attach files', 'upload', async () => { if (!picker.files.length) return toast('Choose the file(s) first', 'err'); try { await uploadEvidence('confirmation', rec.id, [...picker.files]); toast('Files attached'); await reload(); } catch (e) { fail(e); } }, 'sm'), filesBtn('confirmation', rec.id, rec.number, 'File manager...', () => reload())) : null,
      rec.status !== 'approved' && rec.cancelled_by ? h('div', { class: 'alert warn' }, `Approval was cancelled by ${rec.cancelled_by} on ${fdt(rec.cancelled_at)}${rec.cancel_note ? ': ' + rec.cancel_note : ''}`) : null,
      h('h4', { style: { margin: '14px 0 4px' } }, 'History'), activityList(rec.activity, 'No history yet.'));
  };
  mount('Contract Review').append(revBox);

  const barEl = h('div', { class: 'qx-bar' });
  const reload = async () => { applyRecord(await get(`/api/x/confirmations/${rec.id}/full`)); onChange && onChange(); };
  const reopen = () => { m.close(); onChange && onChange(); openConfEditor(rec.id, { onChange }); };
  const drawBar = () => {
    barEl.replaceChildren();
    if (!rec) return barEl.append(h('span', { class: 'muted' }, 'Direct confirmation (no quotation): the customer paid cash or authorised the work. Choose the project, record the reference and receipt, add the services and quantities, then save and attach the evidence.'));
    barEl.append(dot(rec.status), h('span', { class: 'chip gray' }, rec.kind === 'direct' ? 'Direct' : 'From quotation'), rec.quotation_id ? h('a', { href: '#/quotations/' + rec.quotation_id }, `${rec.quote_number} Rev ${rec.quote_rev}`) : null, h('span', { class: 'grow' }));
    const act = (label, ic, fn, cls = '') => barEl.append(btn(label, ic, fn, 'sm ' + cls));
    act('Preview', 'eye', () => window.open(`/print/confirmation/${rec.id}`, '_blank', 'noopener'));
    if (rec.status !== 'approved' && can('approve_confirmation')) act('Approve', 'check', () => approveFlow(rec, reopen), 'green');
    if (rec.status === 'approved' && can('approve_confirmation')) act('Cancel approval', 'undo', () => cancelFlow(rec, reopen));
    if (rec.status === 'approved' && can('write')) act('Create order', 'plus', async () => { try { const r = await post('/api/orders', { project_id: rec.project_id }); toast('Order created: now add the services'); m.close(); location.hash = `#/orders/${r.id}`; } catch (e) { fail(e); } }, 'primary');
    if (rec.status !== 'approved' && can('delete')) act('Delete', 'trash', async () => { if (await confirmBox('Delete confirmation', `Delete ${rec.number}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/confirmations/' + rec.id); toast('Deleted'); m.close(); onChange && onChange(); } catch (e) { fail(e); } } }, 'danger');
    const fb = filesBtn('confirmation', rec.id, rec.number, 'File manager...', () => reload()); fb.classList.add('sm'); barEl.append(fb);
  };
  const tabLabels = () => { const set = (label, n) => { const p = pane(label); if (p) p.btn.textContent = n ? `${label} (${n})` : label; }; set('Confirmation Lines', lines.length); set('Contract Review', rec ? rec.files.length : 0); };
  const applyRecord = (r) => {
    rec = r; lines = r.lines.map((l) => ({ ...l })); removed = [];
    f.set('number_view', r.number); f.ctl.category_name.el.disabled = true; { const pi = f.ctl.project_id.el.querySelector('input'); if (pi) pi.disabled = true; }
    m.el.querySelector('.modal-h h3').textContent = `Edit confirmation: ${r.number}`;
    drawLines(); drawStatus(); drawBar(); drawReview();
  };
  const lineBody = () => [...removed, ...lines.filter((l) => l.id ? l._dirty : true).map((l) => ({ id: l.id, service_id: l.service_id, service_group: l.service_group, description: l.description, unit: l.unit, unit_price: Number(l.unit_price) || 0, quantity: l.quantity === '' || l.quantity == null ? null : Number(l.quantity), price_only: l.open_qty ? 1 : 0, included: l.included, method: l.method, borehole_depth: l.borehole_depth, test_limits: l.test_limits, other_condition: l.other_condition, location: l.location, min_quantity: l.min_quantity, accreditation: l.accreditation, service_code: l.service_code }))];
  const saveNow = async () => {
    const v = f.get();
    for (const l of lines) { if (!String(l.description || '').trim()) throw new Error('Every line needs a description'); if (isNew && !(Number(l.quantity) > 0)) throw new Error(`"${l.description}": enter the confirmed quantity`); }
    if (isNew && !lines.length) throw new Error('Add at least one service line');
    let sid;
    if (rec) { await put('/api/confirmations/' + rec.id, { ...v, lines: lineBody() }); sid = rec.id; }
    else sid = (await post('/api/confirmations', { ...v, kind: 'direct', lines: lines.map((l) => ({ service_id: l.service_id, service_group: l.service_group, description: l.description, unit: l.unit, unit_price: Number(l.unit_price) || 0, quantity: Number(l.quantity) || 0, included: l.included, method: l.method, borehole_depth: l.borehole_depth, test_limits: l.test_limits, other_condition: l.other_condition, location: l.location, service_code: l.service_code })) })).id;
    rec = await get(`/api/x/confirmations/${sid}/full`);
    if (!f.ctl.number_view.get() || f.ctl.number_view.get().startsWith('<<')) { /* new record: the window now edits it */ }
    applyRecord(rec);
    return sid;
  };
  const body = h('div', { class: 'mf-split' }, h('div', { class: 'mf-main' }, barEl, f.el), h('aside', { class: 'mf-aside' }, aside));
  const buttons = [{ label: 'Close', onClick: () => {} }];
  if (!ro) buttons.push({ label: 'Save', closes: false, onClick: async () => { await saveNow(); toast('Confirmation saved'); onChange && onChange(); return false; }, }, { label: 'Save & close', cls: 'primary', onClick: async () => { await saveNow(); toast('Confirmation saved'); } });
  m = modal({ title: rec ? `Edit confirmation: ${rec.number}` : 'New confirmation', body, size: 'xl', buttons, onClose: () => { onChange && onChange(); if (routed && /^#\/confirmations\/./.test(location.hash)) location.hash = '#/confirmations'; } });
  if (ro) for (const c of Object.values(f.ctl)) { const i = c.field.type === 'combo' && c.el.querySelector('input'); if (i) i.disabled = true; }
  if (rec) { await loadContacts(rec.project_id); f.set('contact_id', rec.contact_id); const pi = f.ctl.project_id.el.querySelector('input'); if (pi) pi.disabled = true; }
  drawLines(); drawStatus(); drawBar(); drawReview();
  return m;
}
