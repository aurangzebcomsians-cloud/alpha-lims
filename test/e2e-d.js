// Activity screens and dashboards checks (area D). Run against a throwaway instance:
//   T=$(mktemp -d); ALPHA_DATA=$T node server/seed.js && ALPHA_DATA=$T PORT=4415 node server/index.js &
//   BASE=http://localhost:4415 node test/e2e-d.js
const BASE = process.env.BASE || 'http://localhost:4415';
let pass = 0, fail = 0;
const mk = () => { let cookie = ''; return async (m, u, b, raw) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; if (raw) return { s: r.status, t: await r.text() }; let j = null; try { j = await r.json(); } catch (_) {} return { s: r.status, j }; }; };
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  const call = mk(), viewer = mk();
  await call('POST', '/api/login', { username: 'demo', password: 'Alpha@2026' });
  await viewer('POST', '/api/login', { username: 'viewer.demo', password: 'Alpha@2026' });

  const opt = (await call('GET', '/api/activities/options')).j;
  ok(opt.categories.length >= 1 && opt.services.length > 10 && opt.customers.length > 10 && opt.order_locations.length >= 1, 'options lists');
  ok(opt.incomplete_kinds.length === 5 && opt.complete_kinds.length === 9, 'five incomplete + nine complete kinds');
  const counts = (await call('GET', '/api/activities/counts')).j;
  ok(Object.keys(counts).length === 5 && counts.deliver.count > 0, 'backlog counts');

  // ---- incomplete activities ----
  const seen = {};
  for (const k of opt.incomplete_kinds.map((x) => x.key)) {
    const r = (await call('GET', `/api/activities/incomplete?kind=${k}`)).j;
    seen[k] = r;
    ok(Array.isArray(r.rows) && r.kind === k && r.rows.length === counts[k].count, `incomplete ${k} matches the count (${r.rows.length} vs ${counts[k].count})`);
  }
  ok(seen.perform.rows.every((r) => !r.actual_end), 'to perform: none performed');
  ok(seen.report.rows.every((r) => r.actual_end && !r.report_id), 'to report: performed without a report');
  ok(seen.deliver.rows.every((r) => r.report_status === 'approved' && !r.delivery_number), 'to deliver: approved and no delivery');
  ok(seen.invoice.rows.every((r) => r.actual_end && !r.invoice_number && r.invoice_hold), 'to invoice: performed, not billed, with a reason');
  const row = seen.deliver.rows[0];
  for (const c of ['report_full_no', 'rfi_wir', 'file_status', 'pass_fail', 'uploaded', 'service_code', 'order_location', 'test_location', 'qty', 'order_number', 'sample_no', 'structure_location', 'invoice_number', 'delivery_number']) ok(c in row, `row has ${c}`);
  const dr = (await call('GET', '/api/activities/incomplete?kind=deliver&from=2099-01-01')).j;
  ok(dr.rows.length === 0, 'date filter');
  const cat = (await call('GET', '/api/activities/incomplete?kind=deliver&category=' + encodeURIComponent('Materials Testing'))).j;
  ok(cat.rows.every((r) => r.category === 'Materials Testing') && cat.rows.length < seen.deliver.rows.length, 'category filter');
  const allc = (await call('GET', '/api/activities/incomplete?kind=deliver&category=Nope&all_cat=1')).j;
  ok(allc.rows.length === seen.deliver.rows.length, 'all categories ignores category');
  const svc = row.service_id;
  const bs = (await call('GET', `/api/activities/incomplete?kind=deliver&services=${svc}`)).j;
  ok(bs.rows.length > 0 && bs.rows.every((r) => r.service_id === svc), 'service multi-select filter');
  const loc = opt.order_locations.find((l) => seen.deliver.rows.some((r) => r.order_location === l));
  if (loc) { const ol = (await call('GET', `/api/activities/incomplete?kind=deliver&order_location=${encodeURIComponent(loc)}`)).j; ok(ol.rows.length > 0 && ol.rows.every((r) => r.order_location === loc), 'order location filter'); }
  const rfiRow = seen.deliver.rows.find((r) => r.rfi_wir);
  if (rfiRow) { const rf = (await call('GET', `/api/activities/incomplete?kind=deliver&rfi=${encodeURIComponent(rfiRow.rfi_wir)}`)).j; ok(rf.rows.length > 0 && rf.rows.every((r) => r.rfi_wir === rfiRow.rfi_wir || r.report_full_no.includes(rfiRow.rfi_wir) || (r.customer_ref || '').includes(rfiRow.rfi_wir) || r.order_number.includes(rfiRow.rfi_wir)), 'RFI/WIR filter'); }
  const rep = await call('GET', '/api/activities/report?kind=deliver&group_category=1&group_project=1', null, true);
  ok(rep.s === 200 && /Activity Report/.test(rep.t) && /CATEGORY/.test(rep.t) && /CONTRACTOR/.test(rep.t) && /Grand total/.test(rep.t) && /Category: /.test(rep.t) && /Project: /.test(rep.t), 'printable Activity Report with header block, groups and grand total');
  ok(/require to be delivered/.test(rep.t), 'report names the selected radio');
  const frep = (await call('GET', '/api/activities/incomplete?kind=deliver&field_report=999999')).j;
  ok(frep.rows.length === 0, 'unknown field report filters everything out');

  // ---- complete activities ----
  const cseen = {};
  for (const k of opt.complete_kinds.map((x) => x.key)) {
    const r = (await call('GET', `/api/activities/complete?kind=${k}`)).j;
    cseen[k] = r;
    ok(Array.isArray(r.rows) && r.kind === k, `complete ${k} runs`);
  }
  ok(cseen.pdf_approved.rows.length > 0 && cseen.pdf_approved.rows.every((r) => r.report_status === 'approved' && r.file_status === 'PDF APPROVED'), 'PDF approved => approved reports');
  ok(cseen.delivered.rows.every((r) => r.delivery_number), 'delivered rows have a delivery no.');
  ok(cseen.invoiced.rows.every((r) => r.invoice_number), 'invoiced rows have an invoice no.');
  ok(cseen.ordered.rows.length >= cseen.performed.rows.length, 'ordered >= performed');
  const oa = (await call('GET', '/api/activities/complete?kind=performed&only_approved=1')).j;
  ok(oa.rows.length > 0 && oa.rows.every((r) => r.report_status === 'approved'), 'only approved reports');
  const upY = (await call('GET', '/api/activities/complete?kind=pdf_approved&uploaded=yes')).j, upN = (await call('GET', '/api/activities/complete?kind=pdf_approved&uploaded=no')).j;
  ok(upY.rows.length > 0 && upY.rows.every((r) => r.uploaded) && upN.rows.every((r) => !r.uploaded) && upY.rows.length + upN.rows.length === cseen.pdf_approved.rows.length, 'uploaded reports tri-state filter');
  const pfY = (await call('GET', '/api/activities/complete?kind=pdf_approved&has_pf=yes')).j, pfN = (await call('GET', '/api/activities/complete?kind=pdf_approved&has_pf=no')).j;
  ok(pfY.rows.length > 0 && pfY.rows.every((r) => r.pass_fail) && pfN.rows.every((r) => !r.pass_fail), 'has pass/fail filter');
  const cu = cseen.pdf_approved.rows[0];
  const byCust = (await call('GET', `/api/activities/complete?kind=pdf_approved&customer=${cu.customer_id}`)).j;
  ok(byCust.rows.length > 0 && byCust.rows.every((r) => r.customer_id === cu.customer_id), 'customer filter');
  const byProj = (await call('GET', `/api/activities/complete?kind=pdf_approved&project=${cu.project_id}`)).j;
  ok(byProj.rows.length > 0 && byProj.rows.every((r) => r.project_id === cu.project_id), 'project filter');
  const rr = await call('GET', `/api/activities/rfi-report?rfi=${encodeURIComponent(cu.order_number)}`, null, true);
  ok(rr.s === 200 && /RFI/.test(rr.t) && rr.t.includes(cu.order_number), 'RFI report');
  ok((await call('GET', '/api/activities/rfi-report', null, true)).s === 400, 'RFI report needs a reference');

  // ---- binder ----
  const picks = cseen.pdf_approved.rows.slice(0, 3).map((r) => r.report_id);
  const bd = await call('GET', `/api/activities/binder?ids=${picks.join(',')}&title=${encodeURIComponent('Test binder')}`, null, true);
  ok(bd.s === 200 && /Test binder/.test(bd.t) && /Table of contents/.test(bd.t) && picks.every((id) => bd.t.includes(`id="d${id}"`)) && (bd.t.match(/class="page doc"/g) || []).length === picks.length, 'binder merges the selected reports behind a cover and table of contents');
  const draft = cseen.reported.rows.find((r) => r.report_status !== 'approved');
  if (draft) { const bx = await call('GET', `/api/activities/binder?ids=${draft.report_id}`, null, true); ok(bx.s === 400, 'binder refuses reports that are not approved'); }
  ok((await call('GET', '/api/activities/binder', null, true)).s === 400, 'binder needs a selection');

  // ---- pass / fail ----
  const pfTarget = cseen.pdf_approved.rows.find((r) => !r.pass_fail) || cseen.pdf_approved.rows[0];
  ok((await call('POST', '/api/activities/passfail', { report_ids: [pfTarget.report_id], value: 'Fail' })).j.updated === 1, 'set fail');
  ok((await call('GET', '/api/activities/complete?kind=pdf_approved&has_pf=yes')).j.rows.find((r) => r.report_id === pfTarget.report_id).pass_fail === 'Fail', 'pass/fail saved');
  ok((await call('POST', '/api/activities/passfail', { report_ids: [pfTarget.report_id], value: 'Maybe' })).s === 400, 'bad pass/fail value refused');
  ok((await viewer('POST', '/api/activities/passfail', { report_ids: [pfTarget.report_id], value: 'Pass' })).s === 403, 'viewer cannot set pass/fail');

  // ---- authority upload (logged stub) ----
  const cand = cseen.pdf_approved.rows.find((r) => !r.uploaded);
  ok(!!cand, 'an approved report not yet uploaded exists');
  ok((await call('POST', '/api/activities/authority/upload', { report_ids: [cand.report_id] })).s === 400, 'upload needs an authority');
  ok((await viewer('POST', '/api/activities/authority/upload', { report_ids: [cand.report_id], authority: 'Civil Defence' })).s === 403, 'viewer cannot upload');
  const draftRep = cseen.reported.rows.find((r) => r.report_status !== 'approved');
  if (draftRep) ok((await call('POST', '/api/activities/authority/upload', { report_ids: [draftRep.report_id], authority: 'Civil Defence' })).s === 400, 'draft reports cannot be uploaded');
  const up = await call('POST', '/api/activities/authority/upload', { report_ids: [cand.report_id], authority: 'Civil Defence', ref: 'T-1', notes: 'e2e' });
  ok(up.s === 200 && up.j.uploaded === 1 && /^UP-/.test(up.j.batch), 'upload logged');
  const after = (await call('GET', '/api/activities/complete?kind=pdf_approved&uploaded=yes')).j.rows.find((r) => r.report_id === cand.report_id);
  ok(after && after.uploaded_status === 'Submitted' && after.uploaded, 'uploaded date and status shown');
  ok((await call('POST', '/api/activities/authority/upload', { report_ids: [cand.report_id], authority: 'Civil Defence' })).s === 400, 'cannot upload twice while waiting');
  const done = await call('POST', '/api/activities/authority/complete', { report_ids: [cand.report_id], status: 'Accepted' });
  ok(done.s === 200 && done.j.completed === 1, 'upload completed');
  ok((await call('GET', '/api/activities/complete?kind=pdf_approved&uploaded=yes')).j.rows.find((r) => r.report_id === cand.report_id).uploaded_status === 'Accepted', 'status Accepted');
  ok((await call('POST', '/api/activities/authority/complete', { report_ids: [cand.report_id] })).s === 400, 'completing again is refused');
  ok((await call('GET', '/api/activities/authority/log')).j.some((l) => l.report_id === cand.report_id && l.status === 'Accepted'), 'authority log lists the upload');

  // ---- legacy route payloads still work ----
  ok((await call('GET', '/api/centre/to_deliver')).j.rows.length === counts.deliver.count, 'old centre API unchanged');

  // ---- dashboards ----
  const views = (await call('GET', '/api/dash2/views')).j;
  ok(views.length === 7, 'seven dashboard kinds');
  for (const v of views.map((x) => x.key)) for (const scope of ['my', 'all']) {
    const d = await call('GET', `/api/dash2/${v.key || v}?scope=${scope}`);
    ok(d.s === 200 && d.j.widgets.length >= 5 && d.j.filters.length >= 3 && d.j.from && d.j.to, `dashboard ${v} (${scope}) returns widgets and filter lists`);
    ok(d.j.widgets.every((w) => w.id && w.title && ['kpi', 'bar', 'pie', 'pivot', 'treemap', 'list'].includes(w.type)), `dashboard ${v} widgets well formed`);
  }
  ok((await call('GET', '/api/dash2/nope')).s === 404, 'unknown dashboard');
  const od = (await call('GET', '/api/dash2/orders?scope=all')).j;
  const ids = od.widgets.map((w) => w.id);
  for (const w of ['o_sales', 'o_orders', 'o_monthly', 'o_reg', 'o_samples', 'o_tests', 'o_map', 'o_cp']) ok(ids.includes(w), `orders dashboard has ${w}`);
  const dims = od.filters.map((f) => f.key);
  for (const k of ['customers', 'projects', 'sample_types', 'rfi', 'services']) ok(dims.includes(k), `orders filter list ${k}`);
  // cross-filter: pick one customer, every widget total must shrink
  const cust = od.filters.find((f) => f.key === 'customers').options[0];
  const f1 = (await call('GET', `/api/dash2/orders?scope=all&customers=${cust.value}`)).j;
  ok(f1.records < od.records && f1.records === cust.count, 'customer cross-filter narrows the records');
  ok(f1.widgets.find((w) => w.id === 'o_sales').value < od.widgets.find((w) => w.id === 'o_sales').value, 'department sales KPI follows the filter');
  const cp = f1.widgets.find((w) => w.id === 'o_cp').rows.filter((r) => r.level === 0 && !r.total);
  ok(cp.length === 1 && cp[0].label === cust.label, 'customers & projects pivot follows the filter');
  const sv = od.filters.find((f) => f.key === 'services').options[0];
  const f2 = (await call('GET', `/api/dash2/orders?scope=all&services=${sv.value}`)).j;
  ok(f2.records === sv.count, 'service cross-filter');
  const r0 = (await call('GET', '/api/dash2/reporting?scope=all')).j;
  for (const k of ['category', 'activity_status', 'action_required', 'declined', 'report_status']) ok(r0.filters.some((f) => f.key === k), `reporting filter ${k}`);
  for (const w of ['r_list', 'r_status', 'r_action', 'r_prog', 'r_all', 'r_sub', 'r_chk', 'r_apr', 'r_done']) ok(r0.widgets.some((x) => x.id === w), `reporting dashboard has ${w}`);
  const st = r0.filters.find((f) => f.key === 'activity_status').options[0];
  const r1 = (await call('GET', `/api/dash2/reporting?scope=all&activity_status=${encodeURIComponent(st.value)}`)).j;
  ok(r1.records === st.count && r1.widgets.find((w) => w.id === 'r_list').rows.every((x) => x.activity_status === st.value), 'activity status cross-filter');
  const narrow = (await call('GET', '/api/dash2/orders?scope=all&from=2099-01-01&to=2099-12-31')).j;
  ok(narrow.records === 0 && narrow.widgets.length > 0, 'empty period still renders');
  const old = (await call('GET', '/api/dash/orders?scope=my')).j;
  ok(old.kpis && old.monthly, 'old dashboard API unchanged');

  console.log(`e2e-d: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
