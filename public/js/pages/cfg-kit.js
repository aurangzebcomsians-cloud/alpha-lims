// Shared building blocks for the configuration screens (employees, equipment, services, vehicles): look-up lists with "add new",
// picture picker, editable mini tables, people / equipment pickers, column chooser grid, schedule dialog, tabbed save form.
import { h, icon, get, post, put, toast, fail, askText, modal, today } from '../util.js';
import { grid } from '../grid.js';
import { form } from '../form.js';
import { state, prefs, refreshMeta } from '../state.js';
import { btn } from '../ui.js';

// ---------- look-up lists ----------
let xlCache = null;
export const xl = () => xlCache || (xlCache = get('/api/x-lookups').catch((e) => { xlCache = null; throw e; }));
export const xlReset = () => { xlCache = null; };
export const opts = (list, cur) => { const l = [...(list || [])]; if (cur && !l.includes(cur)) l.push(cur); return l; };
let deptCache = null;
export const departments = async () => {
  if (!deptCache) deptCache = get('/api/masters/department').then((r) => r.filter((x) => x.active !== 0).map((x) => x.name)).catch(() => ['Geophysical']);
  const l = await deptCache; return l.length ? l : ['Geophysical'];
};
export const resetDepartments = () => { deptCache = null; };
export const businessUnits = () => get('/api/masters/business_unit').then((r) => r.filter((x) => x.active !== 0).map((x) => x.name)).catch(() => []);

// blue "+" next to a drop-down label: adds a value to the shared list and selects it
export function addNew(f, key, kind, noun, adder) {
  const c = f.ctl[key]; if (!c) return;
  const lb = c.el.closest('.f') && c.el.closest('.f').querySelector('label.lb'); if (!lb) return;
  lb.append(h('button', { type: 'button', class: 'cfg-add', title: `Add a new ${noun} to the list`, onclick: async () => {
    const v = await askText(`New ${noun}`, noun[0].toUpperCase() + noun.slice(1), { multiline: false, okLabel: 'Add' });
    if (!v) return;
    try {
      if (adder) { const r = await adder(v); c.setOptions(r.values); c.set(r.value); }
      else { const r = await post('/api/x-lookups', { kind, value: v }); xlReset(); c.setOptions(r.values); c.set(r.value); }
      toast(`${noun[0].toUpperCase() + noun.slice(1)} added`);
    } catch (e) { fail(e); }
  } }, icon('plus', 12)));
}

// ---------- picture ----------
export function photoPicker({ url = null, label = 'Picture', hint = 'JPG or PNG, shown at about 256 px' } = {}) {
  let value = 'keep';
  const img = h('img', { alt: '', class: 'cfg-photo-img' });
  const empty = h('div', { class: 'cfg-photo-empty' }, icon('user', 30), h('small', {}, 'No image'));
  const box = h('div', { class: 'cfg-photo' });
  const file = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
  const show = (src) => { box.replaceChildren(src ? Object.assign(img, { src }) : empty); rm.classList.toggle('hidden', !src); };
  const rm = btn('Remove', 'x', () => { value = null; show(null); }, 'sm ghost');
  file.onchange = () => {
    const fl = file.files[0]; if (!fl) return;
    if (!/^image\//.test(fl.type)) return fail(new Error('Choose an image file'));
    const rd = new FileReader();
    rd.onload = () => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 320 / Math.max(im.width, im.height));
        const cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        value = cv.toDataURL('image/jpeg', 0.85); show(value);
      };
      im.onerror = () => fail(new Error('That image could not be read'));
      im.src = rd.result;
    };
    rd.readAsDataURL(fl); file.value = '';
  };
  show(url);
  return { el: h('div', { class: 'cfg-photo-wrap' }, h('div', { class: 'lb' }, label), box, h('div', { class: 'row gap-s' }, btn('Choose…', 'upload', () => file.click(), 'sm'), rm), file, h('small', { class: 'muted' }, hint)), get: () => value, changed: () => value !== 'keep' };
}

// ---------- editable mini tables ----------
export function rowsEditor({ cols, rows = [], addLabel = 'Add row', empty = 'Nothing added yet.', blank = () => ({}) }) {
  const data = rows.map((r) => ({ ...r }));
  const body = h('tbody');
  const draw = () => {
    const trs = data.map((r, i) => h('tr', {}, ...cols.map((c) => h('td', { style: c.w ? { width: c.w } : null }, cell(c, r))), h('td', { style: { width: '34px' } }, btn('', 'x', () => { data.splice(i, 1); draw(); }, 'sm ghost danger', { title: 'Remove row' }))));
    body.replaceChildren(...(trs.length ? trs : [h('tr', {}, h('td', { colspan: cols.length + 1, class: 'muted', style: { textAlign: 'center', padding: '14px' } }, empty))]));
  };
  const cell = (c, r) => {
    if (c.type === 'checkbox') return h('input', { type: 'checkbox', checked: !!r[c.key], onchange: (e) => { r[c.key] = e.target.checked; } });
    if (c.type === 'select') return h('select', { onchange: (e) => { r[c.key] = e.target.value; } }, ...c.options.map((o) => h('option', { value: o, selected: o === r[c.key] }, o)));
    const i = h('input', { type: c.type || 'text', value: r[c.key] ?? '', placeholder: c.placeholder || '', list: c.list || null, step: c.type === 'number' ? 'any' : null, oninput: (e) => { r[c.key] = e.target.value; } });
    return i;
  };
  draw();
  return { el: h('div', { class: 'cfg-table' }, h('table', {}, h('thead', {}, h('tr', {}, ...cols.map((c) => h('th', {}, c.label)), h('th'))), body), btn(addLabel, 'plus', () => { data.push(blank()); draw(); }, 'sm')), get: () => data };
}
export function uncertaintyEditor(rows, units) {
  const dl = h('datalist', { id: 'cfg-unc-units' }, ...units.map((u) => h('option', { value: u })));
  const ed = rowsEditor({ rows, addLabel: 'Add uncertainty', empty: 'No uncertainty recorded. Click "Add uncertainty" to add the value from the latest certificate.', blank: () => ({ value: '', unit: units[0] || '%', on_date: today() }),
    cols: [{ key: 'value', label: 'Uncertainty (±)', type: 'number', w: '24%' }, { key: 'unit', label: 'Unit', list: 'cfg-unc-units', w: '22%' }, { key: 'on_date', label: 'Date', type: 'date', w: '24%' }, { key: 'note', label: 'Note' }] });
  return { el: h('div', {}, dl, ed.el), get: () => ed.get() };
}

// ---------- pickers ----------
export function checkPicker({ items, selected = [], placeholder = 'Search…', noun = 'selected' }) {
  const sel = new Set(selected.map(Number));
  const list = h('div', { class: 'cfg-people' });
  const count = h('small', { class: 'muted' });
  const q = h('input', { class: 'inp', placeholder, 'aria-label': placeholder });
  const draw = () => {
    const f = q.value.trim().toLowerCase();
    const shown = items.filter((it) => !f || it.label.toLowerCase().includes(f) || (it.sub || '').toLowerCase().includes(f));
    list.replaceChildren(...(shown.length ? shown.map((it) => h('label', { class: 'cfg-pp' + (sel.has(it.id) ? ' on' : '') }, h('input', { type: 'checkbox', checked: sel.has(it.id), onchange: (e) => { e.target.checked ? sel.add(it.id) : sel.delete(it.id); e.target.closest('label').classList.toggle('on', e.target.checked); count.textContent = `${sel.size} ${noun}`; } }), h('span', { class: 'grow' }, it.label, it.sub ? h('small', { class: 'muted' }, ' · ' + it.sub) : null), it.chip ? h('span', { class: 'chip gray' }, it.chip) : null)) : [h('div', { class: 'muted', style: { padding: '10px' } }, 'No matches')]));
    count.textContent = `${sel.size} ${noun}`;
  };
  q.addEventListener('input', draw);
  draw();
  return { el: h('div', { class: 'col gap-s' }, q, list, h('div', { class: 'row' }, count, h('span', { class: 'grow' }), btn('Select shown', 'check', () => { [...list.querySelectorAll('input')].forEach((i) => { if (!i.checked) i.click(); }); }, 'sm ghost'), btn('Clear', 'x', () => { sel.clear(); draw(); }, 'sm ghost'))), get: () => [...sel] };
}
export const peoplePicker = (selected, opt = {}) => checkPicker({ items: state.meta.employees.filter((e) => e.active || (selected || []).includes(e.id)).map((e) => ({ id: e.id, label: e.name, sub: e.title || '', chip: e.staff_type })), selected, placeholder: opt.placeholder || 'Enter text to search…', noun: opt.noun || 'selected' });

// ---------- grid with a column chooser ----------
export function colGrid({ key, columns, defaults, ...opt }) {
  let saved = null;
  try { saved = JSON.parse(prefs.get('cols.' + key, 'null')); } catch (_) { saved = null; }
  const shown = new Set(Array.isArray(saved) && saved.length ? saved : defaults || columns.map((c) => c.key));
  let rows = opt.rows || [];
  const holder = h('div');
  const pop = h('div', { class: 'cfg-colpop hidden' });
  const toggle = btn('Columns', 'layout', (e) => { e.stopPropagation(); pop.classList.toggle('hidden'); }, 'sm', { title: 'Choose which columns are shown' });
  const wrapBtn = h('span', { class: 'cfg-cols' }, toggle, pop);
  document.addEventListener('click', (e) => { if (!wrapBtn.contains(e.target)) pop.classList.add('hidden'); });
  let g;
  const api = { el: holder, reload: null, setRows(r) { rows = r; g.setRows(r); }, visible: () => g.visible(), grid: () => g };
  const build = () => {
    g = grid({ ...opt, rows, columns: columns.filter((c) => c.always || shown.has(c.key)), toolbar: [...(opt.toolbar || []), wrapBtn] });
    g.reload = () => api.reload && api.reload();
    holder.replaceChildren(g.el);
  };
  const drawPop = () => pop.replaceChildren(h('div', { class: 'cfg-colhead' }, 'Show columns'), ...columns.filter((c) => !c.always && c.label).map((c) => h('label', { class: 'cfg-colitem' }, h('input', { type: 'checkbox', checked: shown.has(c.key), onchange: (e) => { e.target.checked ? shown.add(c.key) : shown.delete(c.key); prefs.set('cols.' + key, JSON.stringify([...shown])); build(); } }), c.label)),
    h('div', { class: 'row', style: { marginTop: '6px' } }, btn('Defaults', 'undo', () => { shown.clear(); (defaults || columns.map((c) => c.key)).forEach((k) => shown.add(k)); prefs.set('cols.' + key, JSON.stringify([...shown])); build(); drawPop(); }, 'sm ghost')));
  drawPop();
  build();
  return api;
}

// ---------- tabbed form dialog: Close | Save | Save & Close ----------
export function tabbedForm({ title, fields, values = {}, size = 'xl', aside = null, build, onSave, close = 'Close', buttons = [] }) {
  const f = form(fields, values);
  if (build) build(f);
  const body = aside ? h('div', { class: 'mf-split cfg-split' }, h('div', { class: 'mf-main' }, f.el), h('aside', { class: 'mf-aside' }, aside)) : f.el;
  const m = modal({ title, size, body, buttons: [
    { label: close, onClick: () => {} },
    ...buttons.map((b) => ({ closes: false, ...b })),
    { label: 'Save', closes: false, icon: 'check', onClick: async () => { await onSave(f.get(), f, false, m); toast('Saved'); } },
    { label: 'Save & Close', cls: 'primary', onClick: async () => { await onSave(f.get(), f, true, m); toast('Saved'); } },
  ] });
  return { f, m };
}
export const pane = (f, i) => f.panes[i].el;

// ---------- schedule dialog (calibration / maintenance) ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function scheduleDialog({ title, value = {}, last, onSave }) {
  let mode = value.mode || 'yearly';
  const day = h('select', {}, ...Array.from({ length: 31 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === Number(value.day || (last ? Number(String(last).slice(8, 10)) : 1)) }, i + 1)));
  const month = h('select', {}, ...MONTHS.map((m, i) => h('option', { value: i + 1, selected: i + 1 === Number(value.month || (last ? Number(String(last).slice(5, 7)) : 1)) }, m)));
  const every = h('input', { type: 'number', min: 1, max: 120, value: value.every || 12, class: 'inp' });
  const once = h('input', { type: 'date', value: value.once || '', class: 'inp' });
  const out = h('div', { class: 'cfg-sched-out' });
  let latest = null;
  const radio = (k, label, ...ctl) => h('label', { class: 'cfg-sched-row' }, h('input', { type: 'radio', name: 'sch-mode', checked: mode === k, onchange: () => { mode = k; preview(); } }), h('span', { class: 'cfg-sched-l' }, label), h('span', { class: 'row gap-s grow' }, ...ctl));
  const params = () => ({ mode, day: day.value, month: month.value, every: every.value, once: once.value, last: last || '' });
  const preview = async () => {
    try {
      const p = params(); const qs = new URLSearchParams(Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '')));
      const r = await get('/api/x-schedule?' + qs);
      latest = { ...p, next: r.next, text: r.text };
      out.className = 'cfg-sched-out'; out.replaceChildren(h('div', {}, h('small', { class: 'muted' }, 'Occurrence'), h('div', {}, r.text || '—')), h('div', {}, h('small', { class: 'muted' }, last ? `Next date (after ${last})` : 'Next date'), h('b', { style: { fontSize: '18px' } }, r.next || '—')));
    } catch (e) { latest = null; out.className = 'cfg-sched-out bad'; out.replaceChildren(h('div', {}, e.message)); }
  };
  [day, month, every, once].forEach((c) => c.addEventListener('input', preview));
  modal({ title, size: 'wide', body: h('div', { class: 'col' },
    h('p', { class: 'muted', style: { margin: 0 } }, 'Choose how often this is due. Alpha works out the next date from the last date and keeps it up to date every time you record the work.'),
    radio('yearly', 'Every year on', day, month), radio('months', 'Every', every, h('span', {}, 'month(s)')), radio('once', 'Only once, on', once), out),
  buttons: [{ label: 'Cancel', onClick: () => {} }, ...(value.mode ? [{ label: 'Remove schedule', cls: 'danger', onClick: () => { onSave(null); } }] : []),
    { label: 'Save schedule', cls: 'primary', icon: 'cal', onClick: async ({ msg }) => { await preview(); if (!latest) { msg('Fix the schedule first'); return false; } onSave(latest); } }] });
  preview();
}

export { refreshMeta };
