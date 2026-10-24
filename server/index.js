'use strict';
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { q, tx, audit, getSetting, setSetting, DATA_DIR } = require('./db');
const A = require('./auth');
const D = require('./domain');
const P = require('./print');
const R = require('./routes-data');

const { HttpError, can, need } = A;
const R2 = require('./routes2');
const R3 = require('./routes3');
const R4 = require('./routes4');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.ALPHA_TRUST_PROXY || 'loopback'); // behind the local Cloudflare tunnel: real client IP and https scheme
const wrap = (fn) => (req, res, next) => { try { const r = fn(req, res); if (r !== undefined && !res.headersSent) res.json(r); } catch (e) { next(e); } };
// instrument ingest (API-key auth, own body parser) must come before the session-based API
R2.mountPublic(app, { wrap });
app.use(express.json({ limit: '12mb' }));

const OBS = require('./observability');
app.use(OBS.middleware);
const SEC = require('./security');
app.use(SEC.headers);
app.use('/api', SEC.apiLimit);

// ---------- static ----------
const PUB = path.join(__dirname, '..', 'public');
app.use('/vendor/chart.js', express.static(path.join(__dirname, '..', 'node_modules', 'chart.js', 'dist', 'chart.umd.js')));
app.use(express.static(PUB, { etag: true, maxAge: 0 }));

// ---------- helpers ----------
const int = (v) => { const n = parseInt(v, 10); if (!Number.isFinite(n)) throw new HttpError(400, 'Invalid id'); return n; };
const ip = (req) => req.ip || req.socket.remoteAddress || '';

OBS.mountPublic(app);

// public report verification (QR target)
app.get('/verify/:token', wrap((req, res) => { res.type('html').send(P.verifyPage(req.params.token, req)); }));

// ---------- auth (login, MFA, logout, public config: server/security.js) ----------
app.use('/api/login', (req, res, next) => { if (global.__alphaFirstStart) return res.status(503).json({ error: 'Alpha is preparing its data (first start). Try again in about a minute.' }); next(); });
SEC.mountPublic(app, { wrap });

// everything below needs a session
const requireUser = (req, res, next) => {
  const u = A.sessionUser(A.parseCookies(req).alpha_sid);
  if (!u) return res.status(401).json({ error: 'Please sign in' });
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-requested-with'] !== 'alpha') return res.status(403).json({ error: 'Blocked request' });
  req.user = u;
  const g = SEC.gate(req);
  if (g) return res.status(g.status).json({ error: g.error, code: g.code });
  next();
};
app.use('/api', requireUser);
app.use('/print', requireUser);
app.use('/files', requireUser);

app.get('/api/me', wrap((req) => ({ ...req.user, role_label: A.ROLES[req.user.role].label, caps: A.capsFor(req.user.role) })));
SEC.mount(app, { wrap, int });
OBS.mountAuthed(app);

// ---------- data / lists / dashboards ----------
require('./x-frontoffice').mount(app, { wrap, int });
require('./x-config').mount(app, { wrap, int });
R2.mount(app, { wrap, int });
R3.mount(app, { wrap, int });
R4.mount(app, { wrap, int });
require('./reports').mount(app, { wrap, int });
require('./x-finance').mount(app, { wrap, int });
R.mount(app, { wrap, int, ip });
require('./x-activities').mount(app, { wrap, int });
require('./x-quotes').mount(app, { wrap, int });
require('./x-orders').mount(app, { wrap, int });

// ---------- write routes (thin wrappers over domain logic) ----------
const body = (req) => req.body || {};
const idp = (req) => int(req.params.id);

app.post('/api/customers', wrap((req) => ({ id: D.saveCustomer(req.user, body(req)) })));
app.put('/api/customers/:id', wrap((req) => ({ id: D.saveCustomer(req.user, body(req), idp(req)) })));
app.delete('/api/customers/:id', wrap((req) => { D.deleteCustomer(req.user, idp(req)); return { ok: true }; }));
app.post('/api/contacts', wrap((req) => ({ id: D.saveContact(req.user, body(req)) })));
app.put('/api/contacts/:id', wrap((req) => ({ id: D.saveContact(req.user, body(req), idp(req)) })));
app.delete('/api/contacts/:id', wrap((req) => { need(req.user, 'write'); q.run('DELETE FROM contacts WHERE id=?', idp(req)); return { ok: true }; }));
app.post('/api/projects', wrap((req) => ({ id: D.saveProject(req.user, body(req)) })));
app.put('/api/projects/:id', wrap((req) => ({ id: D.saveProject(req.user, body(req), idp(req)) })));
app.delete('/api/projects/:id', wrap((req) => { D.deleteProject(req.user, idp(req)); return { ok: true }; }));
for (const [path_, fn, label, table] of [
  ['employees', D.saveEmployee, 'Employee', 'employees'], ['services', D.saveService, 'Service', 'services'],
  ['equipment', D.saveEquipment, 'Equipment', 'equipment'], ['vehicles', D.saveVehicle, 'Vehicle', 'vehicles'],
]) {
  app.post(`/api/${path_}`, wrap((req) => ({ id: fn(req.user, body(req)) })));
  app.put(`/api/${path_}/:id`, wrap((req) => ({ id: fn(req.user, body(req), idp(req)) })));
  app.delete(`/api/${path_}/:id`, wrap((req) => {
    const checks = path_ === 'services' ? [['SELECT 1 FROM quotation_lines WHERE service_id=?', 'This service is used in quotations. Deactivate it instead.']] : path_ === 'employees' ? [['SELECT 1 FROM order_items WHERE performed_by=?', 'This employee is assigned to activities. Mark them inactive instead.']] : [];
    D.deleteGeneric(req.user, table, idp(req), label, checks); return { ok: true };
  }));
}

// quotations
app.post('/api/quotations', wrap((req) => ({ id: D.saveQuotation(req.user, body(req)) })));
app.put('/api/quotations/:id', wrap((req) => ({ id: D.saveQuotation(req.user, body(req), idp(req)) })));
app.delete('/api/quotations/:id', wrap((req) => { D.deleteQuotation(req.user, idp(req)); return { ok: true }; }));
app.post('/api/quotations/:id/action/:action', wrap((req) => D.quoteAction(req.user, idp(req), req.params.action, body(req))));
app.post('/api/quotations/:id/revise', wrap((req) => ({ id: D.reviseQuotation(req.user, idp(req)) })));
app.post('/api/quotations/:id/copy', wrap((req) => ({ id: D.copyQuotation(req.user, idp(req), body(req).project_id) })));
// confirmations
app.post('/api/confirmations', wrap((req) => ({ id: D.createConfirmation(req.user, body(req)) })));
app.put('/api/confirmations/:id', wrap((req) => { D.updateConfirmation(req.user, idp(req), body(req)); return { ok: true }; }));
app.post('/api/confirmations/:id/action/:action', wrap((req) => { D.confirmationAction(req.user, idp(req), req.params.action, body(req)); return { ok: true }; }));
app.delete('/api/confirmations/:id', wrap((req) => { D.deleteConfirmation(req.user, idp(req)); return { ok: true }; }));
// orders
app.post('/api/orders', wrap((req) => ({ id: D.createOrder(req.user, body(req)) })));
app.put('/api/orders/:id', wrap((req) => { D.updateOrder(req.user, idp(req), body(req)); return { ok: true }; }));
app.delete('/api/orders/:id', wrap((req) => { D.deleteOrder(req.user, idp(req)); return { ok: true }; }));
app.post('/api/orders/:id/items', wrap((req) => ({ ids: D.addOrderItems(req.user, idp(req), body(req).items) })));
app.put('/api/order-items/:id', wrap((req) => { D.updateOrderItem(req.user, idp(req), body(req)); return { ok: true }; }));
app.post('/api/order-items/bulk', wrap((req) => { const b = body(req); D.bulkSetDates(req.user, b.ids || [], b.data || {}); return { ok: true }; }));
app.delete('/api/order-items/:id', wrap((req) => { D.deleteOrderItem(req.user, idp(req)); return { ok: true }; }));
app.post('/api/order-items/:id/report', wrap((req) => ({ id: D.createReport(req.user, idp(req), body(req)) })));
// reports
app.put('/api/reports/:id', wrap((req) => { D.updateReport(req.user, idp(req), body(req)); return { ok: true }; }));
app.post('/api/reports/:id/action/:action', wrap((req) => D.reportAction(req.user, idp(req), req.params.action, body(req))));
app.delete('/api/reports/:id', wrap((req) => { D.deleteReport(req.user, idp(req)); return { ok: true }; }));
// invoices
app.post('/api/invoices', wrap((req) => ({ id: D.createInvoice(req.user, body(req)) })));
app.put('/api/invoices/:id', wrap((req) => { D.updateInvoice(req.user, idp(req), body(req)); return { ok: true }; }));
app.post('/api/invoices/:id/items', wrap((req) => { D.addInvoiceItems(req.user, idp(req), body(req).item_ids); return { ok: true }; }));
app.delete('/api/invoices/:id/lines/:lid', wrap((req) => { D.removeInvoiceLine(req.user, idp(req), int(req.params.lid)); return { ok: true }; }));
app.post('/api/invoices/:id/action/:action', wrap((req) => { D.invoiceAction(req.user, idp(req), req.params.action); return { ok: true }; }));
app.delete('/api/invoices/:id', wrap((req) => { D.deleteInvoice(req.user, idp(req)); return { ok: true }; }));
// deliveries
app.post('/api/deliveries', wrap((req) => ({ id: D.createDelivery(req.user, body(req)) })));
app.put('/api/deliveries/:id', wrap((req) => { D.updateDelivery(req.user, idp(req), body(req)); return { ok: true }; }));
app.post('/api/deliveries/:id/items', wrap((req) => { D.addDeliveryReports(req.user, idp(req), body(req).report_ids); return { ok: true }; }));
app.delete('/api/deliveries/:id/lines/:lid', wrap((req) => { D.removeDeliveryLine(req.user, idp(req), int(req.params.lid)); return { ok: true }; }));
app.post('/api/deliveries/:id/action/:action', wrap((req) => { D.deliveryAction(req.user, idp(req), req.params.action); return { ok: true }; }));
app.delete('/api/deliveries/:id', wrap((req) => { D.deleteDelivery(req.user, idp(req), true); return { ok: true }; }));

// ---------- users & settings (admin) ----------
app.get('/api/users', wrap((req) => { need(req.user, 'config'); return q.all('SELECT id,username,full_name,role,email,active,last_login,created_at FROM users ORDER BY id'); }));
app.post('/api/users', wrap((req) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators manage users');
  const b = body(req);
  if (!b.username || !/^[A-Za-z0-9._-]{3,40}$/.test(b.username)) throw new HttpError(400, 'User name must be 3-40 letters, digits, dot, dash or underscore');
  if (!b.full_name) throw new HttpError(400, 'Full name is required');
  if (!A.ROLES[b.role]) throw new HttpError(400, 'Choose a role');
  SEC.checkPassword(b.password, b.username);
  if (q.get('SELECT 1 FROM users WHERE username=? COLLATE NOCASE', b.username)) throw new HttpError(400, 'That user name is taken');
  const r = q.run('INSERT INTO users(username,pass_hash,full_name,role,email) VALUES(?,?,?,?,?)', b.username, A.hashPassword(b.password), b.full_name, b.role, b.email || null);
  if (SEC.policy().profile === 'strict') q.run('UPDATE users SET must_change_password=1 WHERE id=?', r.lastInsertRowid);
  audit(req.user, 'create', 'user', r.lastInsertRowid, b.username, ip(req));
  return { id: Number(r.lastInsertRowid) };
}));
app.put('/api/users/:id', wrap((req) => {
  if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators manage users');
  const id = idp(req), b = body(req);
  const u = D.must(q.get('SELECT * FROM users WHERE id=?', id), 'User');
  if (b.role && !A.ROLES[b.role]) throw new HttpError(400, 'Unknown role');
  if (id === req.user.id && (b.active === false || b.active === 0 || (b.role && b.role !== 'admin'))) throw new HttpError(400, 'You cannot deactivate or demote your own account');
  q.run('UPDATE users SET full_name=?, role=?, email=?, active=? WHERE id=?', b.full_name || u.full_name, b.role || u.role, b.email ?? u.email, 'active' in b ? (b.active ? 1 : 0) : u.active, id);
  if (b.password) {
    SEC.checkPassword(b.password, u.username);
    q.run('UPDATE users SET pass_hash=?, must_change_password=?, pw_changed_at=? WHERE id=?', A.hashPassword(b.password), SEC.policy().profile === 'strict' ? 1 : 0, new Date().toISOString(), id);
    q.run('DELETE FROM sessions WHERE user_id=?', id);
  }
  audit(req.user, 'update', 'user', id, u.username, ip(req));
  return { ok: true };
}));
app.get('/api/audit', wrap((req) => { need(req.user, 'config'); return q.all('SELECT * FROM audit ORDER BY id DESC LIMIT ?', Math.min(parseInt(req.query.limit, 10) || 300, 2000)); }));
app.put('/api/settings', wrap((req) => {
  need(req.user, 'config');
  for (const k of ['company_name', 'company_address', 'company_phone', 'company_email', 'company_vat', 'default_conditions', 'require_equipment']) if (k in body(req)) setSetting(k, String(body(req)[k]).slice(0, 2000));
  audit(req.user, 'update', 'settings', '', '', ip(req));
  return { ok: true };
}));

// ---------- files (digital archive on every record) ----------
const ENTITIES = new Set(['customer', 'project', 'quotation', 'confirmation', 'order', 'activity', 'report', 'invoice', 'delivery', 'employee', 'equipment', 'service', 'vehicle', 'sample', 'ncr', 'inquiry', 'field_report', 'task', 'campaign', 'field_test', 'borehole', 'design_param', 'fuel_log', 'master', 'saved_report']);
const UP = path.join(DATA_DIR, 'uploads');
const upload = multer({
  storage: multer.diskStorage({ destination: UP, filename: (r, f, cb) => cb(null, crypto.randomBytes(16).toString('hex')) }),
  limits: { fileSize: 60 * 1024 * 1024, files: 10 },
});
app.get('/api/files', wrap((req) => {
  if (!ENTITIES.has(req.query.entity)) throw new HttpError(400, 'Bad entity');
  return q.all('SELECT id,entity,entity_id,name,category,mime,size,locked_by,uploaded_by,uploaded_at FROM files WHERE entity=? AND entity_id=? ORDER BY category, name', req.query.entity, int(req.query.entity_id));
}));
app.post('/api/files', upload.array('file', 10), wrap((req) => {
  const b = req.body || {};
  const cleanup = () => (req.files || []).forEach((f) => fs.rm(f.path, () => {}));
  try {
    if (!(can(req.user, 'write') || can(req.user, 'config') || can(req.user, 'write_invoice'))) throw new HttpError(403, 'Your role cannot add files');
    if (!ENTITIES.has(b.entity)) throw new HttpError(400, 'Bad entity');
    if (!req.files?.length) throw new HttpError(400, 'Choose a file to upload');
    const eid = int(b.entity_id);
    const ids = [];
    for (const f of req.files) {
      const name = Buffer.from(f.originalname, 'latin1').toString('utf8').replace(/[\\/\0]/g, '_').slice(0, 200);
      const r = q.run('INSERT INTO files(entity,entity_id,name,category,mime,size,stored,uploaded_by) VALUES(?,?,?,?,?,?,?,?)', b.entity, eid, name, (b.category || 'General').slice(0, 60), f.mimetype, f.size, f.filename, req.user.username);
      ids.push(Number(r.lastInsertRowid));
      audit(req.user, 'upload', b.entity, eid, name, ip(req));
    }
    return { ids };
  } catch (e) { cleanup(); throw e; }
}));
app.put('/api/files/:id', wrap((req) => {
  need(req.user, 'write');
  const f = D.must(q.get('SELECT * FROM files WHERE id=?', idp(req)), 'File');
  const b = body(req);
  if (b.lock !== undefined) {
    if (b.lock && f.locked_by) throw new HttpError(400, `Already checked out by ${f.locked_by}`);
    if (!b.lock && f.locked_by && f.locked_by !== req.user.username && req.user.role !== 'admin') throw new HttpError(403, `Checked out by ${f.locked_by}`);
    q.run('UPDATE files SET locked_by=? WHERE id=?', b.lock ? req.user.username : null, f.id);
  }
  if (b.category !== undefined) { if (f.locked_by && f.locked_by !== req.user.username) throw new HttpError(403, 'File is checked out'); q.run('UPDATE files SET category=? WHERE id=?', String(b.category).slice(0, 60), f.id); }
  return { ok: true };
}));
app.delete('/api/files/:id', wrap((req) => {
  need(req.user, 'delete');
  const f = D.must(q.get('SELECT * FROM files WHERE id=?', idp(req)), 'File');
  if (f.locked_by && f.locked_by !== req.user.username && req.user.role !== 'admin') throw new HttpError(403, `Checked out by ${f.locked_by}`);
  q.run('DELETE FROM files WHERE id=?', f.id);
  fs.rm(path.join(UP, f.stored), () => {});
  audit(req.user, 'delete-file', f.entity, f.entity_id, f.name, ip(req));
  return { ok: true };
}));
app.get('/files/:id', (req, res, next) => {
  try {
    const f = q.get('SELECT * FROM files WHERE id=?', int(req.params.id));
    if (!f) throw new HttpError(404, 'File not found');
    const p = path.join(UP, f.stored);
    if (!fs.existsSync(p)) throw new HttpError(404, 'File missing on disk');
    let magicOk = false;
    try { const fd = fs.openSync(p, 'r'); const hb = Buffer.alloc(12); fs.readSync(fd, hb, 0, 12, 0); fs.closeSync(fd); const t = f.mime || ''; magicOk = t === 'application/pdf' ? hb.subarray(0, 4).toString() === '%PDF' : /png/.test(t) ? hb[0] === 0x89 && hb.subarray(1, 4).toString() === 'PNG' : /jpe?g/.test(t) ? hb[0] === 0xff && hb[1] === 0xd8 : /gif/.test(t) ? hb.subarray(0, 3).toString() === 'GIF' : /webp/.test(t) ? hb.subarray(8, 12).toString() === 'WEBP' : false; } catch (_) {}
    const inline = magicOk && /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/.test(f.mime || '') && req.query.download !== '1';
    if (!(inline && /pdf/.test(f.mime || ''))) res.set('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
    res.set('Content-Type', inline ? f.mime : 'application/octet-stream');
    res.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    res.sendFile(p);
  } catch (e) { next(e); }
});

// ---------- print views ----------
app.get('/print/:kind/:id', (req, res, next) => {
  try { res.type('html').send(P.render(req.params.kind, int(req.params.id), req)); } catch (e) { next(e); }
});

// ---------- errors ----------
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json(req.path.startsWith('/api') || req.xhr ? { error: err.message } : { error: err.message });
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 60 MB' : err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request' });
  OBS.errorHandler(err, req, res);
});

const PORT = Number(process.env.PORT) || 4300;
const HOST = process.env.ALPHA_HOST || '0.0.0.0';
if (require.main === module) {
  const server = app.listen(PORT, HOST, () => console.log(`Alpha running on http://${HOST}:${PORT}`));
  OBS.shutdown(server);
  if (!q.get('SELECT 1 FROM users LIMIT 1')) {
    // first start: build the data AFTER the port is open, so slow hosts pass their health checks meanwhile
    // empty database: admin password given -> create the administrator; otherwise load the demo data unless this is explicitly
    // production (NODE_ENV=production without ALPHA_SEED_DEMO=1), where an empty system must be set up deliberately.
    // Render (RENDER is set on every Render service) is treated as a demo host: its free disk is wiped on every restart.
    const demo = process.env.ALPHA_SEED_DEMO === '1' || (!process.env.ALPHA_ADMIN_PASSWORD && (process.env.NODE_ENV !== 'production' || !!process.env.RENDER));
    const script = process.env.ALPHA_ADMIN_PASSWORD && process.env.ALPHA_SEED_DEMO !== '1' ? ['create-admin.js'] : demo ? ['seed.js', '--reset'] : null;
    if (!script) console.log('No users found: run "npm run seed" (demo data) or server/create-admin.js first.');
    else {
      global.__alphaFirstStart = true;
      console.log(`First start: ${script[0] === 'seed.js' ? 'loading the demo data' : 'creating the administrator'}...`);
      const p = require('child_process').spawn(process.execPath, [path.join(__dirname, script[0]), ...script.slice(1)], { stdio: 'inherit' });
      p.on('exit', (code) => { global.__alphaFirstStart = false; console.log(code ? `First start failed (exit ${code}) - it will be retried at the next start` : 'First start finished - you can sign in now.'); });
    }
  }
}
module.exports = app;
