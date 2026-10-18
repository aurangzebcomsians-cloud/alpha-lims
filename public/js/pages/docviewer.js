// Built-in document viewer for reports: preview + Check / Approve / Decline / Remove / Download / Print, notes, history and page info.
import { h, icon, get, post, del, toast, fail, confirmBox, askText, modal, fdate, fdt, num } from '../util.js';
import { can } from '../state.js';
import { btn, timeline, commentsPanel, alertBox } from '../ui.js';
import { openFiles } from '../files.js';

export const LABEL_TONE = { 'ORIGINAL CREATED': 'gray', 'PDF CREATED': 'blue', 'PDF SUBMITTED': 'orange', 'PDF CHECKED': 'purple', 'PDF APPROVED': 'green', 'PDF DECLINED': 'red' };
const FALLBACK = { created: 'ORIGINAL CREATED', submitted: 'PDF SUBMITTED', checked: 'PDF CHECKED', approved: 'PDF APPROVED', declined: 'PDF DECLINED' };
export const repLabel = (r) => r.status_label || r.report_label || FALLBACK[r.status || r.report_status] || '';
export const repChip = (r) => { const l = typeof r === 'string' ? r : repLabel(r); return l ? h('span', { class: 'chip ' + (LABEL_TONE[l] || 'gray') }, l) : null; };
export const passChip = (v) => (v ? h('span', { class: 'chip ' + (v === 'Pass' ? 'green' : v === 'Fail' ? 'red' : 'gray') }, v) : null);

// small dropdown menu anchored under (or above) a button; items: [{label, icon, onClick, disabled, sep}]
export function popMenu(anchor, items, { up = false } = {}) {
  document.querySelectorAll('.c1-menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const m = h('div', { class: 'c1-menu', role: 'menu' }, items.map((it) => (it.sep ? h('hr') : h('button', { type: 'button', disabled: !!it.disabled, title: it.title || null, onclick: () => { m.remove(); it.onClick && it.onClick(); } }, it.icon ? icon(it.icon) : null, it.label))));
  document.body.append(m);
  const mh = m.offsetHeight, mw = m.offsetWidth;
  m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - mw - 8)) + 'px';
  m.style.top = (up || r.bottom + mh > window.innerHeight - 8 ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
  const off = (e) => { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', off, true); } };
  setTimeout(() => document.addEventListener('mousedown', off, true), 0);
  return m;
}

// run a workflow action with the right confirmation / comment dialog; `v` = viewer data or any row with {id, status, ...}
export async function doReportAction(v, action, after) {
  try {
    if (action === 'decline') {
      const reason = await askText('Decline report', `What must be corrected in ${v.number}? The author sees this comment.`, { okLabel: 'Decline', placeholder: 'e.g. Section 3 is missing the interpreted depth to bedrock' });
      if (!reason) return false;
      const isPdf = v.primary ? v.primary.kind === 'pdf' : /^PDF/.test(repLabel(v)) && v.file_count > 0;
      await post(`/api/reports/${v.id}/action/decline`, { reason, auto_reopen: !isPdf });
      toast(isPdf ? 'Declined. Delete the report and create it again with the corrected file.' : 'Declined: the report is back in draft (ORIGINAL CREATED) for the author to edit');
    } else {
      const t = { submit: ['Submit for approval', 'Submit this report for checking? It is locked until it has been checked and approved.', 'Submit'], check: ['Check document', 'Confirm that you have technically checked this report?', 'Check'], approve: ['Approve document', 'Give final approval? The report is stamped with the checker, your name, the date and a verification QR code.', 'Approve'],
        reopen: ['Reopen report', 'Reopen this report for editing?', 'Reopen'], unapprove: ['Cancel approval', 'Cancel the approval and return the report to draft?', 'Cancel approval'] }[action];
      if (!(await confirmBox(t[0], t[1], { okLabel: t[2] }))) return false;
      await post(`/api/reports/${v.id}/action/${action}`);
      toast({ submit: 'Submitted: checking required', check: 'Checked: approval required', approve: 'Report approved and stamped', reopen: 'Report reopened', unapprove: 'Approval cancelled' }[action]);
    }
    after && after();
    return true;
  } catch (e) { fail(e); return false; }
}

export async function openDocViewer(reportId, { onChange } = {}) {
  let v = await get(`/api/reports/${reportId}/viewer`);
  const body = h('div', { class: 'dv' });
  let page = 1, m;
  const changed = () => { onChange && onChange(); };
  const reload = async () => { v = await get(`/api/reports/${reportId}/viewer`); draw(); changed(); };
  const frameBox = h('div', { class: 'dv-frame' });
  const frameUrl = () => (v.preview.kind === 'pdf' ? `${v.preview.url}#page=${page}&toolbar=0&navpanes=0&view=FitH` : v.preview.url);
  let frame = null;

  function preview() {
    frameBox.replaceChildren();
    if (v.preview.kind === 'image') { frameBox.append(h('img', { src: v.preview.url, alt: v.number, class: 'dv-img' })); return; }
    if (!v.primary && !v.summary) { frameBox.append(h('div', { class: 'dv-empty' }, icon('file', 38), h('b', {}, 'Nothing to show yet'), h('span', {}, 'Attach the combined report (PDF, Word or Excel) with the file manager, or write the summary on the report page.'))); return; }
    if (v.primary && !['pdf', 'image'].includes(v.primary.kind)) {
      frameBox.append(h('div', { class: 'dv-empty' }, icon('file', 38), h('b', {}, v.primary.name), h('span', {}, `${v.primary.kind === 'word' ? 'Word' : v.primary.kind === 'excel' ? 'Excel' : 'This'} files cannot be previewed in the browser. Download the file to read or edit it; submitting makes it the final copy for approval.`),
        h('a', { class: 'btn primary', href: `/files/${v.primary.id}?download=1` }, icon('download'), 'Download'), h('a', { class: 'btn', href: v.preview.url, target: '_blank', rel: 'noopener' }, icon('print'), 'Open the Alpha print view')));
      return;
    }
    frame = h('iframe', { src: frameUrl(), class: 'dv-iframe', title: 'Report ' + v.number });
    frameBox.append(frame);
  }
  const goPage = (n) => { const max = v.pages || 999; page = Math.max(1, Math.min(max, n)); if (v.preview.kind === 'pdf' && frame) frame.src = frameUrl(); pageBox.value = page; };
  const pageBox = h('input', { type: 'number', class: 'inp sm', min: 1, value: 1, style: { width: '62px' }, 'aria-label': 'Page', onchange: (e) => goPage(Number(e.target.value) || 1) });

  function toolbar() {
    const st = v.status, isPdf = v.preview.kind === 'pdf';
    const canCheck = st === 'submitted' && can('check_report'), canApprove = st === 'checked' && can('approve_report');
    const bar = h('div', { class: 'dv-bar' },
      h('div', { class: 'dv-grp' }, h('span', { class: 'dv-cap' }, 'File'),
        h('a', { class: 'btn sm', href: v.primary ? `/files/${v.primary.id}?download=1` : v.preview.url, target: v.primary ? null : '_blank', title: 'Download the report file' }, icon('download'), 'Download'),
        btn('Print', 'print', () => { try { if (frame && frame.contentWindow) { frame.contentWindow.focus(); frame.contentWindow.print(); } else window.open(`/print/report/${v.id}`, '_blank'); } catch (_) { window.open(v.preview.url, '_blank'); } }, 'sm', { title: 'Print the document shown' }),
        btn('Files', 'clipx', () => openFiles('report', v.id, v.number, reload), 'sm', { title: 'Attach, replace or delete report files' }),
        v.preview.kind !== 'print' ? h('a', { class: 'btn sm', href: `/print/report/${v.id}`, target: '_blank', rel: 'noopener', title: 'The approval sheet with stamp and QR code' }, icon('qr'), 'Approval sheet') : null),
      h('div', { class: 'dv-grp' }, h('span', { class: 'dv-cap' }, 'Result'),
        (() => { const sel = h('select', { class: 'inp sm', 'aria-label': 'Pass or fail', disabled: !(can('write') || can('check_report')) || st === 'approved', onchange: async (e) => { try { await post(`/api/reports/${v.id}/action/passfail`, { pass_fail: e.target.value }); toast('Result saved'); reload(); } catch (er) { fail(er); e.target.value = v.pass_fail || ''; } } }, ...[['', 'Pass or Fail…'], ['Pass', 'Pass'], ['Fail', 'Fail'], ['N/A', 'N/A']].map(([a, b]) => h('option', { value: a, selected: (v.pass_fail || '') === a }, b))); return sel; })()),
      h('div', { class: 'dv-grp' }, h('span', { class: 'dv-cap' }, 'Approval'),
        st === 'created' && can('write') ? btn('Submit for approval', 'send', () => doReportAction(v, 'submit', reload), 'sm orange', { title: 'Send for checking' }) : null,
        btn('Check document', 'check', () => doReportAction(v, 'check', reload), 'sm green', { disabled: !canCheck, title: canCheck ? 'Mark as technically checked' : st === 'submitted' ? 'You do not have the checking privilege' : 'Only submitted reports can be checked' }),
        btn('Approve document', 'award', () => doReportAction(v, 'approve', reload), 'sm green', { disabled: !canApprove, title: canApprove ? 'Final approval: stamps the report' : st === 'checked' ? 'You do not have the approval privilege' : 'Only checked reports can be approved' }),
        btn('Decline approval', 'x', () => doReportAction(v, 'decline', reload), 'sm danger', { disabled: !((st === 'submitted' && can('check_report')) || (st === 'checked' && can('approve_report'))), title: 'Return to the author with a comment' }),
        st === 'declined' && can('write') ? btn('Reopen', 'undo', () => doReportAction(v, 'reopen', reload), 'sm primary') : null,
        st === 'approved' && !v.delivered && can('approve_report') ? btn('Cancel approval', 'undo', () => doReportAction(v, 'unapprove', reload), 'sm ghost') : null,
        btn('Remove document', 'trash', async () => { if (await confirmBox('Remove report', `Delete ${v.number}? The activity stays completed and you can create the report again.`, { danger: true, okLabel: 'Remove' })) { try { await del('/api/reports/' + v.id); toast('Report removed'); m.close(); changed(); } catch (e) { fail(e); } } }, 'sm ghost danger', { disabled: !(['created', 'declined'].includes(st) && can('delete')), title: ['created', 'declined'].includes(st) ? 'Delete this report' : 'Approved or submitted reports cannot be removed' })),
      isPdf ? h('div', { class: 'dv-grp' }, h('span', { class: 'dv-cap' }, 'Navigate'), btn('', 'chevd', () => goPage(page - 1), 'sm', { title: 'Previous page', style: { transform: 'rotate(90deg)' } }), pageBox, h('span', { class: 'muted' }, v.pages ? `of ${v.pages}` : ''), btn('', 'chevd', () => goPage(page + 1), 'sm', { title: 'Next page', style: { transform: 'rotate(-90deg)' } })) : null);
    return bar;
  }

  function aside() {
    const st = v.status;
    const kvRows = [['Report no.', v.number], ['Status', repChip(v)], ['Result', passChip(v.pass_fail) || '—'], ['Order', h('a', { href: '#/orders/' + v.order_id, onclick: () => m.close() }, v.order_number)], ['Order date', fdate(v.order_date)], ['RFI / WIR', v.rfi_wir || '—'],
      ['Client', v.customer_name], ['Project', v.project_name], ['Service', v.item_description], ['Method', v.service_method || v.service_group], ['Quantity', v.actual_qty != null ? `${num(v.actual_qty)} ${v.unit || ''}` : '—'], ['Date reported', fdate(v.report_date)],
      ['Pages', v.pages ? String(v.pages) : v.preview.kind === 'print' ? 'Alpha print view' : '—'], ['File', v.primary ? `${v.primary.name} (${num(v.primary.size / 1024, 0)} KB)` : 'None attached']];
    return h('div', { class: 'dv-side' },
      v.decline_reason && ['declined', 'created'].includes(st) ? alertBox('err', h('div', {}, h('b', {}, `Declined by ${v.declined_by}: `), v.decline_reason)) : null,
      h('dl', { class: 'kv dv-kv' }, kvRows.flatMap(([k, val]) => [h('dt', {}, k), h('dd', {}, val)])),
      h('h4', { class: 'dv-h' }, 'Approval'),
      timeline([
        { label: 'Created', who: v.created_by_name || v.created_by, when: v.created_at, state: 'done' },
        { label: 'Submitted', who: v.submitted_by, when: v.submitted_at, state: v.submitted_at ? 'done' : st === 'created' ? 'cur' : '' },
        { label: 'Checked', who: v.checked_by_name || v.checked_by, when: v.checked_at, state: v.checked_at ? 'done' : st === 'submitted' ? 'cur' : st === 'declined' && !v.checked_at ? 'bad' : '' },
        { label: 'Approved', who: v.approved_by_name || v.approved_by, when: v.approved_at, state: v.approved_at ? 'done' : st === 'checked' ? 'cur' : st === 'declined' && v.checked_at ? 'bad' : '' },
      ]),
      v.cycle_used ? h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Cycle: ' + v.cycle_used) : null,
      commentsPanel('report', v.id, { title: 'Notes' }),
      h('h4', { class: 'dv-h' }, 'History'),
      h('div', { class: 'dv-hist' }, v.events.length ? v.events.slice().reverse().map((e) => h('div', {}, h('b', {}, e.action), ' · ', e.full_name || e.username, h('small', { class: 'muted' }, ' ' + fdt(e.at)), e.note ? h('div', { class: 'muted' }, e.note) : null)) : h('span', { class: 'muted' }, 'No history yet.')),
      v.files.length > 1 ? h('div', {}, h('h4', { class: 'dv-h' }, `Files (${v.files.length})`), v.files.map((f) => h('div', {}, h('a', { href: `/files/${f.id}`, target: '_blank', rel: 'noopener' }, f.name), h('small', { class: 'muted' }, f.pages ? ` · ${f.pages} p` : '')))) : null);
  }

  function draw() {
    page = 1; frame = null;
    preview();
    body.replaceChildren(h('div', { class: 'dv-head' }, h('b', { class: 'mono' }, v.number), repChip(v), passChip(v.pass_fail), h('span', { class: 'muted' }, `${v.title || v.item_description} · ${v.customer_name}`)), toolbar(), h('div', { class: 'dv-main' }, frameBox, aside()));
  }
  draw();
  m = modal({ title: `Document: ${v.number}`, size: 'xl dv-modal', body, buttons: [{ label: 'Close', onClick: () => {} }], onClose: changed });
  return m;
}
