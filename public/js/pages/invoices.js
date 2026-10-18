import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, money, num, fdate, fdt, today, modal } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, reroute, empOptions, prefs } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, timeline, printBtn, alertBox, kpiCard, barList } from '../ui.js';

const projectOptions = async () => (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}`, customer_id: p.customer_id }));
const contactOptions = async (pid) => (pid ? (await get('/api/contacts?project_id=' + pid)).map((c) => ({ value: c.id, label: `${c.name}${c.job_title ? ' — ' + c.job_title : ''}`, c })) : []);
const dotEl = (r, tip) => h('span', { class: 'sdot ' + r.dot, title: tip || (r.dot === 'green' ? 'Approved by finance: locked' : 'Draft: waiting for finance approval') });
const openDoc = (kind, id, auto) => { const w = window.open(`/print/${kind}/${id}`, '_blank'); if (auto && w) w.addEventListener('load', () => setTimeout(() => { try { w.print(); } catch (_) {} }, 250)); };

export const pages = { invoices, financial };
export default (root, args) => pages[args.name](root, args);

// ---------- send log (e-mail / WhatsApp / ...): records who sent what, then opens the mail or WhatsApp link ----------
export function sendDialog({ table, id, number, email = '', phone = '', subject, text, onDone }) {
  const channels = ['Email', 'WhatsApp', 'Client portal', 'By hand', 'Courier'];
  modalForm({
    title: `Send ${number}`, size: 'wide', submit: 'Record and open', values: { channel: 'Email', to: email, subject: subject || number, note: text || '' },
    fields: [
      { key: 'channel', label: 'Sent via', type: 'select', options: channels, required: true, allowEmpty: false, onChange: (v, api) => api.set('to', v === 'WhatsApp' ? phone : v === 'Email' ? email : '') },
      { key: 'to', label: 'To (e-mail or WhatsApp number)', span: 4 },
      { key: 'subject', label: 'Subject', span: 6, show: (v) => v.channel === 'Email' },
      { key: 'note', label: 'Message / note', type: 'textarea', span: 6, rows: 4, hint: 'Attach the PDF yourself (print view > Save as PDF, or from Files). Alpha only opens your mail or WhatsApp app and keeps a log of the send.' },
    ],
    onSubmit: async (v) => {
      await post(`/api/${table}/${id}/send`, { channel: v.channel, to: v.to, subject: v.subject, note: v.note });
      toast('Send recorded');
      if (v.channel === 'Email' && v.to) window.open(`mailto:${encodeURIComponent(v.to)}?subject=${encodeURIComponent(v.subject || number)}&body=${encodeURIComponent(v.note || '')}`, '_self');
      else if (v.channel === 'WhatsApp') window.open(`https://wa.me/${String(v.to || '').replace(/\D/g, '')}?text=${encodeURIComponent(v.note || '')}`, '_blank', 'noopener');
      onDone && onDone();
    },
  });
}
// quick "+" next to the contact dropdown: add a contact to the project's customer without leaving the window
export function quickContact(f, getProject, projById, onChange) {
  const wrap = f.ctl.contact_id.el.parentElement;
  wrap.append(h('button', { class: 'btn sm ghost', type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => {
    const pid = getProject(); const p = projById[pid];
    if (!p) return toast('Select the project first', 'err');
    modalForm({ title: 'New contact', size: 'wide', submit: 'Add contact', fields: [{ key: 'name', label: 'Name', required: true, span: 3 }, { key: 'job_title', label: 'Job title', span: 3 }, { key: 'mobile', label: 'Mobile / WhatsApp', span: 3 }, { key: 'email', label: 'E-mail', span: 3 }],
      onSubmit: async (v) => { const r = await post('/api/contacts', { ...v, customer_id: p.customer_id, project_id: pid }); toast('Contact added'); const opts = await contactOptions(pid); f._contacts = opts; f.ctl.contact_id.setOptions(opts); f.set('contact_id', r.id); onChange && onChange(r.id, f); } });
  } }, icon('plus'), 'New contact'));
}
export const sendsTable = (rows) => (rows && rows.length
  ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['When', 'Via', 'To', 'By', 'Note'].map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((s) => h('tr', {}, h('td', {}, fdt(s.sent_at)), h('td', {}, s.channel), h('td', {}, s.to_addr || ''), h('td', {}, s.sent_by), h('td', {}, (s.note || '').slice(0, 80))))))
  : h('div', { class: 'muted' }, 'Nothing has been sent yet.'));

// ---------- Financial transactions list ----------
const PERIODS = [['all', '<All>'], ['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['this_year', 'This year'], ['last_30', 'Last 30 days']];
const SHOWS = [['all', '<All>'], ['draft', 'Draft (orange)'], ['approved', 'Approved by finance (green)'], ['tax', 'Tax invoices'], ['notax', 'Approved, no tax invoice yet'], ['advance', 'Advance invoices'], ['monthly', 'Monthly invoices'], ['unpaid', 'Unpaid / part paid'], ['overdue', 'Overdue'], ['erp', 'Not transferred to ERP'], ['nolines', 'Without lines']];
const periodTest = (p) => {
  const t = today(), ym = t.slice(0, 7), y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
  const lm = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`, qStart = `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}`;
  const d30 = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  return ({ all: () => true, this_month: (d) => d.slice(0, 7) === ym, last_month: (d) => d.slice(0, 7) === lm, this_quarter: (d) => d.slice(0, 7) >= qStart && d.slice(0, 4) === String(y), this_year: (d) => d.slice(0, 4) === String(y), last_30: (d) => d >= d30 })[p];
};
const showTest = (s, r) => ({ all: true, draft: r.status === 'draft', approved: r.status === 'approved', tax: !!r.tax_invoice, notax: r.status === 'approved' && !r.tax_invoice, advance: !!r.advance, monthly: !!r.monthly_invoice, unpaid: ['unpaid', 'partial', 'overdue'].includes(r.pay_status), overdue: r.pay_status === 'overdue', erp: r.status === 'approved' && !r.erp_transferred_at, nolines: !r.line_count })[s];

const FIN_COLS = [
  { key: 'dot', label: '', w: 26, nofilter: true, noexport: true, sortValue: (r) => r.dot, render: (r) => dotEl(r), always: true, name: 'Status dot' },
  { key: 'monthly_invoice', label: 'M', type: 'bool', def: 1, name: 'M (monthly invoice)' }, { key: 'advance', label: 'A', type: 'bool', def: 1, name: 'A (advance invoice)' },
  { key: 'erp_order', label: 'ERP order', cls: 'mono', name: 'ERP order #' }, { key: 'erp_downpay', label: 'ERP down pay.', cls: 'mono', name: 'ERP down payment #' }, { key: 'erp_proforma', label: 'ERP proforma', cls: 'mono', name: 'ERP proforma #' }, { key: 'erp_invoice', label: 'ERP invoice', cls: 'mono', name: 'ERP invoice #' },
  { key: 'type', label: 'Type', def: 1, w: 120 }, { key: 'number', label: 'Invoice no.', cls: 'mono', w: 130, def: 1, render: (r) => h('b', {}, r.number) }, { key: 'inv_date', label: 'Invoice date', type: 'date', def: 1 },
  { key: 'tax_invoice_no', label: 'I-Tax no.', cls: 'mono', def: 1, w: 150, name: 'I-Tax no. (tax invoice)' }, { key: 'tax_invoice_at', label: 'I-Tax date', value: (r) => fdate(r.tax_invoice_at), def: 1, w: 100 },
  { key: 'date_accounted', label: 'Date accounted', type: 'date', def: 1, w: 120 }, { key: 'proforma_date', label: 'Proforma date', type: 'date' }, { key: 'invoice_period', label: 'Invoice period' }, { key: 'custom_ref', label: 'Custom ref.' },
  { key: 'customer_name', label: 'Customer', w: 190, def: 1 }, { key: 'project_code', label: 'P. code', cls: 'mono', def: 1 }, { key: 'project_name', label: 'Project', w: 200, def: 1 },
  { key: 'status', label: 'Finance', chip: 'invoice', def: 1 }, { key: 'pay_status', label: 'Payment', chip: 'pay', def: 1 }, { key: 'erp_sent', label: 'ERP sent', type: 'bool', value: (r) => !!r.erp_transferred_at },
  { key: 'department', label: 'Department' }, { key: 'acct_mgr_name', label: 'Account manager' }, { key: 'line_count', label: 'Lines', type: 'num' },
  { key: 'subtotal', label: 'Subtotal', type: 'money' }, { key: 'tax_amount', label: 'VAT', type: 'money' }, { key: 'total', label: 'Total', type: 'money', total: true, def: 1 }, { key: 'paid', label: 'Paid', type: 'money', total: true },
  { key: 'remaining', label: 'Remaining', type: 'money', total: true, def: 1 }, { key: 'due_date', label: 'Due', type: 'date' }, { key: 'created_by', label: 'Created by' },
];
const finCols = () => { let sel; try { sel = JSON.parse(prefs.get('fin.cols', 'null')); } catch (_) { sel = null; } return FIN_COLS.filter((c) => c.always || (sel ? sel.includes(c.key) : c.def)); };

function newDialog() {
  get('/api/finance/lookups').then((FL) => {
    const dep = FL.departments.find((d) => d.name === 'Geophysical') || FL.departments[0];
    modalForm({ title: 'New invoice: choose the department', size: 'sm', submit: 'Continue', values: { dept: dep.abbr },
      fields: [{ key: 'dept', label: 'Department (decides the invoice number prefix)', type: 'select', options: FL.departments.map((d) => ({ value: d.abbr, label: `${d.name} · ${d.abbr}-YY-00001` })), required: true, allowEmpty: false, span: 6 }],
      onSubmit: (v) => { location.hash = '#/invoices/new?dept=' + encodeURIComponent(v.dept); } });
  }).catch(fail);
}
export function taxErrorBox(e) {
  modal({ title: 'Approve for Sales Tax', size: 'sm', body: h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '14px' } }, h('div', { style: { color: 'var(--red)' } }, icon('x', 30)), h('div', {}, h('b', {}, e.message), h('div', { class: 'muted', style: { marginTop: '6px' } }, 'Open the customer, enable "Has identity" and enter the tax registration number (TRN), then try again.'))), buttons: [{ label: 'OK', cls: 'primary', onClick: () => {} }] });
}
function erpDialog(v, done) {
  modal({ title: `Transfer ${v.number} to the ERP`, size: 'wide',
    body: h('div', { class: 'col', style: { gap: '12px' } }, alertBox('warn', h('b', {}, 'ERP integration is not connected. '), 'Nothing is sent to an accounting system from here. "Transfer" only marks this invoice as transferred and stores the ERP references that finance enters below.'),
      (() => { const mk = (k, l) => h('div', { class: 'col gap-s' }, h('label', { class: 'lb' }, l), h('input', { class: 'inp', id: 'erp_' + k, value: v[k] || '', maxlength: 60 })); return h('div', { class: 'grid2' }, mk('erp_order', 'ERP order #'), mk('erp_downpay', 'ERP down payment #'), mk('erp_proforma', 'ERP proforma #'), mk('erp_invoice', 'ERP invoice #')); })()),
    buttons: [{ label: 'Cancel', onClick: () => {} }, ...(v.erp_transferred_at ? [{ label: 'Save references', onClick: async () => { await put(`/api/invoices/${v.id}/erp`, refs()); toast('ERP references saved'); done(); } }] : []),
      { label: v.erp_transferred_at ? 'Clear transfer' : 'Mark as transferred', cls: v.erp_transferred_at ? 'danger' : 'primary', onClick: async () => { if (v.erp_transferred_at) await post(`/api/invoices/${v.id}/erp-clear`); else { const r = await post(`/api/invoices/${v.id}/erp-transfer`, refs()); toast('Marked as transferred (integration not connected)'); void r; } done(); } }] });
  const refs = () => Object.fromEntries(['erp_order', 'erp_downpay', 'erp_proforma', 'erp_invoice'].map((k) => [k, document.getElementById('erp_' + k).value]));
}

// ---------- General > Invoices: issued tax invoices ----------
async function invoices(root, args) {
  if (args.segs[0]) return invoiceWindow(root, args.segs[0] === 'new' ? null : Number(args.segs[0]), args);
  const rows = (await get('/api/invoices')).filter((r) => r.tax_invoice);
  const g = grid({
    rows, exportName: 'tax-invoices', pageSize: 50, onOpen: (r) => (location.hash = '#/invoices/' + r.id),
    columns: [{ key: 'tax_invoice_no', label: 'Tax invoice', cls: 'mono', w: 150, render: (r) => h('b', {}, r.tax_invoice_no) }, { key: 'tax_invoice_at', label: 'Issued', value: (r) => fdate(r.tax_invoice_at) }, { key: 'number', label: 'From BoQ', cls: 'mono' }, { key: 'customer_name', label: 'Customer', w: 220 }, { key: 'tax_no', label: 'Customer VAT no.', cls: 'mono' }, { key: 'project_name', label: 'Project', w: 220 },
      { key: 'subtotal', label: 'Subtotal', type: 'money', total: true }, { key: 'tax_amount', label: 'VAT', type: 'money', total: true }, { key: 'total', label: 'Total (SAR)', type: 'money', total: true }, { key: 'pay_status', label: 'Payment', chip: 'pay' }, { key: 'balance', label: 'Balance', type: 'money', total: true },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('a', { class: 'btn sm ghost', href: '/print/invoice/' + r.id, target: '_blank', rel: 'noopener', title: 'Print' }, icon('print')) }],
    empty: 'No tax invoices have been issued yet. Open an approved bill of quantity and choose "Approve for sales tax".',
  });
  root.append(pageHead({ title: 'Invoices', sub: 'Tax invoices issued from approved bills of quantity (customers with a tax registration number).' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Tax invoices', rows.length, 'issued', 'blue'), kpiCard('Invoiced (excl. VAT)', money(rows.reduce((s, r) => s + r.subtotal - r.discount_amount, 0)), 'SAR', 'green'), kpiCard('VAT charged', money(rows.reduce((s, r) => s + r.tax_amount, 0)), 'SAR', 'purple'), kpiCard('Unpaid', money(rows.reduce((s, r) => s + r.balance, 0)), 'SAR outstanding', 'red')), g.el);
}

// ---------- General > Financial Transactions ----------
async function financial(root, args) {
  let tab = args.query.tab || 'boq';
  const TABS = [['boq', 'Transactions'], ['payments', 'Payments'], ['receivables', 'Receivables']];
  const bar = h('div', { class: 'tabs' }), panel = h('div');
  root.append(pageHead({ title: 'Financial transactions', sub: 'Prepare bills of quantity from completed work, get finance approval, issue tax invoices and record payments.' }), bar, panel);
  const draw = async () => { bar.replaceChildren(...TABS.map(([k, l]) => h('button', { class: k === tab ? 'on' : '', onclick: () => { tab = k; draw(); } }, l))); panel.replaceChildren(h('div', { class: 'loading' }, h('span', { class: 'spin' }))); const node = h('div'); await ({ boq, payments, receivables }[tab])(node); panel.replaceChildren(node); };

  async function boq(node) {
    let all = await get('/api/invoices');
    const f = { period: 'all', year: '', show: 'all' };
    const years = () => [...new Set(all.map((r) => r.inv_date.slice(0, 4)))].sort().reverse();
    const filtered = () => { const pt = periodTest(f.period); return all.filter((r) => pt(r.inv_date) && (!f.year || r.inv_date.slice(0, 4) === f.year) && showTest(f.show, r)); };
    const acts = [];
    const sel1 = () => { const s = g.selected(); if (s.length !== 1) { toast('Select one invoice in the list first (tick its box)', 'err'); return null; } return s[0]; };
    const act = (label, ic, ok, fn, cls = '', tip = '') => { const b = btn(label, ic, async () => { const r = sel1(); if (!r) return; try { await fn(r); } catch (e) { fail(e); } }, 'sm ' + cls, { disabled: true, title: tip || label }); acts.push({ b, ok }); return b; };
    const reload = async () => { all = await get('/api/invoices'); count(); g.setRows(filtered()); kpis(); };
    const run = (r, path, okMsg) => async () => { await post(`/api/invoices/${r.id}/${path}`); toast(okMsg); await reload(); };
    const tools = [
      can('write_invoice') ? btn('Add', 'plus', newDialog, 'primary sm', { 'data-new': 1, title: 'Add a department invoice' }) : null,
      act('Edit', 'edit', () => true, (r) => (location.hash = '#/invoices/' + r.id)),
      act('Preview', 'eye', () => true, (r) => openDoc('invoice', r.id), '', 'Preview the bill of quantity / tax invoice'),
      act('Print', 'print', () => true, (r) => openDoc('invoice', r.id, true)),
      can('approve_invoice') ? act('Approve', 'check', (r) => r.status === 'draft' && r.line_count > 0, async (r) => { if (await confirmBox('Finance approval', `Approve ${r.number}? It turns green and is locked: nobody can edit it afterwards.`, { okLabel: 'Approve' })) await run(r, 'action/approve', 'Approved and locked')(); }, 'green', 'Approve (finance)') : null,
      can('tax_invoice') ? act('Approve for sales tax', 'dollar', (r) => r.status === 'approved' && !r.tax_invoice, async (r) => { try { await post(`/api/invoices/${r.id}/action/tax`); toast('Tax invoice generated'); await reload(); } catch (e) { taxErrorBox(e); } }, 'orange', 'Issue the tax invoice (needs the customer TRN)') : null,
      can('approve_invoice') ? act('Cancel approval', 'undo', (r) => r.status === 'approved' && !r.tax_invoice, async (r) => { if (await confirmBox('Cancel approval', `Return ${r.number} to draft?`, { okLabel: 'Cancel approval' })) await run(r, 'action/unapprove', 'Approval cancelled')(); }) : null,
      can('approve_invoice') ? act('Transfer to ERP', 'upload', (r) => r.status === 'approved', async (r) => erpDialog(await get('/api/invoices/' + r.id), reload), '', 'Mark as transferred to the ERP (integration not connected)') : null,
      can('write_invoice') ? act('Send', 'send', () => true, async (r) => { const v = await get('/api/invoices/' + r.id); sendDialog({ table: 'invoices', id: r.id, number: v.tax_invoice_no || v.number, email: v.contact_email || '', phone: v.contact_mobile || '', subject: `${v.tax_invoice ? 'Tax invoice' : 'Bill of quantity'} ${v.tax_invoice_no || v.number}`, text: `Dear ${v.contact_name || 'Sir/Madam'},\n\nPlease find attached ${v.tax_invoice ? 'tax invoice' : 'bill of quantity'} ${v.tax_invoice_no || v.number} for ${v.project_name}.\n\nBest regards,\n${state.me.full_name}`, onDone: reload }); }, '', 'Send by e-mail / WhatsApp and log it') : null,
      can('write_invoice') ? act('Delete', 'trash', (r) => r.status === 'draft', async (r) => { if (await confirmBox('Delete', `Delete ${r.number}? Its activities become available for invoicing again.`, { danger: true, okLabel: 'Delete' })) { await del('/api/invoices/' + r.id); toast('Deleted'); await reload(); } }, 'danger') : null,
    ];
    const mkGrid = () => {
      acts.forEach(({ b }) => (b.disabled = true));
      const gg = grid({ rows: filtered(), exportName: 'financial-transactions', pageSize: 50, selectable: true, onSelect: (s) => { const r = s.length === 1 ? s[0] : null; acts.forEach(({ b, ok }) => (b.disabled = !r || !ok(r))); },
        onOpen: (r) => (location.hash = '#/invoices/' + r.id), rowClass: (r) => (r.pay_status === 'overdue' ? 'row-bad' : ''), columns: finCols(), toolbar: tools });
      gg.reload = reload; return gg;
    };
    let g = mkGrid();
    const box = h('div', {}, g.el);
    const sel = (opts, key, val) => h('select', { class: 'inp sm', onchange: (e) => { f[key] = e.target.value; g.setRows(filtered()); count(); } }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === val }, l)));
    const cnt = h('b', {}), yearSel = h('select', { class: 'inp sm', onchange: (e) => { f.year = e.target.value; g.setRows(filtered()); count(); } });
    const count = () => { cnt.textContent = `${filtered().length} record${filtered().length === 1 ? '' : 's'}`; yearSel.replaceChildren(h('option', { value: '' }, '<All>'), ...years().map((y) => h('option', { value: y, selected: y === f.year }, y))); };
    const colBtn = btn('Columns', 'sliders', () => {
      const cur = new Set(finCols().map((c) => c.key));
      const boxes = FIN_COLS.filter((c) => !c.always).map((c) => { const cb = h('input', { type: 'checkbox', checked: cur.has(c.key) }); return [c, cb, h('label', { class: 'row gap-s', style: { padding: '3px 0' } }, cb, c.name || c.label)]; });
      modal({ title: 'Choose the columns shown in the list', size: 'wide', body: h('div', { style: { columns: '2 220px', columnGap: '20px' } }, boxes.map((b) => b[2])),
        buttons: [{ label: 'Cancel', onClick: () => {} }, { label: 'Reset', onClick: () => { prefs.set('fin.cols', 'null'); g = mkGrid(); box.replaceChildren(g.el); } }, { label: 'Apply', cls: 'primary', onClick: () => { prefs.set('fin.cols', JSON.stringify(boxes.filter((b) => b[1].checked).map((b) => b[0].key))); g = mkGrid(); box.replaceChildren(g.el); } }] });
    }, 'sm');
    const kp = h('div', { class: 'grid4', style: { marginBottom: '14px' } });
    const kpis = () => { const dr = all.filter((r) => r.status === 'draft'), ap = all.filter((r) => r.status === 'approved'); kp.replaceChildren(kpiCard('Draft (orange)', dr.length, `${money(dr.reduce((s, r) => s + r.total, 0))} SAR waiting for finance`, 'orange'), kpiCard('Approved (green)', ap.length, `${money(ap.reduce((s, r) => s + r.total, 0))} SAR locked`, 'green'), kpiCard('Tax invoices', all.filter((r) => r.tax_invoice).length, 'with QR code', 'purple'), kpiCard('Not in ERP', ap.filter((r) => !r.erp_transferred_at).length, 'approved, not transferred', 'blue')); };
    kpis(); count();
    node.append(kp, h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, h('span', { class: 'muted' }, 'Period'), sel(PERIODS, 'period', f.period), h('span', { class: 'muted' }, 'Year'), yearSel, h('span', { class: 'muted' }, 'Show filtered by'), sel(SHOWS, 'show', f.show), h('span', { class: 'grow' }), cnt, colBtn), box);
  }
  async function payments(node) {
    const rows = await get('/api/payments');
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const g = grid({ rows, exportName: 'payments', pageSize: 50, onOpen: (r) => (location.hash = '#/invoices/' + r.inv_id),
      columns: [{ key: 'pay_date', label: 'Date', type: 'date' }, { key: 'invoice_number', label: 'BoQ', cls: 'mono', render: (r) => link('#/invoices/' + r.inv_id, r.invoice_number) }, { key: 'customer_name', label: 'Customer', w: 220 }, { key: 'project_name', label: 'Project', w: 220 }, { key: 'amount', label: 'Amount (SAR)', type: 'money', total: true }, { key: 'method', label: 'Method' }, { key: 'reference', label: 'Reference', cls: 'mono' }, { key: 'notes', label: 'Notes', w: 200 }, { key: 'created_by', label: 'Recorded by' }] });
    node.append(h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Payments', rows.length, 'recorded', 'blue'), kpiCard('Collected', money(total), 'SAR', 'green'), kpiCard('This month', money(rows.filter((r) => r.pay_date.slice(0, 7) === today().slice(0, 7)).reduce((s, r) => s + r.amount, 0)), 'SAR', 'teal'), kpiCard('Largest', money(Math.max(0, ...rows.map((r) => r.amount))), 'SAR', 'purple')), g.el);
  }
  async function receivables(node) {
    const d = await get('/api/receivables');
    const open = d.rows.filter((r) => r.balance > 0.005);
    const B = d.buckets;
    const g = grid({ rows: open, exportName: 'receivables', pageSize: 50, onOpen: (r) => (location.hash = '#/invoices/' + r.id), rowClass: (r) => (r.days_overdue > 0 ? 'row-bad' : ''),
      columns: [{ key: 'number', label: 'BoQ', cls: 'mono', render: (r) => h('b', {}, r.number) }, { key: 'customer_name', label: 'Customer', w: 220 }, { key: 'project_name', label: 'Project', w: 220 }, { key: 'inv_date', label: 'Invoice date', type: 'date' }, { key: 'due_date', label: 'Due', type: 'date' }, { key: 'days_overdue', label: 'Days overdue', type: 'num' }, { key: 'bucket', label: 'Aging', render: (r) => h('span', { class: 'chip ' + (r.bucket === 'current' ? 'green' : r.bucket === '1-30' ? 'orange' : 'red') }, r.bucket === 'current' ? 'Current' : r.bucket + ' d') },
        { key: 'total', label: 'Total', type: 'money' }, { key: 'paid', label: 'Paid', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money', total: true }, { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (can('record_payment') ? btn('Record payment', 'dollar', () => recordPayment(r, r.balance, () => draw()), 'sm primary') : null) }] });
    node.append(h('div', { class: 'grid5', style: { marginBottom: '16px' } }, kpiCard('Outstanding', money(d.outstanding), `${open.length} invoice(s)`, 'red'), kpiCard('Billed', money(d.billed), 'approved bills', 'blue'), kpiCard('Collected', money(d.collected), `${d.billed ? Math.round((100 * d.collected) / d.billed) : 0}% of billed`, 'green'), kpiCard('Overdue', money(['1-30', '31-60', '61-90', '90+'].reduce((s, k) => s + B[k].amount, 0)), 'past due date', 'orange'), kpiCard('90+ days', money(B['90+'].amount), `${B['90+'].count} invoice(s)`, 'pink')),
      card('Aging', barList(Object.entries(B).map(([k, v]) => ({ label: k === 'current' ? 'Not yet due' : k + ' days', value: v.amount, text: `${money(v.amount)} · ${v.count}`, tone: k === 'current' ? 'green' : k === '1-30' ? 'orange' : 'red' })), { tone: 'blue' })), h('div', { style: { height: '16px' } }), g.el);
  }
  await draw();
}

export function recordPayment(inv, balance, done) {
  modalForm({ title: `Record payment · ${inv.number}`, size: 'wide', submit: 'Record payment', values: { pay_date: today(), amount: balance, method: 'Bank transfer' },
    fields: [{ key: 'pay_date', label: 'Date received', type: 'date', required: true }, { key: 'amount', label: `Amount (outstanding ${money(balance)})`, type: 'number', required: true, min: 0.01, max: balance }, { key: 'method', label: 'Method', type: 'select', options: state.meta.lookups.payment_methods, required: true, allowEmpty: false }, { key: 'reference', label: 'Reference / transfer no.', span: 3 }, { key: 'notes', label: 'Notes', span: 3 }],
    onSubmit: async (v) => { await post(`/api/invoices/${inv.id}/payments`, v); toast('Payment recorded'); done(); } });
}

// ---------- pick lines window ("Add invoice item") ----------
function pickLines(v, done) {
  let includeAll = false, showAccounted = false, rows = [];
  const sel = new Set(), flt = {};
  const box = h('div', { style: { overflow: 'auto', maxHeight: '52vh' } });
  const info = h('span', { class: 'muted' });
  const COLS = [
    ['accounted', 'Accounted', (r) => (r.accounted ? `✔ ${r.accounted_in || ''}` : '')], ['order_number', 'Order #', (r) => r.order_number], ['order_date', 'Date ordered', (r) => fdate(r.order_date)], ['report_no', 'Report #', (r) => r.report_no || ''], ['report_date', 'Date reported', (r) => fdate(r.report_date)],
    ['service_code', 'Test ID', (r) => r.service_code || ''], ['description', 'Service / test description', (r) => r.description], ['completed', 'Completed', (r) => (r.actual_end ? fdate(r.actual_end) : 'not completed')], ['bill_qty', 'Qty', (r) => num(r.bill_qty)], ['unit', 'Unit', (r) => r.unit || ''], ['unit_price', 'Price', (r) => money(r.unit_price)], ['amount', 'Amount', (r) => money(r.bill_qty * r.unit_price)],
  ];
  const shown = () => rows.filter((r) => COLS.every(([k, , fn]) => !flt[k] || String(fn(r)).toLowerCase().includes(flt[k].toLowerCase())));
  const pickable = (r) => !r.accounted;
  const draw = () => {
    const list = shown();
    const heads = h('tr', {}, h('th', {}), ...COLS.map(([, l], i) => h('th', { class: i >= 8 && i !== 9 ? 'right' : '' }, l)));
    const filt = h('tr', {}, h('th', {}), ...COLS.map(([k]) => h('th', {}, h('input', { value: flt[k] || '', placeholder: 'filter…', oninput: (e) => { flt[k] = e.target.value; clearTimeout(draw.t); draw.t = setTimeout(draw, 200); }, onkeydown: (e) => e.stopPropagation() }))));
    box.replaceChildren(h('table', { class: 'qtable' }, h('thead', {}, heads, filt), h('tbody', {}, list.map((r) => h('tr', { style: r.accounted ? { opacity: 0.55 } : null, onclick: (e) => { if (!pickable(r) || e.target.tagName === 'INPUT') return; sel.has(r.id) ? sel.delete(r.id) : sel.add(r.id); draw(); } },
      h('td', {}, pickable(r) ? h('input', { type: 'checkbox', checked: sel.has(r.id), onchange: (e) => { e.target.checked ? sel.add(r.id) : sel.delete(r.id); info.textContent = `${sel.size} selected`; } }) : null),
      ...COLS.map(([k, , fn], i) => h('td', { class: i >= 8 && i !== 9 ? 'right' : '', style: k === 'order_number' || k === 'report_no' ? { whiteSpace: 'nowrap', fontFamily: 'var(--mono, monospace)' } : null }, k === 'completed' && !r.actual_end ? h('span', { class: 'chip orange' }, 'not completed') : fn(r))))))));
    if (!list.length) box.append(h('div', { class: 'empty' }, rows.length ? 'No rows match the filters.' : includeAll ? 'Nothing left to invoice for this project.' : 'No completed, un-accounted activities. Switch on "Include uncompleted" to see the rest.'));
    info.textContent = `${list.length} of ${rows.length} shown · ${sel.size} selected`;
  };
  const load = async () => { sel.clear(); rows = await get(`/api/invoices/${v.id}/candidates?${includeAll ? 'all=1&' : ''}${showAccounted ? 'accounted=1' : ''}`); draw(); };
  const tog = (label, on) => h('label', { class: 'row gap-s' }, h('input', { type: 'checkbox', onchange: (e) => on(e.target.checked) }), label);
  const tb = h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } },
    tog('Include uncompleted activities', (c) => { includeAll = c; load(); }), tog('Show already accounted', (c) => { showAccounted = c; load(); }), h('span', { class: 'grow' }), info,
    btn('Select all', null, () => { rows.filter(pickable).forEach((r) => sel.add(r.id)); draw(); }, 'sm'), btn('Select all filtered', null, () => { shown().filter(pickable).forEach((r) => sel.add(r.id)); draw(); }, 'sm'), btn('Unselect all', null, () => { sel.clear(); draw(); }, 'sm'),
    btn('Clear filters', 'x', () => { Object.keys(flt).forEach((k) => delete flt[k]); draw(); }, 'sm'));
  const add = async (close) => { if (!sel.size) throw new Error('Select at least one activity'); await post(`/api/invoices/${v.id}/items`, { item_ids: [...sel] }); toast(`${sel.size} line(s) added`); done(); if (!close) await load(); return close; };
  modal({ title: `Add invoice lines · ${v.number}`, size: 'xl', body: h('div', {}, h('div', { class: 'muted', style: { marginBottom: '8px' } }, 'Completed activities of this project are listed by default (performed date and performer recorded). The quantity billed is the completed quantity.'), tb, box),
    buttons: [{ label: 'Close', onClick: () => {} }, { label: 'Add lines', onClick: async () => { await add(false); return false; } }, { label: 'Add lines & close', cls: 'primary', onClick: () => add(true) }] });
  load();
}

// ---------- the Invoice window: header / lines / additional information + Integration & Financials panel ----------
async function invoiceWindow(root, id, args) {
  const L = state.meta.lookups;
  const [FL, projects, v0] = await Promise.all([get('/api/finance/lookups'), projectOptions(), id ? get('/api/invoices/' + id) : null]);
  let v = v0;
  const isNew = !v;
  const locked = !!v && v.status === 'approved';
  const wantWrite = can('write_invoice');
  const deptAbbr = isNew ? (args.query.dept || (FL.departments.find((d) => d.name === 'Geophysical') || FL.departments[0]).abbr) : (v.dept_abbr || (FL.departments.find((d) => d.name === v.department) || {}).abbr || '');
  const rateOf = (vt, vp, cur) => (vt === 'Export' || vt === 'Exempt' ? 0 : ((FL.vat_profiles.find((p) => p.value === vp) || {}).rate ?? cur ?? 15));
  const projById = Object.fromEntries(projects.map((p) => [p.value, p]));
  const fmtCust = (c) => ({ _cust_code: c?.code || '', _cust_name: c?.name || '', _cust_trn: c?.tax_no || '', _cust_loc: c ? [c.city, c.country].filter(Boolean).join(', ') || c.location || '' : '' });
  const values = v ? { ...v, dept_abbr: deptAbbr, _number: v.number, ...fmtCust(v.customer), _vat_rate: rateOf(v.vat_type, v.vat_profile, v.vat_pct), bank_details: v.bank_details || '' }
    : { dept_abbr: deptAbbr, _number: '(assigned on save)', inv_date: today(), payment_method: 'Bank transfer', terms: 'Immediate', vat_type: 'Local', vat_profile: FL.vat_profiles[0].value, _vat_rate: 15, currency: 'SAR', discount_pct: 0, retention_pct: 0, dp_percent: 0, dp_value: 0, ...fmtCust(null) };
  let ctlApi;
  const onProject = async (pid) => {
    const p = projById[pid]; if (!p) return;
    const [c, opts] = await Promise.all([get('/api/customers/' + p.customer_id), contactOptions(pid)]);
    ctlApi._contacts = opts; ctlApi.ctl.contact_id.setOptions(opts);
    Object.entries(fmtCust(c)).forEach(([k, x]) => ctlApi.set(k, x));
    if (isNew) { ctlApi.set('terms', c.terms || 'Immediate'); ctlApi.set('discount_pct', c.discount || 0); if (!ctlApi.ctl.contact_id.get()) ctlApi.set('contact_id', opts[0]?.value ?? null); if (opts[0] && opts[0].c) { ctlApi.set('attn_to', opts[0].c.name); ctlApi.set('attn_pos', opts[0].c.job_title || ''); ctlApi.set('to_recipients', opts[0].c.email || ''); } }
  };
  const vatChange = (api) => { const g = api.get({ includeReadonly: false }); api.set('_vat_rate', rateOf(g.vat_type, g.vat_profile, v?.vat_pct)); };
  const fields = [
    { type: 'tab', label: 'Invoice Header' },
    { type: 'section', label: 'Invoice information' },
    { key: 'dept_abbr', label: 'Department', type: 'select', options: FL.departments.map((d) => ({ value: d.abbr, label: `${d.name} (${d.abbr})` })), required: true, allowEmpty: false, readonly: !isNew, hint: isNew ? 'Decides the invoice number prefix' : null },
    { key: '_number', label: 'Invoice #', readonly: true }, { key: 'inv_date', label: 'Invoice date', type: 'date', required: true },
    { key: 'proforma_date', label: 'Prof. date', type: 'date' }, { key: 'due_date', label: 'Due date', type: 'date', hint: 'Calculated from the payment terms when empty' }, { key: 'delivery_date', label: 'Delivery date', type: 'date' },
    { key: 'custom_ref', label: 'Custom ref.' }, { key: 'invoice_period', label: 'Invoice period', placeholder: 'e.g. May 2026' }, { key: 'monthly_invoice', label: 'Monthly invoice', type: 'checkbox' },
    { key: 'project_id', label: 'Project (compare its customer name)', type: 'combo', options: projects, required: true, span: 4, readonly: !isNew, onChange: (pid) => { if (isNew) onProject(pid); } }, { key: 'advance', label: 'Advance', type: 'checkbox' },
    { type: 'section', label: 'Customer information' },
    { key: '_cust_code', label: 'Customer id', readonly: true }, { key: '_cust_name', label: 'Customer', readonly: true }, { key: '_cust_trn', label: 'TRN (tax registration)', readonly: true, hint: isNew ? null : (v.customer?.tax_no ? null : 'Missing: needed for the tax invoice') }, { key: '_cust_loc', label: 'Location', readonly: true },
    { type: 'section', label: 'Contact information' },
    { key: 'acct_mgr', label: 'Account manager', type: 'combo', options: empOptions() }, { key: 'analytic_tag', label: 'Analytic tag', type: 'select', options: FL.analytic_tags }, { key: 'contact_id', label: 'Contact', type: 'combo', options: [], onChange: (cid, api) => { const c = (api._contacts || []).find((o) => String(o.value) === String(cid)); if (c && c.c) { api.set('attn_to', c.c.name); api.set('attn_pos', c.c.job_title || ''); if (!api.ctl.to_recipients.get()) api.set('to_recipients', c.c.email || ''); } } },
    { key: 'to_recipients', label: 'To (recipients, one e-mail per line)', type: 'textarea', rows: 2, span: 3 }, { key: 'attn_to', label: 'Attn. to' }, { key: 'attn_pos', label: 'Attn. position' },
    { type: 'section', label: 'Down payment details (advance invoices)', show: (x) => x.advance },
    { key: 'dp_doc_date', label: 'Document date', type: 'date', show: (x) => x.advance }, { key: 'dp_post_date', label: 'Posting date', type: 'date', show: (x) => x.advance }, { key: 'dp_value_date', label: 'Value date', type: 'date', show: (x) => x.advance },
    { key: 'dp_percent', label: 'D. percent (%)', type: 'number', min: 0, max: 100, show: (x) => x.advance }, { key: 'dp_description', label: 'Description', show: (x) => x.advance }, { key: 'dp_value', label: 'Payment value', type: 'number', min: 0, show: (x) => x.advance, hint: 'Leave 0 to use the percent of the grand total' },
    { type: 'section', label: 'Terms & other controls' },
    { key: 'discount_pct', label: 'Discount (%): invoice level', type: 'number', min: 0, max: 100 }, { key: 'payment_method', label: 'Payment method', type: 'select', options: L.payment_methods, allowEmpty: false, required: true }, { key: 'vat_type', label: 'VAT type', type: 'select', options: FL.vat_types, allowEmpty: false, required: true, onChange: (x, api) => vatChange(api) },
    { key: 'retention_pct', label: 'Retention (%)', type: 'number', min: 0, max: 100, hint: 'Held back from the amount due' }, { key: 'terms', label: 'Payment terms', type: 'select', options: L.terms, allowEmpty: false, required: true }, { key: 'vat_profile', label: 'VAT profile', type: 'select', options: FL.vat_profiles.map((p) => p.value), onChange: (x, api) => vatChange(api) },
    { key: '_vat_rate', label: 'Sales tax (%)', readonly: true }, { key: 'currency', label: 'Currency', type: 'select', options: FL.currencies, allowEmpty: false },
    { type: 'tab', label: 'Invoice Lines' },
    { type: 'tab', label: 'Additional Information' },
    { type: 'section', label: 'References' },
    { key: 'customer_po', label: 'Customer PO / reference' }, { key: 'contract_no', label: 'Contract no.' }, { key: 'batch_no', label: 'Batch #' },
    { type: 'section', label: 'Notes and payment instructions' },
    { key: 'remarks', label: 'Remarks (printed on the invoice)', type: 'textarea', span: 6, rows: 2 },
    { key: 'bank_details', label: 'Bank details (printed)', type: 'textarea', span: 3, rows: 4, placeholder: FL.bank_details || 'Bank name, IBAN, account name…', hint: FL.bank_details ? 'Leave empty to print the company default bank details' : null }, { key: 'payment_instructions', label: 'Payment instructions (printed)', type: 'textarea', span: 3, rows: 4, placeholder: 'e.g. Quote the invoice number in the transfer reference' },
    { key: 'internal_notes', label: 'Internal notes (not printed)', type: 'textarea', span: 6, rows: 2 },
  ];
  const f = form(fields, values);
  ctlApi = f;
  f._contacts = [];
  const loadContacts = async (pid, keepSel) => { f._contacts = await contactOptions(pid); f.ctl.contact_id.setOptions(f._contacts); if (!keepSel && f._contacts[0]) f.set('contact_id', f._contacts[0].value); };
  if (v) await loadContacts(v.project_id, true); else if (args.query.project) { f.set('project_id', Number(args.query.project)); await onProject(Number(args.query.project)); }
  if (!isNew) f.ctl.project_id.el.querySelector('input').disabled = true;
  if (!locked && wantWrite) quickContact(f, () => f.ctl.project_id.get(), projById, (cid) => { const c = (f._contacts || []).find((o) => String(o.value) === String(cid)); if (c && c.c) { f.set('attn_to', c.c.name); f.set('attn_pos', c.c.job_title || ''); if (!f.ctl.to_recipients.get()) f.set('to_recipients', c.c.email || ''); } });
  if (locked || !wantWrite) [0, 2].forEach((i) => f.panes[i].el.querySelectorAll('input,select,textarea').forEach((el) => { el.disabled = true; }));
  f.panes[0].el.querySelectorAll('.f').forEach((w) => { w.style.minWidth = 0; });
  if (isNew) f.ctl.project_id.el.querySelector('input')?.focus();

  // ----- Invoice Lines pane -----
  const linesBox = h('div', { style: { gridColumn: '1 / -1' } });
  f.panes[1].el.append(linesBox);
  let lsel = new Set();
  const refresh = async () => { v = await get('/api/invoices/' + id); drawAside(); drawLines(); };
  const editLine = (l) => {
    modalForm({ title: 'Edit invoice line', size: 'wide', values: l, fields: [
      { key: 'description', label: 'Service / test description', type: 'textarea', rows: 2, span: 6, required: true },
      { key: 'unit', label: 'Unit', type: 'combo', options: L.units, span: 2 }, { key: 'quantity', label: 'Quantity', type: 'number', min: 0, required: true, hint: l.source !== 'manual' && l.actual_end ? 'The completed quantity is taken from the activity; change it here only for this invoice' : null }, { key: 'unit_price', label: 'Unit price', type: 'number', min: 0, required: true },
      { key: 'remarks', label: 'Remarks (printed under the description)', span: 6 }],
    onSubmit: async (d) => { await put(`/api/invoices/${id}/lines/${l.id}`, d); toast('Line updated'); await refresh(); } });
  };
  const manualLine = () => modalForm({ title: 'Add a manual line', size: 'wide', values: { quantity: 1, unit: 'lump sum' }, fields: [
    { key: 'description', label: 'Description', type: 'textarea', rows: 2, span: 6, required: true, hint: 'For advance, monthly or other items that are not an order activity' },
    { key: 'unit', label: 'Unit', type: 'combo', options: L.units, span: 2 }, { key: 'quantity', label: 'Quantity', type: 'number', min: 0.0001, required: true }, { key: 'unit_price', label: 'Unit price', type: 'number', min: 0, required: true }, { key: 'remarks', label: 'Remarks', span: 6 }],
  onSubmit: async (d) => { await post(`/api/invoices/${id}/lines`, d); toast('Line added'); await refresh(); } });
  function drawLines() {
    linesBox.replaceChildren();
    if (isNew) { linesBox.append(alertBox('info', 'Save the invoice header first (Save), then add the invoice lines here.')); return; }
    const editable = !locked && wantWrite;
    const one = () => { const s = v.lines.filter((l) => lsel.has(l.id)); if (s.length !== 1) { toast('Tick one line first', 'err'); return null; } return s[0]; };
    if (editable) linesBox.append(h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } },
      btn('Pick lines', 'plus', () => pickLines(v, refresh), 'primary sm', { title: 'Add completed activities of the project (toggle to include uncompleted)' }), btn('Manual line', 'edit', manualLine, 'sm'),
      btn('Edit', 'pen', () => { const l = one(); if (l) editLine(l); }, 'sm'), btn('Remove', 'x', async () => { const s = v.lines.filter((l) => lsel.has(l.id)); if (!s.length) return toast('Tick the lines to remove', 'err'); try { for (const l of s) await del(`/api/invoices/${id}/lines/${l.id}`); lsel.clear(); await refresh(); } catch (e) { fail(e); } }, 'sm danger'),
      btn('Clear all', 'trash', async () => { if (v.lines.length && await confirmBox('Clear all lines', 'Remove every line? The activities become available for invoicing again.', { danger: true, okLabel: 'Clear' })) { try { await del(`/api/invoices/${id}/lines`); lsel.clear(); await refresh(); } catch (e) { fail(e); } } }, 'sm danger')));
    if (!v.lines.length) { linesBox.append(h('div', { class: 'empty' }, 'No lines yet. Use "Pick lines" to add the completed work of this project, or add a manual line.')); return; }
    const all = h('input', { type: 'checkbox', onchange: (e) => { v.lines.forEach((l) => (e.target.checked ? lsel.add(l.id) : lsel.delete(l.id))); drawLines(); } });
    const H = ['Job (order) #', 'Date ordered', 'Accounted', 'Test ID', 'Service / test description', 'Qty', 'Unit', 'Unit price', 'Subtotal', 'Report #', 'Delivery #', 'Quote', 'Confirmation'];
    linesBox.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, editable ? h('th', {}, all) : null, H.map((x, i) => h('th', { class: [5, 7, 8].includes(i) ? 'right' : '' }, x)))),
      h('tbody', {}, v.lines.map((l) => h('tr', { ondblclick: () => editable && editLine(l) }, editable ? h('td', {}, h('input', { type: 'checkbox', checked: lsel.has(l.id), onchange: (e) => { e.target.checked ? lsel.add(l.id) : lsel.delete(l.id); } })) : null,
        h('td', { class: 'mono' }, l.order_number || (l.source === 'manual' ? 'manual' : '')), h('td', {}, fdate(l.order_date)), h('td', {}, l.order_item_id ? '✔' : ''), h('td', { class: 'mono' }, l.service_code || ''), h('td', {}, l.description, l.remarks ? h('div', { class: 'muted', style: { fontSize: '11.5px' } }, l.remarks) : null),
        h('td', { class: 'right' }, num(l.quantity)), h('td', {}, l.unit || ''), h('td', { class: 'right' }, money(l.unit_price)), h('td', { class: 'right' }, money(l.line_total)), h('td', { class: 'mono' }, l.report_no || ''), h('td', { class: 'mono' }, l.delivery_no || ''), h('td', { class: 'mono' }, l.quote_no || ''), h('td', { class: 'mono' }, l.confirmation_no || ''))))),
    h('div', { class: 'muted', style: { marginTop: '6px' } }, `${v.lines.length} line(s)${editable ? ' · double-click a line to edit it' : ''}`)));
  }

  // ----- Additional Information extras: attachments + send log -----
  if (!isNew) {
    const extra = h('div', { style: { gridColumn: '1 / -1', display: 'grid', gap: '14px' } });
    f.panes[2].el.append(extra);
    const drawExtra = () => extra.replaceChildren(
      card('Attachments', h('div', {}, v.files.length ? h('table', { class: 'qtable' }, h('tbody', {}, v.files.map((x) => h('tr', {}, h('td', {}, h('a', { href: '/files/' + x.id, target: '_blank', rel: 'noopener' }, x.name)), h('td', {}, x.category), h('td', {}, x.uploaded_by), h('td', {}, fdt(x.uploaded_at)))))) : h('div', { class: 'muted' }, 'No attachments yet (customer PO, signed BoQ, supporting documents).'), h('div', { style: { marginTop: '8px' } }, filesBtn('invoice', id, v.number, 'Manage files', async () => { v = await get('/api/invoices/' + id); drawExtra(); })))),
      card('Sent log', sendsTable(v.sends)));
    drawExtra();
  }

  // ----- right panel: Integration + Financials -----
  const aside = h('div', { class: 'col', style: { gap: '14px' } });
  const kvPanel = (title, rows, cls = '') => h('div', { class: 'panel-kv ' + cls }, h('h5', {}, title), h('dl', {}, rows.filter(Boolean).flatMap(([k, val, c]) => [h('dt', { class: c || '' }, k), h('dd', { class: c || '' }, val)])));
  function drawAside() {
    if (isNew) { aside.replaceChildren(kvPanel('Financials', [['Total lines', '0.00'], ['Grand total', '0.00', 'tot']]), h('div', { class: 'muted' }, 'Totals appear after you save the header and add lines.')); return; }
    const fn = v.financials, cur = v.currency || 'SAR';
    aside.replaceChildren(
      kvPanel('Integration', [['ERP order #', v.erp_order || '—'], ['ERP down pay. #', v.erp_downpay || '—'], ['ERP proforma #', v.erp_proforma || '—'], ['ERP invoice #', v.erp_invoice || '—'], ['Transferred', v.erp_transferred_at ? fdt(v.erp_transferred_at) : 'not yet']]),
      kvPanel(`Financials (${cur})`, [['Total lines', money(fn.total_lines)], [`Discount (${num(fn.discount_pct)}%) amount`, fn.discount_amount ? '− ' + money(fn.discount_amount) : '0.00'], ['Total after discount', money(fn.total_after_discount), 'tot'], [`Tax amount (${num(fn.vat_rate)}%)`, money(fn.tax_amount)], ['Grand total', money(fn.grand_total), 'tot'],
        fn.retention_amount ? [`Retention (${num(fn.retention_pct)}%) held`, '− ' + money(fn.retention_amount)] : null, v.advance && fn.dp_amount ? [`Down payment due (${num(v.dp_percent)}%)`, money(fn.dp_amount)] : null, v.status === 'approved' ? ['Paid', money(fn.paid)] : null, ['Remaining', money(fn.remaining), 'tot']]),
      btn('Invoice status', 'activity', statusDialog, 'sm'),
      v.status === 'approved' ? card('Payments', paymentsBox(), { }) : null);
  }
  function paymentsBox() {
    return h('div', { class: 'col', style: { gap: '8px' } }, (v.payments || []).length ? h('table', { class: 'qtable' }, h('tbody', {}, v.payments.map((p) => h('tr', {}, h('td', {}, fdate(p.pay_date)), h('td', { class: 'right' }, money(p.amount)), h('td', {}, p.method),
      h('td', {}, h('a', { class: 'btn sm ghost', href: '/print/payment/' + p.id, target: '_blank', rel: 'noopener', title: 'Print receipt' }, icon('print')), can('record_payment') ? btn('', 'x', async () => { if (await confirmBox('Delete payment', 'Remove this payment record?', { danger: true, okLabel: 'Delete' })) { try { await del('/api/payments/' + p.id); await refresh(); } catch (e) { fail(e); } } }, 'sm ghost danger') : null))))) : h('div', { class: 'muted' }, 'No payments recorded yet.'),
    v.due_date ? h('small', { class: 'muted' }, 'Due ' + fdate(v.due_date)) : null);
  }
  function statusDialog() {
    const approved = v.status === 'approved';
    modal({ title: `Invoice status · ${v.number}`, size: 'sm', body: timeline([{ label: 'Prepared', who: v.created_by, when: v.created_at, state: 'done' }, { label: 'Finance approval (locked, green)', who: v.approved_by, when: v.approved_at, state: approved ? 'done' : v.line_count ? 'cur' : '' }, { label: 'Tax invoice (QR)', who: v.tax_invoice ? v.tax_invoice_no : '', when: v.tax_invoice_at, state: v.tax_invoice ? 'done' : '', hint: 'Needs the customer TRN' },
      { label: 'Transferred to ERP', who: v.erp_transferred_at ? v.erp_transferred_by : '', when: v.erp_transferred_at, state: v.erp_transferred_at ? 'done' : '', hint: 'Integration not connected' }, { label: 'Payment', who: approved ? `${money(v.paid)} of ${money(v.total)}` : '', state: approved && v.balance <= 0.005 ? 'done' : approved ? 'cur' : '', hint: 'After approval' }]), buttons: [{ label: 'Close', onClick: () => {} }] });
  }

  // ----- save / actions -----
  const payload = () => { const d = f.get(); d.vat_pct = rateOf(d.vat_type, d.vat_profile, v?.vat_pct); d.dept_abbr = isNew ? d.dept_abbr : undefined; if (!d.advance) { d.dp_percent = 0; d.dp_value = 0; } return d; };
  const save = async (close) => {
    const d = payload();
    if (!d.project_id && isNew) throw new Error('Select the project');
    if (isNew) { const r = await post('/api/invoices', { ...d, department: d.dept_abbr }); toast('Invoice created. Add the invoice lines next.'); location.hash = `#/invoices/${r.id}?tab=lines`; return; }
    await put('/api/invoices/' + id, d); toast('Saved');
    if (close) location.hash = '#/financial'; else { await refresh(); }
  };
  const run = (p, msg, confirm) => async () => { try { if (confirm && !(await confirmBox(confirm[0], confirm[1], { okLabel: confirm[2] }))) return; await post(`/api/invoices/${id}/${p}`); toast(msg); reroute(); } catch (e) { fail(e); } };
  const act = [];
  if (!isNew) {
    const approved = locked;
    if (!approved && can('approve_invoice')) act.push(btn('Approve (finance)', 'check', run('action/approve', 'Approved and locked', ['Finance approval', 'Approve this bill of quantity? It turns green and is locked: nobody can edit it afterwards.', 'Approve']), 'green'));
    if (approved && !v.tax_invoice && can('tax_invoice')) act.push(btn('Approve for sales tax', 'dollar', async () => { try { await post(`/api/invoices/${id}/action/tax`); toast('Tax invoice generated'); reroute(); } catch (e) { taxErrorBox(e); } }, 'orange'));
    if (approved && !v.tax_invoice && !v.paid && can('approve_invoice')) act.push(btn('Cancel approval', 'undo', run('action/unapprove', 'Approval cancelled')));
    if (approved && can('approve_invoice')) act.push(btn('Transfer to ERP', 'upload', () => erpDialog(v, reroute)));
    if (approved && v.balance > 0.005 && can('record_payment')) act.push(btn('Record payment', 'dollar', () => recordPayment(v, v.balance, reroute), 'green'));
    if (wantWrite) act.push(btn('Send', 'send', () => sendDialog({ table: 'invoices', id, number: v.tax_invoice_no || v.number, email: v.contact_email || (v.to_recipients || '').split(/[\n,;]/)[0] || '', phone: v.contact_mobile || '', subject: `${v.tax_invoice ? 'Tax invoice' : 'Bill of quantity'} ${v.tax_invoice_no || v.number}`, text: `Dear ${v.attn_to || v.contact_name || 'Sir/Madam'},\n\nPlease find attached ${v.tax_invoice ? 'tax invoice' : 'bill of quantity'} ${v.tax_invoice_no || v.number} for ${v.project_name}.\n\nBest regards,\n${state.me.full_name}`, onDone: reroute })));
    act.push(printBtn('invoice', id, v.tax_invoice ? 'Print tax invoice' : 'Preview / print'), filesBtn('invoice', id, v.number));
    if (!approved && wantWrite) act.push(btn('Delete', 'trash', async () => { if (await confirmBox('Delete bill of quantity', `Delete ${v.number}? Its activities become available for invoicing again.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/invoices/' + id); toast('Deleted'); location.hash = '#/financial'; } catch (e) { fail(e); } } }, 'danger'));
  }
  const deptName = (FL.departments.find((d) => d.abbr === deptAbbr) || {}).name || '';
  root.append(pageHead({ crumbs: [{ label: 'Financial transactions', href: '#/financial' }, { label: isNew ? 'New invoice' : v.number }], title: isNew ? `New invoice · ${deptName}` : v.tax_invoice ? `${v.tax_invoice_no}` : v.number,
    chips: isNew ? [] : [h('span', { class: 'row gap-s' }, dotEl(v)), chip('invoice', v.status), locked ? chip('pay', v.pay_status || 'unpaid') : null, v.tax_invoice ? h('span', { class: 'chip purple' }, 'Tax invoice') : h('span', { class: 'chip gray' }, 'Bill of quantity'), v.advance ? h('span', { class: 'chip blue' }, 'Advance') : null, v.monthly_invoice ? h('span', { class: 'chip teal' }, 'Monthly') : null],
    sub: isNew ? 'Fill the header, save, then add the lines.' : h('span', {}, link('#/projects/' + v.project_id, v.project_name), ' · ', link('#/customers/' + v.customer_id, v.customer_name), v.tax_invoice ? ` · from BoQ ${v.number}` : '') }));
  if (act.length) root.append(h('div', { class: 'row wrap gap-s', style: { marginBottom: '14px' } }, ...act));
  if (!isNew && !v.line_count) root.append(alertBox('warn', 'No lines yet. Open the Invoice Lines tab and use "Pick lines": quantities come from what was actually performed.'));
  else if (!isNew && !locked) root.append(alertBox('info', 'Draft (orange): the finance team reviews and approves this bill of quantity. Once approved it turns green and is locked.'));
  if (locked && !v.tax_invoice && !v.customer?.tax_no) root.append(alertBox('warn', 'The customer has no TRN: "Approve for sales tax" will fail until the tax registration number is entered on the customer.'));
  const bottom = h('div', { class: 'row wrap gap-s', style: { marginTop: '14px', justifyContent: 'flex-end' } },
    btn('Close', 'x', () => (location.hash = '#/financial'), 'ghost'), !isNew ? h('a', { class: 'btn', href: `/print/invoice/${id}`, target: '_blank', rel: 'noopener' }, icon('eye'), 'Preview invoice…') : null,
    !locked && wantWrite ? btn('Save & close', 'check', async () => { try { await save(true); } catch (e) { fail(e); } }) : null, !locked && wantWrite ? btn('Save', 'check', async () => { try { await save(false); } catch (e) { fail(e); } }, 'primary') : null);
  root.append(h('div', { class: 'split' }, h('div', { style: { minWidth: 0 } }, card(null, f.el), bottom), aside));
  drawAside(); drawLines();
  const tabIdx = { header: 0, lines: 1, additional: 2 }[args.query.tab] ?? 0;
  if (tabIdx && !(isNew && tabIdx === 1)) f.showPane(tabIdx);
}
