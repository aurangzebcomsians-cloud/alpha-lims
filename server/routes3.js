'use strict';
// LIMS endpoints: samples, tests/results, chain of custody, lab overview, NCR/CAPA.
const { q } = require('./db');
const A = require('./auth');
const D = require('./domain');
const L = require('./domain3');
const E = require('./domain2');

const { HttpError, need } = A;

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const body = (req) => req.body || {};
  const idp = (req) => int(req.params.id);

  const SSEL = `SELECT s.*, p.name project_name, p.code project_code, c.name customer_name, c.id customer_id, o.number order_number, i.report_no,
      col.first_name || ' ' || col.last_name collected_by_name, rec.first_name || ' ' || rec.last_name received_by_name,
      (SELECT COUNT(*) FROM sample_tests t WHERE t.sample_id=s.id) tests_total,
      (SELECT COUNT(*) FROM sample_tests t WHERE t.sample_id=s.id AND t.status='completed') tests_done,
      (SELECT COUNT(*) FROM sample_tests t WHERE t.sample_id=s.id AND t.flag='fail') tests_failed,
      (SELECT COUNT(*) FROM sample_tests t WHERE t.sample_id=s.id AND t.status='completed' AND t.reviewed_at IS NULL) tests_to_review,
      (SELECT event FROM sample_events ev WHERE ev.sample_id=s.id AND ev.event IN ('Checked out','Checked in') ORDER BY ev.id DESC LIMIT 1) custody_state,
      CASE WHEN s.status IN ('tested','reviewed','disposed','returned') THEN 0 WHEN s.due_date < date('now') THEN 1 ELSE 0 END overdue,
      (SELECT COUNT(*) FROM files f WHERE f.entity='sample' AND f.entity_id=s.id) file_count
    FROM samples s JOIN projects p ON p.id=s.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN orders o ON o.id=s.order_id LEFT JOIN order_items i ON i.id=s.item_id
    LEFT JOIN employees col ON col.id=s.collected_by LEFT JOIN employees rec ON rec.id=s.received_by`;

  get('/api/samples', (req) => {
    const where = ['1=1'], args = [];
    if (req.query.status) { const s = req.query.status.split(','); where.push(`s.status IN (${s.map(() => '?').join(',')})`); args.push(...s); }
    if (req.query.project_id) { where.push('s.project_id=?'); args.push(int(req.query.project_id)); }
    if (req.query.item_id) { where.push('s.item_id=?'); args.push(int(req.query.item_id)); }
    if (req.query.order_id) { where.push('s.order_id=?'); args.push(int(req.query.order_id)); }
    return q.all(`${SSEL} WHERE ${where.join(' AND ')} ORDER BY s.id DESC`, ...args).map((s) => ({ ...s, custody_state: s.custody_state === 'Checked out' ? 'Checked out' : '' }));
  });
  get('/api/samples/:id', (req) => {
    const s = D.must(q.get(`${SSEL} WHERE s.id=?`, idp(req)), 'Sample');
    const tests = q.all(`SELECT t.*, e.asset_tag, e.description eq_description, e.next_cal, a.first_name || ' ' || a.last_name analyst_name FROM sample_tests t LEFT JOIN equipment e ON e.id=t.equipment_id LEFT JOIN employees a ON a.id=t.analyst WHERE t.sample_id=? ORDER BY t.id`, s.id);
    const events = q.all('SELECT * FROM sample_events WHERE sample_id=? ORDER BY id', s.id);
    const last = [...events].reverse().find((e) => ['Checked out', 'Checked in'].includes(e.event));
    return { ...s, custody_state: last && last.event === 'Checked out' ? 'Checked out' : '', checked_out_to: last && last.event === 'Checked out' ? last.person : null, tests, events };
  });
  app.post('/api/samples', wrap((req) => L.registerSample(req.user, body(req))));
  app.put('/api/samples/:id', wrap((req) => { L.updateSample(req.user, idp(req), body(req)); return { ok: true }; }));
  app.delete('/api/samples/:id', wrap((req) => { L.deleteSample(req.user, idp(req)); return { ok: true }; }));
  app.post('/api/samples/:id/action/:action', wrap((req) => { L.sampleAction(req.user, idp(req), req.params.action, body(req)); return { ok: true }; }));
  app.post('/api/samples/:id/tests', wrap((req) => ({ ids: L.addTests(req.user, idp(req), body(req).tests) })));
  app.put('/api/sample-tests/:id', wrap((req) => { L.updateTest(req.user, idp(req), body(req)); return { ok: true }; }));
  app.post('/api/sample-tests/:id/review', wrap((req) => { L.reviewTest(req.user, idp(req), body(req).decision, body(req).note); return { ok: true }; }));
  app.delete('/api/sample-tests/:id', wrap((req) => { L.deleteTest(req.user, idp(req)); return { ok: true }; }));
  get('/api/sample-tests', (req) => {
    const where = ['1=1'], args = [];
    if (req.query.review === '1') where.push("t.status='completed' AND t.reviewed_at IS NULL");
    if (req.query.equipment_id) { where.push('t.equipment_id=?'); args.push(int(req.query.equipment_id)); }
    return q.all(`SELECT t.*, s.code sample_code, s.sample_type, s.project_id, p.name project_name, e.asset_tag, a.first_name || ' ' || a.last_name analyst_name FROM sample_tests t JOIN samples s ON s.id=t.sample_id JOIN projects p ON p.id=s.project_id
      LEFT JOIN equipment e ON e.id=t.equipment_id LEFT JOIN employees a ON a.id=t.analyst WHERE ${where.join(' AND ')} ORDER BY t.id DESC LIMIT 500`, ...args);
  });
  get('/api/lab/overview', () => {
    const byStatus = Object.fromEntries(q.all('SELECT status, COUNT(*) n FROM samples GROUP BY status').map((r) => [r.status, r.n]));
    const tests = q.get("SELECT COUNT(*) total, SUM(status='completed') done, SUM(flag='pass') pass, SUM(flag='fail') fail, SUM(status='completed' AND reviewed_at IS NULL) to_review FROM sample_tests");
    const overdue = q.get("SELECT COUNT(*) c FROM samples WHERE status IN ('registered','in_storage','in_testing') AND due_date < date('now')").c;
    const tat = q.get("SELECT AVG(julianday(MAX_t) - julianday(received_at)) d FROM (SELECT s.received_at, (SELECT MAX(tested_at) FROM sample_tests t WHERE t.sample_id=s.id) MAX_t FROM samples s WHERE s.received_at IS NOT NULL AND s.status IN ('tested','reviewed','disposed','returned')) WHERE MAX_t IS NOT NULL").d;
    const byType = q.all('SELECT sample_type, COUNT(*) n FROM samples GROUP BY sample_type ORDER BY n DESC');
    const byAnalyst = q.all("SELECT a.first_name || ' ' || a.last_name name, COUNT(*) tests, SUM(t.flag='fail') fails FROM sample_tests t JOIN employees a ON a.id=t.analyst WHERE t.status='completed' GROUP BY a.id ORDER BY tests DESC LIMIT 8");
    const monthly = q.all("SELECT substr(COALESCE(received_at, created_at),1,7) m, COUNT(*) n FROM samples GROUP BY m ORDER BY m");
    return { byStatus, tests, overdue, turnaround_days: tat == null ? null : Math.round(tat * 10) / 10, byType, byAnalyst, monthly, total: q.get('SELECT COUNT(*) c FROM samples').c, retention_due: q.get("SELECT COUNT(*) c FROM samples WHERE status IN ('tested','reviewed') AND retention_until <= date('now','+14 day')").c };
  });

  // ----- NCR / CAPA -----
  const NSEL = `SELECT n.*, e.first_name || ' ' || e.last_name owner_name, CASE WHEN n.status<>'closed' AND n.due_date < date('now') THEN 1 ELSE 0 END overdue FROM ncrs n LEFT JOIN employees e ON e.id=n.owner`;
  get('/api/ncrs', () => q.all(`${NSEL} ORDER BY n.id DESC`));
  get('/api/ncrs/:id', (req) => D.must(q.get(`${NSEL} WHERE n.id=?`, idp(req)), 'Non-conformance'));
  app.post('/api/ncrs', wrap((req) => ({ id: L.createNcr(req.user, body(req)) })));
  app.put('/api/ncrs/:id', wrap((req) => { L.updateNcr(req.user, idp(req), body(req)); return { ok: true }; }));
  app.post('/api/ncrs/:id/action/:action', wrap((req) => { L.ncrAction(req.user, idp(req), req.params.action, body(req)); return { ok: true }; }));
  app.delete('/api/ncrs/:id', wrap((req) => { if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators delete non-conformances'); q.run('DELETE FROM ncrs WHERE id=?', idp(req)); return { ok: true }; }));
}

module.exports = { mount };
