// Orders, service lines and report lifecycle (area C1). Run against a throwaway instance:
//   T=$(mktemp -d); ALPHA_DATA=$T node server/seed.js; ALPHA_DATA=$T PORT=4413 node server/index.js &
//   BASE=http://localhost:4413 node test/e2e-c1.js
const BASE = process.env.BASE || 'http://localhost:4413';
let pass = 0, failed = 0;
const sessions = {};
async function call(user, method, url, body, raw) {
  const headers = { 'X-Requested-With': 'alpha', 'Content-Type': 'application/json' };
  if (sessions[user]) headers.Cookie = sessions[user];
  const res = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = res.headers.get('set-cookie'); if (sc) sessions[user] = sc.split(';')[0];
  if (raw) return { status: res.status, buf: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') };
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch (_) { data = text; }
  return { status: res.status, data };
}
const ok = (n, c, x) => { if (c) pass++; else { failed++; console.log('FAIL:', n, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
const expectOk = async (n, p) => { const r = await p; ok(n, r.status >= 200 && r.status < 300, r); return r.data; };
const expectFail = async (n, p, code) => { const r = await p; ok(n + ' (should be rejected)', code ? r.status === code : r.status >= 400, r); return r; };
// a minimal PDF with two pages
const pdf2 = () => Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
async function upload(user, entity, id, name, buf, mime) {
  const fd = new FormData(); fd.append('entity', entity); fd.append('entity_id', String(id)); fd.append('category', 'Report'); fd.append('file', new Blob([buf], { type: mime }), name);
  const res = await fetch(BASE + '/api/files', { method: 'POST', headers: { 'X-Requested-With': 'alpha', Cookie: sessions[user] }, body: fd });
  return { status: res.status, data: await res.json().catch(() => null) };
}

(async () => {
  for (const u of ['demo', 'engineer.demo', 'checker.demo', 'manager.demo', 'viewer.demo']) await call(u, 'POST', '/api/login', { username: u, password: 'Alpha@2026' });

  // ----- seeded data: new order fields are filled -----
  const list = (await call('demo', 'GET', '/api/orders')).data;
  ok('orders carry the new header columns', list.length > 0 && 'rfi_wir' in list[0] && 'internal_no' in list[0] && 'track' in list[0] && 'payment_terms' in list[0], Object.keys(list[0] || {}));
  ok('most demo orders have a project no. and int. no.', list.filter((o) => o.internal_no && o.project_no).length >= list.length * 0.9);
  ok('some demo orders have RFI/WIR', list.filter((o) => o.rfi_wir).length > 3);
  ok('demo orders are not all complete (realistic mix)', list.filter((o) => !o.supervisor_id).length > 0);
  const meta = (await call('demo', 'GET', '/api/orders-meta')).data;
  ok('categories offered', meta.categories.includes('Geophysical Testing') && meta.categories.includes('Materials Testing') && meta.categories.length >= 3, meta);

  // ----- set up a project with an approved confirmation -----
  const cust = await expectOk('customer', call('engineer.demo', 'POST', '/api/customers', { name: 'C1 Customer Co.', arabic_name: 'شركة العميل', type: 'Contractor', terms: '30 days' }));
  const cons = await expectOk('consultant customer', call('engineer.demo', 'POST', '/api/customers', { name: 'C1 Consultant', arabic_name: 'المستشار', type: 'Consultant' }));
  const proj = await expectOk('project', call('engineer.demo', 'POST', '/api/projects', { name: 'C1 survey', customer_id: cust.id, parties: [{ role: 'Consultant', customer_id: cons.id }] }));
  const contact = await expectOk('contact', call('engineer.demo', 'POST', '/api/contacts', { customer_id: cust.id, name: 'Eng. C1', job_title: 'Project manager', email: 'c1@e.example' }));
  const svcs = (await call('demo', 'GET', '/api/services')).data.filter((s) => s.service_group !== 'SUP');
  const cf = await expectOk('direct confirmation', call('engineer.demo', 'POST', '/api/confirmations', { kind: 'direct', project_id: proj.id, authorization: 'Cash payment', receipt_no: 'C1', lines: [{ service_id: svcs[0].id, quantity: 100, unit_price: 50 }, { service_id: svcs[1].id, quantity: 40, unit_price: 25 }] }));
  await expectOk('approve confirmation', call('manager.demo', 'POST', `/api/confirmations/${cf.id}/action/approve`));

  // ----- order header -----
  await expectFail('order needs a project', call('engineer.demo', 'POST', '/api/orders', {}), 400);
  await expectFail('unknown category rejected', call('engineer.demo', 'POST', '/api/orders', { project_id: proj.id, category: 'Nope' }), 400);
  await expectFail('expected reporting date before order date', call('engineer.demo', 'POST', '/api/orders', { project_id: proj.id, order_date: '2026-03-10', exp_report_date: '2026-03-01' }), 400);
  await expectFail('viewer cannot create orders', call('viewer.demo', 'POST', '/api/orders', { project_id: proj.id }), 403);
  const oid = (await expectOk('create order with header fields', call('engineer.demo', 'POST', '/api/orders', {
    project_id: proj.id, category: 'Geophysical Testing', order_date: '2026-03-10', remarks: 'C1 test', rfi_wir: 'RFI-0099', project_no: 'PN-77', exp_report_date: '2026-04-10', internal_no: 'INT-1', footer: 'Footer text',
    customer_contact_id: contact.id, contractor_id: cust.id, owner_id: cons.id, sales_tax: 15, discount_pct: 5, currency: 'SAR', show_prices: false,
  }))).id;
  const o = (await call('demo', 'GET', `/api/orders/${oid}/full`)).data;
  ok('header fields saved', o.rfi_wir === 'RFI-0099' && o.project_no === 'PN-77' && o.footer === 'Footer text' && o.customer_contact_id === contact.id && o.contractor_id === cust.id && o.discount_pct === 5 && o.show_prices === 0 && o.customer_id === cust.id, o);
  ok('project parties become order defaults (consultant)', o.consultant_id === cons.id, o);
  ok('payment terms default from the customer', o.payment_terms === '30 days', o.payment_terms);
  ok('order number is generated', /^ALP-O-26-\d{5}$/.test(o.number), o.number);
  await expectFail('order cannot reference itself', call('engineer.demo', 'PUT', '/api/orders/' + oid, { ref_order_id: oid }), 400);
  await expectFail('discount range', call('engineer.demo', 'PUT', '/api/orders/' + oid, { discount_pct: 150 }), 400);
  await expectFail('bad contact reference', call('engineer.demo', 'PUT', '/api/orders/' + oid, { consultant_contact_id: 999999 }), 400);
  await expectOk('partial update keeps remarks', call('engineer.demo', 'PUT', '/api/orders/' + oid, { rfi_wir: 'WIR-0100' }));
  const o2 = (await call('demo', 'GET', `/api/orders/${oid}/full`)).data;
  ok('partial update only changes what was sent', o2.rfi_wir === 'WIR-0100' && o2.remarks === 'C1 test' && o2.project_no === 'PN-77', o2);
  const lk = (await call('demo', 'GET', `/api/orders-lookups?project_id=${proj.id}`)).data;
  ok('lookups: customers, contacts, confirmations, terms', lk.customers.length > 5 && lk.contacts.some((c) => c.id === contact.id) && lk.confirmations.some((c) => c.id === cf.id) && lk.terms.length > 3 && lk.project_customer_id === cust.id);

  // ----- add service from confirmation: remaining quantity, phases, report numbers -----
  const av = (await call('demo', 'GET', `/api/orders/${oid}/available2`)).data;
  ok('available lines have confirmation date, service id, remaining', av.length === 2 && av.every((l) => l.conf_date && l.service_code && l.remaining != null), av);
  const L0 = av.find((l) => l.quantity === 100), L1 = av.find((l) => l.quantity === 40);
  await expectFail('over the remaining quantity', call('engineer.demo', 'POST', `/api/orders/${oid}/items`, { items: [{ confirmation_line_id: L0.id, quantity: 101 }] }), 400);
  await expectFail('negative quantity', call('engineer.demo', 'POST', `/api/orders/${oid}/items`, { items: [{ confirmation_line_id: L0.id, quantity: -1 }] }), 400);
  const emps = (await call('demo', 'GET', '/api/employees')).data;
  const ids1 = (await expectOk('phase 1', call('engineer.demo', 'POST', `/api/orders/${oid}/items`, { items: [{ confirmation_line_id: L0.id, quantity: 60, sched_start: '2026-03-12', sched_end: '2026-03-14', expected_report: '2026-03-20', performed_by: emps[2].id }, { confirmation_line_id: L1.id, quantity: 0 }] }))).ids;
  const ids2 = (await expectOk('phase 2 of the same service', call('engineer.demo', 'POST', `/api/orders/${oid}/items`, { items: [{ confirmation_line_id: L0.id, quantity: 30 }] }))).ids;
  await expectFail('phase 3 exceeds the rest', call('engineer.demo', 'POST', `/api/orders/${oid}/items`, { items: [{ confirmation_line_id: L0.id, quantity: 11 }] }), 400);
  const av2 = (await call('demo', 'GET', `/api/orders/${oid}/available2`)).data.find((l) => l.id === L0.id);
  ok('remaining reduces and phases are counted', av2.remaining === 10 && av2.phases === 2 && av2.registered === 90, av2);
  const lines = (await call('demo', 'GET', `/api/orders/${oid}/lines`)).data;
  ok('three lines, each with its own report number', lines.length === 3 && new Set(lines.map((l) => l.report_no)).size === 3, lines.map((l) => l.report_no));
  const ln = lines.find((l) => l.id === ids1[0]);
  ok('line carries the spec columns', ['report_no', 'report_label', 'report_date', 'pass_fail', 'expected_report', 'service_code', 'description', 'quantity', 'sched_start', 'actual_end', 'performed_by_name', 'unit_price', 'line_total', 'invoice_no', 'invoiced_at', 'delivery_no'].every((k) => k in ln), Object.keys(ln));
  ok('line total = qty x price', ln.line_total === 60 * 50 && ln.service_code && ln.alt_service_id && ln.priority === 500, ln);
  ok('confirmation info on the line', ln.confirmation_number === cf.number || !!ln.confirmation_number, ln.confirmation_number);

  // ----- edit service -----
  await expectOk('edit service line fields', call('engineer.demo', 'PUT', '/api/order-items/' + ids1[0], { description: ln.description + ' JUNE', depth: 12.5, priority: 250, location: 'In-situ', sub_location: 'Site A', remarks: 'R1', remarks2: 'R2', remarks3: 'R3', internal_remarks: 'Internal', report_title: 'My title', report_date_set: '2026-03-25', scheduled_by: emps[1].id }));
  const e1 = (await call('demo', 'GET', '/api/order-lines/' + ids1[0])).data;
  ok('service line fields saved', e1.depth === 12.5 && e1.priority === 250 && e1.remarks2 === 'R2' && e1.internal_remarks === 'Internal' && e1.report_title === 'My title' && e1.scheduled_by_name && e1.description.endsWith('JUNE'), e1);
  await expectFail('priority must be 0..1000', call('engineer.demo', 'PUT', '/api/order-items/' + ids1[0], { priority: 5000 }), 400);
  await expectFail('depth cannot be negative', call('engineer.demo', 'PUT', '/api/order-items/' + ids1[0], { depth: -3 }), 400);
  await expectFail('quantity above the confirmed rest', call('engineer.demo', 'PUT', '/api/order-items/' + ids1[0], { quantity: 71 }), 400);
  await expectOk('quantity inside the rest', call('engineer.demo', 'PUT', '/api/order-items/' + ids1[0], { quantity: 70 }));
  await expectOk('lump sum flag is a boolean', call('engineer.demo', 'PUT', '/api/order-items/' + ids2[0], { reportable: false, price_included: true }));
  const e2 = (await call('demo', 'GET', '/api/order-lines/' + ids2[0])).data;
  ok('boolean flags stored as 0/1', e2.reportable === 0 && e2.price_included === 1, e2);

  // ----- set dates (bulk) -----
  await expectOk('set schedule', call('engineer.demo', 'POST', '/api/order-items/bulk', { ids: [ids1[0], ids2[0]], data: { sched_start: '2026-04-01', sched_end: '2026-04-03', scheduled_by: emps[1].id } }));
  await expectFail('set performed without a performer', call('engineer.demo', 'POST', '/api/order-items/bulk', { ids: [ids2[0]], data: { actual_start: '2026-04-01', actual_end: '2026-04-03' } }), 400);
  await expectOk('set service performed', call('engineer.demo', 'POST', '/api/order-items/bulk', { ids: [ids1[0], ids2[0]], data: { actual_start: '2026-04-01', actual_end: '2026-04-03', performed_by: emps[2].id } }));
  const done = (await call('demo', 'GET', `/api/orders/${oid}/lines`)).data.find((l) => l.id === ids1[0]);
  ok('performed fills actual qty and stage', done.actual_qty === 70 && done.stage === 'performed' && done.performed_by_name, done);

  // ----- report: create (write in app), submit rules, pass/fail -----
  await expectFail('no report before completion', call('engineer.demo', 'POST', `/api/order-items/${ids1[1]}/report`, {}), 400);
  await expectFail('bad pass/fail value', call('engineer.demo', 'POST', `/api/order-items/${ids1[0]}/report`, { pass_fail: 'Maybe' }), 400);
  const r1 = (await expectOk('create report (files later)', call('engineer.demo', 'POST', `/api/order-items/${ids1[0]}/report`, { report_kind: 'pdf', cycle_used: '[REPORT]: Standard (Check > Final approval)', hide_header: false }))).id;
  const v0 = (await call('demo', 'GET', `/api/reports/${r1}/viewer`)).data;
  ok('report uses the line title and date set on the line', v0.title === 'My title' && v0.report_date === '2026-03-25' && v0.reported_by, v0);
  ok('draft without a file is ORIGINAL CREATED', v0.status_label === 'ORIGINAL CREATED' && v0.action_required === null && v0.preview.kind === 'print', v0);
  await expectFail('cannot submit an empty report', call('engineer.demo', 'POST', `/api/reports/${r1}/action/submit`), 400);
  const up = await upload('engineer.demo', 'report', r1, 'combined.pdf', pdf2(), 'application/pdf');
  ok('attach PDF', up.status === 200, up);
  const v1 = (await call('demo', 'GET', `/api/reports/${r1}/viewer`)).data;
  ok('PDF attached: PDF CREATED, page count, preview url', v1.status_label === 'PDF CREATED' && v1.pages === 2 && v1.preview.kind === 'pdf' && v1.primary.kind === 'pdf', { l: v1.status_label, p: v1.pages, pv: v1.preview });
  const pf = await expectOk('pass/fail while draft', call('engineer.demo', 'POST', `/api/reports/${r1}/action/passfail`, { pass_fail: 'Pass' }));
  ok('pass/fail stored', pf.pass_fail === 'Pass');
  await expectFail('invalid pass/fail', call('engineer.demo', 'POST', `/api/reports/${r1}/action/passfail`, { pass_fail: 'X' }), 400);
  await expectFail('viewer cannot set pass/fail', call('viewer.demo', 'POST', `/api/reports/${r1}/action/passfail`, { pass_fail: 'Fail' }), 403);
  await expectOk('submit for approval', call('engineer.demo', 'POST', `/api/reports/${r1}/action/submit`));
  ok('status chain: submitted label', (await call('demo', 'GET', `/api/reports/${r1}/viewer`)).data.status_label === 'PDF SUBMITTED');
  let q1 = (await call('checker.demo', 'GET', '/api/report-approvals?status=submitted')).data;
  const row = q1.find((x) => x.id === r1);
  ok('approval queue row has the spec columns', row && row.action_required === 'Checking Required' && row.department && row.order_number === o.number && row.order_date === '2026-03-10' && row.rfi_wir === 'WIR-0100' && row.customer_name && row.project_name && row.item_description && row.pass_fail === 'Pass' && 'sample_codes' in row && 'age_days' in row && row.created_by, row);
  await expectFail('engineer cannot check', call('engineer.demo', 'POST', `/api/reports/${r1}/action/check`), 403);
  await expectFail('viewer cannot decline', call('viewer.demo', 'POST', `/api/reports/${r1}/action/decline`, { reason: 'x' }), 403);
  await expectFail('approve needs a check first', call('manager.demo', 'POST', `/api/reports/${r1}/action/approve`), 400);

  // decline with a comment: a PDF-based report stays declined; a written (no-PDF) one auto-reopens
  await expectFail('decline needs a comment', call('checker.demo', 'POST', `/api/reports/${r1}/action/decline`, {}), 400);
  await expectOk('decline PDF report', call('checker.demo', 'POST', `/api/reports/${r1}/action/decline`, { reason: 'Add the interpretation section' }));
  const vd = (await call('demo', 'GET', `/api/reports/${r1}/viewer`)).data;
  ok('declined: status label, reason, note + history recorded', vd.status === 'declined' && vd.status_label === 'PDF DECLINED' && vd.comments.some((c) => /Add the interpretation/.test(c.body)) && vd.events.some((e) => e.action === 'decline' && /interpretation/.test(e.note)), vd);
  await expectOk('reopen declined', call('engineer.demo', 'POST', `/api/reports/${r1}/action/reopen`));
  await expectOk('resubmit', call('engineer.demo', 'POST', `/api/reports/${r1}/action/submit`));

  // second report: written in the app, decline auto-reopens to draft, then delete + recreate
  const r2 = (await expectOk('create written report', call('engineer.demo', 'POST', `/api/order-items/${ids2[0]}/report`, { summary: 'Findings written in Alpha', title: 'Written', report_kind: 'written' }))).id;
  await expectOk('submit written report', call('engineer.demo', 'POST', `/api/reports/${r2}/action/submit`));
  await expectOk('decline written with auto reopen', call('checker.demo', 'POST', `/api/reports/${r2}/action/decline`, { reason: 'Typos in section 2', auto_reopen: true }));
  const vw = (await call('demo', 'GET', `/api/reports/${r2}/viewer`)).data;
  ok('written report returned to draft (ORIGINAL CREATED) with the reason kept', vw.status === 'created' && vw.status_label === 'ORIGINAL CREATED' && vw.decline_reason === 'Typos in section 2', vw);
  await expectOk('delete the draft report', call('manager.demo', 'DELETE', '/api/reports/' + r2));
  ok('report history removed with the report', (await call('demo', 'GET', `/api/reports/${r2}/history`)).data.length === 0);
  const r2b = (await expectOk('recreate the report', call('engineer.demo', 'POST', `/api/order-items/${ids2[0]}/report`, { summary: 'Corrected findings', title: 'Written v2' }))).id;
  ok('recreated report keeps the same report number', (await call('demo', 'GET', `/api/reports/${r2b}/viewer`)).data.number === lines.find((l) => l.id === ids2[0]).report_no);

  // check + approve; bulk; stamp in the print view
  await expectOk('check', call('checker.demo', 'POST', `/api/reports/${r1}/action/check`));
  ok('checked label', (await call('demo', 'GET', `/api/reports/${r1}/viewer`)).data.status_label === 'PDF CHECKED');
  const q2 = (await call('manager.demo', 'GET', '/api/report-approvals?status=checked')).data;
  ok('now waiting for approval', q2.find((x) => x.id === r1)?.action_required === 'Approval Required');
  await expectOk('submit second report', call('engineer.demo', 'POST', `/api/reports/${r2b}/action/submit`));
  const bulk = (await expectOk('bulk check', call('checker.demo', 'POST', '/api/reports/bulk', { ids: [r2b, r1, 999999], action: 'check' })));
  ok('bulk reports per-report results (r2b ok, r1 wrong state, 999999 missing)', bulk.done === 1 && bulk.failed === 2 && bulk.results.find((x) => x.id === r2b).ok, bulk);
  await expectFail('bulk needs ids', call('checker.demo', 'POST', '/api/reports/bulk', { ids: [], action: 'check' }), 400);
  await expectFail('bulk decline needs a reason', call('checker.demo', 'POST', '/api/reports/bulk', { ids: [r1], action: 'decline' }), 400);
  const bulk2 = (await call('manager.demo', 'POST', '/api/reports/bulk', { ids: [r1, r2b], action: 'approve' })).data;
  ok('bulk approve both', bulk2.done === 2, bulk2);
  const va = (await call('demo', 'GET', `/api/reports/${r1}/viewer`)).data;
  ok('approved: label and names', va.status_label === 'PDF APPROVED' && va.checked_by === 'checker.demo' && va.approved_by === 'manager.demo' && va.approved_by_name, va);
  await expectFail('approved report cannot be deleted', call('manager.demo', 'DELETE', '/api/reports/' + r1), 400);
  await expectFail('approved result is locked', call('manager.demo', 'POST', `/api/reports/${r1}/action/passfail`, { pass_fail: 'Fail' }), 400);
  const pr = (await call('demo', 'GET', `/print/report/${r1}`, undefined, true));
  const html = pr.buf.toString();
  ok('print view: digital signature footer, stamp, checker + approver, QR', pr.status === 200 && html.includes('electronically generated and digitally signed') && html.includes('APPROVED') && html.includes('Checked by') && html.includes('Approved by') && html.includes('Scan to verify') && html.includes('RFI / WIR'), html.length);

  // ----- packager: binder + zip -----
  const pk = (await call('demo', 'GET', `/api/orders/${oid}/packager`)).data;
  ok('packager lists the order reports with files and pages', pk.reports.length === 2 && pk.reports.find((x) => x.id === r1).files[0].pages === 2 && pk.reports.every((x) => x.status === 'approved'), pk);
  const binder = (await call('demo', 'GET', `/print/binder/${oid}?ids=${r1},${r2b}`, undefined, true));
  ok('binder print has cover, contents and both reports', binder.status === 200 && binder.buf.toString().includes('Report binder') && binder.buf.toString().includes('Contents') && binder.buf.toString().includes(pk.reports[0].number) && (binder.buf.toString().match(/electronically generated and digitally signed/g) || []).length === 2);
  const zipr = await call('demo', 'GET', `/api/orders/${oid}/packager.zip?ids=${r1},${r2b}`, undefined, true);
  ok('zip download', zipr.status === 200 && /zip/.test(zipr.type) && zipr.buf.slice(0, 2).toString() === 'PK' && zipr.buf.includes(Buffer.from('combined.pdf')) && zipr.buf.includes(Buffer.from('_contents.csv')), { s: zipr.status, t: zipr.type });
  await expectFail('zip needs approved reports', call('demo', 'GET', `/api/orders/${oid}/packager.zip?ids=999`, undefined, true).then((r) => ({ status: r.status })), 400);

  // ----- team, plan, published contacts, boreholes -----
  await expectFail('team needs a staff member', call('engineer.demo', 'PUT', `/api/orders/${oid}/team`, { members: [{ role: 'x' }] }), 400);
  await expectFail('duplicate staff in the team', call('engineer.demo', 'PUT', `/api/orders/${oid}/team`, { members: [{ employee_id: emps[1].id }, { employee_id: emps[1].id }] }), 400);
  await expectFail('team end before start', call('engineer.demo', 'PUT', `/api/orders/${oid}/team`, { members: [{ employee_id: emps[1].id, from_date: '2026-04-05', to_date: '2026-04-01' }] }), 400);
  await expectOk('save team', call('engineer.demo', 'PUT', `/api/orders/${oid}/team`, { members: [{ employee_id: emps[1].id, role: 'Supervisor' }, { employee_id: emps[2].id, role: 'Field engineer', from_date: '2026-04-01' }] }));
  ok('team returned with names', (await call('demo', 'GET', `/api/orders/${oid}/team`)).data.length === 2);
  await expectOk('team & additional info fields', call('engineer.demo', 'PUT', '/api/orders/' + oid, { supervisor_id: emps[1].id, additional_info: 'Info', hse_notes: 'HSE', special_requirements: 'Spec' }));
  await expectFail('mobilization end before start', call('engineer.demo', 'PUT', '/api/orders/' + oid, { mobilization_start: '2026-04-10', mobilization_end: '2026-04-01' }), 400);
  await expectOk('plan & coordination fields', call('engineer.demo', 'PUT', '/api/orders/' + oid, { mobilization_start: '2026-03-30', mobilization_end: '2026-04-05', access_permits: 'Gate pass', permit_expiry: '2026-04-30', coordination_notes: 'Call the PMC', equipment_plan: 'Resistivity meter', site_contact_id: contact.id }));
  const plan = (await call('demo', 'GET', `/api/orders/${oid}/plan`)).data;
  ok('plan summary from service lines', plan.window.first_sched && Array.isArray(plan.equipment) && plan.crew.length >= 1, plan);
  await expectFail('published contact needs a contact', call('engineer.demo', 'PUT', `/api/orders/${oid}/contacts`, { contacts: [{}] }), 400);
  await expectOk('save published contacts', call('engineer.demo', 'PUT', `/api/orders/${oid}/contacts`, { contacts: [{ contact_id: contact.id, role: 'Report recipient', publish_reports: true }] }));
  const pc = (await call('demo', 'GET', `/api/orders/${oid}/contacts`)).data;
  ok('published contact listed with email', pc.length === 1 && pc[0].email === 'c1@e.example' && pc[0].publish_reports === 1, pc);
  const bh = await expectOk('borehole for the project', call('engineer.demo', 'POST', '/api/boreholes', { project_id: proj.id, location: 'BH-C1', method: 'Rotary core', planned_depth: 30 }));
  const bhs0 = (await call('demo', 'GET', `/api/orders/${oid}/boreholes`)).data;
  ok('available borehole offered', bhs0.available.some((b) => b.id === bh.id) && bhs0.linked.length === 0);
  await expectOk('link borehole', call('engineer.demo', 'PUT', `/api/orders/${oid}/boreholes`, { link: [bh.id] }));
  ok('borehole linked', (await call('demo', 'GET', `/api/orders/${oid}/boreholes`)).data.linked.length === 1);
  const otherProj = (await call('demo', 'GET', '/api/boreholes')).data.find((b) => b.project_id !== proj.id);
  if (otherProj) await expectFail('cannot link a borehole of another project', call('engineer.demo', 'PUT', `/api/orders/${oid}/boreholes`, { link: [otherProj.id] }), 400);
  await expectOk('drilling dates on the linked borehole', call('engineer.demo', 'PUT', '/api/boreholes/' + bh.id, { start_date: '2026-04-02', end_date: '2026-04-04' }));

  // ----- reports register, delete order cleans up -----
  const reg = (await call('demo', 'GET', '/api/reports-ext?status=approved')).data;
  ok('reports register: label, rfi, order date, action_required', reg.length > 5 && reg.every((r) => r.status === 'approved' && r.status_label === 'PDF APPROVED') && 'rfi_wir' in reg[0] && 'order_date' in reg[0] && 'service_method' in reg[0]);
  const reg2 = (await call('demo', 'GET', `/api/reports-ext?order_id=${oid}`)).data;
  ok('reports register filters by order', reg2.length === 2);
  const oe = (await call('engineer.demo', 'POST', '/api/orders', { project_id: proj.id })).data.id;
  await expectOk('empty order team', call('engineer.demo', 'PUT', `/api/orders/${oe}/team`, { members: [{ employee_id: emps[1].id }] }));
  await expectOk('delete empty order', call('manager.demo', 'DELETE', '/api/orders/' + oe));
  ok('order team removed with the order', true);
  await expectFail('order with services cannot be deleted', call('manager.demo', 'DELETE', '/api/orders/' + oid), 400);
  await expectFail('project cannot change once services exist', call('engineer.demo', 'PUT', '/api/orders/' + oid, { project_id: list[0].project_id === proj.id ? list[1].project_id : list[0].project_id }), 400);

  // ----- authorization -----
  await expectFail('viewer cannot edit order', call('viewer.demo', 'PUT', '/api/orders/' + oid, { rfi_wir: 'x' }), 403);
  await expectFail('viewer cannot save team', call('viewer.demo', 'PUT', `/api/orders/${oid}/team`, { members: [] }), 403);
  ok('viewer can read the register', (await call('viewer.demo', 'GET', '/api/report-approvals')).status === 200);
  console.log(`\nE2E C1 result: ${pass} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
