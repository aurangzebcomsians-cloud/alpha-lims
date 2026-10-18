// General > Report Approval Activities: the queue of reports waiting for checking / final approval.
import { h, icon, get, post, toast, fail, askText, confirmBox, fdate, qs, modal } from '../util.js';
import { grid } from '../grid.js';
import { can } from '../state.js';
import { pageHead, btn, alertBox } from '../ui.js';
import { openDocViewer, repChip, passChip, doReportAction } from './docviewer.js';

const FILTERS = [['pending', 'All pending', 'submitted,checked'], ['check', 'Checking Required', 'submitted'], ['approve', 'Approval Required', 'checked'], ['declined', 'Declined', 'declined'], ['approved', 'Approved', 'approved'], ['all', 'All reports', 'created,submitted,checked,approved,declined']];

export async function reportInbox(root) {
  let cur = can('check_report') && !can('approve_report') ? 'check' : can('approve_report') && !can('check_report') ? 'approve' : 'pending';
  let dept = '';
  const load = () => get('/api/report-approvals' + qs({ status: FILTERS.find((f) => f[0] === cur)[2] }));
  let all = await load();
  const reload = async () => { all = await load(); apply(); counts(); };
  const apply = () => g.setRows(dept ? all.filter((r) => r.department === dept) : all);
  const viewer = (r) => openDocViewer(r.id, { onChange: reload });
  const isCheck = (r) => r.status === 'submitted', isAppr = (r) => r.status === 'checked';
  const canAct = (r) => (isCheck(r) && can('check_report')) || (isAppr(r) && can('approve_report'));
  const g = grid({
    rows: all, selectable: true, pageSize: 50, exportName: 'report-approvals', printTitle: 'Report approval activities', empty: 'Nothing waiting. All caught up.', onOpen: viewer,
    onSelect: (s) => { for (const [k, b] of Object.entries(bulk)) { const n = s.filter((r) => (k === 'check' ? isCheck(r) && can('check_report') : k === 'approve' ? isAppr(r) && can('approve_report') : canAct(r))).length; b.disabled = !n; b.lastChild.textContent = ` ${b.dataset.label}${n ? ' (' + n + ')' : ''}`; } },
    columns: [
      { key: 'status_label', label: 'Report status', render: (r) => repChip(r), value: (r) => r.status_label },
      { key: 'department', label: 'Department' },
      { key: 'action_required', label: 'Action required', render: (r) => (r.action_required ? h('span', { class: 'chip ' + (isCheck(r) ? 'orange' : isAppr(r) ? 'purple' : 'red') }, r.action_required) : '') },
      { key: 'order_number', label: 'Order #', cls: 'mono', render: (r) => h('a', { href: '#/orders/' + r.order_id, class: 'c1-redlink' }, r.order_number) }, { key: 'order_date', label: 'Order date', type: 'date' },
      { key: 'sample_codes', label: 'Sample #', value: (r) => r.sample_codes || '' }, { key: 'age_days', label: 'R. age (d)', type: 'num', value: (r) => (['submitted', 'checked'].includes(r.status) ? r.age_days : '') },
      { key: 'number', label: 'Report #', cls: 'mono', render: (r) => h('a', { href: '#', class: 'c1-bluelink', onclick: (e) => { e.preventDefault(); viewer(r); } }, r.number) },
      { key: 'pass_fail', label: 'Pass/Fail', render: (r) => passChip(r.pass_fail) || '' }, { key: 'rfi_wir', label: 'RFI/WIR' }, { key: 'customer_name', label: 'Client name', w: 170 }, { key: 'project_name', label: 'Project name', w: 190 },
      { key: 'item_description', label: 'Service / test description', w: 240 }, { key: 'service_method', label: 'Method', value: (r) => r.service_method || r.service_group },
      { key: 'created_at', label: 'Date created', type: 'date' }, { key: 'created_by', label: 'Created by' }, { key: 'checked_at', label: 'Date checked', type: 'date' }, { key: 'checked_by', label: 'Checked by' }, { key: 'approved_at', label: 'Date approved', type: 'date' }, { key: 'approved_by', label: 'Approved by' },
      { key: 'x', label: 'Actions', nofilter: true, noexport: true, render: (r) => h('div', { class: 'row gap-s nowrap' },
        btn('Open', 'eye', () => viewer(r), 'sm', { title: 'Open in the document viewer' }),
        isCheck(r) && can('check_report') ? btn('Check', 'check', () => doReportAction(r, 'check', reload), 'sm green') : null, isAppr(r) && can('approve_report') ? btn('Approve', 'check', () => doReportAction(r, 'approve', reload), 'sm green') : null,
        canAct(r) ? btn('Decline', 'x', () => doReportAction(r, 'decline', reload), 'sm danger') : null) },
    ],
  });
  g.reload = reload;

  const runBulk = async (action) => {
    const sel = g.selected().filter((r) => (action === 'check' ? isCheck(r) && can('check_report') : action === 'approve' ? isAppr(r) && can('approve_report') : canAct(r)));
    if (!sel.length) return;
    let reason;
    if (action === 'decline') { reason = await askText('Decline selected reports', `Comment for the ${sel.length} author(s): what must be corrected?`, { okLabel: 'Decline all' }); if (!reason) return; }
    else if (!(await confirmBox(action === 'check' ? 'Check selected reports' : 'Approve selected reports', `${action === 'check' ? 'Mark' : 'Give final approval to'} ${sel.length} report(s) ${action === 'check' ? 'as checked' : '(each is stamped with your name, the date and a QR code)'}?`, { okLabel: action === 'check' ? 'Check all' : 'Approve all' }))) return;
    try {
      const r = await post('/api/reports/bulk', { ids: sel.map((x) => x.id), action, reason });
      toast(`${r.done} report(s) ${action === 'check' ? 'checked' : action === 'approve' ? 'approved' : 'declined'}${r.failed ? `, ${r.failed} could not be processed` : ''}`, r.failed ? 'err' : 'ok');
      if (r.failed) modal({ title: 'Some reports were skipped', body: h('ul', {}, r.results.filter((x) => !x.ok).map((x) => h('li', {}, `${(all.find((a) => a.id === x.id) || {}).number || x.id}: ${x.error}`))), buttons: [{ label: 'Close', onClick: () => {} }] });
      g.clearSelection(); reload();
    } catch (e) { fail(e); }
  };
  const bulk = {
    check: btn('Check selected', 'check', () => runBulk('check'), 'sm green', { disabled: true, 'data-label': 'Check selected' }),
    approve: btn('Approve selected', 'check', () => runBulk('approve'), 'sm green', { disabled: true, 'data-label': 'Approve selected' }),
    decline: btn('Decline selected', 'x', () => runBulk('decline'), 'sm danger', { disabled: true, 'data-label': 'Decline selected' }),
  };
  g.el.querySelector('.dg-bar').prepend(...Object.values(bulk));

  // filter chips (Action Required) + department
  const tabBar = h('div', { class: 'tabs' }), cnt = {};
  const counts = async () => {
    const [a, b] = await Promise.all([get('/api/report-approvals?status=submitted'), get('/api/report-approvals?status=checked')]);
    cnt.check = a.length; cnt.approve = b.length; cnt.pending = a.length + b.length;
    tabBar.querySelectorAll('[data-t]').forEach((el) => { el.querySelector('.cnt')?.remove(); if (cnt[el.dataset.t] != null) el.append(h('span', { class: 'cnt' }, cnt[el.dataset.t])); });
  };
  for (const [k, label] of FILTERS) tabBar.append(h('button', { 'data-t': k, class: k === cur ? 'on' : '', onclick: async (e) => { cur = k; tabBar.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); all = await load(); apply(); chipRow(); } }, label));
  const depts = [...new Set(all.map((r) => r.department).filter(Boolean))];
  const deptSel = h('select', { class: 'inp sm', 'aria-label': 'Department', onchange: (e) => { dept = e.target.value; apply(); chipRow(); } }, h('option', { value: '' }, 'All departments'), ...depts.map((d) => h('option', { value: d }, d)));
  const chipBox = h('div', { class: 'c1-chips' });
  const chipRow = () => chipBox.replaceChildren(h('span', { class: 'muted' }, 'Filter:'), h('span', { class: 'c1-fchip' }, `Action Required = ${FILTERS.find((f) => f[0] === cur)[1]}`), dept ? h('span', { class: 'c1-fchip' }, `Department = ${dept}`, h('button', { 'aria-label': 'Remove', onclick: () => { dept = ''; deptSel.value = ''; apply(); chipRow(); } }, '×')) : null);
  chipRow();
  root.append(pageHead({ title: 'Report approval activities', sub: 'Step 1: technical check. Step 2: final approval. Open a report to read it in the viewer, then check, approve or decline it with a comment. Approved reports get the checker, approver, date and a verification QR code.', actions: [deptSel] }),
    !can('check_report') && !can('approve_report') ? alertBox('info', icon('info'), 'You can follow the queue, but your role has neither the checking nor the approval privilege.') : null, tabBar, chipBox, g.el);
  counts();
}
