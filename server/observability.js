'use strict';
// Request IDs, structured access logs, health/readiness probes, in-memory metrics (JSON or Prometheus text) and graceful shutdown.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { q, db, DATA_DIR } = require('./db');
const A = require('./auth');

const STARTED = Date.now();
const JSON_LOGS = (process.env.ALPHA_LOG || (process.env.NODE_ENV === 'production' ? 'json' : 'text')) === 'json';
const SILENT = process.env.NODE_ENV === 'test' || process.env.ALPHA_LOG === 'off';
const m = { total: 0, inflight: 0, byClass: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 }, latencyMsSum: 0, slow: 0, errors: 0, byRoute: new Map() };
const SLOW_MS = Number(process.env.ALPHA_SLOW_MS || 1500);
const SKIP_LOG = /^\/(api\/health|favicon|css|js|fonts|img|vendor|guide)\b/;

function middleware(req, res, next) {
  req.id = (req.headers['x-request-id'] && /^[\w-]{8,64}$/.test(req.headers['x-request-id'])) ? req.headers['x-request-id'] : crypto.randomUUID();
  res.set('X-Request-Id', req.id);
  const t0 = process.hrtime.bigint(); m.inflight++;
  res.on('finish', () => {
    m.inflight--; const ms = Number(process.hrtime.bigint() - t0) / 1e6; const cls = Math.floor(res.statusCode / 100) + 'xx';
    if (!SKIP_LOG.test(req.path)) {
      m.total++; m.byClass[cls] = (m.byClass[cls] || 0) + 1; m.latencyMsSum += ms; if (ms > SLOW_MS) m.slow++; if (res.statusCode >= 500) m.errors++;
      const route = (req.route && req.route.path) ? req.method + ' ' + (req.baseUrl || '') + req.route.path : req.method + ' ' + req.path.replace(/\/\d+/g, '/:id');
      const r = m.byRoute.get(route) || { n: 0, ms: 0, max: 0 }; r.n++; r.ms += ms; r.max = Math.max(r.max, ms); m.byRoute.set(route, r); if (m.byRoute.size > 400) m.byRoute.delete(m.byRoute.keys().next().value);
      if (!SILENT && (res.statusCode >= 400 || ms > SLOW_MS || process.env.ALPHA_LOG_ALL === '1')) {
        const rec = { ts: new Date().toISOString(), id: req.id, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms), user: req.user ? req.user.username : undefined, ip: req.ip };
        console.log(JSON_LOGS ? JSON.stringify(rec) : `${rec.ts} ${rec.status} ${rec.method} ${rec.path} ${rec.ms}ms ${rec.user || '-'} [${rec.id.slice(0, 8)}]`);
      }
    }
  });
  next();
}

function ready() {
  const checks = {};
  try { q.get('SELECT 1 AS ok'); checks.database = 'ok'; } catch (e) { checks.database = 'error'; }
  try { const f = path.join(DATA_DIR, 'uploads', '.probe'); fs.writeFileSync(f, String(Date.now())); fs.rmSync(f); checks.storage = 'ok'; } catch (e) { checks.storage = 'error'; }
  return { ok: Object.values(checks).every((v) => v === 'ok'), checks };
}
function snapshot() {
  const mem = process.memoryUsage(); const routes = [...m.byRoute.entries()].map(([k, v]) => ({ route: k, requests: v.n, avg_ms: Math.round(v.ms / v.n), max_ms: Math.round(v.max) })).sort((a, b) => b.requests - a.requests).slice(0, 25);
  let dbBytes = 0; try { dbBytes = fs.statSync(path.join(DATA_DIR, 'alpha.db')).size; } catch (_) {}
  return { uptime_s: Math.round((Date.now() - STARTED) / 1000), node: process.version, requests_total: m.total, inflight: m.inflight, by_class: m.byClass, avg_ms: m.total ? Math.round(m.latencyMsSum / m.total) : 0, slow_requests: m.slow, server_errors: m.errors, memory_mb: { rss: Math.round(mem.rss / 1048576), heap_used: Math.round(mem.heapUsed / 1048576) }, database_mb: Math.round(dbBytes / 1048576 * 10) / 10, sessions: q.get('SELECT COUNT(*) c FROM sessions').c, users: q.get('SELECT COUNT(*) c FROM users WHERE active=1').c, top_routes: routes };
}
function prometheus() {
  const s = snapshot();
  return ['# TYPE alpha_uptime_seconds gauge', `alpha_uptime_seconds ${s.uptime_s}`, '# TYPE alpha_requests_total counter', ...Object.entries(s.by_class).map(([c, n]) => `alpha_requests_total{class="${c}"} ${n}`),
    '# TYPE alpha_request_avg_ms gauge', `alpha_request_avg_ms ${s.avg_ms}`, '# TYPE alpha_slow_requests_total counter', `alpha_slow_requests_total ${s.slow_requests}`, '# TYPE alpha_inflight gauge', `alpha_inflight ${s.inflight}`,
    '# TYPE alpha_memory_rss_mb gauge', `alpha_memory_rss_mb ${s.memory_mb.rss}`, '# TYPE alpha_database_mb gauge', `alpha_database_mb ${s.database_mb}`, '# TYPE alpha_sessions gauge', `alpha_sessions ${s.sessions}`, ''].join('\n');
}
function mountPublic(app) {
  app.get('/api/health', (req, res) => res.json({ ok: true, app: 'Alpha' }));
  app.get('/api/health/live', (req, res) => res.json({ ok: true, uptime_s: Math.round((Date.now() - STARTED) / 1000) }));
  app.get('/api/health/ready', (req, res) => { const r = ready(); res.status(r.ok ? 200 : 503).json(r); });
}
function mountAuthed(app) { // administrators only
  app.get('/api/metrics', (req, res) => {
    if (!A.can(req.user, 'config')) return res.status(403).json({ error: 'Administrators only' });
    if (req.query.format === 'prometheus') return res.type('text/plain').send(prometheus());
    res.json(snapshot());
  });
}
function errorHandler(err, req, res) { // unexpected errors: log everything, tell the client only a reference
  console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', id: req.id, method: req.method, path: req.path, message: err && err.message, stack: err && err.stack && err.stack.split('\n').slice(0, 6).join(' | ') }));
  if (!res.headersSent) res.status(500).json({ error: `Something went wrong on the server (reference ${String(req.id || '').slice(0, 8)})` });
}
function shutdown(server) {
  let closing = false;
  const stop = (sig) => { if (closing) return; closing = true; console.log(`${sig} received - shutting down gracefully`); server.close(() => { try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); } catch (_) {} process.exit(0); }); setTimeout(() => process.exit(0), 8000).unref(); };
  process.on('SIGTERM', () => stop('SIGTERM')); process.on('SIGINT', () => stop('SIGINT'));
  process.on('unhandledRejection', (e) => console.error(JSON.stringify({ level: 'error', type: 'unhandledRejection', message: String(e && e.message || e) })));
  process.on('uncaughtException', (e) => { console.error(JSON.stringify({ level: 'fatal', type: 'uncaughtException', message: e.message, stack: String(e.stack).split('\n').slice(0, 6).join(' | ') })); stop('uncaughtException'); });
}
module.exports = { middleware, mountPublic, mountAuthed, errorHandler, shutdown, snapshot, ready };
