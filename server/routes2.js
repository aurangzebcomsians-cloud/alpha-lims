'use strict';
// v2 endpoints: equipment hub, datasets, instrument ingest, comments, payments, schedule, board, notifications, feed.
const express = require('express');
const { q, audit, getSetting } = require('./db');
const A = require('./auth');
const D = require('./domain');
const E = require('./domain2');

const { HttpError, can, need } = A;
const today = D.today;

// ---------- instrument ingest API (API-key auth, no session) ----------
function mountPublic(app, { wrap }) {
  const r = express.Router();
  r.use(express.json({ limit: '12mb' }));
  const handle = (fn) => wrap((req, res) => fn(E.authKey(req.headers['x-alpha-key'], req.socket.remoteAddress), req.body || {}, req));
  r.post('/datasets', handle((key, body) => E.ingestDataset(key, body)));
  r.post('/heartbeat', handle((key, body) => E.heartbeat(key, body)));
  r.get('/ping', handle((key) => ({ ok: true, connection: key.name })));
  app.use('/api/ingest', r);
}

// ---------- notifications ----------
function notifications(user) {
  const out = [];
  const push = (severity, kind, title, detail, href) => out.push({ severity, kind, title, detail, href });
  const n = (sql, ...a) => q.get(sql, ...a).c;
  if (can(user, 'check_quote')) { const c = n("SELECT COUNT(*) c FROM quotations WHERE status='checking'"); if (c) push('medium', 'approval', `${c} quotation${c > 1 ? 's' : ''} waiting for your check`, 'Open the approval inbox', '#/quote-approvals'); }
  if (can(user, 'approve_quote')) { const c = n("SELECT COUNT(*) c FROM quotations WHERE status='approval'"); if (c) push('medium', 'approval', `${c} quotation${c > 1 ? 's' : ''} waiting for final approval`, 'Checked and ready to approve', '#/quote-approvals'); }
  if (can(user, 'check_report')) { const c = n("SELECT COUNT(*) c FROM reports WHERE status='submitted'"); if (c) push('medium', 'approval', `${c} report${c > 1 ? 's' : ''} waiting for technical check`, 'Open the report approvals', '#/report-approvals'); }
  if (can(user, 'approve_report')) { const c = n("SELECT COUNT(*) c FROM reports WHERE status='checked'"); if (c) push('medium', 'approval', `${c} report${c > 1 ? 's' : ''} waiting for final approval`, 'Checked and ready to approve', '#/report-approvals'); }
  if (can(user, 'approve_confirmation')) { const c = n("SELECT COUNT(*) c FROM confirmations WHERE status='draft'"); if (c) push('medium', 'approval', `${c} confirmation${c > 1 ? 's' : ''} need contract review`, 'Orders cannot start until reviewed', '#/confirmations'); }
  if (can(user, 'approve_invoice')) { const c = n("SELECT COUNT(*) c FROM invoices v WHERE v.status='draft' AND EXISTS(SELECT 1 FROM invoice_lines l WHERE l.invoice_id=v.id)"); if (c) push('medium', 'finance', `${c} bill${c > 1 ? 's' : ''} of quantity waiting for finance approval`, 'Review and approve', '#/invoices'); }
  if (can(user, 'approve_delivery') || can(user, 'write')) { const c = n("SELECT COUNT(*) c FROM deliveries WHERE status='draft' AND pdf_created=1 AND delivery_date <= date('now','-3 day')"); if (c) push('low', 'delivery', `${c} delivery receipt${c > 1 ? 's' : ''} still unsigned after 3 days`, 'Chase the signed copy', '#/deliveries'); }
  if (can(user, 'write')) {
    const c = n("SELECT COUNT(*) c FROM reports WHERE status='approved' AND delivered=0 AND approved_at <= datetime('now','-7 day')"); if (c) push('medium', 'delivery', `${c} approved report${c > 1 ? 's' : ''} not delivered for over 7 days`, 'Create a delivery receipt', '#/centre/pending?kind=to_deliver');
    const od = q.get("SELECT COUNT(*) c FROM order_items WHERE actual_end IS NULL AND quantity>0 AND sched_end IS NOT NULL AND sched_end < date('now')").c; if (od) push('high', 'schedule', `${od} activit${od > 1 ? 'ies are' : 'y is'} past the scheduled end date`, 'Update the dates or complete the work', '#/centre/pending?kind=to_perform');
    const un = q.get(`SELECT COUNT(*) c FROM order_items WHERE actual_end IS NULL AND quantity>0 AND sched_start BETWEEN date('now') AND date('now','+3 day') AND service_group<>'SUP' AND (performed_by IS NULL OR NOT EXISTS(SELECT 1 FROM activity_equipment ae WHERE ae.item_id=order_items.id))`).c;
    if (un) push('low', 'schedule', `${un} activit${un > 1 ? 'ies start' : 'y starts'} within 3 days without a crew or equipment`, 'Assign people and instruments', '#/schedule');
    const ex = q.get(`SELECT COUNT(*) c FROM quotations WHERE is_latest=1 AND status='approved' AND date(quote_date, '+' || validity_days || ' day') BETWEEN date('now','-30 day') AND date('now','+7 day')`).c;
    if (ex) push('low', 'sales', `${ex} approved quotation${ex > 1 ? 's' : ''} expiring within 7 days`, 'Follow up with the customer', '#/quotations?status=approved');
  }
  if (can(user, 'write_invoice')) { const x = q.get("SELECT COUNT(*) c, COALESCE(SUM(COALESCE(actual_qty,quantity)*unit_price),0) a FROM order_items WHERE actual_end IS NOT NULL AND invoiced=0"); if (x.c) push('low', 'finance', `${x.c} completed activit${x.c > 1 ? 'ies' : 'y'} not invoiced yet`, `${Math.round(x.a).toLocaleString('en-US')} SAR waiting to be billed`, '#/centre/pending?kind=to_invoice'); }
  if (can(user, 'record_payment') || can(user, 'write_invoice')) {
    const x = q.get("SELECT COUNT(*) c, COALESCE(SUM(v.total - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.invoice_id=v.id),0)),0) a FROM invoices v WHERE v.status='approved' AND v.due_date < date('now') AND v.total - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.invoice_id=v.id),0) > 0.005");
    if (x.c) push('high', 'finance', `${x.c} overdue invoice${x.c > 1 ? 's' : ''}`, `${Math.round(x.a).toLocaleString('en-US')} SAR outstanding past the due date`, '#/receivables');
  }
  // laboratory
  if (can(user, 'check_report')) { const c = n("SELECT COUNT(*) c FROM sample_tests WHERE status='completed' AND reviewed_at IS NULL"); if (c) push('medium', 'lab', `${c} test result${c > 1 ? 's' : ''} waiting for review`, 'Review and approve results', '#/samples?status=tested'); }
  if (can(user, 'write')) {
    const o = n("SELECT COUNT(*) c FROM samples WHERE status IN ('registered','in_storage','in_testing') AND due_date < date('now')"); if (o) push('high', 'lab', `${o} sample${o > 1 ? 's are' : ' is'} past the turnaround date`, 'Complete the testing or update the due date', '#/samples');
    const fl = n("SELECT COUNT(*) c FROM sample_tests WHERE flag='fail' AND reviewed_at IS NULL"); if (fl) push('medium', 'lab', `${fl} out-of-specification result${fl > 1 ? 's' : ''} not yet reviewed`, 'Check the result and raise a non-conformance if needed', '#/samples');
    const rt = n("SELECT COUNT(*) c FROM samples WHERE status IN ('tested','reviewed') AND retention_until <= date('now','+14 day')"); if (rt) push('low', 'lab', `${rt} sample${rt > 1 ? 's' : ''} reach the end of retention within 14 days`, 'Dispose or extend retention', '#/samples');
    const nc = n("SELECT COUNT(*) c FROM ncrs WHERE status<>'closed' AND due_date < date('now')"); if (nc) push('high', 'quality', `${nc} non-conformance${nc > 1 ? 's are' : ' is'} overdue`, 'Complete the corrective action', '#/quality');
  }
  // equipment & fleet (reminder window: Company settings > reminder days, default 30; calibration/maintenance reminder switches honoured)
  const rd = Math.max(1, parseInt(getSetting('reminder_days', '30'), 10) || 30);
  for (const e of q.all("SELECT id, asset_tag, description, next_cal FROM equipment WHERE status='Active' AND next_cal IS NOT NULL AND next_cal < date('now') ORDER BY next_cal LIMIT 6")) push('high', 'equipment', `${e.asset_tag} calibration expired on ${e.next_cal}`, `${e.description}. It cannot be assigned to new activities.`, '#/equipment/' + e.id);
  for (const e of q.all("SELECT id, asset_tag, description, next_cal FROM equipment WHERE status='Active' AND COALESCE(cal_reminder,1)=1 AND next_cal BETWEEN date('now') AND date('now','+' || ? || ' day') ORDER BY next_cal LIMIT 6", rd)) push('medium', 'equipment', `${e.asset_tag} calibration due ${e.next_cal}`, e.description, '#/equipment/' + e.id);
  for (const e of q.all("SELECT id, asset_tag, description, next_maint FROM equipment WHERE status='Active' AND COALESCE(maint_reminder,1)=1 AND next_maint IS NOT NULL AND next_maint <= date('now','+' || ? || ' day') ORDER BY next_maint LIMIT 4", Math.min(rd, 14))) push('low', 'equipment', `${e.asset_tag} maintenance ${e.next_maint < today() ? 'overdue since' : 'due'} ${e.next_maint}`, e.description, '#/equipment/' + e.id);
  for (const v of q.all("SELECT id, name, plate_no, insurance_expiry, license_expiry FROM vehicles WHERE status='Active' AND service_ended IS NULL AND ((insurance_expiry IS NOT NULL AND insurance_expiry <= date('now','+' || ? || ' day')) OR (license_expiry IS NOT NULL AND license_expiry <= date('now','+' || ? || ' day'))) ORDER BY MIN(COALESCE(insurance_expiry,'9999'), COALESCE(license_expiry,'9999')) LIMIT 8", rd, rd)) {
    for (const d of [['insurance', v.insurance_expiry], ['licence', v.license_expiry]]) {
      if (!d[1] || d[1] > addDaysIso(rd)) continue;
      push(d[1] < today() ? 'high' : 'low', 'fleet', `${v.name} (${v.plate_no}) ${d[0]} ${d[1] < today() ? 'expired' : 'expires'} ${d[1]}`, d[0] === 'insurance' ? 'Renew the insurance before the vehicle goes to site' : 'Renew the licence (istimara) before the vehicle goes to site', '#/fleet');
    }
  }
  if (can(user, 'config')) { const c = n("SELECT COUNT(*) c FROM api_keys k WHERE active=1 AND equipment_id IS NOT NULL AND (last_used IS NULL OR last_used < datetime('now','-1 day'))"); if (c) push('low', 'equipment', `${c} instrument connection${c > 1 ? 's have' : ' has'} been silent for over 24 hours`, 'Check the instrument or its network', '#/instruments'); }
  const rank = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { items: out, count: out.length, high: out.filter((x) => x.severity === 'high').length };
}
const addDaysIso = (n) => E.addDays(today(), n);

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const body = (req) => req.body || {};
  const idp = (req) => int(req.params.id);

  // ----- equipment hub -----
  const EQ_LIST = `SELECT e.*, emp.first_name || ' ' || emp.last_name custodian_name,
    CASE WHEN e.next_cal IS NULL THEN 'n/a' WHEN e.next_cal < date('now') THEN 'overdue' WHEN e.next_cal <= date('now','+30 day') THEN 'due soon' ELSE 'valid' END cal_state,
    CAST(julianday(e.next_cal) - julianday(date('now')) AS INTEGER) days_to_cal,
    (SELECT COUNT(*) FROM activity_equipment ae WHERE ae.equipment_id=e.id) + (SELECT COUNT(*) FROM sample_tests st WHERE st.equipment_id=e.id) usage_count,
    (SELECT COUNT(*) FROM datasets d WHERE d.equipment_id=e.id) dataset_count,
    (SELECT COUNT(DISTINCT i.actual_end) FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id WHERE ae.equipment_id=e.id AND i.actual_end >= date('now','-90 day')) used_days_90,
    (SELECT name FROM projects WHERE id=e.project_id) project_name, (SELECT COUNT(*) FROM files f WHERE f.entity='equipment' AND f.entity_id=e.id) file_count
    FROM equipment e LEFT JOIN employees emp ON emp.id=e.custodian`;
  get('/api/equipment', () => q.all(`${EQ_LIST} ORDER BY e.id`).map((e) => ({ ...e, online: E.isOnline(e.last_seen) })));
  get('/api/equipment/:id', (req) => {
    const id = idp(req);
    const e = D.must(q.get(`${EQ_LIST} WHERE e.id=?`, id), 'Equipment');
    const usage = q.all(`SELECT i.id item_id, i.report_no, i.description, i.service_group, i.actual_start, i.actual_end, i.sched_start, i.sched_end, o.id order_id, o.number order_number, p.name project_name, c.name customer_name,
        ae.purpose, r.id report_id, r.status report_status, emp.first_name || ' ' || emp.last_name performed_by,
        (SELECT COUNT(*) FROM datasets d WHERE d.item_id=i.id AND d.equipment_id=ae.equipment_id) datasets
      FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id
      LEFT JOIN reports r ON r.item_id=i.id LEFT JOIN employees emp ON emp.id=i.performed_by WHERE ae.equipment_id=? ORDER BY COALESCE(i.actual_end, i.sched_start) DESC LIMIT 300`, id);
    const labUsage = q.all(`SELECT st.id, st.test_name, st.method, st.result_value, st.unit, st.flag, st.tested_at, st.status, s.id sample_id, s.code sample_code, s.sample_type, p.name project_name, a.first_name || ' ' || a.last_name analyst
      FROM sample_tests st JOIN samples s ON s.id=st.sample_id JOIN projects p ON p.id=s.project_id LEFT JOIN employees a ON a.id=st.analyst WHERE st.equipment_id=? ORDER BY COALESCE(st.tested_at, st.created_at) DESC LIMIT 200`, id);
    const keys = q.all('SELECT id, name, prefix, active, last_used, calls, created_at FROM api_keys WHERE equipment_id=? ORDER BY id DESC', id);
    const monthly = q.all(`SELECT substr(i.actual_end,1,7) m, COUNT(*) n FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id WHERE ae.equipment_id=? AND i.actual_end >= date('now','-12 month') GROUP BY m ORDER BY m`, id);
    return {
      ...e, labUsage, online: E.isOnline(e.last_seen), events: q.all('SELECT * FROM equipment_events WHERE equipment_id=? ORDER BY event_date DESC, id DESC', id), usage, keys, monthly,
      datasets: q.all('SELECT d.id, d.item_id, d.name, d.source, d.row_count, d.created_at, d.created_by, d.qc, i.report_no FROM datasets d JOIN order_items i ON i.id=d.item_id WHERE d.equipment_id=? ORDER BY d.id DESC LIMIT 30', id).map((d) => ({ ...d, qc: JSON.parse(d.qc || '{}') })),
      upcoming: usage.filter((u) => !u.actual_end && u.sched_start && u.sched_end >= today()).reverse(),
    };
  });
  get('/api/equipment/:id/impact', (req) => {
    const id = idp(req), from = req.query.from || E.addDays(today(), -365), to = req.query.to || today();
    const field = E.equipmentImpact(id, from, to);
    const lab = q.all(`SELECT st.id, st.test_name, st.result_value, st.unit, st.flag, st.tested_at, s.code sample_code, s.id sample_id, p.name project_name, c.name customer_name FROM sample_tests st JOIN samples s ON s.id=st.sample_id JOIN projects p ON p.id=s.project_id JOIN customers c ON c.id=p.customer_id
      WHERE st.equipment_id=? AND st.status='completed' AND st.tested_at>=? AND st.tested_at<=? ORDER BY st.tested_at DESC`, id, from, to);
    return { field, lab };
  });
  app.post('/api/equipment/:id/events', wrap((req) => ({ id: E.addEquipmentEvent(req.user, idp(req), body(req)) })));
  app.delete('/api/equipment-events/:id', wrap((req) => { E.deleteEquipmentEvent(req.user, idp(req)); return { ok: true }; }));
  app.post('/api/equipment/:id/simulate', wrap((req) => E.simulateCapture(req.user, idp(req), int(body(req).item_id))));

  get('/api/datasets', () => q.all(`SELECT d.id, d.name, d.source, d.format, d.row_count, d.created_at, d.created_by, d.qc, d.item_id, d.equipment_id, e.asset_tag, i.report_no, i.service_group, o.number order_number, p.name project_name
    FROM datasets d LEFT JOIN equipment e ON e.id=d.equipment_id JOIN order_items i ON i.id=d.item_id JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id ORDER BY d.id DESC LIMIT 1500`).map((d) => { const qc = JSON.parse(d.qc || '{}'); return { ...d, qc: undefined, score: qc.score, warnings: (qc.warnings || []).length }; }));
  get('/api/equipment-events', (req) => q.all(`SELECT ev.*, e.asset_tag, e.description, e.kind eq_kind FROM equipment_events ev JOIN equipment e ON e.id=ev.equipment_id ${req.query.kind ? 'WHERE ev.kind=?' : ''} ORDER BY ev.event_date DESC, ev.id DESC LIMIT 1500`, ...(req.query.kind ? [req.query.kind] : [])));
  app.get('/api/qr', (req, res, next) => {
    const t = String(req.query.text || '').slice(0, 300);
    if (!t) return res.status(400).json({ error: 'text required' });
    require('qrcode').toString(t, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((svg) => { res.type('image/svg+xml').send(svg); }).catch(next);
  });

  // ----- activity detail: equipment, datasets -----
  get('/api/order-items/:id/detail', (req) => {
    const id = idp(req);
    const it = D.must(q.get(`SELECT i.*, o.number order_number, o.project_id, p.name project_name, c.name customer_name, r.id report_id, r.status report_status, emp.first_name || ' ' || emp.last_name performed_by_name
      FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN reports r ON r.item_id=i.id LEFT JOIN employees emp ON emp.id=i.performed_by WHERE i.id=?`, id), 'Activity');
    return {
      ...it, equipment: E.activityEquipment(id), suggestions: E.equipmentSuggestions(id), locked: !!(it.invoiced || it.report_status === 'approved'),
      datasets: q.all('SELECT d.*, e.asset_tag FROM datasets d LEFT JOIN equipment e ON e.id=d.equipment_id WHERE d.item_id=? ORDER BY d.id DESC', id).map((d) => ({ ...E.datasetMeta(d), asset_tag: d.asset_tag })),
    };
  });
  app.put('/api/order-items/:id/equipment', wrap((req) => { E.setActivityEquipment(req.user, idp(req), body(req).equipment, { reason: body(req).override_reason }); return { ok: true }; }));
  app.post('/api/order-items/:id/datasets', wrap((req) => E.importDataset(req.user, idp(req), { name: body(req).name, text: body(req).text, equipment_id: body(req).equipment_id, source: 'upload' })));
  get('/api/datasets/:id', (req) => {
    const d = D.must(q.get('SELECT d.*, e.asset_tag, i.report_no FROM datasets d LEFT JOIN equipment e ON e.id=d.equipment_id JOIN order_items i ON i.id=d.item_id WHERE d.id=?', idp(req)), 'Dataset');
    return { ...E.datasetMeta(d), asset_tag: d.asset_tag, report_no: d.report_no, rows: JSON.parse(d.data || '[]') };
  });
  app.get('/api/datasets/:id/download', (req, res, next) => {
    try {
      const d = D.must(q.get('SELECT * FROM datasets WHERE id=?', int(req.params.id)), 'Dataset');
      const cols = JSON.parse(d.columns), rows = JSON.parse(d.data);
      const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${d.name.replace(/[^\w.\- ]/g, '_')}.csv"` });
      res.send([cols.map((c) => esc(c.name)).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n'));
    } catch (e) { next(e); }
  });
  app.delete('/api/datasets/:id', wrap((req) => { E.deleteDataset(req.user, idp(req)); return { ok: true }; }));

  // ----- instrument hub -----
  get('/api/instruments', (req) => {
    need(req.user, 'config');
    const keys = q.all(`SELECT k.id, k.name, k.prefix, k.active, k.last_used, k.last_ip, k.calls, k.created_by, k.created_at, k.equipment_id, e.asset_tag, e.description eq_description, e.last_seen
      FROM api_keys k LEFT JOIN equipment e ON e.id=k.equipment_id ORDER BY k.id DESC`).map((k) => ({ ...k, online: E.isOnline(k.last_seen) }));
    const recent = q.all(`SELECT d.id, d.item_id, d.name, d.row_count, d.created_at, d.created_by, d.qc, e.asset_tag, i.report_no FROM datasets d LEFT JOIN equipment e ON e.id=d.equipment_id JOIN order_items i ON i.id=d.item_id
      WHERE d.source='instrument' ORDER BY d.id DESC LIMIT 15`).map((d) => ({ ...d, qc: JSON.parse(d.qc || '{}') }));
    const stats = { keys: keys.filter((k) => k.active).length, online: q.all('SELECT last_seen FROM equipment WHERE last_seen IS NOT NULL').filter((e) => E.isOnline(e.last_seen)).length, datasets: q.get("SELECT COUNT(*) c FROM datasets WHERE source='instrument'").c, rows: q.get("SELECT COALESCE(SUM(row_count),0) c FROM datasets WHERE source='instrument'").c };
    return { keys, recent, stats };
  });
  app.post('/api/api-keys', wrap((req) => E.createApiKey(req.user, body(req))));
  app.delete('/api/api-keys/:id', wrap((req) => { E.revokeApiKey(req.user, idp(req)); return { ok: true }; }));

  // ----- comments -----
  get('/api/comments', (req) => {
    if (!E.COMMENT_ENTITIES.has(req.query.entity)) throw new HttpError(400, 'Bad record type');
    return q.all('SELECT c.*, u.full_name FROM comments c LEFT JOIN users u ON u.username=c.author WHERE entity=? AND entity_id=? ORDER BY c.id', req.query.entity, int(req.query.entity_id));
  });
  app.post('/api/comments', wrap((req) => ({ id: E.addComment(req.user, body(req).entity, int(body(req).entity_id), body(req).body) })));
  app.delete('/api/comments/:id', wrap((req) => {
    const c = D.must(q.get('SELECT * FROM comments WHERE id=?', idp(req)), 'Comment');
    if (c.author !== req.user.username && req.user.role !== 'admin') throw new HttpError(403, 'You can only delete your own comments');
    q.run('DELETE FROM comments WHERE id=?', c.id); return { ok: true };
  }));

  // ----- payments & receivables -----
  app.post('/api/invoices/:id/payments', wrap((req) => ({ id: E.addPayment(req.user, idp(req), body(req)) })));
  app.delete('/api/payments/:id', wrap((req) => { E.deletePayment(req.user, idp(req)); return { ok: true }; }));
  get('/api/invoices/:id/payments', (req) => q.all('SELECT * FROM payments WHERE invoice_id=? ORDER BY pay_date, id', idp(req)));
  get('/api/payments', () => q.all(`SELECT x.*, v.number invoice_number, v.id inv_id, c.name customer_name, p.name project_name FROM payments x JOIN invoices v ON v.id=x.invoice_id JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id ORDER BY x.pay_date DESC, x.id DESC LIMIT 2000`));
  get('/api/receivables', () => {
    const rows = q.all(`SELECT v.id, v.number, v.inv_date, v.due_date, v.total, c.id customer_id, c.name customer_name, p.name project_name,
        COALESCE((SELECT SUM(amount) FROM payments x WHERE x.invoice_id=v.id),0) paid
      FROM invoices v JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id WHERE v.status='approved' ORDER BY v.due_date`).map((r) => {
      const bal = D.round2(r.total - r.paid);
      const late = Math.floor((new Date(today()) - new Date(r.due_date)) / 864e5);
      return { ...r, balance: bal, days_overdue: bal > 0.005 ? Math.max(0, late) : 0, bucket: bal <= 0.005 ? 'paid' : late <= 0 ? 'current' : late <= 30 ? '1-30' : late <= 60 ? '31-60' : late <= 90 ? '61-90' : '90+' };
    });
    const open = rows.filter((r) => r.balance > 0.005);
    const buckets = {};
    for (const b of ['current', '1-30', '31-60', '61-90', '90+']) buckets[b] = { count: open.filter((r) => r.bucket === b).length, amount: D.round2(open.filter((r) => r.bucket === b).reduce((s, r) => s + r.balance, 0)) };
    return { rows, buckets, outstanding: D.round2(open.reduce((s, r) => s + r.balance, 0)), billed: D.round2(rows.reduce((s, r) => s + r.total, 0)), collected: D.round2(rows.reduce((s, r) => s + r.paid, 0)) };
  });
  get('/api/customers/:id/statement', (req) => {
    const id = idp(req);
    const invs = q.all(`SELECT v.id, v.number, v.inv_date, v.due_date, v.total, p.name project_name, COALESCE((SELECT SUM(amount) FROM payments x WHERE x.invoice_id=v.id),0) paid
      FROM invoices v JOIN projects p ON p.id=v.project_id WHERE p.customer_id=? AND v.status='approved' ORDER BY v.inv_date`, id);
    const pays = q.all('SELECT x.*, v.number invoice_number FROM payments x JOIN invoices v ON v.id=x.invoice_id JOIN projects p ON p.id=v.project_id WHERE p.customer_id=? ORDER BY x.pay_date', id);
    const billed = invs.reduce((s, r) => s + r.total, 0), paid = invs.reduce((s, r) => s + r.paid, 0);
    return { invoices: invs.map((r) => ({ ...r, balance: D.round2(r.total - r.paid) })), payments: pays, billed: D.round2(billed), paid: D.round2(paid), balance: D.round2(billed - paid) };
  });

  // ----- schedule (calendar / timeline) -----
  get('/api/schedule', (req) => {
    const from = req.query.from || today(), to = req.query.to || E.addDays(from, 27);
    const acts = q.all(`SELECT i.id, i.order_id, o.number order_number, p.name project_name, c.name customer_name, i.description, i.service_group, i.quantity, i.unit, i.sched_start, i.sched_end, i.actual_start, i.actual_end,
        i.performed_by performer_id, emp.first_name || ' ' || emp.last_name performer, COALESCE(i.actual_start, i.sched_start) start, COALESCE(i.actual_end, i.sched_end, i.actual_start, i.sched_start) end,
        r.status report_status, i.invoiced
      FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees emp ON emp.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id
      WHERE COALESCE(i.actual_start, i.sched_start) IS NOT NULL AND COALESCE(i.actual_start, i.sched_start) <= ? AND COALESCE(i.actual_end, i.sched_end, i.actual_start, i.sched_start) >= ? ORDER BY start`, to, from);
    const eqMap = {};
    if (acts.length) for (const r of q.all(`SELECT ae.item_id, e.id, e.asset_tag, e.description FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id WHERE ae.item_id IN (${acts.map(() => '?').join(',')})`, ...acts.map((a) => a.id))) (eqMap[r.item_id] ||= []).push({ id: r.id, tag: r.asset_tag, description: r.description });
    return {
      from, to, activities: acts.map((a) => ({ ...a, done: !!a.actual_end, equipment: eqMap[a.id] || [] })),
      crew: q.all("SELECT id, first_name || ' ' || last_name name, title FROM employees WHERE active=1 AND staff_type IN ('Site') ORDER BY first_name"),
      equipment: q.all("SELECT id, asset_tag, description, status, next_cal FROM equipment WHERE status IN ('Active','Under repair') ORDER BY asset_tag"),
    };
  });
  app.put('/api/order-items/:id/reschedule', wrap((req) => {
    const b = body(req); const data = {};
    for (const k of ['sched_start', 'sched_end', 'performed_by']) if (k in b) data[k] = b[k];
    D.updateOrderItem(req.user, idp(req), data); return { ok: true };
  }));

  // ----- board -----
  get('/api/board', (req) => q.all(`SELECT i.id, i.order_id, i.report_no, i.description, i.service_group, i.unit, COALESCE(i.actual_qty,i.quantity) qty, COALESCE(i.actual_qty,i.quantity)*i.unit_price amount, i.sched_start, i.sched_end, i.actual_end, o.number order_number, p.name project_name, c.name customer_name,
      emp.first_name || ' ' || emp.last_name performer, r.id report_id, r.status report_status,
      CASE WHEN i.invoiced=1 THEN 'invoiced' WHEN r.delivered=1 THEN 'delivered' WHEN r.status='approved' THEN 'approved' WHEN r.id IS NOT NULL THEN 'review' WHEN i.actual_end IS NOT NULL THEN 'performed' WHEN i.sched_start IS NOT NULL THEN 'scheduled' ELSE 'registered' END stage,
      (SELECT COUNT(*) FROM activity_equipment ae WHERE ae.item_id=i.id) equipment_count, (SELECT COUNT(*) FROM datasets d WHERE d.item_id=i.id) dataset_count
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees emp ON emp.id=i.performed_by LEFT JOIN reports r ON r.item_id=i.id
    ${req.query.all === '1' ? '' : 'WHERE i.invoiced=0'} ORDER BY i.id DESC LIMIT 600`));

  // ----- notifications / feed -----
  get('/api/notifications', (req) => notifications(req.user));
  get('/api/feed', () => q.all("SELECT id, ts, username, action, entity, entity_id, detail FROM audit WHERE action NOT IN ('login','login-failed') ORDER BY id DESC LIMIT 14"));
  get('/api/search2', (req) => {
    const t = `%${String(req.query.q || '').trim().replace(/[%_]/g, '')}%`;
    if (t.length < 3) return [];
    const out = [];
    for (const r of q.all('SELECT id, asset_tag, description FROM equipment WHERE asset_tag LIKE ? OR description LIKE ? OR serial_no LIKE ? LIMIT 5', t, t, t)) out.push({ type: 'Equipment', label: `${r.asset_tag} · ${r.description}`, href: `#/equipment/${r.id}` });
    for (const r of q.all('SELECT id, name FROM datasets WHERE name LIKE ? LIMIT 4', t)) out.push({ type: 'Dataset', label: r.name, href: `#/datasets/${r.id}` });
    return out;
  });
}

module.exports = { mountPublic, mount, notifications };
