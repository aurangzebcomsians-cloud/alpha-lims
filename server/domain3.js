'use strict';
// LIMS core: samples, tests & results, chain of custody, non-conformances (NCR/CAPA).
const { q, tx, audit, number } = require('./db');
const { HttpError, need, can } = require('./auth');
const D = require('./domain');
const E = require('./domain2');

const { must, bad, insertRow, updateRow, today, nowTs, num } = D;

const SAMPLE_TYPES = ['Rock core', 'Soil', 'Groundwater', 'Surface water', 'Sediment', 'Concrete core', 'Aggregate', 'Brine / seawater', 'Other'];
const CONDITIONS = ['Intact', 'Disturbed', 'Damaged container', 'Leaking', 'Contaminated'];
const TEST_LIBRARY = [
  { name: 'Moisture content', method: 'ASTM D2216', unit: '%', min: null, max: null, types: ['Soil', 'Rock core', 'Aggregate', 'Sediment'] },
  { name: 'Bulk density', method: 'ASTM D7263', unit: 'g/cm³', min: 1.4, max: 3.2, types: ['Soil', 'Rock core', 'Concrete core'] },
  { name: 'Specific gravity', method: 'ASTM D854', unit: '-', min: 2.2, max: 3.2, types: ['Soil', 'Aggregate', 'Rock core'] },
  { name: 'Unconfined compressive strength', method: 'ASTM D7012', unit: 'MPa', min: 5, max: null, types: ['Rock core', 'Concrete core'] },
  { name: 'Point load strength index', method: 'ASTM D5731', unit: 'MPa', min: 0.5, max: null, types: ['Rock core'] },
  { name: 'Ultrasonic P-wave velocity', method: 'ASTM D2845', unit: 'm/s', min: 1500, max: null, types: ['Rock core', 'Concrete core'] },
  { name: 'Soil electrical resistivity', method: 'ASTM G57', unit: 'ohm·m', min: 20, max: null, types: ['Soil', 'Sediment'] },
  { name: 'Magnetic susceptibility', method: 'SOP-MS-01', unit: '10⁻³ SI', min: null, max: null, types: ['Soil', 'Rock core', 'Sediment'] },
  { name: 'pH', method: 'APHA 4500-H+', unit: 'pH', min: 6.5, max: 8.5, types: ['Groundwater', 'Surface water', 'Brine / seawater', 'Soil'] },
  { name: 'Electrical conductivity', method: 'APHA 2510', unit: 'µS/cm', min: null, max: 2500, types: ['Groundwater', 'Surface water', 'Brine / seawater', 'Soil'] },
  { name: 'Total dissolved solids', method: 'APHA 2540C', unit: 'mg/L', min: null, max: 1500, types: ['Groundwater', 'Surface water'] },
  { name: 'Chloride', method: 'ASTM D512', unit: 'mg/L', min: null, max: 600, types: ['Groundwater', 'Surface water', 'Soil'] },
  { name: 'Sulfate', method: 'ASTM D516', unit: 'mg/L', min: null, max: 400, types: ['Groundwater', 'Surface water', 'Soil'] },
];
const libFor = (name) => TEST_LIBRARY.find((t) => t.name === name);
const STATUS_LABEL = { registered: 'Registered', in_storage: 'In storage', in_testing: 'In testing', tested: 'Tested', reviewed: 'Reviewed', disposed: 'Disposed', returned: 'Returned' };

const getSample = (id) => must(q.get('SELECT * FROM samples WHERE id=?', id), 'Sample');
const SAMPLE_FIELDS = ['project_id', 'order_id', 'item_id', 'sample_type', 'description', 'source_ref', 'depth_from', 'depth_to', 'latitude', 'longitude', 'collected_at', 'collected_by', 'condition', 'container', 'quantity', 'unit', 'storage_location', 'priority', 'hazard', 'retention_until', 'notes'];
const TURNAROUND = { Urgent: 2, Normal: 7, Low: 14 };

function event(sampleId, ev, user, o = {}) {
  insertRow('sample_events', { sample_id: sampleId, event: ev, from_loc: o.from || null, to_loc: o.to || null, person: o.person || user?.full_name || user?.username || null, notes: o.notes || null, ts: o.ts || nowTs(), created_by: user?.username || null });
}
function refreshStatus(id) {
  const s = getSample(id);
  if (['disposed', 'returned'].includes(s.status)) return;
  const t = q.all('SELECT status, reviewed_at FROM sample_tests WHERE sample_id=?', id);
  let st;
  if (t.length && t.every((x) => x.status === 'completed' && x.reviewed_at)) st = 'reviewed';
  else if (t.length && t.every((x) => x.status === 'completed')) st = 'tested';
  else if (t.some((x) => x.status !== 'pending')) st = 'in_testing';
  else st = s.received_at ? 'in_storage' : 'registered';
  if (st !== s.status) q.run('UPDATE samples SET status=? WHERE id=?', st, id);
}

function validateSample(d, existing) {
  const m = { ...(existing || {}), ...d };
  if (m.depth_from != null && m.depth_to != null && Number(m.depth_to) < Number(m.depth_from)) throw bad('Depth to cannot be less than depth from');
  if (m.quantity != null && m.quantity !== '' && Number(m.quantity) < 0) throw bad('Quantity cannot be negative');
  if (m.collected_at && String(m.collected_at).slice(0, 10) > today()) throw bad('The collection date cannot be in the future');
  if (m.latitude != null && m.latitude !== '' && Math.abs(Number(m.latitude)) > 90) throw bad('Latitude must be between -90 and 90');
  if (m.longitude != null && m.longitude !== '' && Math.abs(Number(m.longitude)) > 180) throw bad('Longitude must be between -180 and 180');
  if (m.sample_type && !SAMPLE_TYPES.includes(m.sample_type)) throw bad('Choose a valid sample type');
}
function registerSample(user, d) {
  need(user, 'write');
  if (!d.project_id) throw bad('Select the project this sample belongs to');
  must(q.get('SELECT id FROM projects WHERE id=?', d.project_id), 'Project');
  if (!d.sample_type) throw bad('Choose the sample type');
  if (!String(d.description || '').trim() && !String(d.source_ref || '').trim()) throw bad('Describe the sample or give its source (e.g. borehole BH-3)');
  validateSample(d);
  if (d.item_id) { const it = must(q.get('SELECT i.id, o.project_id, o.id order_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.id=?', d.item_id), 'Activity'); if (it.project_id !== Number(d.project_id)) throw bad('That activity belongs to a different project'); d.order_id = it.order_id; }
  const row = {};
  for (const f of SAMPLE_FIELDS) if (f in d) row[f] = d[f] === '' ? null : d[f];
  row.hazard = d.hazard ? 1 : 0;
  row.priority = row.priority || 'Normal';
  const date = (d.received_at || today()).slice(0, 10);
  row.code = number('ALP-S', date, 5);
  row.created_by = user.username;
  row.status = d.received_at ? 'in_storage' : 'registered';
  if (d.received_at) { row.received_at = d.received_at; row.received_by = d.received_by || null; }
  row.due_date = d.due_date || E.addDays(date, TURNAROUND[row.priority] ?? 7);
  row.retention_until = row.retention_until || E.addDays(date, 90);
  let id;
  tx(() => {
    id = insertRow('samples', row);
    event(id, 'Registered', user, { to: row.storage_location, notes: row.condition ? `Condition: ${row.condition}` : null });
    if (d.received_at) event(id, 'Received', user, { to: row.storage_location });
    if (Array.isArray(d.tests)) addTests(user, id, d.tests);
  });
  audit(user, 'create', 'sample', id, row.code);
  return { id, code: row.code };
}
function updateSample(user, id, d) {
  need(user, 'write');
  const s = getSample(id);
  if (['disposed', 'returned'].includes(s.status)) throw bad(`This sample is ${s.status} and can no longer be edited`);
  validateSample(d, s);
  const row = {};
  for (const f of SAMPLE_FIELDS) if (f in d && !['project_id', 'order_id'].includes(f)) row[f] = f === 'hazard' ? (d[f] ? 1 : 0) : d[f] === '' ? null : d[f];
  if ('due_date' in d) row.due_date = d.due_date || s.due_date;
  updateRow('samples', id, row);
  audit(user, 'update', 'sample', id, s.code);
}
function sampleAction(user, id, action, p = {}) {
  need(user, 'write');
  const s = getSample(id);
  if (['disposed', 'returned'].includes(s.status)) throw bad(`This sample is already ${s.status}`);
  switch (action) {
    case 'receive': {
      if (s.received_at) throw bad('This sample was already received');
      if (!p.storage_location) throw bad('Enter the storage location (e.g. Rack A / Shelf 2)');
      if (!p.condition) throw bad('Record the condition on receipt');
      updateRow('samples', id, { received_at: p.received_at || nowTs(), received_by: p.received_by || null, condition: p.condition, storage_location: p.storage_location, status: 'in_storage' });
      event(id, 'Received', user, { to: p.storage_location, notes: `Condition: ${p.condition}${p.notes ? '. ' + p.notes : ''}` });
      refreshStatus(id);
      break;
    }
    case 'move': {
      if (!p.to_loc) throw bad('Enter the new location');
      updateRow('samples', id, { storage_location: p.to_loc });
      event(id, 'Moved', user, { from: s.storage_location, to: p.to_loc, notes: p.notes });
      break;
    }
    case 'checkout': {
      if (!p.person) throw bad('Enter who is taking the sample');
      const last = q.get("SELECT event FROM sample_events WHERE sample_id=? AND event IN ('Checked out','Checked in') ORDER BY id DESC LIMIT 1", id);
      if (last && last.event === 'Checked out') throw bad('This sample is already checked out');
      event(id, 'Checked out', user, { from: s.storage_location, person: p.person, notes: p.notes });
      break;
    }
    case 'checkin': {
      const last = q.get("SELECT event FROM sample_events WHERE sample_id=? AND event IN ('Checked out','Checked in') ORDER BY id DESC LIMIT 1", id);
      if (!last || last.event !== 'Checked out') throw bad('This sample is not checked out');
      event(id, 'Checked in', user, { to: p.to_loc || s.storage_location, notes: p.notes });
      if (p.to_loc) updateRow('samples', id, { storage_location: p.to_loc });
      break;
    }
    case 'dispose': {
      if (!String(p.reason || '').trim()) throw bad('Enter the disposal reason / method');
      if (q.get("SELECT 1 FROM sample_tests WHERE sample_id=? AND status<>'completed'", id)) throw bad('Complete or delete the open tests before disposal');
      if (s.retention_until && s.retention_until > today() && !can(user, 'config')) throw bad(`The retention period runs until ${s.retention_until}. A manager must approve early disposal.`);
      updateRow('samples', id, { status: 'disposed', storage_location: null });
      event(id, 'Disposed', user, { notes: p.reason });
      break;
    }
    case 'return': {
      if (!String(p.person || '').trim()) throw bad('Enter who the sample is returned to');
      updateRow('samples', id, { status: 'returned', storage_location: null });
      event(id, 'Returned to client', user, { person: p.person, notes: p.notes });
      break;
    }
    default: throw bad('Unknown action');
  }
  audit(user, action, 'sample', id, s.code);
}
function deleteSample(user, id) {
  need(user, 'delete');
  const s = getSample(id);
  if (q.get("SELECT 1 FROM sample_tests WHERE sample_id=? AND status='completed'", id)) throw bad('This sample has recorded results. Dispose it instead of deleting.');
  tx(() => { q.run('DELETE FROM sample_tests WHERE sample_id=?', id); q.run('DELETE FROM sample_events WHERE sample_id=?', id); q.run('DELETE FROM files WHERE entity=? AND entity_id=?', 'sample', id); q.run('DELETE FROM samples WHERE id=?', id); });
  audit(user, 'delete', 'sample', id, s.code);
}

// ---------- tests & results ----------
function addTests(user, sampleId, tests) {
  need(user, 'write');
  const s = getSample(sampleId);
  if (['disposed', 'returned'].includes(s.status)) throw bad('This sample is closed');
  if (!Array.isArray(tests) || !tests.length) throw bad('Choose at least one test');
  const ids = [];
  tx(() => {
    for (const t of tests) {
      const lib = libFor(t.test_name);
      if (!lib && !String(t.test_name || '').trim()) throw bad('Test name is required');
      ids.push(insertRow('sample_tests', { sample_id: sampleId, test_name: lib ? lib.name : String(t.test_name).trim(), method: t.method ?? lib?.method ?? null, unit: t.unit ?? lib?.unit ?? null, spec_min: t.spec_min ?? lib?.min ?? null, spec_max: t.spec_max ?? lib?.max ?? null, equipment_id: t.equipment_id || null, analyst: t.analyst || null, created_by: user.username }));
    }
    refreshStatus(sampleId);
  });
  audit(user, 'add-tests', 'sample', sampleId, `${ids.length} test(s)`);
  return ids;
}
const getTest = (id) => must(q.get('SELECT * FROM sample_tests WHERE id=?', id), 'Test');
function updateTest(user, id, d) {
  need(user, 'write');
  const t = getTest(id);
  const s = getSample(t.sample_id);
  if (['disposed', 'returned'].includes(s.status)) throw bad('This sample is closed');
  if (t.reviewed_at) throw bad('This result was reviewed. Ask the reviewer to reject it before changing it.');
  const f = {};
  for (const k of ['analyst', 'equipment_id', 'spec_min', 'spec_max', 'unit', 'method', 'notes', 'tested_at', 'result_text']) if (k in d) f[k] = d[k] === '' ? null : d[k];
  const hasResult = d.result_value !== undefined && d.result_value !== null && d.result_value !== '';
  if (hasResult) { f.result_value = Number(d.result_value); if (!Number.isFinite(f.result_value)) throw bad('The result must be a number'); }
  if (d.status === 'in_progress' && !hasResult) f.status = 'in_progress';
  const m = { ...t, ...f };
  if (m.spec_min != null && m.spec_max != null && Number(m.spec_min) > Number(m.spec_max)) throw bad('The minimum specification cannot exceed the maximum');
  if (hasResult || (f.result_text && !t.result_value && t.result_value !== 0)) {
    if (!m.analyst) throw bad('Choose the analyst who performed the test');
    f.tested_at = f.tested_at || m.tested_at || today();
    if (String(f.tested_at).slice(0, 10) > today()) throw bad('The test date cannot be in the future');
    if (s.collected_at && String(f.tested_at).slice(0, 10) < String(s.collected_at).slice(0, 10)) throw bad('The test date cannot be before the sample was collected');
    if (m.equipment_id) {
      const eq = must(q.get('SELECT * FROM equipment WHERE id=?', m.equipment_id), 'Equipment');
      if (eq.status !== 'Active') throw bad(`${eq.asset_tag} is "${eq.status}" and cannot be used for results`);
      if (E.calState(eq.next_cal, String(f.tested_at).slice(0, 10)) === 'overdue' && !(d.override_reason && can(user, 'config'))) throw bad(`${eq.asset_tag} calibration expired on ${eq.next_cal}. Use a calibrated instrument (a manager can override with a reason).`);
    }
    f.status = 'completed';
    if (hasResult) {
      const v = f.result_value, mn = m.spec_min, mx = m.spec_max;
      f.flag = mn == null && mx == null ? 'n/a' : (mn != null && v < mn) || (mx != null && v > mx) ? 'fail' : 'pass';
    }
  }
  tx(() => { updateRow('sample_tests', id, f); refreshStatus(t.sample_id); });
  audit(user, 'result', 'sample', t.sample_id, `${t.test_name}${hasResult ? ' = ' + f.result_value : ''}`);
}
function reviewTest(user, id, decision, note) {
  need(user, 'check_report');
  const t = getTest(id);
  if (t.status !== 'completed') throw bad('Only a completed result can be reviewed');
  if (decision === 'reject') {
    if (!String(note || '').trim()) throw bad('Explain why the result is rejected');
    tx(() => { q.run("UPDATE sample_tests SET reviewed_by=NULL, reviewed_at=NULL, status='in_progress', notes=? WHERE id=?", `Rejected by ${user.username}: ${note.trim()}`, id); refreshStatus(t.sample_id); });
  } else if (decision === 'approve') {
    if (t.reviewed_at) throw bad('Already reviewed');
    tx(() => { updateRow('sample_tests', id, { reviewed_by: user.username, reviewed_at: nowTs() }); refreshStatus(t.sample_id); });
  } else throw bad('Unknown decision');
  audit(user, decision === 'approve' ? 'review-result' : 'reject-result', 'sample', t.sample_id, t.test_name);
}
function deleteTest(user, id) {
  need(user, 'write');
  const t = getTest(id);
  if (t.status === 'completed') throw bad('A completed result cannot be deleted');
  tx(() => { q.run('DELETE FROM sample_tests WHERE id=?', id); refreshStatus(t.sample_id); });
}

// ---------- NCR / CAPA ----------
const NCR_CATEGORIES = ['Equipment', 'Sample handling', 'Test result', 'Report', 'Process', 'Customer complaint', 'Safety', 'Document control'];
const getNcr = (id) => must(q.get('SELECT * FROM ncrs WHERE id=?', id), 'Non-conformance');
function createNcr(user, d) {
  if (user.role === 'viewer') throw new HttpError(403, 'Your role does not have permission for this action');
  if (!String(d.title || '').trim()) throw bad('Give the non-conformance a short title');
  if (!NCR_CATEGORIES.includes(d.category)) throw bad('Choose a category');
  if (!['Minor', 'Major', 'Critical'].includes(d.severity || 'Minor')) throw bad('Choose a severity');
  const row = { code: number('ALP-NC', today(), 3), title: d.title.trim().slice(0, 160), description: d.description || null, category: d.category, severity: d.severity || 'Minor', source: d.source || 'Internal', related_entity: d.related_entity || null, related_id: d.related_id || null, owner: d.owner || null, due_date: d.due_date || E.addDays(today(), d.severity === 'Critical' ? 7 : d.severity === 'Major' ? 14 : 30), opened_by: user.username };
  const id = insertRow('ncrs', row);
  audit(user, 'create', 'ncr', id, row.code);
  return id;
}
function updateNcr(user, id, d) {
  need(user, 'write');
  const n = getNcr(id);
  if (n.status === 'closed') throw bad('A closed non-conformance cannot be edited. Reopen it first.');
  const f = {};
  for (const k of ['title', 'description', 'category', 'severity', 'source', 'owner', 'due_date', 'root_cause', 'corrective_action', 'preventive_action', 'effectiveness', 'related_entity', 'related_id']) if (k in d) f[k] = d[k] === '' ? null : d[k];
  updateRow('ncrs', id, f);
  audit(user, 'update', 'ncr', id, n.code);
}
function ncrAction(user, id, action, d = {}) {
  const n = getNcr(id);
  const set = { ...Object.fromEntries(['owner', 'due_date', 'root_cause', 'corrective_action', 'preventive_action', 'effectiveness'].filter((k) => d[k]).map((k) => [k, d[k]])) };
  const m = { ...n, ...set };
  switch (action) {
    case 'investigate': need(user, 'write'); if (n.status !== 'open') throw bad('Only an open non-conformance can move to investigation'); if (!m.owner) throw bad('Assign an owner'); set.status = 'investigating'; break;
    case 'plan': need(user, 'write'); if (n.status !== 'investigating') throw bad('Investigate first'); if (!String(m.root_cause || '').trim()) throw bad('Record the root cause'); if (!String(m.corrective_action || '').trim()) throw bad('Describe the corrective action'); set.status = 'action'; break;
    case 'close': need(user, 'config'); if (n.status !== 'action') throw bad('Only a non-conformance with an action plan can be closed'); if (!String(m.effectiveness || '').trim()) throw bad('Record how you verified the action was effective'); set.status = 'closed'; set.closed_by = user.username; set.closed_at = nowTs(); break;
    case 'reopen': need(user, 'config'); if (n.status !== 'closed') throw bad('Not closed'); set.status = 'investigating'; set.closed_by = null; set.closed_at = null; break;
    default: throw bad('Unknown action');
  }
  updateRow('ncrs', id, set);
  audit(user, action, 'ncr', id, n.code);
}

module.exports = { SAMPLE_TYPES, CONDITIONS, TEST_LIBRARY, STATUS_LABEL, NCR_CATEGORIES, registerSample, updateSample, sampleAction, deleteSample, addTests, updateTest, reviewTest, deleteTest, refreshStatus, event, createNcr, updateNcr, ncrAction, TURNAROUND };
