// Declarative forms: fields -> DOM, validation and value extraction. Includes a type-ahead "combo" select.
import { h, modal, fail } from './util.js';

const norm = (o) => (typeof o === 'object' && o !== null ? o : { value: o, label: String(o) });

export function combo({ options, value, placeholder = 'Type to search…', onChange, required, allowEmpty = true }) {
  let opts = options.map(norm);
  let val = value ?? '';
  let hl = -1;
  const input = h('input', { type: 'text', autocomplete: 'off', placeholder, class: 'inp' });
  const list = h('div', { class: 'list hidden' });
  const wrap = h('div', { class: 'combo' }, input, list);
  const labelOf = (v) => (opts.find((o) => String(o.value) === String(v)) || {}).label || '';
  input.value = labelOf(val);
  const render = (filter = '') => {
    const f = filter.trim().toLowerCase();
    const shown = opts.filter((o) => !f || o.label.toLowerCase().includes(f)).slice(0, 60);
    list.replaceChildren();
    if (allowEmpty && !f && !required) list.append(h('div', { class: 'none', onmousedown: (e) => { e.preventDefault(); pick(''); } }, '— none —'));
    shown.forEach((o, i) => list.append(h('div', { class: i === hl ? 'hl' : '', onmousedown: (e) => { e.preventDefault(); pick(o.value); } }, o.label)));
    if (!shown.length) list.append(h('div', { class: 'none' }, 'No matches'));
    return shown;
  };
  const pick = (v) => { val = v; input.value = labelOf(v); list.classList.add('hidden'); hl = -1; onChange && onChange(v); };
  input.addEventListener('focus', () => { input.select(); hl = -1; render(); list.classList.remove('hidden'); });
  input.addEventListener('input', () => { hl = -1; render(input.value); list.classList.remove('hidden'); });
  input.addEventListener('blur', () => { setTimeout(() => { list.classList.add('hidden'); input.value = labelOf(val); }, 100); });
  input.addEventListener('keydown', (e) => {
    const shown = [...list.querySelectorAll('div:not(.none)')];
    if (e.key === 'ArrowDown') { e.preventDefault(); hl = Math.min(hl + 1, shown.length - 1); shown.forEach((d, i) => d.classList.toggle('hl', i === hl)); shown[hl]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(hl - 1, 0); shown.forEach((d, i) => d.classList.toggle('hl', i === hl)); shown[hl]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && hl >= 0) { e.preventDefault(); shown[hl].dispatchEvent(new MouseEvent('mousedown')); }
    else if (e.key === 'Escape') { list.classList.add('hidden'); }
  });
  return {
    el: wrap, input,
    get: () => val,
    set: (v) => { val = v ?? ''; input.value = labelOf(val); },
    setOptions: (o) => { opts = o.map(norm); input.value = labelOf(val); },
  };
}

export function form(fields, values = {}) {
  const ctl = {}; // key -> {el, get, set, wrap}
  const wraps = [];
  // {type:'tab', label} starts a new tab pane; fields before the first tab marker (if any marker exists) go to an implicit first pane
  const hasTabs = fields.some((f) => f.type === 'tab');
  const panes = [];
  const newPane = (label, badge) => { const el = h('div', { class: 'fgrid ftab-pane' }); const btn = h('button', { type: 'button', class: 'ftab' }, label); panes.push({ el, btn, label }); return el; };
  const root = hasTabs ? h('div', { class: 'ftabs' }) : h('div', { class: 'fgrid' });
  let into = hasTabs ? null : root;
  const showPane = (i) => panes.forEach((p, j) => { p.el.classList.toggle('hidden', j !== i); p.btn.classList.toggle('on', j === i); });
  const cur = () => Object.fromEntries(Object.keys(ctl).map((k) => [k, ctl[k].get()]));
  const refreshShow = () => {
    const v = cur();
    for (const w of wraps) if (w.show) w.el.classList.toggle('hidden', !w.show(v));
  };
  for (const f of fields) {
    if (f.type === 'tab') { into = newPane(f.label); continue; }
    if (!into) into = newPane('General');
    if (f.type === 'section') { const s = h('div', { class: 'sec' }, f.label); into.append(s); wraps.push({ el: s, show: f.show, pane: panes.length - 1 }); continue; }
    const span = 's' + (f.span || 2);
    const init = f.key in values ? values[f.key] : f.default;
    let c;
    const lbl = f.type === 'checkbox' ? null : h('label', { class: 'lb' }, f.label, f.required ? h('span', { class: 'req' }, ' *') : null);
    if (f.type === 'select') {
      const sel = h('select', { disabled: f.readonly }, ...(f.required && !f.allowEmpty ? [] : [h('option', { value: '' }, f.emptyLabel ?? '—')]), ...f.options.map(norm).map((o) => h('option', { value: o.value, selected: String(o.value) === String(init ?? '') }, o.label)));
      if (init != null && init !== '' && ![...sel.options].some((o) => o.value === String(init))) sel.append(h('option', { value: init, selected: true }, init));
      sel.value = init ?? (f.required && !f.allowEmpty ? sel.options[0]?.value : '');
      sel.addEventListener('change', () => { f.onChange && f.onChange(sel.value, api); refreshShow(); });
      c = { el: sel, get: () => (sel.value === '' ? null : sel.value), set: (v) => (sel.value = v ?? '') };
    } else if (f.type === 'combo') {
      const cb = combo({ options: f.options, value: init, required: f.required, placeholder: f.placeholder, onChange: (v) => { f.onChange && f.onChange(v, api); refreshShow(); } });
      c = { el: cb.el, get: () => (cb.get() === '' ? null : cb.get()), set: cb.set, setOptions: cb.setOptions };
    } else if (f.type === 'textarea') {
      const t = h('textarea', { rows: f.rows || 3, placeholder: f.placeholder, readOnly: f.readonly }); t.value = init ?? '';
      c = { el: t, get: () => t.value.trim() || null, set: (v) => (t.value = v ?? '') };
    } else if (f.type === 'checkbox') {
      const cb = h('input', { type: 'checkbox', checked: !!init, disabled: f.readonly, id: 'f_' + f.key + Math.random().toString(36).slice(2, 6) });
      cb.addEventListener('change', () => { f.onChange && f.onChange(cb.checked, api); refreshShow(); });
      c = { el: h('label', { class: 'ck' }, cb, f.label), get: () => cb.checked, set: (v) => (cb.checked = !!v), input: cb };
    } else {
      const type = f.type === 'number' ? 'number' : f.type || 'text';
      const i = h('input', { type, placeholder: f.placeholder, readOnly: f.readonly, step: f.step || (type === 'number' ? 'any' : null), min: f.min, max: f.max, maxlength: f.maxlength || null, autocomplete: 'off' });
      i.value = init ?? '';
      i.addEventListener('input', () => { f.onChange && f.onChange(i.value, api); refreshShow(); });
      c = { el: i, get: () => (type === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value.trim() === '' ? null : i.value.trim()), set: (v) => (i.value = v ?? '') };
    }
    ctl[f.key] = { ...c, field: f };
    const wrap = h('div', { class: 'f ' + span }, lbl, c.el, f.hint ? h('div', { class: 'hint' }, f.hint) : null);
    wraps.push({ el: wrap, show: f.show, key: f.key, pane: panes.length - 1 });
    into.append(wrap);
  }
  if (hasTabs) { panes.forEach((p, i) => { p.btn.onclick = () => showPane(i); }); root.append(h('div', { class: 'ftab-bar' }, ...panes.map((p) => p.btn)), ...panes.map((p) => p.el)); showPane(0); }
  const api = {
    el: root, showPane, panes,
    get(opts = {}) {
      const out = {};
      for (const [k, c] of Object.entries(ctl)) {
        const hidden = c.field.show && !c.field.show(cur());
        const v = c.get();
        const bad = (msg) => { const e = new Error(msg); e.field = k; const w = wraps.find((x) => x.key === k); if (w) { if (hasTabs && w.pane >= 0) showPane(w.pane); w.el.classList.add('has-err'); const inp = w.el.querySelector('input,select,textarea'); if (inp) { inp.focus({ preventScroll: false }); inp.addEventListener('input', () => w.el.classList.remove('has-err'), { once: true }); inp.addEventListener('change', () => w.el.classList.remove('has-err'), { once: true }); } w.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } throw e; };
        if (!hidden && c.field.required && (v === null || v === '' || v === false) && c.field.type !== 'checkbox') bad(`${c.field.label} is required`);
        if (c.field.type === 'number' && v != null && c.field.min != null && v < c.field.min) bad(`${c.field.label} must be at least ${c.field.min}`);
        if (c.field.type === 'number' && v != null && c.field.max != null && v > c.field.max) bad(`${c.field.label} must be at most ${c.field.max}`);
        if (!c.field.readonly || opts.includeReadonly) out[k] = v;
      }
      return out;
    },
    set(k, v) { ctl[k]?.set(v); refreshShow(); },
    ctl,
  };
  refreshShow();
  return api;
}

// opens a modal containing a form; onSubmit(values) may throw to show an error inline
export function modalForm({ title, fields, values, submit = 'Save', size = 'wide', onSubmit, extra, buttons = [], aside = null }) {
  const f = form(fields, values);
  const body = aside ? h('div', { class: 'mf-split' }, h('div', { class: 'mf-main' }, f.el, extra || null), h('aside', { class: 'mf-aside' }, aside)) : h('div', {}, f.el, extra || null);
  return modal({
    title, body, size,
    buttons: [{ label: 'Cancel', onClick: () => {} }, ...buttons.map((b) => ({ ...b, onClick: (ctx) => b.onClick(ctx, f) })), { label: submit, cls: 'primary', onClick: async () => { await onSubmit(f.get(), f); } }],
  });
}
export { fail };
