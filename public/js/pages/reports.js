import { h, icon, get, post, put, del, toast, fail, confirmBox, askText, chip, money, num, fdate, fdt, today, qs, modal } from '../util.js';
import { grid } from '../grid.js';
import { modalForm } from '../form.js';
import { state, can, reroute } from '../state.js';
import { pageHead, btn, kv, card, filesBtn, link, timeline, printBtn, alertBox } from '../ui.js';
import { openDocViewer, repChip, passChip, repLabel } from './docviewer.js';

export async function reportAction(r, action, after) {
  try {
    if (action === 'decline') {
      const reason = await askText('Decline report', 'What must be corrected? (the author will see this)', { okLabel: 'Decline', placeholder: 'e.g. Add depth-to-bedrock table' });
      if (!reason) return;
      await post(`/api/reports/${r.id}/action/decline`, { reason }); toast('Report declined and returned to the author');
    } else {
      const t = { submit: ['Submit report', 'Submit this report for checking? It will be locked until checked and approved.', 'Submit'], check: ['Check report', 'Mark this report as technically checked?', 'Check'], approve: ['Approve report', 'Give final approval? The report will be stamped with your name and a verification QR code.', 'Approve'], reopen: ['Reopen report', 'Reopen this report for editing?', 'Reopen'], unapprove: ['Cancel approval', 'Cancel the approval and return the report to draft?', 'Cancel approval'] }[action];
      if (!(await confirmBox(t[0], t[1], { okLabel: t[2] }))) return;
      await post(`/api/reports/${r.id}/action/${action}`);
      toast({ submit: 'Submitted for checking', check: 'Checked: awaiting final approval', approve: 'Report approved', reopen: 'Report reopened', unapprove: 'Approval cancelled' }[action]);
    }
    after && after();
  } catch (e) { fail(e); }
}

export default async function render(root, args) {
  if (args.segs[0]) return detail(root, Number(args.segs[0]));
  const st = { status: args.query.status || '' };
  const load = () => get('/api/reports-ext' + qs({ status: st.status }));
  const g = grid({
    rows: await load(), exportName: 'reports', onOpen: (r) => openDocViewer(r.id, { onChange: () => g.reload() }), printTitle: 'Reports register',
    columns: [
      { key: 'number', label: 'Report no.', cls: 'mono', w: 120, render: (r) => h('b', {}, r.number) }, { key: 'status_label', label: 'Report status', render: (r) => repChip(r), value: (r) => r.status_label }, { key: 'report_date', label: 'Date reported', type: 'date' },
      { key: 'pass_fail', label: 'Pass/Fail', render: (r) => passChip(r.pass_fail) || '' }, { key: 'title', label: 'Title', w: 260 }, { key: 'order_number', label: 'Order', cls: 'mono', render: (r) => h('a', { href: '#/orders/' + r.order_id }, r.order_number) },
      { key: 'order_date', label: 'Order date', type: 'date' }, { key: 'rfi_wir', label: 'RFI/WIR' }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'customer_name', label: 'Client', w: 170 },
      { key: 'item_description', label: 'Service / test', w: 220 }, { key: 'service_method', label: 'Method', value: (r) => r.service_method || r.service_group }, { key: 'actual_qty', label: 'Qty', type: 'num' },
      { key: 'created_by', label: 'Created by' }, { key: 'created_at', label: 'Created', type: 'date' }, { key: 'checked_by', label: 'Checked by' }, { key: 'checked_at', label: 'Checked', type: 'date' },
      { key: 'approved_by', label: 'Approved by' }, { key: 'approved_at', label: 'Approved', type: 'date' }, { key: 'delivered', label: 'Delivered', type: 'bool' }, { key: 'file_count', label: 'Files', type: 'num' },
      { key: 'x', label: '', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' }, btn('View', 'eye', () => openDocViewer(r.id, { onChange: () => g.reload() }), 'sm'), h('a', { class: 'btn sm ghost', href: '#/reports/' + r.id, title: 'Open the report page' }, icon('chevr'))) },
    ],
  });
  g.reload = async () => g.setRows(await load());
  const pills = [['', 'All'], ['created', 'Draft'], ['submitted', 'Checking required'], ['checked', 'Approval required'], ['approved', 'Approved'], ['declined', 'Declined']];
  const nav = h('div', { class: 'pill-nav', style: { marginBottom: '12px' } }, pills.map(([v, l]) => h('button', { class: v === st.status ? 'on' : '', onclick: async (e) => { st.status = v; nav.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); g.setRows(await load()); } }, l)));
  root.append(pageHead({ title: 'Reports', sub: 'One report per performed activity. Click a row to open it in the document viewer; reports are created from the order page (service line > Actions > Create report).' }), nav, g.el);
}

async function detail(root, id) {
  const r = await get(`/api/reports/${id}/viewer`);
  const files = r.files;
  const reload = () => reroute();
  const st = r.status;
  const act = [];
  if (['created', 'declined'].includes(st) && can('write')) act.push(btn('Edit details', 'edit', () => modalForm({ title: `Edit ${r.number}`, size: 'wide', values: r, fields: [{ key: 'title', label: 'Title', span: 4, required: true }, { key: 'report_date', label: 'Report date', type: 'date', required: true }, { key: 'summary', label: 'Summary of findings', type: 'textarea', span: 6, rows: 7 }], onSubmit: async (v) => { await put('/api/reports/' + id, v); toast('Saved'); reload(); } })));
  if (st === 'created' && can('write')) act.push(btn('Submit for approval', 'send', () => reportAction(r, 'submit', reload), 'orange'));
  if (st === 'declined' && can('write')) act.push(btn('Reopen for editing', 'undo', () => reportAction(r, 'reopen', reload), 'primary'));
  if (st === 'submitted' && can('check_report')) act.push(btn('Check', 'check', () => reportAction(r, 'check', reload), 'green'), btn('Decline', 'x', () => reportAction(r, 'decline', reload), 'danger'));
  if (st === 'checked' && can('approve_report')) act.push(btn('Approve', 'check', () => reportAction(r, 'approve', reload), 'green'), btn('Decline', 'x', () => reportAction(r, 'decline', reload), 'danger'));
  if (st === 'approved' && !r.delivered && can('approve_report')) act.push(btn('Cancel approval', 'undo', () => reportAction(r, 'unapprove', reload), 'ghost'));
  if (['created', 'declined'].includes(st) && can('delete')) act.push(btn('Delete', 'trash', async () => { if (await confirmBox('Delete report', `Delete ${r.number}? The activity stays completed and you can create a new report.`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/reports/' + id); toast('Report deleted'); location.hash = '#/orders/' + r.order_id; } catch (e) { fail(e); } } }, 'danger'));
  act.unshift(btn('Open in document viewer', 'eye', () => openDocViewer(id, { onChange: reload }), 'primary'));
  act.push(printBtn('report', id, 'Report view / PDF'), filesBtn('report', id, r.number, 'Attach report files', reload));
  root.append(pageHead({ crumbs: [{ label: 'Reports', href: '#/reports' }, { label: r.number }], title: r.number, chips: [repChip(r), passChip(r.pass_fail), r.delivered ? h('span', { class: 'chip blue' }, 'Delivered') : null], sub: h('span', {}, r.title, ' · ', link('#/orders/' + r.order_id, r.order_number), ' · ', r.customer_name), actions: act }));
  if (st === 'declined') root.append(alertBox('err', h('div', {}, h('b', {}, `Declined by ${r.declined_by}: `), r.decline_reason)));
  if (st === 'created') root.append(alertBox('warn', icon('clipx'), h('div', {}, h('b', {}, 'Draft. '), 'Attach the combined report (PDF/Word/Excel) using "Attach report files", or write a summary, then submit it for approval. Leave 3–4 cm at the bottom of the last page for the approval stamp.')));
  root.append(h('div', { class: 'split' },
    h('div', { class: 'col', style: { gap: '16px' } },
      card('Summary of findings', h('div', { style: { whiteSpace: 'pre-wrap' } }, r.summary || h('span', { class: 'muted' }, 'No summary written. The detailed report is in the attached files.'))),
      card(`Attached files (${files.length})`, files.length ? h('div', { class: 'col gap-s' }, files.map((f) => h('div', { class: 'row' }, icon('file', 16), h('a', { href: '/files/' + f.id, target: '_blank', rel: 'noopener' }, f.name), h('span', { class: 'muted' }, fdt(f.uploaded_at)), f.locked_by ? h('span', { class: 'chip orange' }, 'checked out') : null))) : h('div', { class: 'muted' }, 'Nothing attached yet.')),
    ),
    h('div', { class: 'col', style: { gap: '16px' } },
      card('Approval progress', timeline([
        { label: 'Created', who: r.created_by, when: r.created_at, state: 'done' },
        { label: 'Submitted', who: r.submitted_by, when: r.submitted_at, state: r.submitted_at ? 'done' : st === 'created' ? 'cur' : '' },
        { label: 'Checked', who: r.checked_by, when: r.checked_at, state: r.checked_at ? 'done' : st === 'submitted' ? 'cur' : st === 'declined' && !r.checked_at ? 'bad' : '', note: st === 'declined' && !r.checked_at ? r.decline_reason : null },
        { label: 'Final approval', who: r.approved_by, when: r.approved_at, state: r.approved_at ? 'done' : st === 'checked' ? 'cur' : st === 'declined' && r.checked_at ? 'bad' : '', note: st === 'declined' && r.checked_at ? r.decline_reason : null },
      ])),
      card('Details', kv([['Report no.', r.number], ['Status', repLabel(r)], ['Result', r.pass_fail], ['RFI / WIR', r.rfi_wir], ['Report date', fdate(r.report_date)], ['Project', link('#/projects/' + r.project_id, r.project_name)], ['Service', r.item_description], ['Method', r.service_group], ['Quantity', `${num(r.actual_qty)} ${r.unit || ''}`]])),
      card('History', r.events.length ? h('div', { class: 'col gap-s' }, r.events.slice().reverse().map((e) => h('div', {}, h('b', {}, e.action), ' · ', e.full_name || e.username, h('small', { class: 'muted' }, ' ' + fdt(e.at)), e.note ? h('div', { class: 'muted' }, e.note) : null))) : h('div', { class: 'muted' }, 'No history recorded.')),
      st === 'approved' ? card('Verification', h('div', {}, h('p', { style: { margin: '0 0 8px' } }, 'Anyone scanning the QR code on the report sees that it is authentic:'), h('a', { href: `/verify/${r.token}`, target: '_blank', rel: 'noopener' }, `${location.origin}/verify/${r.token}`))) : null)));
}
