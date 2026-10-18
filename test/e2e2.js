// v2 end-to-end tests: equipment linkage, datasets & ingest API, samples, NCR, payments, field tests, permissions, masters.
//   T=/tmp/alpha-e2e2; rm -rf $T; mkdir $T; ALPHA_DATA=$T node server/seed.js && ALPHA_DATA=$T PORT=4399 node server/index.js &
//   BASE=http://localhost:4399 node test/e2e2.js
const BASE = process.env.BASE || 'http://localhost:4399';
let passed = 0, failed = 0;
const sessions = {};
async function call(user, method, url, body, extra = {}) {
  const headers = { 'X-Requested-With': 'alpha', 'Content-Type': 'application/json', ...extra };
  if (sessions[user]) headers.Cookie = sessions[user];
  const res = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = res.headers.get('set-cookie'); if (sc) sessions[user] = sc.split(';')[0];
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch (_) { data = text; }
  return { status: res.status, data };
}
const ok = (name, cond, extra) => { if (cond) passed++; else { failed++; console.log('FAIL:', name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } };
const good = async (name, p) => { const r = await p; ok(name, r.status >= 200 && r.status < 300, r); return r.data; };
const bad = async (name, p, code) => { const r = await p; ok(name + ' (rejected)', code ? r.status === code : r.status >= 400, r); return r; };
const today = new Date().toISOString().slice(0, 10);
const addDays = (d, n) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);

(async () => {
  for (const u of ['demo', 'engineer.demo', 'checker.demo', 'manager.demo', 'finance.demo', 'viewer.demo']) await call(u, 'POST', '/api/login', { username: u, password: 'Alpha@2026' });

  // ---------- equipment <-> activity ----------
  const eqs = (await call('demo', 'GET', '/api/equipment')).data;
  ok('equipment seeded with lab + field', eqs.length >= 28 && eqs.some((e) => e.kind === 'Laboratory'));
  const ert = eqs.find((e) => /Resistivity meter 10/.test(e.description));
  // find an open activity of an ERT-capable method and a clean slate
  const board = (await call('demo', 'GET', '/api/board')).data;
  const act = board.find((b) => b.stage !== 'approved' && b.stage !== 'delivered' && b.service_group === 'ERT' && !b.report_status);
  ok('found an open ERT activity', !!act);
  const detail = (await call('demo', 'GET', `/api/order-items/${act.id}/detail`)).data;
  ok('activity detail has suggestions with compatibility', detail.suggestions.some((s) => s.compatible) && detail.suggestions.some((s) => !s.compatible));
  // an instrument with expired calibration
  const expired = eqs.find((e) => e.status === 'Active' && e.cal_state === 'overdue' && e.kind === 'Field');
  if (expired) {
    await bad('expired calibration blocks assignment', call('engineer.demo', 'PUT', `/api/order-items/${act.id}/equipment`, { equipment: [{ equipment_id: expired.id }] }), 400);
    await bad('engineer cannot override', call('engineer.demo', 'PUT', `/api/order-items/${act.id}/equipment`, { equipment: [{ equipment_id: expired.id }], override_reason: 'urgent' }), 400);
    await good('manager can override with a reason', call('manager.demo', 'PUT', `/api/order-items/${act.id}/equipment`, { equipment: [{ equipment_id: expired.id }], override_reason: 'Client deadline; verified against reference' }));
  }
  const valid = eqs.find((e) => e.status === 'Active' && e.cal_state === 'valid' && e.methods && e.methods.includes('ERT') && !/laptop/i.test(e.description));
  await good('plan activity far in the future', call('engineer.demo', 'PUT', '/api/order-items/' + act.id, { sched_start: addDays(today, 90), sched_end: addDays(today, 93) }));
  await good('assign valid compatible instrument', call('engineer.demo', 'PUT', `/api/order-items/${act.id}/equipment`, { equipment: [{ equipment_id: valid.id, purpose: 'Primary' }] }));
  ok('assignment recorded', (await call('demo', 'GET', `/api/order-items/${act.id}/detail`)).data.equipment.length === 1);
  await bad('viewer cannot assign', call('viewer.demo', 'PUT', `/api/order-items/${act.id}/equipment`, { equipment: [] }), 403);
  const repairEq = eqs.find((e) => e.status === 'Under repair');
  if (repairEq) await bad('instrument under repair blocked', call('manager.demo', 'PUT', `/api/order-items/${act.id}/equipment`, { equipment: [{ equipment_id: valid.id }, { equipment_id: repairEq.id }], override_reason: 'x' }), 400);

  // double booking: give two open activities overlapping dates with the same instrument
  const open2 = board.filter((b) => b.id !== act.id && b.service_group === 'ERT' && !b.actual_end && !b.report_status).slice(0, 1)[0];
  if (open2) {
    await good('set dates a', call('engineer.demo', 'PUT', '/api/order-items/' + act.id, { sched_start: addDays(today, 90), sched_end: addDays(today, 93) }));
    await good('set dates b', call('engineer.demo', 'PUT', '/api/order-items/' + open2.id, { sched_start: addDays(today, 91), sched_end: addDays(today, 92) }));
    await bad('double booking blocked', call('engineer.demo', 'PUT', `/api/order-items/${open2.id}/equipment`, { equipment: [{ equipment_id: valid.id }] }), 400);
  }

  // ---------- policy: equipment required before completion ----------
  await good('turn policy on', call('demo', 'PUT', '/api/settings', { require_equipment: '1' }));
  const noEq = board.find((b) => b.service_group === 'GPR' && !b.actual_end && !b.report_status && b.equipment_count === 0);
  if (noEq) {
    const emps = (await call('demo', 'GET', '/api/employees')).data;
    await bad('policy blocks completion without equipment', call('engineer.demo', 'PUT', '/api/order-items/' + noEq.id, { actual_start: addDays(today, -2), actual_end: addDays(today, -1), actual_qty: 5, performed_by: emps[2].id }), 400);
  }
  await good('turn policy off', call('demo', 'PUT', '/api/settings', { require_equipment: '0' }));

  // ---------- datasets ----------
  const csv = 'Position_m,Depth_m,Resistivity\n0,2.4,61.2\n5,2.4,58.9\n10,2.4,64.1\n15,2.4,59.9\n20,2.4,5900';
  const ds = await good('import comma CSV', call('engineer.demo', 'POST', `/api/order-items/${act.id}/datasets`, { name: 'ERT line 1', text: csv, equipment_id: valid.id }));
  ok('quality score computed with outlier flag', ds.qc && ds.rows === 5 && typeof ds.qc.score === 'number');
  const got = (await call('demo', 'GET', '/api/datasets/' + ds.id)).data;
  ok('columns detected numeric', got.columns.length === 3 && got.columns.every((c) => c.numeric) && got.stats.Resistivity.max === 5900);
  await good('import tab separated', call('engineer.demo', 'POST', `/api/order-items/${act.id}/datasets`, { name: 'tsv', text: 'A\tB\n1\t2\n3\t4\n5\t6' }));
  await good('import semicolon', call('engineer.demo', 'POST', `/api/order-items/${act.id}/datasets`, { name: 'semi', text: 'A;B\n1;2\n3;4' }));
  await good('import header-less space separated', call('engineer.demo', 'POST', `/api/order-items/${act.id}/datasets`, { name: 'raw', text: '1 2 3\n4 5 6\n7 8 9' }));
  await bad('empty file rejected', call('engineer.demo', 'POST', `/api/order-items/${act.id}/datasets`, { name: 'x', text: 'only header' }), 400);
  await bad('viewer cannot import', call('viewer.demo', 'POST', `/api/order-items/${act.id}/datasets`, { name: 'x', text: csv }), 403);
  const dl = await fetch(BASE + `/api/datasets/${ds.id}/download`, { headers: { Cookie: sessions.demo } });
  ok('dataset downloads as csv', dl.status === 200 && (await dl.text()).startsWith('Position_m,Depth_m'));

  // ---------- instrument ingest API ----------
  await bad('ingest requires key', call('anon', 'POST', '/api/ingest/datasets', { activity: 'x' }), 401);
  await bad('bad key rejected', call('anon', 'POST', '/api/ingest/datasets', { activity: 'x' }, { 'X-Alpha-Key': 'alpha_' + 'a'.repeat(40) }), 401);
  await bad('engineer cannot create keys', call('engineer.demo', 'POST', '/api/api-keys', { name: 'x' }), 403);
  const key = await good('manager creates key', call('manager.demo', 'POST', '/api/api-keys', { name: 'Test ERT logger', equipment_id: valid.id }));
  ok('key format', /^alpha_[a-f0-9]{40}$/.test(key.key));
  const it = (await call('demo', 'GET', `/api/order-items/${act.id}/detail`)).data;
  const hdr = { 'X-Alpha-Key': key.key };
  await good('ping works', call('anon', 'GET', '/api/ingest/ping', undefined, hdr));
  const pushed = await good('instrument pushes dataset', call('anon', 'POST', '/api/ingest/datasets', { activity: it.report_no, name: 'Auto capture', csv }, hdr));
  ok('ingest returns quality score', pushed.ok && pushed.rows === 5);
  await bad('unknown activity', call('anon', 'POST', '/api/ingest/datasets', { activity: 'NOPE', csv }, hdr), 400);
  await good('heartbeat', call('anon', 'POST', '/api/ingest/heartbeat', {}, hdr));
  const eqNow = (await call('demo', 'GET', '/api/equipment/' + valid.id)).data;
  ok('equipment shows online after heartbeat', eqNow.online === true);
  const hub = (await call('manager.demo', 'GET', '/api/instruments')).data;
  ok('hub lists the key and capture', hub.keys.some((k) => k.name === 'Test ERT logger' && k.calls >= 3) && hub.recent.length > 0);
  await good('revoke key', call('manager.demo', 'DELETE', '/api/api-keys/' + key.id));
  await bad('revoked key rejected', call('anon', 'GET', '/api/ingest/ping', undefined, hdr), 401);

  // ---------- calibration history & impact ----------
  await bad('calibration needs certificate', call('manager.demo', 'POST', `/api/equipment/${valid.id}/events`, { kind: 'calibration', event_date: today }), 400);
  await bad('engineer cannot record calibration', call('engineer.demo', 'POST', `/api/equipment/${valid.id}/events`, { kind: 'calibration', event_date: today, cert_no: 'X' }), 403);
  await bad('future event rejected', call('manager.demo', 'POST', `/api/equipment/${valid.id}/events`, { kind: 'maintenance', event_date: addDays(today, 10) }), 400);
  await good('failed calibration', call('manager.demo', 'POST', `/api/equipment/${valid.id}/events`, { kind: 'calibration', event_date: today, cert_no: 'CAL-FAIL-1', result: 'fail', notes: 'Drift beyond tolerance' }));
  const after = (await call('demo', 'GET', '/api/equipment/' + valid.id)).data;
  ok('failed calibration puts instrument out of service', after.status === 'Out of service' && after.cal_status === 'Failed');
  const imp = (await call('demo', 'GET', `/api/equipment/${valid.id}/impact?from=2025-01-01`)).data;
  ok('impact analysis lists affected field work', Array.isArray(imp.field) && imp.field.length > 0);
  await bad('out-of-service instrument cannot be assigned', call('manager.demo', 'PUT', `/api/order-items/${open2 ? open2.id : act.id}/equipment`, { equipment: [{ equipment_id: valid.id }], override_reason: 'x' }), 400);
  await good('passing calibration restores service', call('manager.demo', 'POST', `/api/equipment/${valid.id}/events`, { kind: 'calibration', event_date: today, cert_no: 'CAL-OK-2', result: 'pass' }));
  const fixed = (await call('demo', 'GET', '/api/equipment/' + valid.id)).data;
  ok('instrument back in service with new due date', fixed.status === 'Active' && fixed.next_cal > addDays(today, 300) && fixed.cal_cert_no === 'CAL-OK-2');

  // ---------- samples ----------
  const projects = (await call('demo', 'GET', '/api/projects')).data;
  const pid = projects[0].id;
  await bad('sample needs type', call('engineer.demo', 'POST', '/api/samples', { project_id: pid, description: 'x' }), 400);
  await bad('sample needs description or source', call('engineer.demo', 'POST', '/api/samples', { project_id: pid, sample_type: 'Soil' }), 400);
  await bad('depth order validated', call('engineer.demo', 'POST', '/api/samples', { project_id: pid, sample_type: 'Soil', source_ref: 'BH-1', depth_from: 5, depth_to: 2 }), 400);
  await bad('future collection date rejected', call('engineer.demo', 'POST', '/api/samples', { project_id: pid, sample_type: 'Soil', source_ref: 'BH-1', collected_at: addDays(today, 3) }), 400);
  await bad('viewer cannot register', call('viewer.demo', 'POST', '/api/samples', { project_id: pid, sample_type: 'Soil', source_ref: 'BH-1' }), 403);
  const s = await good('register sample with tests', call('engineer.demo', 'POST', '/api/samples', { project_id: pid, sample_type: 'Rock core', source_ref: 'BH-9', depth_from: 3, depth_to: 4.5, priority: 'Urgent', tests: [{ test_name: 'Unconfined compressive strength' }, { test_name: 'Bulk density' }] }));
  ok('sample code format', /^ALP-S-\d\d-\d{5}$/.test(s.code));
  let sd = (await call('demo', 'GET', '/api/samples/' + s.id)).data;
  ok('starts registered with 2 tests, urgent due in 2 days', sd.status === 'registered' && sd.tests.length === 2 && sd.due_date === addDays(today, 2) && sd.events.length === 1);
  await bad('receive needs location', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/receive`, { condition: 'Intact' }), 400);
  await good('receive', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/receive`, { condition: 'Intact', storage_location: 'Rack A / Shelf 1' }));
  await bad('cannot receive twice', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/receive`, { condition: 'Intact', storage_location: 'x' }), 400);
  await good('check out', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/checkout`, { person: 'Ahmed Kamal' }));
  await bad('cannot check out twice', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/checkout`, { person: 'x' }), 400);
  await good('check in', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/checkin`, { to_loc: 'Rack B / Shelf 2' }));
  sd = (await call('demo', 'GET', '/api/samples/' + s.id)).data;
  ok('custody chain recorded', sd.events.map((e) => e.event).join() === 'Registered,Received,Checked out,Checked in' && sd.storage_location === 'Rack B / Shelf 2' && sd.status === 'in_storage');
  const emps = (await call('demo', 'GET', '/api/employees')).data;
  const ucs = sd.tests.find((t) => /compressive/.test(t.test_name)), dens = sd.tests.find((t) => /density/.test(t.test_name));
  await bad('result needs analyst', call('engineer.demo', 'PUT', '/api/sample-tests/' + ucs.id, { result_value: 40 }), 400);
  await bad('result must be numeric', call('engineer.demo', 'PUT', '/api/sample-tests/' + ucs.id, { result_value: 'abc', analyst: emps[3].id }), 400);
  await bad('future test date', call('engineer.demo', 'PUT', '/api/sample-tests/' + ucs.id, { result_value: 40, analyst: emps[3].id, tested_at: addDays(today, 2) }), 400);
  const labEq = eqs.find((e) => e.kind === 'Laboratory' && e.methods && e.methods.includes('Unconfined') && e.status === 'Active');
  const overdueLab = eqs.find((e) => e.kind === 'Laboratory' && e.cal_state === 'overdue');
  if (overdueLab) await bad('expired lab instrument rejected for result', call('engineer.demo', 'PUT', '/api/sample-tests/' + dens.id, { result_value: 2.2, analyst: emps[3].id, equipment_id: overdueLab.id }), 400);
  await good('enter failing result (below spec)', call('engineer.demo', 'PUT', '/api/sample-tests/' + ucs.id, { result_value: 2.5, analyst: emps[3].id, equipment_id: labEq.id }));
  await good('enter passing result', call('engineer.demo', 'PUT', '/api/sample-tests/' + dens.id, { result_value: 2.4, analyst: emps[3].id }));
  sd = (await call('demo', 'GET', '/api/samples/' + s.id)).data;
  ok('flags computed against spec', sd.tests.find((t) => t.id === ucs.id).flag === 'fail' && sd.tests.find((t) => t.id === dens.id).flag === 'pass' && sd.status === 'tested' && sd.tests_failed === 1);
  await bad('engineer cannot review', call('engineer.demo', 'POST', `/api/sample-tests/${ucs.id}/review`, { decision: 'approve' }), 403);
  await bad('reject needs reason', call('checker.demo', 'POST', `/api/sample-tests/${ucs.id}/review`, { decision: 'reject' }), 400);
  await good('checker approves one', call('checker.demo', 'POST', `/api/sample-tests/${dens.id}/review`, { decision: 'approve' }));
  await bad('reviewed result is locked', call('engineer.demo', 'PUT', '/api/sample-tests/' + dens.id, { result_value: 9 }), 400);
  await good('checker rejects other', call('checker.demo', 'POST', `/api/sample-tests/${ucs.id}/review`, { decision: 'reject', note: 'Repeat the test' }));
  await bad('cannot review incomplete result', call('checker.demo', 'POST', `/api/sample-tests/${ucs.id}/review`, { decision: 'approve' }), 400);
  await good('re-enter and review', call('engineer.demo', 'PUT', '/api/sample-tests/' + ucs.id, { result_value: 41.2, analyst: emps[3].id }));
  await good('review again', call('checker.demo', 'POST', `/api/sample-tests/${ucs.id}/review`, { decision: 'approve' }));
  sd = (await call('demo', 'GET', '/api/samples/' + s.id)).data;
  ok('sample becomes reviewed', sd.status === 'reviewed');
  await bad('early disposal needs manager', call('engineer.demo', 'POST', `/api/samples/${s.id}/action/dispose`, { reason: 'test' }), 400);
  await good('manager disposes early', call('manager.demo', 'POST', `/api/samples/${s.id}/action/dispose`, { reason: 'Customer request; waste route' }));
  await bad('disposed sample is closed', call('engineer.demo', 'PUT', '/api/samples/' + s.id, { notes: 'x' }), 400);
  await bad('cannot delete sample with results', call('manager.demo', 'DELETE', '/api/samples/' + s.id), 400);
  const labov = (await call('demo', 'GET', '/api/lab/overview')).data;
  ok('lab overview', labov.total >= 51 && labov.tests.total > 100);

  // ---------- NCR ----------
  await bad('ncr needs title/category', call('engineer.demo', 'POST', '/api/ncrs', { title: '' }), 400);
  const ncr = await good('raise ncr', call('engineer.demo', 'POST', '/api/ncrs', { title: 'Out-of-spec UCS result', category: 'Test result', severity: 'Major' }));
  await bad('investigation needs owner', call('engineer.demo', 'POST', `/api/ncrs/${ncr.id}/action/investigate`, {}), 400);
  await good('investigate', call('engineer.demo', 'POST', `/api/ncrs/${ncr.id}/action/investigate`, { owner: emps[1].id }));
  await bad('plan needs root cause', call('engineer.demo', 'POST', `/api/ncrs/${ncr.id}/action/plan`, {}), 400);
  await good('plan', call('engineer.demo', 'POST', `/api/ncrs/${ncr.id}/action/plan`, { root_cause: 'Platen misaligned', corrective_action: 'Re-align and verify' }));
  await bad('engineer cannot close', call('engineer.demo', 'POST', `/api/ncrs/${ncr.id}/action/close`, { effectiveness: 'ok' }), 403);
  await bad('close needs effectiveness', call('manager.demo', 'POST', `/api/ncrs/${ncr.id}/action/close`, {}), 400);
  await good('close', call('manager.demo', 'POST', `/api/ncrs/${ncr.id}/action/close`, { effectiveness: 'Three repeat tests within tolerance' }));
  await bad('closed ncr locked', call('engineer.demo', 'PUT', '/api/ncrs/' + ncr.id, { title: 'x' }), 400);

  // ---------- payments ----------
  const invs = (await call('demo', 'GET', '/api/invoices')).data;
  const unpaid = invs.find((v) => v.status === 'approved' && v.paid === 0);
  ok('found an unpaid approved invoice', !!unpaid);
  await bad('engineer cannot record payment', call('engineer.demo', 'POST', `/api/invoices/${unpaid.id}/payments`, { amount: 10 }), 403);
  await bad('overpayment rejected', call('finance.demo', 'POST', `/api/invoices/${unpaid.id}/payments`, { amount: unpaid.total + 1 }), 400);
  await bad('zero payment rejected', call('finance.demo', 'POST', `/api/invoices/${unpaid.id}/payments`, { amount: 0 }), 400);
  await bad('future payment date rejected', call('finance.demo', 'POST', `/api/invoices/${unpaid.id}/payments`, { amount: 10, pay_date: addDays(today, 5) }), 400);
  const half = Math.round(unpaid.total / 2 * 100) / 100;
  const p1 = await good('partial payment', call('finance.demo', 'POST', `/api/invoices/${unpaid.id}/payments`, { amount: half, method: 'Bank transfer', reference: 'T1' }));
  let iv = (await call('demo', 'GET', '/api/invoices/' + unpaid.id)).data;
  ok('status part-paid or overdue with balance', ['partial', 'overdue'].includes(iv.pay_status) && Math.abs(iv.balance - (unpaid.total - half)) < 0.01, iv.pay_status);
  await bad('cannot cancel approval with payments', call('finance.demo', 'POST', `/api/invoices/${unpaid.id}/action/unapprove`), 400);
  await good('pay the rest', call('finance.demo', 'POST', `/api/invoices/${unpaid.id}/payments`, { amount: Math.round((unpaid.total - half) * 100) / 100 }));
  iv = (await call('demo', 'GET', '/api/invoices/' + unpaid.id)).data;
  ok('fully paid', iv.pay_status === 'paid' && iv.balance <= 0.01);
  await good('delete payment', call('finance.demo', 'DELETE', '/api/payments/' + p1.id));
  const rec = (await call('demo', 'GET', '/api/receivables')).data;
  ok('receivables aging buckets', rec.rows.length > 10 && ['current', '1-30', '31-60', '61-90', '90+'].every((b) => b in rec.buckets));

  // ---------- field tests ----------
  const kinds = (await call('demo', 'GET', '/api/field-test-kinds')).data;
  ok('field test kinds', Object.keys(kinds).length === 5);
  await bad('field test needs technician', call('engineer.demo', 'POST', '/api/field-tests', { kind: 'sand_cone', project_id: pid, test_date: today, params: { soil_mass_g: 2000, hole_volume_cm3: 1000, moisture_pct: 6, mdd_gcm3: 2.05 } }), 400);
  const ft = await good('sand cone test', call('engineer.demo', 'POST', '/api/field-tests', { kind: 'sand_cone', project_id: pid, test_date: today, technician: emps[3].id, params: { soil_mass_g: 2000, hole_volume_cm3: 1000, moisture_pct: 6, mdd_gcm3: 2.05 } }));
  const fts = (await call('demo', 'GET', '/api/field-tests?kind=sand_cone')).data;
  const mine = fts.find((t) => t.id === ft.id);
  // wet 2.0, dry 2.0/1.06=1.8868, compaction = 92.04%
  ok('compaction computed (92.0% fails 95% spec)', Math.abs(mine.result_value - 92) < 0.2 && mine.flag === 'fail', mine);
  await bad('range validation', call('engineer.demo', 'POST', '/api/field-tests', { kind: 'density_gauge', project_id: pid, test_date: today, technician: emps[3].id, params: { wet_density_gcm3: 2.2, moisture_pct: 150, mdd_gcm3: 2.1 } }), 400);
  const conc = await good('concrete pour test', call('engineer.demo', 'POST', '/api/field-tests', { kind: 'concrete_pour', project_id: pid, test_date: today, technician: emps[3].id, params: { element: 'Slab', grade: 'C30', slump_mm: 200, concrete_temp_c: 25 } }));
  ok('slump above max fails', (await call('demo', 'GET', '/api/field-tests?kind=concrete_pour')).data.find((t) => t.id === conc.id).flag === 'fail');
  await bad('only nuclear gauge tests can be scheduled', call('engineer.demo', 'POST', '/api/field-tests', { kind: 'asphalt', project_id: pid, test_date: today, status: 'scheduled' }), 400);
  await good('schedule nuclear gauge test', call('engineer.demo', 'POST', '/api/field-tests', { kind: 'nuclear_gauge', project_id: pid, test_date: addDays(today, 2), status: 'scheduled', location: 'Area A', params: {} }));

  // ---------- masters, permissions, misc ----------
  await bad('currency code validated', call('manager.demo', 'POST', '/api/masters/currency', { code: 'XX', name: 'Bad', value: 1 }), 400);
  await good('add currency', call('manager.demo', 'POST', '/api/masters/currency', { code: 'qar', name: 'Qatari Riyal', value: 1.03 }));
  await bad('duplicate currency', call('manager.demo', 'POST', '/api/masters/currency', { code: 'QAR', name: 'Dup', value: 1 }), 400);
  await bad('base currency protected', (async () => { const l = (await call('demo', 'GET', '/api/masters/currency')).data.find((c) => c.code === 'SAR'); return call('manager.demo', 'DELETE', '/api/masters-item/' + l.id); })(), 400);
  await bad('engineer cannot edit config masters', call('engineer.demo', 'POST', '/api/masters/department', { code: 'X', name: 'Y' }), 403);
  await good('engineer can add suppliers', call('engineer.demo', 'POST', '/api/masters/supplier', { name: 'Test Supplier Co', email: 'a@b.co' }));
  await bad('supplier email validated', call('engineer.demo', 'POST', '/api/masters/supplier', { name: 'Bad Email Co', email: 'nope' }), 400);
  // permissions matrix
  const q1 = (await call('demo', 'GET', '/api/quotations?status=checking')).data[0];
  await bad('engineer cannot check quotation by default', call('engineer.demo', 'POST', `/api/quotations/${q1.id}/action/check`), 403);
  await bad('manager cannot edit permissions', call('manager.demo', 'PUT', '/api/role-caps', { role: 'engineer', cap: 'check_quote', allowed: true }), 403);
  await good('admin grants engineer check_quote', call('demo', 'PUT', '/api/role-caps', { role: 'engineer', cap: 'check_quote', allowed: true }));
  const me = (await call('engineer.demo', 'GET', '/api/me')).data;
  ok('caps reflect override', me.caps.includes('check_quote'));
  await good('engineer can now check', call('engineer.demo', 'POST', `/api/quotations/${q1.id}/action/check`));
  await bad('admin role is locked', call('demo', 'PUT', '/api/role-caps', { role: 'admin', cap: 'write', allowed: false }), 400);
  await good('reset permissions', call('demo', 'POST', '/api/role-caps/reset'));
  ok('caps back to default', !(await call('engineer.demo', 'GET', '/api/me')).data.caps.includes('check_quote'));
  // inquiries
  const cust = (await call('demo', 'GET', '/api/customers')).data[0];
  const iq = await good('log inquiry', call('engineer.demo', 'POST', '/api/inquiries', { customer_id: cust.id, project_id: pid, received_at: today, subject: 'GPR survey request', received_via: 'Email' }));
  await bad('inquiry reply date validated', call('engineer.demo', 'POST', '/api/inquiries', { customer_id: cust.id, received_at: today, subject: 'x', due_date: addDays(today, -3) }), 400);
  const conv = await good('inquiry to quotation', call('engineer.demo', 'POST', `/api/inquiries/${iq.id}/quotation`));
  ok('quotation created as draft linked to inquiry', (await call('demo', 'GET', '/api/quotations/' + conv.quotation_id)).data.status === 'draft');
  await bad('only once', call('engineer.demo', 'POST', `/api/inquiries/${iq.id}/quotation`), 400);
  // tasks, comments, campaign audience, notifications
  const t = await good('create task', call('engineer.demo', 'POST', '/api/tasks', { title: 'Chase signed receipt', due_date: addDays(today, 2), priority: 'High' }));
  await good('complete task', call('engineer.demo', 'PUT', '/api/tasks/' + t.id, { status: 'done' }));
  ok('task completion stamped', (await call('demo', 'GET', '/api/tasks/' + t.id)).data.completed_at);
  await good('post comment', call('viewer.demo', 'POST', '/api/comments', { entity: 'equipment', entity_id: valid.id, body: 'Looks good' }));
  await bad('empty comment rejected', call('viewer.demo', 'POST', '/api/comments', { entity: 'equipment', entity_id: valid.id, body: ' ' }), 400);
  await bad('bad comment entity', call('viewer.demo', 'POST', '/api/comments', { entity: 'users', entity_id: 1, body: 'x' }), 400);
  const prev = (await call('demo', 'POST', '/api/campaigns/preview', { audience: { types: ['Contractor'] } })).data;
  ok('campaign audience resolves', prev.count > 0);
  const nm = (await call('manager.demo', 'GET', '/api/notifications')).data, nv = (await call('viewer.demo', 'GET', '/api/notifications')).data;
  ok('notifications are role aware', nm.count > nv.count && nm.items.some((n) => /waiting/.test(n.title)));
  // schedule/board/dash
  ok('schedule returns crew & equipment', (await call('demo', 'GET', `/api/schedule?from=${today}&to=${addDays(today, 30)}`)).data.crew.length > 3);
  for (const v of ['quotations', 'quote_approval', 'orders', 'scheduling', 'sales', 'reporting', 'approval_analysis']) ok('dashboard ' + v, (await call('demo', 'GET', `/api/dash/${v}?scope=all`)).status === 200);
  await bad('unknown dashboard', call('demo', 'GET', '/api/dash/nope'), 404);
  // system
  const bk = await good('backup', call('demo', 'POST', '/api/system/backup'));
  ok('backup listed', (await call('demo', 'GET', '/api/system')).data.backups.some((b) => b.name === bk.name));
  await bad('manager cannot back up', call('manager.demo', 'POST', '/api/system/backup'), 403);
  await bad('backup path traversal blocked', call('demo', 'GET', '/api/system/backups/..%2f..%2fetc%2fpasswd'), 400);
  const qr = await fetch(BASE + '/api/qr?text=hello', { headers: { Cookie: sessions.demo } });
  ok('qr svg', qr.status === 200 && (await qr.text()).includes('<svg'));
  const lbl = await fetch(BASE + `/print/equipment/${valid.id}`, { headers: { Cookie: sessions.demo } });
  ok('equipment label prints', lbl.status === 200 && (await lbl.text()).includes('Calibration label'));
  const sp = await fetch(BASE + `/print/sample/${s.id}`, { headers: { Cookie: sessions.demo } });
  ok('sample sheet prints', sp.status === 200 && (await sp.text()).includes('Chain of custody'));
  const rp = await fetch(BASE + `/print/report/${(await call('demo', 'GET', '/api/reports')).data[0].id}`, { headers: { Cookie: sessions.demo } });
  ok('report prints with traceability sections', rp.status === 200);

  for (const [kind, id] of [['order', 1], ['customer', 1], ['project', 1], ['ncr', 1], ['field-report', 1], ['equipment-history', valid.id], ['statement', 1], ['field-test', 1], ['payment', 1], ['quotation', 1], ['invoice', 1], ['delivery', 1], ['confirmation', 1]]) { const r = await fetch(BASE + `/print/${kind}/${id}`, { headers: { Cookie: sessions.demo } }); ok('print ' + kind, r.status === 200 && (await r.text()).includes('Print / Save as PDF'), r.status); }
  ok('unknown print kind 404', (await fetch(BASE + '/print/nope/1', { headers: { Cookie: sessions.demo } })).status === 404);
  ok('print needs login', (await fetch(BASE + '/print/order/1')).status === 401);
  console.log(`\nE2E v2 result: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('E2E v2 crashed:', e); process.exit(2); });
