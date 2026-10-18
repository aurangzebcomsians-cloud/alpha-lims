// Excel-style data grid: quick find, column filters (type ">100" on numbers), sorting, paging, totals, CSV export.
import { h, icon, chip, statusLabel, money, num, fdate, downloadCsv, printTable } from './util.js';
import { state } from './state.js';

export function grid(opts) {
  const { columns, onOpen, exportName, toolbar = [], rowClass, selectable = false, empty = 'No records found', filters = true, onSelect } = opts;
  let rows = opts.rows || [];
  let pageSize = opts.pageSize || 25;
  const st = { find: '', filters: {}, sort: opts.sort || null, page: 0, sel: new Set() };
  const idOf = (r) => (opts.rowId ? opts.rowId(r) : r.id);

  const raw = (c, r) => (c.value ? c.value(r) : r[c.key]);
  const text = (c, r) => {
    const v = raw(c, r);
    if (v == null) return '';
    if (c.chip) return statusLabel(c.chip, v);
    if (c.type === 'bool') return v ? 'yes' : 'no';
    return String(v);
  };
  const matchFilter = (c, r, f) => {
    const t = text(c, r).toLowerCase();
    if (c.chip) return String(raw(c, r)) === f;
    if (c.type === 'bool') return (f === 'yes') === !!raw(c, r);
    const m = /^\s*([<>]=?)\s*(-?[\d.,]+)\s*$/.exec(f);
    if (m && (c.type === 'num' || c.type === 'money')) {
      const a = Number(raw(c, r)), b = Number(m[2].replace(/,/g, ''));
      return m[1] === '>' ? a > b : m[1] === '>=' ? a >= b : m[1] === '<' ? a < b : a <= b;
    }
    return t.includes(f.toLowerCase());
  };
  const visible = () => {
    let out = rows;
    const q = st.find.trim().toLowerCase();
    if (q) out = out.filter((r) => columns.some((c) => text(c, r).toLowerCase().includes(q)));
    for (const [k, f] of Object.entries(st.filters)) { if (!f) continue; const c = columns.find((x) => x.key === k); out = out.filter((r) => matchFilter(c, r, f)); }
    if (st.sort) {
      const c = columns.find((x) => x.key === st.sort.key), d = st.sort.dir;
      out = [...out].sort((a, b) => {
        let x = c.sortValue ? c.sortValue(a) : raw(c, a), y = c.sortValue ? c.sortValue(b) : raw(c, b);
        if (x == null) x = ''; if (y == null) y = '';
        const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
        return d * r;
      });
    }
    return out;
  };

  const cell = (c, r) => {
    const v = raw(c, r);
    if (c.render) return c.render(r);
    if (c.chip) return v == null || v === '' ? '' : chip(c.chip, v);
    if (c.type === 'money') return money(v);
    if (c.type === 'num') return num(v);
    if (c.type === 'date') return fdate(v);
    if (c.type === 'bool') return v ? '✔' : '';
    return v == null ? '' : String(v);
  };

  const tbody = h('tbody'), tfoot = h('tfoot'), info = h('span'), pager = h('div', { class: 'pg' });
  const selAll = selectable ? h('input', { type: 'checkbox', title: 'Select all on this page' }) : null;
  const filterInputs = {};
  const headCells = [];
  if (selectable) headCells.push(h('th', { style: { width: '34px' } }, selAll));
  columns.forEach((c) => headCells.push(h('th', { class: c.type === 'num' || c.type === 'money' ? 'num' : '', style: c.w ? { minWidth: c.w + 'px' } : null, onclick: () => {
    st.sort = st.sort && st.sort.key === c.key ? { key: c.key, dir: -st.sort.dir } : { key: c.key, dir: 1 }; st.page = 0; draw();
  } }, c.label, h('span', { class: 'arr', 'data-k': c.key }))));
  const filterRow = h('tr', { class: 'filters' });
  if (selectable) filterRow.append(h('th'));
  columns.forEach((c) => {
    let inp;
    if (c.chip) {
      const opts2 = [...new Set(rows.map((r) => raw(c, r)).filter((v) => v != null && v !== ''))];
      inp = h('select', {}, h('option', { value: '' }, 'All'), ...opts2.map((v) => h('option', { value: v }, statusLabel(c.chip, v))));
      inp.onchange = () => { st.filters[c.key] = inp.value; st.page = 0; draw(); };
    } else if (c.type === 'bool') {
      inp = h('select', {}, h('option', { value: '' }, 'All'), h('option', { value: 'yes' }, 'Yes'), h('option', { value: 'no' }, 'No'));
      inp.onchange = () => { st.filters[c.key] = inp.value; st.page = 0; draw(); };
    } else {
      inp = h('input', { placeholder: c.type === 'num' || c.type === 'money' ? '> 100' : 'filter…' });
      let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.filters[c.key] = inp.value; st.page = 0; draw(); }, 180); };
    }
    filterInputs[c.key] = inp;
    filterRow.append(h('th', {}, c.nofilter ? null : inp));
  });

  const findInput = h('input', { placeholder: 'Quick find…', 'aria-label': 'Quick find' });
  let ft; findInput.oninput = () => { clearTimeout(ft); ft = setTimeout(() => { st.find = findInput.value; st.page = 0; draw(); }, 160); };
  const sizeSel = h('select', { class: 'inp sm', title: 'Rows per page' }, ...[25, 50, 100, 1000].map((n) => h('option', { value: n, selected: n === pageSize }, n === 1000 ? 'All' : n + ' / page')));
  sizeSel.onchange = () => { pageSize = Number(sizeSel.value); st.page = 0; draw(); };
  const clearBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => { st.find = ''; st.filters = {}; findInput.value = ''; Object.values(filterInputs).forEach((i) => (i.value = '')); st.page = 0; draw(); } }, icon('x'), 'Clear filters');

  const plain = (c, r) => {
    if (c.render) { const n = c.render(r); const t = n instanceof Node ? n.textContent : String(n ?? ''); return t.trim(); }
    const v = raw(c, r);
    if (v == null || v === '') return '';
    if (c.chip) return statusLabel(c.chip, v);
    if (c.type === 'money') return money(v);
    if (c.type === 'num') return num(v);
    if (c.type === 'date') return fdate(v);
    if (c.type === 'bool') return v ? 'Yes' : 'No';
    return String(v);
  };
  function doPrint() {
    const cols = columns.filter((c) => !c.noexport);
    const rowsOut = visible();
    const filt = [st.find ? `Find "${st.find}"` : '', ...Object.entries(st.filters).filter(([, v]) => v).map(([k, v]) => `${(columns.find((c) => c.key === k) || {}).label || k}: ${v}`)].filter(Boolean).join(' · ');
    const title = opts.printTitle || (document.querySelector('.page-head h2') || {}).textContent || exportName || 'List';
    printTable({ title, subtitle: filt || 'All records', company: (state.meta && state.meta.settings.company_name) || 'Alpha', user: state.me ? state.me.full_name : '', landscape: cols.length > 6,
      heads: cols.map((c) => ({ label: c.label, num: c.type === 'num' || c.type === 'money' })), rows: rowsOut.map((r) => cols.map((c) => plain(c, r))),
      totals: cols.some((c) => c.total) ? cols.map((c, i) => (c.total ? (c.type === 'money' ? money : num)(rowsOut.reduce((s2, r) => s2 + (Number(raw(c, r)) || 0), 0)) : i === 0 ? 'Total' : '')) : null });
  }
  const bar = h('div', { class: 'dg-bar' },
    ...toolbar,
    h('span', { class: 'grow' }),
    h('div', { class: 'find' }, icon('search'), findInput),
    clearBtn,
    exportName ? h('button', { class: 'btn sm', type: 'button', onclick: () => downloadCsv(exportName, columns.filter((c) => !c.noexport), visible()) }, icon('download'), 'Export CSV') : null,
    h('button', { class: 'btn sm', type: 'button', title: 'Print this list (all filtered rows)', onclick: () => (opts.onPrint ? opts.onPrint(visible()) : doPrint()) }, icon('print'), opts.printLabel || 'Print'),
    h('button', { class: 'btn sm', type: 'button', title: 'Reload data', onclick: () => api_.reload && api_.reload() }, icon('refresh')));

  const el = h('div', { class: 'dg' }, bar,
    h('div', { class: 'dg-scroll' }, h('table', {}, h('thead', {}, h('tr', {}, headCells), filters ? filterRow : null), tbody, tfoot)),
    h('div', { class: 'dg-foot' }, info, sizeSel, pager));

  function draw() {
    const all = visible();
    const pages = Math.max(1, Math.ceil(all.length / pageSize));
    if (st.page >= pages) st.page = pages - 1;
    const slice = all.slice(st.page * pageSize, st.page * pageSize + pageSize);
    el.querySelectorAll('.arr').forEach((a) => (a.textContent = st.sort && st.sort.key === a.dataset.k ? (st.sort.dir > 0 ? '▲' : '▼') : ''));
    tbody.replaceChildren();
    if (!slice.length) tbody.append(h('tr', {}, h('td', { colspan: columns.length + (selectable ? 1 : 0), class: 'none' }, h('div', { style: { opacity: 0.5, marginBottom: '6px' } }, icon(rows.length ? 'search' : 'inbox', 30)), h('b', { style: { color: 'var(--ink)' } }, rows.length ? 'No records match your filters' : 'Nothing here yet'), h('div', {}, rows.length ? 'Try clearing a filter or the quick find box.' : empty))));
    for (const r of slice) {
      const cb = selectable ? h('input', { type: 'checkbox', checked: st.sel.has(idOf(r)), onclick: (e) => { e.stopPropagation(); e.target.checked ? st.sel.add(idOf(r)) : st.sel.delete(idOf(r)); tr.classList.toggle('sel', e.target.checked); onSelect && onSelect(api_.selected()); } }) : null;
      const tr = h('tr', { class: [onOpen ? 'clk' : '', st.sel.has(idOf(r)) ? 'sel' : '', rowClass ? rowClass(r) : ''].join(' ').trim() });
      if (selectable) tr.append(h('td', {}, cb));
      for (const c of columns) tr.append(h('td', { class: c.type === 'num' || c.type === 'money' ? 'num' : c.cls || '', title: c.render ? null : text(c, r) }, cell(c, r)));
      if (onOpen) tr.addEventListener('click', (e) => { if (e.target.closest('a,button,input,select')) return; onOpen(r); });
      tbody.append(tr);
    }
    tfoot.replaceChildren();
    if (columns.some((c) => c.total)) {
      tfoot.append(h('tr', {}, selectable ? h('td') : null, ...columns.map((c, i) => h('td', { class: c.type === 'num' || c.type === 'money' ? 'num' : '' },
        c.total ? (c.type === 'money' ? money : num)(all.reduce((s, r) => s + (Number(raw(c, r)) || 0), 0)) : i === 0 ? 'Total' : ''))));
    }
    info.textContent = `${all.length} of ${rows.length} record${rows.length === 1 ? '' : 's'}${st.sel.size ? ` · ${st.sel.size} selected` : ''}`;
    pager.replaceChildren(
      h('button', { class: 'btn sm', disabled: st.page === 0, onclick: () => { st.page--; draw(); } }, '‹ Prev'),
      h('span', {}, ` ${st.page + 1} / ${pages} `),
      h('button', { class: 'btn sm', disabled: st.page >= pages - 1, onclick: () => { st.page++; draw(); } }, 'Next ›'));
    if (selAll) { selAll.checked = slice.length > 0 && slice.every((r) => st.sel.has(idOf(r))); selAll.onclick = () => { slice.forEach((r) => (selAll.checked ? st.sel.add(idOf(r)) : st.sel.delete(idOf(r)))); draw(); onSelect && onSelect(api_.selected()); }; }
  }
  const api_ = {
    el,
    setRows(r) { rows = r; st.sel = new Set([...st.sel].filter((id) => r.some((x) => idOf(x) === id))); draw(); onSelect && onSelect(api_.selected()); },
    selected: () => rows.filter((r) => st.sel.has(idOf(r))),
    visible,
    clearSelection() { st.sel.clear(); draw(); },
    reload: null,
  };
  draw();
  return api_;
}
