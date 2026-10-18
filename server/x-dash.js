'use strict';
// Dashboards v2: one data-driven engine. Every dashboard is a list of widgets (kpi / bar / pie / pivot / treemap / list) computed from the same
// filtered "fact" rows, so the right-hand cross-filter lists and the date strip reflect on every widget at once.
const { q, getSetting } = require('./db');
const A = require('./auth');
const { resolver } = require('./x-activities');

const { HttpError } = A;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sum = (rows, f) => rows.reduce((s, x) => s + (Number(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
const ym = (d) => String(d || '').slice(0, 7);
const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const day = (d) => new Date(d + 'T00:00:00Z').getTime();
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const todayIso = () => new Date().toISOString().slice(0, 10);
const uniq = (a) => [...new Set(a)];
const hoursBetween = (a, b) => (a && b ? (new Date(String(b).replace(' ', 'T') + 'Z') - new Date(String(a).replace(' ', 'T') + 'Z')) / 36e5 : null);

const REPORT_LABEL = { created: 'Draft', submitted: 'Under checking', checked: 'Awaiting approval', approved: 'Approved', declined: 'Declined' };
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (m) => `${MONTH_NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const monthsBetween = (from, to) => { const out = []; let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7)); const ey = Number(to.slice(0, 4)), em = Number(to.slice(5, 7)); while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}`); if (++m > 12) { m = 1; y++; } if (out.length > 60) break; } return out; };

// ---------- widget constructors ----------
const kpi = (id, title, value, o = {}) => ({ id, type: 'kpi', title, value, format: 'num', w: 3, ...o });
const bar = (id, title, labels, datasets, o = {}) => ({ id, type: 'bar', title, labels, datasets, format: 'num', w: 6, ...o });
const pie = (id, title, sets, o = {}) => ({ id, type: 'pie', title, sets, w: 6, ...o });
const pivot = (id, title, columns, rows, o = {}) => ({ id, type: 'pivot', title, columns, rows, w: 6, ...o });
const treemap = (id, title, items, o = {}) => ({ id, type: 'treemap', title, items, format: 'money', w: 6, ...o });
const listW = (id, title, columns, rows, o = {}) => ({ id, type: 'list', title, columns, rows: rows.slice(0, o.limit || 150), total: rows.length, w: 12, ...o });

// grouped counts -> { labels, keys, data }
function tally(rows, keyOf, labelOf, valOf = () => 1, o = {}) {
  const m = new Map();
  for (const r of rows) for (const k of [].concat(keyOf(r))) { if (k == null) continue; const e = m.get(k) || { key: k, label: labelOf ? labelOf(r, k) : String(k), v: 0 }; e.v += Number(valOf(r)) || 0; m.set(k, e); }
  let a = [...m.values()].sort((x, y) => (o.order ? o.order(x, y) : y.v - x.v));
  if (o.top) a = a.slice(0, o.top);
  return { labels: a.map((x) => x.label), keys: a.map((x) => x.key), data: a.map((x) => r2(x.v)) };
}
// tree pivot: levels = [(row)=>[key,label], ...]; cols = [{label, format, fn(rows)}]
function pivotRows(rows, levels, cols, o = {}) {
  const out = [];
  const walk = (rs, lvl, parent) => {
    if (lvl >= levels.length) return;
    const m = new Map();
    for (const r of rs) { const [k, l] = levels[lvl](r); const e = m.get(k) || { k, l, rs: [] }; e.rs.push(r); m.set(k, e); }
    const groups = [...m.values()].sort((a, b) => (o.sort ? o.sort(a, b) : cols[o.sortCol ?? 0].fn(b.rs) - cols[o.sortCol ?? 0].fn(a.rs)));
    for (const g of groups) {
      const key = `${parent}/${g.k}`;
      out.push({ key, parent, label: g.l, level: lvl, hasChildren: lvl + 1 < levels.length, cells: cols.map((c) => r2(c.fn(g.rs))) });
      walk(g.rs, lvl + 1, key);
    }
  };
  walk(rows, 0, '');
  if (o.grand !== false) out.push({ key: '#grand', parent: '', label: 'Grand Total', level: 0, total: true, cells: cols.map((c) => r2(c.fn(rows))) });
  return out;
}

// ---------- dimensions available for cross filtering ----------
const DIMS = {
  customers: { label: 'Customers', get: (f) => [[f.customer_id, f.customer_name]] },
  projects: { label: 'Projects', get: (f) => [[f.project_id, f.project_name]] },
  sample_types: { label: 'Sample type', get: (f) => (f.sample_types && f.sample_types.length ? f.sample_types : ['(none)']).map((x) => [x, x]) },
  rfi: { label: 'RFI / WIR / Sender', get: (f) => [[f.rfi || '(none)', f.rfi || '(none)']] },
  services: { label: 'Test & Services', get: (f) => (f.services ? f.services : [[f.service_id, f.service_desc]]) },
  service_types: { label: 'Service type', get: (f) => (f.service_groups ? f.service_groups.map((g) => [g, g]) : [[f.service_group || '(none)', f.service_group || '(none)']]) },
  category: { label: 'Category', get: (f) => [[f.category || '(none)', f.category || '(none)']] },
  activity_status: { label: 'Activity status', get: (f) => [[f.activity_status, f.activity_status]] },
  action_required: { label: 'Action required', get: (f) => [[f.action_required, f.action_required]] },
  declined: { label: 'Declined', get: (f) => [[f.declined, f.declined]] },
  report_status: { label: 'Report status', get: (f) => [[f.report_status || 'none', f.report_status ? REPORT_LABEL[f.report_status] || f.report_status : '(no report)']] },
};
function optionsFor(facts, dimKey) {
  const m = new Map();
  for (const f of facts) for (const [v, l] of DIMS[dimKey].get(f)) { const e = m.get(String(v)) || { value: String(v), label: String(l ?? v), count: 0 }; e.count++; m.set(String(v), e); }
  return [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 300);
}
function applyFilters(facts, sel) {
  let out = facts;
  for (const [k, vals] of Object.entries(sel)) {
    if (!vals.length || !DIMS[k]) continue;
    const set = new Set(vals.map(String));
    out = out.filter((f) => DIMS[k].get(f).some(([v]) => set.has(String(v))));
  }
  return out;
}

// ---------- fact loaders ----------
function deriveActivity(f) {
  f.qty = f.actual_qty ?? f.quantity ?? 0;
  f.planned = (f.quantity || 0) * (f.unit_price || 0);
  f.amount = f.planned;
  f.performed = !!f.actual_end;
  f.sample_types = f.sample_types ? String(f.sample_types).split(',') : [];
  f.activity_status = !f.performed ? 'Activity Not Started' : !f.report_id ? 'Report Not Created' : f.report_status === 'approved' ? 'Approved Final Report' : 'Approval In Progress';
  f.action_required = !f.performed ? 'Perform Activity' : !f.report_id ? 'Create Original' : ({ created: 'Submit for Approval', submitted: 'Check Report', checked: 'Approve Report', declined: 'Revise Report', approved: 'No Action Required' })[f.report_status] || 'No Action Required';
  f.declined = f.report_status === 'declined' || (f.report_id && f.declined_by && f.report_status !== 'approved') ? 'Yes' : 'No';
  f.stage = !f.performed ? 'Not started' : !f.report_id ? 'Report not created' : ({ created: 'Draft', submitted: 'Submitted', checked: 'Checked', approved: 'Approved', declined: 'Declined' })[f.report_status] || f.report_status;
  return f;
}
function loadActivities({ dateExpr, from, to, dept }) {
  const c = resolver();
  const rows = q.all(`SELECT i.id, i.service_id, i.description service_desc, i.service_group, i.quantity, i.actual_qty, i.unit_price, i.sched_start, i.sched_end, i.actual_start, i.actual_end, i.invoiced, i.performed_by emp_id,
      o.id order_id, o.number order_number, o.order_date, o.category, p.id project_id, p.name project_name, cu.id customer_id, cu.name customer_name, ${c.rfi} rfi, e.first_name || ' ' || e.last_name emp,
      r.id report_id, r.number report_number, r.status report_status, r.report_date, r.created_by, r.created_at report_created_at, r.submitted_by, r.submitted_at, r.checked_by, r.checked_at, r.approved_by, r.approved_at, r.declined_by, r.delivered,
      (SELECT group_concat(DISTINCT sm.sample_type) FROM samples sm WHERE sm.item_id=i.id) sample_types, (SELECT sm.code FROM samples sm WHERE sm.item_id=i.id ORDER BY sm.id LIMIT 1) sample_no,
      ${dateExpr} dt
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers cu ON cu.id=p.customer_id LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id
    WHERE ${dateExpr} >= ? AND ${dateExpr} <= ?${dept ? " AND COALESCE(p.department,'Geophysical') = ?" : ''} AND i.quantity > 0`, from, to + ' 23:59:59', ...(dept ? [dept] : []));
  return rows.map(deriveActivity);
}
function loadSamples({ from, to, dept }) {
  return q.all(`SELECT sm.id, sm.sample_type, sm.status, sm.item_id, p.id project_id, p.name project_name, cu.id customer_id, cu.name customer_name, COALESCE(sm.received_at, sm.collected_at, sm.created_at) dt,
      (SELECT COUNT(*) FROM sample_tests t WHERE t.sample_id=sm.id) tests
    FROM samples sm JOIN projects p ON p.id=sm.project_id JOIN customers cu ON cu.id=p.customer_id
    WHERE COALESCE(sm.received_at, sm.collected_at, sm.created_at) >= ? AND COALESCE(sm.received_at, sm.collected_at, sm.created_at) <= ?${dept ? " AND COALESCE(p.department,'Geophysical') = ?" : ''}`, from, to + ' 23:59:59', ...(dept ? [dept] : []))
    .map((s) => ({ ...s, sample_types: [s.sample_type] }));
}
function loadQuotations({ from, to, dept }) {
  const rows = q.all(`SELECT x.id, x.number, x.rev, x.status, x.total, x.quote_date, x.created_at, x.submitted_at, x.checked_at, x.approved_at, x.checked_by, x.approved_by, x.subject, p.id project_id, p.name project_name, p.project_type, cu.id customer_id, cu.name customer_name
    FROM quotations x JOIN projects p ON p.id=x.project_id JOIN customers cu ON cu.id=p.customer_id
    WHERE x.is_latest=1 AND x.quote_date >= ? AND x.quote_date <= ?${dept ? " AND COALESCE(p.department,'Geophysical') = ?" : ''}`, from, to + ' 23:59:59', ...(dept ? [dept] : []));
  const lines = new Map();
  for (const l of q.all('SELECT l.quotation_id qid, l.service_id, COALESCE(s.description, l.description) d, s.service_group g, l.quantity*l.unit_price total FROM quotation_lines l LEFT JOIN services s ON s.id=l.service_id')) (lines.get(l.qid) || lines.set(l.qid, []).get(l.qid)).push(l);
  return rows.map((x) => { const ls = (lines.get(x.id) || []).filter((l) => l.service_id); return { ...x, services: ls.map((l) => [l.service_id, l.d]), service_groups: uniq(ls.map((l) => l.g).filter(Boolean)), lines: lines.get(x.id) || [] }; });
}
function loadInvoiceLines({ from, to, dept }) {
  const c = resolver();
  return q.all(`SELECT l.id, l.invoice_id, l.line_total, v.number invoice_number, v.inv_date, v.discount_pct, v.vat_pct, v.status, v.total invoice_total, p.id project_id, p.name project_name, p.project_type, cu.id customer_id, cu.name customer_name,
      i.service_id, i.description service_desc, i.service_group, ${c.rfi} rfi, o.category,
      (SELECT group_concat(DISTINCT sm.sample_type) FROM samples sm WHERE sm.item_id=i.id) sample_types
    FROM invoice_lines l JOIN invoices v ON v.id=l.invoice_id JOIN projects p ON p.id=v.project_id JOIN customers cu ON cu.id=p.customer_id
    LEFT JOIN order_items i ON i.id=l.order_item_id LEFT JOIN orders o ON o.id=i.order_id
    WHERE v.status='approved' AND v.inv_date >= ? AND v.inv_date <= ?${dept ? " AND COALESCE(p.department,'Geophysical') = ?" : ''}`, from, to + ' 23:59:59', ...(dept ? [dept] : []))
    .map((x) => { const net = (x.line_total || 0) * (1 - (x.discount_pct || 0) / 100); return { ...x, net, gross: net * (1 + (x.vat_pct || 0) / 100), sample_types: x.sample_types ? x.sample_types.split(',') : [] }; });
}

// ---------- views ----------
const prevRange = (from, to) => { const len = Math.round((day(to) - day(from)) / 864e5) + 1; return { from: iso(day(from) - len * 864e5), to: iso(day(from) - 864e5) }; };
const delta = (cur, prev) => ({ delta: r2(cur - prev), pct: prev ? r2(((cur - prev) / prev) * 100) : cur ? 100 : 0 });
const monthlyTarget = () => {
  const s = Number(getSetting('monthly_sales_target', 0));
  if (s > 0) return s;
  const x = q.get("SELECT COALESCE(SUM(i.quantity*i.unit_price),0) t, COUNT(DISTINCT substr(o.order_date,1,7)) m FROM order_items i JOIN orders o ON o.id=i.order_id");
  return x.m ? Math.round((x.t / x.m) * 1.1 / 1000) * 1000 : 0;
};
const actColumns = [{ key: 'report_date', label: 'Report Date', type: 'date' }, { key: 'order_number', label: 'Order No' }, { key: 'sample_no', label: 'Sample No' }, { key: 'rfi', label: 'RFI' }, { key: 'service_desc', label: 'Test Description' }, { key: 'actual_end', label: 'Test Completed', type: 'date' },
  { key: 'report_number', label: 'Report No' }, { key: 'activity_status', label: 'Status' }, { key: 'action_required', label: 'Action Required' }, { key: 'declined', label: 'Declined' }, { key: 'customer_name', label: 'Customer' }, { key: 'project_name', label: 'Project' }];

const VIEWS = {
  quotations: {
    title: 'Quotations', date: 'Quote Date', dims: ['customers', 'projects', 'services', 'service_types'], load: loadQuotations,
    build: (F) => {
      const sent = F.filter((x) => x.status !== 'draft'), won = F.filter((x) => ['confirmed', 'part_confirmed'].includes(x.status));
      const cycle = F.filter((x) => x.approved_at && x.created_at).map((x) => (day(String(x.approved_at).slice(0, 10)) - day(String(x.created_at).slice(0, 10))) / 864e5);
      const months = tally(F, (x) => ym(x.quote_date), (x, k) => monthLabel(k), (x) => (x.status !== 'draft' ? x.total : 0), { order: (a, b) => (a.key < b.key ? -1 : 1) });
      const monthsN = tally(F, (x) => ym(x.quote_date), null, () => 1, { order: (a, b) => (a.key < b.key ? -1 : 1) });
      const stat = tally(F, (x) => x.status, (x, k) => ({ draft: 'Draft', checking: 'Under checking', approval: 'Awaiting approval', approved: 'Approved', declined: 'Declined', confirmed: 'Confirmed', part_confirmed: 'Part confirmed' })[k] || k);
      const svc = {}; for (const x of F) for (const l of x.lines) if (l.service_id) { const e = svc[l.service_id] ||= { label: l.d, v: 0 }; e.v += l.total || 0; }
      const topSvc = Object.entries(svc).sort((a, b) => b[1].v - a[1].v).slice(0, 10);
      return [
        kpi('q_count', 'Quotations', F.length, { w: 2, sub: 'latest revisions' }), kpi('q_val', 'Quoted value', sum(sent, 'total'), { w: 2, format: 'money', sub: 'excluding drafts', tone: 'amber' }),
        kpi('q_won', 'Won', won.length, { w: 2, sub: `${r2(sum(won, 'total'))} SAR`, tone: 'green' }), kpi('q_rate', 'Win rate', sent.length ? Math.round((100 * won.length) / sent.length) : 0, { w: 2, format: 'pct', tone: 'purple' }),
        kpi('q_avg', 'Average value', sent.length ? sum(sent, 'total') / sent.length : 0, { w: 2, format: 'money', tone: 'teal' }), kpi('q_cyc', 'Cycle time', cycle.length ? sum(cycle, (x) => x) / cycle.length : 0, { w: 2, format: 'days', sub: 'draft to approved', tone: 'blue' }),
        bar('q_month', 'Quotations per month (value and count)', months.labels, [{ label: 'Value (SAR)', data: months.data, color: 'blue', axis: 'y' }, { label: 'Quotations', data: monthsN.data, kind: 'line', color: 'amber', axis: 'y1' }], { format: 'money', w: 8 }),
        pie('q_status', 'Status mix', [{ name: 'Quotations', labels: stat.labels, keys: stat.keys, data: stat.data, format: 'num' }], { w: 4 }),
        bar('q_cust', 'Top customers by quoted value', ...(() => { const t = tally(sent, (x) => x.customer_id, (x) => x.customer_name, (x) => x.total, { top: 10 }); return [t.labels, [{ label: 'Quoted', data: t.data, color: 'blue' }]]; })(), { horizontal: true, format: 'money', dim: 'customers', keys: tally(sent, (x) => x.customer_id, (x) => x.customer_name, (x) => x.total, { top: 10 }).keys }),
        bar('q_svc', 'Top services quoted', topSvc.map(([, e]) => e.label), [{ label: 'Quoted', data: topSvc.map(([, e]) => r2(e.v)), color: 'teal' }], { horizontal: true, format: 'money', dim: 'services', keys: topSvc.map(([k]) => k) }),
        pie('q_type', 'Quoted value by project type', (() => { const t = tally(sent, (x) => x.project_type || 'n/a', null, (x) => x.total); return [{ name: 'Value', labels: t.labels, data: t.data, format: 'money' }]; })(), { w: 4 }),
        listW('q_list', 'Quotations', [{ key: 'number', label: 'Quotation' }, { key: 'rev', label: 'Rev', type: 'num' }, { key: 'status', label: 'Status' }, { key: 'customer_name', label: 'Customer' }, { key: 'project_name', label: 'Project' }, { key: 'quote_date', label: 'Date', type: 'date' }, { key: 'total', label: 'Total', type: 'money' }], F.slice().sort((a, b) => (a.quote_date < b.quote_date ? 1 : -1)), { w: 8 }),
      ];
    },
  },
  quote_approval: {
    title: 'Quotation approval', date: 'Quote Date', dims: ['customers', 'projects', 'services'], load: loadQuotations,
    build: (F) => {
      const sub = F.filter((x) => x.submitted_at);
      const chk = sub.map((x) => hoursBetween(x.submitted_at, x.checked_at)).filter((x) => x != null), apr = F.map((x) => hoursBetween(x.checked_at, x.approved_at)).filter((x) => x != null);
      const dec = F.filter((x) => x.status === 'declined');
      const waiting = F.filter((x) => ['checking', 'approval'].includes(x.status)).map((x) => ({ ...x, days: Math.round((Date.now() - new Date(String(x.checked_at || x.submitted_at || x.created_at).replace(' ', 'T') + 'Z')) / 864e5) })).sort((a, b) => b.days - a.days);
      const byC = tally(F.filter((x) => x.checked_by), (x) => x.checked_by), byA = tally(F.filter((x) => x.approved_by), (x) => x.approved_by);
      const mt = tally(F.filter((x) => x.approved_at && x.submitted_at), (x) => ym(x.submitted_at), (x, k) => monthLabel(k), (x) => (day(String(x.approved_at).slice(0, 10)) - day(String(x.submitted_at).slice(0, 10))) / 864e5, { order: (a, b) => (a.key < b.key ? -1 : 1) });
      const mn = tally(F.filter((x) => x.approved_at && x.submitted_at), (x) => ym(x.submitted_at), null, () => 1, { order: (a, b) => (a.key < b.key ? -1 : 1) });
      return [
        kpi('a_chk', 'Waiting for check', F.filter((x) => x.status === 'checking').length, { w: 2, tone: 'red' }), kpi('a_apr', 'Waiting for approval', F.filter((x) => x.status === 'approval').length, { w: 2, tone: 'amber' }),
        kpi('a_hc', 'Avg check time', chk.length ? sum(chk, (x) => x) / chk.length : 0, { w: 3, format: 'hours', tone: 'blue' }), kpi('a_ha', 'Avg approval time', apr.length ? sum(apr, (x) => x) / apr.length : 0, { w: 3, format: 'hours', tone: 'purple' }),
        kpi('a_dec', 'Decline rate', sub.length ? Math.round((100 * dec.length) / sub.length) : 0, { w: 2, format: 'pct', sub: `${dec.length} of ${sub.length} submitted`, tone: 'red' }),
        bar('a_by_c', 'Checked by', byC.labels, [{ label: 'Quotations', data: byC.data, color: 'blue' }], { horizontal: true, w: 4 }), bar('a_by_a', 'Approved by', byA.labels, [{ label: 'Quotations', data: byA.data, color: 'green' }], { horizontal: true, w: 4 }),
        bar('a_days', 'Days from submission to approval', mt.labels.map((l, i) => l), [{ label: 'Average days', data: mt.data.map((v, i) => (mn.data[i] ? r2(v / mn.data[i]) : 0)), kind: 'line', color: 'purple' }], { w: 4 }),
        listW('a_wait', 'Waiting longest', [{ key: 'number', label: 'Quotation' }, { key: 'status', label: 'Status' }, { key: 'customer_name', label: 'Customer' }, { key: 'total', label: 'Value', type: 'money' }, { key: 'days', label: 'Waiting (days)', type: 'num' }], waiting, { limit: 25 }),
      ];
    },
  },
  orders: {
    title: 'Orders', date: 'Order Date', dims: ['customers', 'projects', 'sample_types', 'rfi', 'services'], samples: true,
    load: (o) => loadActivities({ ...o, dateExpr: 'o.order_date' }),
    build: (F, ctx) => {
      const prev = ctx.prev ? ctx.prev() : [];
      const total = sum(F, 'amount'), pTotal = sum(prev, 'amount');
      const orderIds = uniq(F.map((x) => x.order_id));
      const byCat = (valFn) => tally(F, (x) => x.category || 'n/a', null, valFn);
      const catVal = byCat((x) => x.amount);
      const catCnt = (() => { const m = new Map(); for (const x of F) { const k = x.category || 'n/a'; (m.get(k) || m.set(k, new Set()).get(k)).add(x.order_id); } return [...m.entries()].map(([k, s]) => [k, s.size]); })();
      const months = monthsBetween(ctx.from, ctx.to), mv = Object.fromEntries(months.map((m) => [m, 0]));
      for (const x of F) { const m = ym(x.order_date); if (m in mv) mv[m] += x.amount; }
      const target = monthlyTarget();
      const orderRows = pivotRows(F, [(x) => [x.order_date.slice(0, 4), x.order_date.slice(0, 4)], (x) => [ym(x.order_date), monthLabel(ym(x.order_date))]], [{ label: 'Count', format: 'num', fn: (rs) => uniq(rs.map((x) => x.order_id)).length }, { label: 'Total', format: 'money', fn: (rs) => sum(rs, 'amount') }], { sort: (a, b) => (a.k < b.k ? -1 : 1) });
      const S = ctx.samples();
      const smRows = pivotRows(S, [(x) => [String(x.dt).slice(0, 4), String(x.dt).slice(0, 4)], (x) => [ym(x.dt), monthLabel(ym(x.dt))]], [{ label: 'Samples', format: 'num', fn: (rs) => rs.length }, { label: 'Tests', format: 'num', fn: (rs) => sum(rs, 'tests') }], { sort: (a, b) => (a.k < b.k ? -1 : 1) });
      const testRows = pivotRows(F, [(x) => [x.emp || '(unassigned)', x.emp || '(unassigned)']], [{ label: 'Registered', format: 'num', fn: (rs) => sum(rs, 'qty') }, { label: 'Performed', format: 'num', fn: (rs) => sum(rs.filter((x) => x.performed), 'qty') }, { label: 'Not Performed', format: 'num', fn: (rs) => sum(rs.filter((x) => !x.performed), 'qty') }], { sortCol: 0 });
      const custT = tally(F, (x) => x.customer_id, (x) => x.customer_name, (x) => x.amount);
      const mcols = months.slice(-12);
      const cpRows = pivotRows(F, [(x) => [x.customer_id, x.customer_name], (x) => [x.project_id, x.project_name]], [...mcols.map((m) => ({ label: monthLabel(m), format: 'money', fn: (rs) => sum(rs.filter((x) => ym(x.order_date) === m), 'amount') })), { label: 'Total', format: 'money', fn: (rs) => sum(rs, 'amount') }], { sortCol: mcols.length });
      const svcT = tally(F, (x) => x.service_id, (x) => x.service_desc, (x) => x.amount, { top: 10 });
      return [
        kpi('o_sales', 'Department Sales', total, { w: 3, format: 'money', sub: ctx.dept, ...delta(total, pTotal), tone: 'green' }),
        kpi('o_cnt', 'Orders', orderIds.length, { w: 3, sub: `${F.length} activities`, tone: 'blue' }),
        pie('o_orders', 'Orders', [{ name: 'Total', labels: catVal.labels, data: catVal.data, format: 'money' }, { name: 'Count', labels: catCnt.map((x) => x[0]), data: catCnt.map((x) => x[1]), format: 'num' }], { w: 6 }),
        bar('o_monthly', 'Monthly Sales vs. M. Target', months.map(monthLabel), [{ label: 'Sales', data: months.map((m) => r2(mv[m])), color: 'blue' }, { label: 'M. Target', data: months.map(() => target), kind: 'line', color: 'orange' }], { format: 'money', w: 12 }),
        pivot('o_reg', 'Orders Registered', [{ label: 'Count', format: 'num' }, { label: 'Total', format: 'money' }], orderRows, { w: 4 }),
        pivot('o_samples', 'Samples Registered', [{ label: 'Samples', format: 'num' }, { label: 'Tests', format: 'num' }], smRows, { w: 4 }),
        pivot('o_tests', 'Tests', [{ label: 'Registered', format: 'num' }, { label: 'Performed', format: 'num' }, { label: 'Not Performed', format: 'num', hi: true }], testRows, { w: 4 }),
        treemap('o_map', 'Customers Sales Map', custT.labels.map((l, i) => ({ label: l, value: custT.data[i], key: custT.keys[i] })), { dim: 'customers', w: 6 }),
        bar('o_svc', 'Sales by Test & Service', svcT.labels, [{ label: 'Sales', data: svcT.data, color: 'teal' }], { horizontal: true, format: 'money', dim: 'services', keys: svcT.keys, w: 6 }),
        pivot('o_cp', 'Customers & Projects Sales', [...mcols.map((m) => ({ label: monthLabel(m), format: 'money' })), { label: 'Total', format: 'money' }], cpRows, { w: 12 }),
      ];
    },
  },
  scheduling: {
    title: 'Scheduling & testing', date: 'Scheduled Start', dims: ['customers', 'projects', 'sample_types', 'rfi', 'services', 'service_types'], samples: true,
    load: (o) => loadActivities({ ...o, dateExpr: 'COALESCE(i.sched_start, o.order_date)' }),
    build: (F, ctx) => {
      const t = todayIso();
      const open = F.filter((x) => !x.performed), overdue = open.filter((x) => x.sched_end && x.sched_end < t), next14 = open.filter((x) => x.sched_start && x.sched_start >= t && x.sched_start <= iso(day(t) + 14 * 864e5));
      const slips = F.filter((x) => x.performed && x.sched_end).map((x) => (day(String(x.actual_end).slice(0, 10)) - day(x.sched_end)) / 864e5);
      const crew = pivotRows(F, [(x) => [x.emp || '(unassigned)', x.emp || '(unassigned)']], [{ fn: (rs) => rs.filter((x) => !x.performed).length }, { fn: (rs) => rs.filter((x) => x.performed).length }], { grand: false, sortCol: 0 }).slice(0, 12);
      const grpAll = uniq(F.map((x) => x.service_group || 'n/a')).sort();
      const itemIds = new Set(F.map((x) => x.id));
      const util = {};
      for (const u of q.all('SELECT ae.item_id, e.asset_tag, i.actual_end FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id JOIN order_items i ON i.id=ae.item_id WHERE i.actual_end IS NOT NULL')) if (itemIds.has(u.item_id)) (util[u.asset_tag] ||= new Set()).add(u.actual_end);
      const ut = Object.entries(util).map(([k, s]) => [k, s.size]).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const stat = tally(ctx.samples(), (x) => x.status);
      const upcoming = open.filter((x) => x.sched_start && x.sched_start >= t).sort((a, b) => (a.sched_start < b.sched_start ? -1 : 1));
      const g = tally(F, (x) => x.service_group || 'n/a');
      return [
        kpi('s_open', 'Open activities', open.length, { w: 3, sub: 'not yet performed', tone: 'blue' }), kpi('s_over', 'Overdue', overdue.length, { w: 3, sub: 'past scheduled end', tone: 'red' }),
        kpi('s_next', 'Starting in 14 days', next14.length, { w: 3, tone: 'amber' }), kpi('s_slip', 'Average slip', slips.length ? sum(slips, (x) => x) / slips.length : 0, { w: 3, format: 'days', sub: 'actual vs scheduled end', tone: 'purple' }),
        bar('s_crew', 'Crew workload', crew.map((x) => x.label), [{ label: 'Open', data: crew.map((x) => x.cells[0]), color: 'orange', stack: 'a' }, { label: 'Performed', data: crew.map((x) => x.cells[1]), color: 'green', stack: 'a' }], { horizontal: true, stacked: true, w: 6 }),
        bar('s_group', 'Open vs performed by method', grpAll, [{ label: 'Open', data: grpAll.map((k) => F.filter((x) => (x.service_group || 'n/a') === k && !x.performed).length), color: 'orange', stack: 'a' }, { label: 'Performed', data: grpAll.map((k) => F.filter((x) => (x.service_group || 'n/a') === k && x.performed).length), color: 'green', stack: 'a' }], { stacked: true, w: 6, dim: 'service_types', keys: grpAll }),
        pie('s_samples', 'Samples by status', [{ name: 'Samples', labels: stat.labels, data: stat.data, format: 'num' }], { w: 4 }),
        bar('s_util', 'Instrument utilization (days used)', ut.map((x) => x[0]), [{ label: 'Days', data: ut.map((x) => x[1]), color: 'purple' }], { horizontal: true, w: 4 }),
        pie('s_methods', 'Activities by method', [{ name: 'Activities', labels: g.labels, data: g.data, format: 'num' }], { w: 4, dim: 'service_types', keys: g.keys }),
        listW('s_up', 'Coming up', [{ key: 'sched_start', label: 'Start', type: 'date' }, { key: 'service_desc', label: 'Activity' }, { key: 'project_name', label: 'Project' }, { key: 'customer_name', label: 'Customer' }, { key: 'emp', label: 'Crew' }], upcoming, { limit: 25 }),
      ];
    },
  },
  sales: {
    title: 'Sales', date: 'Invoice Date', dims: ['customers', 'projects', 'sample_types', 'rfi', 'services', 'service_types'], invoice: true,
    load: loadInvoiceLines,
    build: (F, ctx) => {
      const invIds = uniq(F.map((x) => x.invoice_id));
      const net = sum(F, 'net'), gross = sum(F, 'gross');
      const prev = ctx.prev ? ctx.prev() : [];
      const pay = invIds.length ? q.all(`SELECT invoice_id, pay_date, amount FROM payments WHERE invoice_id IN (${invIds.map(() => '?').join(',')})`, ...invIds) : [];
      const collected = sum(pay.filter((p) => p.pay_date >= ctx.from && p.pay_date <= ctx.to), 'amount');
      const invTotals = new Map(F.map((x) => [x.invoice_id, x.invoice_total]));
      const paidAll = new Map(); for (const p of pay) paidAll.set(p.invoice_id, (paidAll.get(p.invoice_id) || 0) + p.amount);
      const outstanding = sum([...invTotals.entries()], ([id, t]) => Math.max(0, t - (paidAll.get(id) || 0)));
      const months = monthsBetween(ctx.from, ctx.to), sm = Object.fromEntries(months.map((m) => [m, 0])), cm = { ...sm };
      for (const x of F) if (ym(x.inv_date) in sm) sm[ym(x.inv_date)] += x.net;
      for (const p of pay) if (ym(p.pay_date) in cm) cm[ym(p.pay_date)] += p.amount;
      const cust = tally(F, (x) => x.customer_id, (x) => x.customer_name, (x) => x.net);
      const grp = tally(F, (x) => x.service_group || 'n/a', null, (x) => x.net);
      const typ = tally(F, (x) => x.project_type || 'n/a', null, (x) => x.net);
      const svc = tally(F, (x) => x.service_id, (x) => x.service_desc, (x) => x.net, { top: 10 });
      const mcols = months.slice(-12);
      const cpRows = pivotRows(F, [(x) => [x.customer_id, x.customer_name], (x) => [x.project_id, x.project_name]], [...mcols.map((m) => ({ label: monthLabel(m), format: 'money', fn: (rs) => sum(rs.filter((x) => ym(x.inv_date) === m), 'net') })), { label: 'Total', format: 'money', fn: (rs) => sum(rs, 'net') }], { sortCol: mcols.length });
      const invRows = [...new Map(F.map((x) => [x.invoice_id, x])).values()].sort((a, b) => (a.inv_date < b.inv_date ? 1 : -1)).map((x) => ({ ...x, paid: r2(paidAll.get(x.invoice_id) || 0), balance: r2(Math.max(0, x.invoice_total - (paidAll.get(x.invoice_id) || 0))) }));
      return [
        kpi('v_net', 'Net sales', net, { w: 3, format: 'money', sub: `${invIds.length} approved bills`, ...delta(net, sum(prev, 'net')), tone: 'amber' }), kpi('v_gross', 'Gross (incl. VAT)', gross, { w: 2, format: 'money', tone: 'blue' }),
        kpi('v_col', 'Collected', collected, { w: 2, format: 'money', sub: 'payments in period', tone: 'green' }), kpi('v_out', 'Outstanding', outstanding, { w: 3, format: 'money', sub: 'on these invoices', tone: 'red' }),
        kpi('v_ratio', 'Collection ratio', gross ? Math.round((100 * collected) / gross) : 0, { w: 2, format: 'pct', tone: 'purple' }),
        bar('v_monthly', 'Sales vs collections', months.map(monthLabel), [{ label: 'Sales (net)', data: months.map((m) => r2(sm[m])), color: 'amber' }, { label: 'Collections', data: months.map((m) => r2(cm[m])), color: 'green' }], { format: 'money', w: 12 }),
        treemap('v_map', 'Customers Sales Map', cust.labels.map((l, i) => ({ label: l, value: cust.data[i], key: cust.keys[i] })), { dim: 'customers', w: 6 }),
        pie('v_group', 'Sales by method', [{ name: 'Net sales', labels: grp.labels, keys: grp.keys, data: grp.data, format: 'money' }], { dim: 'service_types', w: 3 }),
        pie('v_type', 'Sales by project type', [{ name: 'Net sales', labels: typ.labels, data: typ.data, format: 'money' }], { w: 3 }),
        bar('v_svc', 'Top Test & Services', svc.labels, [{ label: 'Sales', data: svc.data, color: 'teal' }], { horizontal: true, format: 'money', dim: 'services', keys: svc.keys, w: 12 }),
        pivot('v_cp', 'Customers & Projects Sales', [...mcols.map((m) => ({ label: monthLabel(m), format: 'money' })), { label: 'Total', format: 'money' }], cpRows, { w: 12 }),
        listW('v_inv', 'Invoices', [{ key: 'invoice_number', label: 'Invoice' }, { key: 'inv_date', label: 'Date', type: 'date' }, { key: 'customer_name', label: 'Customer' }, { key: 'project_name', label: 'Project' }, { key: 'invoice_total', label: 'Total', type: 'money' }, { key: 'paid', label: 'Paid', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' }], invRows),
      ];
    },
  },
  reporting: {
    title: 'Reporting', date: 'Date Performed', dims: ['category', 'activity_status', 'action_required', 'declined', 'report_status', 'sample_types', 'customers', 'projects', 'rfi', 'service_types', 'services'],
    load: (o) => loadActivities({ ...o, dateExpr: 'COALESCE(i.actual_end, i.sched_start, o.order_date)' }),
    build: (F, ctx) => {
      const R = F.filter((x) => x.report_id);
      const approved = F.filter((x) => x.report_status === 'approved'), done = F.filter((x) => x.performed);
      const st = tally(F, (x) => x.activity_status), ar = tally(F, (x) => x.action_required);
      const users = (field, date) => R.filter((x) => x[field]);
      const allUsers = uniq([...R.map((x) => x.created_by), ...R.map((x) => x.submitted_by), ...R.map((x) => x.checked_by), ...R.map((x) => x.approved_by)].filter(Boolean)).sort();
      const allRows = allUsers.map((u) => ({ key: '/' + u, parent: '', label: u, level: 0, cells: [R.filter((x) => x.created_by === u).length, R.filter((x) => x.submitted_by === u).length, R.filter((x) => x.checked_by === u).length, R.filter((x) => x.approved_by === u).length] }));
      allRows.push({ key: '#grand', parent: '', label: 'Grand Total', level: 0, total: true, cells: [R.length, R.filter((x) => x.submitted_by).length, R.filter((x) => x.checked_by).length, R.filter((x) => x.approved_by).length] });
      const byUser = (field, dateField) => pivotRows(R.filter((x) => x[field]), [(x) => [x[field], x[field]], (x) => [x.report_number || x.id, `${x.report_number || ''} · ${x.service_desc}`]], [{ label: 'Reports', format: 'num', fn: (rs) => rs.length }], { sortCol: 0 });
      const pctAll = F.length ? ((approved.length - F.length) / F.length) * 100 : 0;
      return [
        kpi('r_prog', 'Department Approval Progress - All vs. Approved', approved.length, { w: 3, sub: `${ctx.dept} · of ${F.length} activities`, delta: approved.length - F.length, pct: r2(pctAll), tone: 'green' }),
        kpi('r_done', 'Completed Activities', done.length, { w: 3, sub: ctx.dept, delta: done.length - F.length, pct: F.length ? r2(((done.length - F.length) / F.length) * 100) : 0, tone: 'blue' }),
        bar('r_status', 'Activity Status', st.labels, [{ label: 'Activities', data: st.data, color: 'blue' }], { horizontal: true, w: 3, dim: 'activity_status', keys: st.keys }),
        bar('r_action', 'Action Required', ar.labels, [{ label: 'Activities', data: ar.data, color: 'orange' }], { horizontal: true, w: 3, dim: 'action_required', keys: ar.keys }),
        pivot('r_all', 'All Reports', [{ label: 'Created', format: 'num' }, { label: 'Submitted', format: 'num' }, { label: 'Checked', format: 'num' }, { label: 'Approved', format: 'num' }], allRows, { w: 6 }),
        pivot('r_sub', 'Submitted Reports', [{ label: 'Reports', format: 'num' }], byUser('submitted_by'), { w: 6, collapsed: true }),
        pivot('r_chk', 'Checked Reports', [{ label: 'Reports', format: 'num' }], byUser('checked_by'), { w: 6, collapsed: true }),
        pivot('r_apr', 'Approved Reports', [{ label: 'Reports', format: 'num' }], byUser('approved_by'), { w: 6, collapsed: true }),
        listW('r_list', 'Activities List', actColumns, F.slice().sort((a, b) => (String(a.dt) < String(b.dt) ? 1 : -1)), { w: 12 }),
      ];
    },
  },
  approval_analysis: {
    title: 'Approval analysis', date: 'Report Date', dims: ['customers', 'projects', 'rfi', 'services', 'report_status', 'category'],
    load: (o) => loadActivities({ ...o, dateExpr: 'COALESCE(r.report_date, i.actual_end, o.order_date)' }),
    build: (F, ctx) => {
      const stages = ['Not started', 'Report not created', 'Draft', 'Submitted', 'Checked', 'Approved', 'Declined'];
      const cnt = (s) => F.filter((x) => x.stage === s);
      const R = F.filter((x) => x.report_id);
      const hs = [['Draft to submit', (x) => hoursBetween(x.report_created_at, x.submitted_at)], ['Submit to check', (x) => hoursBetween(x.submitted_at, x.checked_at)], ['Check to approve', (x) => hoursBetween(x.checked_at, x.approved_at)]].map(([l, fn]) => { const v = R.map(fn).filter((x) => x != null); return [l, v.length ? r2(sum(v, (x) => x) / v.length) : 0]; });
      const apm = tally(R.filter((x) => x.approved_at), (x) => ym(x.approved_at), (x, k) => monthLabel(k), () => 1, { order: (a, b) => (a.key < b.key ? -1 : 1) });
      const byC = tally(R.filter((x) => x.checked_by), (x) => x.checked_by), byA = tally(R.filter((x) => x.approved_by), (x) => x.approved_by);
      const metric = (fn) => stages.map((s) => r2(sum(cnt(s), fn)));
      return [
        kpi('p_ns', 'Not started', cnt('Not started').length, { w: 2, tone: 'slate' }), kpi('p_nc', 'Report not created', cnt('Report not created').length, { w: 2, tone: 'red' }), kpi('p_dr', 'In progress (draft)', cnt('Draft').length, { w: 2, tone: 'amber' }),
        kpi('p_su', 'Submitted', cnt('Submitted').length, { w: 2, tone: 'blue' }), kpi('p_ch', 'Checked', cnt('Checked').length, { w: 2, tone: 'purple' }), kpi('p_ap', 'Approved', cnt('Approved').length, { w: 2, tone: 'green', sub: `${cnt('Declined').length} declined` }),
        bar('p_num', 'By stage - number of activities', stages, [{ label: 'Activities', data: metric(() => 1), color: 'blue' }], { w: 4 }),
        bar('p_qty', 'By stage - quantity', stages, [{ label: 'Quantity', data: metric((x) => x.qty), color: 'teal' }], { w: 4 }),
        bar('p_sales', 'By stage - sales value', stages, [{ label: 'Sales', data: metric((x) => x.amount), color: 'amber' }], { w: 4, format: 'money' }),
        bar('p_hours', 'Average hours per stage', hs.map((x) => x[0]), [{ label: 'Hours', data: hs.map((x) => x[1]), color: 'purple' }], { w: 4, format: 'hours' }),
        bar('p_month', 'Approved per month', apm.labels, [{ label: 'Approved', data: apm.data, kind: 'line', color: 'green' }], { w: 4 }),
        bar('p_chk', 'Checked by', byC.labels, [{ label: 'Reports', data: byC.data, color: 'blue' }], { horizontal: true, w: 2 }), bar('p_apr', 'Approved by', byA.labels, [{ label: 'Reports', data: byA.data, color: 'green' }], { horizontal: true, w: 2 }),
        listW('p_list', 'Full list', [{ key: 'report_number', label: 'Report No' }, { key: 'stage', label: 'Stage' }, { key: 'service_desc', label: 'Test Description' }, { key: 'customer_name', label: 'Customer' }, { key: 'project_name', label: 'Project' }, { key: 'qty', label: 'Qty', type: 'num' }, { key: 'amount', label: 'Value', type: 'money' }, { key: 'created_by', label: 'Created by' }, { key: 'approved_by', label: 'Approved by' }], F.slice().sort((a, b) => (String(a.dt) < String(b.dt) ? 1 : -1))),
      ];
    },
  },
};

function mount(app, { wrap }) {
  app.get('/api/dash2/views', wrap(() => Object.entries(VIEWS).map(([k, v]) => ({ key: k, title: v.title }))));
  app.get('/api/dash2/:view', wrap((req) => {
    const V = VIEWS[req.params.view];
    if (!V) throw new HttpError(404, 'Unknown dashboard');
    const t = todayIso();
    let from = String(req.query.from || t.slice(0, 4) + '-01-01').slice(0, 10), to = String(req.query.to || t).slice(0, 10);
    if (from > to) [from, to] = [to, from];
    const all = req.query.scope === 'all';
    let dept = 'Geophysical';
    if (req.user && req.user.employee_id) { const e = q.get('SELECT department FROM employees WHERE id=?', req.user.employee_id); if (e && e.department) dept = e.department; }
    const scopeDept = all ? null : dept;
    const sel = {};
    for (const k of V.dims) sel[k] = list(req.query[k]);
    const raw = V.load({ from, to, dept: scopeDept });
    const F = applyFilters(raw, sel);
    const ctx = {
      from, to, dept: all ? 'All departments' : dept,
      prev: () => applyFilters(V.load({ ...prevRange(from, to), dept: scopeDept }), sel),
      samples: () => { const S = loadSamples({ from, to, dept: scopeDept }); let out = applyFilters(S, { customers: sel.customers || [], projects: sel.projects || [], sample_types: sel.sample_types || [] }); if ((sel.services || []).length || (sel.rfi || []).length) { const ok = new Set(F.map((x) => x.id)); out = out.filter((s) => s.item_id && ok.has(s.item_id)); } return out; },
    };
    const widgets = V.build(F, ctx);
    const filters = V.dims.map((k) => ({ key: k, label: DIMS[k].label, options: optionsFor(raw, k), selected: sel[k] }));
    return { view: req.params.view, title: V.title, scope: all ? 'all' : 'my', department: ctx.dept, from, to, date_label: V.date, records: F.length, total_records: raw.length, filters, widgets };
  }));
}

module.exports = { mount };
