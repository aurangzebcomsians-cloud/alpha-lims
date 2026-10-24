// Observability checks: probes, request ids, metrics access, safe error responses.
const BASE = process.env.BASE || 'http://localhost:4399';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const call = async (cookie, m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: cookie || '' }, body: b ? JSON.stringify(b) : undefined }); let d = null; const t = await r.text(); try { d = JSON.parse(t); } catch (_) { d = t; } return { s: r.status, d, h: r.headers }; };
const login = async (u) => { const r = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha' }, body: JSON.stringify({ username: u, password: 'Alpha@2026' }) }); return (r.headers.get('set-cookie') || '').split(';')[0]; };
(async () => {
  ok((await call(null, 'GET', '/api/health')).d.ok === true, 'health');
  ok((await call(null, 'GET', '/api/health/live')).d.ok === true, 'liveness probe');
  const rd = await call(null, 'GET', '/api/health/ready');
  ok(rd.s === 200 && rd.d.checks.database === 'ok' && rd.d.checks.storage === 'ok', 'readiness probe checks database and storage');
  const r1 = await call(null, 'GET', '/api/health'); ok(/^[0-9a-f-]{36}$/.test(r1.h.get('x-request-id') || ''), 'every response carries a request id');
  const mine = await fetch(BASE + '/api/health', { headers: { 'X-Request-Id': 'trace-abc-12345678' } }); ok(mine.headers.get('x-request-id') === 'trace-abc-12345678', 'a caller supplied request id is kept');
  const bad = await fetch(BASE + '/api/health', { headers: { 'X-Request-Id': '<script>' } }); ok(bad.headers.get('x-request-id') !== '<script>', 'an unsafe request id is replaced');
  ok((await call(null, 'GET', '/api/metrics')).s === 401, 'metrics need a session');
  const eng = await login('engineer.demo'); ok((await call(eng, 'GET', '/api/metrics')).s === 403, 'metrics are administrators only');
  const adm = await login('demo'); const mt = await call(adm, 'GET', '/api/metrics');
  ok(mt.s === 200 && mt.d.requests_total > 0 && mt.d.uptime_s >= 0 && Array.isArray(mt.d.top_routes) && mt.d.memory_mb.rss > 0, 'metrics snapshot');
  const pr = await call(adm, 'GET', '/api/metrics?format=prometheus'); ok(pr.s === 200 && /alpha_requests_total\{class="2xx"\}/.test(pr.d) && /alpha_uptime_seconds/.test(pr.d), 'Prometheus format');
  const nf = await call(adm, 'GET', '/api/does-not-exist'); ok(nf.s === 404 && nf.d.error === 'Not found', 'unknown API route is a clean 404');
  const mal = await fetch(BASE + '/api/customers', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: adm }, body: '{bad json' }); ok(mal.status === 400, 'malformed JSON is a 400, not a crash');
  ok((await call(null, 'GET', '/api/health')).d.ok === true, 'server still healthy after bad input');
  console.log(`\nE2E observability result: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
