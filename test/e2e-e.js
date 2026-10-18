// Area E checks (configuration, equipment, fleet). Run against a throwaway instance:
//   T=$(mktemp -d); ALPHA_DATA=$T node server/seed.js; ALPHA_DATA=$T PORT=4416 node server/index.js &
//   BASE=http://localhost:4416 node test/e2e-e.js
const BASE = process.env.BASE || 'http://localhost:4416';
let cookie = '', pass = 0, fail = 0;
const call = async (m, u, b, ck) => {
  const r = await fetch(BASE + u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha', cookie: ck ?? cookie }, body: b ? JSON.stringify(b) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie'); if (sc && ck === undefined) cookie = sc.split(';')[0];
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (_) {}
  return { s: r.status, j, t };
};
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const TINY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
(async () => {
  await call('POST', '/api/login', { username: 'demo', password: 'Alpha@2026' });

  // ---------- lookups ----------
  const xl = (await call('GET', '/api/x-lookups')).j;
  ok(xl.equipment_types.length > 5 && xl.vehicle_types.includes('Car') && xl.fuel_brands.length, 'extended lookup lists exist');
  const add = await call('POST', '/api/x-lookups', { kind: 'equipment_makes', value: 'E2E Make' });
  ok(add.s === 200 && add.j.values.includes('E2E Make'), 'add new lookup value');
  ok((await call('POST', '/api/x-lookups', { kind: 'equipment_makes', value: 'e2e make' })).j.existed === true, 'duplicate lookup value is not added twice');
  ok((await call('POST', '/api/x-lookups', { kind: 'nope', value: 'x' })).s === 400, 'unknown lookup list refused');
  ok((await call('GET', '/api/x-lookups-edit')).j.length >= 20, 'lookup editor lists the new lists');
  ok((await call('PUT', '/api/x-lookups-edit', { kind: 'equipment_makes', values: null })).s === 200, 'reset lookup list');

  // ---------- employees ----------
  const emps = (await call('GET', '/api/employees')).j;
  ok(emps.length >= 14 && emps[0].full_name && 'is_driver' in emps[0] && 'vacation_left' in emps[0] && !('photo' in emps[0]), 'employee list has the spec columns and no photo blob');
  ok(emps.filter((e) => e.job_title).length >= 10 && emps.some((e) => e.start_date), 'demo employees completed');
  const sup = emps[0].id;
  const e1 = await call('POST', '/api/employees', { first_name: 'Test', middle_name: 'Mid', last_name: 'Person', title: 'Eng.', job_title: 'Geophysicist', email: 'test.person@alpha.example', department: 'Geophysical', supervisor_id: sup, is_site: true, is_driver: true, is_driller: false, start_date: '2025-01-10', vacation_days: 21, vacation_taken: 3, visa_title: 'Engineer', mobile: '0500000000', photo: TINY });
  ok(e1.s === 200 && e1.j.id, 'create employee');
  const eid = e1.j.id;
  const g1 = (await call('GET', '/api/employees/' + eid)).j;
  ok(g1.full_name === 'Eng. Test Mid Person' && g1.staff_type === 'Site' && g1.is_driver === 1 && g1.has_photo === 1 && g1.vacation_left === 18 && g1.code, 'employee: auto full name, staff type from flags, photo, vacation balance, code');
  const ph = await fetch(BASE + `/api/employees/${eid}/photo`, { headers: { cookie } });
  ok(ph.status === 200 && ph.headers.get('content-type') === 'image/png', 'employee photo is served');
  ok((await call('POST', '/api/employees', { first_name: 'Dup', last_name: 'Mail', email: 'test.person@alpha.example' })).s === 400, 'duplicate employee email refused');
  ok((await call('POST', '/api/employees', { first_name: 'X' })).s === 400, 'last name required');
  ok((await call('PUT', '/api/employees/' + eid, { start_date: '2025-05-01', end_date: '2025-01-01' })).s === 400, 'end date before start date refused');
  ok((await call('PUT', '/api/employees/' + eid, { vacation_taken: 40 })).s === 400, 'vacation taken above entitlement refused');
  ok((await call('PUT', '/api/employees/' + eid, { supervisor_id: eid })).s === 400, 'cannot supervise yourself');
  ok((await call('PUT', '/api/employees/' + sup, { supervisor_id: eid })).s === 400, 'reporting loop refused');
  ok((await call('PUT', '/api/employees/' + eid, { photo: 'data:text/html;base64,AAAA' })).s === 400, 'non-image photo refused');
  ok((await call('PUT', '/api/employees/' + eid, { is_lab: true, is_site: false, middle_name: null })).s === 200 && (await call('GET', '/api/employees/' + eid)).j.full_name === 'Eng. Test Person', 'staff flags and full name follow edits');
  const lg = await call('PUT', '/api/employees/' + eid, { staff_type: 'Site' });
  ok(lg.s === 200 && (await call('GET', '/api/employees/' + eid)).j.is_site === 1, 'legacy staff_type payload still works');

  // ---------- equipment ----------
  const eqs = (await call('GET', '/api/equipment')).j;
  ok(eqs.length >= 20 && eqs.every((e) => 'eq_type' in e && 'project_name' in e && 'cal_occurrence' in e), 'equipment list carries the new columns');
  ok(eqs.filter((e) => e.eq_type).length >= 20 && eqs.filter((e) => e.cal_sched_mode).length >= 15, 'demo equipment completed (types, schedules)');
  const q1 = await call('POST', '/api/equipment', { description: 'GPR TEST', alt_id: 'GPR001-E2E', legacy_id: 'L-1', eq_type: 'GPR unit', make: 'Acme', serial_no: 'S123', model: 'GPR YWX', manufacturer: 'Magnus Instruments', department: 'Geophysical', status: 'Active',
    tolerance_basis: 'Absolute', tolerance: '0.5', range_capacity: '25 - 1000', range_unit: 'MHz', resolution: '1', resolution_unit: 'MHz', traceability: 'NIST', display_type: 'Digital', is_master: true,
    cal_method: 'ASTM', cal_procedure_no: 'P-1', last_cal: '2025-05-15', has_next_cal: true, cal_sched_mode: 'yearly', cal_sched_day: 15, cal_sched_month: 5, cal_external: true, cal_provider: 'Gulf Calibration Services', cal_cert_no: 'C5656566', cal_status: 'In Tolerance', cal_reminder: true,
    last_maint: '2025-05-15', has_next_maint: true, maint_sched_mode: 'months', maint_sched_every: 2, maint_reminder: true, maint_status: 'Maintained', uncertainties: [{ value: 0.5, unit: '%', on_date: '2025-05-15' }, { value: 0.4, unit: '%', on_date: '2026-01-01' }] });
  ok(q1.s === 200, 'create equipment with schedules: ' + JSON.stringify(q1.j));
  const qid = q1.j.id;
  const gq = (await call('GET', '/api/equipment/' + qid)).j;
  ok(gq.next_cal === '2026-05-15' && /15th May/.test(gq.cal_occurrence), 'yearly schedule computes next calibration 15-05-2026 and its text: ' + gq.next_cal + ' / ' + gq.cal_occurrence);
  ok(gq.next_maint === '2025-07-15' && /2 months/.test(gq.maint_occurrence) && gq.cal_freq_months === 12 && gq.maint_freq_months === 2, 'two-monthly maintenance schedule computes next maintenance 15-07-2025');
  ok(gq.is_master === 1 && gq.eq_type === 'GPR unit' && gq.cal_external === 1 && gq.asset_tag, 'equipment details saved');
  const unc = (await call('GET', `/api/uncertainties?entity=equipment&entity_id=${qid}`)).j;
  ok(unc.length === 2 && gq.uncertainty === 0.4 && gq.uncertainty_unit === '%', 'uncertainty list stored, latest mirrored');
  ok((await call('POST', '/api/equipment', { description: 'Dup alt', alt_id: 'gpr001-e2e' })).s === 400, 'alternative id must be unique');
  ok((await call('PUT', '/api/equipment/' + qid, { cal_sched_mode: 'yearly', cal_sched_day: 31, cal_sched_month: 2 })).s === 400, 'impossible schedule day refused');
  ok((await call('PUT', '/api/equipment/' + qid, { cal_sched_mode: 'months', cal_sched_every: 0 })).s === 400, 'zero-month schedule refused');
  ok((await call('PUT', '/api/equipment/' + qid, { last_cal: '2999-01-01' })).s === 400, 'future calibration date refused');
  const pv = (await call('GET', '/api/x-schedule?mode=months&every=6&last=2025-05-15')).j;
  ok(pv.next === '2025-11-15' && /6 months/.test(pv.text), 'schedule preview: every 6 months');
  const pv2 = (await call('GET', '/api/x-schedule?mode=yearly&day=31&month=4')).s;
  ok(pv2 === 400, 'schedule preview rejects 31 April');
  ok((await call('GET', '/api/x-schedule?mode=once&once=2030-01-02')).j.next === '2030-01-02', 'schedule preview: once');
  const upd = await call('PUT', '/api/equipment/' + qid, { cal_sched_mode: 'months', cal_sched_every: 6, cal_sched_day: null, cal_sched_month: null });
  ok(upd.s === 200 && (await call('GET', '/api/equipment/' + qid)).j.next_cal === '2025-11-15', 'switching to every 6 months recomputes the next date');
  const off = await call('PUT', '/api/equipment/' + qid, { has_next_cal: false });
  const go = (await call('GET', '/api/equipment/' + qid)).j;
  ok(off.s === 200 && go.next_cal === null && go.cal_state === 'n/a', 'no next calibration clears the date');
  await call('PUT', '/api/equipment/' + qid, { has_next_cal: true, cal_sched_mode: 'yearly', cal_sched_day: 15, cal_sched_month: 5 });
  const ev = await call('POST', `/api/equipment/${qid}/events`, { kind: 'calibration', event_date: '2026-05-10', cert_no: 'C777', result: 'pass', cert_date: '2026-05-09', report_no: 'R-77', report_date: '2026-05-10', ncr_no: '', vendor: 'Gulf Calibration Services' });
  const ge = (await call('GET', '/api/equipment/' + qid)).j;
  const evrow = ge.events.find((x) => x.cert_no === 'C777');
  ok(ev.s === 200 && evrow && evrow.report_no === 'R-77' && evrow.cert_date === '2026-05-09', 'calibration history keeps certificate / report columns');
  ok(ge.next_cal === '2027-05-15' && ge.last_cal === '2026-05-10', 'recording a calibration moves next date along the yearly schedule: ' + ge.next_cal);
  ok((await call('POST', `/api/equipment/${qid}/events`, { kind: 'calibration', event_date: '2026-05-11', result: 'pass' })).s === 400, 'calibration still needs a certificate number');
  await call('POST', `/api/equipment/${qid}/events`, { kind: 'calibration', event_date: '2026-09-01', cert_no: 'C778', result: 'pass' });
  const rg = (await call('GET', '/api/equipment/' + qid)).j;
  ok(rg.cal_sched_day === 1 && rg.cal_sched_month === 9 && rg.next_cal === '2027-09-01' && /1st September/.test(rg.cal_occurrence), 'a calibration far from its yearly slot starts a new yearly cycle: ' + rg.next_cal + ' / ' + rg.cal_occurrence);
  const evx = (await call('GET', '/api/uncertainties?entity=equipment&entity_id=' + qid)).j; ok(Array.isArray(evx), 'uncertainty endpoint');
  const lab = await call('GET', `/print/equipment/${qid}`);
  ok(lab.s === 200 && /Name/.test(lab.t) && /Serial #/.test(lab.t) && /Next calib/.test(lab.t) && /<svg/.test(lab.t) && (lab.t.match(/class="lbl"/g) || []).length === 2, 'calibration label has two sticker pages with QR');
  ok((await call('GET', `/print/equipment/${qid}?size=small`)).t.includes('60mm 40mm'), 'label size option');
  ok((await call('DELETE', '/api/equipment/' + eqs[0].id)).s === 400, 'equipment used in the field cannot be deleted');
  ok((await call('DELETE', '/api/equipment/' + qid)).s === 200, 'unused equipment can be deleted');

  // ---------- services ----------
  const svcs = (await call('GET', '/api/services')).j;
  ok(svcs.length >= 20 && 'prep_days' in svcs[0] && 'param_count' in svcs[0] && 'plugin_type' in svcs[0], 'service list has the new columns');
  ok(svcs.filter((s) => s.param_count > 0).length >= 8 && svcs.filter((s) => s.equipment_count > 0).length >= 8 && svcs.every((s) => s.staff_count > 0), 'demo services have parameters, equipment and staff');
  const s1 = await call('POST', '/api/services', { description: 'Electro magnetic locator for utility', service_group: 'EM', short_name: 'EMLX', type: 'Service', activity_type: 'Geophysical Testing', location: 'Geophysical in-situ', generate_report: true, template_type: 'External file', report_title: 'EM survey', prep_days: 1, test_days: 2, report_days: 5, price: 0, unit: 'm',
    show_in_price_list: true, visible_to_customer: true, active: true, spec_code: 'N/A', pass_fail_required: true, uncertainties: [{ value: 2, unit: '%' }],
    params: [{ kind: 'Parameter', name: 'Frequency', unit: 'kHz', spec_min: 1, spec_max: 100 }, { kind: 'Element', name: 'Anomaly' }], equipment_ids: [eqs[0].id, eqs[1].id], staff_ids: [emps[2].id] });
  ok(s1.s === 200, 'create service ' + JSON.stringify(s1.j));
  const sg = (await call('GET', '/api/services/' + s1.j.id)).j;
  ok(sg.params.length === 2 && sg.equipment_ids.length === 2 && sg.staff_ids.length === 1 && sg.uncertainties.length === 1 && sg.plugin_type === 'External File' && sg.prep_days === 1 && sg.date_added, 'service tabs saved (elements, equipment, staff, uncertainty, plugin type)');
  ok((await call('POST', '/api/services', { description: 'x', service_group: 'EM', type: 'Weird' })).s === 400, 'service type validated');
  ok((await call('POST', '/api/services', { description: 'x', service_group: 'EM', price: -1 })).s === 400, 'negative price refused');
  ok((await call('PUT', '/api/services/' + s1.j.id, { params: [{ kind: 'Parameter', name: 'Bad', spec_min: 9, spec_max: 1 }] })).s === 400, 'parameter limits validated');
  ok((await call('PUT', '/api/services/' + s1.j.id, { template_type: 'None' })).s === 200 && (await call('GET', '/api/services/' + s1.j.id)).j.plugin_type === null, 'template None clears plugin type');
  const cp = await call('POST', `/api/services/${s1.j.id}/copy`);
  ok(cp.s === 200 && (await call('GET', '/api/services/' + cp.j.id)).j.params.length === 2, 'copy a service with its parameters');
  ok((await call('DELETE', '/api/services/' + cp.j.id)).s === 200 && (await call('DELETE', '/api/services/' + s1.j.id)).s === 200, 'delete services');
  ok((await call('DELETE', '/api/services/' + svcs[0].id)).s === 400, 'service used in quotations cannot be deleted');

  // ---------- vehicles ----------
  const veh = (await call('GET', '/api/vehicles')).j;
  ok(veh.length >= 8 && 'name_ar' in veh[0] && 'drivers_list' in veh[0] && 'license_state' in veh[0] && veh.filter((v) => v.name_ar).length >= 8, 'vehicle list has Arabic columns and drivers');
  const v1 = await call('POST', '/api/vehicles', { name: 'Camry E2E', name_ar: 'كامري', odometer: 20000, odometer_unit: 'Kilometer', year: 2023, is_external: false, grp: 'Geophysical', vtype: 'Car', vtype_ar: 'سيارة', manufacturer: 'Toyota', color: 'Black', custom_no: 'ET-N-1', chassis_no: 'CH-E2E-1', engine_no: 'EN1', engine_capacity: '2500', gear: 'Automatic', tyres: '215/55 R17', fuel_type: 'Petrol 95', fuel_brand: 'Aldrees', status: 'Active',
    service_started: '2024-01-01', department: 'Geophysical', plate_no: 'E2E 1234', plate_ar: 'ي ٢ ي ١٢٣٤', license_no: 'L1', license_expiry: '2027-01-01', insurance_company: 'Tawuniya', insurance_no: 'I1', insurance_fees: 2500, insurance_expiry: '2026-11-01', rented: true, rent_period: 'Monthly', monthly_rent: 2500, rent_details: 'Vintage', driver_ids: [emps[2].id, emps[3].id], photo: TINY });
  ok(v1.s === 200, 'create vehicle ' + JSON.stringify(v1.j));
  const vg = (await call('GET', '/api/vehicles/' + v1.j.id)).j;
  ok(vg.driver_ids.length === 2 && vg.driver === emps[2].id && vg.drivers_list.includes(',') && vg.has_photo === 1 && vg.name_ar === 'كامري' && vg.rent_period === 'Monthly', 'vehicle: several drivers, Arabic name, rent, photo');
  ok((await call('POST', '/api/vehicles', { name: 'Dup plate', plate_no: 'e2e 1234' })).s === 400, 'duplicate plate refused');
  ok((await call('POST', '/api/vehicles', { name: 'Dup chassis', chassis_no: 'ch-e2e-1' })).s === 400, 'duplicate chassis refused');
  ok((await call('PUT', '/api/vehicles/' + v1.j.id, { service_started: '2025-01-01', service_ended: '2024-01-01' })).s === 400, 'service end before start refused');
  ok((await call('PUT', '/api/vehicles/' + v1.j.id, { rented: false })).s === 200 && (await call('GET', '/api/vehicles/' + v1.j.id)).j.rent_period === null, 'turning rent off clears rent details');
  ok((await call('PUT', '/api/vehicles/' + v1.j.id, { insurance_expiry: '2026-10-25' })).s === 200, 'update insurance expiry');
  const notes = (await call('GET', '/api/notifications')).j;
  ok(notes.items.some((n) => n.group === 'fleet' || /Camry E2E/.test(n.title)), 'expiring insurance appears in notifications: ' + notes.count);
  ok((await call('DELETE', '/api/vehicles/' + v1.j.id)).s === 200, 'delete vehicle');

  // ---------- masters ----------
  const sch = (await call('GET', '/api/masters-schema')).j;
  ok(sch.department.fields.some((f) => f.key === 'abbreviation') && sch.currency.fields.some((f) => f.key === 'symbol') && sch.business_unit.fields.some((f) => f.key === 'tax_no'), 'master schemas extended');
  const dp = await call('POST', '/api/masters/department', { code: 'E2E', name: 'E2E Dept', abbreviation: 'e2e', arabic_name: 'قسم' });
  ok(dp.s === 200, 'create department');
  const dl = (await call('GET', '/api/masters/department')).j.find((x) => x.id === dp.j.id);
  ok(dl.abbreviation === 'E2E' && 'file_count' in dl, 'abbreviation upper-cased, list has file count');
  ok((await call('POST', '/api/masters/department', { code: 'E3', name: 'Other', abbreviation: 'E2E' })).s === 400, 'duplicate abbreviation refused');
  ok((await call('POST', '/api/masters/department', { code: 'E4', name: 'Bad', abbreviation: 'bad abbr!' })).s === 400, 'abbreviation format validated');
  ok((await call('DELETE', '/api/masters-item/' + dp.j.id)).s === 200, 'delete department');
  ok((await call('POST', '/api/masters/currency', { code: 'xxx', name: 'Test', value: 0 })).s === 400, 'currency rate must be positive');
  const cat = await call('POST', '/api/masters/category', { name: 'E2E Category', abbreviation: 'GPH-Z', category: 'Quotation' });
  ok(cat.s === 200 && (await call('DELETE', '/api/masters-item/' + cat.j.id)).s === 200, 'category with abbreviation');

  // ---------- settings & users ----------
  const xs = (await call('GET', '/api/x-settings')).j;
  ok('company_name_ar' in xs && xs.reminder_days === '30', 'extended settings');
  ok((await call('PUT', '/api/x-settings', { reminder_days: 0 })).s === 400, 'reminder days validated');
  ok((await call('PUT', '/api/x-settings', { company_vat: '123' })).s === 400, 'VAT number validated');
  ok((await call('PUT', '/api/x-settings', { company_name_ar: 'ألفا', reminder_days: 45 })).s === 200 && (await call('GET', '/api/x-settings')).j.reminder_days === '45', 'settings saved');
  await call('PUT', '/api/x-settings', { reminder_days: 30 });
  const users = (await call('GET', '/api/users')).j;
  const viewer = users.find((u) => u.username === 'viewer.demo');
  ok((await call('POST', `/api/users/${viewer.id}/enable`, { active: false })).s === 200 && (await call('GET', '/api/users')).j.find((u) => u.id === viewer.id).active === 0, 'disable a user');
  ok((await call('POST', `/api/users/${viewer.id}/enable`, { active: true })).s === 200, 'enable a user');
  const me = users.find((u) => u.username === 'demo');
  ok((await call('POST', `/api/users/${me.id}/enable`, { active: false })).s === 400, 'cannot disable your own account');
  ok((await call('PUT', `/api/users/${viewer.id}/profile`, { employee_id: eid, phone: '0555' })).s === 200 && (await call('GET', '/api/users-extra')).j.find((u) => u.id === viewer.id).employee_id === eid, 'link a user to an employee');
  await call('PUT', `/api/users/${viewer.id}/profile`, { employee_id: null });
  const login = await call('POST', '/api/login', { username: 'viewer.demo', password: 'Alpha@2026' }, '');
  ok(login.s === 200, 'viewer can sign in');
  const vcookie = (await fetch(BASE + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'alpha' }, body: JSON.stringify({ username: 'viewer.demo', password: 'Alpha@2026' }) })).headers.get('set-cookie').split(';')[0];
  ok((await call('POST', '/api/employees', { first_name: 'No', last_name: 'Rights' }, vcookie)).s === 403, 'read-only user cannot add employees');
  ok((await call('POST', '/api/x-lookups', { kind: 'equipment_makes', value: 'Nope' }, vcookie)).s === 403, 'read-only user cannot add lookup values');

  // ---------- employee delete rules ----------
  ok((await call('DELETE', '/api/employees/' + sup)).s === 400, 'supervisor with reports cannot be deleted');
  ok((await call('DELETE', '/api/employees/' + eid)).s === 200, 'new employee can be deleted');

  console.log(`\nE2E area E result: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
