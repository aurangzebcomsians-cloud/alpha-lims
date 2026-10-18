'use strict';
// Area C2 (finance & deliveries) demo data: invoice header fields, ERP references (stub), send log, delivery tracking / signed-copy state.
// Idempotent (flag seed_v4c2); fills only empty columns and adds a few deliberately incomplete / draft records.
const { q, tx, getSetting, setSetting } = require('./db');
const D = require('./domain');
const X = require('./x-finance');

function run() {
  if (getSetting('seed_v4c2', '') === '1') return;
  if (!q.get('SELECT 1 FROM users LIMIT 1') || !q.get('SELECT 1 FROM invoices LIMIT 1')) return;
  let seed = 90210;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
  const pick = (a) => a[ri(0, a.length - 1)];
  const blank = (v) => v == null || String(v).trim() === '';
  const addDays = (iso, n) => new Date(new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
  const user = (n) => q.get('SELECT * FROM users WHERE username=?', n);
  const fill = (table, row, vals) => {
    const ch = {};
    for (const [k, v] of Object.entries(vals)) if (v != null && blank(row[k])) ch[k] = v;
    if (Object.keys(ch).length) q.run(`UPDATE ${table} SET ${Object.keys(ch).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(ch), row.id);
  };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  tx(() => {
    // company defaults used on the printouts (only when empty)
    if (blank(getSetting('company_cr', ''))) setSetting('company_cr', '1010123456');
    if (blank(getSetting('company_name_ar', ''))) setSetting('company_name_ar', 'ألفا للخدمات الجيوفيزيائية');
    if (blank(getSetting('bank_details', ''))) setSetting('bank_details', 'Bank: Al Rajhi Bank, Riyadh\nAccount name: Alpha Geophysical Services\nIBAN: SA03 8000 0000 6080 1016 7519\nSWIFT: RJHISARI');

    const staff = q.all("SELECT id FROM employees WHERE active=1 AND staff_type='Office'").map((r) => r.id);
    const tags = ['Geophysical - field survey', 'Geophysical - field survey', 'Geophysical - data processing', 'Consulting & reporting'];

    // ---------- invoices ----------
    for (const v of q.all('SELECT * FROM invoices ORDER BY id')) {
      const proj = q.get('SELECT p.monthly_billing, p.customer_ref FROM projects p WHERE p.id=?', v.project_id) || {};
      const k = q.get('SELECT name, job_title, email FROM contacts WHERE id=?', v.contact_id) || {};
      const po = q.get(`SELECT cf.po_number, cf.contract_no FROM invoice_lines l JOIN order_items i ON i.id=l.order_item_id JOIN confirmation_lines cl ON cl.id=i.confirmation_line_id JOIN confirmations cf ON cf.id=cl.confirmation_id WHERE l.invoice_id=? LIMIT 1`, v.id) || {};
      const approved = v.status === 'approved';
      const vals = {
        dept_abbr: 'GPH-I', vat_profile: v.vat_pct === 15 ? 'Standard (15%)' : v.vat_pct === 0 ? 'Zero rated (0%)' : null, acct_mgr: staff.length ? pick(staff) : null, analytic_tag: pick(tags),
        attn_to: k.name, attn_pos: k.job_title, to_recipients: k.email, customer_po: po.po_number, contract_no: po.contract_no,
        custom_ref: po.po_number && rnd() < 0.5 ? po.po_number : rnd() < 0.2 ? 'REF-' + ri(1000, 9999) : null,
        proforma_date: rnd() < 0.3 ? addDays(v.inv_date, -ri(2, 6)) : null, delivery_date: rnd() < 0.6 ? addDays(v.inv_date, -ri(0, 9)) : null,
        invoice_period: rnd() < 0.35 ? `${MON[Number(v.inv_date.slice(5, 7)) - 1]} ${v.inv_date.slice(0, 4)}` : null,
        batch_no: approved && rnd() < 0.4 ? `B-${v.inv_date.slice(2, 4)}-${String(ri(1, 40)).padStart(2, '0')}` : null,
        payment_instructions: approved && rnd() < 0.5 ? 'Please quote the invoice number in the transfer reference and e-mail the remittance advice to finance.' : null,
        date_accounted: approved ? String(v.approved_at || v.inv_date).slice(0, 10) : null,
      };
      fill('invoices', v, vals);
      if (proj.monthly_billing && !v.monthly_invoice) q.run('UPDATE invoices SET monthly_invoice=1 WHERE id=?', v.id);
      if (blank(v.retention_pct) || v.retention_pct === 0) if (rnd() < 0.14) q.run('UPDATE invoices SET retention_pct=? WHERE id=?', pick([5, 5, 10]), v.id);
      if (approved && blank(v.erp_transferred_at) && rnd() < (v.tax_invoice ? 0.85 : 0.6)) {
        const yy = v.inv_date.slice(2, 4), n = ri(1000, 99999);
        q.run('UPDATE invoices SET erp_order=?, erp_proforma=?, erp_invoice=?, erp_transferred_at=?, erp_transferred_by=? WHERE id=? AND erp_transferred_at IS NULL',
          `SO-${yy}-${n}`, rnd() < 0.4 ? `PF-${yy}-${ri(100, 9999)}` : null, `AR-INV-${yy}-${n + 1}`, `${addDays(String(v.approved_at || v.inv_date).slice(0, 10), 1)} 11:30:00`, 'finance.demo', v.id);
      }
      if (approved && blank(v.last_sent_at) && rnd() < 0.55) {
        const at = `${addDays(String(v.approved_at || v.inv_date).slice(0, 10), ri(0, 2))} 15:10:00`;
        q.run('UPDATE invoices SET last_sent_at=?, last_sent_via=? WHERE id=?', at, 'Email', v.id);
        q.run('INSERT INTO doc_sends(entity,entity_id,channel,to_addr,subject,note,sent_by,sent_at) VALUES(?,?,?,?,?,?,?,?)', 'invoice', v.id, 'Email', k.email || null, `${v.tax_invoice ? 'Tax invoice' : 'Bill of quantity'} ${v.tax_invoice_no || v.number}`, 'Sent to the customer for payment.', 'finance.demo', at);
      }
      D.recalcInvoice(v.id);
    }

    q.run("UPDATE invoices SET date_accounted=date(approved_at) WHERE status='approved' AND approved_at IS NOT NULL AND date_accounted=date('now') AND date(approved_at)<>date('now')");

    // a few draft records that show the other invoice types
    const fin = user('finance.demo'), eng = user('engineer.demo'), admin = user('demo');
    const proj = q.all('SELECT p.id, p.customer_id FROM projects p ORDER BY p.id');
    const customerProject = (n) => proj[Math.min(proj.length - 1, n)];
    const today = D.today();
    if (proj.length >= 3) {
      const p1 = customerProject(4), p2 = customerProject(9), p3 = customerProject(14);
      const adv = D.createInvoice(fin, { project_id: p1.id, department: 'GPH-I', advance: true, dp_percent: 30, dp_description: 'Mobilisation advance on the confirmed order', dp_doc_date: today, dp_post_date: today, dp_value_date: addDays(today, 7), custom_ref: 'ADV-001', invoice_period: 'Mobilisation', discount_pct: 0, terms: 'Advance payment' });
      D.addManualInvoiceLine(fin, adv, { description: 'Advance payment against the confirmed geophysical survey (30% of the contract value)', unit: 'lump sum', quantity: 1, unit_price: 180000 });
      D.updateInvoice(fin, adv, { dp_percent: 30, advance: true, dp_value: 0 });
      const mon = D.createInvoice(fin, { project_id: p2.id, department: 'GPH-I', monthly_invoice: true, invoice_period: `${MON[Number(today.slice(5, 7)) - 1]} ${today.slice(0, 4)}`, retention_pct: 5, discount_pct: 0 });
      D.addManualInvoiceLine(fin, mon, { description: 'Resident geophysicist and survey crew, monthly rate', unit: 'month', quantity: 1, unit_price: 42000 });
      D.addManualInvoiceLine(fin, mon, { description: 'Equipment mobilisation allowance', unit: 'lump sum', quantity: 1, unit_price: 6500 });
      const adm = D.createInvoice(fin, { project_id: p3.id, department: 'ADMI', discount_pct: 0, terms: '30 days' });
      D.addManualInvoiceLine(fin, adm, { description: 'Administration fee: data archive and documentation handling', unit: 'lump sum', quantity: 1, unit_price: 3200 });
      D.updateInvoice(eng, adm, { remarks: 'Administration fees are billed separately from the technical work.' });
    }

    // ---------- deliveries ----------
    const methodVia = { Email: 'Email', 'By hand': 'By hand', Courier: 'Courier', 'Client portal': 'Client portal', WhatsApp: 'WhatsApp' };
    for (const d of q.all('SELECT d.*, k.email, k.mobile FROM deliveries d LEFT JOIN contacts k ON k.id=d.contact_id ORDER BY d.id')) {
      const via = methodVia[d.method] || 'Email';
      fill('deliveries', d, {
        tracking_ref: d.method === 'Courier' ? `DHL-${ri(1000000000, 9999999999)}` : null, sent_to: d.method === 'Email' ? d.email : d.method === 'WhatsApp' ? d.mobile : null,
        signed_due: d.status !== 'approved' ? addDays(d.delivery_date, 14) : null,
        delivery_notes: d.status === 'draft' && rnd() < 0.5 ? 'Customer asked for a hard copy to follow by courier.' : null,
      });
      if (d.pdf_created && blank(d.receipt_file_id)) X.createReceiptPdf({ username: d.created_by || 'system' }, d.id);
      const at = `${d.delivery_date} 11:00:00`;
      q.run('UPDATE deliveries SET receipt_created_at=?, receipt_created_by=COALESCE(receipt_created_by, created_by) WHERE id=? AND pdf_created=1', at, d.id);
      if (d.pdf_created && blank(d.sent_at) && (d.status === 'approved' || rnd() < 0.5)) {
        const sentAt = `${d.delivery_date} 14:20:00`;
        q.run('UPDATE deliveries SET sent_at=?, sent_via=?, sent_to=COALESCE(sent_to, ?) WHERE id=?', sentAt, via, d.email || d.mobile || null, d.id);
        q.run('INSERT INTO doc_sends(entity,entity_id,channel,to_addr,subject,note,sent_by,sent_at) VALUES(?,?,?,?,?,?,?,?)', 'delivery', d.id, via, d.email || d.mobile || null, `Delivery receipt ${d.number}`, via === 'By hand' ? 'Handed to the customer representative; signed copy collected.' : 'Receipt sent for signature.', d.created_by || 'system', sentAt);
      }
      if (d.status === 'approved') {
        q.run('UPDATE deliveries SET signed_received_at=COALESCE(signed_received_at, ?), signed_received_by=COALESCE(signed_received_by, approved_by) WHERE id=?', `${d.date_received || d.delivery_date} 12:00:00`, d.id);
        q.run("UPDATE files SET category='Signed copy' WHERE entity='delivery' AND entity_id=? AND category IN ('Signed receipt','Receipt') AND name LIKE 'Signed%'", d.id);
      }
    }
    // new open deliveries: incomplete, created, awaiting signature, receipt ready
    const eng2 = user('engineer.demo');
    const withReports = q.all("SELECT project_id, COUNT(*) n FROM reports WHERE status='approved' AND delivered=0 GROUP BY project_id ORDER BY n DESC").filter((r) => r.n >= 1);
    const pick1 = (i) => (withReports[i] ? withReports[i].project_id : null);
    const mk = (pid, over) => { try { return mk_(pid, over); } catch (e) { console.log('v4c2 skip delivery:', e.message); return null; } };
    const mk_ = (pid, over) => { const ct = q.get('SELECT id, name, email, mobile FROM contacts WHERE customer_id=(SELECT customer_id FROM projects WHERE id=?) LIMIT 1', pid) || {}; return D.createDelivery(eng2, { project_id: pid, delivery_date: addDays(today, over.back || 0), contact_id: ct.id, received_by: over.received || ct.name, delivered_by: staff[0] || null, method: over.method, ...over.x }); };
    const addAll = (did, n) => { if (!did) return; const c = D.deliveryCandidates(did).slice(0, n); if (c.length) D.addDeliveryReports(eng2, did, c.map((r) => r.id)); };
    if (withReports.length >= 1) {
      const inc = mk(pick1(0), { method: 'Email', received: null, x: { delivery_notes: 'Reports still to be selected.' } }); void inc; // incomplete: no reports yet
      if (withReports.length >= 2) { const d2 = mk(pick1(1), { method: 'By hand', back: -2 }); addAll(d2, 2); }
      if (withReports.length >= 3) { const d3 = mk(pick1(2), { method: 'WhatsApp', back: -12, received: 'eng.sami by whatsapp' }); addAll(d3, 2); if (d3) D.deliveryAction(eng2, d3, 'pdf'); if (d3) { q.run('UPDATE deliveries SET sent_at=?, sent_via=?, sent_to=? WHERE id=?', `${addDays(today, -12)} 16:00:00`, 'WhatsApp', '+966501234567', d3); q.run('INSERT INTO doc_sends(entity,entity_id,channel,to_addr,note,sent_by,sent_at) VALUES(?,?,?,?,?,?,?)', 'delivery', d3, 'WhatsApp', '+966501234567', 'Receipt sent by WhatsApp; waiting for the signed copy.', 'engineer.demo', `${addDays(today, -12)} 16:00:00`); } }
      if (withReports.length >= 4) { const d4 = mk(pick1(3), { method: 'Courier', back: -1, x: { tracking_ref: 'ARAMEX-' + ri(10000000, 99999999) } }); addAll(d4, 1); if (d4) D.deliveryAction(eng2, d4, 'pdf'); }
    }
    void admin;
    setSetting('seed_v4c2', '1');
  });
  const c = (t) => q.get(`SELECT COUNT(*) c FROM ${t}`).c;
  console.log(`v4c2 finance: invoices ${c('invoices')}, deliveries ${c('deliveries')}, sends logged ${c('doc_sends')}`);
}
run();
module.exports = run;
