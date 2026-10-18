'use strict';
// v3 sample data: completes the descriptive fields, attaches documents, adds payments/datasets and a realistic mix of
// completed and incomplete projects. Idempotent and additive.  Usage: node server/seed3.js [--force]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { q, tx, getSetting, setSetting, DATA_DIR } = require('./db');
const D = require('./domain');
const E = require('./domain2');

if (getSetting('seed_v3', '') === '1' && !process.argv.includes('--force')) { console.log('v3 completeness data already present.'); process.exit(0); }
if (!q.get('SELECT 1 FROM users LIMIT 1')) { console.log('Run the base seed first.'); process.exit(1); }

let seed = 424242;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
const pick = (a) => a[ri(0, a.length - 1)];
const TODAY = D.today();
const addDays = E.addDays;
const cap = (d) => (d > TODAY ? TODAY : d);
const user = (name) => q.get('SELECT * FROM users WHERE username=?', name);
const admin = { ...user('demo'), full_name: 'Demo Administrator' };
const engineers = ['engineer.demo', 'ahmed.k', 'sara.m'].map(user).filter(Boolean);
const manager = user('manager.demo'), checker = user('checker.demo');
const blank = (v) => v == null || String(v).trim() === '';
// set only the columns that are currently empty
const fill = (table, row, vals) => {
  const ch = {};
  for (const [k, v] of Object.entries(vals)) if (v != null && blank(row[k])) ch[k] = v;
  if (Object.keys(ch).length) q.run(`UPDATE ${table} SET ${Object.keys(ch).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(ch), row.id);
};

// ---------- minimal but valid one-page PDFs for the demo attachments ----------
const esc = (t) => String(t).replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
function pdf(title, lines) {
  const content = ['BT /F2 18 Tf 56 780 Td (' + esc(title) + ') Tj ET', 'BT /F1 10 Tf 56 758 Td (Alpha LIMS - demonstration document) Tj ET',
    ...lines.slice(0, 30).map((l, i) => `BT /F1 11 Tf 56 ${724 - i * 18} Td (${esc(l)}) Tj ET`), '0.6 w 56 745 m 540 745 l S'].join('\n');
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
let nFiles = 0;
const attach = (entity, id, name, category, title, lines, by = 'engineer.demo') => {
  if (q.get('SELECT 1 FROM files WHERE entity=? AND entity_id=? AND name=?', entity, id, name)) return;
  const buf = pdf(title, lines), stored = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(path.join(DATA_DIR, 'uploads', stored), buf);
  q.run('INSERT INTO files(entity,entity_id,name,category,mime,size,stored,uploaded_by) VALUES(?,?,?,?,?,?,?,?)', entity, id, name, category, 'application/pdf', buf.length, stored, by);
  nFiles++;
};
const CATS = { VAT: 'VAT Cert', CR: 'CR', Contract: 'Contract', Specification: 'Specification', Permit: 'Site visit', RFQ: 'Email', PO: 'PO', Receipt: 'Signed receipt', Report: 'Report', Invoice: 'Other', Manual: 'Manual', Certificate: 'Calibration certificate', Evidence: 'Photo', Registration: 'Other', Insurance: 'Other', CV: 'Other' };
const CAT = (want) => CATS[want] || 'General';

const CITY_AR = { Riyadh: 'الرياض', Jeddah: 'جدة', Dammam: 'الدمام', Khobar: 'الخبر', Makkah: 'مكة المكرمة', Madinah: 'المدينة المنورة', Tabuk: 'تبوك', Abha: 'أبها', Jazan: 'جازان', Hail: 'حائل', Buraidah: 'بريدة', Yanbu: 'ينبع', Jubail: 'الجبيل', Najran: 'نجران', Taif: 'الطائف', Neom: 'نيوم', Arar: 'عرعر', Sakaka: 'سكاكا', Aqaba: 'العقبة', Amman: 'عمّان', 'Kuwait City': 'مدينة الكويت' };
const ar = (c) => CITY_AR[c] || c;
const nz = (s) => (s ? String(s) : '');

const NOTES = {
  quotation: ['Prices valid for the stated period; mobilization charged once per site.', 'Client to provide site access, water and a 220V supply for the survey crew.', 'Includes processing and a signed-and-stamped factual report.', 'Standby time beyond 2 hours per day charged at the unit rate.', 'Quotation prepared from the RFQ drawings dated within the last month.'],
  confirmation: ['PO matches the approved quotation scope and unit rates.', 'Customer asked for a weekly progress e-mail during the survey.', 'Payment terms agreed on the PO; advance not required.', 'Site induction required before mobilization.'],
  order: ['Crew and equipment allocated; client informed of the schedule.', 'Weekend mobilization requested by the client.', 'Access permit to be shown at the gate on arrival.', 'Report to be issued within 10 working days of field completion.'],
  delivery: ['Hard copy and PDF delivered; signed copy returned by the client.', 'Reports handed to the client site engineer.', 'Delivered by courier with tracking reference on the receipt.', 'Receipt countersigned and filed.'],
  equipment: ['Stored in the instrument cabinet when not in the field; batteries charged after each use.', 'Checked before every mobilization; cables inspected for damage.', 'Firmware up to date; last self-test passed.', 'Handle with care - carrying case required on all site trips.'],
  vehicle: ['Serviced on schedule; tyres checked weekly.', 'Fitted with GPS tracking and a first-aid kit.', 'Used for long-distance mobilization to remote sites.', 'Daily pre-trip inspection sheet kept in the cabin.'],
  sample: ['Received intact, no visible damage to the container.', 'Stored in the cool room until testing starts.', 'Chain of custody form completed on receipt.', 'Retained for 30 days after the report is issued.'],
  field_test: ['Test performed to the specified method; results within tolerance.', 'Weather dry, ground firm - no deviation from the method.', 'Repeat reading taken to confirm the result.', 'Equipment verified before and after the test.'],
  borehole: ['Casing installed to the full drilled depth; groundwater noted at the stated level.', 'Cores logged and boxed; photographs filed with the project.', 'Rig demobilized, site restored to the client\'s satisfaction.', 'Standard penetration tests taken every 1.5 m.'],
  design_param: ['Recommended value based on field results and engineering judgement.', 'Conservative value adopted pending laboratory confirmation.', 'Reviewed by the senior geophysicist.', 'Value to be revisited if additional boreholes are drilled.'],
  fuel: ['Filled at the contracted station; receipt filed.', 'Fuel card used; odometer photographed.', 'Full tank before long-distance trip.'],
};

tx(() => {
  // ======================= 1. fill descriptive fields =======================
  q.all('SELECT * FROM customers').forEach((c, i) => fill('customers', c, { legacy_no: `LEG-${String(1000 + i * 7).padStart(5, '0')}`, arabic_location: nz(c.city) ? `${ar(c.city)}، المملكة العربية السعودية` : null, address_block: [c.building_no && `Bldg ${c.building_no}`, c.street, c.district, c.city, c.post_code].filter(Boolean).join(', ') || null }));
  q.all('SELECT * FROM contacts').forEach((c) => fill('contacts', c, { fax: c.landline ? c.landline.replace(/.$/, (d) => String((Number(d) + 1) % 10)) : '011' + ri(2000000, 9999999), alt_phone: '5' + ri(10000000, 99999999) }));
  q.all('SELECT p.*, c.name cname FROM projects p JOIN customers c ON c.id=p.customer_id').forEach((p) => {
    const city = (p.location || '').split(',')[0].trim();
    fill('projects', p, { arabic_name: 'مشروع مسح جيوفيزيائي - ' + ar(city || 'المملكة'), arabic_location: ar(city), major_client: ri(1, 10) <= 7 ? pick(['Ministry of Municipal and Rural Affairs', 'Saudi Electricity Company', 'National Water Company', 'Royal Commission', 'Ministry of Transport', 'Saudi Aramco', p.cname]) : p.cname });
  });
  const noteFill = (table, kind) => q.all(`SELECT * FROM ${table}`).forEach((r, i) => fill(table, r, { [kind.col]: NOTES[kind.k][(i + (r.id || 0)) % NOTES[kind.k].length] }));
  for (const [table, k, col] of [['quotations', 'quotation', 'remarks'], ['confirmations', 'confirmation', 'remarks'], ['orders', 'order', 'remarks'], ['deliveries', 'delivery', 'remarks'], ['equipment', 'equipment', 'notes'], ['vehicles', 'vehicle', 'notes'], ['samples', 'sample', 'notes'], ['field_tests', 'field_test', 'notes'], ['boreholes', 'borehole', 'notes'], ['design_params', 'design_param', 'notes'], ['fuel_logs', 'fuel', 'notes']]) noteFill(table, { k, col });
  q.all('SELECT * FROM masters').forEach((m, i) => {
    const base = { notes: m.kind === 'template' ? 'Controlled template - latest revision in use.' : m.kind === 'storage_location' ? 'Temperature-monitored, access limited to lab staff.' : `${m.name} - maintained by the quality department.` };
    if (['manufacturer', 'laboratory', 'material_source'].includes(m.kind)) Object.assign(base, { phone: '011' + ri(2000000, 9999999), email: 'info@' + String(m.name).toLowerCase().replace(/[^a-z]+/g, '').slice(0, 14) + '.example', city: pick(['Riyadh', 'Jeddah', 'Dammam']), country: 'Saudi Arabia', website: 'www.' + String(m.name).toLowerCase().replace(/[^a-z]+/g, '').slice(0, 14) + '.example' });
    fill('masters', m, base);
  });
  // NCR links and order links
  const sampleIds = q.all('SELECT id FROM samples ORDER BY id').map((r) => r.id), eqIds = q.all('SELECT id FROM equipment ORDER BY id').map((r) => r.id), projIds = q.all('SELECT id FROM projects ORDER BY id').map((r) => r.id);
  q.all('SELECT * FROM ncrs').forEach((n, i) => {
    const kind = /calib|equip|meter|gauge/i.test(n.title + n.category) ? 'equipment' : /sample|test|concrete|compress/i.test(n.title + n.category) ? 'sample' : ['project', 'sample', 'equipment'][i % 3];
    fill('ncrs', n, { related_entity: kind, related_id: kind === 'equipment' ? eqIds[(i * 3) % eqIds.length] : kind === 'sample' ? sampleIds[(i * 5) % sampleIds.length] : projIds[(i * 7) % projIds.length] });
  });
  for (const t of ['field_tests', 'boreholes']) q.all(`SELECT * FROM ${t} WHERE order_id IS NULL AND project_id IS NOT NULL`).forEach((r) => { const o = q.get('SELECT id FROM orders WHERE project_id=? ORDER BY id LIMIT 1', r.project_id); if (o) q.run(`UPDATE ${t} SET order_id=? WHERE id=?`, o.id, r.id); });

  // ======================= 2. finish the completed projects =======================
  // a project that has won work is no longer an "opportunity"
  q.run('UPDATE projects SET opportunity=0 WHERE id IN (SELECT DISTINCT project_id FROM orders)');
  const PROJ_STATS = q.all(`WITH it AS (SELECT o.project_id pid, i.actual_end ae, i.invoiced inv, COALESCE(s.generate_report,1) gr, r.status rs, r.delivered rd FROM order_items i JOIN orders o ON o.id=i.order_id LEFT JOIN services s ON s.id=i.service_id LEFT JOIN reports r ON r.item_id=i.id WHERE i.quantity>0 AND o.category<>'Materials Testing')
    SELECT pid, COUNT(*) n, SUM(ae IS NOT NULL) d, SUM(gr=0 OR rs='approved') r, SUM(gr=0 OR rd=1) dl, SUM(inv) iv, MAX(ae) last FROM it GROUP BY pid`);
  let k = 0;
  for (const s of PROJ_STATS) {
    if (!(s.n > 0 && s.d === s.n && s.r === s.n && s.dl === s.n && s.iv === s.n)) continue;
    const lastInv = q.get("SELECT MAX(inv_date) d FROM invoices WHERE project_id=? AND status='approved'", s.pid).d;
    const lastDel = q.get('SELECT MAX(delivery_date) d FROM deliveries WHERE project_id=?', s.pid).d;
    const done = [s.last, lastInv, lastDel].filter(Boolean).sort().pop();
    q.run("UPDATE projects SET stage='Completed', date_completed=COALESCE(date_completed, ?) WHERE id=?", cap(done || TODAY), s.pid);
    // collect payments on most completed projects (the rest stay in receivables)
    if (k++ % 4 === 3) continue;
    for (const inv of q.all("SELECT id, inv_date, total FROM invoices WHERE project_id=? AND status='approved'", s.pid)) {
      const paid = q.get('SELECT COALESCE(SUM(amount),0) a FROM payments WHERE invoice_id=?', inv.id).a, left = Math.round((inv.total - paid) * 100) / 100;
      if (left > 0.01) D.insertRow('payments', { invoice_id: inv.id, pay_date: cap(addDays(inv.inv_date, ri(18, 50))), amount: left, method: pick(['Bank transfer', 'Bank transfer', 'Cheque']), reference: 'TRX-' + ri(100000, 999999), notes: 'Final settlement', created_by: 'finance.demo' });
    }
  }

  // ======================= 3. extra incomplete work =======================
  const svc = q.all("SELECT * FROM services WHERE active=1 AND service_group<>'SUP' ORDER BY id");
  const lines = (n) => svc.slice(ri(0, svc.length - n), ri(0, svc.length - n) + n || n).concat(svc.slice(0, n)).slice(0, n).map((s) => ({ service_id: s.id, service_group: s.service_group, description: s.description, method: s.method, unit: s.unit, unit_price: s.price, quantity: ri(2, 6), price_only: 0, included: 1 }));
  const custs = q.all('SELECT id FROM customers ORDER BY id DESC').map((r) => r.id);
  const NEW = [['Solar farm foundations', 'Tabuk', 'Northern', 'Energy'], ['Logistics park', 'Dammam', 'Eastern', 'Industrial'], ['Desalination plant extension', 'Jubail', 'Eastern', 'Water'], ['Metro station shaft', 'Riyadh', 'Central', 'Infrastructure'], ['Coastal road bridge', 'Jazan', 'Southern', 'Infrastructure'], ['Mining access road', 'Arar', 'Northern', 'Mining'], ['Hospital campus', 'Taif', 'Western', 'Building']];
  const stage = { not_started: 0 };
  NEW.forEach(([nm, city, region, type], i) => {
    const code = `${nm} – ${city}`;
    if (q.get('SELECT 1 FROM projects WHERE name=?', code)) return;
    const pid = D.saveProject(admin, { customer_id: custs[i % custs.length], name: code, arabic_name: 'مشروع ' + ar(city), customer_ref: 'RFQ-' + ri(1000, 9999), internal_ref: 'INT-' + ri(100, 999), pi_number: 'PI-' + ri(10000, 99999), opportunity: i >= 4 ? 1 : 0, location: `${city}, Saudi Arabia`, arabic_location: ar(city), latitude: 18 + rnd() * 10, longitude: 36 + rnd() * 12, region, department: 'Geophysical', stage: i >= 4 ? 'Tender' : 'Design', project_type: type, size: pick(['Medium', 'Large']), total_value: ri(20, 300) * 1e6, expected_value: ri(80, 700) * 1e3, expected_days: ri(5, 30), major_client: 'Ministry of Municipal and Rural Affairs', description: 'Geophysical investigation to support design and construction decisions.', date_started: addDays(TODAY, -ri(5, 40)), track_orders: 1, track_quotations: 1, qr_on_reports: 1, parties: [{ role: 'Owner', customer_id: custs[(i + 3) % custs.length] }] });
    const author = engineers[i % engineers.length] || admin;
    const qd = addDays(TODAY, -ri(3, 25));
    const qid = D.saveQuotation(author, { project_id: pid, quote_date: qd, subject: `Geophysical survey proposal – ${nm}`, signed_by: 1, inquiry_via: 'Email', inquiry_ref: 'RFQ-' + ri(1000, 9999), discount_pct: 0, vat_pct: 15, validity_days: 30, terms: 'Immediate', payment_method: 'Bank transfer', remarks: NOTES.quotation[i % 5], lines: lines(3) });
    if (i === 4) return;                                   // opportunity: draft quotation
    D.quoteAction(author, qid, 'submit');
    if (i === 5) return;                                   // opportunity: waiting for the check
    D.quoteAction(checker, qid, 'check');
    if (i === 6) return;                                   // opportunity: waiting for the manager's approval
    D.quoteAction(manager, qid, 'approve');
    if (i === 3) return;                                   // won on paper, customer has not confirmed yet
    const cid = D.createConfirmation(author, { quotation_id: qid, conf_date: cap(addDays(qd, 3)), po_number: `PO-${ri(40000, 99999)}`, remarks: NOTES.confirmation[i % 4] });
    if (i === 2) return;                                   // confirmation waiting for contract review
    D.confirmationAction(manager, cid, 'approve');
    const oid = D.createOrder(author, { project_id: pid, order_date: cap(addDays(qd, 5)), remarks: NOTES.order[i % 4] });
    for (const l of q.all('SELECT * FROM confirmation_lines WHERE confirmation_id=? ORDER BY id', cid)) D.addOrderItems(author, oid, [{ confirmation_line_id: l.id, quantity: l.quantity || 2, sched_start: addDays(TODAY, ri(3, 14)), sched_end: addDays(TODAY, ri(15, 24)), expected_report: addDays(TODAY, ri(26, 40)), performed_by: q.get("SELECT id FROM employees WHERE staff_type='Site' ORDER BY RANDOM() LIMIT 1").id }]);
    stage.not_started++;
  });

  // ======================= 4. datasets for performed activities =======================
  const field = q.all("SELECT * FROM equipment WHERE kind='Field' AND status='Active'");
  const todo = q.all(`SELECT i.* FROM order_items i WHERE i.actual_end IS NOT NULL AND i.service_group<>'SUP' AND NOT EXISTS (SELECT 1 FROM datasets d WHERE d.item_id=i.id) ORDER BY i.id`);
  let ds = 0;
  for (const it of todo) {
    if (ds >= 110) break;
    const link = q.get('SELECT equipment_id FROM activity_equipment WHERE item_id=? LIMIT 1', it.id);
    const e = (link && field.find((f) => f.id === link.equipment_id)) || field.find((f) => (f.methods || '').split(',').includes(it.service_group)) || field[ds % field.length];
    if (!e) continue;
    const s = E.synth(it.service_group, ['MAG', 'EM'].includes(it.service_group) ? 120 : ri(60, 110), rnd);
    const cols = s.columns.map((c) => ({ name: c.name, numeric: true }));
    const { stats, qc } = E.summarise(cols, s.rows);
    D.insertRow('datasets', { item_id: it.id, equipment_id: e.id, name: `Field export ${it.actual_end} · ${e.asset_tag}`, source: 'upload', format: 'comma', row_count: s.rows.length, columns: JSON.stringify(cols), stats: JSON.stringify(stats), qc: JSON.stringify(qc), data: JSON.stringify(s.rows), created_by: 'engineer.demo' });
    ds++;
  }

  // ======================= 5. documents =======================
  const skip = (n) => rnd() < n;     // leave a few records without paperwork on purpose
  for (const c of q.all('SELECT * FROM customers')) {
    attach('customer', c.id, 'VAT registration certificate.pdf', CAT('VAT'), 'VAT Registration Certificate', [`Taxpayer: ${c.name}`, `VAT number: ${c.tax_no || '300' + ri(100000000, 999999999) + '003'}`, 'Issued by: Zakat, Tax and Customs Authority', `Registered: ${c.registered || '2019-03-01'}`]);
    if (!q.get("SELECT 1 FROM files WHERE entity='customer' AND entity_id=? AND category='CR'", c.id) || !skip(0.15)) attach('customer', c.id, 'Commercial registration (CR).pdf', CAT('CR'), 'Commercial Registration', [`Company: ${c.name}`, `CR number: ${c.reg_no || '10' + ri(10000000, 99999999)}`, `City: ${nz(c.city)}`, 'Status: Active']);
    if (!skip(0.2)) attach('customer', c.id, 'Credit application (signed).pdf', CAT('Contract'), 'Credit Application', [`Applicant: ${c.name}`, `Requested credit limit: ${c.credit_limit || 100000} SAR`, `Terms: ${nz(c.terms) || 'Net 30'}`, 'Signed and stamped by the authorised signatory.']);
  }
  for (const p of q.all('SELECT p.*, c.name cname FROM projects p JOIN customers c ON c.id=p.customer_id')) {
    if (!q.get("SELECT 1 FROM files WHERE entity='project' AND entity_id=? AND category='Specification'", p.id)) attach('project', p.id, 'Project specification.pdf', CAT('Specification'), 'Project Specification', [`Project: ${p.name}`, `Client: ${p.cname}`, `Scope: ${nz(p.description)}`, `Location: ${nz(p.location)}`]);
    if (!skip(0.25)) attach('project', p.id, 'Site access permit.pdf', CAT('Permit'), 'Site Access Permit', [`Project: ${p.name}`, 'Valid for the survey period', 'Issued by the site authority']);
  }
  for (const qq of q.all("SELECT q.*, p.name pname FROM quotations q JOIN projects p ON p.id=q.project_id WHERE q.is_latest=1")) if (!skip(0.2)) attach('quotation', qq.id, 'Customer RFQ.pdf', CAT('RFQ'), 'Request for Quotation', [`Reference: ${nz(qq.inquiry_ref)}`, `Project: ${qq.pname}`, `Received via: ${nz(qq.inquiry_via)}`, `Date: ${qq.quote_date}`]);
  for (const c of q.all("SELECT * FROM confirmations WHERE status='approved'")) attach('confirmation', c.id, 'Customer purchase order.pdf', CAT('PO'), 'Purchase Order', [`PO number: ${nz(c.po_number)}`, `Confirmation: ${c.number}`, `Date: ${c.conf_date}`, 'Authorised by the customer procurement department.']);
  for (const d of q.all("SELECT * FROM deliveries WHERE status='approved'")) attach('delivery', d.id, 'Signed delivery receipt.pdf', CAT('Receipt'), 'Signed Delivery Receipt', [`Delivery: ${d.number}`, `Delivered: ${d.delivery_date}`, `Received by: ${nz(d.received_by)}`, 'Signature and stamp: on file']);
  for (const r of q.all("SELECT r.*, p.name pname FROM reports r JOIN projects p ON p.id=r.project_id WHERE r.status='approved'")) attach('report', r.id, `Report ${r.number}.pdf`, CAT('Report'), r.title || `Report ${r.number}`, [`Report no.: ${r.number}`, `Project: ${r.pname}`, `Date: ${r.report_date}`, `Summary: ${nz(r.summary).slice(0, 90)}`, 'Approved and issued by Alpha LIMS.'], 'manager.demo');
  for (const v of q.all("SELECT * FROM invoices WHERE status='approved'")) attach('invoice', v.id, `Tax invoice ${v.number}.pdf`, CAT('Invoice'), 'Tax Invoice', [`Invoice: ${v.number}`, `Date: ${v.inv_date}`, `Total incl. VAT: ${v.total} SAR`], 'finance.demo');
  for (const e of q.all('SELECT * FROM equipment')) {
    attach('equipment', e.id, `Manual - ${e.model || e.description}.pdf`, CAT('Manual'), `${e.description} - User Manual`, [`Asset tag: ${e.asset_tag}`, `Manufacturer: ${nz(e.manufacturer)}`, `Model: ${nz(e.model)}`, `Serial: ${nz(e.serial_no)}`]);
    if (e.cal_cert_no) attach('equipment', e.id, `Calibration certificate ${e.cal_cert_no}.pdf`, CAT('Certificate'), 'Calibration Certificate', [`Certificate: ${e.cal_cert_no}`, `Instrument: ${e.description}`, `Serial: ${nz(e.serial_no)}`, `Calibrated: ${nz(e.last_cal)}`, `Next due: ${nz(e.next_cal)}`, 'Traceable to national standards.']);
  }
  for (const s of q.all('SELECT * FROM samples')) if (!q.get("SELECT 1 FROM files WHERE entity='sample' AND entity_id=?", s.id)) attach('sample', s.id, 'Chain of custody form.pdf', CAT('Report'), 'Chain of Custody', [`Sample: ${s.code}`, `Type: ${nz(s.sample_type)}`, `Collected: ${nz(s.collected_at)}`, `Received: ${nz(s.received_at)}`, `Storage: ${nz(s.storage_location)}`], 'sara.m');
  for (const n of q.all('SELECT * FROM ncrs')) attach('ncr', n.id, 'Evidence and photos.pdf', CAT('Evidence'), `${n.code} - Evidence`, [`NCR: ${n.code}`, `Title: ${n.title}`, `Severity: ${nz(n.severity)}`, `Related: ${nz(n.related_entity)} #${nz(n.related_id)}`], 'checker.demo');
  for (const v of q.all('SELECT * FROM vehicles')) { attach('vehicle', v.id, 'Vehicle registration (Istimara).pdf', CAT('Registration'), 'Vehicle Registration', [`Vehicle: ${v.name}`, `Plate: ${nz(v.plate_no)}`, `Licence expiry: ${nz(v.license_expiry)}`]); if (!skip(0.1)) attach('vehicle', v.id, 'Insurance policy.pdf', CAT('Insurance'), 'Insurance Policy', [`Vehicle: ${v.name}`, `Insurer: ${nz(v.insurance_company)}`, `Policy: ${nz(v.insurance_no)}`, `Expiry: ${nz(v.insurance_expiry)}`]); }
  for (const e of q.all('SELECT * FROM employees')) { attach('employee', e.id, `CV - ${e.first_name} ${e.last_name}.pdf`, CAT('CV'), `${e.first_name} ${e.last_name} - Curriculum Vitae`, [`Title: ${nz(e.title)}`, `Department: ${nz(e.department)}`, `Certification: ${nz(e.certification)}`], 'demo'); if (e.certification) attach('employee', e.id, 'Professional certificate.pdf', 'Other', 'Professional Certificate', [`Holder: ${e.first_name} ${e.last_name}`, `Certification: ${e.certification}`], 'demo'); }
  setSetting('seed_v3', '1');
  console.log(`v3: files +${nFiles}, datasets +${ds}, new projects ${NEW.length}`);
});
const c = (t) => q.get(`SELECT COUNT(*) c FROM ${t}`).c;
console.log(`v3 data: files ${c('files')}, datasets ${c('datasets')}, payments ${c('payments')}, projects ${c('projects')}`);

// area seeds (seed4*.js): additive, idempotent, each guarded by its own settings flag (never call process.exit inside them)
for (const f of require('fs').readdirSync(__dirname).filter((x) => /^seed4.*\.js$/.test(x)).sort()) require('./' + f);
