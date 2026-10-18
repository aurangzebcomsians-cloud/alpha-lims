'use strict';
// Small declarative CRUD factory for simple register-style modules.
const { q, audit, number } = require('./db');
const { HttpError, need } = require('./auth');
const D = require('./domain');

const { bad, must, insertRow, updateRow } = D;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function clean(fields, data, existing) {
  const row = {};
  for (const [k, f] of Object.entries(fields)) {
    if (!(k in data)) continue;
    let v = data[k];
    if (v === '' || v === undefined) v = null;
    const label = f.label || k;
    if (v === null) { if (f.required && !existing) throw bad(`${label} is required`); if (f.required && existing) throw bad(`${label} is required`); row[k] = null; continue; }
    switch (f.type) {
      case 'number': v = Number(v); if (!Number.isFinite(v)) throw bad(`${label} must be a number`); if (f.min != null && v < f.min) throw bad(`${label} must be at least ${f.min}`); if (f.max != null && v > f.max) throw bad(`${label} must be at most ${f.max}`); break;
      case 'int': v = Number(v); if (!Number.isInteger(v)) throw bad(`${label} must be a whole number`); break;
      case 'date': v = String(v).slice(0, 10); if (!ISO.test(v) || Number.isNaN(Date.parse(v))) throw bad(`${label} must be a valid date`); break;
      case 'bool': v = v ? 1 : 0; break;
      case 'enum': if (!f.options.includes(v)) throw bad(`${label}: choose one of ${f.options.join(', ')}`); break;
      case 'email': v = String(v).trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw bad(`${label} is not a valid email address`); break;
      case 'ref': v = Number(v); if (!q.get(`SELECT 1 FROM ${f.ref} WHERE id=?`, v)) throw bad(`${label}: the selected record does not exist`); break;
      default: v = String(v).trim(); if (f.max && v.length > f.max) throw bad(`${label} is too long`);
    }
    row[k] = v;
  }
  if (!existing) for (const [k, f] of Object.entries(fields)) if (f.required && (row[k] === undefined || row[k] === null) && f.default === undefined) throw bad(`${f.label || k} is required`);
  return row;
}

function crud(app, { wrap, int }, cfg) {
  const { path, table, entity = table, fields, writeCap = 'write', deleteCap = 'delete', list, one, code, before, after, noDelete } = cfg;
  const get = (p, fn) => app.get(p, wrap((req) => fn(req)));
  get(path, (req) => (list ? list(req) : q.all(`SELECT * FROM ${table} ORDER BY id DESC`)));
  get(`${path}/:id`, (req) => D.must(one ? one(int(req.params.id)) : q.get(`SELECT * FROM ${table} WHERE id=?`, int(req.params.id)), entity));
  app.post(path, wrap((req) => {
    need(req.user, writeCap);
    const row = clean(fields, req.body || {}, null);
    for (const [k, f] of Object.entries(fields)) if (row[k] === undefined && f.default !== undefined) row[k] = f.default;
    if (code) row[code.col || 'code'] = code.make(row, req.user);
    if (cfg.stamp) Object.assign(row, cfg.stamp(req.user));
    if (before) before(row, null, req.user);
    const id = insertRow(table, row);
    if (after) after(id, row, null, req.user);
    audit(req.user, 'create', entity, id, row.name || row.title || row.code || '');
    return { id, code: row[code?.col || 'code'] };
  }));
  app.put(`${path}/:id`, wrap((req) => {
    need(req.user, writeCap);
    const id = int(req.params.id);
    const ex = must(q.get(`SELECT * FROM ${table} WHERE id=?`, id), entity);
    const row = clean(fields, req.body || {}, ex);
    if (before) before(row, ex, req.user);
    updateRow(table, id, row);
    if (after) after(id, row, ex, req.user);
    audit(req.user, 'update', entity, id, ex.name || ex.title || ex.code || '');
    return { ok: true };
  }));
  if (!noDelete) app.delete(`${path}/:id`, wrap((req) => {
    need(req.user, deleteCap);
    const id = int(req.params.id);
    const ex = must(q.get(`SELECT * FROM ${table} WHERE id=?`, id), entity);
    if (cfg.canDelete) cfg.canDelete(ex);
    q.run(`DELETE FROM ${table} WHERE id=?`, id);
    q.run('DELETE FROM files WHERE entity=? AND entity_id=?', entity, id);
    audit(req.user, 'delete', entity, id, ex.name || ex.title || ex.code || '');
    return { ok: true };
  }));
}
module.exports = { crud, clean };
