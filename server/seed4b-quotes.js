'use strict';
// v4b demo data for quotations and confirmations: header contact block, additional information, market data, published contacts, line details,
// approval history, quote documents, confirmation references and print options. Idempotent (settings flag seed_v4b); fills only empty columns.
const { q, tx, getSetting, setSetting } = require('./db');

function seedQuotes() {
  if (getSetting('seed_v4b', '') === '1') return console.log('v4b quotations data already present.');
  if (!q.get('SELECT 1 FROM quotations LIMIT 1')) return console.log('v4b: run the base seed first.');
  const X = require('./x-quotes');
  let seed = 4242;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
  const pick = (a) => a[ri(0, a.length - 1)];
  const skip = (p) => rnd() < p;
  const blank = (v) => v == null || String(v).trim() === '';
  const addDays = (iso, n) => new Date(new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
  const fill = (table, row, vals) => {
    const ch = {};
    for (const [k, v] of Object.entries(vals)) if (v != null && blank(row[k])) ch[k] = v;
    if (Object.keys(ch).length) q.run(`UPDATE ${table} SET ${Object.keys(ch).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(ch), row.id);
  };
  const D = X.defaults();
  const act = (entity, id, action, actor, comment, ts) => { if (actor && ts) q.run('INSERT INTO quote_activity(entity, entity_id, action, actor, comment, ts) VALUES(?,?,?,?,?,?)', entity, id, action, actor, comment || null, ts); };
  const today = new Date().toISOString().slice(0, 10);
  const COMPETITORS = ['Terra Geo Services', 'Gulf Geophysics', 'Desert Survey Co.', 'Subsurface Arabia', 'Al-Shamal Testing'];
  const LOST = ['Price too high', 'Competitor selected', 'Project cancelled / postponed', 'Scope changed'];
  let nDocs = 0;

  tx(() => {
    q.run('DELETE FROM quote_activity'); // history is rebuilt below from the real timestamps (actions run during the base seed carry the seed time)
    // ----- quotations -----
    for (const x of q.all('SELECT * FROM quotations ORDER BY id')) {
      const p = q.get('SELECT p.name, p.code FROM projects p WHERE p.id=?', x.project_id);
      const ci = X.contactInfo(x.contact_id, x.project_id);
      const confirmed = ['confirmed', 'part_confirmed'].includes(x.status);
      const old = addDays(x.quote_date, 75) < today;
      let outcome = confirmed ? 'Won' : x.status === 'declined' ? 'Lost' : x.status === 'approved' && old ? (skip(0.5) ? 'Lost' : 'Open') : 'Open';
      const prob = { confirmed: 100, part_confirmed: 100, approved: ri(5, 8) * 10, approval: ri(5, 7) * 10, checking: ri(4, 6) * 10, draft: ri(2, 4) * 10, declined: ri(1, 2) * 10 }[x.status];
      fill('quotations', x, {
        project_details: p.name, legacy_no: skip(0.8) ? null : 'LQ-' + ri(2019, 2025) + '-' + String(ri(1, 480)).padStart(3, '0'), legacy_date: null,
        attn_to: skip(0.06) ? null : ci.attn_to, attn_pos: skip(0.06) ? null : ci.attn_pos, to_address: skip(0.05) ? null : ci.to_address,
        scope: skip(0.07) ? null : D.q_def_scope, site_clearance: skip(0.07) ? null : D.q_def_site_clearance, accessibility: skip(0.07) ? null : D.q_def_accessibility,
        start_of_work: D.q_def_start_of_work, work_schedule: D.q_def_work_schedule,
        add_remarks: skip(0.7) ? null : pick(['Prices valid for the stated period only.', 'Mobilization cost is included in the unit rates.', 'Final report issued within 14 days of completing the field work.', 'Data processing is carried out at our Riyadh office.']),
        expected_start: skip(0.1) ? null : addDays(x.quote_date, ri(20, 45)), expected_completion: skip(0.1) ? null : addDays(x.quote_date, ri(60, 120)),
        header_tpl: skip(0.15) ? null : 'Standard letterhead', footer_tpl: skip(0.15) ? null : 'Standard footer', footer_text: skip(0.15) ? null : D.footers[0].text,
        inquiry_source: pick(['Existing customer', 'Repeat project', 'Tender / RFQ portal', 'Referral', 'Website', 'Marketing campaign', 'Consultant recommendation']),
        competitors: skip(0.55) ? null : pick(COMPETITORS) + (skip(0.6) ? '' : ', ' + pick(COMPETITORS)), market_outcome: outcome,
        lost_reason: outcome === 'Lost' ? pick(LOST) : null, decision_date: outcome === 'Open' && !skip(0.4) ? addDays(x.quote_date, ri(40, 90)) : null,
        market_notes: skip(0.8) ? null : pick(['Client compares three offers.', 'Budget approved for this financial year.', 'Technical evaluation completed by the consultant.']),
        win_probability: prob, expected_value: x.subtotal,
      });
      if (rnd() < 0.2) q.run('UPDATE quotations SET requires_noc=1 WHERE id=? AND requires_noc=0', x.id);
      // approval history rebuilt from the existing timestamps
      if (!q.get("SELECT 1 FROM quote_activity WHERE entity='quotation' AND entity_id=?", x.id)) {
        act('quotation', x.id, 'created', x.created_by, null, x.created_at);
        act('quotation', x.id, 'submit', x.submitted_by, null, x.submitted_at);
        if (x.status === 'declined') act('quotation', x.id, 'decline', x.declined_by || x.checked_by, x.decline_reason, x.declined_at || x.submitted_at);
        act('quotation', x.id, 'check', x.checked_by, skip(0.7) ? null : 'Quantities and unit rates verified against the price list.', x.checked_at);
        act('quotation', x.id, 'approve', x.approved_by, skip(0.7) ? null : 'Approved for issue to the client.', x.approved_at);
        for (const c of q.all('SELECT * FROM confirmations WHERE quotation_id=? ORDER BY id', x.id)) act('quotation', x.id, 'confirmed', c.created_by, `Confirmation ${c.number} created`, c.created_at);
      }
      // published contacts: the addressee plus (usually) a colleague of the same customer
      if (!q.get('SELECT 1 FROM quote_contacts WHERE quotation_id=?', x.id)) {
        const pr = q.get('SELECT customer_id FROM projects WHERE id=?', x.project_id);
        const ks = q.all('SELECT * FROM contacts WHERE id=? OR (customer_id=? AND id<>COALESCE(?,0)) ORDER BY (id=?) DESC LIMIT 2', x.contact_id || 0, pr.customer_id, x.contact_id, x.contact_id || 0);
        ks.slice(0, skip(0.4) ? 1 : 2).forEach((k, i) => q.run('INSERT INTO quote_contacts(quotation_id, contact_id, name, email, mobile, role, publish, created_by) VALUES(?,?,?,?,?,?,?,?)', x.id, k.id, k.name, k.email, k.mobile, i ? 'Copy to' : 'Addressee', 1, x.created_by));
      }
      // quote document (generated at submission, renamed when approved)
      if (blank(x.quote_file) && x.status !== 'draft') {
        try { X.createDocument({ username: x.submitted_by || x.created_by }, x.id, ['approved', 'confirmed', 'part_confirmed'].includes(x.status)); nDocs++; } catch (e) { console.error('v4b document failed:', e.message); }
      } else if (blank(x.file_status)) q.run("UPDATE quotations SET file_status='Not created' WHERE id=?", x.id);
      // line details
      for (const l of q.all('SELECT l.*, s.location sloc, s.accredited sacc, s.code scode FROM quotation_lines l LEFT JOIN services s ON s.id=l.service_id WHERE l.quotation_id=? ORDER BY l.sort, l.id', x.id)) {
        const minOn = !l.use_min && l.price_only === 0 && l.included === 0 && l.quantity > 4 && skip(0.88) === false;
        fill('quotation_lines', l, {
          accreditation: l.sacc || skip(0.6) ? (l.sacc ? 'Accredited' : null) : 'Method validated in-house', location: l.sloc || 'In-situ', test_limits: 'N/A', service_code: l.scode,
          borehole_depth: /ERT|GPR|MASW|SRT|XHS|BHL/.test(String(l.service_group)) && skip(0.5) ? pick(['0 - 20 m', '0 - 30 m', '0 - 50 m', 'Up to 10 m']) : null,
        });
        if (minOn) q.run('UPDATE quotation_lines SET use_min=1, min_unit_price=?, min_quantity=? WHERE id=?', Math.max(1, Math.round(l.unit_price * 0.8)), Math.max(1, Math.floor(l.quantity / 4)), l.id);
      }
    }
    // ----- confirmations -----
    for (const c of q.all('SELECT * FROM confirmations ORDER BY id')) {
      const qt = c.quotation_id ? q.get('SELECT * FROM quotations WHERE id=?', c.quotation_id) : null;
      const p = q.get('SELECT name FROM projects WHERE id=?', c.project_id);
      const ci = X.contactInfo(c.contact_id, c.project_id);
      const direct = c.kind === 'direct';
      fill('confirmations', c, {
        conf_source: direct ? 'Authorization' : 'Confirmed Quote', conf_ref: c.po_number || c.contract_no || c.email_ref || c.receipt_no, ref_date: addDays(c.conf_date, -ri(0, 4)),
        receipt_date: direct ? c.conf_date : null, sample_desc: skip(0.7) ? null : pick(['Soil profile - in situ', 'Subsurface imaging along proposed alignment', 'Geophysical grid survey']),
        to_address: qt ? qt.to_address : ci.to_address, attn_to: qt ? qt.attn_to : ci.attn_to, attn_pos: qt ? qt.attn_pos : ci.attn_pos, terms: qt ? qt.terms : (direct ? 'Immediate' : null),
        category_name: qt ? qt.category : 'Proposal for Geophysical', project_details: p.name,
      });
      q.run('UPDATE confirmations SET currency=COALESCE(?, currency), sales_tax=COALESCE(?, sales_tax), duration_days=COALESCE(?, duration_days) WHERE id=?', qt ? qt.currency : null, qt ? qt.vat_pct : null, qt ? qt.validity_days : null, c.id);
      if (skip(0.25)) q.run('UPDATE confirmations SET show_depth=1 WHERE id=?', c.id);
      if (c.id % 7 === 0) q.run('UPDATE confirmations SET show_prices=0 WHERE id=?', c.id);
      // line details copied from the quotation line, then the financial split
      let i = 0;
      for (const l of q.all('SELECT * FROM confirmation_lines WHERE confirmation_id=? ORDER BY id', c.id)) {
        const ql = l.quotation_line_id ? q.get('SELECT * FROM quotation_lines WHERE id=?', l.quotation_line_id) : null;
        const sv = !ql && l.service_id ? q.get('SELECT * FROM services WHERE id=?', l.service_id) : null;
        fill('confirmation_lines', l, { method: ql ? ql.method : sv ? sv.method : null, borehole_depth: ql ? ql.borehole_depth : null, test_limits: 'N/A', location: ql ? ql.location : sv ? sv.location : 'In-situ', accreditation: ql ? ql.accreditation : null, service_code: ql ? ql.service_code : sv ? sv.code : null, min_quantity: ql ? ql.min_quantity : null });
        q.run('UPDATE confirmation_lines SET sort=? WHERE id=? AND COALESCE(sort,0)=0', i++, l.id);
      }
      const sum = q.get('SELECT COALESCE(SUM(unit_price*COALESCE(quantity,0)),0) s FROM confirmation_lines WHERE confirmation_id=? AND open_qty=0 AND COALESCE(included,0)=0', c.id).s;
      const disc = Math.round(sum * (c.discount_pct || 0)) / 100, tax = Math.round((sum - disc) * ((qt ? qt.vat_pct : 15) || 0)) / 100;
      q.run('UPDATE confirmations SET subtotal=?, discount_amount=?, tax_amount=?, grand_total=? WHERE id=?', Math.round(sum * 100) / 100, disc, tax, Math.round((sum - disc + tax) * 100) / 100, c.id);
      if (!q.get("SELECT 1 FROM quote_activity WHERE entity='confirmation' AND entity_id=?", c.id)) {
        act('confirmation', c.id, 'created', c.created_by, c.po_number ? 'Reference: ' + c.po_number : null, c.created_at);
        if (c.status === 'approved') act('confirmation', c.id, 'approved', c.approved_by, skip(0.6) ? null : 'PO copy checked against the quotation; quantities and prices agree.', c.approved_at);
      }
    }
    // a few deliberately incomplete records: a draft quotation without contact block and a confirmation waiting for review
    const d1 = q.get("SELECT id FROM quotations WHERE status='draft' ORDER BY id DESC LIMIT 1");
    if (d1) q.run("UPDATE quotations SET attn_to=NULL, attn_pos=NULL, to_address=NULL, scope=NULL WHERE id=?", d1.id);
    setSetting('seed_v4b', '1');
    console.log(`v4b data: quotations/confirmations completed, ${nDocs} quote documents created`);
  });
}
module.exports = { seedQuotes };
seedQuotes();
