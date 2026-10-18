'use strict';
// v2 sample data. Idempotent and additive: it never wipes existing records.  Usage: node server/seed2.js [--force]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { q, tx, number, plainNumber, getSetting, setSetting, DATA_DIR } = require('./db');
const D = require('./domain');
const E = require('./domain2');
const L = require('./domain3');
const X = require('./domain4');

if (getSetting('seed_v2', '') === '1' && !process.argv.includes('--force')) { console.log('v2 sample data already present.'); process.exit(0); }
if (!q.get('SELECT 1 FROM users LIMIT 1')) { console.log('Run the base seed first.'); process.exit(1); }

let seed = 77123;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
const pick = (a) => a[ri(0, a.length - 1)];
const sample = (a, n) => { const c = [...a], o = []; while (o.length < n && c.length) o.push(c.splice(ri(0, c.length - 1), 1)[0]); return o; };
const rf = (a, b, d = 2) => Math.round((a + rnd() * (b - a)) * 10 ** d) / 10 ** d;
const TODAY = D.today();
const addDays = E.addDays;
const cap = (d) => (d > TODAY ? TODAY : d);
const ts = (d, h = 9, m = 0) => `${d} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
const user = (name) => q.get('SELECT * FROM users WHERE username=?', name);
const admin = { ...user('demo'), full_name: 'Demo Administrator' };
const engineer = user('engineer.demo'), manager = user('manager.demo'), checker = user('checker.demo');
const crew = q.all("SELECT id FROM employees WHERE staff_type='Site' ORDER BY id").map((r) => r.id);
const allEmp = q.all('SELECT id FROM employees WHERE active=1').map((r) => r.id);
const empName = (id) => { const e = q.get('SELECT first_name, last_name FROM employees WHERE id=?', id); return e ? `${e.first_name} ${e.last_name}` : ''; };

tx(() => {
  // ---------- users <-> employees ----------
  for (const [u, e] of [['manager.demo', 1], ['checker.demo', 2], ['engineer.demo', 3], ['ahmed.k', 4], ['sara.m', 5], ['nadia.r', 6], ['finance.demo', 13], ['demo', 1]]) q.run('UPDATE users SET employee_id=? WHERE username=?', e, u);

  // ---------- masters ----------
  const M = (kind, o) => D.insertRow('masters', { kind, created_by: 'demo', ...o });
  for (const [n, a, c, city, cat] of [['Terra Instruments Trading', 'تيرا للأدوات', 'Fahad Al-Sudairi', 'Riyadh', 'Equipment'], ['Gulf Calibration Services', 'الخليج للمعايرة', 'Maha Al-Zahrani', 'Dammam', 'Calibration lab'], ['Najd Lab Supplies', 'نجد للمستلزمات', 'Reem Haddad', 'Riyadh', 'Consumables'], ['Red Sea Fleet Rentals', 'البحر الأحمر للتأجير', 'Talal Khoury', 'Jeddah', 'Transport'],
    ['Hijaz Drilling Subcontractors', 'الحجاز للحفر', 'Adel Nasser', 'Madinah', 'Subcontractor'], ['Pinnacle Survey Spares', null, 'Samir Abu Dahab', 'Dubai', 'Equipment'], ['Eastern Safety Gear', null, 'Noura Al-Qahtani', 'Al Khobar', 'Consumables'], ['Oasis Reagents Co.', null, 'Haifa Al-Shehri', 'Jubail', 'Consumables']])
    M('supplier', { name: n, arabic_name: a, contact: c, phone: '05' + ri(10000000, 99999999), email: `sales@${n.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 12)}.example`, city, country: 'Saudi Arabia', category: cat, address: `${ri(10, 99)} Industrial Area, ${city}` });
  for (const [n, c, w] of [['TerraSense', 'Germany', 'terrasense.example'], ['GeoSonic', 'Canada', 'geosonic.example'], ['Magnus Instruments', 'United Kingdom', 'magnus.example'], ['Vertex Surveying', 'Switzerland', 'vertex.example'], ['LabMaster Testing', 'Italy', 'labmaster.example'], ['Aqua Probe', 'USA', 'aquaprobe.example']]) M('manufacturer', { name: n, country: c, website: w, contact: 'Sales desk', email: `info@${w}` });
  for (const [n, cat, city] of [['Wadi Hanifa Quarry', 'Quarry', 'Riyadh'], ['Sudair Borrow Pit', 'Borrow pit', 'Sudair'], ['Jubail Ready-Mix Plant', 'Batching plant', 'Jubail'], ['Dammam Asphalt Plant', 'Asphalt plant', 'Dammam'], ['Red Sea Aggregates', 'Supplier', 'Jeddah'], ['Tabuk Sand Stockpile', 'Stockpile', 'Tabuk']]) M('material_source', { name: n, category: cat, city, address: `${city} industrial zone`, contact: 'Plant manager', notes: 'Approved source' });
  M('business_unit', { code: 'ALP-RUH', name: 'Alpha Riyadh', address: 'King Fahd Road, Riyadh', phone: '+966 11 555 0142', email: 'riyadh@alpha.example' });
  M('business_unit', { code: 'ALP-DMM', name: 'Alpha Eastern Province', address: 'Dammam 2nd Industrial City', phone: '+966 13 555 0177', email: 'dammam@alpha.example' });
  for (const [n, cat] of [['Main Geophysics Laboratory', 'Laboratory'], ['Core Store', 'Core store'], ['Sample Reception & Store', 'Sample store'], ['Calibration Room', 'Calibration room'], ['Site Office – NEOM', 'Site office']]) M('laboratory', { name: n, category: cat, address: 'Riyadh HQ', contact: 'Lab manager' });
  for (const [c, n] of [['GEO', 'Geophysical'], ['GTE', 'Geotechnical'], ['MAT', 'Materials Testing']]) M('department', { code: c, name: n, contact: 'Head of department' });
  for (const [n, cat] of [['Proposal for Geophysical', 'Quotation'], ['Proposal for Materials', 'Quotation'], ['Proposal for Geotechnical', 'Quotation'], ['Geophysical Testing', 'Order'], ['Materials Testing', 'Order'], ['Calibration certificate', 'File']]) M('category', { name: n, category: cat });
  for (const [c, n, r] of [['SAR', 'Saudi Riyal', 1], ['USD', 'US Dollar', 3.75], ['EUR', 'Euro', 4.05], ['AED', 'UAE Dirham', 1.02], ['JOD', 'Jordanian Dinar', 5.29]]) M('currency', { code: c, name: n, value: r });
  for (const [n, c] of [['ERT field data sheet', 'ERT'], ['GPR field data sheet', 'GPR'], ['MASW survey report template', 'MASW'], ['Seismic refraction report template', 'SRT'], ['Quotation – standard layout', 'Quotation'], ['Delivery receipt – standard', 'Delivery'], ['Sample test report', 'Sample report'], ['Tax invoice – ZATCA layout', 'Invoice']]) M('template', { name: n, category: c, notes: 'Controlled template v1.0' });
  for (const [n, c] of [['Rack A / Shelf 1', 'Shelf'], ['Rack A / Shelf 2', 'Shelf'], ['Rack A / Shelf 3', 'Shelf'], ['Rack B / Shelf 1', 'Shelf'], ['Rack B / Shelf 2', 'Shelf'], ['Core tray bay 1', 'Core tray'], ['Core tray bay 2', 'Core tray'], ['Core tray bay 3', 'Core tray'], ['Cold room – Freezer 1', 'Freezer'], ['Cold room – Freezer 2', 'Freezer'], ['Hazard cabinet H1', 'Cabinet'], ['Curing tank area', 'Rack']]) M('storage_location', { name: n, category: c });
  const STORAGE = q.all("SELECT name FROM masters WHERE kind='storage_location' ORDER BY id").map((r) => r.name);

  // ---------- equipment: methods, lab instruments, history, connections ----------
  const methodMap = [[/Resistivity meter/, 'ERT,VES,IP'], [/Multi-electrode/, 'ERT,IP'], [/Seismograph/, 'MASW,SRT,XHS'], [/Geophone/, 'MASW,SRT,XHS'], [/GPR/, 'GPR'], [/magnetometer/i, 'MAG'], [/EM utility|conductivity/i, 'EM'], [/gravimeter/i, 'GRAV'],
    [/seismometer/i, 'HVSR,MASW'], [/RTK/, 'SUP'], [/Borehole/, 'BHL'], [/laptop/i, 'ERT,GPR,MASW,SRT,VES,IP,EM,MAG,GRAV,HVSR,BHL,XHS']];
  for (const e of q.all('SELECT id, description FROM equipment')) { const m = methodMap.find(([re]) => re.test(e.description)); q.run("UPDATE equipment SET methods=?, kind='Field' WHERE id=?", m ? m[1] : null, e.id); }
  const LAB = [
    ['Compression testing machine 2000 kN', 'CT-2000', 'LabMaster Testing', 12, 'Unconfined compressive strength,Point load strength index', 'Main Geophysics Laboratory'],
    ['Analytical balance 0.001 g', 'AB-220', 'LabMaster Testing', 12, 'Bulk density,Specific gravity,Moisture content', 'Main Geophysics Laboratory'],
    ['Drying oven 250 °C', 'DO-250', 'LabMaster Testing', 12, 'Moisture content', 'Main Geophysics Laboratory'],
    ['pH / EC / TDS multimeter', 'PH-3C', 'Aqua Probe', 6, 'pH,Electrical conductivity,Total dissolved solids', 'Main Geophysics Laboratory'],
    ['Chloride & sulfate titration set', 'TS-10', 'Aqua Probe', 12, 'Chloride,Sulfate', 'Main Geophysics Laboratory'],
    ['Soil resistivity test box', 'SR-4', 'TerraSense', 12, 'Soil electrical resistivity', 'Main Geophysics Laboratory'],
    ['Ultrasonic pulse velocity tester', 'UPV-54', 'LabMaster Testing', 12, 'Ultrasonic P-wave velocity', 'Main Geophysics Laboratory'],
    ['Magnetic susceptibility meter', 'MS-3', 'Magnus Instruments', 12, 'Magnetic susceptibility', 'Main Geophysics Laboratory'],
    ['Nuclear density gauge', 'NDG-3430', 'LabMaster Testing', 12, 'nuclear_gauge,density_gauge', 'Site vehicle 1'],
    ['Sand cone apparatus set', 'SC-6', 'LabMaster Testing', 12, 'sand_cone', 'Main store'],
  ];
  LAB.forEach(([desc, model, mf, freq, methods, loc], i) => {
    const lastCal = addDays(TODAY, i === 2 ? -400 : i === 5 ? -340 : -ri(20, 200));
    D.saveEquipment(admin, { description: desc, model, manufacturer: mf, serial_no: 'LB' + ri(100000, 999999), alt_id: `LAB-${String(i + 1).padStart(3, '0')}`, kind: i >= 8 ? 'Field' : 'Laboratory', methods, department: 'Geophysical', custodian: pick(allEmp), location: loc, status: 'Active', supplier: 'Terra Instruments Trading',
      purchase_date: addDays(lastCal, -ri(100, 700)), purchase_price: ri(5, 120) * 1000, in_service_date: addDays(lastCal, -60), cal_method: 'ISO/IEC 17025 accredited lab', last_cal: lastCal, cal_freq_months: freq, cal_cert_no: 'CAL-' + ri(30000, 39999), cal_status: 'Calibrated', last_maint: addDays(lastCal, 20), maint_freq_months: 6 });
  });
  // history of calibration / maintenance events (newest event = current last_cal)
  const addMonths = E.addMonths;
  for (const e of q.all('SELECT * FROM equipment ORDER BY id')) {
    const freq = e.cal_freq_months || 12;
    const n = ri(2, 3);
    for (let k = n - 1; k >= 0; k--) {
      const date = k === 0 ? e.last_cal : addMonths(e.last_cal, -freq * k);
      if (!date) continue;
      D.insertRow('equipment_events', { equipment_id: e.id, kind: 'calibration', event_date: date, due_date: addMonths(date, freq), performed_by: pick(['Gulf Calibration Services', 'TerraSense service centre', 'Terra Instruments Trading']), vendor: 'Accredited lab', cert_no: k === 0 ? e.cal_cert_no : 'CAL-' + ri(20000, 39999), result: k === 1 && rnd() < 0.15 ? 'adjusted' : 'pass', cost: ri(8, 40) * 100, notes: k === 0 ? 'Within tolerance' : null, created_by: 'manager.demo', created_at: ts(date, 10) });
    }
    if (e.last_maint) D.insertRow('equipment_events', { equipment_id: e.id, kind: 'maintenance', event_date: e.last_maint, due_date: e.next_maint, performed_by: empName(e.custodian), result: 'completed', notes: 'Cleaned, firmware check, connector inspection', created_by: 'engineer.demo', created_at: ts(e.last_maint, 14) });
    if (rnd() < 0.2) D.insertRow('equipment_events', { equipment_id: e.id, kind: 'repair', event_date: addDays(e.last_cal, -ri(40, 120)), performed_by: 'Vendor service', result: 'returned to service', cost: ri(5, 30) * 100, notes: 'Replaced cable connector', created_by: 'manager.demo' });
  }
  const eqs = q.all('SELECT * FROM equipment');
  const eqByMethod = (grp) => eqs.filter((e) => e.kind === 'Field' && e.methods && e.methods.split(',').includes(grp) && e.status === 'Active');
  // a couple of instruments in repair / failed calibration for realism
  const rep = eqs.find((e) => /Proton/.test(e.description)); if (rep) { q.run("UPDATE equipment SET status='Under repair' WHERE id=?", rep.id); D.insertRow('equipment_events', { equipment_id: rep.id, kind: 'repair', event_date: addDays(TODAY, -9), performed_by: 'Magnus service centre', result: 'in repair', notes: 'Sensor drift, sent to manufacturer', created_by: 'manager.demo' }); }

  // ---------- activity <-> equipment ----------
  const items = q.all("SELECT i.*, o.project_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.service_group<>'SUP' ORDER BY i.id");
  const laptops = eqs.filter((e) => /laptop/i.test(e.description));
  const assigned = [];
  for (const it of items) {
    if (!it.actual_end && !it.sched_start) continue;
    const pool = eqByMethod(it.service_group).filter((e) => !/laptop/i.test(e.description));
    if (!pool.length) continue;
    const picks = sample(pool, Math.min(pool.length, ri(1, 2)));
    if (laptops.length && rnd() < 0.6) picks.push(pick(laptops));
    for (const e of picks) { q.run('INSERT OR IGNORE INTO activity_equipment(item_id,equipment_id,purpose,assigned_by,assigned_at) VALUES(?,?,?,?,?)', it.id, e.id, /laptop/i.test(e.description) ? 'Data logging' : 'Primary instrument', 'engineer.demo', ts(it.sched_start || it.actual_start || TODAY, 8)); }
    assigned.push({ it, eq: picks });
  }

  // ---------- field datasets (instrument + upload) ----------
  const live = eqs.filter((e) => /Resistivity meter 10|Seismograph 24|GPR control/.test(e.description));
  let dsCount = 0;
  for (const { it, eq } of assigned) {
    if (!it.actual_end || rnd() > 0.42 || dsCount >= 75) continue;
    const e = eq[0];
    const n = ['MAG', 'EM'].includes(it.service_group) ? 120 : ri(60, 110);
    const s = E.synth(it.service_group, n, rnd);
    const cols = s.columns.map((c) => ({ name: c.name, numeric: true }));
    const { stats, qc } = E.summarise(cols, s.rows);
    const viaInstrument = live.some((l) => l.id === e.id) || rnd() < 0.35;
    D.insertRow('datasets', { item_id: it.id, equipment_id: e.id, name: `${viaInstrument ? 'Live capture' : 'Field export'} ${it.actual_end} · ${e.asset_tag}`, source: viaInstrument ? 'instrument' : 'upload', format: viaInstrument ? 'json' : 'comma', row_count: s.rows.length, columns: JSON.stringify(cols), stats: JSON.stringify(stats), qc: JSON.stringify(qc), data: JSON.stringify(s.rows), created_by: viaInstrument ? 'instrument:' + e.asset_tag : 'engineer.demo', created_at: ts(it.actual_end, 16, ri(0, 59)) });
    dsCount++;
  }
  // instrument connections: 3 online now, others bound with older heartbeats
  for (const [i, e] of live.entries()) {
    const key = 'alpha_' + crypto.randomBytes(20).toString('hex');
    D.insertRow('api_keys', { name: `${e.description} · field link`, prefix: key.slice(0, 12), key_hash: E.hashKey(key), equipment_id: e.id, created_by: 'demo', last_used: new Date(Date.now() - (i === 2 ? 40 : 3 + i * 4) * 60e3).toISOString().replace('T', ' ').slice(0, 19), last_ip: '192.168.18.' + ri(20, 90), calls: ri(40, 400) });
    q.run("UPDATE equipment SET conn_mode='API', last_seen=? WHERE id=?", new Date(Date.now() - (i === 2 ? 40 : 2 + i * 4) * 60e3).toISOString().replace('T', ' ').slice(0, 19), e.id);
  }
  const stale = eqs.find((e) => /Cesium/.test(e.description));
  if (stale) { const key = 'alpha_' + crypto.randomBytes(20).toString('hex'); D.insertRow('api_keys', { name: 'Cesium magnetometer · base logger', prefix: key.slice(0, 12), key_hash: E.hashKey(key), equipment_id: stale.id, created_by: 'demo', last_used: addDays(TODAY, -6) + ' 11:05:00', calls: 37 }); q.run("UPDATE equipment SET conn_mode='API', last_seen=? WHERE id=?", addDays(TODAY, -6) + ' 11:05:00', stale.id); }

  // ---------- 50 laboratory samples ----------
  const mtOrders = [];
  const projectsWithOrders = q.all("SELECT DISTINCT o.project_id id FROM orders o").map((r) => r.id);
  const customerOf = (pid) => q.get('SELECT customer_id FROM projects WHERE id=?', pid).customer_id;
  for (let i = 0; i < 6; i++) {
    const pid = projectsWithOrders[i * 6];
    mtOrders.push({ pid, id: D.createOrder(engineer, { project_id: pid, category: 'Materials Testing', order_date: addDays('2026-01-10', i * 40), remarks: 'Laboratory testing of samples collected on site' }) });
    q.run('UPDATE orders SET created_at=? WHERE id=?', ts(addDays('2026-01-10', i * 40), 9), mtOrders[i].id);
  }
  const labEq = (testName, onDate) => { const c = eqs.filter((e) => e.methods && e.methods.split(',').includes(testName) && e.status === 'Active'); return c.length ? pick(c) : null; };
  const typeByGroup = { ERT: ['Groundwater', 'Soil'], VES: ['Groundwater', 'Soil'], GPR: ['Concrete core', 'Soil'], MASW: ['Rock core', 'Soil'], SRT: ['Rock core'], MAG: ['Soil'], EM: ['Soil', 'Groundwater'], GRAV: ['Rock core'], IP: ['Soil', 'Rock core'], HVSR: ['Soil'], BHL: ['Rock core'], XHS: ['Rock core'] };
  const typeTests = (t) => L.TEST_LIBRARY.filter((x) => x.types.includes(t));
  const plausible = (name) => ({ 'Moisture content': () => rf(2, 18, 1), 'Bulk density': () => rf(1.5, 2.9, 2), 'Specific gravity': () => rf(2.4, 2.95, 2), 'Unconfined compressive strength': () => rf(3, 90, 1), 'Point load strength index': () => rf(0.3, 6, 2), 'Ultrasonic P-wave velocity': () => ri(1200, 5200),
    'Soil electrical resistivity': () => ri(8, 260), 'Magnetic susceptibility': () => rf(0.05, 8, 2), pH: () => rf(6.1, 8.9, 1), 'Electrical conductivity': () => ri(400, 3600), 'Total dissolved solids': () => ri(250, 2200), Chloride: () => ri(40, 900), Sulfate: () => ri(30, 600) }[name] || (() => 1))();
  const STATUS_PLAN = [...Array(18).fill('reviewed'), ...Array(8).fill('tested'), ...Array(8).fill('in_testing'), ...Array(8).fill('in_storage'), ...Array(3).fill('registered'), ...Array(4).fill('disposed'), 'returned'];
  const sampleRows = [];
  for (let i = 0; i < 50; i++) {
    const mt = i % 4 === 0;
    const mo = mt ? mtOrders[Math.floor(i / 8) % mtOrders.length] : null;
    const proj = mt ? mo.pid : projectsWithOrders[(i * 3) % projectsWithOrders.length];
    const itm = !mt ? q.get("SELECT i.id, i.service_group, i.order_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.project_id=? AND i.service_group<>'SUP' ORDER BY i.id LIMIT 1", proj) : null;
    const type = itm ? pick(typeByGroup[itm.service_group] || ['Soil']) : pick(L.SAMPLE_TYPES.slice(0, 6));
    const collected = cap(addDays('2025-11-20', Math.round(i * 6.2) + ri(0, 3)));
    const received = cap(addDays(collected, 1));
    const status = STATUS_PLAN[i];
    const isWater = /water|seawater/i.test(type);
    const priority = pick(['Normal', 'Normal', 'Normal', 'Urgent', 'Low']);
    const due = addDays(received, L.TURNAROUND[priority]);
    const code = number('ALP-S', received, 5);
    const depth = isWater ? null : rf(0, 25, 1);
    const sid = D.insertRow('samples', {
      code, project_id: proj, order_id: mt ? mo.id : itm?.order_id || null, item_id: itm?.id || null, sample_type: type, description: `${type} ${isWater ? 'grab sample' : 'sample'} ${pick(['light brown', 'grey', 'weathered', 'fresh', 'fractured', 'clayey', 'sandy', 'saline'])}`,
      source_ref: `${isWater ? 'WP' : pick(['BH', 'BH', 'TP'])}-${ri(1, 14)}`, depth_from: depth, depth_to: depth == null ? null : depth + rf(0.5, 2, 1), latitude: rf(18, 28, 4), longitude: rf(36, 48, 4), collected_at: ts(collected, ri(7, 15)), collected_by: pick(crew),
      received_at: status === 'registered' ? null : ts(received, 9), received_by: status === 'registered' ? null : pick(allEmp), condition: status === 'registered' ? null : pick(['Intact', 'Intact', 'Intact', 'Disturbed', 'Intact']),
      container: isWater ? '1 L HDPE bottle' : type === 'Soil' ? 'Sealed bag' : 'Core tray', quantity: isWater ? 1 : rf(0.5, 12, 1), unit: isWater ? 'L' : 'kg', storage_location: ['disposed', 'returned'].includes(status) ? null : pick(STORAGE),
      status: status === 'registered' ? 'registered' : status, priority, hazard: rnd() < 0.06 ? 1 : 0, due_date: due, retention_until: addDays(received, status === 'disposed' ? 30 : ri(-5, 90) > 0 ? 90 : 25), notes: null, created_by: pick(['engineer.demo', 'ahmed.k', 'sara.m']), created_at: ts(collected, 17) });
    L.event(sid, 'Registered', { username: 'engineer.demo', full_name: 'Hassan Qureshi' }, { to: null, ts: ts(collected, 17) });
    if (status !== 'registered') {
      L.event(sid, 'Received', { username: 'sara.m', full_name: 'Sara Mansour' }, { to: q.get('SELECT storage_location s FROM samples WHERE id=?', sid).s || 'Rack A / Shelf 1', ts: ts(received, 9, 20), notes: 'Condition checked on receipt' });
      if (rnd() < 0.5) L.event(sid, 'Moved', { username: 'sara.m', full_name: 'Sara Mansour' }, { from: 'Sample Reception', to: q.get('SELECT storage_location s FROM samples WHERE id=?', sid).s, ts: ts(received, 11) });
    }
    sampleRows.push({ sid, type, status, received, mt });
    // tests
    if (status === 'registered') { for (const t of sample(typeTests(type), 2)) D.insertRow('sample_tests', { sample_id: sid, test_name: t.name, method: t.method, unit: t.unit, spec_min: t.min, spec_max: t.max, created_by: 'engineer.demo' }); continue; }
    const lib = sample(typeTests(type), ri(2, 4));
    lib.forEach((t, k) => {
      const tid = D.insertRow('sample_tests', { sample_id: sid, test_name: t.name, method: t.method, unit: t.unit, spec_min: t.min, spec_max: t.max, created_by: 'engineer.demo', created_at: ts(received, 10) });
      const doneAll = ['tested', 'reviewed', 'disposed', 'returned'].includes(status);
      const doneSome = status === 'in_testing' && k === 0;
      const progress = status === 'in_testing' && k === 1;
      const eq = labEq(t.name);
      if (doneAll || doneSome) {
        const v = plausible(t.name);
        const flag = t.min == null && t.max == null ? 'n/a' : (t.min != null && v < t.min) || (t.max != null && v > t.max) ? 'fail' : 'pass';
        const td = cap(addDays(received, ri(1, 4)));
        q.run('UPDATE sample_tests SET status=?, result_value=?, flag=?, analyst=?, equipment_id=?, tested_at=? WHERE id=?', 'completed', v, flag, pick(allEmp), eq?.id || null, td, tid);
        if (['reviewed', 'disposed', 'returned'].includes(status)) q.run('UPDATE sample_tests SET reviewed_by=?, reviewed_at=? WHERE id=?', pick(['checker.demo', 'nadia.r']), ts(cap(addDays(td, 1)), 14), tid);
      } else if (progress) q.run("UPDATE sample_tests SET status='in_progress', analyst=?, equipment_id=? WHERE id=?", pick(allEmp), eq?.id || null, tid);
    });
    const tcount = q.all('SELECT tested_at t FROM sample_tests WHERE sample_id=? AND tested_at IS NOT NULL', sid).map((r) => r.t).sort().pop();
    if (tcount) L.event(sid, 'Tested', { username: 'ahmed.k', full_name: 'Ahmed Kamal' }, { ts: ts(tcount, 15), notes: 'Results entered' });
    if (status === 'disposed') { L.event(sid, 'Disposed', manager, { ts: ts(cap(addDays(received, 40)), 10), notes: 'Retention period ended; disposed as non-hazardous waste' }); }
    if (status === 'returned') L.event(sid, 'Returned to client', manager, { person: 'Client representative', ts: ts(cap(addDays(received, 20)), 12) });
    if (rnd() < 0.15 && ['in_storage', 'in_testing'].includes(status)) L.event(sid, 'Checked out', { username: 'ahmed.k', full_name: 'Ahmed Kamal' }, { person: 'Ahmed Kamal', from: 'Rack A / Shelf 1', ts: ts(TODAY, 8, 30), notes: 'To test bench' });
    L.refreshStatus(sid);
    if (['disposed', 'returned'].includes(status)) q.run('UPDATE samples SET status=? WHERE id=?', status, sid);
  }
  // a few sample files
  for (const s of sampleRows.slice(0, 8)) {
    const stored = crypto.randomBytes(16).toString('hex'); const text = `Chain of custody form and field sheet for sample ${s.sid}\n`;
    fs.writeFileSync(path.join(DATA_DIR, 'uploads', stored), text);
    q.run('INSERT INTO files(entity,entity_id,name,category,mime,size,stored,uploaded_by) VALUES(?,?,?,?,?,?,?,?)', 'sample', s.sid, 'Chain of custody form.txt', 'Report', 'text/plain', text.length, stored, 'sara.m');
  }

  // ---------- NCR / CAPA ----------
  const NCRS = [
    ['Calibration certificate missing for borrowed seismograph', 'Equipment', 'Major', 'closed'], ['Sample leaked in transit (BH-4 core water)', 'Sample handling', 'Minor', 'closed'], ['UCS result outside tolerance on repeat test', 'Test result', 'Major', 'action'],
    ['Report issued with wrong project number', 'Report', 'Major', 'investigating'], ['Customer complaint: late delivery of GPR report', 'Customer complaint', 'Minor', 'action'], ['Site crew worked without hard hats at trench', 'Safety', 'Critical', 'investigating'],
    ['Template version mismatch on ERT data sheet', 'Document control', 'Minor', 'open'], ['Drying oven temperature drift detected', 'Equipment', 'Major', 'open'], ['Missing chain-of-custody signature (WP-3 water sample)', 'Sample handling', 'Minor', 'closed'], ['Quotation sent before final approval', 'Process', 'Major', 'closed'],
  ];
  NCRS.forEach(([title, cat, sev, status], i) => {
    const od = addDays('2026-02-01', i * 24);
    const id = D.insertRow('ncrs', { code: number('ALP-NC', od, 3), title, description: 'Raised during routine review. See attached evidence and notes.', category: cat, severity: sev, source: pick(['Internal audit', 'Daily review', 'Customer feedback', 'Management review']), status, owner: pick([1, 2, 6]), due_date: addDays(od, sev === 'Critical' ? 7 : sev === 'Major' ? 14 : 30), opened_by: pick(['checker.demo', 'engineer.demo', 'manager.demo']), opened_at: ts(od, 10) });
    if (['investigating', 'action', 'closed'].includes(status)) q.run('UPDATE ncrs SET root_cause=? WHERE id=?', 'Process step not followed under time pressure; no second check in place.', id);
    if (['action', 'closed'].includes(status)) q.run('UPDATE ncrs SET corrective_action=?, preventive_action=? WHERE id=?', 'Retrain staff; add mandatory checklist step in the workflow.', 'Monthly spot check by the technical reviewer.', id);
    if (status === 'closed') q.run('UPDATE ncrs SET effectiveness=?, closed_by=?, closed_at=? WHERE id=?', 'No recurrence in the following 60 days (verified by audit sample).', 'manager.demo', ts(cap(addDays(od, 30)), 15), id);
  });

  // ---------- payments & due dates ----------
  for (const v of q.all('SELECT * FROM invoices')) q.run('UPDATE invoices SET due_date=? WHERE id=?', E.dueDate(v.inv_date, v.terms), v.id);
  for (const v of q.all("SELECT * FROM invoices WHERE status='approved' ORDER BY id")) {
    const r = rnd();
    const base = v.approved_at ? v.approved_at.slice(0, 10) : v.inv_date;
    if (r < 0.55) D.insertRow('payments', { invoice_id: v.id, pay_date: cap(addDays(base, ri(5, 45))), amount: v.total, method: pick(['Bank transfer', 'Bank transfer', 'Cheque']), reference: 'TRX' + ri(100000, 999999), created_by: 'finance.demo' });
    else if (r < 0.72) { const a1 = D.round2(v.total * rf(0.3, 0.6)); D.insertRow('payments', { invoice_id: v.id, pay_date: cap(addDays(base, ri(10, 40))), amount: a1, method: 'Bank transfer', reference: 'TRX' + ri(100000, 999999), notes: 'Advance / partial payment', created_by: 'finance.demo' }); }
  }

  // ---------- inquiries ----------
  const custs = q.all('SELECT id FROM customers').map((r) => r.id);
  const INQ = ['Request for ERT survey for dam foundation', 'GPR scan for cavity detection under warehouse', 'MASW for site classification of new plant', 'Groundwater exploration (VES) for farm', 'Utility mapping before excavation', 'Seismic refraction for rippability study', 'Microgravity survey for karst', 'Magnetic survey for UXO clearance'];
  for (let i = 0; i < 20; i++) {
    const cid = pick(custs);
    const proj = q.get('SELECT id FROM projects WHERE customer_id=? LIMIT 1', cid);
    const st = i < 5 ? 'new' : i < 10 ? 'in_progress' : i < 15 ? 'quoted' : i < 18 ? 'closed' : 'lost';
    const rd = cap(addDays('2026-08-01', i * 3));
    const quote = st === 'quoted' ? q.get('SELECT id FROM quotations WHERE project_id=? ORDER BY id LIMIT 1', proj?.id || 0) : null;
    D.insertRow('inquiries', { code: number('ALP-IQ', rd, 5), customer_id: cid, project_id: proj?.id || null, contact_id: q.get('SELECT id FROM contacts WHERE customer_id=? LIMIT 1', cid)?.id || null, received_at: rd, received_via: pick(['Email', 'Phone', 'Tender portal', 'Site visit']), subject: pick(INQ), details: 'Customer asked for a proposal with method, duration and price. Site access to be confirmed.', due_date: addDays(rd, 5), assigned_to: pick([14, 1, 2]), status: st, quotation_id: quote?.id || null, created_by: 'engineer.demo', created_at: ts(rd, 9) });
  }

  // ---------- field reports ----------
  const done = items.filter((x) => x.actual_end).slice(0, 80);
  for (let i = 0; i < 30; i++) {
    const it = pick(done);
    const o = q.get('SELECT * FROM orders WHERE id=?', it.order_id);
    const d = cap(addDays(it.actual_start || it.actual_end, ri(0, 2)));
    const st = i < 18 ? 'approved' : i < 24 ? 'submitted' : 'draft';
    D.insertRow('field_reports', { number: number('ALP-FR', d, 5), project_id: o.project_id, order_id: o.id, item_id: it.id, report_date: d, shift: 'Day', crew: sample(crew, 3).map(empName).join(', '), weather: pick(['Clear', 'Hot and sunny', 'Dusty', 'Light wind', 'Overcast']), temperature: ri(24, 46), start_time: '06:30', end_time: pick(['14:30', '15:00', '16:00']),
      quantity_done: rf(50, 800, 0), unit: it.unit, equipment_notes: 'Instruments checked before survey; batteries charged.', progress_notes: `Completed part of ${it.description}. Data quality good; no repeats needed.`, issues: rnd() < 0.3 ? 'Access delayed by 1 hour (gate permit).' : null, safety_notes: 'Toolbox talk held. PPE worn by all crew.', status: st, author: pick(['engineer.demo', 'ahmed.k', 'sara.m']), approved_by: st === 'approved' ? 'checker.demo' : null, approved_at: st === 'approved' ? ts(cap(addDays(d, 1)), 11) : null, created_at: ts(d, 17) });
  }

  // ---------- work tasks ----------
  const TASKS = ['Chase signed delivery receipt', 'Update equipment calibration schedule', 'Prepare quotation for new inquiry', 'Review ERT inversion results', 'Order spare geophone cables', 'Renew vehicle insurance', 'Archive closed project files', 'Train new technician on GPR', 'Reconcile payments with finance', 'Check retention of stored core samples', 'Update SOP for sample receipt', 'Plan weekend mobilization'];
  for (let i = 0; i < 24; i++) {
    const st = i < 8 ? 'todo' : i < 14 ? 'doing' : i < 18 ? 'blocked' : 'done';
    D.insertRow('tasks', { title: pick(TASKS), description: 'Auto-generated sample task.', related_entity: pick(['project', 'equipment', 'sample', null]), related_id: ri(1, 20), assignee: pick(allEmp), due_date: addDays(TODAY, ri(-6, 14)), priority: pick(['Low', 'Normal', 'Normal', 'High', 'Urgent']), status: st, created_by: pick(['manager.demo', 'engineer.demo']), completed_at: st === 'done' ? ts(addDays(TODAY, -ri(1, 8)), 12) : null, created_at: ts(addDays(TODAY, -ri(5, 20)), 9) });
  }

  // ---------- mail campaigns ----------
  D.insertRow('campaigns', { name: 'Ramadan greetings 2026', subject: 'Season greetings from Alpha', body: 'Dear customer, wishing you and your team a blessed season. Our offices keep normal hours.', audience: JSON.stringify({ types: ['Governmental', 'Owner'] }), recipients: X.resolveAudience({ types: ['Governmental', 'Owner'] }).length, status: 'sent', sent_note: 'Sent from Outlook on 2026-03-12', created_by: 'manager.demo' });
  D.insertRow('campaigns', { name: 'New: Microgravity cavity detection service', subject: 'New service: microgravity surveys', body: 'We now offer microgravity surveys for karst and cavity detection. Contact us for a free consultation.', audience: JSON.stringify({ types: ['Contractor', 'Consultant'], countries: ['Saudi Arabia'] }), recipients: 0, status: 'draft', created_by: 'engineer.demo' });
  D.insertRow('campaigns', { name: 'Calibration & quality update', subject: 'Our ISO/IEC 17025 programme', body: 'Update on our quality programme for the coming year.', audience: JSON.stringify({ with_projects: true }), recipients: X.resolveAudience({ with_projects: true }).length, status: 'prepared', created_by: 'manager.demo' });

  // ---------- field tests ----------
  const gaugeEq = q.get("SELECT * FROM equipment WHERE description LIKE 'Nuclear density%'");
  const ftProjects = projectsWithOrders.slice(0, 12);
  const mkFT = (kind, params, status, date, loc, proj) => {
    const c = status === 'completed' ? X.computeFieldTest(kind, params) : null;
    D.insertRow('field_tests', { code: number('ALP-FT', date, 5), kind, project_id: proj, test_date: date, location: loc, status, params: JSON.stringify(c ? { ...c.params, _derived: c.derived } : params), result_value: c?.result_value ?? null, result_unit: c?.result_unit ?? null, spec_min: c?.spec_min ?? null, spec_max: c?.spec_max ?? null, flag: c?.flag ?? null, technician: pick(crew), equipment_id: ['nuclear_gauge', 'density_gauge'].includes(kind) && gaugeEq ? gaugeEq.id : null, created_by: 'engineer.demo', created_at: ts(date, 15) });
  };
  for (let i = 0; i < 10; i++) { const mdd = rf(1.9, 2.25, 2), comp = rf(91, 101, 1) / 100, dry = mdd * comp, m = rf(4, 11, 1), wet = dry * (1 + m / 100), vol = rf(1500, 1900, 0); mkFT('sand_cone', { layer: `Subbase L${ri(1, 4)}`, depth_mm: 150, soil_mass_g: D.round2(wet * vol), hole_volume_cm3: vol, moisture_pct: m, mdd_gcm3: mdd, spec_pct: 95 }, 'completed', cap(addDays('2026-05-04', i * 9)), `CH ${ri(0, 9)}+${ri(100, 900)}`, pick(ftProjects)); }
  for (let i = 0; i < 8; i++) { const mdd = rf(1.95, 2.3, 2), comp = rf(92, 101, 1) / 100, dry = mdd * comp, m = rf(4, 10, 1); mkFT('density_gauge', { layer: `Base L${ri(1, 3)}`, wet_density_gcm3: D.round2(dry * (1 + m / 100)), moisture_pct: m, mdd_gcm3: mdd, spec_pct: 95 }, 'completed', cap(addDays('2026-05-20', i * 11)), `CH ${ri(0, 9)}+${ri(100, 900)}`, pick(ftProjects)); }
  for (let i = 0; i < 8; i++) { const mdd = rf(1.95, 2.3, 2), comp = rf(93, 102, 1) / 100, dry = mdd * comp, m = rf(4, 10, 1); const sched = i >= 5; mkFT('nuclear_gauge', sched ? { layer: 'Subgrade' } : { layer: `Subgrade L${ri(1, 3)}`, probe_depth_mm: 200, wet_density_gcm3: D.round2(dry * (1 + m / 100)), moisture_pct: m, mdd_gcm3: mdd, spec_pct: 95 }, sched ? 'scheduled' : 'completed', sched ? addDays(TODAY, i - 5) : cap(addDays('2026-06-02', i * 10)), `Area ${pick(['A', 'B', 'C'])}-${ri(1, 9)}`, pick(ftProjects)); }
  for (let i = 0; i < 7; i++) mkFT('concrete_pour', { element: pick(['Raft slab', 'Column C12', 'Retaining wall', 'Beam B4', 'Footing F7']), grade: pick(['C25', 'C30', 'C35', 'C40']), volume_m3: ri(8, 90), slump_mm: ri(55, 175), concrete_temp_c: ri(22, 35), ambient_temp_c: ri(28, 44), supplier: 'Jubail Ready-Mix Plant', cubes_cast: ri(3, 9) }, 'completed', cap(addDays('2026-07-01', i * 8)), 'Block ' + pick(['A', 'B', 'C']), pick(ftProjects));
  for (let i = 0; i < 7; i++) mkFT('asphalt', { layer: pick(['Base course', 'Binder course', 'Wearing course']), thickness_mm: pick([50, 60, 70]), mix_temp_c: ri(128, 172), compaction_pct: rf(92, 99, 1), spec_pct: 94 }, 'completed', cap(addDays('2026-08-01', i * 7)), `CH ${ri(1, 9)}+${ri(100, 900)}`, pick(ftProjects));

  // ---------- boreholes / drilling ----------
  for (let i = 0; i < 14; i++) {
    const planned = ri(15, 80), st = i < 8 ? 'completed' : i < 11 ? 'drilling' : i < 13 ? 'planned' : 'abandoned';
    const sd = cap(addDays('2026-03-01', i * 15));
    D.insertRow('boreholes', { code: plainNumber('BH', 4), project_id: pick(ftProjects), location: `BH-${i + 1} · ${pick(['north', 'south', 'centre', 'east', 'west'])} section`, latitude: rf(18, 28, 4), longitude: rf(36, 48, 4), method: pick(['Rotary core', 'Rotary core', 'Rotary wash', 'Percussion', 'Auger']), planned_depth: planned, drilled_depth: st === 'planned' ? 0 : st === 'drilling' ? rf(planned * 0.3, planned * 0.8, 1) : st === 'abandoned' ? rf(3, 9, 1) : planned + rf(-2, 3, 1), diameter_mm: pick([76, 101, 122]), rig: pick(['Rig R-1 (Hanjin)', 'Rig R-2 (Sandvik)', 'Rig R-3 (Boart)']), driller: pick(crew), start_date: st === 'planned' ? null : sd, end_date: st === 'completed' ? cap(addDays(sd, ri(2, 6))) : null, status: st, water_level: st === 'planned' ? null : rf(3, 22, 1), notes: st === 'abandoned' ? 'Abandoned: rods stuck at 7 m' : null, created_by: 'engineer.demo', created_at: ts(sd, 8) });
  }
  // ---------- design parameters ----------
  for (const [parameter, value, unit, source, status] of [['Vs30', 412, 'm/s', 'MASW profile spread 3', 'approved'], ['Depth to bedrock', 11.5, 'm', 'ERT + seismic refraction', 'approved'], ['Allowable bearing capacity', 350, 'kPa', 'Lab UCS + SPT correlation', 'draft'], ['Groundwater level', 6.2, 'm', 'VES + boreholes', 'approved'], ['Soil electrical resistivity', 28, 'ohm·m', 'Lab test mean (n=4)', 'draft'], ['Rock UCS (design)', 42, 'MPa', 'Lab tests, characteristic value', 'approved'], ['P-wave velocity bedrock', 3100, 'm/s', 'Seismic refraction', 'approved'], ['Chloride (aggressiveness)', 520, 'mg/L', 'Water samples', 'draft'], ['Cavity risk zone depth', 4.8, 'm', 'GPR + microgravity', 'draft'], ['Dynamic Poisson ratio', 0.27, '-', 'Cross-hole seismic', 'approved'], ['Dry density (compacted fill)', 2.08, 'g/cm³', 'In-situ tests mean', 'approved'], ['Site class', 3, '-', 'Vs30 classification (C)', 'draft']])
    D.insertRow('design_params', { project_id: pick(ftProjects), parameter, value, unit, source, basis: 'Derived from approved survey and test results.', status, recommended_by: 'nadia.r' });

  // ---------- fuel logs ----------
  for (const v of q.all('SELECT * FROM vehicles ORDER BY id')) {
    let odo = Math.max(1000, (v.odometer || 20000) - 6 * 900 - 200);
    for (let k = 0; k < 7; k++) { const d = cap(addDays('2026-04-02', k * 24 + ri(0, 6))); const km = ri(700, 1100); odo += km; const l = rf(52, 78, 1); D.insertRow('fuel_logs', { vehicle_id: v.id, log_date: d, litres: l, cost: D.round2(l * (v.fuel_type === 'Diesel' ? 1.66 : 2.18)), odometer: odo, station: pick(['ADNOC Olaya', 'Aldrees Airport Rd', 'Petromin Exit 7', 'Sasco Industrial']), driver: v.driver, full_tank: 1, created_by: 'engineer.demo', created_at: ts(d, 18) }); }
    q.run('UPDATE vehicles SET odometer=? WHERE id=?', odo, v.id);
  }

  // ---------- comments ----------
  const CM = ['Customer confirmed by phone; PO to follow.', 'Please double check the mobilization price.', 'Checked against the RFQ. Looks fine.', 'Site access letter received.', 'Data quality is good, no repeats needed.', 'Instrument was recalibrated yesterday, OK to use.', 'Waiting for the customer signature on the receipt.', 'Added the depth table as requested.', 'Please prioritise this sample.', 'Reviewed. Result consistent with the borehole log.'];
  const ent = [['quotation', 'SELECT id FROM quotations LIMIT 12'], ['order', 'SELECT id FROM orders LIMIT 12'], ['report', 'SELECT id FROM reports LIMIT 12'], ['equipment', 'SELECT id FROM equipment LIMIT 8'], ['sample', 'SELECT id FROM samples LIMIT 12']];
  for (const [e, sql] of ent) for (const r of q.all(sql)) if (rnd() < 0.7) for (let k = 0; k < ri(1, 3); k++) D.insertRow('comments', { entity: e, entity_id: r.id, body: pick(CM), author: pick(['engineer.demo', 'checker.demo', 'manager.demo', 'ahmed.k', 'sara.m']), created_at: ts(cap(addDays(TODAY, -ri(1, 60))), ri(8, 17), ri(0, 59)) });

  // ---------- saved report designs ----------
  D.insertRow('saved_reports', { name: 'Customers by city and terms', source: 'customers', columns: JSON.stringify(['code', 'name', 'city', 'terms', 'credit_limit']), filter: '', created_by: 'demo' });
  D.insertRow('saved_reports', { name: 'Approved quotations (value)', source: 'quotations', columns: JSON.stringify(['number', 'quote_date', 'customer_name', 'status', 'total']), filter: 'Approved', created_by: 'manager.demo' });
  D.insertRow('saved_reports', { name: 'Samples overdue for testing', source: 'samples', columns: JSON.stringify(['code', 'sample_type', 'status', 'due_date', 'project_name']), filter: '', created_by: 'checker.demo' });

  setSetting('require_equipment', '0');
  setSetting('seed_v2', '1');
});

const n = (t) => q.get(`SELECT COUNT(*) c FROM ${t}`).c;
console.log(`v2 data: samples ${n('samples')}, sample tests ${n('sample_tests')}, equipment ${n('equipment')}, equipment events ${n('equipment_events')}, activity-equipment links ${n('activity_equipment')}, datasets ${n('datasets')}, payments ${n('payments')}, NCRs ${n('ncrs')}, inquiries ${n('inquiries')}, field reports ${n('field_reports')}, tasks ${n('tasks')}, field tests ${n('field_tests')}, boreholes ${n('boreholes')}, fuel logs ${n('fuel_logs')}, masters ${n('masters')}, comments ${n('comments')}`);
require('./seed2b');
