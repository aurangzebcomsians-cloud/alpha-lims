// Front-office building blocks shared by the customer, contact and project screens:
// tabbed modal forms, small editable lists, a contacts panel, a column chooser and a detail-page tab bar.
import { h, icon, get, post, put, del, toast, fail, confirmBox, modal, fdate } from './util.js';
import { form, combo, modalForm } from './form.js';
import { state, can, prefs } from './state.js';
import { btn } from './ui.js';

// ---------- tabbed modal form (form() with custom panes) ----------
// setup(f) may append nodes to f.panes[i].el; onSubmit(values, f) may throw to show a message in the footer.
export function tabbedForm({ title, fields, values = {}, size = 'xl', setup, onSubmit, submit = 'Save', startTab = 0, extraButtons = [], aside = null }) {
  const f = form(fields, values);
  if (setup) setup(f);
  if (f.panes && f.panes.length > startTab) f.showPane(startTab);
  const body = aside ? h('div', { class: 'mf-split' }, h('div', { class: 'mf-main' }, f.el), h('aside', { class: 'mf-aside' }, aside)) : h('div', {}, f.el);
  return modal({ title, body, size, buttons: [{ label: 'Cancel', onClick: () => {} }, ...extraButtons.map((b) => ({ ...b, onClick: (ctx) => b.onClick(ctx, f) })), { label: submit, cls: 'primary', onClick: async () => { await onSubmit(f.get(), f); } }] });
}
export const fullRow = (node) => { node.classList.add('fo-full'); return node; };

// ---------- editable list (rows of inputs) ----------
// columns: [{key,label,type:'text'|'select'|'check'|'combo'|'number', options, w, placeholder, required}]
export function listEditor({ columns, rows = [], addLabel = 'Add row', empty = 'Nothing added yet.', readOnly = false, onChange }) {
  const body = h('div', { class: 'fo-le-body' });
  const items = [];
  const norm = (o) => (typeof o === 'object' && o !== null ? o : { value: o, label: String(o) });
  const addRow = (vals = {}) => {
    const cells = {};
    const row = h('div', { class: 'fo-le-row' });
    for (const c of columns) {
      let el, get_;
      const init = vals[c.key] ?? c.default ?? (c.type === 'check' ? false : '');
      if (c.type === 'select') {
        const opts = (c.options || []).map(norm);
        el = h('select', { disabled: readOnly }, h('option', { value: '' }, c.emptyLabel ?? '—'), ...opts.map((o) => h('option', { value: o.value, selected: String(o.value) === String(init) }, o.label)));
        if (init !== '' && init != null && !opts.some((o) => String(o.value) === String(init))) el.append(h('option', { value: init, selected: true }, init));
        el.value = init ?? '';
        get_ = () => (el.value === '' ? null : el.value);
        el.addEventListener('change', () => onChange && onChange());
      } else if (c.type === 'combo') {
        const cb = combo({ options: c.options || [], value: init, placeholder: c.placeholder || 'Search…', onChange: () => onChange && onChange() });
        el = cb.el; get_ = () => (cb.get() === '' ? null : cb.get());
      } else if (c.type === 'check') {
        const cb = h('input', { type: 'checkbox', checked: !!init, disabled: readOnly });
        el = h('label', { class: 'fo-le-ck' }, cb); get_ = () => cb.checked;
        cb.addEventListener('change', () => onChange && onChange());
      } else {
        const i = h('input', { type: c.type === 'number' ? 'number' : 'text', placeholder: c.placeholder || '', readOnly, step: c.type === 'number' ? 'any' : null });
        i.value = init ?? '';
        el = i; get_ = () => (i.value.trim() === '' ? null : c.type === 'number' ? Number(i.value) : i.value.trim());
        i.addEventListener('input', () => onChange && onChange());
      }
      cells[c.key] = get_;
      row.append(h('div', { class: 'fo-le-c', style: { flex: c.w ? `0 0 ${c.w}px` : '1 1 140px' }, 'data-label': c.label }, el));
    }
    const rec = { cells, row, extra: vals };
    if (!readOnly) row.append(h('button', { class: 'btn sm ghost danger fo-le-x', type: 'button', title: 'Remove this row', 'aria-label': 'Remove row', onclick: () => { row.remove(); items.splice(items.indexOf(rec), 1); sync(); onChange && onChange(); } }, icon('trash')));
    items.push(rec); body.append(row); sync();
  };
  const emptyEl = h('div', { class: 'fo-le-empty muted' }, empty);
  const sync = () => emptyEl.classList.toggle('hidden', items.length > 0);
  const head = h('div', { class: 'fo-le-head' }, columns.map((c) => h('div', { style: { flex: c.w ? `0 0 ${c.w}px` : '1 1 140px' } }, c.label, c.required ? h('span', { class: 'req' }, ' *') : null)), readOnly ? null : h('div', { style: { width: '34px', flex: 'none' } }));
  rows.forEach(addRow);
  const el = h('div', { class: 'fo-le' }, head, body, emptyEl, readOnly ? null : h('div', { class: 'fo-le-add' }, h('button', { class: 'btn sm', type: 'button', onclick: () => addRow() }, icon('plus'), addLabel)));
  sync();
  return {
    el, add: addRow,
    get: () => items.map((it) => Object.fromEntries(columns.map((c) => [c.key, it.cells[c.key]()]))).filter((r) => Object.values(r).some((v) => v != null && v !== false && v !== '')),
    set: (rs) => { body.replaceChildren(); items.length = 0; rs.forEach(addRow); sync(); },
  };
}

// ---------- contacts ----------
export const contactFields = (extra = []) => [
  ...extra,
  { key: 'title', label: 'Title', type: 'select', options: state.meta.lookups.titles, span: 1 }, { key: 'name', label: 'Name', required: true, span: 3 }, { key: 'job_title', label: 'Contact title', span: 2, placeholder: 'e.g. Project manager' },
  { key: 'mobile', label: 'Mobile (no leading 0)', required: true, type: 'tel', hint: 'Digits only, e.g. 501234567', span: 2 }, { key: 'email', label: 'Email', type: 'email', required: true, span: 4 },
  { type: 'section', label: 'Other numbers' },
  { key: 'landline', label: 'Landline', type: 'tel' }, { key: 'fax', label: 'Fax' }, { key: 'alt_phone', label: 'Alternative contact phone', type: 'tel' },
  { key: 'po_box', label: 'PO box' }, { key: 'account_no', label: 'Contact account' }, { key: 'notes', label: 'Notes', span: 2 },
];
const cleanMobile = (v) => (v == null ? v : String(v).replace(/[\s\-().]/g, '').replace(/^(\+?)0+(?=\d)/, '$1'));
// ctx: {customer_id} or {project_id}; local(values) saves into memory instead of the server (record not created yet)
export function openContactForm(ctx, c, onDone, local) {
  modalForm({
    title: c ? 'Edit contact' : 'Add contact', fields: contactFields(), values: c || {}, size: 'wide',
    onSubmit: async (v) => {
      v.mobile = cleanMobile(v.mobile);
      if (v.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) throw new Error('Email is not a valid address');
      if (v.mobile && !/^\+?\d{5,15}$/.test(v.mobile)) throw new Error('Mobile must contain 5 to 15 digits');
      if (local) { local(v); onDone && onDone(); return; }
      if (c) await put(`/api/contacts/${c.id}`, v); else await post('/api/contacts', { ...v, ...ctx });
      toast('Contact saved'); onDone && onDone();
    },
  });
}
// contacts table with add / edit / delete. pending=true keeps rows in memory (record not saved yet) - read them from .pending
export function contactsPanel({ customerId = null, projectId = null, pending = false, initial = [], readOnly = false, onLoaded }) {
  const ctx = customerId ? { customer_id: customerId } : { project_id: projectId };
  const box = h('div', { class: 'fo-contacts' });
  let rows = [...initial];
  const self = { el: box, pending: rows, count: () => rows.length };
  const draw = () => {
    const writable = !readOnly && can('write');
    const head = h('div', { class: 'row', style: { marginBottom: '8px' } }, h('span', { class: 'muted grow' }, pending ? 'These contacts are saved together with the record.' : `${rows.length} contact(s)`), writable ? btn('Add contact', 'plus', () => openContactForm(ctx, null, load, pending ? (v) => rows.push(v) : null), 'primary sm') : null);
    const tbl = rows.length ? h('div', { class: 'dg fo-dg dg-scroll', style: { maxHeight: '320px' } }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Contact title', 'Mobile', 'Email', 'Landline', 'Created', ''].map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((r, i) => h('tr', {}, h('td', {}, h('b', {}, `${r.title || ''} ${r.name}`.trim())), h('td', {}, r.job_title || ''), h('td', {}, r.mobile || ''), h('td', {}, r.email || ''), h('td', {}, r.landline || ''), h('td', {}, pending ? '' : fdate(r.created_at)),
        h('td', { class: 'nowrap' }, writable ? h('div', { class: 'row gap-s' }, btn('', 'edit', () => openContactForm(ctx, r, load, pending ? (v) => Object.assign(rows[i], v) : null), 'sm ghost', { title: 'Edit contact' }),
          btn('', 'trash', async () => { if (pending) { rows.splice(i, 1); return draw(); } if (await confirmBox('Delete contact', `Delete ${r.name}?`, { danger: true, okLabel: 'Delete' })) { try { await del('/api/contacts/' + r.id); load(); } catch (e) { fail(e); } } }, 'sm ghost danger', { title: 'Delete contact' })) : null)))))) : h('div', { class: 'muted', style: { padding: '14px 4px' } }, 'No contacts yet. Mobile number (without leading zero) and email are the minimum.');
    box.replaceChildren(head, tbl);
  };
  const load = async () => {
    if (!pending) { try { rows = await get(customerId ? `/api/contacts?customer_id=${customerId}` : `/api/contacts-all`); if (projectId) rows = rows.filter((r) => r.project_id === projectId); self.pending = rows; } catch (e) { fail(e); } }
    draw(); onLoaded && onLoaded(rows);
  };
  load();
  return self;
}

// ---------- column chooser for wide lists ----------
export function colChooser(id, all, defaults) {
  let shown;
  try { shown = JSON.parse(prefs.get('cols.' + id, 'null')); } catch (_) { shown = null; }
  if (!Array.isArray(shown)) shown = defaults;
  const api = {
    columns: () => all.filter((c) => shown.includes(c.key)),
    button(onChange) {
      const pop = h('div', { class: 'menu hidden fo-colpop' });
      const draw = () => pop.replaceChildren(h('div', { class: 'fo-colhead' }, 'Show columns', h('button', { class: 'btn sm ghost', type: 'button', onclick: () => { shown = [...defaults]; prefs.set('cols.' + id, JSON.stringify(shown)); draw(); onChange(); } }, 'Reset')),
        ...all.map((c) => h('label', { class: 'ck fo-colrow' }, h('input', { type: 'checkbox', checked: shown.includes(c.key), onchange: (e) => { shown = e.target.checked ? all.filter((x) => shown.includes(x.key) || x.key === c.key).map((x) => x.key) : shown.filter((k) => k !== c.key); prefs.set('cols.' + id, JSON.stringify(shown)); onChange(); } }), c.label)));
      draw();
      const b = h('button', { class: 'btn sm', type: 'button', title: 'Choose which columns are shown', onclick: (e) => { e.stopPropagation(); pop.classList.toggle('hidden'); } }, icon('sliders'), 'Columns');
      document.addEventListener('click', (e) => { if (!pop.contains(e.target)) pop.classList.add('hidden'); });
      return h('span', { class: 'fo-colwrap' }, b, pop);
    },
  };
  return api;
}

// ---------- detail-page tab bar ----------
const lastTab = new Map();
// defs: [{id, label, count?, render: () => Node|Promise<Node>}]
export function tabPanel(key, defs, start) {
  const want = start || lastTab.get(key) || defs[0].id;
  let cur = defs.find((d) => d.id === want) ? want : defs[0].id;
  const pane = h('div', { class: 'fo-pane' });
  const bar = h('div', { class: 'tabs fo-tabs', role: 'tablist' });
  const show = async (id) => {
    cur = id; lastTab.set(key, id);
    [...bar.children].forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    pane.replaceChildren(h('div', { class: 'muted', style: { padding: '14px' } }, 'Loading…'));
    try { const n = await defs.find((d) => d.id === id).render(); pane.replaceChildren(n); pane.querySelectorAll('.dg-scroll').forEach((el) => { if (!el.closest('.dg') && !el.classList.contains('dg')) el.classList.add('dg', 'fo-dg'); }); } catch (e) { pane.replaceChildren(h('div', { class: 'alert err' }, e.message)); }
  };
  for (const d of defs) bar.append(h('button', { type: 'button', role: 'tab', 'data-id': d.id, class: d.id === cur ? 'on' : '', onclick: () => show(d.id) }, d.label, d.count != null ? h('em', { class: 'fo-cnt' }, d.count) : null));
  show(cur);
  return { el: h('div', {}, bar, pane), show };
}
export const emptyNote = (text) => h('div', { class: 'muted', style: { padding: '10px 2px' } }, text);
export const yesNo = (v) => h('span', { class: 'chip ' + (v ? 'green' : 'gray') }, v ? 'Yes' : 'No');
