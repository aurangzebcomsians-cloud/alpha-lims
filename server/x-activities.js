'use strict';
// Activity screens: Incomplete Activities (backlog), Complete Activities (report generation, binder, authority upload) and the printable Activity / RFI reports.
// Dashboards live in x-dash.js (mounted from here).
const { q, db, tx, audit, getSetting } = require('./db');
const A = require('./auth');
const P = require('./print');

const { HttpError, need } = A;
const bad = (m) => new HttpError(400, m);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const list = (v) => String(v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const ids = (v) => list(v).map(Number).filter((n) => Number.isInteger(n) && n > 0);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const fmtN = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const colsOf = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);

// resolves the real column / expression of a concept (other areas add their own columns); falls back to NULL
function resolver() {
  const cache = {};
  const has = (t, c) => (cache[t] ||= colsOf(t)).includes(c);
  const co = (parts) => (parts.length > 1 ? `COALESCE(${parts.join(', ')})` : parts[0] || 'NULL');
  const on = (t, alias, names) => names.filter((n) => has(t, n)).map((n) => `${alias}.${n}`);
  return {
    rfi: co([...on('order_items', 'i', ['rfi_wir', 'rfi', 'wir', 'rfi_no']), ...on('orders', 'o', ['rfi_wir'])]),
    testLoc: co([...on('order_items', 'i', ['test_location', 'location'])]),
    structure: co(on('order_items', 'i', ['structure_location', 'structure'])),
    sub: has('orders', 'subcontractor_id') ? '(SELECT m.name FROM masters m WHERE m.id=o.subcontractor_id)' : co([...on('order_items', 'i', ['subcontractor']), ...on('orders', 'o', ['subcontractor'])]),
    orderLoc: co(on('orders', 'o', ['order_location', 'lab_location', 'location_name'])),
    refOrder: has('orders', 'ref_order_id') ? '(SELECT ro.number FROM orders ro WHERE ro.id=o.ref_order_id)' : co(on('orders', 'o', ['ref_order', 'reference_order'])),
    passFail: co(on('reports', 'r', ['pass_fail', 'pass_fail_result'])),
    fieldReport: has('orders', 'field_report_id') ? 'o.field_report_id' : null,
  };
}

const FILE_STATUS = { created: 'ORIGINAL CREATED', submitted: 'UNDER CHECKING', checked: 'AWAITING APPROVAL', approved: 'PDF APPROVED', declined: 'DECLINED' };

function selectSql(c) {
  return `SELECT i.id, i.report_no, i.description, i.service_group, i.service_id, i.unit, i.quantity, i.actual_qty, COALESCE(i.actual_qty, i.quantity) qty, i.unit_price, i.sched_start, i.sched_end, i.actual_start, i.actual_end, i.invoiced,
    o.id order_id, o.number order_number, o.order_date, o.category, ${c.orderLoc} order_location, ${c.refOrder} ref_order,
    p.id project_id, p.code project_code, p.name project_name, p.customer_ref, cu.id customer_id, cu.name customer_name, cu.code customer_code,
    s.code service_code, COALESCE(${c.testLoc}, s.location) test_location, ${c.rfi} rfi_wir, ${c.sub} subcontractor, ${c.structure} structure_location,
    e.first_name || ' ' || e.last_name performed_by,
    r.id report_id, r.number report_number, r.status report_status, r.report_date, r.approved_at, r.delivered, ${c.passFail} pass_fail, r.auth_status, r.auth_uploaded_at,
    d.number delivery_number, d.delivery_date, v.number invoice_number, v.inv_date invoice_date, v.tax_invoice_no, v.tax_invoice_at,
    (SELECT sm.code FROM samples sm WHERE sm.item_id=i.id ORDER BY sm.id LIMIT 1) sample_no,
    (SELECT sm.description FROM samples sm WHERE sm.item_id=i.id ORDER BY sm.id LIMIT 1) sample_description,
    (SELECT COALESCE(sm.source_ref, sm.sample_type) FROM samples sm WHERE sm.item_id=i.id ORDER BY sm.id LIMIT 1) sample_source,
    (SELECT sm.received_at FROM samples sm WHERE sm.item_id=i.id ORDER BY sm.id LIMIT 1) sample_received,
    (SELECT sm.collected_at FROM samples sm WHERE sm.item_id=i.id ORDER BY sm.id LIMIT 1) sample_collected,
    COALESCE(i.actual_qty, i.quantity) * i.unit_price amount
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers cu ON cu.id=p.customer_id
    LEFT JOIN services s ON s.id=i.service_id LEFT JOIN employees e ON e.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id
    LEFT JOIN delivery_lines dl ON dl.report_id=r.id LEFT JOIN deliveries d ON d.id=dl.delivery_id
    LEFT JOIN invoice_lines il ON il.order_item_id=i.id LEFT JOIN invoices v ON v.id=il.invoice_id`;
}

const INCOMPLETE = {
  perform: { label: 'Tests/Services require to be performed or tested', cond: 'i.actual_end IS NULL AND i.quantity > 0', date: 'COALESCE(i.sched_start, o.order_date)' },
  report: { label: 'Tests/Services require to be reported', cond: 'i.actual_end IS NOT NULL AND r.id IS NULL AND COALESCE(s.generate_report,1)=1', date: 'i.actual_end' },
  approve: { label: 'Reports require checking / approval', cond: "r.id IS NOT NULL AND r.status <> 'approved'", date: 'r.report_date' },
  deliver: { label: 'Tests/Services require to be delivered', cond: "r.status='approved' AND r.delivered=0", date: 'COALESCE(r.approved_at, r.report_date)' },
  invoice: { label: 'Tests/Services require to be invoiced/billed', cond: 'i.actual_end IS NOT NULL AND i.invoiced=0 AND i.quantity > 0', date: 'i.actual_end' },
};
const COMPLETE = {
  ordered: { label: 'Tests/Services Ordered', cond: '1=1', date: 'o.order_date' },
  not_performed: { label: 'Tests/Services Not Performed', cond: 'i.actual_end IS NULL', date: 'COALESCE(i.sched_start, o.order_date)' },
  reported: { label: 'Tests/Services Reported', cond: 'r.id IS NOT NULL', date: 'r.report_date' },
  pdf_approved: { label: 'Tests/Services PDF Approved', cond: "r.status='approved'", date: 'COALESCE(r.approved_at, r.report_date)' },
  invoiced: { label: 'Tests/Services Invoiced or Billed', cond: 'i.invoiced=1', date: 'v.inv_date' },
  sample_received: { label: 'Sample Received', cond: 'EXISTS (SELECT 1 FROM samples sm WHERE sm.item_id=i.id AND sm.received_at IS NOT NULL)', date: '(SELECT MIN(sm.received_at) FROM samples sm WHERE sm.item_id=i.id)' },
  performed: { label: 'Tests/Services Performed', cond: 'i.actual_end IS NOT NULL', date: 'i.actual_end' },
  pdf_created: { label: 'Tests/Services PDF Created', cond: "r.status IN ('submitted','checked','approved')", date: 'COALESCE(r.submitted_at, r.report_date)' },
  delivered: { label: 'Tests/Services Delivered', cond: 'r.delivered=1', date: 'd.delivery_date' },
};

function notInvoicedReason(r) {
  if (r.invoiced) return '';
  if (!r.actual_end) return 'Activity not performed yet';
  if (!r.report_id) return 'Performed, report not created';
  if (r.report_status !== 'approved') return 'Report not approved yet';
  return 'Awaiting bill of quantity';
}

function decorate(r) {
  r.file_status = r.report_id ? FILE_STATUS[r.report_status] || String(r.report_status || '').toUpperCase() : '';
  r.report_full_no = r.report_number || r.report_no || '';
  r.uploaded = r.auth_uploaded_at ? String(r.auth_uploaded_at).slice(0, 10) : '';
  r.uploaded_status = r.auth_status || '';
  r.invoice_hold = notInvoicedReason(r);
  r.tax_invoice_date = r.tax_invoice_at ? String(r.tax_invoice_at).slice(0, 10) : '';
  return r;
}

// shared filter builder (query-string driven)
function build(qy, def, c) {
  const w = [def.cond], a = [];
  const add = (sql, ...args) => { w.push(sql); a.push(...args); };
  if (qy.from) add(`${def.date} >= ?`, String(qy.from).slice(0, 10));
  if (qy.to) add(`${def.date} <= ?`, String(qy.to).slice(0, 10) + ' 23:59:59');
  if (qy.rfi) add(`(${c.rfi} LIKE ? OR r.number LIKE ? OR i.report_no LIKE ? OR p.customer_ref LIKE ? OR o.number LIKE ?)`, ...Array(5).fill(`%${String(qy.rfi).trim()}%`));
  if (qy.field_report) add('(EXISTS (SELECT 1 FROM field_reports f WHERE f.item_id=i.id AND f.id=?) OR ' + (c.fieldReport || '0') + ' = ?)', Number(qy.field_report), Number(qy.field_report));
  if (qy.category && qy.all_cat !== '1') add('o.category = ?', qy.category);
  if (qy.order_location) add(`${c.orderLoc} = ?`, qy.order_location);
  if (qy.test_location) add(`COALESCE(${c.testLoc}, s.location) = ?`, qy.test_location);
  const sv = ids(qy.services);
  if (sv.length) add(`i.service_id IN (${sv.map(() => '?').join(',')})`, ...sv);
  if (Number(qy.customer)) add('cu.id = ?', Number(qy.customer));
  if (Number(qy.project)) add('p.id = ?', Number(qy.project));
  if (qy.ref_order) add(`(${c.refOrder} = ? OR p.customer_ref = ? OR o.number = ?)`, qy.ref_order, qy.ref_order, qy.ref_order);
  if (qy.subcontractor) add(`${c.sub} = ?`, qy.subcontractor);
  if (qy.only_approved === '1') add("r.status = 'approved'");
  if (qy.uploaded === 'yes') add('r.auth_uploaded_at IS NOT NULL'); else if (qy.uploaded === 'no') add('r.auth_uploaded_at IS NULL');
  if (qy.has_pf === 'yes') add(`COALESCE(${c.passFail},'') <> ''`); else if (qy.has_pf === 'no') add(`COALESCE(${c.passFail},'') = ''`);
  if (qy.include_cancelled !== '1' && qy.mode === 'complete') add('i.quantity > 0');
  return { where: w.join(' AND '), args: a };
}

function run(qy, defs, kindDefault, mode) {
  const c = resolver();
  const kind = defs[qy.kind] ? qy.kind : kindDefault;
  const def = defs[kind];
  const b = build({ ...qy, mode }, def, c);
  const rows = q.all(`${selectSql(c)} WHERE ${b.where} ORDER BY ${def.date} DESC, i.id DESC LIMIT 5000`, ...b.args).map(decorate);
  return { kind, label: def.label, rows, total_amount: r2(rows.reduce((s, x) => s + (x.amount || 0), 0)), total_qty: r2(rows.reduce((s, x) => s + (x.qty || 0), 0)) };
}

const partyOf = (projectId) => {
  const p = q.get('SELECT p.id, p.code, p.name, p.arabic_name, cu.name customer, cu.arabic_name customer_ar FROM projects p JOIN customers cu ON cu.id=p.customer_id WHERE p.id=?', projectId) || {};
  const party = (role) => (q.all('SELECT cu.name FROM project_parties pp JOIN customers cu ON cu.id=pp.customer_id WHERE pp.project_id=? AND pp.role=? COLLATE NOCASE', projectId, role).map((x) => x.name).join(', '));
  return { ...p, contractor: party('Contractor'), consultant: party('Consultant') };
};

// ---- grouping (used by the printable report) ----
const GROUP_FIELDS = { category: ['category', 'Category'], project: ['project_name', 'Project'], location: ['test_location', 'Location'], order_location: ['order_location', 'Order location'] };
function groupTree(rows, keys) {
  if (!keys.length) return { rows, children: null };
  const [k, ...rest] = keys;
  const f = GROUP_FIELDS[k][0], m = new Map();
  for (const r of rows) { const v = r[f] || '(none)'; (m.get(v) || m.set(v, []).get(v)).push(r); }
  return { children: [...m.entries()].map(([name, rs]) => ({ key: k, name, count: rs.length, qty: r2(rs.reduce((s, x) => s + (x.qty || 0), 0)), ...groupTree(rs, rest), first: rs[0] })) };
}

const REPORT_CSS = `*{box-sizing:border-box}body{font:11px/1.4 "Helvetica Neue",Arial,sans-serif;color:#111;margin:0;background:#eef0f4}.bar{position:sticky;top:0;background:#1a2540;color:#fff;padding:9px 18px;display:flex;gap:12px;align-items:center}.bar button{background:#e8832a;color:#fff;border:0;border-radius:6px;padding:7px 14px;font:600 13px inherit;cursor:pointer}
.sheet{background:#fff;margin:14px auto;padding:12mm;max-width:297mm;box-shadow:0 2px 12px rgba(0,0,0,.15)}h1{margin:0;font-size:19px;color:#1a2540;text-transform:uppercase;letter-spacing:.6px}.co{font-weight:700;font-size:13px;color:#1a2540}.co small{font-weight:400;color:#556}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #1a2540;padding-bottom:8px;margin-bottom:8px}.sub{margin:6px 0 10px;color:#334;font-size:12px}.sub b{color:#1a2540}
table{border-collapse:collapse;width:100%}th{background:#1a2540;color:#fff;text-align:left;padding:4px 5px;font-size:9.5px;text-transform:uppercase;letter-spacing:.3px}td{padding:3px 5px;border-bottom:1px solid #dde2ea;vertical-align:top}.r{text-align:right}
tr.cat td{background:#dfe6f5;font-weight:700;color:#1a2540}tr.prj td{background:#eef2fa;font-weight:600}tr.sub td{font-weight:700;border-top:1px solid #1a2540;background:#f7f9fc}tr.grand td{font-weight:700;border-top:2px solid #1a2540;background:#e3e9f6}
.hdr{border:1px solid #cfd6e4;border-radius:5px;padding:6px 10px;margin:6px 0;display:grid;grid-template-columns:repeat(3,1fr);gap:3px 14px;font-size:10.5px}.hdr span{color:#667}.ar{direction:rtl;font-weight:600}
.ft{margin-top:10px;color:#889;font-size:9.5px;display:flex;justify-content:space-between}@media print{body{background:#fff}.bar{display:none}.sheet{margin:0;box-shadow:none;max-width:none;padding:0}@page{size:A4 landscape;margin:10mm}thead{display:table-header-group}tr{break-inside:avoid}}`;
const page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${REPORT_CSS}</style></head><body><div class="bar"><button onclick="window.print()">Print / Save as PDF</button><span>${esc(title)}</span></div><div class="sheet">${body}</div></body></html>`;
const coName = () => getSetting('company_name', 'Alpha Geophysical Services');
const d10 = (s) => (s ? String(s).slice(0, 10) : '');

function activityReport(qy) {
  const res = run(qy, INCOMPLETE, 'perform', 'incomplete');
  const keys = ['category', 'project', 'location', 'order_location'].filter((k) => qy['group_' + k] === '1');
  const tree = groupTree(res.rows, keys);
  const heads = ['#', 'Order #', 'Sample #', 'Report #', 'Invoice #', 'Delivery #', 'Sample desc.', 'Test / service', 'Qty', 'Rcvd', 'Cstd', 'Tstd', 'Rprtd', 'Billd', ''];
  const body = [];
  let n = 0;
  const line = (r) => `<tr><td>${++n}</td><td>${esc(r.order_number)}</td><td>${esc(r.sample_no || '')}</td><td>${esc(r.report_full_no)}</td><td>${esc(r.invoice_number || '')}</td><td>${esc(r.delivery_number || '')}</td><td>${esc(r.sample_description || '')}</td><td>${esc(r.description)}</td><td class="r">${fmtN(r.qty)}</td><td>${d10(r.sample_received)}</td><td>${d10(r.sample_collected)}</td><td>${d10(r.actual_end)}</td><td>${d10(r.report_date)}</td><td>${d10(r.invoice_date)}</td><td>${r.invoice_hold && qy.kind === 'invoice' ? esc(r.invoice_hold) : ''}</td></tr>`;
  const walk = (node, depth) => {
    if (!node.children) { for (const r of node.rows) body.push(line(r)); return; }
    for (const g of node.children) {
      body.push(`<tr class="${g.key === 'category' ? 'cat' : 'prj'}"><td colspan="${heads.length}">${esc(GROUP_FIELDS[g.key][1])}: ${esc(g.name)}${g.key === 'project' && g.first ? ` · ${esc(g.first.customer_name)}` : ''}</td></tr>`);
      walk(g, depth + 1);
      body.push(`<tr class="sub"><td colspan="8">${esc(g.name)} · ${g.count} activit${g.count === 1 ? 'y' : 'ies'}</td><td class="r">${fmtN(g.qty)}</td><td colspan="${heads.length - 9}"></td></tr>`);
    }
  };
  walk(tree, 0);
  body.push(`<tr class="grand"><td colspan="8">Grand total · ${res.rows.length} activit${res.rows.length === 1 ? 'y' : 'ies'}</td><td class="r">${fmtN(res.total_qty)}</td><td colspan="${heads.length - 9}"></td></tr>`);
  // header block per project (spec: category, project #, name, customer, contractor, consultant)
  const projs = [...new Map(res.rows.map((r) => [r.project_id, r])).values()].slice(0, 6);
  const blocks = projs.map((r) => { const pp = partyOf(r.project_id); return `<div class="hdr"><div><span>CATEGORY</span><br><b>${esc(r.category)}</b></div><div><span>PROJECT #</span><br><b>${esc(pp.code)}</b></div><div><span>NAME</span><br><b>${esc(pp.name)}</b>${pp.arabic_name ? `<div class="ar">${esc(pp.arabic_name)}</div>` : ''}</div><div><span>CUSTOMER</span><br><b>${esc(pp.customer)}</b>${pp.customer_ar ? `<div class="ar">${esc(pp.customer_ar)}</div>` : ''}</div><div><span>CONTRACTOR</span><br><b>${esc(pp.contractor || '—')}</b></div><div><span>CONSULTANT</span><br><b>${esc(pp.consultant || '—')}</b></div></div>`; }).join('');
  const html = `<div class="top"><div><div class="co">${esc(coName())}</div><h1>Activity Report</h1></div><div style="text-align:right;color:#556">${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC<br>${res.rows.length} record(s)</div></div>
<div class="sub">Activities from <b>${esc(d10(qy.from) || 'the beginning')}</b> to <b>${esc(d10(qy.to) || 'today')}</b><br><b>${esc(res.label)}</b>${qy.category && qy.all_cat !== '1' ? ` · Category <b>${esc(qy.category)}</b>` : ''}</div>${blocks}${res.rows.length > projs.length && new Set(res.rows.map((r) => r.project_id)).size > projs.length ? `<div class="sub">… and ${new Set(res.rows.map((r) => r.project_id)).size - projs.length} more project(s) in the table</div>` : ''}
<table><thead><tr>${heads.map((x, i) => `<th class="${i === 8 ? 'r' : ''}">${esc(x)}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table><div class="ft"><span>Generated by Alpha LIMS</span><span>Activity Report</span></div>`;
  return page('Activity Report', html);
}

function rfiReport(qy) {
  if (!String(qy.rfi || '').trim()) throw bad('Enter an RFI / WIR / client id first');
  const res = run({ ...qy, kind: 'ordered', from: '', to: '' }, COMPLETE, 'ordered', 'complete');
  const rows = res.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.rfi_wir || r.customer_ref || '')}</td><td>${esc(r.order_number)}</td><td>${esc(r.description)}</td><td class="r">${fmtN(r.qty)}</td><td>${d10(r.actual_end) || 'pending'}</td><td>${esc(r.report_full_no)} ${esc(r.file_status)}</td><td>${esc(r.delivery_number || '—')}</td><td>${esc(r.invoice_number || '—')}</td></tr>`).join('');
  return page('RFI Report', `<div class="top"><div><div class="co">${esc(coName())}</div><h1>RFI / WIR Report</h1></div><div style="text-align:right;color:#556">${esc(qy.rfi)}<br>${res.rows.length} activit${res.rows.length === 1 ? 'y' : 'ies'}</div></div>
<table><thead><tr>${['#', 'RFI/WIR', 'Order', 'Test / service', 'Qty', 'Performed', 'Report / status', 'Delivery', 'Invoice'].map((x, i) => `<th class="${i === 4 ? 'r' : ''}">${x}</th>`).join('')}</tr></thead><tbody>${rows || '<tr><td colspan="9">Nothing found for that reference</td></tr>'}</tbody></table>`);
}

// merge approved report documents into one printable binder (cover page + table of contents)
function binderHtml(reportIds, req, title) {
  const picked = [];
  for (const id of reportIds.slice(0, 400)) {
    const r = q.get(`SELECT r.id, r.number, r.title, r.status, r.report_date, r.approved_at, p.name project_name, cu.name customer_name, p.code project_code FROM reports r JOIN projects p ON p.id=r.project_id JOIN customers cu ON cu.id=p.customer_id WHERE r.id=?`, id);
    if (r && r.status === 'approved') picked.push(r);
  }
  if (!picked.length) throw bad('Select at least one approved report');
  let css = '';
  const docs = picked.map((r, i) => {
    const html = P.render('report', r.id, req);
    if (!css) css = (/<style>([\s\S]*?)<\/style>/.exec(html) || [])[1] || '';
    const inner = (/<div class="page">([\s\S]*)<\/div><\/body><\/html>\s*$/.exec(html) || [])[1];
    return `<section class="page doc" id="d${r.id}">${inner != null ? inner : esc(r.number)}</section>`;
  });
  const customers = [...new Set(picked.map((r) => r.customer_name))];
  const projects = [...new Set(picked.map((r) => r.project_name))];
  const toc = picked.map((r, i) => `<tr><td>${i + 1}</td><td><a href="#d${r.id}">${esc(r.number)}</a></td><td>${esc(r.title || '')}</td><td>${esc(r.project_name)}</td><td>${esc(d10(r.report_date))}</td><td class="r">${i + 2}</td></tr>`).join('');
  const t = title || `Approved reports binder${customers.length === 1 ? ' - ' + customers[0] : ''}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}
.page{break-after:page}.cover{display:flex;flex-direction:column;justify-content:center;min-height:250mm}.cover h1{font-size:34px;margin:6px 0;color:#1a2540}.cover .big{font-size:15px;color:#445}.cover .line{height:5px;background:#e8832a;width:120px;margin:18px 0}
.toc a{color:#1a2540;text-decoration:none;font-weight:600}.toc td,.toc th{padding:6px 8px}.toc th{background:#1a2540;color:#fff;font-size:11px;text-transform:uppercase}@media print{.page.doc{break-before:page}}</style></head><body>
<div class="bar"><button onclick="window.print()">Print / Save as PDF</button><span>${esc(t)} · ${picked.length} report(s)</span></div>
<section class="page"><div class="cover"><div class="co" style="font-size:16px;font-weight:700">${esc(coName())}</div><div class="line"></div><h1>${esc(t)}</h1>
<div class="big">${customers.length === 1 ? `Customer: <b>${esc(customers[0])}</b><br>` : `${customers.length} customers<br>`}${projects.length === 1 ? `Project: <b>${esc(projects[0])}</b><br>` : `${projects.length} projects<br>`}
${picked.length} approved report${picked.length === 1 ? '' : 's'}<br>Compiled on ${esc(new Date().toISOString().slice(0, 10))}</div></div></section>
<section class="page"><h3>Table of contents</h3><table class="toc"><thead><tr><th>#</th><th>Report no.</th><th>Title</th><th>Project</th><th>Date</th><th class="r">Section</th></tr></thead><tbody>${toc}</tbody></table></section>
${docs.join('\n')}</body></html>`;
}

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const html = (p, fn) => app.get(p, (req, res, next) => { try { res.type('html').send(fn(req)); } catch (e) { next(e); } });

  get('/api/activities/options', () => {
    const c = resolver();
    const names = (kind, extra) => [...new Set([...q.all('SELECT name FROM masters WHERE kind=? AND active=1' + (extra || '') + ' ORDER BY name', kind).map((x) => x.name)])];
    const distinct = (sql) => q.all(sql).map((x) => x.v).filter(Boolean);
    return {
      categories: [...new Set([...q.all("SELECT name FROM masters WHERE kind='category' AND category='Order' AND active=1").map((x) => x.name), ...distinct('SELECT DISTINCT category v FROM orders')])].sort(),
      order_locations: [...new Set([...names('laboratory'), ...(c.orderLoc === 'NULL' ? [] : distinct(`SELECT DISTINCT ${c.orderLoc} v FROM orders o`))])].sort(),
      test_locations: [...new Set([...distinct('SELECT DISTINCT location v FROM services'), ...(c.testLoc === 'NULL' ? [] : distinct(`SELECT DISTINCT ${c.testLoc} v FROM order_items i`))])].sort(),
      services: q.all('SELECT id, code, short_name, description, service_group FROM services WHERE active=1 ORDER BY service_group, description'),
      customers: q.all('SELECT id, name FROM customers ORDER BY name'),
      projects: q.all('SELECT id, code, name, customer_id FROM projects ORDER BY name'),
      field_reports: q.all('SELECT id, number, project_id FROM field_reports WHERE item_id IS NOT NULL ORDER BY number DESC LIMIT 500'),
      ref_orders: [...new Set([...distinct(`SELECT DISTINCT ${c.refOrder} v FROM orders o`), ...distinct('SELECT number v FROM orders ORDER BY id DESC LIMIT 300'), ...distinct("SELECT DISTINCT customer_ref v FROM projects WHERE customer_ref<>''")])].sort(),
      subcontractors: [...new Set([...q.all("SELECT name FROM masters WHERE kind='supplier' AND active=1 AND category LIKE '%ubcontract%'").map((x) => x.name), ...(c.sub === 'NULL' ? [] : distinct(`SELECT DISTINCT ${c.sub} v FROM orders o JOIN order_items i ON i.order_id=o.id`))])].sort(),
      authorities: ['Municipality / local authority', 'Ministry of Transport', 'Civil Defence', 'Saudi Standards (SASO)', 'Customer portal'],
      incomplete_kinds: Object.entries(INCOMPLETE).map(([k, v]) => ({ key: k, label: v.label })),
      complete_kinds: Object.entries(COMPLETE).map(([k, v]) => ({ key: k, label: v.label })),
      pass_fail: ['Pass', 'Fail'],
    };
  });
  get('/api/activities/incomplete', (req) => run(req.query, INCOMPLETE, 'perform', 'incomplete'));
  get('/api/activities/complete', (req) => run(req.query, COMPLETE, 'performed', 'complete'));
  get('/api/activities/counts', () => {
    const c = resolver();
    const out = {};
    for (const [k, def] of Object.entries(INCOMPLETE)) {
      const x = q.get(`SELECT COUNT(*) n, COALESCE(SUM(x.amount),0) amount, COALESCE(SUM(x.qty),0) qty FROM (${selectSql(c)} WHERE ${def.cond}) x`);
      out[k] = { count: x.n, amount: r2(x.amount), qty: r2(x.qty), label: def.label };
    }
    return out;
  });
  html('/api/activities/report', (req) => activityReport(req.query));
  html('/api/activities/rfi-report', (req) => rfiReport(req.query));
  html('/api/activities/binder', (req) => binderHtml(ids(req.query.ids), req, String(req.query.title || '').slice(0, 120)));

  // bulk pass / fail result on reports
  app.post('/api/activities/passfail', wrap((req) => {
    need(req.user, 'write');
    const rid = ids((req.body.report_ids || []).join(','));
    const val = ['Pass', 'Fail', ''].includes(req.body.value) ? req.body.value : null;
    if (!rid.length || val === null) throw bad('Select reports and a result (Pass / Fail)');
    const c = resolver();
    const col = c.passFail === 'NULL' ? null : c.passFail.replace(/^r\./, '');
    if (!col || /[^a-z_]/.test(col)) throw bad('Pass / fail is not available on this database');
    tx(() => { for (const id of rid) q.run(`UPDATE reports SET ${col}=? WHERE id=?`, val || null, id); });
    audit(req.user, 'pass-fail', 'report', rid.join(','), val || 'cleared');
    return { ok: true, updated: rid.length };
  }));

  // upload approved reports to an authority (logged stub: no external call is made)
  app.post('/api/activities/authority/upload', wrap((req) => {
    need(req.user, 'write');
    const b = req.body || {};
    const rid = ids((b.report_ids || []).join(','));
    if (!rid.length) throw bad('Select the approved reports to upload');
    const authority = String(b.authority || '').trim().slice(0, 120);
    if (!authority) throw bad('Choose the authority');
    const skipped = [];
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(2, 12);
    const batch = `UP-${stamp}-${rid.length}`;
    let n = 0;
    tx(() => {
      for (const id of rid) {
        const r = q.get('SELECT id, number, status, auth_status FROM reports WHERE id=?', id);
        if (!r) continue;
        if (r.status !== 'approved') { skipped.push(`${r.number}: not approved`); continue; }
        if (r.auth_status === 'Submitted') { skipped.push(`${r.number}: already uploaded, waiting for completion`); continue; }
        q.run("UPDATE reports SET auth_status='Submitted', auth_uploaded_at=datetime('now'), auth_uploaded_by=?, auth_ref=? WHERE id=?", req.user.username, String(b.ref || '').slice(0, 80) || null, id);
        q.run('INSERT INTO authority_uploads(batch,report_id,authority,status,ref,notes,uploaded_by) VALUES(?,?,?,?,?,?,?)', batch, id, authority, 'Submitted', String(b.ref || '').slice(0, 80) || null, String(b.notes || '').slice(0, 400) || null, req.user.username);
        n++;
      }
    });
    if (!n) throw bad(skipped[0] || 'Nothing to upload');
    audit(req.user, 'authority-upload', 'report', rid.join(','), `${authority} · ${batch}`);
    return { ok: true, batch, uploaded: n, skipped };
  }));
  app.post('/api/activities/authority/complete', wrap((req) => {
    need(req.user, 'write');
    const b = req.body || {};
    const rid = ids((b.report_ids || []).join(','));
    const status = ['Accepted', 'Rejected'].includes(b.status) ? b.status : 'Accepted';
    if (!rid.length) throw bad('Select the uploaded reports to complete');
    const skipped = [];
    let n = 0;
    tx(() => {
      for (const id of rid) {
        const r = q.get('SELECT id, number, auth_status FROM reports WHERE id=?', id);
        if (!r || r.auth_status !== 'Submitted') { skipped.push(`${r ? r.number : id}: not waiting for completion`); continue; }
        q.run('UPDATE reports SET auth_status=? WHERE id=?', status, id);
        q.run("UPDATE authority_uploads SET status=?, completed_by=?, completed_at=datetime('now'), notes=COALESCE(?, notes) WHERE report_id=? AND status='Submitted'", status, req.user.username, String(b.notes || '').slice(0, 400) || null, id);
        n++;
      }
    });
    if (!n) throw bad(skipped[0] || 'Nothing to complete');
    audit(req.user, 'authority-complete', 'report', rid.join(','), status);
    return { ok: true, completed: n, skipped };
  }));
  get('/api/activities/authority/log', () => q.all('SELECT u.*, r.number report_number FROM authority_uploads u JOIN reports r ON r.id=u.report_id ORDER BY u.id DESC LIMIT 300'));

  require('./x-dash').mount(app, { wrap, int });
}

module.exports = { mount, resolver, selectSql, INCOMPLETE, COMPLETE };
