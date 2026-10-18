'use strict';
// Re-plans the still-open activities around today so the schedule timeline, board and daily program are populated. Idempotent.
const { q, tx, getSetting, setSetting } = require('./db');
const E = require('./domain2');
const D = require('./domain');
if (getSetting('seed_v2b', '') === '1') { console.log('schedule sample data already present.'); process.exit(0); }
const today = D.today();
const crew = q.all("SELECT id FROM employees WHERE staff_type='Site' AND active=1 ORDER BY id").map((r) => r.id);
const eqs = q.all("SELECT * FROM equipment WHERE status='Active' AND kind='Field'");
const open = q.all("SELECT i.* FROM order_items i WHERE i.actual_end IS NULL AND i.quantity>0 ORDER BY i.id");
const busy = {}; // resource -> [[start,end]]
const free = (key, s, e) => !(busy[key] || []).some(([a, b]) => a <= e && s <= b);
const book = (key, s, e) => (busy[key] ||= []).push([s, e]);
let n = 0;
tx(() => {
  open.forEach((it, i) => {
    if (i % 8 === 0) return; // leave a few overdue on purpose so the alerts have something to show
    const dur = D.num(it.service_group === 'SUP' ? 1 : 1 + (i % 4));
    let start = E.addDays(today, ((i * 3) % 24) - 4);
    let end = E.addDays(start, dur);
    // find a free crew member
    let person = null;
    for (let k = 0; k < crew.length * 4 && !person; k++) { const p = crew[(i + k) % crew.length]; if (free('c' + p, start, end)) person = p; else if (k % crew.length === crew.length - 1) { start = E.addDays(start, 2); end = E.addDays(end, 2); } }
    person = person || crew[i % crew.length];
    book('c' + person, start, end);
    const started = start <= today;
    q.run('UPDATE order_items SET sched_start=?, sched_end=?, expected_report=?, performed_by=?, actual_start=? WHERE id=?', start, end, E.addDays(end, 10), person, started ? start : null, it.id);
    if (it.service_group !== 'SUP') {
      const pool = eqs.filter((e) => e.methods && e.methods.split(',').includes(it.service_group) && !/laptop/i.test(e.description));
      const pick = pool.find((e) => free('e' + e.id, start, end)) || null;
      if (pick) { book('e' + pick.id, start, end); q.run('DELETE FROM activity_equipment WHERE item_id=?', it.id); q.run("INSERT INTO activity_equipment(item_id,equipment_id,purpose,assigned_by) VALUES(?,?,'Primary instrument','engineer.demo')", it.id, pick.id); }
    }
    n++;
  });
  setSetting('seed_v2b', '1');
});
console.log(`re-planned ${n} open activities around today`);
require('./seed3');
