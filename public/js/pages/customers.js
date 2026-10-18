import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, money, fdate, num } from '../util.js';
import { grid } from '../grid.js';
import { state, can, reroute } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, printBtn, kpiCard } from '../ui.js';
import { mountFiles, openFiles } from '../files.js';
import { tabbedForm, contactsPanel, colChooser, tabPanel, emptyNote, yesNo, contactFields, openContactForm } from '../fo-kit.js';
import { openProjectForm } from './projects.js';

export { contactFields, openContactForm };

const CITIES = ['Riyadh', 'Jeddah', 'Makkah', 'Madinah', 'Dammam', 'Al Khobar', 'Dhahran', 'Jubail', 'Yanbu', 'Tabuk', 'Abha', 'Taif', 'Buraidah', 'Hail', 'Jazan', 'NEOM', 'Amman', 'Dubai', 'Abu Dhabi', 'Kuwait City', 'Muscat', 'Doha', 'Manama', 'Cairo'];
const ID_TYPES = ['TIN', 'CRN', 'VAT', 'National ID', 'Other'];
const TAX_NEEDS = [['district', 'District'], ['street', 'Street'], ['post_code', 'Post code'], ['building_no', 'Building no.'], ['arabic_name', 'Arabic name'], ['legal_name', 'Legal name']];

export const customerFields = (c) => {
  const L = state.meta.lookups;
  return [
    { type: 'tab', label: 'Customer' },
    { type: 'section', label: 'Customer information' },
    { key: 'code', label: 'Id', readonly: true, placeholder: 'Assigned when saved', span: 2 }, { key: 'type', label: 'Type', type: 'select', options: L.customer_types, required: true, default: 'Contractor', span: 2 }, { key: 'registered', label: 'Registered', type: 'date', default: new Date().toISOString().slice(0, 10), span: 2 },
    { key: 'name', label: 'Name', required: true, span: 3 }, { key: 'arabic_name', label: 'Arabic name', span: 3, hint: 'Needed for tax invoices' },
    { key: 'legal_name', label: 'Legal name (as in commercial registration)', span: 4 }, { key: 'potential', label: 'Potential customer (lead)', type: 'checkbox', span: 2 },
    { key: 'legacy_no', label: 'Legacy no. 1', span: 2, hint: 'Number in your old / financial system' }, { key: 'legacy_no2', label: 'Legacy no. 2', span: 2 }, { key: 'account_no', label: 'Account no.', span: 2 },
    { type: 'section', label: 'Location & national address' },
    { key: 'location', label: 'Location', required: true, span: 3 }, { key: 'arabic_location', label: 'Arabic location', span: 3 },
    { key: 'country', label: 'Country', type: 'select', options: L.countries, required: true, default: 'Saudi Arabia' }, { key: 'city', label: 'City', type: 'select', options: CITIES, default: 'Riyadh' }, { key: 'district', label: 'District' },
    { key: 'post_code', label: 'Post code' }, { key: 'street', label: 'Street' }, { key: 'po_box', label: 'PO box' },
    { key: 'building_no', label: 'Building no.' }, { key: 'address_block', label: 'Address block', span: 4, hint: 'District, street, building, post code and the Arabic name are mandatory only when you issue tax invoices' },
    { type: 'section', label: 'Terms & other controls' },
    { key: 'terms', label: 'Terms', type: 'select', options: L.terms, required: true, default: 'Immediate', hint: 'Payment terms' }, { key: 'discount', label: 'Discount %', type: 'number', min: 0, max: 100, default: 0, required: true }, { key: 'credit_limit', label: 'Credit limit (SAR)', type: 'number', min: 0, default: 0, hint: '0 = no limit' },
    { key: 'vat_profile', label: 'VAT profile', type: 'select', options: ['Standard 15%', 'Zero rated', 'Exempt'], default: 'Standard 15%', required: true, allowEmpty: false }, { key: 'is_cash', label: 'Cash customer', type: 'checkbox', span: 2 }, { key: 'website', label: 'Website', span: 2 },
    { key: 'has_identity', label: 'Has identity (tax invoices)', type: 'checkbox', span: 2 }, { key: 'identity_type', label: 'Identity', type: 'select', options: ID_TYPES, default: 'TIN', show: (v) => v.has_identity, span: 1 },
    { key: 'tax_no', label: 'TRN / TIN #', show: (v) => v.has_identity, hint: 'Required to issue tax invoices', span: 2 }, { key: 'reg_no', label: 'Registration #', show: (v) => v.has_identity, span: 1 },
    { key: 'restrict_quotations', label: 'Restrict quotations', type: 'checkbox' }, { key: 'restrict_orders', label: 'Restrict orders', type: 'checkbox' }, { key: 'restrict_deliveries', label: 'Restrict deliveries', type: 'checkbox' },
    { key: 'notes', label: 'Internal notes', type: 'textarea', rows: 2, span: 6 },
    { type: 'tab', label: 'Contacts' },
  ];
};

export function openCustomerForm(c, onDone, startTab = 0) {
  let panel;
  tabbedForm({
    title: c ? `Edit customer · ${c.code}` : 'Add new customer', fields: customerFields(c), values: c ? c : {}, size: 'xl', startTab,
    setup: (f) => {
      panel = contactsPanel({ customerId: c ? c.id : null, pending: !c });
      f.panes[1].el.append(panel.el);
      panel.el.classList.add('fo-full');
    },
    onSubmit: async (v) => {
      if (v.has_identity) {
        if (!v.tax_no) throw new Error('TRN / TIN # is required when "Has identity" is ticked');
        const miss = TAX_NEEDS.filter(([k]) => !v[k]).map(([, l]) => l);
        if (miss.length) throw new Error('To issue tax invoices please also fill: ' + miss.join(', '));
      }
      const r = c ? await put(`/api/customers/${c.id}`, v) : await post('/api/customers', v);
      if (!c && panel.pending.length) {
        let failed = 0;
        for (const k of panel.pending) { try { await post('/api/contacts', { ...k, customer_id: r.id }); } catch (_) { failed++; } }
        if (failed) toast(`${failed} contact(s) could not be saved - add them on the customer's Contacts tab`, 'err');
      }
      toast(c ? 'Customer saved' : 'Customer added'); onDone && onDone(r.id);
    },
  });
}

const ALL_COLS = [
  { key: 'code', label: 'Customer ID', w: 105, cls: 'mono' }, { key: 'id', label: 'Int. key', type: 'num', w: 70 }, { key: 'type', label: 'Customer type' },
  { key: 'is_cash', label: 'Is cash', type: 'bool' }, { key: 'potential', label: 'Lead?', type: 'bool' },
  { key: 'name', label: 'Customer name', w: 230, render: (r) => h('b', {}, r.name) }, { key: 'arabic_name', label: 'Arabic name', w: 150 }, { key: 'legal_name', label: 'Legal name', w: 180 },
  { key: 'location', label: 'Customer location', w: 150 }, { key: 'terms', label: 'Payment term' }, { key: 'discount', label: 'Discount %', type: 'num' }, { key: 'registered', label: 'Date registered', type: 'date' },
  { key: 'restrict_orders', label: 'Restrict orders', type: 'bool' }, { key: 'restrict_deliveries', label: 'Restrict deliveries', type: 'bool' }, { key: 'restrict_quotations', label: 'Restrict quotations', type: 'bool' },
  { key: 'balance', label: 'Balance (SAR)', type: 'money', render: (r) => (r.balance > 0.005 ? h('span', { style: { color: 'var(--red)', fontWeight: 600 } }, money(r.balance)) : money(r.balance)) },
  { key: 'vat_profile', label: 'VAT profile' }, { key: 'reg_no', label: 'Registration #', cls: 'mono' }, { key: 'account_no', label: 'Account #', cls: 'mono' }, { key: 'tax_no', label: 'TRN #', cls: 'mono' },
  { key: 'credit_limit', label: 'Credit limit', type: 'money' }, { key: 'city', label: 'City' }, { key: 'country', label: 'Country' }, { key: 'legacy_no', label: 'Legacy no.' },
  { key: 'project_count', label: 'Projects', type: 'num' }, { key: 'contact_count', label: 'Contacts', type: 'num' }, { key: 'quote_count', label: 'Quotes', type: 'num' }, { key: 'order_count', label: 'Orders', type: 'num' },
  { key: 'file_count', label: 'Files', type: 'num' },
];
const DEFAULT_COLS = ['code', 'type', 'is_cash', 'potential', 'name', 'arabic_name', 'location', 'terms', 'discount', 'registered', 'balance', 'tax_no', 'credit_limit', 'city', 'project_count', 'contact_count', 'file_count'];
const FILTERS = [['all', 'All customers', () => true, 'users'], ['lead', 'Potential (leads)', (r) => r.potential, 'flag'], ['cash', 'Cash', (r) => r.is_cash, 'dollar'], ['restricted', 'Restricted', (r) => r.restrict_orders || r.restrict_quotations || r.restrict_deliveries, 'lock'],
  ['owing', 'Owing', (r) => r.balance > 0.005, 'clock'], ['notax', 'No tax identity', (r) => !r.has_identity || !r.tax_no, 'alert']];

export default async function render(root, args) {
  if (args.segs[0]) return detail(root, Number(args.segs[0]), args);
  let rows = await get('/api/customers');
  let want = args.query.f || 'all', typeSel = '';
  const cc = colChooser('customers', ALL_COLS, DEFAULT_COLS);
  const host = h('div');
  const visible = () => rows.filter((FILTERS.find((f) => f[0] === want) || FILTERS[0])[2]).filter((r) => !typeSel || r.type === typeSel);
  const pills = h('div', { class: 'pill-nav pstate' });
  const drawPills = () => pills.replaceChildren(...FILTERS.map(([k, label, fn, ic]) => h('button', { type: 'button', class: k === want ? 'on' : '', onclick: () => { want = k; drawPills(); g.setRows(visible()); } }, icon(ic, 14), label, h('em', {}, rows.filter(fn).length))));
  let g, bEdit, bDel, bFiles;
  const sel = () => { const s = g.selected(); return s.length === 1 ? s[0] : null; };
  const upd = () => { const one = !!sel(); [bEdit, bDel, bFiles].forEach((b) => b && (b.disabled = !one)); };
  const reload = async () => { rows = await get('/api/customers'); drawPills(); g.setRows(visible()); upd(); };
  function build() {
    bEdit = can('write') ? btn('Edit', 'edit', () => { const r = sel(); if (r) get('/api/customers/' + r.id).then((c) => openCustomerForm(c, reload)).catch(fail); }, 'sm', { disabled: true, title: 'Edit the selected customer' }) : null;
    bDel = can('delete') ? btn('Delete', 'trash', async () => { const r = sel(); if (r && await confirmBox('Delete customer', `Delete ${r.name}? This cannot be undone.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/customers/' + r.id); toast('Customer deleted'); reload(); } catch (e) { fail(e); } } }, 'sm danger', { disabled: true, title: 'Delete the selected customer' }) : null;
    bFiles = btn('Files', 'clipx', () => { const r = sel(); if (r) openFiles('customer', r.id, r.name, reload); }, 'sm', { disabled: true, title: 'Open the digital archive (file manager) of the selected customer' });
    g = grid({
      rows: visible(), exportName: 'customers', onOpen: (r) => (location.hash = '#/customers/' + r.id), selectable: true, onSelect: upd, pageSize: 50, printTitle: 'Customers',
      columns: cc.columns(),
      toolbar: [can('write') ? btn('Add customer', 'plus', () => openCustomerForm(null, (id) => (location.hash = '#/customers/' + id)), 'primary', { 'data-new': 1 }) : null, bEdit, bDel, bFiles],
    });
    g.reload = reload;
    host.replaceChildren(g.el);
  }
  build(); drawPills();
  const types = h('select', { class: 'inp sm', title: 'Filter by customer type', onchange: (e) => { typeSel = e.target.value; g.setRows(visible()); } }, h('option', { value: '' }, 'All types'), ...state.meta.lookups.customer_types.map((t) => h('option', {}, t)));
  const bar = h('div', { class: 'row wrap gap-s fo-listbar' }, pills, h('span', { class: 'grow' }), types, cc.button(build));
  root.append(pageHead({ title: 'Customers', sub: 'Everyone you quote, work for and invoice. Select a row for Edit, Delete and Files; click a row to open the customer.' }), bar, host);
}

const readiness = (c) => [['Tax identity ticked', c.has_identity], ['TRN / TIN number', c.tax_no], ['Registration no.', c.reg_no], ['Arabic name', c.arabic_name], ['Legal name', c.legal_name], ['District', c.district], ['Street', c.street], ['Post code', c.post_code], ['Building no.', c.building_no]];

async function detail(root, id, args = { query: {} }) {
  const c = await get('/api/customers/' + id);
  const reload = () => reroute();
  const S = c.summary;
  const acts = [
    filesBtn('customer', id, c.name),
    printBtn('customer', id, 'Print profile'),
    h('a', { class: 'btn', href: `/print/statement/${id}`, target: '_blank', rel: 'noopener' }, icon('print'), 'Statement'),
    can('write') ? btn('Edit', 'edit', () => openCustomerForm(c, reload)) : null,
    can('delete') ? btn('Delete', 'trash', async () => { if (await confirmBox('Delete customer', `Delete ${c.name}? This cannot be undone.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/customers/' + id); toast('Customer deleted'); location.hash = '#/customers'; } catch (e) { fail(e); } } }, 'danger') : null,
  ];
  root.append(pageHead({ crumbs: [{ label: 'Customers', href: '#/customers' }, { label: c.code }], title: c.name, sub: c.arabic_name, chips: [h('span', { class: 'chip blue' }, c.type), c.potential ? h('span', { class: 'chip orange' }, 'Potential') : null, c.is_cash ? h('span', { class: 'chip purple' }, 'Cash') : null, (c.restrict_quotations || c.restrict_orders || c.restrict_deliveries) ? h('span', { class: 'chip red' }, 'Restricted') : null], actions: acts }));

  const overview = () => {
    const ready = readiness(c), miss = ready.filter(([, v]) => !v);
    return h('div', {},
      h('div', { class: 'kpis fo-kpis' }, kpiCard('Projects', S.projects, `${c.contacts.length} contact(s)`, 'blue'), kpiCard('Quoted', money(S.quoted), `${S.quotations} quotation(s)`, 'purple'), kpiCard('Orders', S.orders, '', 'teal'),
        kpiCard('Invoiced', money(S.billed), `${S.invoices} invoice(s)`, 'orange'), kpiCard('Balance due', money(S.balance), S.paid ? `${money(S.paid)} collected` : 'nothing collected yet', S.balance > 0.005 ? 'red' : 'green')),
      h('div', { class: 'split', style: { marginTop: '16px' } },
        h('div', { class: 'col', style: { gap: '16px' } },
          card('Commercial terms', kv([['Payment terms', c.terms], ['Default discount', c.discount ? c.discount + ' %' : '—'], ['Credit limit', c.credit_limit ? money(c.credit_limit) + ' SAR' : 'No limit'], ['VAT profile', c.vat_profile], ['Cash customer', c.is_cash ? 'Yes' : 'No'], ['Registered', fdate(c.registered)], ['Account no.', c.account_no], ['Legacy no.', [c.legacy_no, c.legacy_no2].filter(Boolean).join(' / ')], ['Website', c.website]])),
          card('Address', kv([['Location', c.location], ['Arabic location', c.arabic_location], ['Country', c.country], ['City', c.city], ['District', c.district], ['Street', c.street], ['Building no.', c.building_no], ['Post code', c.post_code], ['PO box', c.po_box], ['Address block', c.address_block]])),
          c.notes ? card('Notes', h('div', {}, c.notes)) : null),
        h('div', { class: 'col', style: { gap: '16px' } },
          card('Tax invoice readiness', h('div', { class: 'col gap-s' }, h('div', { class: 'row wrap gap-s' }, ready.map(([l, v]) => h('span', { class: 'chip ' + (v ? 'green' : 'orange') }, (v ? '✓ ' : '! ') + l))),
            miss.length ? h('div', { class: 'muted' }, `Missing for tax invoices: ${miss.map((m) => m[0]).join(', ')}`) : h('div', { class: 'muted' }, 'All data needed for tax invoices (ZATCA national address) is present.'),
            c.has_identity ? kv([['Identity', c.identity_type || 'TIN'], ['TRN / TIN #', c.tax_no], ['Registration #', c.reg_no]]) : null)),
          card('Controls', h('div', { class: 'col gap-s' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, 'New quotations'), c.restrict_quotations ? h('span', { class: 'chip red' }, 'Restricted') : h('span', { class: 'chip green' }, 'Allowed')),
            h('div', { class: 'row' }, h('span', { class: 'grow' }, 'New orders'), c.restrict_orders ? h('span', { class: 'chip red' }, 'Restricted') : h('span', { class: 'chip green' }, 'Allowed')),
            h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Deliveries'), c.restrict_deliveries ? h('span', { class: 'chip red' }, 'Restricted') : h('span', { class: 'chip green' }, 'Allowed')))))));
  };
  const projectsTab = () => card(`Projects (${c.projects.length})`, c.projects.length ? h('div', { class: 'dg-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Code', 'Project', 'Stage', 'Type', 'Department', 'Started', 'Completed', 'Quotes', 'Orders'].map((t) => h('th', {}, t)))),
    h('tbody', {}, c.projects.map((p) => h('tr', { class: 'clk', onclick: () => (location.hash = '#/projects/' + p.id) }, h('td', { class: 'mono' }, link('#/projects/' + p.id, p.code)), h('td', {}, h('b', {}, p.name), p.opportunity ? h('span', { class: 'chip orange', style: { marginLeft: '6px' } }, 'Opportunity') : null), h('td', {}, p.stage || '—'), h('td', {}, p.project_type || ''), h('td', {}, p.department || ''), h('td', {}, fdate(p.date_started)), h('td', {}, fdate(p.date_completed)), h('td', { class: 'num' }, p.quote_count), h('td', { class: 'num' }, p.order_count)))))) : emptyNote('No projects yet.'),
    { actions: [can('write') ? btn('Add project', 'plus', () => openProjectForm(null, (pid) => (location.hash = '#/projects/' + pid), { customer_id: id }), 'sm primary') : null] });
  const docsTab = () => h('div', { class: 'col', style: { gap: '16px' } },
    card(`Quotations (${c.quotations.length})`, c.quotations.length ? h('div', { class: 'dg-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Quotation', 'Date', 'Project', 'Subject', 'Status', 'Total (SAR)'].map((t, i) => h('th', { class: i === 5 ? 'num' : '' }, t)))),
      h('tbody', {}, c.quotations.map((x) => h('tr', {}, h('td', {}, link('#/quotations/' + x.id, x.number)), h('td', {}, fdate(x.quote_date)), h('td', {}, x.project_name), h('td', {}, x.subject || ''), h('td', {}, chip('quote', x.status)), h('td', { class: 'num' }, money(x.total))))))) : emptyNote('No quotations yet.')),
    card(`Orders (${c.orders.length})`, c.orders.length ? h('div', { class: 'dg-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Order', 'Date', 'Project', 'Services', 'Completed'].map((t) => h('th', {}, t)))),
      h('tbody', {}, c.orders.map((x) => h('tr', {}, h('td', {}, link('#/orders/' + x.id, x.number)), h('td', {}, fdate(x.order_date)), h('td', {}, x.project_name), h('td', {}, x.items), h('td', {}, `${x.done}/${x.items}`)))))) : emptyNote('No orders yet.')),
    card(`Invoices (${c.invoices.length})`, c.invoices.length ? h('div', { class: 'dg-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Invoice', 'Date', 'Project', 'Status', 'Total (SAR)', 'Paid'].map((t, i) => h('th', { class: i > 3 ? 'num' : '' }, t)))),
      h('tbody', {}, c.invoices.map((x) => h('tr', {}, h('td', {}, link('#/invoices/' + x.id, x.number)), h('td', {}, fdate(x.inv_date)), h('td', {}, x.project_name), h('td', {}, chip('invoice', x.status)), h('td', { class: 'num' }, money(x.total)), h('td', { class: 'num' }, money(x.paid))))))) : emptyNote('No invoices yet.')));
  const T = tabPanel('customer-' + id, [
    { id: 'overview', label: 'Overview', render: overview },
    { id: 'contacts', label: 'Contacts', count: c.contacts.length, render: () => card('Contacts', contactsPanel({ customerId: id }).el) },
    { id: 'projects', label: 'Projects', count: c.projects.length, render: projectsTab },
    { id: 'docs', label: 'Quotations · Orders · Invoices', count: c.quotations.length + c.orders.length + c.invoices.length, render: docsTab },
    { id: 'files', label: 'Files', count: c.file_count, render: () => { const hst = h('div'); mountFiles(hst, 'customer', id, c.name); return card('Digital archive', hst); } },
  ], args.query.tab);
  root.append(T.el);
}
