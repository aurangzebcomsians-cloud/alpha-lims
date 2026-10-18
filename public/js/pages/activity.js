// Activity workspace: details, equipment (traceability), field data and notes for one order activity.
import { h, icon, get, post, put, del, toast, fail, confirmBox, chip, money, num, fdate, fdt, today, modal } from '../util.js';
import { form } from '../form.js';
import { state, can, empOptions } from '../state.js';
import { btn, alertBox, commentsPanel, card } from '../ui.js';
import { openEditService } from './order-service.js';
import { openDocViewer } from './docviewer.js';

const calChip = (st) => chip('cal', st);

export async function openActivity(itemId, { tab = 'details', onChange } = {}) {
  let it = await get(`/api/order-items/${itemId}/detail`);
  let cur = tab;
  const body = h('div');
  const tabs = h('div', { class: 'tabs' });
  const panel = h('div');
  const refresh = async (keep) => { it = await get(`/api/order-items/${itemId}/detail`); draw(keep); onChange && onChange(); };
  const TABS = [['details', 'Details'], ['equipment', 'Equipment'], ['data', 'Field data'], ['samples', 'Samples'], ['notes', 'Notes']];
  function draw() {
    tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: k === cur ? 'on' : '', onclick: () => { cur = k; draw(); } }, l, k === 'equipment' ? h('span', { class: 'cnt' }, it.equipment.length) : k === 'data' ? h('span', { class: 'cnt' }, it.datasets.length) : null)));
    panel.replaceChildren(); ({ details, equipment, data, samples, notes }[cur])();
  }
  const locked = () => (it.locked ? alertBox('warn', icon('lock'), it.invoiced ? 'This activity is invoiced, so it is locked.' : 'The report is approved, so the equipment and field-data record is locked.') : null);

  function details() {
    const f = form([
      { key: 'quantity', label: `Quantity to perform (${it.unit || ''})`, type: 'number', min: 0 }, { key: 'sched_start', label: 'Scheduled start', type: 'date' }, { key: 'sched_end', label: 'Scheduled end', type: 'date' },
      { key: 'performed_by', label: 'Performed by', type: 'combo', options: empOptions(), span: 4 }, { key: 'expected_report', label: 'Expected report date', type: 'date' },
      { type: 'section', label: 'Actual work' },
      { key: 'actual_start', label: 'Actual start', type: 'date' }, { key: 'actual_end', label: 'Actual completion', type: 'date', hint: 'Setting this marks the activity as performed' }, { key: 'actual_qty', label: `Actual quantity (${it.unit || ''})`, type: 'number', min: 0, hint: 'Invoiced quantity' },
      { key: 'notes', label: 'Notes', type: 'textarea', span: 6, rows: 2 },
    ], it);
    const dis = it.invoiced || !can('write');
    if (dis) f.el.querySelectorAll('input,select,textarea').forEach((x) => (x.disabled = true));
    panel.append(it.invoiced ? alertBox('warn', icon('lock'), 'Invoiced: remove it from the bill of quantity to edit.') : null,
      h('p', { class: 'muted', style: { marginTop: 0 } }, `${it.description} · confirmed quantity ${it.confirmed_qty == null ? 'open' : num(it.confirmed_qty) + ' ' + (it.unit || '')}`), f.el,
      dis ? null : h('div', { class: 'row', style: { marginTop: '14px', justifyContent: 'flex-end' } }, h('span', { id: 'actmsg', style: { color: 'var(--red)', marginRight: 'auto' } }), btn('Save details', 'check', async () => { try { await put('/api/order-items/' + itemId, f.get()); toast('Activity saved'); refresh(); } catch (e) { panel.querySelector('#actmsg').textContent = e.message; } }, 'primary')));
  }

  function equipment() {
    const sel = new Set(it.equipment.map((e) => e.equipment_id));
    const reason = h('textarea', { class: 'inp', rows: 2, placeholder: 'Manager override reason (needed only if a calibration or booking warning applies)' });
    const sug = it.suggestions;
    const row = (e) => {
      const warn = (e.cal_state === 'overdue' ? ['Calibration expired ' + e.next_cal] : []).concat(e.status !== 'Active' ? [e.status] : []).concat(e.conflicts.length ? ['Booked: ' + e.conflicts.join(', ')] : []);
      const cb = h('input', { type: 'checkbox', checked: sel.has(e.id), disabled: it.locked || !can('write') || (e.status !== 'Active' && !sel.has(e.id)), onchange: (ev) => (ev.target.checked ? sel.add(e.id) : sel.delete(e.id)) });
      return h('label', { class: 'fm-item', style: { cursor: 'pointer', borderColor: warn.length ? 'color-mix(in srgb,var(--orange) 45%,var(--line))' : null } }, cb,
        h('div', { class: 'grow' }, h('b', {}, `${e.asset_tag} · ${e.description}`), h('br'), h('small', { class: 'muted' }, [e.model, e.location].filter(Boolean).join(' · ')), warn.length ? h('div', { style: { color: 'var(--orange)', fontSize: '12px', marginTop: '2px' } }, '⚠ ' + warn.join(' · ')) : null),
        calChip(e.cal_state), chip('eq', e.status));
    };
    const compat = sug.filter((e) => e.compatible), other = sug.filter((e) => !e.compatible);
    panel.append(locked(),
      it.equipment.length ? h('div', { class: 'card', style: { marginBottom: '14px' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Instrument', 'Serial', 'Calibration at survey date', 'Certificate', 'Purpose', 'Assigned'].map((x) => h('th', {}, x)))),
        h('tbody', {}, it.equipment.map((e) => h('tr', {}, h('td', {}, h('a', { href: '#/equipment/' + e.equipment_id, onclick: () => document.querySelector('.overlay')?.remove() }, `${e.asset_tag}`), ' ', e.description), h('td', { class: 'mono' }, e.serial_no || '—'), h('td', {}, calChip(e.cal_state), ' ', h('small', { class: 'muted' }, 'until ' + (e.next_cal || '—'))), h('td', { class: 'mono' }, e.cal_cert_no || '—'), h('td', {}, e.purpose || ''), h('td', {}, h('small', { class: 'muted' }, `${e.assigned_by || ''} ${fdt(e.assigned_at)}`)))))))
        : alertBox('info', icon('info'), 'No instrument is linked to this activity yet. Linking gives full traceability: which calibrated equipment produced each result.'),
      h('h4', { style: { margin: '6px 0 8px' } }, 'Suitable instruments for ' + it.service_group), h('div', { class: 'fm-list', style: { marginTop: 0 } }, compat.length ? compat.map(row) : h('div', { class: 'muted' }, 'No instrument is registered for this method.')),
      other.length ? h('details', { style: { marginTop: '12px' } }, h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, `Other instruments (${other.length})`), h('div', { class: 'fm-list' }, other.map(row))) : null,
      it.locked || !can('write') ? null : h('div', { style: { marginTop: '14px' } }, can('config') ? reason : null, h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('span', { id: 'eqmsg', style: { color: 'var(--red)', marginRight: 'auto', fontSize: '13px' } }),
        btn('Save equipment', 'check', async () => { try { await put(`/api/order-items/${itemId}/equipment`, { equipment: [...sel].map((id) => ({ equipment_id: id, purpose: (it.equipment.find((e) => e.equipment_id === id) || {}).purpose || null })), override_reason: reason.value || undefined }); toast('Equipment saved'); refresh(); } catch (e) { panel.querySelector('#eqmsg').textContent = e.message; } }, 'primary'))));
  }

  function data() {
    const name = h('input', { class: 'inp', placeholder: 'Dataset name, e.g. ERT line 3 raw readings' });
    const eqSel = h('select', { class: 'inp' }, h('option', { value: '' }, 'Instrument (optional)'), ...it.equipment.map((e) => h('option', { value: e.equipment_id }, `${e.asset_tag} · ${e.description}`)));
    const text = h('textarea', { class: 'inp', rows: 5, placeholder: 'Or paste CSV / tab / space separated readings here (first row = column names)' });
    const file = h('input', { type: 'file', accept: '.csv,.txt,.dat,.tsv,.xyz,.asc,text/*', class: 'hidden' });
    const msg = h('span', { style: { color: 'var(--red)', marginRight: 'auto', fontSize: '13px' } });
    file.onchange = async () => { const f = file.files[0]; if (!f) return; if (f.size > 8e6) { msg.textContent = 'File is larger than 8 MB'; return; } text.value = await f.text(); if (!name.value) name.value = f.name.replace(/\.[^.]+$/, ''); file.value = ''; };
    const doImport = async () => { msg.textContent = ''; try { const r = await post(`/api/order-items/${itemId}/datasets`, { name: name.value || 'Field data', text: text.value, equipment_id: eqSel.value || null }); toast(`Imported ${r.rows} rows. Quality score ${r.qc.score}/100`); name.value = ''; text.value = ''; refresh(); } catch (e) { msg.textContent = e.message; } };
    panel.append(locked(),
      it.datasets.length ? h('div', { class: 'card', style: { marginBottom: '14px' } }, h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Dataset', 'Source', 'Rows', 'Quality', 'Instrument', 'Captured', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, it.datasets.map((d) => h('tr', {}, h('td', {}, h('a', { href: '#/datasets/' + d.id, onclick: () => document.querySelector('.overlay')?.remove() }, d.name)), h('td', {}, h('span', { class: 'chip ' + (d.source === 'instrument' ? 'teal' : 'gray') }, d.source === 'instrument' ? 'Instrument' : 'Upload')), h('td', { class: 'right' }, num(d.row_count, 0)),
          h('td', {}, h('span', { class: 'chip ' + (d.qc.score >= 85 ? 'green' : d.qc.score >= 65 ? 'orange' : 'red') }, (d.qc.score ?? '—') + '/100')), h('td', { class: 'mono' }, d.asset_tag || '—'), h('td', {}, fdt(d.created_at)),
          h('td', { class: 'nowrap' }, h('a', { class: 'btn sm ghost', href: `/api/datasets/${d.id}/download`, title: 'Download CSV' }, icon('download')), !it.locked && can('write') ? btn('', 'trash', async () => { if (await confirmBox('Delete dataset', `Delete "${d.name}"?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/datasets/' + d.id); refresh(); } catch (e) { fail(e); } } }, 'sm ghost danger') : null)))))) : alertBox('info', icon('info'), 'No field data yet. Import the instrument export (CSV/TXT) or let a connected instrument push it automatically.'),
      it.locked || !can('write') ? null : card('Import field data', h('div', { class: 'col' }, h('div', { class: 'row wrap' }, h('div', { class: 'grow' }, name), h('div', { class: 'grow' }, eqSel), btn('Choose file…', 'upload', () => file.click()), file), text,
        h('div', { class: 'row' }, msg, can('write') && it.equipment.length ? btn('Simulate live capture', 'radio', async () => { try { const eid = eqSel.value || it.equipment[0].equipment_id; const r = await post(`/api/equipment/${eid}/simulate`, { item_id: itemId }); toast(`Instrument sent ${r.rows} readings`); refresh(); } catch (e) { fail(e); } }, 'sm', { title: 'Demo: pretend the linked instrument streams a new dataset' }) : null, btn('Import data', 'upload', doImport, 'primary')))));
  }

  async function samples() {
    panel.replaceChildren(h('div', { class: 'loading' }, h('span', { class: 'spin' })));
    const rows = await get('/api/samples?item_id=' + itemId);
    panel.replaceChildren(rows.length ? h('table', { class: 'qtable' }, h('thead', {}, h('tr', {}, ['Sample', 'Type', 'Source', 'Status', 'Tests'].map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((s) => h('tr', {}, h('td', {}, h('a', { href: '#/samples/' + s.id, onclick: () => document.querySelector('.overlay')?.remove() }, s.code)), h('td', {}, s.sample_type), h('td', {}, s.source_ref || ''), h('td', {}, chip('sample', s.status)), h('td', {}, `${s.tests_done}/${s.tests_total}`))))) : alertBox('info', icon('info'), 'No laboratory samples are linked to this activity.'),
      can('write') ? h('div', { style: { marginTop: '12px' } }, btn('Register a sample for this activity', 'flask', () => { document.querySelector('.overlay')?.remove(); location.hash = `#/samples?new=1&item=${itemId}&project=${it.project_id}`; }, 'primary')) : null);
  }
  function notes() { panel.append(commentsPanel('activity', itemId, { title: 'Notes & discussion' })); }

  body.append(h('div', { class: 'row wrap', style: { marginBottom: '12px' } }, h('span', { class: 'chip gray mono' }, it.report_no), h('span', { class: 'muted' }, `${it.order_number} · ${it.project_name} · ${it.customer_name}`), it.report_status ? chip('report', it.report_status) : null, h('span', { class: 'grow' }), btn('Edit service form', 'edit', () => { document.querySelector('.overlay')?.remove(); openEditService(itemId, { onDone: onChange }); }, 'sm', { title: 'Service Line and Service Actions tabs' }), it.report_id ? btn('Document viewer', 'eye', () => { document.querySelector('.overlay')?.remove(); openDocViewer(it.report_id, { onChange }); }, 'sm') : null), tabs, panel);
  draw();
  modal({ title: it.description, size: 'xl', body, buttons: [{ label: 'Close', onClick: () => {} }] });
}
