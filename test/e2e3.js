// Report centre checks. Run against a throwaway instance:
//   ALPHA_DATA=/tmp/alpha-e2e node server/seed.js && ALPHA_DATA=/tmp/alpha-e2e PORT=4399 node server/index.js &
//   BASE=http://localhost:4399 node test/e2e3.js
const BASE = process.env.BASE || 'http://localhost:4399';
let cookie = '', pass = 0, fail = 0;
const call = async (m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie }, body: b ? JSON.stringify(b) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; let j = null; try { j = await r.json(); } catch (_) {} return { s: r.status, j }; };
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
(async () => {
  await call('POST', '/api/login', { username: 'demo', password: 'Alpha@2026' });
  const cat = (await call('GET', '/api/rpt/catalog')).j;
  ok(cat.length >= 30, 'catalogue has 30+ reports');
  ok(new Set(cat.map((r) => r.module)).size >= 12, 'reports cover 12+ modules');
  for (const r of cat) {
    const x = await call('GET', '/api/rpt/run/' + r.id);
    ok(x.s === 200 && Array.isArray(x.j.rows) && x.j.columns.length > 0 && x.j.summary.length >= 1, `report ${r.id} runs`);
    if (x.s === 200 && x.j.rows.length) ok(x.j.columns.every((c) => c.key in x.j.rows[0] || x.j.rows[0][c.key] === undefined), `report ${r.id} columns match rows`);
  }
  const inv = (await call('GET', '/api/rpt/run/invoice-register?status=approved')).j;
  ok(inv.rows.length > 0 && inv.rows.every((r) => r.status === 'approved'), 'status filter applied');
  const all = (await call('GET', '/api/rpt/run/invoice-register')).j;
  ok(all.rows.length >= inv.rows.length, 'unfiltered has at least as many rows');
  const range = (await call('GET', '/api/rpt/run/invoice-register?from=2099-01-01')).j;
  ok(range.rows.length === 0, 'date filter excludes everything after 2099');
  const ps = (await call('GET', '/api/rpt/run/project-status?state=completed')).j;
  ok(ps.rows.length > 0 && ps.rows.every((r) => r.progress === 100), 'completed projects are 100%');
  ok((await call('GET', '/api/rpt/run/nope')).s === 404, 'unknown report is 404');
  const s1 = await call('POST', '/api/rpt/saved', { report_id: 'invoice-register', name: 'e2e snapshot', kind: 'snapshot', params: { status: 'approved' } });
  const s2 = await call('POST', '/api/rpt/saved', { report_id: 'project-status', name: 'e2e settings', kind: 'settings', params: { state: 'in_progress' } });
  ok(s1.s === 200 && s2.s === 200, 'reports can be saved');
  ok((await call('POST', '/api/rpt/saved', { report_id: 'invoice-register', name: '' })).s === 400, 'save needs a name');
  const g1 = (await call('GET', '/api/rpt/saved/' + s1.j.id)).j;
  ok(g1.saved.kind === 'snapshot' && g1.rows.length === inv.rows.length, 'snapshot reopens with the same rows');
  const g2 = (await call('GET', '/api/rpt/saved/' + s2.j.id)).j;
  ok(g2.rows.length > 0 && g2.rows.every((r) => r.state === 'in progress'), 'settings re-run live');
  ok((await call('GET', '/api/rpt/saved')).j.length >= 2, 'saved list');
  ok((await call('DELETE', '/api/rpt/saved/' + s1.j.id)).s === 200 && (await call('DELETE', '/api/rpt/saved/' + s2.j.id)).s === 200, 'saved reports can be deleted');
  const pj = (await call('GET', '/api/projects/1/journey')).j;
  ok(pj.steps.length === 8 && Array.isArray(pj.todo), 'project journey');
  const dash = (await call('GET', '/api/dashboard')).j;
  ok(dash.projectStates && dash.projectStates.completed > 0, 'dashboard has project states');
  console.log(`\nE2E v3 result: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
