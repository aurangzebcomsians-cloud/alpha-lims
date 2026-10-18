'use strict';
// Area B (quotations & confirmations): quote document file, approval activity log, published contacts, default texts,
// composite read endpoints. Loaded lazily by domain.js (must not require domain.js at load time).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { q, audit, getSetting, setSetting, DATA_DIR } = require('./db');
const { HttpError, need, can } = require('./auth');

const QUOTE_EXTRA = ['legacy_no', 'legacy_date', 'to_address', 'attn_to', 'attn_pos', 'use_alt_form', 'add_remarks', 'scope', 'site_clearance', 'accessibility', 'requires_noc', 'start_of_work',
  'expected_start', 'expected_completion', 'work_schedule', 'header_tpl', 'header_text', 'footer_tpl', 'footer_text', 'inquiry_source', 'expected_value', 'win_probability', 'competitors',
  'lost_reason', 'decision_date', 'market_outcome', 'market_notes', 'project_details'];
const MARKET = ['inquiry_source', 'expected_value', 'win_probability', 'competitors', 'lost_reason', 'decision_date', 'market_outcome', 'market_notes'];
const QUOTE_BOOL = new Set(['use_alt_form', 'requires_noc']);
const CONF_EXTRA = ['conf_ref', 'ref_date', 'receipt_date', 'sample_desc', 'to_address', 'terms', 'currency', 'sales_tax', 'duration_days', 'use_exact', 'show_depth', 'show_methods', 'show_prices', 'project_details', 'attn_to', 'attn_pos', 'category_name', 'conf_source'];
const CONF_BOOL = new Set(['use_exact', 'show_depth', 'show_methods', 'show_prices']);
const LINE_BOOL = ['accounted', 'use_min', 'no_group'];

const DEFAULTS = {
  q_def_remarks: '',
  q_def_add_remarks: '',
  q_def_scope: 'Geophysical investigation as listed in the table above, including mobilization, data acquisition, processing, interpretation and a factual report.',
  q_def_site_clearance: '- Mobilization: 4-5 weeks upon receipt of confirmation.\n- Site clearance, access routes and the location of underground utilities are the responsibility of the client.',
  q_def_accessibility: 'The above prices do not include sales taxes, which are equivalent to 15% of the total amount; sales taxes shall be paid by the client. The above prices are based on the assumption that all survey locations are accessible by vehicle and free of obstructions.',
  q_def_start_of_work: 'Within a few days after the notice to proceed / purchase order is received.',
  q_def_work_schedule: 'To be agreed.',
  q_intro: 'Dear Sir,\n\n{company} is pleased to submit this financial offer for performing the {discipline} for this proposed project. Our net fees for the required activities are indicated in the following table:',
  q_closing: 'In the event that additional information or clarifications are required, please contact our office. Thank you for your confidence in {company}; we look forward to working with you.',
};
const DEFAULT_HEADERS = [{ name: 'Standard letterhead', text: '' }, { name: 'Confidential proposal', text: 'CONFIDENTIAL - prepared exclusively for the addressee.' }];
const DEFAULT_FOOTERS = [{ name: 'Standard footer', text: 'This proposal is valid for the period stated above. Prices are in the currency stated and exclude VAT unless indicated.' }, { name: 'No footer', text: '' }];
const INQUIRY_SOURCES = ['Existing customer', 'Repeat project', 'Tender / RFQ portal', 'Referral', 'Website', 'Marketing campaign', 'Cold call / visit', 'Consultant recommendation'];
const LOST_REASONS = ['Price too high', 'Competitor selected', 'Project cancelled / postponed', 'Scope changed', 'No response from client', 'Client did the work in-house', 'Other'];

const readJson = (k, d) => { try { return JSON.parse(getSetting(k, '')) || d; } catch (_) { return d; } };
const defaults = () => ({ ...Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, getSetting(k, v)])), default_conditions: getSetting('default_conditions', ''), headers: readJson('q_header_tpls', DEFAULT_HEADERS), footers: readJson('q_footer_tpls', DEFAULT_FOOTERS) });

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const bool = (v) => (v ? 1 : 0);
const nowTs = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const categoryRow = (name) => q.get('SELECT * FROM quote_categories WHERE name=?', name ?? null) || q.get('SELECT * FROM quote_categories ORDER BY sort LIMIT 1') || { name: 'Proposal for Geophysical', abbr: 'ALP-Q', conf_abbr: 'ALP-CF', department: 'Geophysical' };

// coerce booleans / blanks in a header patch so it can be bound to SQLite
function cleanQuoteExtras(h) {
  for (const k of QUOTE_EXTRA) {
    if (!(k in h)) continue;
    if (QUOTE_BOOL.has(k)) h[k] = bool(h[k]);
    else if (h[k] === '' || h[k] === undefined) h[k] = null;
    else if (['expected_value', 'win_probability'].includes(k) && h[k] != null) h[k] = num(h[k]);
  }
  if (h.win_probability != null && (h.win_probability < 0 || h.win_probability > 100)) throw new HttpError(400, 'Win probability must be between 0 and 100');
  if (h.expected_start && h.expected_completion && h.expected_completion < h.expected_start) throw new HttpError(400, 'Expected completion cannot be before the expected start');
  return h;
}
function cleanConfExtras(h) {
  for (const k of CONF_EXTRA) {
    if (!(k in h)) continue;
    if (CONF_BOOL.has(k)) h[k] = bool(h[k]);
    else if (h[k] === '' || h[k] === undefined) h[k] = null;
    else if (['sales_tax', 'duration_days'].includes(k) && h[k] != null) h[k] = num(h[k]);
  }
  return h;
}
// extra per-line columns (shared by quote lines and confirmation lines)
function lineExtras(l, s) {
  const n = (v) => (v === '' || v == null ? null : num(v));
  return {
    accreditation: l.accreditation ?? (s && s.accredited ? 'Accredited' : null), borehole_depth: l.borehole_depth ?? null, location: l.location ?? (s ? s.location : null) ?? null,
    test_limits: l.test_limits ?? 'N/A', accounted: l.accounted == null ? 1 : bool(l.accounted), use_min: bool(l.use_min), min_unit_price: n(l.min_unit_price), min_quantity: n(l.min_quantity),
    no_group: bool(l.no_group), service_code: l.service_code ?? (s ? s.code : null) ?? null,
  };
}

function logAct(entity, id, action, user, comment) {
  q.run('INSERT INTO quote_activity(entity, entity_id, action, actor, comment) VALUES(?,?,?,?,?)', entity, id, action, user ? user.username : 'system', comment ? String(comment).slice(0, 2000) : null);
}

// ---------- contact info auto-fill ----------
function contactInfo(contactId, projectId) {
  const k = contactId ? q.get('SELECT * FROM contacts WHERE id=?', contactId) : null;
  const p = projectId ? q.get('SELECT p.*, c.name cname, c.city, c.country, c.discount cdiscount, c.terms cterms FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', projectId) : null;
  return { attn_to: k ? [k.title, k.name].filter(Boolean).join(' ') : null, attn_pos: k ? k.job_title || null : null, to_address: toBlock(p, k), customer_discount: p ? p.cdiscount || 0 : null, customer_terms: p ? p.cterms || null : null };
}
function toBlock(p, k) {
  if (!p) return k && k.email ? 'E-mail: ' + k.email : null;
  const loc = [p.city, p.country].filter(Boolean).join('/');
  return [p.cname, loc, k && k.email ? 'E-mail: ' + k.email : ''].filter(Boolean).join('\n') || null;
}

// ---------- published contacts ----------
function savePublished(user, qid, list) {
  if (!Array.isArray(list)) return;
  q.run('DELETE FROM quote_contacts WHERE quotation_id=?', qid);
  for (const c of list) {
    let name = c.name, email = c.email, mobile = c.mobile;
    if (c.contact_id) { const k = q.get('SELECT * FROM contacts WHERE id=?', c.contact_id); if (k) { name = name || k.name; email = email || k.email; mobile = mobile || k.mobile; } }
    if (!name) continue;
    q.run('INSERT INTO quote_contacts(quotation_id, contact_id, name, email, mobile, role, publish, created_by) VALUES(?,?,?,?,?,?,?,?)', qid, c.contact_id || null, String(name).trim(), email || null, mobile || null, c.role || null, c.publish === 0 || c.publish === false ? 0 : 1, user.username);
  }
}
const copyPublished = (fromId, toId, user) => { for (const c of q.all('SELECT * FROM quote_contacts WHERE quotation_id=?', fromId)) q.run('INSERT INTO quote_contacts(quotation_id, contact_id, name, email, mobile, role, publish, created_by) VALUES(?,?,?,?,?,?,?,?)', toId, c.contact_id, c.name, c.email, c.mobile, c.role, c.publish, user.username); };

// ---------- quote document (generated at submission; kept in the file manager) ----------
const UP = () => path.join(DATA_DIR, 'uploads');
function removeDocument(qid) {
  const qt = q.get('SELECT quote_file_id FROM quotations WHERE id=?', qid);
  if (qt && qt.quote_file_id) {
    const f = q.get('SELECT * FROM files WHERE id=?', qt.quote_file_id);
    if (f) { q.run('DELETE FROM files WHERE id=?', f.id); fs.rm(path.join(UP(), f.stored), () => {}); }
  }
  q.run("UPDATE quotations SET quote_file=NULL, quote_file_id=NULL, file_status='Not created' WHERE id=?", qid);
}
function createDocument(user, qid, approved = false) {
  const qt = q.get('SELECT * FROM quotations WHERE id=?', qid);
  const html = require('./print').render('quotation', qid, { protocol: 'http', get: () => 'localhost' });
  removeDocument(qid);
  fs.mkdirSync(UP(), { recursive: true });
  const stored = crypto.randomBytes(16).toString('hex');
  const buf = Buffer.from(html, 'utf8');
  fs.writeFileSync(path.join(UP(), stored), buf);
  const name = `${approved ? 'Approved-' : ''}${qt.number} Rev.${qt.rev}.html`;
  const r = q.run('INSERT INTO files(entity, entity_id, name, category, mime, size, stored, uploaded_by) VALUES(?,?,?,?,?,?,?,?)', 'quotation', qid, name, 'General', 'text/html', buf.length, stored, user ? user.username : 'system');
  q.run("UPDATE quotations SET quote_file=?, quote_file_id=?, file_status=? WHERE id=?", name, Number(r.lastInsertRowid), approved ? 'APPROVED DOCUMENT' : 'DOCUMENT CREATED', qid);
}
function purgeQuote(qid) {
  removeDocument(qid);
  q.run("DELETE FROM quote_activity WHERE entity='quotation' AND entity_id=?", qid);
  q.run('DELETE FROM quote_contacts WHERE quotation_id=?', qid);
}

// ---------- composite reads ----------
const QFULL = `SELECT x.*, p.name project_name, p.code project_code, p.customer_ref project_no, p.department project_department, p.customer_id, c.name customer_name, c.arabic_name customer_arabic,
  e.first_name || ' ' || e.last_name signed_by_name, e.title signed_by_title, k.name contact_name, k.job_title contact_title, k.mobile contact_mobile, k.email contact_email
  FROM quotations x JOIN projects p ON p.id=x.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN employees e ON e.id=x.signed_by LEFT JOIN contacts k ON k.id=x.contact_id`;
function fullQuote(id) {
  const x = q.get(`${QFULL} WHERE x.id=?`, id);
  if (!x) throw new HttpError(404, 'Quotation not found');
  const confs = q.all('SELECT cf.id, cf.number, cf.status, cf.conf_date, cf.conf_ref, cf.ref_date, cf.po_number, cf.terms, cf.total, cf.created_by FROM confirmations cf WHERE cf.quotation_id=? ORDER BY cf.id', id);
  const last = confs[confs.length - 1];
  return {
    ...x,
    lines: q.all('SELECT * FROM quotation_lines WHERE quotation_id=? ORDER BY sort, id', id),
    activity: q.all("SELECT * FROM quote_activity WHERE entity='quotation' AND entity_id=? ORDER BY id", id),
    published: q.all('SELECT * FROM quote_contacts WHERE quotation_id=? ORDER BY id', id),
    confirmations: confs, last_conf_no: last ? last.number : null, last_conf_date: last ? last.conf_date : null,
    confirmed: q.all('SELECT cl.quotation_line_id, SUM(COALESCE(cl.quantity,0)) qty FROM confirmation_lines cl JOIN confirmations c ON c.id=cl.confirmation_id WHERE c.quotation_id=? GROUP BY cl.quotation_line_id', id),
    revisions: q.all('SELECT id, rev, status, total, created_at FROM quotations WHERE number=? ORDER BY rev', x.number),
    file_count: q.get("SELECT COUNT(*) c FROM files WHERE entity='quotation' AND entity_id=?", id).c,
  };
}
function fullConfirmation(id) {
  const c = q.get(`SELECT cf.*, p.name project_name, p.code project_code, p.customer_ref project_no, p.customer_id, cu.name customer_name, x.number quote_number, x.rev quote_rev, x.quote_date quote_date, x.total quote_total, x.category quote_category,
    k.name contact_name, k.mobile contact_mobile, k.email contact_email
    FROM confirmations cf JOIN projects p ON p.id=cf.project_id JOIN customers cu ON cu.id=p.customer_id LEFT JOIN quotations x ON x.id=cf.quotation_id LEFT JOIN contacts k ON k.id=cf.contact_id WHERE cf.id=?`, id);
  if (!c) throw new HttpError(404, 'Confirmation not found');
  const lines = q.all('SELECT l.*, (SELECT COALESCE(SUM(oi.quantity),0) FROM order_items oi WHERE oi.confirmation_line_id=l.id) registered FROM confirmation_lines l WHERE confirmation_id=? ORDER BY l.sort, l.id', id);
  return {
    ...c, lines: lines.map((l) => ({ ...l, remaining: l.open_qty || l.quantity == null ? null : Math.round((l.quantity - l.registered) * 100) / 100 })),
    activity: q.all("SELECT * FROM quote_activity WHERE entity='confirmation' AND entity_id=? ORDER BY id", id),
    files: q.all("SELECT id, name, category, size, uploaded_by, uploaded_at FROM files WHERE entity='confirmation' AND entity_id=? ORDER BY id", id),
    orders_use: q.get('SELECT COUNT(*) n FROM order_items oi JOIN confirmation_lines cl ON cl.id=oi.confirmation_line_id WHERE cl.confirmation_id=?', id).n,
  };
}

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap(fn));
  get('/api/x/quote-meta', () => ({
    categories: q.all('SELECT name, abbr, conf_abbr, department FROM quote_categories WHERE active=1 ORDER BY sort, id'), defaults: defaults(), inquiry_sources: INQUIRY_SOURCES, lost_reasons: LOST_REASONS,
    conf_sources: ['Confirmed Quote', 'Contract', 'Authorization'], outcomes: ['Open', 'Won', 'Lost', 'Withdrawn'],
  }));
  app.put('/api/x/quote-defaults', wrap((req) => {
    need(req.user, 'config');
    const b = req.body || {};
    for (const k of Object.keys(DEFAULTS)) if (k in b) setSetting(k, String(b[k] ?? '').slice(0, 4000));
    if ('default_conditions' in b) setSetting('default_conditions', String(b.default_conditions ?? '').slice(0, 4000));
    for (const [k, key] of [['headers', 'q_header_tpls'], ['footers', 'q_footer_tpls']]) if (Array.isArray(b[k])) setSetting(key, JSON.stringify(b[k].filter((t) => t && t.name).map((t) => ({ name: String(t.name).slice(0, 80), text: String(t.text || '').slice(0, 1000) }))));
    audit(req.user, 'update', 'settings', '', 'quotation default texts');
    return defaults();
  }));
  get('/api/x/services-picker', () => q.all('SELECT id, code, short_name, description, service_group, type, unit, price, method, location, active, accredited FROM services ORDER BY service_group, description').map((s) => ({ ...s, accredited: s.accredited || 0 })));
  get('/api/x/contact-info', (req) => contactInfo(req.query.contact_id ? int(req.query.contact_id) : null, req.query.project_id ? int(req.query.project_id) : null));
  get('/api/x/quotations/:id/full', (req) => fullQuote(int(req.params.id)));
  // market data (inquiry source, outcome, competitors...) can be kept up to date after the quotation is locked
  app.put('/api/x/quotations/:id/market', wrap((req) => {
    need(req.user, 'write');
    const id = int(req.params.id);
    if (!q.get('SELECT 1 FROM quotations WHERE id=?', id)) throw new HttpError(404, 'Quotation not found');
    const h = {};
    for (const k of MARKET) if (k in (req.body || {})) h[k] = req.body[k];
    cleanQuoteExtras(h);
    if (h.market_outcome && !['Open', 'Won', 'Lost', 'Withdrawn'].includes(h.market_outcome)) throw new HttpError(400, 'Unknown outcome');
    const keys = Object.keys(h);
    if (keys.length) q.run(`UPDATE quotations SET ${keys.map((k) => k + '=?').join(', ')}, updated_by=?, updated_at=? WHERE id=?`, ...keys.map((k) => h[k]), req.user.username, nowTs(), id);
    audit(req.user, 'update', 'quotation', id, 'market data');
    return { ok: true };
  }));
  get('/api/x/quote-market', (req) => {
    const where = ["x.is_latest=1", "x.status<>'draft'"], args = [];
    if (req.query.from) { where.push('x.quote_date>=?'); args.push(req.query.from); }
    if (req.query.to) { where.push('x.quote_date<=?'); args.push(req.query.to); }
    const rows = q.all(`SELECT x.id, x.status, x.market_outcome, x.inquiry_source, x.subtotal, x.total, x.expected_value, x.win_probability, x.competitors, x.lost_reason, p.project_type FROM quotations x JOIN projects p ON p.id=x.project_id WHERE ${where.join(' AND ')}`, ...args);
    const outcome = (r) => (['confirmed', 'part_confirmed'].includes(r.status) ? 'Won' : r.market_outcome || 'Open');
    const agg = (keyFn, list = rows) => {
      const m = new Map();
      for (const r of list) { const k = keyFn(r) || 'Not recorded'; const a = m.get(k) || { label: k, n: 0, value: 0, won: 0, lost: 0, won_value: 0 }; const o = outcome(r); a.n++; a.value += r.subtotal || 0; if (o === 'Won') { a.won++; a.won_value += r.subtotal || 0; } if (o === 'Lost') a.lost++; m.set(k, a); }
      return [...m.values()].map((a) => ({ ...a, value: Math.round(a.value), won_value: Math.round(a.won_value), win_rate: a.won + a.lost ? Math.round(100 * a.won / (a.won + a.lost)) : null })).sort((a, b) => b.value - a.value);
    };
    const comp = new Map();
    for (const r of rows) for (const c of String(r.competitors || '').split(',').map((x) => x.trim()).filter(Boolean)) { const a = comp.get(c) || { label: c, n: 0, lost_to: 0 }; a.n++; if (outcome(r) === 'Lost') a.lost_to++; comp.set(c, a); }
    const open = rows.filter((r) => outcome(r) === 'Open');
    return {
      total: rows.length, value: Math.round(rows.reduce((s, r) => s + (r.subtotal || 0), 0)), bySource: agg((r) => r.inquiry_source), byType: agg((r) => r.project_type), byOutcome: agg(outcome),
      lostReasons: agg((r) => r.lost_reason, rows.filter((r) => outcome(r) === 'Lost')),
      competitors: [...comp.values()].sort((a, b) => b.n - a.n).slice(0, 10),
      pipeline: { open: open.length, value: Math.round(open.reduce((s, r) => s + (r.expected_value ?? r.subtotal ?? 0), 0)), weighted: Math.round(open.reduce((s, r) => s + (r.expected_value ?? r.subtotal ?? 0) * (r.win_probability ?? 0) / 100, 0)) },
    };
  });
  get('/api/x/confirmations/:id/full', (req) => fullConfirmation(int(req.params.id)));
  app.get('/api/x/quotations/:id/document', (req, res, next) => {
    try {
      const x = q.get('SELECT quote_file_id FROM quotations WHERE id=?', int(req.params.id));
      const f = x && x.quote_file_id ? q.get('SELECT * FROM files WHERE id=?', x.quote_file_id) : null;
      if (!f) throw new HttpError(404, 'No document has been created for this quotation yet');
      res.type('html').sendFile(path.join(UP(), f.stored));
    } catch (e) { next(e); }
  });
}

module.exports = {
  mount, QUOTE_EXTRA, CONF_EXTRA, DEFAULTS, defaults, categoryRow, cleanQuoteExtras, cleanConfExtras, lineExtras, logAct, contactInfo, savePublished, copyPublished,
  createDocument, removeDocument, purgeQuote, fullQuote, fullConfirmation, LINE_BOOL, nowTs, can,
};
