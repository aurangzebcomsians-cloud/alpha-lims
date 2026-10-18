// End-to-end workflow test. Run against a throwaway database:
//   ALPHA_DATA=/tmp/alpha-e2e node server/seed.js && ALPHA_DATA=/tmp/alpha-e2e PORT=4399 node server/index.js &
//   BASE=http://localhost:4399 node test/e2e.js
const BASE = process.env.BASE || 'http://localhost:4399';
let passed = 0, failed = 0;
const sessions = {};
async function call(user, method, url, body) {
  const headers = { 'X-Requested-With': 'alpha', 'Content-Type': 'application/json' };
  if (sessions[user]) headers.Cookie = sessions[user];
  const res = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = res.headers.get('set-cookie');
  if (sc) sessions[user] = sc.split(';')[0];
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch (_) { data = text; }
  return { status: res.status, data };
}
const login = (u) => call(u, 'POST', '/api/login', { username: u, password: 'Alpha@2026' });
const ok = (name, cond, extra) => { if (cond) { passed++; } else { failed++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra) : ''); } };
const expectOk = async (name, p) => { const r = await p; ok(name, r.status >= 200 && r.status < 300, r); return r.data; };
const expectFail = async (name, p, code) => { const r = await p; ok(name + ' (should be rejected)', code ? r.status === code : r.status >= 400, r); return r; };

(async () => {
  for (const u of ['demo', 'engineer.demo', 'checker.demo', 'manager.demo', 'finance.demo', 'viewer.demo']) await login(u);
  ok('bad password rejected', (await call('x', 'POST', '/api/login', { username: 'demo', password: 'nope' })).status === 401);
  ok('unauthenticated blocked', (await call('anon', 'GET', '/api/customers')).status === 401);
  ok('csrf header required', (await fetch(BASE + '/api/customers', { method: 'POST', headers: { Cookie: sessions.demo, 'Content-Type': 'application/json' }, body: '{}' })).status === 403);

  // ----- customer / project -----
  await expectFail('viewer cannot create customer', call('viewer.demo', 'POST', '/api/customers', { name: 'X' }), 403);
  await expectFail('customer needs a name', call('engineer.demo', 'POST', '/api/customers', {}), 400);
  await expectFail('tax identity needs number', call('engineer.demo', 'POST', '/api/customers', { name: 'T', has_identity: true }), 400);
  const cust = await expectOk('create customer', call('engineer.demo', 'POST', '/api/customers', { name: 'E2E Customer Co.', type: 'Contractor', has_identity: true, tax_no: '399999999900003', terms: '30 days' }));
  const proj = await expectOk('create project', call('engineer.demo', 'POST', '/api/projects', { name: 'E2E survey', customer_id: cust.id, parties: [{ role: 'Owner', customer_id: cust.id }] }));
  const contact = await expectOk('create contact', call('engineer.demo', 'POST', '/api/contacts', { customer_id: cust.id, name: 'Eng. Test', mobile: '500000000', email: 't@e.example' }));

  // ----- quotation -----
  const svcs = (await call('demo', 'GET', '/api/services')).data.filter((s) => s.service_group !== 'SUP');
  await expectFail('quote requires project', call('engineer.demo', 'POST', '/api/quotations', { lines: [] }), 400);
  await expectFail('negative qty rejected', call('engineer.demo', 'POST', '/api/quotations', { project_id: proj.id, lines: [{ service_id: svcs[0].id, quantity: -1 }] }), 400);
  const qt = await expectOk('create quotation', call('engineer.demo', 'POST', '/api/quotations', { project_id: proj.id, contact_id: contact.id, subject: 'E2E', discount_pct: 10, vat_pct: 15, lines: [{ service_id: svcs[0].id, quantity: 1000, unit_price: 100 }, { service_id: svcs[1].id, quantity: 500, unit_price: 50 }, { service_id: svcs[2].id, quantity: 0, price_only: 1, unit_price: 70 }] }));
  let q1 = (await call('demo', 'GET', '/api/quotations/' + qt.id)).data;
  ok('totals: subtotal 125000', q1.subtotal === 125000, q1.subtotal);
  ok('totals: discount 12500', q1.discount_amount === 12500, q1.discount_amount);
  ok('totals: vat 16875', q1.tax_amount === 16875, q1.tax_amount);
  ok('totals: total 129375', q1.total === 129375, q1.total);
  ok('number format', /^ALP-Q-\d\d-\d{5}$/.test(q1.number), q1.number);
  await expectFail('engineer cannot check', call('engineer.demo', 'POST', `/api/quotations/${qt.id}/action/check`), 403);
  await expectFail('cannot check a draft', call('checker.demo', 'POST', `/api/quotations/${qt.id}/action/check`), 400);
  await expectOk('submit', call('engineer.demo', 'POST', `/api/quotations/${qt.id}/action/submit`));
  await expectFail('locked while checking (edit)', call('engineer.demo', 'PUT', '/api/quotations/' + qt.id, { subject: 'hack' }), 400);
  await expectFail('decline needs reason', call('checker.demo', 'POST', `/api/quotations/${qt.id}/action/decline`, {}), 400);
  await expectOk('decline', call('checker.demo', 'POST', `/api/quotations/${qt.id}/action/decline`, { reason: 'Price too low' }));
  await expectOk('reopen', call('engineer.demo', 'POST', `/api/quotations/${qt.id}/action/reopen`));
  await expectOk('edit draft', call('engineer.demo', 'PUT', '/api/quotations/' + qt.id, { subject: 'E2E revised' }));
  await expectOk('resubmit', call('engineer.demo', 'POST', `/api/quotations/${qt.id}/action/submit`));
  await expectFail('manager cannot skip check', call('manager.demo', 'POST', `/api/quotations/${qt.id}/action/approve`), 400);
  await expectOk('check', call('checker.demo', 'POST', `/api/quotations/${qt.id}/action/check`));
  await expectFail('checker cannot approve', call('checker.demo', 'POST', `/api/quotations/${qt.id}/action/approve`), 403);
  await expectOk('approve', call('manager.demo', 'POST', `/api/quotations/${qt.id}/action/approve`));
  await expectFail('approved quote cannot be edited', call('demo', 'PUT', '/api/quotations/' + qt.id, { subject: 'x' }), 400);

  // revision keeps original, then confirm the latest
  const rev = await expectOk('revise', call('engineer.demo', 'POST', `/api/quotations/${qt.id}/revise`));
  const r1 = (await call('demo', 'GET', '/api/quotations/' + rev.id)).data;
  ok('revision is rev 1 same number', r1.rev === 1 && r1.number === q1.number && r1.status === 'draft');
  ok('old revision no longer latest', (await call('demo', 'GET', '/api/quotations/' + qt.id)).data.is_latest === 0);
  await expectOk('delete draft revision', call('engineer.demo', 'DELETE', '/api/quotations/' + rev.id));
  ok('rev0 latest again', (await call('demo', 'GET', '/api/quotations/' + qt.id)).data.is_latest === 1);

  // ----- confirmation (part, then rest) -----
  const lines = q1.lines.length ? q1.lines : (await call('demo', 'GET', '/api/quotations/' + qt.id)).data.lines;
  const L = (await call('demo', 'GET', '/api/quotations/' + qt.id)).data.lines;
  const cf1 = await expectOk('part confirmation', call('engineer.demo', 'POST', '/api/confirmations', { quotation_id: qt.id, po_number: 'PO-E2E-1', lines: [{ quotation_line_id: L[0].id, quantity: 600 }] }));
  ok('quote part confirmed', (await call('demo', 'GET', '/api/quotations/' + qt.id)).data.status === 'part_confirmed');
  await expectFail('order before contract review', call('engineer.demo', 'POST', '/api/orders', { project_id: proj.id }).then(async (o) => call('engineer.demo', 'POST', `/api/orders/${o.data.id}/items`, { items: [{ confirmation_line_id: (await call('demo', 'GET', '/api/confirmations/' + cf1.id)).data.lines[0].id, quantity: 10 }] })), 400);
  await expectFail('engineer cannot approve confirmation', call('engineer.demo', 'POST', `/api/confirmations/${cf1.id}/action/approve`), 403);
  await expectOk('approve confirmation', call('manager.demo', 'POST', `/api/confirmations/${cf1.id}/action/approve`));
  const cf2 = await expectOk('confirm the rest', call('engineer.demo', 'POST', '/api/confirmations', { quotation_id: qt.id, po_number: 'PO-E2E-2', lines: [{ quotation_line_id: L[0].id, quantity: 400 }, { quotation_line_id: L[1].id, quantity: 500 }, { quotation_line_id: L[2].id, quantity: null }] }));
  ok('quote fully confirmed', (await call('demo', 'GET', '/api/quotations/' + qt.id)).data.status === 'confirmed');
  await expectOk('approve confirmation 2', call('manager.demo', 'POST', `/api/confirmations/${cf2.id}/action/approve`));
  const direct = await expectOk('direct confirmation', call('engineer.demo', 'POST', '/api/confirmations', { kind: 'direct', project_id: proj.id, authorization: 'Cash payment', receipt_no: 'R1', lines: [{ service_id: svcs[3].id, quantity: 200, unit_price: 40 }] }));
  await expectOk('approve direct', call('manager.demo', 'POST', `/api/confirmations/${direct.id}/action/approve`));

  // ----- order, over-registration guard -----
  const ord = await expectOk('create order', call('engineer.demo', 'POST', '/api/orders', { project_id: proj.id }));
  const c1 = (await call('demo', 'GET', '/api/confirmations/' + cf1.id)).data;
  const c2 = (await call('demo', 'GET', '/api/confirmations/' + cf2.id)).data;
  const line1 = c1.lines[0], line2a = c2.lines.find((l) => l.description === L[0].description), line2b = c2.lines.find((l) => l.description === L[1].description);
  await expectFail('cannot exceed confirmed qty', call('engineer.demo', 'POST', `/api/orders/${ord.id}/items`, { items: [{ confirmation_line_id: line1.id, quantity: 601 }] }), 400);
  const emps = (await call('demo', 'GET', '/api/employees')).data;
  const i1 = (await expectOk('add item (phase 1)', call('engineer.demo', 'POST', `/api/orders/${ord.id}/items`, { items: [{ confirmation_line_id: line1.id, quantity: 600, performed_by: emps[2].id, sched_start: '2026-10-01', sched_end: '2026-10-03' }, { confirmation_line_id: line2b.id, quantity: 500 }] }))).ids;
  const c1after = (await call('demo', 'GET', '/api/confirmations/' + cf1.id)).data.lines[0];
  ok('remaining reduces to 0', c1after.remaining === 0, c1after);
  await expectFail('schedule end before start', call('engineer.demo', 'PUT', '/api/order-items/' + i1[0], { sched_start: '2026-10-05', sched_end: '2026-10-01' }), 400);
  await expectFail('create report before completion', call('engineer.demo', 'POST', `/api/order-items/${i1[0]}/report`, {}), 400);
  await expectFail('completion needs start date', call('engineer.demo', 'PUT', '/api/order-items/' + i1[0], { actual_end: '2026-10-03' }), 400);
  await expectOk('complete activity 1', call('engineer.demo', 'PUT', '/api/order-items/' + i1[0], { actual_start: '2026-10-01', actual_end: '2026-10-03', actual_qty: 590, performed_by: emps[2].id }));
  await expectOk('complete activity 2', call('engineer.demo', 'PUT', '/api/order-items/' + i1[1], { actual_start: '2026-10-02', actual_end: '2026-10-04', performed_by: emps[3].id }));
  const ph2 = await expectOk('add phase 2 item', call('engineer.demo', 'POST', `/api/orders/${ord.id}/items`, { items: [{ confirmation_line_id: line2a.id, quantity: 400 }] }));
  await expectFail('no more than confirmed for line 2a', call('engineer.demo', 'POST', `/api/orders/${ord.id}/items`, { items: [{ confirmation_line_id: line2a.id, quantity: 1 }] }), 400);

  // ----- report workflow -----
  const rep = await expectOk('create report', call('engineer.demo', 'POST', `/api/order-items/${i1[0]}/report`, { report_date: '2026-10-07' }));
  await expectFail('submit empty report', call('engineer.demo', 'POST', `/api/reports/${rep.id}/action/submit`), 400);
  await expectOk('write summary', call('engineer.demo', 'PUT', '/api/reports/' + rep.id, { summary: 'Findings...' }));
  await expectOk('submit report', call('engineer.demo', 'POST', `/api/reports/${rep.id}/action/submit`));
  await expectFail('report locked', call('engineer.demo', 'PUT', '/api/reports/' + rep.id, { summary: 'x' }), 400);
  await expectOk('decline report', call('checker.demo', 'POST', `/api/reports/${rep.id}/action/decline`, { reason: 'Missing table' }));
  await expectOk('reopen report', call('engineer.demo', 'POST', `/api/reports/${rep.id}/action/reopen`));
  await expectOk('resubmit report', call('engineer.demo', 'POST', `/api/reports/${rep.id}/action/submit`));
  await expectFail('approve before check', call('manager.demo', 'POST', `/api/reports/${rep.id}/action/approve`), 400);
  await expectOk('check report', call('checker.demo', 'POST', `/api/reports/${rep.id}/action/check`));
  await expectOk('approve report', call('manager.demo', 'POST', `/api/reports/${rep.id}/action/approve`));
  await expectFail('cannot delete approved report', call('demo', 'DELETE', '/api/reports/' + rep.id), 400);
  const rep2 = await expectOk('create report 2', call('engineer.demo', 'POST', `/api/order-items/${i1[1]}/report`, { summary: 'ok' }));
  for (const [u, a] of [['engineer.demo', 'submit'], ['checker.demo', 'check'], ['manager.demo', 'approve']]) await expectOk(`report2 ${a}`, call(u, 'POST', `/api/reports/${rep2.id}/action/${a}`));
  const repData = (await call('demo', 'GET', '/api/reports/' + rep.id)).data;
  const verify = await fetch(BASE + '/verify/' + repData.token);
  ok('public QR verification works', verify.status === 200 && (await verify.text()).includes('Authentic'));
  ok('bad token verification safe', (await (await fetch(BASE + '/verify/zzzz')).text()).includes('could not be verified'));

  // ----- delivery -----
  const del = await expectOk('create delivery', call('engineer.demo', 'POST', '/api/deliveries', { project_id: proj.id, received_by: 'Eng. Test', contact_id: contact.id }));
  await expectFail('pdf needs lines', call('engineer.demo', 'POST', `/api/deliveries/${del.id}/action/pdf`), 400);
  const cands = (await call('demo', 'GET', `/api/deliveries/${del.id}/candidates`)).data;
  ok('two approved reports are candidates', cands.length === 2, cands);
  await expectOk('add reports to delivery', call('engineer.demo', 'POST', `/api/deliveries/${del.id}/items`, { report_ids: cands.map((c) => c.id) }));
  ok('delivered reports no longer candidates', (await call('demo', 'GET', `/api/deliveries/${del.id}/candidates`)).data.length === 0);
  await expectFail('approve before pdf', call('manager.demo', 'POST', `/api/deliveries/${del.id}/action/approve`), 400);
  await expectOk('create pdf', call('engineer.demo', 'POST', `/api/deliveries/${del.id}/action/pdf`));
  await expectOk('approve delivery (signed)', call('manager.demo', 'POST', `/api/deliveries/${del.id}/action/approve`));

  // ----- bill of quantity -----
  const inv = await expectOk('create invoice', call('engineer.demo', 'POST', '/api/invoices', { project_id: proj.id, vat_pct: 15, discount_pct: 0 }));
  const cand = (await call('demo', 'GET', `/api/invoices/${inv.id}/candidates`)).data;
  ok('two completed activities to invoice', cand.length === 2, cand.map((c) => c.id));
  const candAll = (await call('demo', 'GET', `/api/invoices/${inv.id}/candidates?all=1`)).data;
  ok('incomplete included with all=1', candAll.length === 3);
  await expectOk('add lines', call('engineer.demo', 'POST', `/api/invoices/${inv.id}/items`, { item_ids: cand.map((c) => c.id) }));
  await expectFail('cannot double-invoice', call('engineer.demo', 'POST', `/api/invoices/${inv.id}/items`, { item_ids: [cand[0].id] }), 400);
  const iv = (await call('demo', 'GET', '/api/invoices/' + inv.id)).data;
  const expected = 590 * 100 + 500 * 50; // actual qty used for the first activity
  ok('invoice uses actual quantity', iv.subtotal === expected, iv.subtotal);
  ok('invoice vat', Math.abs(iv.tax_amount - expected * 0.15) < 0.01 && Math.abs(iv.total - expected * 1.15) < 0.01, iv);
  await expectFail('activity locked after invoicing', call('engineer.demo', 'PUT', '/api/order-items/' + i1[0], { actual_qty: 1 }), 400);
  await expectFail('engineer cannot approve invoice', call('engineer.demo', 'POST', `/api/invoices/${inv.id}/action/approve`), 403);
  await expectFail('tax before approval', call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/tax`), 400);
  await expectOk('finance approves', call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/approve`));
  await expectFail('approved invoice locked', call('engineer.demo', 'DELETE', '/api/invoices/' + inv.id), 400);
  await expectOk('tax invoice', call('finance.demo', 'POST', `/api/invoices/${inv.id}/action/tax`));
  const pr = await fetch(BASE + '/print/invoice/' + inv.id, { headers: { Cookie: sessions.demo } });
  ok('tax invoice prints', pr.status === 200 && (await pr.text()).includes('Tax invoice'));

  // ----- misc -----
  const ct = await call('demo', 'GET', '/api/centre/to_invoice');
  ok('pending to_invoice excludes invoiced', !ct.data.rows.some((r) => r.id === i1[0]));
  ok('dashboard loads', (await call('demo', 'GET', '/api/dashboard')).status === 200);
  await expectFail('cannot delete customer with projects', call('manager.demo', 'DELETE', '/api/customers/' + cust.id), 400);
  await expectFail('viewer read-only (order)', call('viewer.demo', 'POST', '/api/orders', { project_id: proj.id }), 403);
  ok('viewer can read', (await call('viewer.demo', 'GET', '/api/quotations')).status === 200);
  ok('audit trail recorded', (await call('demo', 'GET', '/api/audit?limit=50')).data.some((a) => a.action === 'approve'));
  const fdata = new FormData(); fdata.append('entity', 'report'); fdata.append('entity_id', String(rep.id)); fdata.append('category', 'Report'); fdata.append('file', new Blob(['hello'], { type: 'text/plain' }), 'combined.txt');
  const up = await fetch(BASE + '/api/files', { method: 'POST', headers: { Cookie: sessions.demo, 'X-Requested-With': 'alpha' }, body: fdata });
  ok('file upload', up.status === 200, up.status);
  const fl = (await call('demo', 'GET', `/api/files?entity=report&entity_id=${rep.id}`)).data;
  ok('file listed', fl.length === 1 && fl[0].name === 'combined.txt');
  const dl = await fetch(BASE + '/files/' + fl[0].id, { headers: { Cookie: sessions.demo } });
  ok('file download is attachment (no inline html)', dl.headers.get('content-disposition').startsWith('attachment') && (await dl.text()) === 'hello');
  ok('files need login', (await fetch(BASE + '/files/' + fl[0].id)).status === 401);

  console.log(`\nE2E result: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('E2E crashed:', e); process.exit(2); });
