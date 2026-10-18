// Quotation Approval Activities: the queue of quotations waiting to be checked or approved, with the document viewer.
import { h, icon, get, post, toast, fail, money, fdate, fdt, modal, qs, askText } from '../util.js';
import { grid } from '../grid.js';
import { can } from '../state.js';
import { pageHead, btn } from '../ui.js';
import { statusCell, quoteAction, askOptional } from './quotations.js';

const ACTION = { checking: 'Checking Required', approval: 'Approval Required', declined: 'Declined', approved: 'Approved', confirmed: 'Approved', part_confirmed: 'Approved' };
const SCOPES = [['pending', 'Pending', 'checking,approval'], ['declined', 'Declined', 'declined'], ['approved', 'Approved (recent)', 'approved,confirmed,part_confirmed'], ['all', 'All', '']];
const GROUPS = [['', 'No grouping'], ['project_department', 'Department'], ['customer_name', 'Customer'], ['project_name', 'Project'], ['created_by', 'Created by'], ['action', 'Action required']];

export default async function render(root) {
  const st = { scope: 'pending', action: '', group: '' };
  const canCheck = can('check_quote'), canAppr = can('approve_quote');
  const load = async () => {
    const s = SCOPES.find((x) => x[0] === st.scope)[2];
    let rows = await get('/api/quotations' + qs({ status: s }));
    if (st.scope === 'approved') rows = rows.filter((r) => r.approved_at && r.approved_at >= new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)).sort((a, b) => String(b.approved_at).localeCompare(String(a.approved_at)));
    rows = rows.map((r) => ({ ...r, action: ACTION[r.status] || '' }));
    return st.action ? rows.filter((r) => r.action === st.action) : rows;
  };
  const reload = async () => { await draw(); counts(); };

  // ----- document viewer with the approval buttons -----
  function openViewer(r) {
    const can1 = r.status === 'checking' && canCheck, can2 = r.status === 'approval' && canAppr;
    const frame = h('iframe', { src: `/print/quotation/${r.id}`, style: { width: '100%', height: '62vh', border: '1px solid var(--line)', borderRadius: '10px', background: '#fff' } });
    const info = h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px' } }, statusCell(r.status), h('b', {}, `${r.number} Rev ${r.rev}`), h('span', { class: 'muted' }, `${r.project_name} · ${r.customer_name}`), h('span', { class: 'grow' }),
      h('span', { class: 'muted' }, `Created by ${r.created_by || '—'}${r.checked_by ? ' · checked by ' + r.checked_by : ''}${r.approved_by ? ' · approved by ' + r.approved_by : ''}`));
    const done = (mm) => () => { mm.close(); reload(); };
    const mm = modal({
      title: `Document: ${r.quote_file || r.number}`, size: 'xl',
      body: h('div', {}, info, r.status === 'declined' ? h('div', { class: 'alert err', style: { marginBottom: '10px' } }, h('b', {}, `Declined by ${r.declined_by}: `), r.decline_reason) : null, frame),
      buttons: [
        { label: 'Close', onClick: () => {} },
        { label: 'Open in new tab', closes: false, onClick: () => { window.open(`/print/quotation/${r.id}`, '_blank', 'noopener'); return false; } },
        ...(r.quote_file ? [{ label: 'Download document', closes: false, onClick: () => { window.open(`/api/x/quotations/${r.id}/document`, '_blank', 'noopener'); return false; } }] : []),
        ...(can1 ? [{ label: 'Decline approval', cls: 'danger', closes: false, onClick: async () => { await quoteAction(r, 'decline', done(mm)); return false; } }, { label: 'Check document', cls: 'green', closes: false, onClick: async () => { await quoteAction(r, 'check', done(mm)); return false; } }] : []),
        ...(can2 ? [{ label: 'Decline approval', cls: 'danger', closes: false, onClick: async () => { await quoteAction(r, 'decline', done(mm)); return false; } }, { label: 'Approve document', cls: 'green', closes: false, onClick: async () => { await quoteAction(r, 'approve', done(mm)); return false; } }] : []),
        ...(r.status === 'declined' && can('write') ? [{ label: 'Remove document & recreate', cls: 'primary', closes: false, onClick: async () => { await quoteAction(r, 'remove-document', done(mm)); return false; } }] : []),
      ],
    });
  }

  const cols = [
    { key: 'status', label: 'Status', chip: 'quote', render: (r) => statusCell(r.status, false), w: 60, id: 's' },
    { key: 'x', label: 'Open', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, h('button', { class: 'btn sm', type: 'button', title: 'Open the document to check, approve or decline', onclick: (e) => { e.stopPropagation(); openViewer(r); } }, icon('file'), 'Open'),
      r.status === 'checking' && canCheck ? h('button', { class: 'btn sm green', type: 'button', onclick: (e) => { e.stopPropagation(); quoteAction(r, 'check', reload); } }, 'Check') : null, r.status === 'approval' && canAppr ? h('button', { class: 'btn sm green', type: 'button', onclick: (e) => { e.stopPropagation(); quoteAction(r, 'approve', reload); } }, 'Approve') : null,
      (r.status === 'checking' && canCheck) || (r.status === 'approval' && canAppr) ? h('button', { class: 'btn sm danger', type: 'button', onclick: (e) => { e.stopPropagation(); quoteAction(r, 'decline', reload); } }, 'Decline') : null) },
    { key: 'project_department', label: 'Department' }, { key: 'action', label: 'Action required', render: (r) => (r.action ? h('span', { class: 'chip ' + (r.status === 'checking' ? 'red' : r.status === 'approval' ? 'orange' : r.status === 'declined' ? 'gray' : 'green') }, r.action) : '') },
    { key: 'number', label: 'Quote no.', cls: 'mono', render: (r) => h('b', {}, `${r.number} r${r.rev}`) }, { key: 'quote_date', label: 'Quote date', type: 'date' }, { key: 'subject', label: 'Subject', w: 200 }, { key: 'discount_pct', label: 'Discount %', type: 'num' },
    { key: 'project_code', label: 'Project', cls: 'mono' }, { key: 'project_name', label: 'Project name', w: 200 }, { key: 'customer_name', label: 'Customer name', w: 170 }, { key: 'total', label: 'Grand total', type: 'money' }, { key: 'currency', label: 'Cur.' },
    { key: 'created_by', label: 'Created by' }, { key: 'checked_by', label: 'Checked by' }, { key: 'checked_at', label: 'Date checked', value: (r) => fdt(r.checked_at) }, { key: 'approved_by', label: 'Approved by' }, { key: 'approved_at', label: 'Date approved', value: (r) => fdt(r.approved_at) },
    { key: 'created_at', label: 'Date created', value: (r) => fdt(r.created_at) }, { key: 'decline_reason', label: 'Decline message', w: 220 },
  ];
  const host = h('div');
  let g;
  async function draw() {
    const rows = await load();
    host.replaceChildren();
    const mkGrid = (rs, title) => {
      const gg = grid({ rows: rs, exportName: 'quotation-approvals', columns: cols, onOpen: (r) => openViewer(r), empty: 'Nothing waiting. All caught up.', pageSize: 50 });
      gg.reload = reload;
      return title ? h('div', { style: { marginBottom: '16px' } }, h('h4', { style: { margin: '0 0 6px' } }, `${title} · ${rs.length}`), gg.el) : gg.el;
    };
    if (!st.group) { g = grid({ rows, exportName: 'quotation-approvals', columns: cols, onOpen: (r) => openViewer(r), empty: 'Nothing waiting. All caught up.', pageSize: 50 }); g.reload = reload; host.append(g.el); return; }
    const by = new Map();
    for (const r of rows) { const k = r[st.group] || '—'; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    for (const [k, rs] of by) host.append(mkGrid(rs, k));
    if (!by.size) host.append(mkGrid([], null));
  }

  // ----- header, filters, tabs -----
  const tabBar = h('div', { class: 'tabs' });
  const counts = async () => {
    const [a, b] = await Promise.all([get('/api/quotations?status=checking'), get('/api/quotations?status=approval')]);
    tabBar.querySelectorAll('[data-t="pending"]').forEach((el) => { el.querySelector('.cnt')?.remove(); el.append(h('span', { class: 'cnt' }, a.length + b.length)); });
    chipBar.querySelector('[data-c="Checking Required"]').dataset.n = a.length; chipBar.querySelector('[data-c="Approval Required"]').dataset.n = b.length;
    chipBar.querySelectorAll('button[data-c]').forEach((bt) => { const n = bt.dataset.n; bt.querySelector('.cnt')?.remove(); if (n != null) bt.append(h('span', { class: 'cnt' }, n)); });
  };
  for (const [k, label] of SCOPES) tabBar.append(h('button', { 'data-t': k, class: k === st.scope ? 'on' : '', onclick: async (e) => { st.scope = k; tabBar.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); chipBar.style.display = k === 'pending' ? '' : 'none'; if (k !== 'pending') st.action = ''; syncChips(); await draw(); } }, label));
  const chipBar = h('div', { class: 'pill-nav', style: { marginBottom: '10px', alignItems: 'center' } }, h('span', { class: 'muted', style: { alignSelf: 'center' } }, 'Action required ='),
    ...[['', 'All'], ['Checking Required', 'Checking Required'], ['Approval Required', 'Approval Required']].map(([v, l]) => h('button', { 'data-c': v || 'All', class: v === st.action ? 'on' : '', onclick: async () => { st.action = v; syncChips(); await draw(); } }, l)));
  const syncChips = () => chipBar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.c === 'All' ? '' : b.dataset.c) === st.action));
  const groupSel = h('select', { class: 'inp sm' }, GROUPS.map(([v, l]) => h('option', { value: v }, l)));
  groupSel.onchange = async () => { st.group = groupSel.value; await draw(); };
  root.append(pageHead({ title: 'Quotation approval activities', sub: 'Open a document to read it, then check, approve or decline it. A decline needs a comment: the author removes the document, corrects the quotation and submits it again.' }),
    !canCheck && !canAppr ? h('div', { class: 'alert info', style: { marginBottom: '10px' } }, 'You can view this queue, but your role has no checking or approval authority.') : null,
    tabBar, h('div', { class: 'row wrap gap-s', style: { marginBottom: '10px', alignItems: 'center' } }, chipBar, h('span', { class: 'grow' }), h('label', { class: 'qx-f' }, h('span', {}, 'Group by'), groupSel)), host);
  await draw();
  counts();
}
