'use strict';
// v4a front-office demo data: completes the new customer / contact / project fields and fills the project tabs
// (specifications, templates, report rules, portal accounts, unbillable services). Idempotent: guarded by settings flag seed_v4a.
const { q, tx, getSetting, setSetting } = require('./db');
const X = require('./x-frontoffice');

function seedFrontOffice() {
  if (getSetting('seed_v4a', '') === '1') return console.log('v4a front-office data already present.');
  if (!q.get('SELECT 1 FROM customers LIMIT 1')) return console.log('v4a: run the base seed first.');
  let seed = 4141;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
  const pick = (a) => a[ri(0, a.length - 1)];
  const skip = (p) => rnd() < p;
  const blank = (v) => v == null || String(v).trim() === '';
  const fill = (table, row, vals) => {
    const ch = {};
    for (const [k, v] of Object.entries(vals)) if (v != null && blank(row[k])) ch[k] = v;
    if (Object.keys(ch).length) q.run(`UPDATE ${table} SET ${Object.keys(ch).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(ch), row.id);
  };
  const slug = (s) => String(s).toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 2).join('');

  tx(() => {
    if (blank(getSetting('lab_latitude', ''))) { setSetting('lab_latitude', '24.7136'); setSetting('lab_longitude', '46.6753'); setSetting('lab_name', 'Alpha Geophysical Services - Riyadh laboratory'); }

    // ----- customers -----
    const customers = q.all('SELECT * FROM customers ORDER BY id');
    customers.forEach((c, i) => fill('customers', c, {
      identity_type: c.has_identity ? (i % 9 === 4 ? 'CRN' : 'TIN') : null,
      account_no: skip(0.12) ? null : 'ACC-' + String(40100 + i * 7),
      legacy_no2: skip(0.72) ? null : 'OLD-' + String(2100 + i),
      website: skip(0.55) ? null : `www.${slug(c.name) || 'company'}.example`,
      notes: skip(0.9) ? null : pick(['Prefers email correspondence.', 'Payment follow-up through the finance office.', 'Frequent client: quote within 3 working days.', 'Site access letters are required before mobilisation.']),
    }));
    // two cash customers (taken from the potential leads)
    for (const c of q.all('SELECT c.* FROM customers c WHERE c.potential=1 ORDER BY c.id DESC LIMIT 2')) q.run("UPDATE customers SET is_cash=1, terms='Immediate' WHERE id=?", c.id);

    // ----- contacts -----
    for (const k of q.all('SELECT * FROM contacts ORDER BY id')) fill('contacts', k, { po_box: skip(0.6) ? null : String(ri(1000, 9999)), account_no: skip(0.7) ? null : 'CA-' + String(7000 + k.id) });

    // ----- projects -----
    const emps = q.all("SELECT id FROM employees WHERE active=1 AND staff_type='Office'").map((e) => e.id);
    const services = q.all("SELECT id, description FROM services WHERE service_group='SUP' AND active=1");
    const SPECS = [['ASTM D6432', 'GPR', 'Ground-penetrating radar survey practice; antenna frequency and line spacing to be agreed with the client.'], ['ASTM D6431', 'ERT', 'Direct current resistivity method; electrode spacing recorded on every profile.'],
      ['ASTM D5777', 'SRT', 'Seismic refraction method; first-break picks reviewed by a second geophysicist.'], ['ASTM D7128', 'MASW', 'Surface-wave method; Vs30 reported for each spread.'],
      ['ASTM D6429', null, 'Selection of surface geophysical methods agreed in the survey plan.'], ['ISO/IEC 17025', null, 'All reported results traceable to calibrated instruments.'], ['Client HSE plan', null, 'Toolbox talk and permit to work before mobilisation.']];
    const TEMPL = ['Standard', 'Bilingual (EN/AR)', 'Detailed with photos', 'Compact'];
    const projects = q.all('SELECT p.*, c.discount cdisc, c.is_cash ccash, c.name cname FROM projects p JOIN customers c ON c.id=p.customer_id ORDER BY p.id');
    const types = new Map(q.all('SELECT id, type FROM customers').map((c) => [c.id, c.type]));
    const byType = (t) => q.all('SELECT id FROM customers WHERE type=?', t).map((r) => r.id);
    const clients = byType('Governmental').concat(byType('Private'));
    let ptn = 0;
    projects.forEach((p, i) => {
      let started = p.date_started;
      if (p.date_completed && started && p.date_completed < started) { started = new Date(new Date(p.date_completed + 'T00:00:00Z').getTime() - ri(20, 90) * 864e5).toISOString().slice(0, 10); q.run('UPDATE projects SET date_started=? WHERE id=?', started, p.id); }
      const dist = p.latitude != null && p.longitude != null ? X.distanceFromLab(p.latitude, p.longitude) : null;
      fill('projects', p, {
        bi_no: skip(0.55) ? null : String(ri(100000, 999999)), date_registered: started || String(p.created_at).slice(0, 10), discount: p.cdisc || 0,
        origin_location: skip(0.12) ? 'Laboratory' : 'Geophysical in-situ', int_pm: emps.length && !skip(0.35) ? pick(emps) : null,
        int_account: skip(0.6) ? null : pick(['GPH-OPS', 'GPH-RND', 'GEO-OPS']),
        distance_m: dist && dist.distance_m, drive_minutes: dist && dist.drive_minutes, distance_at: dist && '2026-10-18 09:00',
      });
      if (p.ccash || (p.opportunity && i % 11 === 0)) q.run('UPDATE projects SET is_cash=1, cash_name=?, cash_trn=?, cash_address=? WHERE id=? AND is_cash=0', 'Walk-in client – ' + p.name.slice(0, 30), '3' + String(ri(10000000000, 99999999999)) + '003', p.location, p.id);
      if (i % 9 === 3) q.run('UPDATE projects SET site_laboratory=1 WHERE id=?', p.id);
      if (!p.opportunity && i % 5 !== 2) q.run('UPDATE projects SET portal_enabled=1 WHERE id=?', p.id);
      if (blank(p.major_client)) q.run("UPDATE projects SET major_client='Any' WHERE id=?", p.id);
      // extra parties
      if (!q.get("SELECT 1 FROM project_parties WHERE project_id=? AND role='Project client'", p.id) && i % 5 === 1 && clients.length) q.run("INSERT INTO project_parties(project_id,role,customer_id) VALUES(?,?,?)", p.id, 'Project client', pick(clients));
      if (!q.get("SELECT 1 FROM project_parties WHERE project_id=? AND role='PMC'", p.id) && i % 8 === 5) { const cs = byType('Consultant'); if (cs.length) q.run("INSERT INTO project_parties(project_id,role,customer_id) VALUES(?,?,?)", p.id, 'PMC', pick(cs)); }
      // specifications
      if (!q.get('SELECT 1 FROM project_specs WHERE project_id=?', p.id) && !skip(0.3)) for (const s of [...SPECS].sort(() => rnd() - 0.5).slice(0, ri(1, 3))) q.run('INSERT INTO project_specs(project_id,standard,applies_to,requirement,mandatory) VALUES(?,?,?,?,?)', p.id, s[0], s[1], s[2], skip(0.5) ? 1 : 0);
      // templates
      if (!q.get('SELECT 1 FROM project_templates WHERE project_id=?', p.id)) {
        q.run("INSERT INTO project_templates(project_id,kind,template,language) VALUES(?,?,?,?)", p.id, 'Quotation', 'Standard', 'English');
        q.run("INSERT INTO project_templates(project_id,kind,template,language,notes) VALUES(?,?,?,?,?)", p.id, 'Report', pick(TEMPL), i % 7 === 0 ? 'Bilingual' : 'English', i % 7 === 0 ? 'Client requires Arabic summary page' : null);
        if (!skip(0.5)) q.run("INSERT INTO project_templates(project_id,kind,template,language) VALUES(?,?,?,?)", p.id, 'Invoice', 'Standard', 'English');
      }
      // report rules
      if (!q.get('SELECT 1 FROM project_report_rules WHERE project_id=?', p.id)) q.run('INSERT INTO project_report_rules(project_id,header_text,footer_text,stamp,numbering_note,language,paper,include_photos,include_raw_data,client_signature,disclaimer) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        p.id, 'Alpha Geophysical Services', 'This report shall not be reproduced except in full without written approval of the laboratory.', skip(0.8) ? 'Approved stamp' : 'None', 'Reports are numbered automatically per order (ALP-R-yy-nnnnn).', i % 7 === 0 ? 'Bilingual' : 'English', 'A4', skip(0.5) ? 1 : 0, skip(0.7) ? 1 : 0, skip(0.8) ? 0 : 1, 'Interpretation is based on the data acquired at the time of the survey.');
      // unbillable services (free of charge on selected projects)
      if (i % 12 === 6 && services.length && !q.get('SELECT 1 FROM project_unbillable WHERE project_id=?', p.id)) for (const s of services.slice(0, 2)) q.run('INSERT INTO project_unbillable(project_id,service_id,description) VALUES(?,?,?)', p.id, s.id, s.description);
      // portal accounts
      if (!q.get('SELECT 1 FROM project_portal_accounts WHERE project_id=?', p.id) && (p.portal_enabled || (!p.opportunity && i % 5 !== 2))) {
        const own = q.get("SELECT customer_id FROM project_parties WHERE project_id=? AND role='Owner'", p.id);
        const parties = [['Customer', p.customer_id], ...(own ? [['Owner', own.customer_id]] : [])];
        for (const [party, cid] of parties) {
          const k = q.get('SELECT name, email FROM contacts WHERE customer_id=? AND email IS NOT NULL ORDER BY id LIMIT 1', cid);
          if (k) { q.run('INSERT INTO project_portal_accounts(project_id,party,customer_id,name,email,access,active) VALUES(?,?,?,?,?,?,?)', p.id, party, cid, k.name, k.email, party === 'Customer' ? 'View & download' : 'View', skip(0.12) ? 0 : 1); ptn++; }
        }
      }
    });
    setSetting('seed_v4a', '1');
    console.log(`v4a front office: ${customers.length} customers, ${projects.length} projects, ${ptn} portal accounts`);
  });
}
module.exports = { seedFrontOffice };
seedFrontOffice();
