// Approval inboxes: "Quotation approval activities" and "Report approval activities" from the tutorial.
import { h, icon, get, chip, money, fdate, qs } from '../util.js';
import { grid } from '../grid.js';
import { state, can, reroute } from '../state.js';
import { pageHead, btn } from '../ui.js';
import { quoteAction } from './quotations.js';
import { reportAction } from './reports.js';
import { reportInbox } from './report-approvals.js';

export const pages = { 'quote-approvals': (root) => inbox(root, 'quote'), 'report-approvals': (root) => reportInbox(root) };
export default (root, args) => (args.name === 'report-approvals' ? reportInbox(root) : inbox(root, 'quote'));

async function inbox(root, kind) {
  const isQ = kind === 'quote';
  const url = isQ ? '/api/quotations' : '/api/reports';
  const checkStatus = isQ ? 'checking' : 'submitted', approveStatus = isQ ? 'approval' : 'checked';
  const tabs = [['action', 'Action required', null], ['check', 'Checking required', checkStatus], ['approve', 'Approval required', approveStatus], ['declined', 'Declined', 'declined'], ['all', 'All pending', `${checkStatus},${approveStatus}`]];
  let cur = 'action';
  const load = (t) => {
    const s = t === 'action' ? [can(isQ ? 'check_quote' : 'check_report') ? checkStatus : null, can(isQ ? 'approve_quote' : 'approve_report') ? approveStatus : null].filter(Boolean).join(',') || `${checkStatus},${approveStatus}` : tabs.find((x) => x[0] === t)[2];
    return get(url + qs({ status: s }));
  };
  const reload = async () => { g.setRows(await load(cur)); counts(); };
  const rowActions = (r) => {
    const isCheck = r.status === checkStatus, isAppr = r.status === approveStatus;
    const doA = (a) => (isQ ? quoteAction(r, a, reload) : reportAction(r, a, reload));
    const canCheck = can(isQ ? 'check_quote' : 'check_report'), canAppr = can(isQ ? 'approve_quote' : 'approve_report');
    return h('div', { class: 'row gap-s nowrap' },
      h('a', { class: 'btn sm', href: `/print/${isQ ? 'quotation' : 'report'}/${r.id}`, target: '_blank', rel: 'noopener', title: 'Open the document (PDF view)' }, icon('file'), 'PDF'),
      isCheck && canCheck ? btn('Check', 'check', () => doA('check'), 'sm green') : null, isAppr && canAppr ? btn('Approve', 'check', () => doA('approve'), 'sm green') : null,
      (isCheck && canCheck) || (isAppr && canAppr) ? btn('Decline', 'x', () => doA('decline'), 'sm danger') : null);
  };
  const cols = isQ ? [
    { key: 'number', label: 'Quotation', cls: 'mono', render: (r) => h('b', {}, `${r.number} r${r.rev}`) }, { key: 'status', label: 'Status', chip: 'quote' }, { key: 'quote_date', label: 'Date', type: 'date' },
    { key: 'subject', label: 'Subject', w: 200 }, { key: 'project_name', label: 'Project', w: 220 }, { key: 'customer_name', label: 'Customer', w: 170 }, { key: 'total', label: 'Total', type: 'money' },
    { key: 'created_by', label: 'Created by' }, { key: 'submitted_by', label: 'Submitted by' }, { key: 'checked_by', label: 'Checked by' },
  ] : [
    { key: 'number', label: 'Report', cls: 'mono', render: (r) => h('b', {}, r.number) }, { key: 'status', label: 'Status', chip: 'report' }, { key: 'report_date', label: 'Report date', type: 'date' },
    { key: 'title', label: 'Title', w: 260 }, { key: 'project_name', label: 'Project', w: 200 }, { key: 'customer_name', label: 'Customer', w: 170 }, { key: 'created_by', label: 'Created by' }, { key: 'submitted_by', label: 'Submitted by' }, { key: 'checked_by', label: 'Checked by' },
  ];
  const g = grid({
    rows: await load(cur), exportName: isQ ? 'quotation-approvals' : 'report-approvals', onOpen: (r) => (location.hash = `#/${isQ ? 'quotations' : 'reports'}/${r.id}`),
    columns: [...cols, { key: 'x', label: 'Actions', nofilter: true, noexport: true, render: rowActions }], empty: 'Nothing waiting. All caught up.',
  });
  g.reload = reload;
  const tabBar = h('div', { class: 'tabs' }), cnt = {};
  const counts = async () => {
    const [a, b] = await Promise.all([get(url + qs({ status: checkStatus })), get(url + qs({ status: approveStatus }))]);
    cnt.check = a.length; cnt.approve = b.length; cnt.all = a.length + b.length;
    tabBar.querySelectorAll('[data-t]').forEach((el) => { const n = cnt[el.dataset.t]; el.querySelector('.cnt')?.remove(); if (n != null) el.append(h('span', { class: 'cnt' }, n)); });
  };
  for (const [k, label] of tabs) tabBar.append(h('button', { 'data-t': k, class: k === cur ? 'on' : '', onclick: async (e) => { cur = k; tabBar.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); g.setRows(await load(k)); } }, label));
  root.append(pageHead({ title: isQ ? 'Quotation approval activities' : 'Report approval activities', sub: isQ ? 'Check, approve or decline quotations. Decline with a comment and the author gets it back to fix.' : 'Technical check, then final approval. Approved reports get your name, date and a verification QR code.' }), tabBar, g.el);
  counts();
}
