'use strict';
// Area C1 sample data: order window fields, team, published contacts, service-line details, report results and history.
// Idempotent (flag seed_v4c1); fills only EMPTY columns; a realistic share of orders is left deliberately incomplete.
const { q, tx, getSetting, setSetting } = require('./db');

const blank = (v) => v == null || String(v).trim() === '';
const fill = (table, row, vals) => {
  const ch = {};
  for (const [k, v] of Object.entries(vals)) if (v != null && blank(row[k])) ch[k] = v;
  if (Object.keys(ch).length) q.run(`UPDATE ${table} SET ${Object.keys(ch).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(ch), row.id);
};
const addDays = (iso, n) => new Date(new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
// stable pseudo-random from an id so reruns / other databases give the same mix
const h = (n, salt = 0) => { let x = (n * 2654435761 + salt * 40503) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const pick = (arr, n, salt) => arr[Math.floor(h(n, salt) * arr.length)];

function run() {
  if (getSetting('seed_v4c1', '') === '1') return;
  if (!q.get('SELECT 1 FROM orders LIMIT 1')) return; // nothing to enrich (fresh empty database)
  const staff = q.all("SELECT id FROM employees WHERE active=1 AND staff_type='Site'").map((e) => e.id);
  const office = q.all("SELECT id FROM employees WHERE active=1 AND staff_type<>'Site'").map((e) => e.id);
  const cycles = ['[REPORT]: Standard (Check > Final approval)', '[REPORT]: Single-step approval'];
  const footers = ['Results relate only to the tested items. Reproduction of this report in part is not permitted without written approval.', 'Prepared under the laboratory quality system. Please contact the project manager for clarification.'];
  const hse = ['Site induction and PPE are mandatory. Permit-to-work is required before any intrusive survey.', 'Work at height and confined-space entry are not part of this scope.', 'Daily toolbox talk before mobilization; emergency contact posted at the site office.'];
  const permits = ['Site access permit issued by the client security office (valid for the survey window).', 'Entry gate pass for crew and vehicles; escort required in the plant area.', 'Right-of-way letter from the municipality; traffic control plan approved.'];
  const coord = ['Confirm utilities clearance with the client one day before mobilization. Daily progress update to the PMC by 16:00.', 'Survey window agreed with the contractor; access to the area is possible only outside the working shift of the main contractor.', 'Client representative to join the kick-off meeting on site.'];

  tx(() => {
    for (const o of q.all('SELECT o.*, p.name pname, p.code pcode, p.customer_id, c.terms, c.discount FROM orders o JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id')) {
      const k = o.id, complete = h(k, 1) > 0.18; // ~18 % of orders stay partly empty on purpose
      const yy = String(o.order_date).slice(2, 4);
      const win = q.get('SELECT MIN(sched_start) a, MAX(COALESCE(sched_end, sched_start)) b, MAX(expected_report) e FROM order_items WHERE order_id=?', o.id);
      const parties = Object.fromEntries(q.all('SELECT role, customer_id FROM project_parties WHERE project_id=?', o.project_id).map((r) => [r.role, r.customer_id]));
      const contacts = q.all('SELECT id FROM contacts WHERE customer_id=? OR project_id=? ORDER BY id', o.customer_id, o.project_id).map((r) => r.id);
      const sup = staff.length ? pick(staff, k, 2) : null;
      const vals = {
        internal_no: `INT-${yy}-${String(k).padStart(4, '0')}`, project_no: o.pcode, project_details: o.pname, payment_terms: o.terms || 'Immediate', currency: 'SAR',
        contractor_id: parties.Contractor, consultant_id: parties.Consultant, owner_id: parties.Owner,
      };
      if (complete) {
        Object.assign(vals, {
          exp_report_date: win.e || addDays(o.order_date, 30), rfi_wir: h(k, 3) > 0.35 ? `${h(k, 4) > 0.5 ? 'RFI' : 'WIR'}-${String(100 + (k % 90)).padStart(4, '0')}` : null,
          footer: pick(footers, k, 5), customer_contact_id: contacts[0] || null, client_contact_id: null, supervisor_id: sup,
          additional_info: `Client reference: ${o.pcode}. Work to be performed according to the approved confirmation and method statement.`,
          special_requirements: h(k, 6) > 0.5 ? 'Report in English; raw data to be delivered with the final report.' : null, hse_notes: pick(hse, k, 7),
          mobilization_start: win.a ? addDays(win.a, -2) : null, mobilization_end: win.b ? addDays(win.b, 1) : null,
          access_permits: h(k, 8) > 0.3 ? pick(permits, k, 9) : null, permit_expiry: win.b ? addDays(win.b, 14) : null, coordination_notes: pick(coord, k, 10),
          equipment_plan: 'Field instruments and accessories per method (see activity equipment assignments). Spare batteries and a backup cable set on site.',
          access_notes: h(k, 11) > 0.6 ? 'Gate 2 for light vehicles; heavy vehicles by prior appointment.' : null, site_contact_id: contacts[1] || contacts[0] || null,
        });
      }
      fill('orders', o, vals);
      // published contacts and team
      if (complete && contacts.length && !q.get('SELECT 1 FROM order_contacts WHERE order_id=?', o.id)) {
        contacts.slice(0, h(k, 12) > 0.5 ? 2 : 1).forEach((cid, i) => q.run('INSERT OR IGNORE INTO order_contacts(order_id,contact_id,role,publish_reports,created_by) VALUES(?,?,?,?,?)', o.id, cid, i ? 'Invoice recipient' : 'Report recipient', i ? 0 : 1, 'system'));
      }
      if (!q.get('SELECT 1 FROM order_team WHERE order_id=?', o.id)) {
        const perf = q.all('SELECT DISTINCT performed_by id FROM order_items WHERE order_id=? AND performed_by IS NOT NULL', o.id).map((r) => r.id);
        const ids = [...new Set([...(complete && sup ? [sup] : []), ...perf])].slice(0, 5);
        ids.forEach((eid, i) => q.run('INSERT OR IGNORE INTO order_team(order_id,employee_id,role,from_date,to_date,created_by) VALUES(?,?,?,?,?,?)', o.id, eid, eid === sup && complete ? 'Supervisor' : i % 3 === 2 ? 'Operator' : 'Field engineer', win.a || o.order_date, win.b || null, 'system'));
        if (complete && office.length) q.run('INSERT OR IGNORE INTO order_team(order_id,employee_id,role,created_by) VALUES(?,?,?,?)', o.id, pick(office, k, 13), 'Project coordinator', 'system');
      }
    }

    // service lines
    for (const it of q.all('SELECT i.*, s.code scode, s.location slocation, s.generate_report gr FROM order_items i LEFT JOIN services s ON s.id=i.service_id')) {
      const sup = q.get('SELECT supervisor_id s FROM orders WHERE id=?', it.order_id)?.s;
      fill('order_items', it, {
        alt_service_id: it.scode, location: it.slocation || 'In-situ', sub_location: it.slocation || 'In-situ',
        remarks: h(it.id, 20) > 0.8 ? 'Line profile as marked on the site layout drawing.' : null, internal_remarks: h(it.id, 21) > 0.85 ? 'Check instrument calibration before mobilization.' : null,
        report_title: it.actual_end ? it.description : null, report_date_set: it.expected_report || (it.actual_end ? addDays(it.actual_end, 5) : null), scheduled_by: it.sched_start ? sup : null,
      });
      if (it.priority == null) q.run('UPDATE order_items SET priority=500 WHERE id=?', it.id);
      if (it.gr === 0) q.run('UPDATE order_items SET reportable=0 WHERE id=?', it.id);
    }

    // reports: result, author, cycle, history
    const withPdf = new Set(q.all("SELECT entity_id id FROM files WHERE entity='report' AND (mime='application/pdf' OR lower(name) LIKE '%.pdf')").map((r) => r.id));
    for (const r of q.all('SELECT * FROM reports')) {
      const user = (u) => u || 'system';
      fill('reports', r, {
        pass_fail: r.status === 'approved' || r.status === 'checked' ? (h(r.id, 30) > 0.12 ? 'Pass' : 'Fail') : null, cycle_used: pick(cycles, r.id, 31),
        reported_by: (q.get('SELECT full_name FROM users WHERE username=?', r.created_by) || {}).full_name || r.created_by, report_kind: withPdf.has(r.id) ? 'pdf' : 'written',
      });
      if (!q.get('SELECT 1 FROM report_events WHERE report_id=?', r.id)) {
        const ev = (a, who, at, note) => q.run('INSERT INTO report_events(report_id,action,username,at,note) VALUES(?,?,?,?,?)', r.id, a, user(who), at || r.created_at, note || null);
        ev('create', r.created_by, r.created_at);
        if (r.submitted_at) ev('submit', r.submitted_by, r.submitted_at);
        if (r.checked_at) ev('check', r.checked_by, r.checked_at);
        if (r.approved_at) ev('approve', r.approved_by, r.approved_at);
        if (r.status === 'declined') ev('decline', r.declined_by, r.submitted_at || r.created_at, r.decline_reason);
      }
    }
  });
  setSetting('seed_v4c1', '1');
  console.log('v4c1 data: orders, team, published contacts, service-line details and report history completed');
}
run();
module.exports = run;
