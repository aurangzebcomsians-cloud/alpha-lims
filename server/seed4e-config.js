'use strict';
// v4e demo data for configuration, equipment and fleet: completes the new employee / equipment / service / vehicle / master fields.
// Idempotent: guarded by settings flag seed_v4e. Only EMPTY columns are filled; a few records stay deliberately incomplete.
const { q, tx, getSetting, setSetting } = require('./db');

function seedConfig() {
  if (getSetting('seed_v4e', '') === '1') return;
  if (!q.get('SELECT 1 FROM employees LIMIT 1')) return;
  let seed = 4545;
  const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (a, b) => Math.floor(rnd() * (b - a + 1)) + a;
  const pick = (a) => a[ri(0, a.length - 1)];
  const skip = (p) => rnd() < p;
  const blank = (v) => v == null || String(v).trim() === '';
  const today = new Date().toISOString().slice(0, 10);
  const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
  const { nextFromSchedule, occurrenceText, addMonths } = require('./x-config');
  const fill = (table, row, vals) => {
    const ch = {};
    for (const [k, v] of Object.entries(vals)) if (v !== undefined && v !== null && blank(row[k])) ch[k] = v;
    if (Object.keys(ch).length) q.run(`UPDATE ${table} SET ${Object.keys(ch).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(ch), row.id);
  };
  const M = (kind, o) => q.run(`INSERT INTO masters(kind,${Object.keys(o).join(',')},created_by) VALUES(?,${Object.keys(o).map(() => '?').join(',')},'demo')`, kind, ...Object.values(o));

  tx(() => {
    // ----- configuration registers -----
    const depts = q.all("SELECT * FROM masters WHERE kind='department'");
    const ABBR = { Geophysical: 'GPH', Geotechnical: 'GTE', 'Materials Testing': 'MAT', Administration: 'ADM', Finance: 'FIN' };
    for (const [code, name, abbr] of [['ADM', 'Administration', 'ADM'], ['FIN', 'Finance', 'FIN']]) if (!depts.some((d) => d.name === name)) M('department', { code, name, abbreviation: abbr, contact: 'Head of department', notes: 'Support department.' });
    const headOf = { Geophysical: 1, Geotechnical: 2, 'Materials Testing': 6 };
    for (const d of q.all("SELECT * FROM masters WHERE kind='department'")) fill('masters', d, { abbreviation: ABBR[d.name] || String(d.name).slice(0, 3).toUpperCase(), manager_id: headOf[d.name] || (d.name === 'Finance' ? 13 : null), business_unit: 'Alpha Riyadh', arabic_name: { Geophysical: 'الجيوفيزياء', Geotechnical: 'الجيوتقنية', 'Materials Testing': 'فحص المواد', Administration: 'الإدارة', Finance: 'المالية' }[d.name] });
    const CAT_ABBR = { 'Proposal for Geophysical': 'GPH-Q', 'Proposal for Materials': 'MAT-Q', 'Proposal for Geotechnical': 'GTE-Q', 'Geophysical Testing': 'GPH-O', 'Materials Testing': 'MAT-O', 'Calibration certificate': 'CAL-F' };
    for (const c of q.all("SELECT * FROM masters WHERE kind='category'")) fill('masters', c, { abbreviation: CAT_ABBR[c.name] || String(c.name).split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 4) + '-X', department: /Material/.test(c.name) ? 'Materials Testing' : /Geotech/.test(c.name) ? 'Geotechnical' : 'Geophysical' });
    const SYM = { SAR: 'ر.س', USD: '$', EUR: '€', AED: 'د.إ', JOD: 'د.ا' };
    for (const c of q.all("SELECT * FROM masters WHERE kind='currency'")) fill('masters', c, { symbol: SYM[c.code] || c.code, rate_date: addDays(today, -ri(1, 40)), decimals: c.code === 'JOD' ? 3 : 2 });
    for (const b of q.all("SELECT * FROM masters WHERE kind='business_unit'")) fill('masters', b, { arabic_name: /Eastern/.test(b.name) ? 'ألفا المنطقة الشرقية' : 'ألفا الرياض', city: /Eastern/.test(b.name) ? 'Dammam' : 'Riyadh', country: 'Saudi Arabia', tax_no: '3000123456' + String(ri(10000, 99999)), website: 'www.alpha.example' });
    for (const l of q.all("SELECT * FROM masters WHERE kind='laboratory'")) fill('masters', l, { department: 'Geophysical', business_unit: 'Alpha Riyadh', phone: '011' + ri(2000000, 9999999) });
    q.all("SELECT * FROM masters WHERE kind='template' ORDER BY id").forEach((t, i) => fill('masters', t, { version: 'v1.' + (i % 3), language: /Quotation|Delivery|Invoice/.test(t.name) ? 'English / Arabic' : 'English', effective_date: addDays(today, -ri(60, 700)), department: /Sample/.test(t.name) ? 'Materials Testing' : 'Geophysical' }));
    for (const s of q.all("SELECT * FROM masters WHERE kind IN ('supplier','manufacturer')")) fill('masters', s, { business_unit: null });

    // ----- employees -----
    const JOB = ['Head of Geophysics', 'Senior Geophysicist', 'Geophysicist', 'Geophysicist', 'Geophysicist', 'Technical Reviewer', 'Survey Party Chief', 'Survey Technician', 'Survey Technician', 'Geophysicist', 'Data Processing Engineer', 'Survey Technician', 'Finance Officer', 'Quotations Engineer'];
    const NAT = ['Saudi', 'Jordanian', 'Egyptian', 'Pakistani', 'Saudi', 'Sudanese', 'Saudi', 'Yemeni', 'Indian'];
    const emps = q.all('SELECT * FROM employees ORDER BY id');
    emps.forEach((e, i) => {
      const site = e.staff_type === 'Site', lab = e.staff_type === 'Lab';
      const driver = site && i % 3 === 1;
      const start = addDays(today, -ri(200, 3400));
      const left = i === 11 && !skip(0.0); // one past employee keeps the screen honest
      fill('employees', e, {
        job_title: JOB[i] || (site ? 'Survey Technician' : 'Engineer'), middle_name: skip(0.6) ? null : pick(['Abdullah', 'Mohammed', 'Ali', 'Hassan', 'Saleh']),
        mobile: '05' + ri(10000000, 99999999), business_unit: 'Alpha Riyadh', identification2: skip(0.4) ? null : String(ri(1000000000, 2999999999)),
        start_date: start, vacation_days: i === 0 ? 30 : pick([21, 21, 30]), vacation_taken: ri(0, 14), visa_title: skip(0.3) ? null : pick(['Geophysicist', 'Engineer', 'Technician', 'Surveyor']),
        nationality: NAT[i % NAT.length], gender: /Sara|Nadia|Mariam|Layla/.test(e.first_name) ? 'Female' : 'Male', birth_date: addDays(today, -ri(9500, 17500)),
        id_no: skip(0.15) ? null : String(ri(1000000000, 2999999999)), id_expiry: skip(0.15) ? null : addDays(today, ri(-30, 900)),
        passport_no: skip(0.2) ? null : 'P' + ri(1000000, 9999999), passport_expiry: skip(0.2) ? null : addDays(today, ri(60, 2200)),
        emergency_name: skip(0.25) ? null : pick(['Maha Al-Qahtani', 'Samir Haddad', 'Noura Ahmed', 'Fahad Saleh']), emergency_phone: '05' + ri(10000000, 99999999), emergency_relation: pick(['Spouse', 'Brother', 'Father', 'Sister']),
        address: skip(0.4) ? null : pick(['Al Olaya, Riyadh', 'Al Malqa, Riyadh', 'Hittin, Riyadh', 'Al Narjis, Riyadh']),
      });
      const flags = { is_office: e.staff_type === 'Office' ? 1 : 0, is_lab: lab ? 1 : 0, is_site: site ? 1 : 0, is_driver: driver ? 1 : 0, is_driller: site && i % 5 === 2 ? 1 : 0 };
      if (!e.is_office && !e.is_site && !e.is_lab) q.run('UPDATE employees SET is_office=?, is_lab=?, is_site=?, is_driver=?, is_driller=? WHERE id=?', flags.is_office, flags.is_lab, flags.is_site, flags.is_driver, flags.is_driller, e.id);
      const row = q.get('SELECT * FROM employees WHERE id=?', e.id);
      q.run('UPDATE employees SET full_name=? WHERE id=?', [row.title, row.first_name, row.middle_name, row.last_name].filter((x) => !blank(x)).join(' '), e.id);
      void left;
    });

    // ----- equipment -----
    const TYPE = [[/resistivity/i, 'Resistivity meter'], [/seismograph|seismometer|geophone/i, 'Seismograph'], [/GPR/i, 'GPR unit'], [/magnetometer|susceptibility/i, 'Magnetometer'], [/gravimeter/i, 'Gravimeter'], [/GNSS/i, 'GNSS receiver'], [/oven/i, 'Oven'], [/balance/i, 'Balance'], [/sieve/i, 'Sieve'], [/cable|winch/i, 'Cable / accessory'], [/laptop/i, 'Computer / logger'], [/gauge|ultrasonic|multimeter/i, 'Gauge']];
    const UNITS = { 'Resistivity meter': ['Ohm-m', '0.01', '0.1 - 10000'], Seismograph: ['Hz', '0.01', '1 - 20000'], 'GPR unit': ['MHz', '1', '25 - 1000'], Magnetometer: ['nT', '0.01', '20000 - 100000'], Gravimeter: ['mGal', '0.001', '0 - 8000'], 'GNSS receiver': ['mm', '1', '0 - 40000000'], Oven: ['°C', '0.1', '30 - 250'], Gauge: ['kg', '0.1', '0 - 5000'], Balance: ['g', '0.01', '0 - 3000'] };
    const eqs = q.all('SELECT * FROM equipment ORDER BY id');
    const PROVIDERS = ['Gulf Calibration Services', 'Manufacturer', 'National metrology centre'];
    eqs.forEach((e, i) => {
      const type = (TYPE.find(([re]) => re.test(e.description)) || [0, 'Other'])[1];
      const u = UNITS[type] || ['No.', '1', null];
      const ext = i % 4 !== 3;
      const yearly = i % 3 === 0;
      const every = e.cal_freq_months || 12;
      const calMode = yearly && every === 12 ? 'yearly' : 'months';
      const lastCal = e.last_cal;
      const cs = calMode === 'yearly' ? { mode: 'yearly', day: Number((lastCal || today).slice(8, 10)), month: Number((lastCal || today).slice(5, 7)) } : { mode: 'months', every };
      const calNext = e.next_cal || (lastCal ? nextFromSchedule(cs, lastCal) : null);
      const ms = { mode: 'months', every: e.maint_freq_months || 6 };
      const maintNext = e.last_maint ? nextFromSchedule(ms, e.last_maint) : null;
      if (i === 4 || i === 17) q.run('UPDATE equipment SET is_master=1 WHERE id=?', e.id);
      const incomplete = i % 9 === 8; // a few records without technical data
      fill('equipment', e, {
        legacy_id: skip(0.5) ? null : 'L-' + ri(100, 999), eq_type: type, make: e.manufacturer, size: skip(0.7) ? null : pick(['Portable', 'Rack-mount', '2 kg', 'Case 40x30 cm']),
        tolerance_basis: incomplete ? null : pick(['Absolute', 'Percent of reading']), tolerance: incomplete ? null : pick(['0.5', '1', '2', '0.1']), range_capacity: incomplete ? null : u[2], range_unit: incomplete ? null : u[0], resolution: incomplete ? null : u[1], resolution_unit: incomplete ? null : u[0],
        traceability: incomplete ? null : pick(['Traceable to NIST', 'Traceable to SASO national standard', 'Traceable to PTB']), display_type: pick(['Digital', 'Digital', 'Software', 'Analogue']),
        purchase_note: skip(0.6) ? null : pick(['Invoice on file with the finance office.', 'Includes 2 year manufacturer warranty.', 'Purchased with accessories kit.']),
        cal_procedure_no: pick(['CP-01', 'CP-02', 'CP-07', 'ISO-17025-C3']), cal_status: e.cal_status || 'In Tolerance', cal_provider: ext ? pick(PROVIDERS) : null, cal_internal_by: ext ? null : pick(['Hassan Qureshi', 'Ahmed Kamal']),
        maint_status: e.last_maint ? 'Maintained' : null, maint_procedure: pick(['MP-01', 'MP-04', 'Manufacturer service manual']),
      });
      const s2 = { has_next_cal: calNext ? 1 : 0, cal_sched_mode: calNext ? cs.mode : null, cal_sched_day: cs.day || null, cal_sched_month: cs.month || null, cal_sched_every: cs.every || null, cal_occurrence: calNext ? occurrenceText(cs, calNext) : null, cal_external: ext ? 1 : 0,
        has_next_maint: maintNext ? 1 : 0, maint_sched_mode: maintNext ? 'months' : null, maint_sched_every: maintNext ? ms.every : null, maint_occurrence: maintNext ? occurrenceText(ms, maintNext) : null };
      if (e.has_next_cal == null) q.run(`UPDATE equipment SET ${Object.keys(s2).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(s2), e.id);
      if (!e.next_maint && maintNext) q.run('UPDATE equipment SET next_maint=? WHERE id=?', maintNext, e.id);
      if (!e.next_cal && calNext && e.status === 'Active') q.run('UPDATE equipment SET next_cal=? WHERE id=?', calNext, e.id);
      if (!q.get("SELECT 1 FROM uncertainties WHERE entity='equipment' AND entity_id=?", e.id) && !incomplete && ['Resistivity meter', 'Balance', 'Oven', 'Gauge', 'Magnetometer'].includes(type)) {
        for (let k = 0; k < 2; k++) q.run("INSERT INTO uncertainties(entity,entity_id,value,unit,on_date,note,created_by) VALUES('equipment',?,?,?,?,?,'demo')", e.id, k === 0 ? 0.8 : 0.6, type === 'Oven' ? '°C' : type === 'Balance' ? 'g' : '%', addDays(today, -400 * (1 - k) - 20), k === 0 ? 'From the previous certificate' : 'From the latest certificate');
        const lu = q.get("SELECT value, unit FROM uncertainties WHERE entity='equipment' AND entity_id=? ORDER BY on_date DESC, id DESC", e.id);
        q.run('UPDATE equipment SET uncertainty=?, uncertainty_unit=? WHERE id=?', lu.value, lu.unit, e.id);
      }
    });
    const ov = JSON.parse(getSetting('x_lookups', '{}'));
    if (!ov.equipment_makes) ov.equipment_makes = [...new Set(q.all('SELECT manufacturer m FROM equipment').map((r) => r.m).filter(Boolean))].sort();
    if (!ov.equipment_models) ov.equipment_models = [...new Set(q.all('SELECT model m FROM equipment').map((r) => r.m).filter(Boolean))].sort();
    setSetting('x_lookups', JSON.stringify(ov));
    // history rows: certificate / report columns
    q.all("SELECT * FROM equipment_events WHERE kind='calibration' ORDER BY id").forEach((ev, i) => {
      fill('equipment_events', ev, { cert_date: ev.event_date, report_no: 'CR-' + (24000 + ev.id), report_date: ev.event_date, ncr_no: ev.result === 'fail' ? 'NCR-' + (100 + i) : null, ncr_date: ev.result === 'fail' ? ev.event_date : null });
    });

    // ----- service catalogue -----
    const LOC = { ERT: 'Geophysical in-situ', GPR: 'Geophysical in-situ', MASW: 'Geophysical in-situ', SRT: 'Geophysical in-situ', VES: 'Geophysical in-situ', IP: 'Geophysical in-situ', EM: 'Geophysical in-situ', MAG: 'Geophysical in-situ', GRAV: 'Geophysical in-situ', HVSR: 'Geophysical in-situ', BHL: 'Geophysical in-situ', XHS: 'Geophysical in-situ', SUP: 'Geophysical in-situ' };
    const PARAMS = {
      ERT: [['Parameter', 'Electrode spacing', 'm', 1, 10], ['Parameter', 'Array type', null], ['Parameter', 'Investigation depth', 'm', 5, 120], ['Element', 'Apparent resistivity', 'Ohm-m']],
      GPR: [['Parameter', 'Antenna frequency', 'MHz', 25, 1000], ['Parameter', 'Time window', 'ns', 20, 400], ['Element', 'Reflection amplitude', null]],
      MASW: [['Parameter', 'Geophone spacing', 'm', 0.5, 5], ['Parameter', 'Source offset', 'm', 2, 20], ['Element', 'Vs30', 'm/s'], ['Element', 'Site class', null]],
      SRT: [['Parameter', 'Geophone spacing', 'm', 1, 10], ['Element', 'P-wave velocity', 'm/s']],
      VES: [['Parameter', 'Maximum AB/2', 'm', 50, 500], ['Element', 'Layer resistivity', 'Ohm-m'], ['Element', 'Layer thickness', 'm']],
      MAG: [['Parameter', 'Line spacing', 'm', 0.5, 10], ['Element', 'Total field', 'nT']],
    };
    q.all('SELECT * FROM services ORDER BY id').forEach((s, i) => {
      const mapped = ['Excel Template', 'External File', 'Built-in Form'];
      fill('services', s, {
        element: 0, sub_location: skip(0.5) ? null : pick(['Field survey', 'Processing office']), activity_type: 'Geophysical Testing', date_added: addDays(today, -ri(200, 1500)), spec_code: 'N/A',
        report_designation: s.generate_report ? 'Geophysical survey report' : null, report_title: s.generate_report ? s.description : null, template_name: s.generate_report ? (s.service_group + ' report template') : null,
        prep_days: s.service_group === 'SUP' ? 0 : ri(0, 2), test_days: s.service_group === 'SUP' ? 0 : ri(1, 4), report_days: s.generate_report ? ri(3, 10) : 0,
        plugin_name: skip(0.5) ? null : (s.service_group + ' processing'), plugin_file: skip(0.6) ? null : s.service_group.toLowerCase() + '_report.xlsx',
        sampling_method: null, standard_ref: null, accredited: i % 4 === 0 ? 1 : 0,
      });
      if (s.service_group === 'SUP') q.run('UPDATE services SET visible_to_customer=0 WHERE id=?', s.id);
      if (blank(s.plugin_type)) q.run('UPDATE services SET plugin_type=? WHERE id=?', i % 5 === 0 ? mapped[0] : mapped[1], s.id);
      if (!blank(LOC[s.service_group])) fill('services', s, { location: LOC[s.service_group] });
      if (!q.get('SELECT 1 FROM service_params WHERE service_id=?', s.id) && PARAMS[s.service_group]) PARAMS[s.service_group].forEach((p, k) => q.run('INSERT INTO service_params(service_id,kind,name,unit,spec_min,spec_max,sort) VALUES(?,?,?,?,?,?,?)', s.id, p[0], p[1], p[2] || null, p[3] ?? null, p[4] ?? null, k));
    });
    // which equipment may be used / who may perform
    const siteStaff = q.all("SELECT id FROM employees WHERE is_site=1 OR staff_type='Site'").map((r) => r.id);
    const eqAll = q.all("SELECT id, description, methods FROM equipment WHERE kind='Field' OR kind IS NULL");
    const EQ_FOR = { ERT: /resistivity|cable/i, GPR: /GPR/i, MASW: /seismograph|geophone/i, SRT: /seismograph|geophone/i, VES: /resistivity/i, IP: /resistivity|cable/i, EM: /EM |conductivity/i, MAG: /magnetometer/i, GRAV: /gravimeter/i, HVSR: /seismometer/i, BHL: /borehole/i, XHS: /seismograph|geophone/i, SUP: /GNSS|laptop/i };
    for (const s of q.all('SELECT id, service_group FROM services')) {
      if (!q.get('SELECT 1 FROM service_equipment WHERE service_id=?', s.id)) for (const e of eqAll.filter((x) => EQ_FOR[s.service_group] && EQ_FOR[s.service_group].test(x.description))) q.run('INSERT OR IGNORE INTO service_equipment(service_id,equipment_id) VALUES(?,?)', s.id, e.id);
      if (!q.get('SELECT 1 FROM service_staff WHERE service_id=?', s.id)) for (const id of siteStaff.slice(0, 4 + (s.id % 3))) q.run('INSERT OR IGNORE INTO service_staff(service_id,employee_id) VALUES(?,?)', s.id, id);
    }

    // ----- vehicles -----
    const AR_TYPE = { Pickup: 'بيك أب', Car: 'سيارة', Truck: 'شاحنة', Van: 'حافلة صغيرة', 'Drilling rig': 'حفارة' };
    const AR_NAME = { 'Toyota Hilux 4x4': 'تويوتا هايلكس', 'Toyota Land Cruiser': 'تويوتا لاند كروزر', 'Nissan Patrol': 'نيسان باترول', 'Isuzu NPR Crew Truck': 'إيسوزو شاحنة', 'Ford Transit Van': 'فورد ترانزيت', 'Toyota Hilux Double Cab': 'تويوتا هايلكس دبل', 'Mitsubishi L200': 'ميتسوبيشي إل 200', 'Hyundai H1 Crew Van': 'هيونداي إتش 1' };
    const LETTERS = { ABC: 'أ ب ج', RKD: 'ر ك د', JXN: 'ج س ن', TLM: 'ط ل م' };
    const crew = q.all("SELECT id FROM employees WHERE is_driver=1 OR is_site=1 ORDER BY id").map((r) => r.id);
    q.all('SELECT * FROM vehicles ORDER BY id').forEach((v, i) => {
      const plate = String(v.plate_no || '');
      const [lt, num] = plate.split(' ');
      fill('vehicles', v, {
        name_ar: AR_NAME[v.name], vtype_ar: AR_TYPE[v.vtype], plate_ar: LETTERS[lt] ? `${LETTERS[lt]} ${num}` : null, odometer_unit: 'Kilometer', custom_no: 'ALP-V-' + (i + 1), chassis_no: skip(0.1) ? null : 'JT' + ri(10000000, 99999999) + 'X' + ri(100, 999),
        engine_no: skip(0.1) ? null : 'EN' + ri(1000000, 9999999), engine_capacity: pick(['2700 cc', '4000 cc', '4600 cc', '3000 cc', '2400 cc']), gear: pick(['Automatic', 'Automatic', 'Manual']), tyres: pick(['265/65 R17', '255/70 R16', '275/65 R18', '235/65 R16']),
        fuel_brand: pick(['Aldrees', 'Petromin', 'Sasco']), service_started: addDays(today, -ri(300, 1800)), department: 'Geophysical', insurance_fees: ri(18, 45) * 100,
        rent_period: v.rented ? 'Monthly' : 'None', rent_details: v.rented ? 'Monthly rental agreement with Red Sea Fleet Rentals, maintenance included.' : null,
        last_service_date: addDays(today, -ri(15, 150)), next_service_km: Math.ceil(((v.odometer || 0) + ri(1500, 6000)) / 1000) * 1000,
      });
      if (!q.get('SELECT 1 FROM vehicle_drivers WHERE vehicle_id=?', v.id)) {
        const first = v.driver || crew[i % crew.length];
        if (first) q.run('INSERT OR IGNORE INTO vehicle_drivers(vehicle_id,employee_id) VALUES(?,?)', v.id, first);
        if (i % 3 === 0 && crew.length > 1) q.run('INSERT OR IGNORE INTO vehicle_drivers(vehicle_id,employee_id) VALUES(?,?)', v.id, crew[(i + 2) % crew.length]);
      }
    });

    // ----- users: link accounts to their employee record -----
    for (const u of q.all('SELECT * FROM users WHERE employee_id IS NULL ORDER BY id')) {
      const e = q.get("SELECT id FROM employees WHERE lower(first_name || ' ' || last_name)=lower(?) AND id NOT IN (SELECT employee_id FROM users WHERE employee_id IS NOT NULL)", u.full_name.replace(/^(Eng\.|Dr\.|Mr\.|Ms\.)\s*/i, ''));
      if (e) q.run('UPDATE users SET employee_id=? WHERE id=?', e.id, u.id);
    }
    setSetting('seed_v4e', '1');
  });
  console.log('v4e configuration data added (employees, equipment, services, vehicles, registers).');
}
module.exports = { seedConfig };
seedConfig();
