'use strict';
// v2 business logic: equipment <-> activity linkage, calibration history, field datasets, instrument ingest, payments, comments.
const crypto = require('crypto');
const { q, tx, audit, getSetting } = require('./db');
const { HttpError, need, can } = require('./auth');
const D = require('./domain');

const { must, bad, insertRow, updateRow, today, nowTs, round2, num } = D;
const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
const addMonths = (iso, m) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + Number(m)); return d.toISOString().slice(0, 10); };

const calState = (nextCal, onDate = today()) => (!nextCal ? 'n/a' : nextCal < onDate ? 'overdue' : nextCal <= addDays(onDate, 30) ? 'due soon' : 'valid');
const ONLINE_MIN = 15;
const isOnline = (lastSeen) => !!lastSeen && Date.now() - new Date(lastSeen.replace(' ', 'T') + 'Z').getTime() < ONLINE_MIN * 60e3;

// ---------- equipment <-> activity ----------
const getEq = (id) => must(q.get('SELECT * FROM equipment WHERE id=?', id), 'Equipment');
const itemRange = (it) => {
  const s = it.actual_start || it.sched_start, e = it.actual_end || it.sched_end || s;
  return s ? [s, e < s ? s : e] : null;
};
function equipmentConflicts(equipmentId, item) {
  const r = itemRange(item);
  if (!r) return [];
  return q.all(`SELECT i.id, i.report_no, i.description, o.number order_number, COALESCE(i.actual_start,i.sched_start) s, COALESCE(i.actual_end,i.sched_end,i.sched_start) e
    FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id JOIN orders o ON o.id=i.order_id
    WHERE ae.equipment_id=? AND i.id<>? AND i.actual_end IS NULL AND COALESCE(i.actual_start,i.sched_start) IS NOT NULL`, equipmentId, item.id)
    .filter((x) => x.s <= r[1] && r[0] <= x.e);
}
function setActivityEquipment(user, itemId, list, override = {}) {
  need(user, 'write');
  const it = must(q.get('SELECT * FROM order_items WHERE id=?', itemId), 'Activity');
  if (it.invoiced) throw bad('This activity is already invoiced, so its equipment record is locked');
  const rep = q.get('SELECT status FROM reports WHERE item_id=?', itemId);
  if (rep && rep.status === 'approved') throw bad('The report is approved, so the equipment record is locked');
  const ref = it.actual_start || it.sched_start || today();
  const wanted = new Map();
  for (const x of Array.isArray(list) ? list : []) wanted.set(Number(x.equipment_id), x.purpose || null);
  const reason = String(override.reason || '').trim();
  const needsOverride = [];
  for (const [eid] of wanted) {
    const eq = getEq(eid);
    const already = q.get('SELECT 1 FROM activity_equipment WHERE item_id=? AND equipment_id=?', itemId, eid);
    if (already) continue;
    if (eq.status !== 'Active') throw bad(`${eq.asset_tag} (${eq.description}) is "${eq.status}" and cannot be assigned`);
    const st = calState(eq.next_cal, ref);
    if (st === 'overdue') needsOverride.push(`${eq.asset_tag} calibration expired on ${eq.next_cal}`);
    const conf = equipmentConflicts(eid, it);
    if (conf.length) needsOverride.push(`${eq.asset_tag} is already booked on ${conf.map((c) => `${c.order_number}/${c.report_no} (${c.s} to ${c.e})`).join(', ')}`);
  }
  if (needsOverride.length) {
    if (!reason) throw bad(`Cannot assign: ${needsOverride.join('; ')}. Choose another instrument, or a manager can override with a written reason.`);
    if (!can(user, 'config')) throw bad(`Only a manager can override: ${needsOverride.join('; ')}`);
  }
  tx(() => {
    const have = q.all('SELECT * FROM activity_equipment WHERE item_id=?', itemId);
    for (const h of have) if (!wanted.has(h.equipment_id)) q.run('DELETE FROM activity_equipment WHERE id=?', h.id);
    for (const [eid, purpose] of wanted) {
      if (have.some((h) => h.equipment_id === eid)) { q.run('UPDATE activity_equipment SET purpose=? WHERE item_id=? AND equipment_id=?', purpose, itemId, eid); continue; }
      insertRow('activity_equipment', { item_id: itemId, equipment_id: eid, purpose, override_reason: needsOverride.length ? reason : null, assigned_by: user.username });
    }
  });
  audit(user, 'assign-equipment', 'activity', itemId, [...wanted.keys()].join(','));
}
function activityEquipment(itemId) {
  const it = q.get('SELECT * FROM order_items WHERE id=?', itemId);
  const ref = it ? it.actual_start || it.sched_start || today() : today();
  return q.all(`SELECT ae.*, e.asset_tag, e.description, e.model, e.serial_no, e.status, e.last_cal, e.next_cal, e.cal_cert_no, e.methods FROM activity_equipment ae JOIN equipment e ON e.id=ae.equipment_id WHERE ae.item_id=? ORDER BY e.asset_tag`, itemId)
    .map((r) => ({ ...r, cal_state: calState(r.next_cal, ref) }));
}
function equipmentSuggestions(itemId) {
  const it = must(q.get('SELECT * FROM order_items WHERE id=?', itemId), 'Activity');
  const ref = it.actual_start || it.sched_start || today();
  const linkedEq = new Set(it.service_id ? q.all('SELECT equipment_id FROM service_equipment WHERE service_id=?', it.service_id).map((r) => r.equipment_id) : []);
  return q.all(`SELECT e.id, e.asset_tag, e.description, e.model, e.status, e.next_cal, e.methods, e.location FROM equipment e ORDER BY e.asset_tag`).map((e) => {
    const compatible = !e.methods || e.methods.split(',').map((s) => s.trim()).includes(it.service_group) || (it.service_id && linkedEq.has(e.id)); // equipment ticked on the service's Equipment tab always suits
    const conf = e.status === 'Active' ? equipmentConflicts(e.id, it) : [];
    return { ...e, compatible, cal_state: calState(e.next_cal, ref), conflicts: conf.map((c) => `${c.order_number} (${c.s} to ${c.e})`), assigned: !!q.get('SELECT 1 FROM activity_equipment WHERE item_id=? AND equipment_id=?', itemId, e.id) };
  });
}

// ---------- calibration / maintenance history ----------
const EVENT_KINDS = ['calibration', 'maintenance', 'repair', 'inspection', 'note'];
function addEquipmentEvent(user, eqId, data) {
  need(user, 'config');
  const eq = getEq(eqId);
  const kind = data.kind;
  if (!EVENT_KINDS.includes(kind)) throw bad('Choose the type of event');
  const date = data.event_date || today();
  if (date > addDays(today(), 1)) throw bad('The event date cannot be in the future');
  const row = { equipment_id: eqId, kind, event_date: date, due_date: data.due_date || null, performed_by: data.performed_by || null, vendor: data.vendor || null, cert_no: data.cert_no || null, result: data.result || null, cost: data.cost === '' || data.cost == null ? null : num(data.cost), notes: data.notes || null, created_by: user.username };
  if (row.cost != null && row.cost < 0) throw bad('Cost cannot be negative');
  if (kind === 'calibration' && !row.cert_no) throw bad('Enter the calibration certificate number');
  if (row.due_date && row.due_date < date) throw bad('The next due date cannot be before the event date');
  let id;
  tx(() => {
    id = insertRow('equipment_events', row);
    const set = {};
    if (kind === 'calibration') {
      const failed = row.result === 'fail';
      set.last_cal = date; set.cal_cert_no = row.cert_no; set.cal_status = failed ? 'Failed' : row.result === 'adjusted' ? 'Calibrated (adjusted)' : 'Calibrated';
      set.next_cal = failed ? null : row.due_date || addMonths(date, eq.cal_freq_months || 12);
      if (failed) set.status = 'Out of service';
      else if (eq.cal_status === 'Failed' && eq.status === 'Out of service') set.status = 'Active';
    } else if (kind === 'maintenance') {
      set.last_maint = date; set.next_maint = row.due_date || addMonths(date, eq.maint_freq_months || 6);
    } else if (kind === 'repair') {
      if (row.result === 'in repair') set.status = 'Under repair';
      if (row.result === 'returned to service') set.status = 'Active';
    }
    updateRow('equipment', eqId, set);
  });
  audit(user, 'equipment-' + kind, 'equipment', eqId, `${eq.asset_tag} ${row.result || ''}`);
  return id;
}
function deleteEquipmentEvent(user, id) {
  need(user, 'delete');
  const e = must(q.get('SELECT * FROM equipment_events WHERE id=?', id), 'Event');
  q.run('DELETE FROM equipment_events WHERE id=?', id);
  audit(user, 'delete-event', 'equipment', e.equipment_id, e.kind);
}
function equipmentImpact(eqId, from, to) {
  getEq(eqId);
  const f = from || addDays(today(), -365), t = to || today();
  return q.all(`SELECT i.id item_id, i.report_no, i.description, i.actual_start, i.actual_end, o.number order_number, p.name project_name, c.name customer_name,
      r.id report_id, r.status report_status, r.delivered, e.first_name || ' ' || e.last_name performed_by
    FROM activity_equipment ae JOIN order_items i ON i.id=ae.item_id JOIN orders o ON o.id=i.order_id JOIN projects p ON p.id=o.project_id JOIN customers c ON c.id=p.customer_id
    LEFT JOIN reports r ON r.item_id=i.id LEFT JOIN employees e ON e.id=i.performed_by
    WHERE ae.equipment_id=? AND i.actual_end IS NOT NULL AND i.actual_end>=? AND i.actual_end<=? ORDER BY i.actual_end DESC`, eqId, f, t);
}

// ---------- datasets ----------
const NUM_RE = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
function parseTable(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter((l) => l && !/^(#|\/\/|;)/.test(l));
  if (lines.length < 2) throw bad('The file needs a header row and at least one data row');
  const probe = lines.slice(0, 8);
  let delim = null, best = 0;
  for (const d of [',', '\t', ';', '|']) {
    const counts = probe.map((l) => l.split(d).length - 1);
    if (counts[0] > 0 && counts.every((c) => c === counts[0]) && counts[0] >= best) { delim = d; best = counts[0]; }
  }
  const split = (l) => (delim ? l.split(delim) : l.split(/\s+/)).map((c) => c.trim().replace(/^"|"$/g, ''));
  const first = split(lines[0]);
  const hasHeader = first.some((c) => c !== '' && !NUM_RE.test(c));
  const width = first.length;
  if (width < 1 || width > 40) throw bad('Could not detect the columns. Use comma, semicolon, tab or space separated values.');
  const names = hasHeader ? first.map((c, i) => (c || `col${i + 1}`).replace(/[^\w.\- ()%/]/g, '_').slice(0, 40)) : first.map((_, i) => `col${i + 1}`);
  const seen = {};
  const cols = names.map((n) => { seen[n] = (seen[n] || 0) + 1; return seen[n] > 1 ? `${n}_${seen[n]}` : n; });
  const rows = [];
  for (const l of lines.slice(hasHeader ? 1 : 0)) {
    const c = split(l);
    rows.push(cols.map((_, i) => { const v = c[i]; if (v === undefined || v === '' || /^(nan|null|na|n\/a|-)$/i.test(v)) return null; return NUM_RE.test(v) ? Number(v) : v; }));
    if (rows.length > 20000) throw bad('This file has more than 20,000 rows. Split it or downsample before importing.');
  }
  if (!rows.length) throw bad('No data rows found');
  const columns = cols.map((name, i) => {
    const vals = rows.map((r) => r[i]).filter((v) => v !== null);
    const nums = vals.filter((v) => typeof v === 'number');
    return { name, numeric: vals.length > 0 && nums.length / vals.length >= 0.8 };
  });
  return { columns, rows, delimiter: delim === '\t' ? 'tab' : delim || 'space', hasHeader };
}
function summarise(columns, rows) {
  const stats = {};
  let missing = 0, outliers = 0;
  columns.forEach((c, i) => {
    const raw = rows.map((r) => r[i]);
    missing += raw.filter((v) => v === null).length;
    if (!c.numeric) return;
    const v = raw.filter((x) => typeof x === 'number');
    const n = v.length, mean = v.reduce((s, x) => s + x, 0) / (n || 1);
    const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / (n || 1));
    stats[c.name] = { n, min: Math.min(...v), max: Math.max(...v), mean: round2(mean * 1e4) / 1e4, std: round2(sd * 1e4) / 1e4 };
    if (sd > 0) outliers += v.filter((x) => Math.abs(x - mean) / sd > 4).length;
  });
  const keyset = new Set();
  let dups = 0;
  for (const r of rows) { const k = r.join('|'); if (keyset.has(k)) dups++; else keyset.add(k); }
  const cells = rows.length * columns.length;
  const warnings = [];
  if (missing / (cells || 1) > 0.05) warnings.push(`${Math.round((100 * missing) / cells)}% of cells are empty`);
  if (dups > 0) warnings.push(`${dups} duplicate row(s)`);
  if (outliers > 0) warnings.push(`${outliers} extreme value(s) (more than 4 standard deviations)`);
  for (const [n, s] of Object.entries(stats)) if (s.n > 5 && s.min === s.max) warnings.push(`Column "${n}" is constant`);
  if (!Object.keys(stats).length) warnings.push('No numeric columns found, so it cannot be charted');
  const score = Math.max(0, Math.round(100 - Math.min(40, (missing / (cells || 1)) * 200) - Math.min(30, dups * 2) - Math.min(20, outliers * 2) - warnings.filter((w) => /constant|numeric/.test(w)).length * 10));
  return { stats, qc: { rows: rows.length, columns: columns.length, missing_cells: missing, duplicate_rows: dups, outliers, warnings, score } };
}
function importDataset(user, itemId, d) {
  need(user, 'write');
  const it = must(q.get('SELECT * FROM order_items WHERE id=?', itemId), 'Activity');
  const rep = q.get('SELECT status FROM reports WHERE item_id=?', itemId);
  if (rep && rep.status === 'approved') throw bad('The report is approved, so field data is locked');
  let columns, rows, delim;
  if (Array.isArray(d.rows) && Array.isArray(d.columns)) {
    columns = d.columns.map((c) => ({ name: String(c.name ?? c).slice(0, 40), numeric: true }));
    rows = d.rows.slice(0, 20000).map((r) => columns.map((_, i) => (r[i] === undefined ? null : r[i])));
    columns.forEach((c, i) => { c.numeric = rows.filter((r) => r[i] !== null).every((r) => typeof r[i] === 'number'); });
    delim = 'json';
  } else { const p = parseTable(d.text); ({ columns, rows } = p); delim = p.delimiter; }
  let eqId = d.equipment_id ? Number(d.equipment_id) : null;
  if (eqId) getEq(eqId);
  const { stats, qc } = summarise(columns, rows);
  const name = String(d.name || 'Field data').slice(0, 120);
  let id;
  tx(() => {
    id = insertRow('datasets', { item_id: itemId, equipment_id: eqId, name, source: d.source || 'upload', format: delim, row_count: rows.length, columns: JSON.stringify(columns), stats: JSON.stringify(stats), qc: JSON.stringify(qc), data: JSON.stringify(rows), created_by: user.username });
    if (eqId && !q.get('SELECT 1 FROM activity_equipment WHERE item_id=? AND equipment_id=?', itemId, eqId)) insertRow('activity_equipment', { item_id: itemId, equipment_id: eqId, purpose: 'Data source', assigned_by: user.username });
  });
  audit(user, 'import-data', 'activity', itemId, `${name} (${rows.length} rows)`);
  return { id, rows: rows.length, qc };
}
function deleteDataset(user, id) {
  need(user, 'write');
  const ds = must(q.get('SELECT * FROM datasets WHERE id=?', id), 'Dataset');
  const rep = q.get('SELECT status FROM reports WHERE item_id=?', ds.item_id);
  if (rep && rep.status === 'approved') throw bad('The report is approved, so field data is locked');
  q.run('DELETE FROM datasets WHERE id=?', id);
  audit(user, 'delete-data', 'activity', ds.item_id, ds.name);
}
const datasetMeta = (r) => ({ ...r, columns: JSON.parse(r.columns || '[]'), stats: JSON.parse(r.stats || '{}'), qc: JSON.parse(r.qc || '{}'), data: undefined });

// synthetic instrument capture (used by the "simulate live capture" demo and the seed)
function synth(group, n, rnd = Math.random) {
  const g = (m = 0, s = 1) => m + s * (rnd() + rnd() + rnd() - 1.5) * 2;
  const R = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
  const rows = []; let cols;
  switch (group) {
    case 'ERT': cols = ['Position_m', 'Depth_m', 'App_Resistivity_ohm_m', 'Error_pct']; for (let k = 0; k < n; k++) { const pos = (k % 40) * 5, lvl = Math.floor(k / 40) + 1; rows.push([pos, R(lvl * 2.4), R(60 * Math.exp(0.9 * Math.sin(pos / 38) + 0.18 * lvl + g(0, 0.25))), R(Math.abs(g(1.6, 1.1)))]); } break;
    case 'GPR': cols = ['Distance_m', 'TWT_ns', 'Depth_m', 'Amplitude']; for (let k = 0; k < n; k++) { const d = k * 0.5, t = 8 + (k % 30) * 3; rows.push([R(d), R(t, 1), R(t * 0.05), R(Math.sin(k / 3) * 800 * Math.exp(-t / 90) + g(0, 60), 1)]); } break;
    case 'MASW': cols = ['Frequency_Hz', 'Phase_Velocity_m_s', 'Wavelength_m']; for (let k = 0; k < n; k++) { const f = 4 + k * 0.45, v = 190 + 320 * (1 - Math.exp(-(40 / f) / 14)) + g(0, 9); rows.push([R(f), R(v, 1), R(v / f)]); } break;
    case 'SRT': cols = ['Offset_m', 'FirstBreak_ms']; for (let k = 0; k < n; k++) { const x = k * 2; rows.push([x, R(x < 40 ? x / 0.52 + g(0, 0.6) : 77 + (x - 40) / 2.4 + g(0, 0.5), 1)]); } break;
    case 'VES': cols = ['AB_2_m', 'App_Resistivity_ohm_m']; for (let k = 0; k < n; k++) { const ab = R(1.5 * Math.pow(1.12, k)); rows.push([ab, R(30 + 90 / (1 + Math.exp(-(Math.log(ab) - 2.2) * 2)) - 45 / (1 + Math.exp(-(Math.log(ab) - 4) * 3)) + g(0, 2))]); } break;
    case 'MAG': cols = ['X_m', 'Y_m', 'Total_Field_nT']; for (let k = 0; k < n; k++) { const x = (k % 20) * 2, y = Math.floor(k / 20) * 2; rows.push([x, y, R(42500 + 120 * Math.exp(-((x - 20) ** 2 + (y - 8) ** 2) / 60) + g(0, 8), 1)]); } break;
    case 'EM': cols = ['X_m', 'Y_m', 'Conductivity_mS_m', 'InPhase_ppt']; for (let k = 0; k < n; k++) { const x = (k % 20) * 3, y = Math.floor(k / 20) * 3; rows.push([x, y, R(40 + 25 * Math.sin(x / 15) + g(0, 4)), R(g(0.5, 0.3))]); } break;
    case 'GRAV': cols = ['Station', 'Easting_m', 'Gravity_mGal', 'Elevation_m']; for (let k = 0; k < n; k++) rows.push([k + 1, k * 5, R(978100 + 0.9 * Math.sin(k / 9) + g(0, 0.03), 3), R(612 + g(0, 0.4))]); break;
    case 'HVSR': cols = ['Frequency_Hz', 'HV_Ratio']; for (let k = 0; k < n; k++) { const f = 0.5 + k * 0.25; rows.push([R(f), R(1 + 3.2 * Math.exp(-((f - 3.4) ** 2) / 1.2) + g(0, 0.08))]); } break;
    default: cols = ['Index', 'Value', 'Quality']; for (let k = 0; k < n; k++) rows.push([k + 1, R(g(100, 12)), R(95 + g(0, 3), 1)]);
  }
  return { columns: cols.map((name) => ({ name })), rows };
}
function simulateCapture(user, eqId, itemId) {
  need(user, 'write');
  const eq = getEq(eqId);
  const it = must(q.get('SELECT * FROM order_items WHERE id=?', itemId), 'Activity');
  const n = it.service_group === 'MAG' || it.service_group === 'EM' ? 120 : 80;
  const s = synth(it.service_group, n);
  const out = importDataset(user, itemId, { name: `Live capture ${nowTs().slice(11, 16)} · ${eq.asset_tag}`, rows: s.rows, columns: s.columns, equipment_id: eqId, source: 'instrument' });
  q.run("UPDATE equipment SET last_seen=datetime('now'), conn_mode='API' WHERE id=?", eqId);
  return out;
}

// ---------- API keys / ingest ----------
const hashKey = (k) => crypto.createHash('sha256').update(k).digest('hex');
function createApiKey(user, data) {
  need(user, 'config');
  if (!String(data.name || '').trim()) throw bad('Give the connection a name (e.g. "ERT resistivity meter – Site 2")');
  if (data.equipment_id) getEq(data.equipment_id);
  const key = 'alpha_' + crypto.randomBytes(20).toString('hex');
  const id = insertRow('api_keys', { name: data.name.trim().slice(0, 80), prefix: key.slice(0, 12), key_hash: hashKey(key), equipment_id: data.equipment_id || null, created_by: user.username });
  if (data.equipment_id) q.run("UPDATE equipment SET conn_mode='API' WHERE id=?", data.equipment_id);
  audit(user, 'create', 'api-key', id, data.name);
  return { id, key };
}
function revokeApiKey(user, id) {
  need(user, 'config');
  must(q.get('SELECT id FROM api_keys WHERE id=?', id), 'Connection');
  q.run('UPDATE api_keys SET active=0 WHERE id=?', id);
  audit(user, 'revoke', 'api-key', id, '');
}
const rate = new Map();
function authKey(header, ipAddr) {
  const key = String(header || '');
  if (!/^alpha_[a-f0-9]{40}$/.test(key)) throw new HttpError(401, 'Missing or malformed API key (send it in the X-Alpha-Key header)');
  const row = q.get('SELECT * FROM api_keys WHERE key_hash=? AND active=1', hashKey(key));
  if (!row) throw new HttpError(401, 'Unknown or revoked API key');
  const w = rate.get(row.id) || { t: Date.now(), n: 0 };
  if (Date.now() - w.t > 60e3) { w.t = Date.now(); w.n = 0; }
  if (++w.n > 120) throw new HttpError(429, 'Rate limit: 120 requests per minute per key');
  rate.set(row.id, w);
  q.run("UPDATE api_keys SET last_used=datetime('now'), last_ip=?, calls=calls+1 WHERE id=?", String(ipAddr || '').slice(0, 60), row.id);
  return row;
}
function ingestDataset(key, body) {
  const user = { username: 'instrument:' + key.name.slice(0, 40), role: 'engineer' };
  let eqId = key.equipment_id;
  if (!eqId && body.asset_tag) eqId = q.get('SELECT id FROM equipment WHERE asset_tag=?', String(body.asset_tag))?.id;
  if (!eqId) throw bad('This key is not bound to an instrument: send "asset_tag" in the body');
  const ref = body.activity;
  const it = typeof ref === 'string' && !/^\d+$/.test(ref) ? q.get('SELECT * FROM order_items WHERE report_no=?', ref) : q.get('SELECT * FROM order_items WHERE id=?', Number(ref));
  if (!it) throw bad('Unknown activity. Send the report number (e.g. ALP-R-26-00012) in "activity".');
  const res = importDataset(user, it.id, { name: body.name || 'Instrument upload', text: body.csv, rows: body.rows, columns: body.columns, equipment_id: eqId, source: 'instrument' });
  q.run("UPDATE equipment SET last_seen=datetime('now'), conn_mode='API' WHERE id=?", eqId);
  return { ok: true, dataset_id: res.id, rows: res.rows, quality_score: res.qc.score, activity: it.report_no };
}
function heartbeat(key, body) {
  let eqId = key.equipment_id;
  if (!eqId && body.asset_tag) eqId = q.get('SELECT id FROM equipment WHERE asset_tag=?', String(body.asset_tag))?.id;
  if (!eqId) throw bad('This key is not bound to an instrument: send "asset_tag"');
  q.run("UPDATE equipment SET last_seen=datetime('now'), conn_mode='API' WHERE id=?", eqId);
  return { ok: true, server_time: new Date().toISOString(), equipment: q.get('SELECT asset_tag FROM equipment WHERE id=?', eqId).asset_tag };
}

// ---------- comments ----------
const COMMENT_ENTITIES = new Set(['customer', 'project', 'quotation', 'confirmation', 'order', 'activity', 'report', 'invoice', 'delivery', 'equipment', 'sample', 'ncr', 'inquiry', 'field_report', 'task', 'borehole', 'field_test']);
function addComment(user, entity, id, body) {
  if (!COMMENT_ENTITIES.has(entity)) throw bad('Bad record type');
  if (!can(user, 'write') && !can(user, 'config') && !can(user, 'write_invoice') && user.role !== 'viewer') throw new HttpError(403, 'Not allowed');
  const text = String(body || '').trim();
  if (!text) throw bad('Write a comment first');
  if (text.length > 2000) throw bad('Comments are limited to 2000 characters');
  const cid = insertRow('comments', { entity, entity_id: id, body: text, author: user.username });
  return cid;
}

// ---------- payments ----------
const TERM_DAYS = { Immediate: 0, 'Advance payment': 0, 'Partial advance': 15, 'Next to delivery of report': 7, '30 days': 30, '45 days': 45, '60 days': 60 };
const dueDate = (date, terms) => addDays(date, TERM_DAYS[terms] ?? 0);
function invoicePaid(id) { return q.get('SELECT COALESCE(SUM(amount),0) s FROM payments WHERE invoice_id=?', id).s; }
function addPayment(user, invoiceId, d) {
  need(user, 'record_payment');
  const inv = must(q.get('SELECT * FROM invoices WHERE id=?', invoiceId), 'Invoice');
  if (inv.status !== 'approved') throw bad('Payments can only be recorded against an approved bill of quantity');
  const amount = round2(num(d.amount));
  if (!(amount > 0)) throw bad('Enter the amount received');
  const bal = round2(inv.total - invoicePaid(invoiceId));
  if (amount > bal + 0.005) throw bad(`The amount exceeds the outstanding balance (${bal.toFixed(2)})`);
  const date = d.pay_date || today();
  if (date > today()) throw bad('The payment date cannot be in the future');
  const id = insertRow('payments', { invoice_id: invoiceId, pay_date: date, amount, method: d.method || 'Bank transfer', reference: d.reference || null, notes: d.notes || null, created_by: user.username });
  audit(user, 'payment', 'invoice', invoiceId, `${amount} ${inv.number}`);
  return id;
}
function deletePayment(user, id) {
  need(user, 'record_payment');
  const p = must(q.get('SELECT * FROM payments WHERE id=?', id), 'Payment');
  q.run('DELETE FROM payments WHERE id=?', id);
  audit(user, 'delete-payment', 'invoice', p.invoice_id, String(p.amount));
}

module.exports = {
  calState, isOnline, addDays, addMonths, setActivityEquipment, activityEquipment, equipmentSuggestions, equipmentConflicts, addEquipmentEvent, deleteEquipmentEvent, equipmentImpact,
  parseTable, summarise, importDataset, deleteDataset, datasetMeta, synth, simulateCapture, createApiKey, revokeApiKey, authKey, ingestDataset, heartbeat, hashKey,
  addComment, COMMENT_ENTITIES, TERM_DAYS, dueDate, invoicePaid, addPayment, deletePayment,
};
