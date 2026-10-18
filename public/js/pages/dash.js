// Home dashboard. The 14 analytic dashboards (My department / All departments) live in dashboards.js.
import { h, icon, get, money, num, compact, fdate, fdt, ago, today, qs, statusLabel, chip, initials } from '../util.js';
import { state, can } from '../state.js';
import { pageHead, card, link, kpiCard, barList, alertBox, emptyState, periodBar } from '../ui.js';
import { chartDefaults } from './equip.js';

export const pages = { dashboard: home, dash: (root, args) => import('./dashboards.js').then((m) => m.default(root, args.segs[0] || 'quotations', args.segs[1] || 'my')) };
export default (root, args) => pages[args.name](root, args);
const css = (v) => window.__css(v);
const QCOL = { draft: 'slate', checking: 'red', approval: 'orange', approved: 'green', declined: 'pink', confirmed: 'blue', part_confirmed: 'teal' };
const NOTE_ICON = { approval: 'inbox', finance: 'dollar', delivery: 'truck', schedule: 'clock', sales: 'file', equipment: 'tool', fleet: 'car', lab: 'flask', quality: 'award' };
const PAL = () => [css('--blue'), css('--teal'), css('--orange'), css('--purple'), css('--green'), css('--pink'), css('--amber'), css('--slate')];

const box = (title, canvas, small) => card(title, h('div', { class: 'chart-box' + (small ? ' sm' : '') }, canvas));
const baseOpts = (extra = {}) => ({ responsive: true, maintainAspectRatio: false, ...extra });

// ---------- home ----------
const tile = (label, value, sub, tone, ic, href) => h(href ? 'a' : 'div', { class: 'tile' + (href ? ' click' : ''), href: href || null, style: { '--tone': `var(--${tone})` } }, h('div', { class: 'bub' }, icon(ic)), h('div', { style: { minWidth: 0 } }, h('div', { class: 'tt' }, label), h('div', { class: 'tv' }, value), h('div', { class: 'ts' }, sub)));
const HERO_ART = `<svg class="art" viewBox="0 0 520 200" preserveAspectRatio="xMaxYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><circle cx="440" cy="70" r="130" fill="currentColor" opacity=".08"/><circle cx="500" cy="190" r="95" fill="currentColor" opacity=".1"/><circle cx="300" cy="30" r="28" fill="currentColor" opacity=".08"/>
<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".38"><path d="M90 150 C140 90 190 190 240 120 S340 60 390 120 S470 160 530 100"/><path d="M90 168 C140 108 190 208 240 138 S340 78 390 138 S470 178 530 118" opacity=".6"/><path d="M90 186 C140 126 190 226 240 156 S340 96 390 156 S470 196 530 136" opacity=".35"/></g>
<g transform="translate(372 34)"><path d="M32 0h36" stroke="currentColor" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M40 4v44L8 108a11 11 0 0 0 10 16h64a11 11 0 0 0 10-16L60 48V4" fill="rgba(255,255,255,.72)" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M20 92h60l14 22a8 8 0 0 1-7 12H13a8 8 0 0 1-7-12z" fill="currentColor" opacity=".55"/><circle cx="34" cy="76" r="4" fill="currentColor" opacity=".6"/><circle cx="52" cy="66" r="3" fill="currentColor" opacity=".5"/></g>
<g fill="currentColor" opacity=".55"><circle cx="332" cy="118" r="5"/><circle cx="486" cy="60" r="4"/><circle cx="512" cy="102" r="3"/></g></svg>`;

async function home(root) {
  const range = { from: '', to: '' };
  const body = h('div');
  const charts = [];
  const draw = async () => {
    charts.splice(0).forEach((c) => c.destroy());
    const [d, lab, notes, feed, tasks] = await Promise.all([get('/api/dashboard' + qs(range)), get('/api/lab/overview'), get('/api/notifications'), get('/api/feed'), get('/api/tasks?mine=1').catch(() => [])]);
    const C = await chartDefaults();
    const mk = (cv, cfg) => charts.push(new C(cv, cfg));
    const P = d.pipeline, eq = d.eqHealth;
    const cvs = {}; const cv = (k) => (cvs[k] = h('canvas'));
    const openTasks = tasks.filter((t) => t.status !== 'done').slice(0, 5);
    const pct = d.activity.total ? Math.round((100 * d.activity.done) / d.activity.total) : 0;
    const hour = new Date().getHours();
    const heroEl = h('div', { class: 'hero' }, h('div', { class: 'av' }, initials(state.me.full_name)),
      h('div', { class: 'body' }, h('h2', {}, `${hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'}, ${state.me.full_name.split(' ')[0]}`), h('div', { class: 'sub' }, `${notes.count ? `${notes.count} item(s) need your attention` : 'Everything is on track'} · ${lab.overdue} sample(s) overdue · ${eq.overdue} instrument(s) out of calibration`),
        h('div', { class: 'row wrap', style: { marginTop: '14px' } }, can('write') ? h('a', { class: 'btn primary', href: '#/quotations/new' }, icon('plus'), 'New quotation') : null, can('write') ? h('a', { class: 'btn', href: '#/samples?new=1' }, icon('flask'), 'Register sample') : null, h('a', { class: 'btn', href: '#/schedule' }, icon('cal'), 'Open schedule'))));
    heroEl.insertAdjacentHTML('beforeend', HERO_ART);
    body.replaceChildren(heroEl,
      h('div', { class: 'grid6', style: { margin: '16px 0' } },
        tile('Quoted', compact(d.quoted.value), `${d.quoted.n} quotations`, 'blue', 'file', '#/dash/quotations/my'),
        tile('Invoiced (net)', compact(d.sales.net), `${d.sales.n} approved bills`, 'amber', 'dollar', '#/dash/sales/my'),
        tile('Outstanding', compact(d.receivables.outstanding), d.receivables.overdue ? `${compact(d.receivables.overdue)} overdue` : 'nothing overdue', d.receivables.overdue ? 'red' : 'green', 'receipt', '#/financial?tab=receivables'),
        tile('Samples in lab', (lab.byStatus.in_storage || 0) + (lab.byStatus.in_testing || 0) + (lab.byStatus.registered || 0), `${lab.tests.to_review || 0} results to review`, 'teal', 'flask', '#/samples'),
        tile('Calibration', `${eq.valid + eq.due}/${eq.total}`, `${eq.overdue} overdue · ${eq.due} due soon`, eq.overdue ? 'red' : eq.due ? 'orange' : 'green', 'gauge', '#/calibration'),
        tile('Instruments online', eq.online, `${d.dataStats.datasets} datasets captured`, 'purple', 'radio', '#/datasets')),
      h('div', { class: 'grid2', style: { '--cols': '1.6fr 1fr', marginBottom: '16px' } },
        card('Overall progress', h('div', {}, h('div', { class: 'row', style: { marginBottom: '6px' } }, h('span', { class: 'muted' }, 'Activities completed'), h('span', { class: 'grow' }), h('span', { class: 'bigpct' }, pct + '%')), h('div', { class: 'chart-box' }, cv('prog'))), { actions: [h('small', { class: 'muted' }, 'Invoiced per month')] }),
        card('Work in progress', h('div', { class: 'col', style: { gap: '14px' } }, [['to_perform', 'To perform', 'blue'], ['to_report', 'To report', 'teal'], ['to_approve', 'To approve', 'orange'], ['to_deliver', 'To deliver', 'purple'], ['to_invoice', 'To invoice', 'red']].map(([k, l, tn]) => h('a', { href: '#/centre/pending?kind=' + k, style: { color: 'inherit', textDecoration: 'none' } }, h('div', { class: 'row', style: { marginBottom: '5px' } }, h('b', {}, l), h('span', { class: 'grow' }), h('b', {}, P[k].count), h('small', { class: 'muted' }, compact(P[k].amount))), h('div', { class: 'progress' }, h('i', { style: { width: Math.min(100, (P[k].count / Math.max(1, P.to_perform.count, P.to_report.count, P.to_approve.count, P.to_deliver.count, P.to_invoice.count)) * 100) + '%', background: `var(--${tn})` } }))))))),
      (() => { const ps = d.projectStates || {}; const won = (ps.completed || 0) + (ps.in_progress || 0) + (ps.not_started || 0); const pp = won ? Math.round((100 * (ps.completed || 0)) / won) : 0;
        return card('Projects · completed vs incomplete', h('div', { class: 'row gap-l wrap' }, h('div', { class: 'donut', style: { '--p': pp }, 'data-l': pp + '%' }),
          h('div', { class: 'col grow', style: { gap: '8px', minWidth: '220px' } },
            h('a', { class: 'row', href: '#/projects?state=completed', style: { color: 'inherit', textDecoration: 'none' } }, h('span', { class: 'chip green' }, 'Completed'), h('b', {}, ps.completed || 0), h('span', { class: 'muted grow' }, 'all work delivered & invoiced')),
            h('a', { class: 'row', href: '#/projects?state=in_progress', style: { color: 'inherit', textDecoration: 'none' } }, h('span', { class: 'chip blue' }, 'In progress'), h('b', {}, ps.in_progress || 0), h('span', { class: 'muted grow' }, 'work still outstanding')),
            h('a', { class: 'row', href: '#/projects?state=not_started', style: { color: 'inherit', textDecoration: 'none' } }, h('span', { class: 'chip gray' }, 'Not started'), h('b', {}, ps.not_started || 0), h('span', { class: 'muted grow' }, 'order raised, nothing performed')),
            h('a', { class: 'row', href: '#/projects?state=opportunity', style: { color: 'inherit', textDecoration: 'none' } }, h('span', { class: 'chip orange' }, 'Opportunities'), h('b', {}, ps.opportunity || 0), h('span', { class: 'muted grow' }, 'not yet won')))),
          { actions: [h('a', { class: 'btn sm', href: '#/projects?state=incomplete' }, 'See incomplete')] }); })(),
      h('div', { class: 'grid3', style: { marginBottom: '16px' } },
        card('Recent activity', h('div', {}, feed.slice(0, 7).map((f) => h('div', { class: 'act', style: { '--tone': 'var(--primary)' } }, h('div', { class: 'bub' }, icon({ create: 'plus', approve: 'check', update: 'edit', delete: 'trash', upload: 'upload', payment: 'dollar', revise: 'refresh' }[f.action] || 'activity')), h('div', {}, h('b', {}, f.username), ' ', f.action.replace(/-/g, ' '), ' ', f.entity, f.detail ? h('span', { class: 'muted' }, ' · ' + f.detail.slice(0, 26)) : null), h('small', {}, ago(f.ts)))))),
        card(`My work · ${notes.count}`, notes.items.length ? h('div', {}, notes.items.slice(0, 5).map((n) => h('a', { class: 'act sev-' + n.severity, href: n.href, style: { color: 'inherit', textDecoration: 'none' } }, h('div', { class: 'bub' }, icon(NOTE_ICON[n.kind] || 'info')), h('div', { style: { minWidth: 0 } }, h('b', {}, n.title), h('div', { class: 'muted', style: { fontSize: '12px' } }, n.detail))))) : emptyState('check', 'All caught up', 'Nothing needs your attention.')),
        card('My tasks & calibration', h('div', {}, openTasks.length ? openTasks.map((t) => h('div', { class: 'act' }, chip('prio', t.priority), h('span', {}, t.title), h('small', { style: t.overdue ? { color: 'var(--red)' } : null }, t.due_date ? fdate(t.due_date) : ''))) : h('div', { class: 'muted', style: { padding: '8px 0' } }, 'No open tasks assigned to you.'),
          d.calDue.length ? h('div', { style: { marginTop: '12px' } }, h('div', { class: 'fm-cat', style: { margin: '0 0 4px' } }, 'Calibration due'), d.calDue.slice(0, 3).map((e) => h('div', { class: 'act' }, h('span', { class: 'chip ' + (e.next_cal < today() ? 'red' : 'orange') }, fdate(e.next_cal)), link('#/equipment/' + e.id, `${e.asset_tag} · ${e.description}`)))) : null))),
      h('div', { class: 'grid2', style: { '--cols': '1.5fr 1fr', marginBottom: '16px' } }, box('Quoted vs invoiced vs collected (SAR)', cv('a')), box('Quotations by status', cv('b'))),
      h('div', { class: 'grid3' }, box('Sales by service group', cv('c'), true), box('Top customers (invoiced)', cv('d'), true), box('Samples by status', cv('e'), true)));
    const mo = d.monthly.map((m) => m.m);
    const colMonths = [...new Set([...mo, ...d.collections.map((c) => c.m)])].sort();
    const coll = Object.fromEntries(d.collections.map((c) => [c.m, c.amount]));
    const prim = css('--primary');
    const sales = d.monthly.map((m) => m.sales || 0);
    mk(cvs.prog, { type: 'bar', data: { labels: mo, datasets: [{ label: 'Invoiced', data: sales, backgroundColor: sales.map((_, i) => (i === sales.length - 1 ? prim : prim + '88')), borderRadius: 8, borderSkipped: false, maxBarThickness: 34 }] }, options: baseOpts({ plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${money(c.raw)} SAR` } } }, scales: { y: { ticks: { callback: (v) => compact(v) }, beginAtZero: true, grid: { drawBorder: false } }, x: { grid: { display: false } } } }) });
    mk(cvs.a, { type: 'bar', data: { labels: colMonths, datasets: [{ label: 'Quoted', data: colMonths.map((m) => (d.monthly.find((x) => x.m === m) || {}).quoted || 0), backgroundColor: css('--blue') + 'b0', borderRadius: 6 }, { label: 'Invoiced', data: colMonths.map((m) => (d.monthly.find((x) => x.m === m) || {}).sales || 0), backgroundColor: prim, borderRadius: 6 }, { label: 'Collected', type: 'line', data: colMonths.map((m) => coll[m] || 0), borderColor: css('--amber'), backgroundColor: css('--amber'), tension: 0.35, pointRadius: 3 }] }, options: baseOpts({ scales: { y: { ticks: { callback: (v) => compact(v) }, beginAtZero: true }, x: { grid: { display: false } } }, plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${money(c.raw)} SAR` } } } }) });
    mk(cvs.b, { type: 'doughnut', data: { labels: d.quoteStatus.map((s) => statusLabel('quote', s.status)), datasets: [{ data: d.quoteStatus.map((s) => s.n), backgroundColor: d.quoteStatus.map((s) => css('--' + (QCOL[s.status] || 'slate'))), borderWidth: 3, borderColor: css('--panel') }] }, options: baseOpts({ cutout: '64%', plugins: { legend: { position: 'right' } } }) });
    mk(cvs.c, { type: 'bar', data: { labels: d.byService.map((s) => s.grp), datasets: [{ data: d.byService.map((s) => s.sales), backgroundColor: css('--teal'), borderRadius: 6 }] }, options: baseOpts({ scales: { y: { ticks: { callback: (v) => compact(v) }, beginAtZero: true }, x: { grid: { display: false } } }, plugins: { legend: { display: false } } }) });
    mk(cvs.d, { type: 'bar', data: { labels: d.byCustomer.map((s) => (s.customer.length > 22 ? s.customer.slice(0, 21) + '…' : s.customer)), datasets: [{ data: d.byCustomer.map((s) => s.sales), backgroundColor: css('--purple'), borderRadius: 6 }] }, options: baseOpts({ indexAxis: 'y', scales: { x: { ticks: { callback: (v) => compact(v) }, beginAtZero: true } }, plugins: { legend: { display: false } } }) });
    const ss = Object.entries(lab.byStatus);
    mk(cvs.e, { type: 'doughnut', data: { labels: ss.map(([k]) => statusLabel('sample', k)), datasets: [{ data: ss.map(([, v]) => v), backgroundColor: ss.map(([k]) => css('--' + ({ registered: 'slate', in_storage: 'blue', in_testing: 'orange', tested: 'purple', reviewed: 'green', disposed: 'pink', returned: 'teal' }[k] || 'slate'))), borderWidth: 3, borderColor: css('--panel') }] }, options: baseOpts({ cutout: '62%', plugins: { legend: { position: 'right' } } }) });
  };
  root.append(h('div', { style: { marginBottom: '12px', display: 'flex', justifyContent: 'flex-end' } }, periodBar((f, t) => { range.from = f || '2000-01-01'; range.to = t; draw().catch(() => {}); })), body);
  await draw();
}
