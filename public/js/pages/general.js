// General tab: contacts, masters (suppliers…), inquiries, field reports, work tasks, mail campaigns, files, deep search, help, updates.
import { h, icon, get, post, put, del, toast, fail, confirmBox, askText, chip, money, num, fdate, fdt, ago, today, addDays, modal, qs, downloadCsv } from '../util.js';
import { grid } from '../grid.js';
import { form, modalForm } from '../form.js';
import { state, can, reroute, refreshMeta, empOptions } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, kpiCard, alertBox, emptyState, commentsPanel } from '../ui.js';
import { openFiles } from '../files.js';
import { openContactForm, contactFields } from './customers.js';

export const pages = { contacts, masters, inquiries, 'field-reports': fieldReports, tasks, campaigns, 'my-files': (r) => files(r, true), archive: (r) => files(r, false), search: deepSearch, help, update };
export default (root, args) => pages[args.name](root, args);

const projectOptions = async () => (await get('/api/projects')).map((p) => ({ value: p.id, label: `${p.name} — ${p.customer_name}` }));
const customerOptions = async () => (await get('/api/customers')).map((c) => ({ value: c.id, label: `${c.name} (${c.code})` }));

// ---------- contacts ----------
async function contacts(root) {
  let rows = await get('/api/contacts-all');
  let want = 'all';
  const filt = { all: () => true, customer: (r) => r.level === 'Customer', project: (r) => r.level === 'Project', noemail: (r) => !r.email, nomobile: (r) => !r.mobile };
  const tabs = [['all', 'All contacts', 'user'], ['customer', 'Customer level', 'users'], ['project', 'Project level', 'folder'], ['noemail', 'No email', 'alert'], ['nomobile', 'No mobile', 'alert']];
  let bEdit, bDel;
  const sel = () => { const s = g.selected(); return s.length === 1 ? s[0] : null; };
  const upd = () => { const one = !!sel(); [bEdit, bDel].forEach((b) => b && (b.disabled = !one)); };
  const ctxOf = (r) => (r.customer_id ? { customer_id: r.customer_id } : { project_id: r.project_id });
  const add = async () => {
    const [customers, projects] = await Promise.all([customerOptions(), projectOptions()]);
    modalForm({ title: 'Add contact', size: 'wide', fields: contactFields([{ type: 'section', label: 'Belongs to' }, { key: 'level', label: 'Level', type: 'select', options: ['Customer', 'Project'], default: 'Customer', required: true, allowEmpty: false, span: 2 },
      { key: 'customer_id', label: 'Company', type: 'combo', options: customers, required: true, span: 4, show: (v) => v.level !== 'Project' }, { key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4, show: (v) => v.level === 'Project' }, { type: 'section', label: 'Contact' }]),
    onSubmit: async (v) => { const body = { ...v }; delete body.level; if (v.level === 'Project') body.customer_id = null; else body.project_id = null; await post('/api/contacts', body); toast('Contact added'); g.reload(); } });
  };
  const g = grid({
    rows, exportName: 'contacts', pageSize: 50, selectable: true, onSelect: upd,
    onOpen: (r) => openContactForm(ctxOf(r), r, () => g.reload()),
    columns: [{ key: 'name', label: 'Name', w: 200, render: (r) => h('b', {}, `${r.title || ''} ${r.name}`.trim()), value: (r) => `${r.title || ''} ${r.name}`.trim() }, { key: 'job_title', label: 'Contact title' },
      { key: 'customer_name', label: 'Company', w: 200, render: (r) => (r.cust_id ? link('#/customers/' + r.cust_id, r.customer_name) : r.customer_name), value: (r) => r.customer_name },
      { key: 'level', label: 'Level', render: (r) => h('span', { class: 'chip ' + (r.level === 'Project' ? 'purple' : 'blue') }, r.level), value: (r) => r.level },
      { key: 'project_name', label: 'Project', w: 190, render: (r) => (r.project_id ? link('#/projects/' + r.project_id, `${r.project_code || ''} ${r.project_name || ''}`.trim()) : ''), value: (r) => r.project_name },
      { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email', w: 200 }, { key: 'landline', label: 'Landline' }, { key: 'fax', label: 'Fax' }, { key: 'alt_phone', label: 'Alt. phone' }, { key: 'po_box', label: 'PO box' }, { key: 'account_no', label: 'Contact account' }, { key: 'created_at', label: 'Created', type: 'date' }],
    toolbar: [can('write') ? btn('Add contact', 'plus', add, 'primary', { 'data-new': 1 }) : null,
      can('write') ? (bEdit = btn('Edit', 'edit', () => { const r = sel(); if (r) openContactForm(ctxOf(r), r, () => g.reload()); }, 'sm', { disabled: true, title: 'Edit the selected contact' })) : null,
      can('write') ? (bDel = btn('Delete', 'trash', async () => { const r = sel(); if (r && await confirmBox('Delete contact', `Delete ${r.name}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/contacts/' + r.id); toast('Contact deleted'); g.reload(); } catch (e) { fail(e); } } }, 'sm danger', { disabled: true, title: 'Delete the selected contact' })) : null],
  });
  const pills = h('div', { class: 'pill-nav pstate' });
  const draw = () => pills.replaceChildren(...tabs.map(([k, label, ic]) => h('button', { type: 'button', class: k === want ? 'on' : '', onclick: () => { want = k; draw(); g.setRows(rows.filter(filt[k])); } }, icon(ic, 14), label, h('em', {}, rows.filter(filt[k]).length))));
  g.reload = async () => { rows = await get('/api/contacts-all'); draw(); g.setRows(rows.filter(filt[want])); upd(); };
  draw();
  root.append(pageHead({ title: 'Contacts', sub: 'Everyone you deal with, at customer and project level (mobile number and email are the minimum). Click a row to edit.' }), pills, g.el);
}

// ---------- generic masters (moved to masters.js: configuration registers) ----------
async function masters(root, args) { return (await import('./masters.js')).masters(root, args); }

// ---------- inquiries ----------
async function inquiries(root) {
  const rows = await get('/api/inquiries');
  const open = rows.filter((r) => ['new', 'in_progress'].includes(r.status));
  const L = state.meta.lookups;
  const form_ = async (row) => {
    const [customers, projects] = [await customerOptions(), await projectOptions()];
    modalForm({ title: row ? `Inquiry ${row.code}` : 'Log customer inquiry', size: 'xl', values: row || { received_at: today(), status: 'new' }, submit: 'Save',
      fields: [{ key: 'customer_id', label: 'Customer', type: 'combo', options: customers, required: true, span: 3 }, { key: 'project_id', label: 'Project (needed to create a quotation)', type: 'combo', options: projects, span: 3 },
        { key: 'subject', label: 'Subject', required: true, span: 4 }, { key: 'received_at', label: 'Received on', type: 'date', required: true }, { key: 'received_via', label: 'Received via', type: 'select', options: L.inquiry_via }, { key: 'due_date', label: 'Reply due', type: 'date' }, { key: 'assigned_to', label: 'Assigned to', type: 'combo', options: empOptions() },
        { key: 'status', label: 'Status', type: 'select', options: ['new', 'in_progress', 'quoted', 'lost', 'closed'], allowEmpty: false, required: true }, { key: 'details', label: 'What does the customer need?', type: 'textarea', span: 6, rows: 3 }, { key: 'notes', label: 'Internal notes', type: 'textarea', span: 6, rows: 2 }],
      onSubmit: async (v) => { if (row) await put('/api/inquiries/' + row.id, v); else await post('/api/inquiries', v); toast('Inquiry saved'); g.reload(); } });
  };
  const g = grid({
    rows, exportName: 'inquiries', pageSize: 25, onOpen: form_, rowClass: (r) => (r.overdue ? 'row-bad' : ''),
    columns: [{ key: 'code', label: 'Inquiry', cls: 'mono', render: (r) => h('b', {}, r.code) }, { key: 'received_at', label: 'Received', type: 'date' }, { key: 'status', label: 'Status', chip: 'inq' }, { key: 'customer_name', label: 'Customer', w: 190 }, { key: 'subject', label: 'Subject', w: 280 }, { key: 'project_name', label: 'Project', w: 180 }, { key: 'received_via', label: 'Via' }, { key: 'due_date', label: 'Reply due', type: 'date' }, { key: 'assigned_name', label: 'Assigned to' },
      { key: 'quote_number', label: 'Quotation', cls: 'mono', render: (r) => (r.quotation_id ? link('#/quotations/' + r.quotation_id, r.quote_number) : '') },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => (!r.quotation_id && ['new', 'in_progress'].includes(r.status) && can('write') ? btn('Create quotation', 'file', async () => { try { const x = await post(`/api/inquiries/${r.id}/quotation`); toast('Draft quotation created'); location.hash = `#/quotations/${x.quotation_id}?edit=1`; } catch (e) { fail(e); } }, 'sm primary') : null) }],
    toolbar: [can('write') ? btn('Log inquiry', 'plus', () => form_(null), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await get('/api/inquiries'));
  const won = rows.filter((r) => r.status === 'quoted').length;
  root.append(pageHead({ title: 'Inquiries', sub: 'Capture requests from customers before they become quotations, and never miss a reply date.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Open inquiries', open.length, 'new or in progress', 'blue'), kpiCard('Overdue replies', rows.filter((r) => r.overdue).length, 'past reply date', 'red'), kpiCard('Quoted', won, 'converted to quotations', 'purple'), kpiCard('Conversion', rows.length ? Math.round((100 * won) / rows.length) + '%' : '—', 'inquiry → quotation', 'green')), g.el);
}

// ---------- field reports ----------
async function fieldReports(root) {
  const rows = await get('/api/field-reports');
  const show = async (row) => {
    const projects = await projectOptions();
    const editable = !row || row.status === 'draft';
    const f = form([
      { key: 'project_id', label: 'Project', type: 'combo', options: projects, required: true, span: 4, readonly: !!row }, { key: 'report_date', label: 'Date', type: 'date', required: true, default: today() },
      { key: 'shift', label: 'Shift', type: 'select', options: ['Day', 'Night'], default: 'Day', allowEmpty: false, required: true }, { key: 'start_time', label: 'Start', type: 'text', placeholder: '06:30' }, { key: 'end_time', label: 'End', type: 'text', placeholder: '15:00' }, { key: 'weather', label: 'Weather' }, { key: 'temperature', label: 'Temperature (°C)', type: 'number', min: -20, max: 70 },
      { key: 'crew', label: 'Crew on site', span: 4 }, { key: 'quantity_done', label: 'Quantity done today', type: 'number', min: 0 }, { key: 'unit', label: 'Unit' },
      { key: 'equipment_notes', label: 'Equipment used / checks', type: 'textarea', span: 6, rows: 2 }, { key: 'progress_notes', label: 'Progress', type: 'textarea', span: 6, rows: 3 }, { key: 'issues', label: 'Issues / delays', type: 'textarea', span: 3, rows: 2 }, { key: 'safety_notes', label: 'Safety observations', type: 'textarea', span: 3, rows: 2 },
    ], row || {});
    if (!editable) f.el.querySelectorAll('input,select,textarea').forEach((x) => (x.disabled = true));
    const act = (a, label, cls) => btn(label, 'check', async () => { try { await post(`/api/field-reports/${row.id}/action/${a}`); toast('Updated'); m.close(); g.reload(); } catch (e) { fail(e); } }, cls);
    const m = modal({ title: row ? `${row.number} · ${row.project_name}` : 'New daily field report', size: 'xl', body: h('div', {}, row ? h('div', { style: { marginBottom: '10px' } }, chip('fr', row.status), row.approved_by ? h('small', { class: 'muted', style: { marginLeft: '8px' } }, `approved by ${row.approved_by}`) : null) : null, f.el),
      buttons: [{ label: 'Close', onClick: () => {} }, ...(row ? [{ label: 'Print', closes: false, onClick: async () => { window.open('/print/field-report/' + row.id, '_blank', 'noopener'); } }] : []), ...(editable && can('write') ? [{ label: 'Save draft', cls: row ? '' : 'primary', closes: true, onClick: async () => { if (row) await put('/api/field-reports/' + row.id, f.get()); else await post('/api/field-reports', f.get()); toast('Saved'); g.reload(); } }] : []),
        ...(row && row.status === 'draft' && can('write') ? [{ label: 'Submit', cls: 'orange', onClick: async () => { await put('/api/field-reports/' + row.id, f.get()); await post(`/api/field-reports/${row.id}/action/submit`); toast('Submitted'); g.reload(); } }] : []),
        ...(row && row.status === 'submitted' && can('check_report') ? [{ label: 'Approve', cls: 'green', onClick: async () => { await post(`/api/field-reports/${row.id}/action/approve`); toast('Approved'); g.reload(); } }] : []),
        ...(row && row.status !== 'draft' && can('check_report') ? [{ label: 'Return to draft', onClick: async () => { await post(`/api/field-reports/${row.id}/action/reopen`); g.reload(); } }] : [])] });
  };
  const g = grid({
    rows, exportName: 'field-reports', pageSize: 25, onOpen: show,
    columns: [{ key: 'number', label: 'Report', cls: 'mono', render: (r) => h('b', {}, r.number) }, { key: 'report_date', label: 'Date', type: 'date' }, { key: 'status', label: 'Status', chip: 'fr' }, { key: 'project_name', label: 'Project', w: 220 }, { key: 'customer_name', label: 'Customer', w: 170 }, { key: 'crew', label: 'Crew', w: 200 }, { key: 'weather', label: 'Weather' }, { key: 'quantity_done', label: 'Quantity', type: 'num', render: (r) => (r.quantity_done != null ? `${num(r.quantity_done, 0)} ${r.unit || ''}` : '') }, { key: 'issues', label: 'Issues', w: 200 }, { key: 'author', label: 'Author' }],
    toolbar: [can('write') ? btn('New field report', 'plus', () => show(null), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await get('/api/field-reports'));
  root.append(pageHead({ title: 'Field reports', sub: 'Daily site reports from the crew: progress, weather, issues and safety. A supervisor approves each report.' }), g.el);
}

// ---------- work tasks ----------
async function tasks(root) {
  let mine = false, status = '';
  const load = () => get('/api/tasks' + qs({ mine: mine ? 1 : '', status }));
  const rows = await load();
  const open = async (row) => modalForm({ title: row ? 'Edit task' : 'New task', size: 'wide', values: row || { priority: 'Normal', status: 'todo' }, submit: 'Save',
    fields: [{ key: 'title', label: 'Task', required: true, span: 6 }, { key: 'assignee', label: 'Assigned to', type: 'combo', options: empOptions(), span: 2 }, { key: 'due_date', label: 'Due date', type: 'date' }, { key: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Normal', 'High', 'Urgent'], allowEmpty: false, required: true }, { key: 'status', label: 'Status', type: 'select', options: ['todo', 'doing', 'blocked', 'done'], allowEmpty: false, required: true }, { key: 'description', label: 'Details', type: 'textarea', span: 6, rows: 3 }],
    onSubmit: async (v) => { if (row) await put('/api/tasks/' + row.id, v); else await post('/api/tasks', v); toast('Task saved'); g.setRows(await load()); } });
  const g = grid({
    rows, exportName: 'tasks', pageSize: 25, onOpen: open, rowClass: (r) => (r.overdue ? 'row-bad' : ''),
    columns: [{ key: 'title', label: 'Task', w: 320, render: (r) => h('b', { style: r.status === 'done' ? { textDecoration: 'line-through', opacity: 0.6 } : null }, r.title) }, { key: 'status', label: 'Status', chip: 'task' }, { key: 'priority', label: 'Priority', chip: 'prio' }, { key: 'assignee_name', label: 'Assigned to' }, { key: 'due_date', label: 'Due', type: 'date' }, { key: 'overdue', label: 'Overdue', type: 'bool' }, { key: 'related', label: 'Related', value: (r) => (r.related_entity ? `${r.related_entity} #${r.related_id}` : '') }, { key: 'created_by', label: 'Created by' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, r.status !== 'done' && can('write') ? btn('Done', 'check', async () => { try { await put('/api/tasks/' + r.id, { status: 'done' }); g.setRows(await load()); } catch (e) { fail(e); } }, 'sm green') : null, can('write') ? btn('', 'trash', async () => { try { await del('/api/tasks/' + r.id); g.setRows(await load()); } catch (e) { fail(e); } }, 'sm ghost danger') : null) }],
    toolbar: [can('write') ? btn('New task', 'plus', () => open(null), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await load());
  const nav = h('div', { class: 'pill-nav' }, [['all', 'All tasks'], ['mine', 'My tasks'], ['todo', 'To do'], ['doing', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']].map(([k, l]) => h('button', { class: k === 'all' ? 'on' : '', onclick: async (e) => { nav.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); mine = k === 'mine'; status = ['todo', 'doing', 'blocked', 'done'].includes(k) ? k : ''; g.setRows(await load()); } }, l)));
  root.append(pageHead({ title: 'Work tasks', sub: 'Follow-ups and to-dos for the team, with owners and due dates.' }),
    h('div', { class: 'grid4', style: { marginBottom: '16px' } }, kpiCard('Open', rows.filter((r) => r.status !== 'done').length, 'tasks to do', 'blue'), kpiCard('In progress', rows.filter((r) => r.status === 'doing').length, 'being worked on', 'orange'), kpiCard('Blocked', rows.filter((r) => r.status === 'blocked').length, 'need help', 'red'), kpiCard('Overdue', rows.filter((r) => r.overdue).length, 'past due date', 'pink')), nav, g.el);
}

// ---------- mail campaigns ----------
async function campaigns(root) {
  const rows = await get('/api/campaigns');
  const L = state.meta.lookups;
  const open = (row) => {
    const aud = row && row.audience ? JSON.parse(row.audience) : {};
    const typeBoxes = L.customer_types.map((t) => ({ t, cb: h('input', { type: 'checkbox', checked: (aud.types || []).includes(t) }) }));
    const countryBoxes = L.countries.slice(0, 6).map((t) => ({ t, cb: h('input', { type: 'checkbox', checked: (aud.countries || []).includes(t) }) }));
    const withProjects = h('input', { type: 'checkbox', checked: !!aud.with_projects });
    const f = form([{ key: 'name', label: 'Campaign name', required: true, span: 3 }, { key: 'subject', label: 'Email subject', required: true, span: 3 }, { key: 'body', label: 'Message', type: 'textarea', span: 6, rows: 5 }], row || {});
    const preview = h('div', { class: 'muted' });
    const audience = () => ({ types: typeBoxes.filter((x) => x.cb.checked).map((x) => x.t), countries: countryBoxes.filter((x) => x.cb.checked).map((x) => x.t), with_projects: withProjects.checked });
    const refresh = async () => { try { const r = await post('/api/campaigns/preview', { audience: audience() }); preview.replaceChildren(h('b', {}, `${r.count} recipient(s)`), ` in ${r.customers} customer(s). `, r.sample.length ? 'Examples: ' + r.sample.slice(0, 3).map((s) => `${s.contact_name} (${s.customer_name})`).join('; ') : 'No contacts with an email address match.'); } catch (e) { preview.textContent = e.message; } };
    const chk = (arr) => h('div', { class: 'row wrap' }, arr.map((x) => h('label', { class: 'row gap-s', style: { cursor: 'pointer' } }, x.cb, x.t)));
    [...typeBoxes, ...countryBoxes, { cb: withProjects }].forEach((x) => x.cb.addEventListener('change', refresh));
    const draft = !row || row.status === 'draft';
    modal({ title: row ? row.name : 'New mail campaign', size: 'xl', body: h('div', {}, alertBox('info', icon('info'), 'Alpha prepares the audience and a recipient list. It does not send email itself: export the list and send from your mail system, then mark the campaign as sent.'), f.el,
      h('h4', { style: { margin: '14px 0 8px' } }, 'Audience'), h('div', { class: 'col gap-s' }, h('div', { class: 'muted' }, 'Customer types (none selected = all)'), chk(typeBoxes), h('div', { class: 'muted' }, 'Countries'), chk(countryBoxes), h('label', { class: 'row gap-s' }, withProjects, 'Only customers that have projects'), preview)),
      buttons: [{ label: 'Close', onClick: () => {} },
        ...(row && row.status !== 'draft' ? [{ label: 'Download recipients (CSV)', closes: false, onClick: async () => { const r = await get(`/api/campaigns/${row.id}/recipients`); downloadCsv('campaign-' + row.id, [{ label: 'Name', key: 'contact_name' }, { label: 'Email', key: 'email' }, { label: 'Company', key: 'customer_name' }], r); } }] : []),
        ...(row && row.status === 'prepared' ? [{ label: 'Mark as sent', cls: 'green', onClick: async () => { const note = await askText('Mark as sent', 'Where did you send it from? (e.g. Outlook, 12 Mar)', { multiline: false, okLabel: 'Mark sent' }); if (!note) return false; await post(`/api/campaigns/${row.id}/action/sent`, { note }); g.reload(); } }] : []),
        ...(draft && can('write') ? [{ label: 'Save draft', cls: 'primary', onClick: async () => { const v = { ...f.get(), audience: JSON.stringify(audience()) }; if (row) await put('/api/campaigns/' + row.id, v); else await post('/api/campaigns', v); toast('Saved'); g.reload(); } }] : []),
        ...(row && draft && can('write') ? [{ label: 'Prepare recipients', cls: 'orange', onClick: async () => { await put('/api/campaigns/' + row.id, { ...f.get(), audience: JSON.stringify(audience()) }); await post(`/api/campaigns/${row.id}/action/prepare`); toast('Recipients prepared'); g.reload(); } }] : [])] });
    refresh();
  };
  const g = grid({
    rows, exportName: 'campaigns', pageSize: 25, onOpen: open,
    columns: [{ key: 'name', label: 'Campaign', w: 260, render: (r) => h('b', {}, r.name) }, { key: 'subject', label: 'Subject', w: 280 }, { key: 'status', label: 'Status', chip: 'camp' }, { key: 'recipients', label: 'Recipients', type: 'num' }, { key: 'sent_note', label: 'Sent note', w: 200 }, { key: 'created_by', label: 'Created by' }, { key: 'created_at', label: 'Created', value: (r) => fdate(r.created_at) }],
    toolbar: [can('write') ? btn('New campaign', 'plus', () => open(null), 'primary', { 'data-new': 1 }) : null],
  });
  g.reload = async () => g.setRows(await get('/api/campaigns'));
  root.append(pageHead({ title: 'Mail campaigns', sub: 'Build an audience from your customers and contacts, export the recipients and keep a record of what you sent.' }), g.el);
}

// ---------- my files / archive ----------
async function files(root, mine) {
  const rows = await get('/api/files-all' + (mine ? '?mine=1' : ''));
  const sz = (b) => (b > 1048576 ? num(b / 1048576, 1) + ' MB' : b > 1024 ? num(b / 1024, 0) + ' KB' : b + ' B');
  const g = grid({
    rows, exportName: mine ? 'my-files' : 'archive', pageSize: 50,
    columns: [{ key: 'name', label: 'File', w: 300, render: (r) => h('a', { href: '/files/' + r.id, target: '_blank', rel: 'noopener' }, icon('file', 14), ' ', r.name) }, { key: 'category', label: 'Category' }, { key: 'entity', label: 'Record type', value: (r) => r.entity }, { key: 'record', label: 'Record', value: (r) => r.record.label, render: (r) => (r.record.href ? link(r.record.href, r.record.label) : r.record.label) },
      { key: 'size', label: 'Size', type: 'num', value: (r) => r.size, render: (r) => sz(r.size) }, { key: 'uploaded_by', label: 'Uploaded by' }, { key: 'uploaded_at', label: 'Uploaded', value: (r) => fdt(r.uploaded_at) }, { key: 'locked_by', label: 'Checked out', render: (r) => (r.locked_by ? h('span', { class: 'chip orange' }, r.locked_by) : '') },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('a', { class: 'btn sm ghost', href: `/files/${r.id}?download=1`, title: 'Download' }, icon('download')) }],
    empty: mine ? 'You have not uploaded any files yet.' : 'The archive is empty.',
  });
  root.append(pageHead({ title: mine ? 'My files' : 'Archive', sub: mine ? 'Everything you uploaded, across all records.' : 'The digital archive: every file attached to any record in Alpha.' }), g.el);
}

// ---------- deep search ----------
async function deepSearch(root, args) {
  const TYPES = [['customer', 'Customers'], ['contact', 'Contacts'], ['project', 'Projects'], ['quotation', 'Quotations'], ['confirmation', 'Confirmations'], ['order', 'Orders'], ['report', 'Reports'], ['invoice', 'Invoices'], ['sample', 'Samples'], ['equipment', 'Equipment'], ['file', 'Files'], ['employee', 'Employees']];
  const picked = new Set();
  const input = h('input', { class: 'inp', placeholder: 'Search names, numbers, references, tax numbers, serials…', value: args.query.q || '', style: { fontSize: '16px', padding: '12px 14px' } });
  const out = h('div', { style: { marginTop: '16px' } });
  const run = async () => {
    const v = input.value.trim();
    if (v.length < 2) { out.replaceChildren(emptyState('search', 'Type at least 2 characters', 'Search across customers, projects, quotations, reports, samples, equipment and files.')); return; }
    out.replaceChildren(h('div', { class: 'loading' }, h('span', { class: 'spin' })));
    const rows = await get('/api/deep-search' + qs({ q: v, types: [...picked].join(',') }));
    const groups = {}; rows.forEach((r) => (groups[r.type] ||= []).push(r));
    out.replaceChildren(...(rows.length ? Object.entries(groups).map(([t, list]) => card(`${t} (${list.length})`, h('div', { class: 'col gap-s' }, list.map((r) => h('div', { class: 'row' }, r.external ? h('a', { href: r.href, target: '_blank', rel: 'noopener' }, r.label) : link(r.href, r.label), h('span', { class: 'muted' }, r.sub || '')))))) : [emptyState('search', 'No results', `Nothing matched "${v}".`)]));
  };
  let t; input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 250); });
  const chips = h('div', { class: 'pill-nav', style: { marginTop: '12px' } }, TYPES.map(([k, l]) => h('button', { onclick: (e) => { picked.has(k) ? picked.delete(k) : picked.add(k); e.target.classList.toggle('on'); run(); } }, l)));
  root.append(pageHead({ title: 'Deep search', sub: 'Find anything in Alpha. Narrow by record type with the chips.' }), card(null, h('div', {}, input, chips)), out);
  run(); setTimeout(() => input.focus(), 50);
}

// ---------- Ask Me (help) ----------
const GUIDES = [
  ['Quotation to cash', 'quotations', 'How do I take a job from quotation to payment?', ['Add the customer and the project (General → Customers, Projects).', 'General → Quotations → New quotation: pick the project, add services, set quantities and prices, Save.', 'Submit for approval. A checker checks, then a manager approves (or declines with a comment).', 'When the customer accepts, open the approved quotation → Confirm. Attach their PO and approve the confirmation (contract review).', 'Create an order, add services from the confirmation, schedule and assign them.', 'Record actual dates, quantity and who performed it, then create and approve the report.', 'Create a delivery receipt, get it signed, then prepare the bill of quantity and send it to finance.']],
  ['Add a customer', 'customers', 'How do I add a customer and a contact?', ['General → Customers → Add customer.', 'Fill in the name and type. Tick "Has identity" and add the tax number if you will issue tax invoices.', 'Save, then open the customer and use Add contact for the people you deal with.']],
  ['Quotation lines', 'quotations', 'What do "Price only" and "Included" mean on a quotation line?', ['Price only: the unit price is quoted but the quantity is open, so nothing is added to the total.', 'Included: the service is covered by another line, so its price becomes zero.', 'Both lines still appear on the printed quotation.']],
  ['Revise a quotation', 'quotations', 'The customer wants changes after approval. What now?', ['Open the approved quotation → Revise. This creates revision 1 as a new draft; the original stays on record.', 'Change prices or lines, Save and submit for approval again.', 'Use Copy to reuse the same lines for a different project.']],
  ['Register work', 'orders', 'How do I register work against a confirmation?', ['Geotechnical Investigation → Geotechnical Orders → Add order, choose the project.', 'Open the order → Add services from confirmation. You cannot exceed the confirmed quantity.', 'You can register part now and the rest later (another phase).']],
  ['Instruments on activities', 'orders', 'How do I link lab or field equipment to an activity?', ['Open the order and click Open on an activity → Equipment tab.', 'Pick the instruments used. Alpha shows calibration status at the survey date and blocks expired or double-booked instruments (a manager can override with a reason).', 'The equipment list appears on the printed report for traceability.']],
  ['Import field data', 'datasets', 'How do I bring instrument data into Alpha?', ['Open the activity → Field data tab → choose the CSV/TXT export, or paste the readings.', 'Alpha detects the delimiter, checks quality (gaps, duplicates, outliers) and lets you chart it.', 'For hands-free capture: Calibration → Instrument Hub → New connection and send readings to the API.']],
  ['Calibration', 'equipment', 'What happens when a calibration expires?', ['Calibration → Calibration Schedule shows what is due. The dashboard and the bell warn you 30 days before.', 'An instrument past its due date cannot be assigned to new activities or used for lab results.', 'Record the new calibration on the equipment page. If it fails, use Impact analysis to list affected results.']],
  ['Samples', 'samples', 'How do I register a sample and record results?', ['Materials Testing → Samples → Register sample: type, source, depth, tests and storage location. A QR label and custody sheet can be printed.', 'Open the sample → Enter result for each test. Results are compared with specification automatically.', 'A second person reviews the results (Results Review). Dispose samples when retention ends.']],
  ['Reports', 'reports', 'How does report approval work?', ['Create the report on a completed activity, attach the combined PDF/Word or write a summary, then Submit.', 'General → Report Approval Activities: a checker checks, a manager gives final approval or declines with a comment.', 'Approved reports carry a verification QR code.']],
  ['Delivery', 'deliveries', 'How do I deliver reports officially?', ['General → Deliveries → New delivery; add the approved reports.', 'Create receipt PDF, print it, get it signed, scan it into the delivery files, then Approve.']],
  ['Invoicing', 'financial', 'How do I prepare a bill of quantity and record payment?', ['General → Financial Transactions → New bill of quantity for the project; Add activities (completed work only, quantities come from actual work).', 'Finance approves it, optionally issues the tax invoice, then records payments when money arrives. Receivables show overdue balances.']],
  ['Dashboards', 'dashboard', 'Where are the analytics?', ['Dashboards tab: seven views for My Department and for All Departments (quotations, approvals, orders, scheduling & testing, sales, reporting, approval analysis).', 'Change the period at the top; click charts to explore.']],
  ['Shortcuts', 'help', 'Keyboard shortcuts and tips', ['Ctrl/⌘ + K opens the command palette: jump to any page or record.', 'Press / to start searching. The + button creates records quickly. The bell lists what needs your attention.', 'Column filters accept ">100" on number columns. Every grid can be exported to CSV.']],
];
async function help(root) {
  const input = h('input', { class: 'inp', placeholder: 'Ask a question: e.g. "calibration expired", "how do I invoice"…', style: { fontSize: '16px', padding: '12px 14px' } });
  const list = h('div', { class: 'col' });
  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const hits = GUIDES.filter(([t, , qn, steps]) => !q || (t + ' ' + qn + ' ' + steps.join(' ')).toLowerCase().includes(q));
    list.replaceChildren(...(hits.length ? hits.map(([t, route, qn, steps]) => h('details', { class: 'card', style: { padding: '0' } }, h('summary', { style: { cursor: 'pointer', padding: '14px 18px', fontWeight: 600, listStyle: 'none', display: 'flex', alignItems: 'center', gap: '10px' } }, icon('help', 16), qn, h('small', { class: 'muted', style: { marginLeft: 'auto', fontWeight: 500 } }, t)),
      h('div', { style: { padding: '0 18px 16px' } }, h('ol', { style: { margin: '0 0 10px 18px', padding: 0, display: 'grid', gap: '6px' } }, steps.map((s) => h('li', {}, s))), h('a', { class: 'btn sm', href: '#/' + route }, icon('chevr'), 'Take me there')))) : [emptyState('help', 'No guide matches', 'Try different words, or use Deep Search to look for records.')]));
  };
  input.addEventListener('input', draw);
  root.append(pageHead({ title: 'Ask me', sub: 'Step-by-step guides for the workflows in Alpha, based on the training workshop.', actions: [h('a', { class: 'btn primary', href: '/guide/Alpha-LIMS-User-Guide.pdf', target: '_blank', rel: 'noopener', download: 'Alpha-LIMS-User-Guide.pdf' }, icon('download'), 'Download the complete user guide (PDF)'), h('a', { class: 'btn', href: '/guide/Alpha-LIMS-Quick-Start.pdf', target: '_blank', rel: 'noopener' }, icon('report'), 'Quick-start card')] }), card(null, input), h('div', { style: { height: '14px' } }), list);
  draw();
}

// ---------- update / backup / about ----------
async function update(root, args) {
  const isAdmin = state.me.role === 'admin';
  let sys = null;
  if (can('config')) { try { sys = await get('/api/system'); } catch (_) {} }
  const kb = (b) => (b > 1048576 ? num(b / 1048576, 1) + ' MB' : num(b / 1024, 0) + ' KB');
  const up = (s) => (s > 86400 ? Math.floor(s / 86400) + ' d ' : '') + Math.floor((s % 86400) / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min';
  root.append(pageHead({ title: 'Updates, backup & about', sub: 'Version information, release notes and database backups.' }));
  root.append(h('div', { class: 'grid3', style: { marginBottom: '16px' } },
    card('Alpha LIMS', h('div', { class: 'col gap-s' }, h('div', { class: 'row' }, h('div', { class: 'logo' }, 'α'), h('div', {}, h('b', { style: { fontSize: '17px' } }, 'Alpha'), h('div', { class: 'muted' }, 'Laboratory Information Management System'))), kv([['Version', sys ? sys.version : '2.0.0'], ['Server', sys ? 'Node ' + sys.node : ''], ['Uptime', sys ? up(sys.uptime_s) : ''], ['Signed in as', `${state.me.full_name} (${state.me.role_label})`]]))),
    card('Release notes', h('div', { class: 'col' }, (sys ? sys.changelog : [['2.0.0', 'Ribbon navigation, laboratory samples, equipment linkage, dashboards, payments and more.']]).map(([v, t]) => h('div', {}, h('b', {}, 'v' + v), h('div', { class: 'muted' }, t))))),
    card('Standards', h('div', { class: 'col gap-s' }, ['ISO/IEC 17025: calibration traceability, review, NCR/CAPA', 'ASTM / APHA method references in the test library', 'Report verification by QR code', 'Full audit trail of every change'].map((t) => h('div', { class: 'row' }, icon('check', 15), t))))));
  if (!sys) return root.append(alertBox('info', icon('info'), 'System tools (backup, database size) are available to managers and administrators.'));
  root.append(h('div', { class: 'grid2' },
    card('Database & storage', kv([['Database size', kb(sys.db_bytes)], ['Uploaded files', kb(sys.upload_bytes)], ...Object.entries(sys.counts).map(([k, v]) => [k.replace('_', ' '), num(v, 0)])])),
    card('Backups', h('div', { class: 'col' }, h('p', { class: 'muted', style: { margin: 0 } }, 'A backup is a consistent copy of the whole database. Keep copies off this computer.'), isAdmin ? btn('Back up now', 'database', async () => { try { const r = await post('/api/system/backup'); toast('Backup created: ' + r.name); reroute(); } catch (e) { fail(e); } }, 'primary') : null,
      sys.backups.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Backup', 'Size', 'When', ''].map((x) => h('th', {}, x)))), h('tbody', {}, sys.backups.map((b) => h('tr', {}, h('td', { class: 'mono' }, b.name), h('td', {}, kb(b.bytes)), h('td', {}, ago(b.at)), h('td', {}, isAdmin ? h('a', { class: 'btn sm ghost', href: '/api/system/backups/' + encodeURIComponent(b.name) }, icon('download')) : null))))) : h('div', { class: 'muted' }, 'No backups yet.')))));
}
