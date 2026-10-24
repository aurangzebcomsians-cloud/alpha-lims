#!/usr/bin/env node
// Performance baseline: latency percentiles and throughput for the main read endpoints against a seeded throwaway server
// (or BASE=http://host:port with demo credentials).   npm run perf
const { spawn, spawnSync } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path'); const net = require('net');
const ROOT = path.join(__dirname, '..');
const free = () => new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
(async () => {
  let base = process.env.BASE, srv, data;
  if (!base) {
    data = fs.mkdtempSync(path.join(os.tmpdir(), 'alpha-perf-')); const port = await free(); const env = { ...process.env, ALPHA_DATA: data, PORT: String(port), NODE_ENV: 'test' };
    spawnSync('node', ['server/seed.js'], { cwd: ROOT, env }); srv = spawn('node', ['server/index.js'], { cwd: ROOT, env, stdio: 'ignore' }); base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch (_) {} await new Promise((r) => setTimeout(r, 250)); }
  }
  const lr = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha' }, body: JSON.stringify({ username: 'demo', password: 'Alpha@2026' }) });
  const cookie = lr.headers.get('set-cookie').split(';')[0];
  const EP = ['/api/me', '/api/dashboard', '/api/customers', '/api/projects', '/api/quotations', '/api/orders', '/api/reports', '/api/invoices', '/api/samples', '/api/equipment', '/api/notifications', '/api/dash2/orders', '/api/rpt/run/project-status', '/api/rpt/run/invoice-register', '/api/rpt/run/receivables-aging', '/api/activities/incomplete'];
  const N = Number(process.env.PERF_N || 60), C = Number(process.env.PERF_C || 8); const rows = [];
  for (const ep of EP) {
    const lat = []; let bad = 0; const t0 = Date.now();
    const one = async () => { const t = performance.now(); const r = await fetch(base + ep, { headers: { cookie } }); await r.arrayBuffer(); lat.push(performance.now() - t); if (!r.ok) bad++; };
    for (let i = 0; i < N; i += C) await Promise.all(Array.from({ length: Math.min(C, N - i) }, one));
    lat.sort((a, b) => a - b); rows.push({ ep, n: N, ok: N - bad, p50: pct(lat, .5), p95: pct(lat, .95), max: lat[lat.length - 1], rps: N / ((Date.now() - t0) / 1000) });
  }
  const f = (x) => x.toFixed(1).padStart(7);
  console.log(`\nEndpoint${' '.repeat(34)}ok/n   p50ms   p95ms   maxms     rps`);
  for (const r of rows) console.log(r.ep.padEnd(42) + `${r.ok}/${r.n}`.padStart(6) + f(r.p50) + f(r.p95) + f(r.max) + f(r.rps));
  const worst = Math.max(...rows.map((r) => r.p95)); console.log(`\nworst p95: ${worst.toFixed(0)} ms  (budget 300 ms)`);
  fs.writeFileSync(path.join(ROOT, 'docs', 'engineering-perf.json'), JSON.stringify({ at: new Date().toISOString(), concurrency: C, requests_per_endpoint: N, rows }, null, 1));
  if (srv) srv.kill(); if (data) fs.rmSync(data, { recursive: true, force: true }); process.exit(worst > 300 ? 2 : 0);
})();
