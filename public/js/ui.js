// Small layout helpers shared by the pages.
import { h, icon, fdt, get, post, del, toast, fail, ago, initials, spark, money, compact, printPage } from './util.js';
import { state } from './state.js';
import { openFiles } from './files.js';

export function pageHead({ title, sub, crumbs, actions = [], chips = [], noPrint = false }) {
  return h('div', {},
    crumbs ? h('div', { class: 'crumbs' }, ...crumbs.flatMap((c, i) => [i ? ' / ' : '', c.href ? h('a', { href: c.href }, c.label) : c.label])) : null,
    h('div', { class: 'page-head' },
      h('div', { class: 'grow' }, h('div', { class: 'row wrap' }, window.__pageIcon && !crumbs ? h('span', { class: 'ph-ic', style: { '--tone': window.__pageIcon.tone } }, icon(window.__pageIcon.icon)) : null, h('h2', {}, title), ...chips), sub ? h('div', { class: 'sub' }, sub) : null),
      h('div', { class: 'row wrap gap-s' }, ...actions.filter(Boolean), noPrint ? null : h('button', { class: 'btn ghost', type: 'button', title: 'Print this page', 'aria-label': 'Print this page', onclick: printPage }, icon('print'), h('span', { class: 'pr-l' }, 'Print')))));
}
export const btn = (label, ic, onClick, cls = '', extra = {}) => h('button', { class: 'btn ' + cls, type: 'button', onclick: onClick, ...extra }, ic ? icon(ic) : null, label);
export const kv = (pairs) => h('dl', { class: 'kv' }, pairs.filter((p) => p && p[1] != null && p[1] !== '').flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
export const card = (title, body, { actions, flush, cls = '' } = {}) => h('div', { class: `card ${flush ? 'flush' : ''} ${cls}` }, title ? h('div', { class: 'card-h' }, h('span', { class: 'grow' }, title), ...(actions || [])) : null, h('div', { class: 'card-b' }, body));
export const printBtn = (kind, id, label = 'Preview / Print') => h('a', { class: 'btn', href: `/print/${kind}/${id}`, target: '_blank', rel: 'noopener' }, icon('print'), label);
export const filesBtn = (entity, id, title, label = 'Files', onChange) => btn(label, 'clipx', () => openFiles(entity, id, title, onChange));
export const link = (href, text) => h('a', { href }, text);
export const alertBox = (kind, ...kids) => h('div', { class: 'alert ' + kind }, ...kids);

// approval timeline: steps = [{label, who, when, state: done|cur|bad|todo, note}]
export function timeline(steps) {
  return h('div', { class: 'steps' }, steps.map((s) => h('div', { class: 'step ' + (s.state || '') }, h('div', { class: 'dot' }, s.state === 'done' ? '✓' : s.state === 'bad' ? '✕' : ''),
    h('div', {}, h('b', {}, s.label), s.who ? h('small', {}, `${s.who}${s.when ? ' · ' + fdt(s.when) : ''}`) : h('small', {}, s.hint || 'Pending'), s.note ? h('div', { style: { marginTop: '3px', color: 'var(--red)', fontSize: '12.5px' } }, s.note) : null))));
}
export const periodBar = (onChange, { from, to } = {}) => {
  const today = new Date().toISOString().slice(0, 10);
  const mk = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const f = h('input', { type: 'date', class: 'inp sm', value: from || '' }), t = h('input', { type: 'date', class: 'inp sm', value: to || '' });
  const set = (a, b) => { f.value = a; t.value = b; onChange(f.value, t.value); };
  return h('div', { class: 'row wrap gap-s periodbar' }, h('span', { class: 'muted pb-l' }, 'Period'), f, h('span', { class: 'muted pb-l' }, 'to'), t,
    h('button', { class: 'btn sm', onclick: () => set(mk(7), today) }, '7 days'), h('button', { class: 'btn sm', onclick: () => set(mk(30), today) }, '30 days'), h('button', { class: 'btn sm', onclick: () => set(mk(90), today) }, '90 days'),
    h('button', { class: 'btn sm', onclick: () => set(today.slice(0, 4) + '-01-01', today) }, 'This year'), h('button', { class: 'btn sm', onclick: () => set('', '') }, 'All time'),
    h('button', { class: 'btn sm primary', onclick: () => onChange(f.value, t.value) }, 'Apply'));
};

// discussion thread on any record
export function commentsPanel(entity, id, { title = 'Discussion' } = {}) {
  const list = h('div'), ta = h('textarea', { class: 'inp', rows: 2, placeholder: 'Write a comment… (visible to everyone with access)', maxlength: 2000 });
  const load = async () => {
    let rows = []; try { rows = await get(`/api/comments?entity=${entity}&entity_id=${id}`); } catch (e) { return; }
    list.replaceChildren(...(rows.length ? rows.map((c) => h('div', { class: 'cmt' }, h('div', { class: 'avatar' }, initials(c.full_name || c.author)), h('div', { class: 'grow' }, h('div', {}, h('b', {}, c.full_name || c.author), h('small', { class: 'muted', style: { marginLeft: '8px' } }, ago(c.created_at)), (c.author === state.me.username || state.me.role === 'admin') ? h('button', { class: 'btn ghost sm', style: { float: 'right', padding: '0 6px' }, title: 'Delete', onclick: async () => { try { await del('/api/comments/' + c.id); load(); } catch (e) { fail(e); } } }, icon('x')) : null), h('p', {}, c.body)))) : [h('div', { class: 'muted', style: { padding: '6px 0' } }, 'No comments yet.')]));
  };
  const post_ = async () => { if (!ta.value.trim()) return; try { await post('/api/comments', { entity, entity_id: id, body: ta.value }); ta.value = ''; load(); } catch (e) { fail(e); } };
  ta.addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') post_(); });
  load();
  return card(title, h('div', {}, list, h('div', { style: { marginTop: '8px' } }, ta, h('div', { class: 'row', style: { marginTop: '8px', justifyContent: 'flex-end' } }, h('small', { class: 'muted' }, 'Ctrl/⌘ + Enter to post'), btn('Post comment', 'send', post_, 'primary sm')))));
}
export const kpiCard = (label, value, sub, tone = 'blue', { href, spark: sp, onclick } = {}) => {
  const el = h(href ? 'a' : 'div', { class: 'card kpi' + (href || onclick ? ' click' : ''), href: href || null, onclick, style: { '--c': `var(--${tone})` } }, h('div', { class: 'l' }, label), h('div', { class: 'v' }, value), sub ? h('div', { class: 's' }, sub) : null);
  if (sp && sp.length) el.append(spark(sp, `var(--${tone})`));
  return el;
};
// horizontal bar list: rows = [{label, value, text?}]
export const barList = (rows, { tone = 'primary', max, fmt = (v) => v } = {}) => {
  const m = max || Math.max(1, ...rows.map((r) => r.value));
  return h('div', { class: 'col', style: { gap: '9px' } }, rows.length ? rows.map((r) => h('div', { class: 'hbar' }, h('div', { class: 't', title: r.label }, r.label), h('div', { class: 'progress' }, h('i', { style: { width: Math.max(2, (r.value / m) * 100) + '%', background: `var(--${r.tone || tone})` } })), h('b', {}, r.text ?? fmt(r.value)))) : [h('div', { class: 'muted' }, 'No data')]);
};
export const copyText = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); } catch (_) { toast('Copy failed: select the text and copy manually', 'err'); } };
export const emptyState = (ic, title, text, action) => h('div', { class: 'empty' }, h('div', { style: { color: 'var(--muted)', opacity: .6 } }, icon(ic, 34)), h('h3', { style: { margin: '8px 0 4px', color: 'var(--ink)' } }, title), h('p', { style: { margin: '0 0 12px' } }, text), action || null);
