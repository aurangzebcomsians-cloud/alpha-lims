'use strict';
// Area D sample data (activity screens + dashboards): structure/location per activity, order locations, pass/fail results, authority-upload history and the monthly sales target.
// Idempotent (flag seed_v4d); fills only EMPTY columns; some records stay deliberately incomplete.
const { db, q, tx, getSetting, setSetting } = require('./db');

const blank = (v) => v == null || String(v).trim() === '';
const h = (n, salt = 0) => { let x = (n * 2654435761 + salt * 40503) >>> 0; x ^= x >>> 13; x = Math.imul(x, 1274126177) >>> 0; return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const pick = (arr, n, salt) => arr[Math.floor(h(n, salt) * arr.length)];
const colsOf = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);

function run() {
  if (getSetting('seed_v4d', '') === '1') return;
  if (!q.get('SELECT 1 FROM orders LIMIT 1')) return;
  const structures = ['Foundation raft - Block A', 'Pile cap P-12', 'Retaining wall RW-3', 'Embankment km 4+200', 'Basement slab level B2', 'Access road chainage 1+500', 'Tank farm T-04', 'Bridge pier P2', 'Tunnel portal east', 'Landfill cell 3'];
  const labs = q.all("SELECT name FROM masters WHERE kind='laboratory' AND active=1 ORDER BY id").map((x) => x.name);
  const authorities = ['Municipality / local authority', 'Ministry of Transport', 'Civil Defence', 'Customer portal'];
  tx(() => {
    if (colsOf('order_items').includes('structure_location')) {
      for (const it of q.all('SELECT id, structure_location FROM order_items')) if (blank(it.structure_location) && h(it.id, 41) > 0.14) q.run('UPDATE order_items SET structure_location=? WHERE id=?', pick(structures, it.id, 42), it.id);
    }
    if (colsOf('orders').includes('order_location') && labs.length) {
      for (const o of q.all('SELECT id, order_location FROM orders')) if (blank(o.order_location) && h(o.id, 43) > 0.1) q.run('UPDATE orders SET order_location=? WHERE id=?', pick(labs.filter((l) => !/Calibration/.test(l)), o.id, 44), o.id);
    }
    if (colsOf('reports').includes('pass_fail')) {
      for (const r of q.all("SELECT id, status, pass_fail FROM reports WHERE status IN ('approved','checked')")) if (blank(r.pass_fail) && h(r.id, 45) > 0.08) q.run('UPDATE reports SET pass_fail=? WHERE id=?', h(r.id, 46) > 0.12 ? 'Pass' : 'Fail', r.id);
    }
    // authority upload history: about a third of the older approved reports were uploaded; a few still wait for completion
    const old = q.all("SELECT id, approved_at FROM reports WHERE status='approved' AND approved_at <= date('now','-20 day') AND auth_status IS NULL ORDER BY id");
    let n = 0;
    for (const r of old) {
      if (h(r.id, 47) > 0.34) continue;
      const waiting = h(r.id, 48) > 0.8, rejected = !waiting && h(r.id, 49) > 0.93;
      const status = waiting ? 'Submitted' : rejected ? 'Rejected' : 'Accepted';
      const up = String(r.approved_at).slice(0, 10) + ' 10:15:00';
      const auth = pick(authorities, r.id, 50), ref = `AUTH-${String(1000 + r.id)}`;
      q.run('UPDATE reports SET auth_status=?, auth_uploaded_at=?, auth_uploaded_by=?, auth_ref=? WHERE id=?', status, up, 'manager.demo', ref, r.id);
      q.run('INSERT INTO authority_uploads(batch,report_id,authority,status,ref,uploaded_by,uploaded_at,completed_by,completed_at) VALUES(?,?,?,?,?,?,?,?,?)', `UP-${up.slice(2, 10).replace(/-/g, '')}-${++n}`, r.id, auth, status, ref, 'manager.demo', up, waiting ? null : 'manager.demo', waiting ? null : String(r.approved_at).slice(0, 10) + ' 15:40:00');
    }
    if (blank(getSetting('monthly_sales_target', ''))) {
      const x = q.get('SELECT COALESCE(SUM(i.quantity*i.unit_price),0) t, COUNT(DISTINCT substr(o.order_date,1,7)) m FROM order_items i JOIN orders o ON o.id=i.order_id');
      if (x.m) setSetting('monthly_sales_target', String(Math.max(1000, Math.round((x.t / x.m) * 1.1 / 1000) * 1000)));
    }
  });
  setSetting('seed_v4d', '1');
  console.log('v4d data: activity structure/locations, pass/fail, authority uploads and sales target filled');
}
run();
module.exports = run;
