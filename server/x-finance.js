'use strict';
// Finance & deliveries (area C2): richer invoice / delivery APIs, ERP stub, send log, delivery receipt PDF + Code 39 barcode.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { q, tx, audit, getSetting, DATA_DIR } = require('./db');
const A = require('./auth');
const D = require('./domain');
const { HttpError, need, can } = A;

const bad = (m) => new HttpError(400, m);
const round2 = D.round2;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VAT_TYPES = ['Local', 'Export', 'Exempt'];
const VAT_PROFILES = [{ value: 'Standard (15%)', rate: 15 }, { value: 'Zero rated (0%)', rate: 0 }, { value: 'Exempt (0%)', rate: 0 }];
const ANALYTIC_TAGS = ['General', 'Geophysical - field survey', 'Geophysical - data processing', 'Consulting & reporting', 'Equipment rental', 'Subcontract'];
const DELIVERY_METHODS = ['By hand', 'Courier', 'Email', 'WhatsApp', 'Client portal'];
const SEND_CHANNELS = ['Email', 'WhatsApp', 'Client portal', 'By hand', 'Courier'];

// ---------- validation helpers used by domain.js ----------
const departments = () => q.all('SELECT abbr, name FROM invoice_departments WHERE active=1 ORDER BY sort, id');
function departmentFor(x) {
  if (x == null || x === '') return null;
  const s = String(x).trim().toLowerCase();
  const d = q.all('SELECT * FROM invoice_departments WHERE active=1').find((r) => r.abbr.toLowerCase() === s || r.name.toLowerCase() === s);
  if (!d) throw bad('Unknown department');
  return d;
}
const TEXT = { custom_ref: 120, invoice_period: 80, analytic_tag: 80, to_recipients: 1000, attn_to: 120, attn_pos: 120, dp_description: 300, vat_profile: 60, customer_po: 120, contract_no: 120, batch_no: 60, bank_details: 1500, payment_instructions: 2000, internal_notes: 2000 };
const DATES = ['proforma_date', 'delivery_date', 'dp_doc_date', 'dp_post_date', 'dp_value_date'];
function invoiceExtras(data, isUpdate) {
  const o = {};
  for (const [k, max] of Object.entries(TEXT)) if (k in data) { const v = data[k] == null ? '' : String(data[k]).trim(); o[k] = v ? v.slice(0, max) : null; }
  for (const k of DATES) if (k in data) { const v = data[k]; if (v && !DATE_RE.test(v)) throw bad(`${k.replace(/_/g, ' ')} is not a valid date`); o[k] = v || null; }
  for (const k of ['monthly_invoice', 'advance']) if (k in data) o[k] = data[k] ? 1 : 0;
  for (const [k, hi] of [['dp_percent', 100], ['retention_pct', 100], ['dp_value', 1e12]]) if (k in data) {
    const v = data[k] === '' || data[k] == null ? 0 : Number(data[k]);
    if (!Number.isFinite(v) || v < 0 || v > hi) throw bad(`${k === 'dp_value' ? 'Down payment value' : k === 'dp_percent' ? 'Down payment percent' : 'Retention'} must be between 0 and ${hi === 100 ? '100' : 'a valid amount'}`);
    o[k] = v;
  }
  if ('vat_type' in data) { const v = data.vat_type || 'Local'; if (!VAT_TYPES.includes(v)) throw bad('Unknown VAT type'); o.vat_type = v; }
  if ('currency' in data) { const v = String(data.currency || 'SAR').trim().toUpperCase(); if (!/^[A-Z]{3}$/.test(v)) throw bad('Currency must be a 3-letter code'); o.currency = v; }
  if ('acct_mgr' in data) {
    if (data.acct_mgr == null || data.acct_mgr === '') o.acct_mgr = null;
    else { if (!q.get('SELECT 1 x FROM employees WHERE id=?', Number(data.acct_mgr))) throw bad('Unknown account manager'); o.acct_mgr = Number(data.acct_mgr); }
  }
  if ('advance' in o && !o.advance) Object.assign(o, { dp_doc_date: null, dp_post_date: null, dp_value_date: null, dp_percent: 0, dp_description: null, dp_value: 0 });
  if (o.advance && ('dp_percent' in o || 'dp_value' in o) && !(o.dp_percent > 0) && !(o.dp_value > 0)) throw bad('Enter the down payment percent or value');
  return o;
}
function deliveryExtras(data) {
  const o = {};
  if ('method' in data && data.method) o.method = String(data.method).slice(0, 40);
  for (const [k, max] of [['tracking_ref', 120], ['sent_to', 200], ['delivery_notes', 2000]]) if (k in data) { const v = data[k] == null ? '' : String(data[k]).trim(); o[k] = v ? v.slice(0, max) : null; }
  if ('signed_required' in data) o.signed_required = data.signed_required ? 1 : 0;
  if ('signed_due' in data) { if (data.signed_due && !DATE_RE.test(data.signed_due)) throw bad('Signed copy due date is not valid'); o.signed_due = data.signed_due || null; }
  return o;
}
function purgeFiles(entity, id) {
  for (const f of q.all('SELECT stored FROM files WHERE entity=? AND entity_id=?', entity, id)) fs.rm(path.join(DATA_DIR, 'uploads', f.stored), () => {});
  q.run('DELETE FROM files WHERE entity=? AND entity_id=?', entity, id);
  q.run('DELETE FROM doc_sends WHERE entity=? AND entity_id=?', entity, id);
}

// ---------- Code 39 barcode ----------
const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn',
  N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn', $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn' };
// returns [[isBar, units], ...] (narrow = 1 unit, wide = 3 units)
function code39Bars(text) {
  const s = '*' + String(text).toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '-') + '*';
  const out = [];
  [...s].forEach((ch, ci) => {
    [...C39[ch]].forEach((e, i) => out.push([i % 2 === 0, e === 'w' ? 3 : 1]));
    if (ci < s.length - 1) out.push([false, 1]);
  });
  return out;
}
function code39Svg(text, height = 44, unit = 1.5) {
  const bars = code39Bars(text);
  let x = 0, rects = '';
  for (const [bar, w] of bars) { if (bar) rects += `<rect x="${x.toFixed(2)}" y="0" width="${(w * unit).toFixed(2)}" height="${height}"/>`; x += w * unit; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x.toFixed(1)} ${height}" width="${x.toFixed(0)}" height="${height}" fill="#111" shape-rendering="crispEdges">${rects}</svg>`;
}
// ZATCA-style TLV QR payload (base64): seller, VAT no., timestamp, total with VAT, VAT amount
function zatcaTlv(seller, vat, ts, total, vatAmount) {
  const f = (tag, v) => { const b = Buffer.from(String(v), 'utf8'); return Buffer.concat([Buffer.from([tag, b.length]), b]); };
  return Buffer.concat([f(1, seller), f(2, vat || ''), f(3, ts), f(4, Number(total).toFixed(2)), f(5, Number(vatAmount).toFixed(2))]).toString('base64');
}

// ---------- delivery document data (print + PDF) ----------
const company = () => ({ name: getSetting('company_name', 'Alpha Geophysical Services'), address: getSetting('company_address', ''), phone: getSetting('company_phone', ''), email: getSetting('company_email', ''), vat: getSetting('company_vat', '') });
function deliveryDoc(id) {
  const d = q.get(`SELECT d.*, k.name contact, k.job_title contact_title, k.email contact_email, k.mobile contact_mobile, e.first_name || ' ' || e.last_name delivered_by_name,
      p.name pname, p.code pcode, COALESCE(p.pi_number, p.internal_ref, p.customer_ref) pnumber, p.location plocation, c.name cname, c.arabic_name carabic, c.address_block, c.city, c.country,
      COALESCE((SELECT full_name FROM users u WHERE u.username=d.created_by), d.created_by) prepared_by_name
    FROM deliveries d JOIN projects p ON p.id=d.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN contacts k ON k.id=d.contact_id LEFT JOIN employees e ON e.id=d.delivered_by WHERE d.id=?`, id);
  if (!d) throw new HttpError(404, 'Delivery not found');
  d.lines = q.all(`SELECT l.id, r.number, r.title, r.report_date, o.number order_number, COALESCE(i.description, r.title) description, i.report_no FROM delivery_lines l JOIN reports r ON r.id=l.report_id JOIN orders o ON o.id=r.order_id LEFT JOIN order_items i ON i.id=r.item_id WHERE l.delivery_id=? ORDER BY l.id`, id);
  d.address = [d.address_block, [d.city, d.country].filter(Boolean).join(', ')].filter(Boolean).join(' - ');
  return d;
}

// ---------- minimal PDF writer (A4, Helvetica) ----------
const pe = (t) => String(t ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
class Pg {
  constructor() { this.o = []; }
  text(x, top, s, size = 10, bold = false) { this.o.push(`BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(1)} ${(842 - top).toFixed(1)} Td (${pe(s)}) Tj ET`); }
  line(x1, t1, x2, t2, w = 0.6) { this.o.push(`${w} w ${x1.toFixed(1)} ${(842 - t1).toFixed(1)} m ${x2.toFixed(1)} ${(842 - t2).toFixed(1)} l S`); }
  rect(x, top, w, h, fill) { this.o.push(fill ? `${fill} rg ${x.toFixed(1)} ${(842 - top - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f 0 g` : `0.6 w ${x.toFixed(1)} ${(842 - top - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re S`); }
  barcode(x, top, text, h = 34, unit = 1.1) { let cx = x; this.o.push('0 g'); for (const [bar, w] of code39Bars(text)) { if (bar) this.o.push(`${cx.toFixed(2)} ${(842 - top - h).toFixed(2)} ${(w * unit).toFixed(2)} ${h} re f`); cx += w * unit; } return cx - x; }
}
function buildPdf(pages) {
  const objs = [];
  const n = pages.length;
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(' ')}] /Count ${n} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const content = p.o.join('\n');
    objs[5 + 2 * i] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${6 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`;
    objs[6 + 2 * i] = `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = Buffer.byteLength(out, 'latin1'); out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const x = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${off.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '...' : s; };
function receiptPdf(d) {
  const co = company();
  const pages = [];
  const newPage = (first) => {
    const p = new Pg();
    p.rect(0, 0, 595, 70, '0.10 0.15 0.25');
    p.o.push('1 g'); p.text(40, 34, co.name, 16, true); p.text(40, 50, [co.address, co.phone].filter(Boolean).join('  |  ') || 'Delivery receipt', 8.5);
    p.text(380, 34, 'DELIVERY RECEIPT', 15, true); p.text(380, 52, d.number, 11, true);
    p.o.push('0 g');
    if (!first) p.text(40, 92, `${d.number} - continued`, 9);
    pages.push(p); return p;
  };
  let p = newPage(true);
  const kv = (x, top, k, v, w = 250) => { p.text(x, top, k, 7.5); p.text(x, top + 12, clip(v || '-', Math.floor(w / 5.1)), 10, true); };
  kv(40, 96, 'DELIVERY #', d.number, 200); kv(300, 96, 'DELIVERY DATE', d.delivery_date, 240);
  kv(40, 128, 'DELIVERY FOR', d.cname, 240); kv(300, 128, 'PROJECT', d.pname, 240);
  kv(40, 160, 'ADDRESS', d.address, 240); kv(300, 160, 'PROJECT NUMBER', d.pnumber, 240);
  kv(40, 192, 'CONTACT PERSON', d.contact, 240); kv(300, 192, 'PROJECT LOCATION', d.plocation, 240);
  kv(40, 224, 'CONTACT TITLE', d.contact_title, 240); kv(300, 224, 'PREPARED BY', d.prepared_by_name, 240);
  const cols = [[40, '#'], [62, 'ORDER #'], [160, 'REPORT #'], [258, 'REPORT DATE'], [330, 'DESCRIPTION']];
  const head = (pg, top) => { pg.rect(40, top, 515, 18, '0.10 0.15 0.25'); pg.o.push('1 g'); cols.forEach(([x, t]) => pg.text(x + 3, top + 12.5, t, 8, true)); pg.o.push('0 g'); };
  let top = 262; head(p, top); top += 18;
  const rows = d.lines;
  const bottom = 800, signH = 240;
  const drawRow = (pg, t, l, idx) => {
    if (idx % 2) pg.rect(40, t, 515, 17, '0.96 0.97 0.99');
    pg.text(43, t + 12, String(idx + 1), 8.5); pg.text(65, t + 12, l.order_number, 8.5); pg.text(163, t + 12, l.number, 8.5); pg.text(261, t + 12, l.report_date || '-', 8.5); pg.text(333, t + 12, clip(l.description || l.title, 44), 8.5);
    pg.line(40, t + 17, 555, t + 17, 0.3);
  };
  if (!rows.length) { p.text(43, top + 12, 'No reports on this delivery', 9); top += 17; }
  let i = 0;
  while (i < rows.length) {
    const fitAll = Math.floor((bottom - signH - top) / 17);
    if (rows.length - i <= fitAll) { for (; i < rows.length; i++, top += 17) drawRow(p, top, rows[i], i); break; }
    const room = Math.floor((bottom - top) / 17);
    for (let k = 0; k < room && i < rows.length; k++, i++, top += 17) drawRow(p, top, rows[i], i);
    if (i < rows.length) { p = newPage(false); top = 100; head(p, top); top += 18; }
  }
  if (top > bottom - signH) { p = newPage(false); top = 100; }
  top += 18;
  p.text(40, top, 'The customer confirms receipt of the above report(s) in good condition.', 9);
  top += 22;
  p.rect(40, top, 250, 96); p.rect(305, top, 250, 96);
  p.text(48, top + 14, 'DELIVERED BY', 7.5); p.text(48, top + 28, clip(d.delivered_by_name || '', 40), 10, true); p.text(48, top + 44, 'DATE', 7.5); p.text(48, top + 56, d.delivery_date, 9);
  p.line(48, top + 80, 282, top + 80); p.text(150, top + 90, 'Delivered By Signature', 7);
  p.text(313, top + 14, 'RECEIVED BY', 7.5); p.text(313, top + 28, clip(d.received_by || '', 40), 10, true); p.text(313, top + 44, 'DATE', 7.5); p.text(313, top + 56, d.date_received || '', 9);
  p.line(313, top + 80, 547, top + 80); p.text(415, top + 90, 'Received By Signature', 7);
  top += 108;
  p.barcode(40, top, d.number, 30, 1.05);
  p.text(40, top + 42, d.number, 8);
  p.text(380, top + 42, `Generated by Alpha  ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, 7);
  return buildPdf(pages);
}
function createReceiptPdf(user, deliveryId) {
  const d = deliveryDoc(deliveryId);
  const buf = receiptPdf(d);
  const dir = path.join(DATA_DIR, 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  const stored = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(dir, stored), buf);
  const by = user ? user.username : 'system';
  let fid;
  tx(() => {
    if (d.receipt_file_id) {
      const old = q.get('SELECT stored FROM files WHERE id=?', d.receipt_file_id);
      if (old) { q.run('DELETE FROM files WHERE id=?', d.receipt_file_id); fs.rm(path.join(dir, old.stored), () => {}); }
    }
    fid = Number(q.run('INSERT INTO files(entity,entity_id,name,category,mime,size,stored,uploaded_by) VALUES(?,?,?,?,?,?,?,?)', 'delivery', deliveryId, `${d.number}.pdf`, 'Delivery receipt', 'application/pdf', buf.length, stored, by).lastInsertRowid);
    q.run("UPDATE deliveries SET receipt_file_id=?, receipt_created_at=datetime('now'), receipt_created_by=? WHERE id=?", fid, by, deliveryId);
  });
  return fid;
}

// ---------- API ----------
const dot = (st) => (st === 'approved' ? 'green' : 'orange');
function decorateInvoice(v) {
  const net = v.net_due == null ? v.total : v.net_due;
  return { ...v, dot: dot(v.status), type: v.tax_invoice ? 'Tax invoice' : v.advance ? 'Advance' : 'Bill of quantity', erp_status: v.erp_transferred_at ? 'transferred' : v.status === 'approved' ? 'pending' : 'n/a',
    remaining: Math.max(0, round2(net - (v.paid || 0))), dept_abbr: v.dept_abbr || '' };
}
const ISEL = `SELECT v.*, p.name project_name, p.code project_code, c.name customer_name, c.arabic_name customer_arabic, c.id customer_id, c.code customer_code, c.tax_no, c.has_identity, c.reg_no customer_cr, k.name contact_name, k.email contact_email, k.mobile contact_mobile, k.job_title contact_title,
  (SELECT e.first_name || ' ' || e.last_name FROM employees e WHERE e.id=v.acct_mgr) acct_mgr_name,
  (SELECT COUNT(*) FROM invoice_lines l WHERE l.invoice_id=v.id) line_count,
  COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) paid,
  ROUND(v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0), 2) balance,
  CASE WHEN v.status<>'approved' THEN 'n/a' WHEN v.total - COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) <= 0.005 THEN 'paid'
    WHEN v.due_date < date('now') THEN 'overdue' WHEN COALESCE((SELECT SUM(x.amount) FROM payments x WHERE x.invoice_id=v.id),0) > 0 THEN 'partial' ELSE 'unpaid' END pay_status
  FROM invoices v JOIN projects p ON p.id=v.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN contacts k ON k.id=v.contact_id`;
const dateRange = (col, from, to) => { const parts = [], args = []; if (from) { parts.push(`${col} >= ?`); args.push(from); } if (to) { parts.push(`${col} <= ?`); args.push(to + ' 23:59:59'); } return { sql: parts.length ? ' AND ' + parts.join(' AND ') : '', args }; };

function financials(v) {
  const net = v.net_due == null ? v.total : v.net_due;
  const rate = ['Export', 'Exempt'].includes(v.vat_type) ? 0 : v.vat_pct;
  return { total_lines: v.subtotal, discount_pct: v.discount_pct, discount_amount: v.discount_amount, total_after_discount: round2(v.subtotal - v.discount_amount), vat_rate: rate, tax_amount: v.tax_amount, grand_total: v.total,
    retention_pct: v.retention_pct || 0, retention_amount: v.retention_amount || 0, dp_amount: v.dp_amount || 0, net_due: net, paid: v.paid, remaining: Math.max(0, round2(net - v.paid)) };
}
function invoiceLines(id) {
  return q.all(`SELECT l.*, i.report_no, i.service_id, s.code service_code, o.number order_number, o.order_date, i.actual_end, r.report_date, r.id report_id, cf.number confirmation_no, qt.number quote_no,
      e.first_name || ' ' || e.last_name performed_by_name,
      (SELECT dd.number FROM delivery_lines dl JOIN deliveries dd ON dd.id=dl.delivery_id WHERE dl.report_id=r.id) delivery_no
    FROM invoice_lines l LEFT JOIN order_items i ON i.id=l.order_item_id LEFT JOIN orders o ON o.id=i.order_id LEFT JOIN services s ON s.id=i.service_id LEFT JOIN reports r ON r.item_id=i.id
    LEFT JOIN confirmation_lines cl ON cl.id=i.confirmation_line_id LEFT JOIN confirmations cf ON cf.id=cl.confirmation_id LEFT JOIN quotations qt ON qt.id=cf.quotation_id LEFT JOIN employees e ON e.id=i.performed_by
    WHERE l.invoice_id=? ORDER BY l.id`, id);
}

const DSEL = `SELECT d.*, d.created_by prepared_by, p.name project_name, p.code project_code, COALESCE(p.pi_number, p.internal_ref, p.customer_ref) project_number, p.location project_location, c.name customer_name, c.id customer_id, k.name contact_name, k.job_title contact_title, k.email contact_email, k.mobile contact_mobile,
  e.first_name || ' ' || e.last_name delivered_by_name,
  (SELECT COUNT(*) FROM delivery_lines l WHERE l.delivery_id=d.id) line_count,
  (SELECT COUNT(*) FROM files f WHERE f.entity='delivery' AND f.entity_id=d.id AND f.category='Signed copy') signed_files,
  (SELECT COUNT(*) FROM doc_sends s WHERE s.entity='delivery' AND s.entity_id=d.id) send_count
  FROM deliveries d JOIN projects p ON p.id=d.project_id JOIN customers c ON c.id=p.customer_id LEFT JOIN contacts k ON k.id=d.contact_id LEFT JOIN employees e ON e.id=d.delivered_by`;
function deliveryStage(d) {
  if (d.status === 'approved') return 'approved';
  if (!d.line_count) return 'incomplete';
  if (!d.pdf_created) return 'draft';
  return d.sent_at ? 'sent' : 'pdf';
}
const decorateDelivery = (d) => ({ ...d, dot: dot(d.status), stage: deliveryStage(d), incomplete: d.line_count ? 0 : 1 });

function mount(app, { wrap, int }) {
  const get = (p, fn) => app.get(p, wrap((req, res) => fn(req, res)));
  const body = (req) => req.body || {};
  const id_ = (req) => int(req.params.id);

  get('/api/finance/lookups', () => ({
    departments: departments(), analytic_tags: ANALYTIC_TAGS, vat_types: VAT_TYPES, vat_profiles: VAT_PROFILES, delivery_methods: DELIVERY_METHODS, send_channels: SEND_CHANNELS,
    currencies: (() => { const c = q.all("SELECT code FROM masters WHERE kind='currency' AND active=1 ORDER BY code").map((r) => r.code); return c.length ? c : ['SAR', 'USD', 'EUR', 'AED']; })(),
    bank_details: getSetting('bank_details', ''), erp_connected: false,
  }));

  // ----- invoices -----
  get('/api/invoices', (req) => {
    const r = dateRange('v.inv_date', req.query.from, req.query.to);
    return q.all(`${ISEL} WHERE 1=1${r.sql} ORDER BY v.id DESC`, ...r.args).map(decorateInvoice);
  });
  get('/api/invoices/:id', (req) => {
    const v = D.must(q.get(`${ISEL} WHERE v.id=?`, id_(req)), 'Invoice');
    const dv = decorateInvoice(v);
    return { ...dv, financials: financials(v), payments: q.all('SELECT * FROM payments WHERE invoice_id=? ORDER BY pay_date, id', v.id), lines: invoiceLines(v.id),
      sends: q.all('SELECT * FROM doc_sends WHERE entity=? AND entity_id=? ORDER BY id DESC', 'invoice', v.id), files: q.all("SELECT id,name,category,size,uploaded_by,uploaded_at FROM files WHERE entity='invoice' AND entity_id=? ORDER BY id DESC", v.id),
      customer: q.get('SELECT c.id, c.code, c.name, c.arabic_name, c.tax_no, c.reg_no, c.location, c.city, c.country, c.address_block, c.has_identity FROM projects p JOIN customers c ON c.id=p.customer_id WHERE p.id=?', v.project_id) };
  });
  get('/api/invoices/:id/candidates', (req) => {
    const inv = D.must(q.get('SELECT * FROM invoices WHERE id=?', id_(req)), 'Invoice');
    return q.all(`SELECT oi.*, o.number order_number, o.order_date, r.report_date, r.status report_status, s.code service_code, COALESCE(oi.actual_qty, oi.quantity) bill_qty,
        CASE WHEN oi.actual_end IS NULL THEN 0 ELSE 1 END completed, oi.invoiced accounted,
        (SELECT v.number FROM invoice_lines il JOIN invoices v ON v.id=il.invoice_id WHERE il.order_item_id=oi.id) accounted_in,
        e.first_name || ' ' || e.last_name performed_by_name
      FROM order_items oi JOIN orders o ON o.id=oi.order_id LEFT JOIN reports r ON r.item_id=oi.id LEFT JOIN services s ON s.id=oi.service_id LEFT JOIN employees e ON e.id=oi.performed_by
      WHERE o.project_id=? AND oi.quantity > 0 ${req.query.accounted === '1' ? '' : 'AND oi.invoiced=0'} ${req.query.all === '1' ? '' : 'AND oi.actual_end IS NOT NULL'} ORDER BY o.number, oi.id`, inv.project_id);
  });
  app.put('/api/invoices/:id/lines/:lid', wrap((req) => { D.updateInvoiceLine(req.user, id_(req), int(req.params.lid), body(req)); return { ok: true }; }));
  app.post('/api/invoices/:id/lines', wrap((req) => ({ id: D.addManualInvoiceLine(req.user, id_(req), body(req)) })));
  app.delete('/api/invoices/:id/lines', wrap((req) => { D.clearInvoiceLines(req.user, id_(req)); return { ok: true }; }));

  // ERP: integration stub. References are kept locally; nothing is sent anywhere.
  const erpGuard = (req) => { need(req.user, 'approve_invoice'); const v = D.must(q.get('SELECT * FROM invoices WHERE id=?', id_(req)), 'Invoice'); if (v.status !== 'approved') throw bad('Only a finance-approved invoice can be transferred to the ERP'); return v; };
  const erpRefs = (b) => { const o = {}; for (const k of ['erp_order', 'erp_downpay', 'erp_proforma', 'erp_invoice']) if (k in b) o[k] = String(b[k] ?? '').trim().slice(0, 60) || null; return o; };
  app.put('/api/invoices/:id/erp', wrap((req) => { const v = erpGuard(req); D.updateRow('invoices', v.id, erpRefs(body(req))); audit(req.user, 'erp-refs', 'invoice', v.id, v.number); return { ok: true }; }));
  app.post('/api/invoices/:id/erp-transfer', wrap((req) => {
    const v = erpGuard(req);
    if (v.erp_transferred_at) throw bad('Already marked as transferred');
    D.updateRow('invoices', v.id, { ...erpRefs(body(req)), erp_transferred_at: D.nowTs(), erp_transferred_by: req.user.username });
    audit(req.user, 'erp-transfer', 'invoice', v.id, v.number + ' (stub)');
    return { ok: true, connected: false, note: 'ERP integration is not connected: nothing was sent. The invoice is only marked as transferred and any ERP references you entered are stored here.' };
  }));
  app.post('/api/invoices/:id/erp-clear', wrap((req) => {
    const v = erpGuard(req);
    D.updateRow('invoices', v.id, { erp_transferred_at: null, erp_transferred_by: null, erp_order: null, erp_downpay: null, erp_proforma: null, erp_invoice: null });
    audit(req.user, 'erp-clear', 'invoice', v.id, v.number);
    return { ok: true };
  }));

  const sendLog = (entity, table, cap) => {
    app.post(`/api/${table}/:id/send`, wrap((req) => {
      need(req.user, cap);
      const row = D.must(q.get(`SELECT * FROM ${table} WHERE id=?`, id_(req)), 'Record');
      const b = body(req);
      const channel = SEND_CHANNELS.includes(b.channel) ? b.channel : null;
      if (!channel) throw bad('Choose how it was sent');
      q.run('INSERT INTO doc_sends(entity,entity_id,channel,to_addr,subject,note,sent_by) VALUES(?,?,?,?,?,?,?)', entity, row.id, channel, String(b.to || '').slice(0, 200) || null, String(b.subject || '').slice(0, 200) || null, String(b.note || '').slice(0, 1000) || null, req.user.username);
      if (table === 'deliveries') D.updateRow('deliveries', row.id, { sent_at: D.nowTs(), sent_via: channel, sent_to: String(b.to || '').slice(0, 200) || row.sent_to || null });
      else D.updateRow('invoices', row.id, { last_sent_at: D.nowTs(), last_sent_via: channel });
      audit(req.user, 'send', entity, row.id, `${row.number} via ${channel}`);
      return { ok: true };
    }));
    get(`/api/${table}/:id/sends`, (req) => q.all('SELECT * FROM doc_sends WHERE entity=? AND entity_id=? ORDER BY id DESC', entity, id_(req)));
  };
  sendLog('invoice', 'invoices', 'write_invoice');
  sendLog('delivery', 'deliveries', 'write');

  // ----- deliveries -----
  get('/api/deliveries', (req) => {
    const r = dateRange('d.delivery_date', req.query.from, req.query.to);
    return q.all(`${DSEL} WHERE 1=1${r.sql} ORDER BY d.id DESC`, ...r.args).map(decorateDelivery);
  });
  get('/api/deliveries/:id', (req) => {
    const d = D.must(q.get(`${DSEL} WHERE d.id=?`, id_(req)), 'Delivery');
    return { ...decorateDelivery(d), customer_name: d.customer_name,
      lines: q.all(`SELECT l.id, r.id report_id, r.number, r.title, r.report_date, o.number order_number, COALESCE(i.description, r.title) description, i.report_no,
          (SELECT v.number FROM invoice_lines il JOIN invoices v ON v.id=il.invoice_id WHERE il.order_item_id=i.id) invoice_no, (SELECT v.inv_date FROM invoice_lines il JOIN invoices v ON v.id=il.invoice_id WHERE il.order_item_id=i.id) invoice_date
        FROM delivery_lines l JOIN reports r ON r.id=l.report_id JOIN orders o ON o.id=r.order_id LEFT JOIN order_items i ON i.id=r.item_id WHERE l.delivery_id=? ORDER BY l.id`, d.id),
      files: q.all("SELECT id,name,category,size,uploaded_by,uploaded_at FROM files WHERE entity='delivery' AND entity_id=? ORDER BY id DESC", d.id),
      sends: q.all('SELECT * FROM doc_sends WHERE entity=? AND entity_id=? ORDER BY id DESC', 'delivery', d.id) };
  });
  get('/api/deliveries/:id/candidates', (req) => {
    const d = D.must(q.get('SELECT * FROM deliveries WHERE id=?', id_(req)), 'Delivery');
    return q.all(`SELECT r.id, r.number, r.title, r.report_date, o.number order_number, COALESCE(i.description, r.title) description, i.report_no, r.approved_at,
        (SELECT v.number FROM invoice_lines il JOIN invoices v ON v.id=il.invoice_id WHERE il.order_item_id=i.id) invoice_no
      FROM reports r JOIN orders o ON o.id=r.order_id LEFT JOIN order_items i ON i.id=r.item_id WHERE r.project_id=? AND r.status='approved' AND r.delivered=0 ORDER BY r.id`, d.project_id);
  });
}

module.exports = { mount, departmentFor, invoiceExtras, deliveryExtras, purgeFiles, createReceiptPdf, deliveryDoc, code39Svg, code39Bars, zatcaTlv, company, financials, invoiceLines, ISEL, receiptPdf, buildPdf, DELIVERY_METHODS, VAT_PROFILES, SEND_CHANNELS };
